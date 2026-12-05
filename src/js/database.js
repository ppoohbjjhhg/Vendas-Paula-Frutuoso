import { getSupabaseClient, supabaseConfigured } from './supabase.js';
import { decryptBlob, decryptPayload, encryptBlob, encryptPayload, isEncryptedPayload } from './crypto.js';
import { getVaultKey } from './vault.js';

const DB_NAME = 'paula-frutuoso-db';
const DB_VERSION = 9;
const CLOUD_STORES = ['clients', 'products', 'sales', 'payments', 'activities', 'notes', 'expense_sheets', 'service_records', 'profiles', 'cash_entries', 'investments'];
const NOTE_IMAGE_BUCKET = 'note-images';
const CLOUD_STATUS_KEY = 'pf-supabase-status';
let dbPromise;
let queuePushPromise;
let scheduledQueuePushPromise;
let queueRetryTimer = null;
let queueRetryAttempt = 0;
let syncGeneration = 0;
let activeSyncController = null;

function assertSyncActive(generation = syncGeneration) {
  if (generation !== syncGeneration || activeSyncController?.signal.aborted) {
    throw new DOMException('A sincronização foi cancelada.', 'AbortError');
  }
}

function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      [...CLOUD_STORES, 'settings', 'auth', 'sync_queue'].forEach((store) => {
        if (!db.objectStoreNames.contains(store)) db.createObjectStore(store, { keyPath: 'id' });
      });
      if (!db.objectStoreNames.contains('sync_conflicts')) db.createObjectStore('sync_conflicts', { keyPath: 'id' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return dbPromise;
}

function runTransaction(storeNames, action) {
  return openDB().then((db) => new Promise((resolve, reject) => {
    const tx = db.transaction([...new Set(storeNames)], 'readwrite');
    let abortError = null;
    let result;
    tx.oncomplete = () => resolve(result);
    tx.onabort = () => reject(abortError || tx.error || new Error('A gravação local foi cancelada.'));
    tx.onerror = () => reject(tx.error || new Error('Falha ao gravar os dados locais.'));
    try {
      result = action(tx, (error) => {
        abortError = error;
        tx.abort();
      });
    } catch (error) {
      abortError = error;
      tx.abort();
      reject(error);
    }
  }));
}

function readAllRaw(storeName) {
  return openDB().then((db) => new Promise((resolve, reject) => {
    const request = db.transaction(storeName, 'readonly').objectStore(storeName).getAll();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  }));
}

function readOneRaw(storeName, id) {
  return openDB().then((db) => new Promise((resolve, reject) => {
    const request = db.transaction(storeName, 'readonly').objectStore(storeName).get(id);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  }));
}

async function currentUser() {
  if (!supabaseConfigured) return null;
  const supabase = await getSupabaseClient();
  const { data, error } = await supabase.auth.getSession();
  if (error) throw error;
  if (data.session) {
    const { data: assurance, error: mfaError } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (mfaError) throw mfaError;
    if (assurance.nextLevel === 'aal2' && assurance.currentLevel !== 'aal2') {
      throw new Error('Conclua a verificação de dois fatores para acessar os dados.');
    }
  }
  return data.session?.user || null;
}

async function localOwnerId(storeName) {
  if (!CLOUD_STORES.includes(storeName)) return null;
  if (!supabaseConfigured) throw new Error('Conecte o Supabase para acessar estes dados com segurança.');
  const user = await currentUser();
  if (!user) throw new Error('Entre na sua conta para acessar estes dados.');
  return user.id;
}

function localRecordKey(ownerId, storeName, recordId) {
  return `${ownerId}:${storeName}:${recordId}`;
}

function fromLocalRecord(storeName, record) {
  if (!CLOUD_STORES.includes(storeName)) return record;
  if (!record?.recordId) return null;
  const { ownerId, recordId, ...value } = record;
  return { ...value, id: recordId };
}

async function readAllForOwner(storeName, ownerId) {
  const rows = await readAllRaw(storeName);
  if (!CLOUD_STORES.includes(storeName)) return rows;
  const key = getVaultKey(ownerId);
  const decrypted = [];
  for (const row of rows.filter((item) => item.ownerId === ownerId)) {
    if (row.encryptedPayload) {
      const value = await decryptPayload(row.encryptedPayload, key, ownerId, storeName, row.recordId);
      decrypted.push({ ...value, id: row.recordId, revision: row.revision || value.revision || 0 });
    } else {
      throw new Error('Há dados locais antigos sem criptografia. Execute a migração explícita antes de acessá-los.');
    }
  }
  return decrypted.filter(Boolean);
}

async function readOneForOwner(storeName, recordId, ownerId) {
  if (!CLOUD_STORES.includes(storeName)) return readOneRaw(storeName, recordId);
  const row = await readOneRaw(storeName, localRecordKey(ownerId, storeName, recordId));
  if (!row || row.ownerId !== ownerId) return null;
  if (!row.encryptedPayload) return fromLocalRecord(storeName, row);
  const value = await decryptPayload(row.encryptedPayload, getVaultKey(ownerId), ownerId, storeName, recordId);
  return { ...value, id: recordId, revision: row.revision || value.revision || 0 };
}

async function syncQueueEntry(storeName, recordId, value, ownerId, deleted = false) {
  const payload = await encryptPayload(value, getVaultKey(ownerId), ownerId, 'sync_queue', recordId);
  return {
    id: `${ownerId}:${storeName}:${recordId}`,
    operationId: crypto.randomUUID(),
    revision: Number(value?.revision) || 0,
    expectedRevision: Number(value?.revision) || 0,
    ownerId,
    storeName,
    recordId,
    payload,
    deleted,
    updatedAt: value?.updatedAt || new Date().toISOString(),
  };
}

async function persistRpcPayload(operation, candidate) {
  let stablePayload;
  await runTransaction(['sync_queue'], (tx, abort) => {
    const store = tx.objectStore('sync_queue');
    const request = store.get(operation.id);
    request.onsuccess = () => {
      const current = request.result;
      if (!current || current.ownerId !== operation.ownerId
        || current.operationId !== operation.operationId) {
        abort(new Error('A operação da fila mudou antes do envio ao servidor.'));
        return;
      }
      stablePayload = current.rpcPayload || candidate;
      if (!current.rpcPayload) {
        current.rpcPayload = stablePayload;
        store.put(current);
      }
    };
  });
  operation.rpcPayload = stablePayload;
  return stablePayload;
}

function statusStorageKey(ownerId = '') {
  return ownerId ? `${CLOUD_STATUS_KEY}:${ownerId}` : CLOUD_STATUS_KEY;
}

function saveLocalStatus(state, error = '', ownerId = '') {
  const previous = readSavedStatus(ownerId);
  const status = {
    state,
    message: error,
    updatedAt: new Date().toISOString(),
    lastSyncedAt: state === 'synced' ? new Date().toISOString() : previous?.lastSyncedAt || '',
  };
  localStorage.setItem(statusStorageKey(ownerId), JSON.stringify(status));
  window.dispatchEvent(new CustomEvent('pf-supabase-sync-status', { detail: { ...status, ownerId } }));
  return status;
}

function readSavedStatus(ownerId = '') {
  try {
    return JSON.parse(localStorage.getItem(statusStorageKey(ownerId)) || 'null');
  } catch {
    return null;
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', scheduleQueuePush);
  window.addEventListener('focus', scheduleQueuePush);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') scheduleQueuePush();
  });
}

function reportSyncError(error, ownerId = '') {
  const isStoreConstraintError = error?.code === '23514'
    && String(error.message || '').includes('app_records_store_name_check');
  const message = isStoreConstraintError
    ? 'O Supabase ainda não aceita uma das coleções de dados do aplicativo. Aplique a migration 20261203000200_finalize_app_record_stores.sql no SQL Editor do Supabase. Seus dados continuam salvos neste aparelho e serão enviados quando a sincronização for tentada novamente.'
    : error?.message || 'Erro desconhecido ao sincronizar.';
  saveLocalStatus('error', message, ownerId);
  window.dispatchEvent(new CustomEvent('pf-supabase-sync-error', { detail: { message, ownerId } }));
}

function withRecordTimestamp(value) {
  const updatedAt = value.updatedAt || value.createdAt || value.capturedAt || value.reviewedAt || new Date().toISOString();
  return { ...value, updatedAt };
}

async function writeLocalValue(storeName, value, ownerId, targetId = value.id) {
  let storedValue = value;
  if (CLOUD_STORES.includes(storeName)) {
    const { id, ...plainPayload } = value;
    storedValue = {
      id: localRecordKey(ownerId, storeName, String(value.id)),
      recordId: String(value.id),
      ownerId,
      revision: Number(value.revision) || 0,
      encryptedPayload: await encryptPayload(plainPayload, getVaultKey(ownerId), ownerId, storeName, String(value.id)),
    };
    if (targetId !== value.id) storedValue.id = String(targetId);
  }
  await runTransaction([storeName], (tx) => tx.objectStore(storeName).put(storedValue));
}

async function deleteLocalValue(storeName, id, ownerId) {
  const localId = CLOUD_STORES.includes(storeName) ? localRecordKey(ownerId, storeName, id) : id;
  await runTransaction([storeName], (tx) => tx.objectStore(storeName).delete(localId));
}

class SyncConflictError extends Error {
  constructor(operation, remote) {
    super('Outro dispositivo alterou este registro. Resolva o conflito para continuar sincronizando.');
    this.name = 'SyncConflictError';
    this.operation = operation;
    this.remote = remote;
  }
}

async function saveSyncConflict(userId, operation, remote) {
  const conflictId = `${userId}:${operation.storeName}:${operation.recordId}`;
  const details = await encryptPayload({
    queuedOperation: operation,
    remote,
  }, getVaultKey(userId), userId, 'sync_conflicts', conflictId);
  const conflict = {
    id: conflictId,
    ownerId: userId,
    storeName: operation.storeName,
    recordId: operation.recordId,
    queueId: operation.id,
    remoteRevision: Number(remote?.revision) || 0,
    encryptedDetails: details,
    createdAt: new Date().toISOString(),
  };
  await runTransaction(['sync_conflicts'], (tx) => tx.objectStore('sync_conflicts').put(conflict));
  window.dispatchEvent(new CustomEvent('pf-sync-conflict', {
    detail: { ownerId: userId, storeName: operation.storeName, recordId: operation.recordId },
  }));
}

async function applyCloudOperation(userId, operation, value, deleted = false) {
  const generation = syncGeneration;
  assertSyncActive(generation);
  const supabase = await getSupabaseClient();
  const key = getVaultKey(userId);
  const timestampedValue = withRecordTimestamp(value || {});
  const sentRevision = Number.isInteger(operation.expectedRevision)
    ? operation.expectedRevision
    : Number(operation.revision) || 0;
  const previousImagePaths = new Set();
  let newImagePath = deleted ? '' : value?.imagePath || '';
  if (operation.storeName === 'notes') {
    const { data: existing, error: readError } = await supabase.from('app_records')
    .select('payload,deleted')
    .eq('owner_id', userId)
    .eq('store_name', operation.storeName)
    .eq('record_id', operation.recordId)
    .maybeSingle();
    if (readError) throw readError;
    if (existing && !existing.deleted) {
    const previousPayload = await decryptPayload(
      existing.payload,
      key,
      userId,
      operation.storeName,
      operation.recordId
    );
      if (previousPayload?.imagePath) previousImagePaths.add(previousPayload.imagePath);
    }
    assertSyncActive(generation);
    if (value?.imagePath) previousImagePaths.add(value.imagePath);
  }
  const payload = deleted
    ? { id: operation.recordId, updatedAt: timestampedValue.updatedAt, imagePath: value?.imagePath || '' }
    : { ...timestampedValue, id: operation.recordId };
  if (operation.storeName === 'notes') {
    delete payload.image;
    if (!deleted && value?.image instanceof Blob) {
    newImagePath = `${userId}/${operation.recordId}/${operation.operationId}.enc`;
    const encryptedFile = await encryptBlob(value.image, key, userId, {
      collection: operation.storeName,
      recordId: operation.recordId,
      purpose: 'note-image',
    });
    const { error: uploadError } = await supabase.storage
      .from(NOTE_IMAGE_BUCKET)
      .upload(newImagePath, encryptedFile, {
        upsert: true,
        contentType: 'application/octet-stream',
      });
    if (uploadError) throw uploadError;
    assertSyncActive(generation);
    payload.imagePath = newImagePath;
    }
  }

  const candidatePayload = operation.rpcPayload || await encryptPayload(
    payload,
    key,
    userId,
    operation.storeName,
    operation.recordId
  );
  const encryptedPayload = await persistRpcPayload(operation, candidatePayload);
  const rpc = supabase.rpc('apply_app_record_operation', {
    p_owner_id: userId,
    p_store_name: operation.storeName,
    p_record_id: operation.recordId,
    p_expected_revision: sentRevision,
    p_operation_id: operation.operationId,
    p_payload: encryptedPayload,
    p_deleted: deleted,
    p_updated_at: timestampedValue.updatedAt,
  });
  const { data, error } = await (activeSyncController
    ? rpc.abortSignal(activeSyncController.signal)
    : rpc);
  if (error) throw error;
  assertSyncActive(generation);
  if (data?.status === 'conflict') {
    const { data: remote, error: remoteError } = await supabase.from('app_records')
    .select('store_name,record_id,payload,updated_at,deleted,revision,operation_id')
    .eq('owner_id', userId)
    .eq('store_name', operation.storeName)
    .eq('record_id', operation.recordId)
    .maybeSingle();
    if (remoteError) throw remoteError;
    await saveSyncConflict(userId, operation, remote);
    throw new SyncConflictError(operation, remote);
  }
  if (data?.status !== 'applied' || !Number.isInteger(data.revision)) {
    throw new Error('O servidor não confirmou a operação de sincronização.');
  }
  if (newImagePath && value) value.imagePath = newImagePath;
  const obsoleteImagePaths = [...previousImagePaths].filter((path) => path !== newImagePath);
  if (obsoleteImagePaths.length) {
    const { error: removeError } = await supabase.storage
      .from(NOTE_IMAGE_BUCKET)
      .remove(obsoleteImagePaths);
    if (removeError) throw removeError;
  }
  return { revision: data.revision, payload };
}

async function deleteCloudRecord(userId, operation) {
  const payload = await decryptPayload(
    operation.payload,
    getVaultKey(userId),
    userId,
    'sync_queue',
    operation.recordId
  );
  return applyCloudOperation(userId, operation, payload, true);
}

async function pushPendingQueue(userId) {
  if (queuePushPromise) return queuePushPromise;
  const controller = activeSyncController || new AbortController();
  const ownsController = !activeSyncController;
  if (ownsController) activeSyncController = controller;
  const generation = syncGeneration;
  queuePushPromise = (async () => {
    const processQueue = async () => {
    while (true) {
      assertSyncActive(generation);
      assertSyncActive(generation);
      const operations = (await readAllRaw('sync_queue')).filter((operation) => operation.ownerId === userId);
      if (!operations.length) return;
      for (const operation of operations) {
        assertSyncActive(generation);
        const result = await resolveQueuedOperation(userId, operation);
        assertSyncActive(generation);
        await confirmQueueOperation(userId, operation, result.revision);
      }
      }
    };
    if (navigator.locks?.request) {
    await navigator.locks.request(`frutuoso-sync:${userId}`, processQueue);
    } else {
    await processQueue();
    }
  })();
  try {
    await queuePushPromise;
  } finally {
    queuePushPromise = null;
    if (ownsController && activeSyncController === controller) activeSyncController = null;
  }
}

async function confirmQueueOperation(userId, sentOperation, confirmedRevision) {
  const storeName = sentOperation.storeName;
  await runTransaction(['sync_queue', storeName], (tx) => {
    const queueStore = tx.objectStore('sync_queue');
    const currentRequest = queueStore.get(sentOperation.id);
    currentRequest.onsuccess = () => {
      const current = currentRequest.result;
      if (current?.ownerId === userId) {
        if (current.operationId === sentOperation.operationId) {
          queueStore.delete(sentOperation.id);
        } else {
          current.expectedRevision = confirmedRevision;
          current.revision = confirmedRevision;
          queueStore.put(current);
        }
      }
    };
    if (!sentOperation.deleted) {
      const recordRequest = tx.objectStore(storeName).get(
        localRecordKey(userId, storeName, sentOperation.recordId)
      );
      recordRequest.onsuccess = () => {
        const record = recordRequest.result;
        if (record?.ownerId === userId) {
          record.revision = confirmedRevision;
          tx.objectStore(storeName).put(record);
        }
      };
    }
  });
}

async function drainPendingQueue(userId) {
  while (true) {
    await pushPendingQueue(userId);
    const pending = (await readAllRaw('sync_queue')).some((operation) => operation.ownerId === userId);
    if (!pending) return;
  }
}

async function resolveQueuedOperation(userId, operation) {
  if (!operation.operationId || !isEncryptedPayload(operation.payload)) {
    throw new Error('Uma operação antiga da fila precisa ser migrada explicitamente antes do envio.');
  }
  if (operation.deleted) return deleteCloudRecord(userId, operation);
  const payload = await decryptPayload(
    operation.payload,
    getVaultKey(userId),
    userId,
    'sync_queue',
    operation.recordId
  );
  return applyCloudOperation(userId, operation, payload, false);
}

function scheduleQueuePush() {
  if (!supabaseConfigured || scheduledQueuePushPromise) return;
  let ownerId = '';
  let completed = false;
  const generation = syncGeneration;
  scheduledQueuePushPromise = (async () => {
    try {
      const user = await currentUser();
      if (!user) return;
      if (generation !== syncGeneration) return;
      ownerId = user.id;
      await drainPendingQueue(user.id);
      assertSyncActive(generation);
      completed = true;
      queueRetryAttempt = 0;
      saveLocalStatus('synced', '', user.id);
    } catch (error) {
      if (error instanceof SyncConflictError) {
        saveLocalStatus('conflict', error.message, ownerId);
      } else {
        reportSyncError(error, ownerId);
      }
      queueRetryAttempt += 1;
      if (!(error instanceof SyncConflictError) && !queueRetryTimer) {
        const jitter = Math.floor(Math.random() * 250);
        const delay = Math.min(30000, (1000 * (2 ** Math.min(queueRetryAttempt, 5))) + jitter);
        queueRetryTimer = setTimeout(() => {
          queueRetryTimer = null;
          scheduleQueuePush();
        }, delay);
      }
    } finally {
      scheduledQueuePushPromise = null;
      if (!completed || !ownerId) return;
      try {
        const hasPending = (await readAllRaw('sync_queue')).some((operation) => operation.ownerId === ownerId);
        if (hasPending) scheduleQueuePush();
      } catch (error) {
        reportSyncError(error, ownerId);
      }
    }
  })();
}

async function hydrateCloudRecord(row, userId) {
  const supabase = await getSupabaseClient();
  const payload = await decryptPayload(row.payload || {}, getVaultKey(userId), userId, row.store_name, row.record_id);
  const value = { ...(payload || {}), id: row.record_id };
  value.updatedAt ||= row.updated_at;
  value.revision = Number(row.revision) || 0;
  if (row.store_name === 'notes' && value.imagePath) {
    const { data, error } = await supabase.storage.from(NOTE_IMAGE_BUCKET).download(value.imagePath);
    if (error) throw error;
    value.image = value.imagePath.endsWith('.enc')
      ? await decryptBlob(data, getVaultKey(userId), userId, value.imageType || 'application/octet-stream', {
        collection: row.store_name,
        recordId: row.record_id,
        purpose: 'note-image',
      })
      : data;
    value.imageType ||= value.image.type;
  }
  return value;
}

async function getCloudStatus() {
  if (!supabaseConfigured) return { state: 'not-configured', pending: 0, lastSyncedAt: '' };
  const user = await currentUser();
  if (!user) return { state: 'signed-out', pending: 0, lastSyncedAt: '' };
  const [pending, conflicts, saved] = await Promise.all([
    readAllRaw('sync_queue').then((operations) => operations.filter((operation) => operation.ownerId === user.id)),
    readAllRaw('sync_conflicts').then((items) => items.filter((item) => item.ownerId === user.id)),
    Promise.resolve(readSavedStatus(user.id)),
  ]);
  return {
    state: conflicts.length ? 'conflict' : pending.length ? 'pending' : saved?.state || 'ready',
    pending: pending.length,
    conflicts: conflicts.length,
    lastSyncedAt: saved?.lastSyncedAt || '',
    message: saved?.message || '',
  };
}

async function syncWithSupabase() {
  let ownerId = '';
  const generation = syncGeneration;
  const controller = activeSyncController || new AbortController();
  const ownsController = !activeSyncController;
  if (ownsController) activeSyncController = controller;
  try {
    if (!supabaseConfigured) throw new Error('Configure o projeto Supabase no arquivo .env.local primeiro.');
    const user = await currentUser();
    if (!user) throw new Error('Entre na sua conta antes de sincronizar com o Supabase.');
    ownerId = user.id;
    getVaultKey(user.id);
    saveLocalStatus('syncing', '', ownerId);
    await drainPendingQueue(user.id);
    assertSyncActive(generation);
    const remoteRows = await fetchCloudRecords(user.id, generation);

    const remoteByStore = new Map(CLOUD_STORES.map((store) => [store, new Map()]));
    for (const row of remoteRows || []) {
      if (remoteByStore.has(row.store_name)) {
        remoteByStore.get(row.store_name).set(row.record_id, row);
      }
    }

    for (const storeName of CLOUD_STORES) {
      const localRows = await readAllForOwner(storeName, user.id);
      assertSyncActive(generation);
      const localById = new Map(localRows.map((row) => [row.id, row]));
      const remoteById = remoteByStore.get(storeName);
      const ids = new Set([...localById.keys(), ...remoteById.keys()]);

      for (const id of ids) {
        assertSyncActive(generation);
        const local = localById.get(id);
        const remote = remoteById.get(id);
        if (!remote) {
          const value = withRecordTimestamp({ ...local, revision: 0 });
          const entry = await syncQueueEntry(storeName, id, value, user.id);
          await runTransaction(['sync_queue'], (tx) => tx.objectStore('sync_queue').put(entry));
          continue;
        }

        const remoteRevision = Number(remote.revision) || 0;
        const localRevision = Number(local?.revision) || 0;
        if (!local || remoteRevision > localRevision || (remote.deleted && remoteRevision >= localRevision)) {
          if (remote.deleted) {
            if (local) await deleteLocalValue(storeName, id, user.id);
            continue;
          }
          const value = await hydrateCloudRecord(remote, user.id);
          await writeLocalValue(storeName, value, user.id);
          continue;
        }
        if (local && localRevision > remoteRevision) {
          const value = withRecordTimestamp(local);
          const entry = await syncQueueEntry(storeName, id, value, user.id);
          entry.expectedRevision = remoteRevision;
          entry.revision = remoteRevision;
          await runTransaction(['sync_queue'], (tx) => tx.objectStore('sync_queue').put(entry));
          continue;
        }
        if (local && !isEncryptedPayload(remote.payload)) {
          const value = withRecordTimestamp(local);
          const entry = await syncQueueEntry(storeName, id, value, user.id);
          entry.expectedRevision = remoteRevision;
          entry.revision = remoteRevision;
          await runTransaction(['sync_queue'], (tx) => tx.objectStore('sync_queue').put(entry));
        }
      }
    }

    await drainPendingQueue(user.id);
    saveLocalStatus('synced', '', ownerId);
    return getCloudStatus();
  } catch (error) {
    if (error instanceof SyncConflictError) saveLocalStatus('conflict', error.message, ownerId);
    else reportSyncError(error, ownerId);
    throw error;
  } finally {
    if (ownsController && activeSyncController === controller) activeSyncController = null;
  }
}

async function getLegacyDataSummary() {
  const user = await currentUser();
  let ownedPlain = 0;
  let quarantined = 0;
  for (const storeName of CLOUD_STORES) {
    const rows = await readAllRaw(storeName);
    for (const row of rows) {
      if (row?.encryptedPayload || row?.id == null) continue;
      if (user && row.ownerId === user.id) ownedPlain += 1;
      else if (!row.ownerId && !row.recordId) quarantined += 1;
    }
  }
  return { ownedPlain, quarantined };
}

async function valuesEquivalent(left, right) {
  if (left instanceof Blob && right instanceof Blob) {
    if (left.type !== right.type || left.size !== right.size) return false;
    const [a, b] = await Promise.all([left.arrayBuffer(), right.arrayBuffer()]);
    return new Uint8Array(a).every((byte, index) => byte === new Uint8Array(b)[index]);
  }
  if (left instanceof Date && right instanceof Date) return left.getTime() === right.getTime();
  if (ArrayBuffer.isView(left) && ArrayBuffer.isView(right)) {
    const a = new Uint8Array(left.buffer, left.byteOffset, left.byteLength);
    const b = new Uint8Array(right.buffer, right.byteOffset, right.byteLength);
    return a.length === b.length && a.every((byte, index) => byte === b[index]);
  }
  if (Array.isArray(left) && Array.isArray(right)) {
    return left.length === right.length
      && (await Promise.all(left.map((value, index) => valuesEquivalent(value, right[index])))).every(Boolean);
  }
  if (left && right && typeof left === 'object' && typeof right === 'object') {
    const leftKeys = Object.keys(left).sort();
    const rightKeys = Object.keys(right).sort();
    return leftKeys.length === rightKeys.length
      && leftKeys.every((key, index) => key === rightKeys[index])
      && (await Promise.all(leftKeys.map((key) => valuesEquivalent(left[key], right[key])))).every(Boolean);
  }
  return Object.is(left, right);
}

async function migrateOwnedLocalRecords(confirmed = false) {
  if (!confirmed) throw new Error('Confirme que os registros locais pertencem à conta autenticada.');
  const user = await currentUser();
  if (!user) throw new Error('Entre e desbloqueie seu cofre antes da migração.');
  const key = getVaultKey(user.id);
  let migrated = 0;
  for (const storeName of CLOUD_STORES) {
    const rows = await readAllRaw(storeName);
    const legacyRows = rows.filter((row) => row?.ownerId === user.id
      && row.recordId != null
      && !row.encryptedPayload);
    for (const row of legacyRows) {
      const recordId = String(row.recordId);
      const value = withRecordTimestamp({ ...fromLocalRecord(storeName, row), id: recordId });
      const stagingId = `${localRecordKey(user.id, storeName, recordId)}:migration-v1`;
      let staged = await readOneRaw(storeName, stagingId);
      if (!staged?.encryptedPayload) {
        await writeLocalValue(storeName, value, user.id, stagingId);
        staged = await readOneRaw(storeName, stagingId);
      }
      const plaintext = await decryptPayload(staged.encryptedPayload, key, user.id, storeName, recordId);
      const verified = { ...plaintext, id: recordId };
      if (!(await valuesEquivalent(verified, value))) {
        throw new Error(`A verificação do registro ${recordId} falhou; os dados anteriores foram preservados.`);
      }
      const queueEntry = await syncQueueEntry(storeName, recordId, value, user.id);
      const destination = {
        ...staged,
        id: localRecordKey(user.id, storeName, recordId),
        recordId,
        ownerId: user.id,
        revision: 0,
      };
      await runTransaction([storeName, 'sync_queue'], (tx, abort) => {
        const store = tx.objectStore(storeName);
        const sourceRequest = store.get(row.id);
        const stageRequest = store.get(stagingId);
        let source;
        let stage;
        let loaded = 0;
        const commit = () => {
          loaded += 1;
          if (loaded < 2) return;
          if (!source || !stage || source.ownerId !== user.id || source.encryptedPayload) {
            abort(new Error('Os dados de origem mudaram durante a migração; nenhum registro foi removido.'));
            return;
          }
          store.delete(row.id);
          store.delete(stagingId);
          store.put(destination);
          tx.objectStore('sync_queue').put(queueEntry);
        };
        sourceRequest.onsuccess = () => { source = sourceRequest.result; commit(); };
        stageRequest.onsuccess = () => { stage = stageRequest.result; commit(); };
      });
      migrated += 1;
    }
  }
  if (migrated) scheduleQueuePush();
  return migrated;
}

async function claimLegacyDataForCurrentUser() {
  throw new Error('Dados sem proprietário comprovado permanecem em quarentena e não podem ser associados automaticamente.');
}

async function fetchCloudRecords(userId, generation = syncGeneration) {
  const supabase = await getSupabaseClient();
  const rows = [];
  const pageSize = 500;
  let cursor = null;
  while (true) {
    let query = supabase.from('app_records')
      .select('store_name,record_id,payload,updated_at,deleted,revision,operation_id')
      .eq('owner_id', userId)
      .order('store_name', { ascending: true })
      .order('record_id', { ascending: true })
      .limit(pageSize);
    if (cursor) {
      if (!/^[a-z_]+$/.test(cursor.store) || !/^[A-Za-z0-9:_-]{1,200}$/.test(cursor.recordId)) {
        throw new Error('O cursor remoto contém identificadores inválidos.');
      }
      query = query.or(
        `store_name.gt.${cursor.store},and(store_name.eq.${cursor.store},record_id.gt.${cursor.recordId})`
      );
    }
    const request = activeSyncController ? query.abortSignal(activeSyncController.signal) : query;
    const { data, error } = await request;
    if (error) throw error;
    assertSyncActive(generation);
    rows.push(...data);
    if (data.length < pageSize) return rows;
    const last = data[data.length - 1];
    cursor = { store: last.store_name, recordId: last.record_id };
  }
}

async function cleanupOrphanedImages() {
  const user = await currentUser();
  if (!user) throw new Error('Entre na sua conta antes de verificar imagens órfãs.');
  const key = getVaultKey(user.id);
  const supabase = await getSupabaseClient();
  const remoteRows = await fetchCloudRecords(user.id);
  const referencedPaths = new Set();
  for (const row of remoteRows) {
    if (row.store_name !== 'notes' || row.deleted) continue;
    const note = await decryptPayload(row.payload, key, user.id, 'notes', row.record_id);
    if (isManagedNoteImagePath(note?.imagePath, user.id)) {
      referencedPaths.add(note.imagePath);
    }
  }
  for (const operation of (await readAllRaw('sync_queue')).filter((item) =>
    item.ownerId === user.id && item.storeName === 'notes' && !item.deleted
  )) {
    if (!isEncryptedPayload(operation.payload)) continue;
    const note = await decryptPayload(operation.payload, key, user.id, 'sync_queue', operation.recordId);
    if (note?.image instanceof Blob) {
      referencedPaths.add(`${user.id}/${operation.recordId}/${operation.operationId}.enc`);
    }
  }
  const bucket = supabase.storage.from(NOTE_IMAGE_BUCKET);
  const { data: folders, error: folderError } = await bucket.list(user.id, { limit: 1000 });
  if (folderError) throw folderError;
  const cutoff = Date.now() - 24 * 60 * 60 * 1000;
  const orphanPaths = [];
  for (const folder of folders || []) {
    if (folder.id !== null) continue;
    const prefix = `${user.id}/${folder.name}`;
    for (let offset = 0; ; offset += 1000) {
      const { data: files, error } = await bucket.list(prefix, { limit: 1000, offset });
      if (error) throw error;
      for (const file of files || []) {
        const path = `${prefix}/${file.name}`;
        const createdAt = Date.parse(file.created_at || file.metadata?.created_at || '');
        if (isManagedNoteImagePath(path, user.id)
          && !referencedPaths.has(path)
          && Number.isFinite(createdAt)
          && createdAt < cutoff) {
          orphanPaths.push(path);
        }
      }
      if (!files || files.length < 1000) break;
    }
  }
  if (orphanPaths.length) {
    const { error } = await bucket.remove(orphanPaths);
    if (error) throw error;
  }
  return orphanPaths.length;
}

function isManagedNoteImagePath(path, ownerId) {
  if (typeof path !== 'string') return false;
  const segments = path.split('/');
  return segments.length === 3
    && segments[0] === ownerId
    && /^[A-Za-z0-9:_-]{1,200}$/.test(segments[1])
    && /^[A-Za-z0-9:_-]{16,128}\.enc$/.test(segments[2]);
}

export const database = {
  async batch(operations) {
    if (!operations.length) return [];
    const cloudOperation = operations.find(({ store }) => CLOUD_STORES.includes(store));
    const ownerId = cloudOperation ? await localOwnerId(cloudOperation.store) : null;
    const values = operations.map(({ value }) => ({
      ...value,
      id: value.id || crypto.randomUUID(),
      revision: Number.isInteger(value.revision) ? value.revision : 0,
      updatedAt: new Date().toISOString(),
    }));
    const storedValues = [];
    for (let index = 0; index < operations.length; index += 1) {
      const { store } = operations[index];
      if (!CLOUD_STORES.includes(store)) {
        storedValues.push(values[index]);
        continue;
      }
      const { id, ...plainPayload } = values[index];
      storedValues.push({
        id: localRecordKey(ownerId, store, id),
        recordId: id,
        ownerId,
        encryptedPayload: await encryptPayload(plainPayload, getVaultKey(ownerId), ownerId, store, id),
      });
    }
    const queue = [];
    if (supabaseConfigured) {
      for (let index = 0; index < operations.length; index += 1) {
        const { store } = operations[index];
        if (CLOUD_STORES.includes(store)) {
          queue.push(await syncQueueEntry(store, values[index].id, values[index], ownerId));
        }
      }
    }
    await runTransaction(
      [...operations.map(({ store }) => store), ...(queue.length ? ['sync_queue'] : [])],
      (tx) => {
        operations.forEach(({ store }, index) => tx.objectStore(store).put(storedValues[index]));
        queue.forEach((entry) => tx.objectStore('sync_queue').put(entry));
      }
    );
    if (queue.length) scheduleQueuePush();
    return values;
  },
  async getAll(storeName) {
    if (!CLOUD_STORES.includes(storeName)) return readAllRaw(storeName);
    const ownerId = await localOwnerId(storeName);
    return readAllForOwner(storeName, ownerId);
  },
  async get(storeName, id) {
    if (!CLOUD_STORES.includes(storeName)) return readOneRaw(storeName, id);
    const ownerId = await localOwnerId(storeName);
    return readOneForOwner(storeName, id, ownerId);
  },
  async put(storeName, value) {
    const ownerId = CLOUD_STORES.includes(storeName) ? await localOwnerId(storeName) : null;
    const saved = {
      ...value,
      id: value.id || crypto.randomUUID(),
      revision: Number.isInteger(value.revision) ? value.revision : 0,
      updatedAt: new Date().toISOString(),
    };
    let storedValue = saved;
    if (CLOUD_STORES.includes(storeName)) {
      const { id, ...plainPayload } = saved;
      storedValue = {
        id: localRecordKey(ownerId, storeName, id),
        recordId: id,
        ownerId,
        encryptedPayload: await encryptPayload(plainPayload, getVaultKey(ownerId), ownerId, storeName, id),
      };
    }
    const queue = [];
    if (supabaseConfigured && CLOUD_STORES.includes(storeName)) {
      queue.push(await syncQueueEntry(storeName, saved.id, saved, ownerId));
    }
    await runTransaction(
      [storeName, ...(queue.length ? ['sync_queue'] : [])],
      (tx) => {
        tx.objectStore(storeName).put(storedValue);
        queue.forEach((entry) => tx.objectStore('sync_queue').put(entry));
      }
    );
    if (queue.length) scheduleQueuePush();
    return saved;
  },
  async delete(storeName, id) {
    const ownerId = CLOUD_STORES.includes(storeName) ? await localOwnerId(storeName) : null;
    const queue = [];
    if (supabaseConfigured && CLOUD_STORES.includes(storeName)) {
      const current = await readOneForOwner(storeName, id, ownerId);
      queue.push(await syncQueueEntry(
        storeName,
        id,
        { updatedAt: new Date().toISOString(), imagePath: current?.imagePath || '' },
        ownerId,
        true
      ));
    }
    await runTransaction(
      [storeName, ...(queue.length ? ['sync_queue'] : [])],
      (tx) => {
        const localId = CLOUD_STORES.includes(storeName) ? localRecordKey(ownerId, storeName, id) : id;
        tx.objectStore(storeName).delete(localId);
        queue.forEach((entry) => tx.objectStore('sync_queue').put(entry));
      }
    );
    if (queue.length) scheduleQueuePush();
  },
  async getSyncConflicts() {
    const user = await currentUser();
    if (!user) return [];
    const key = getVaultKey(user.id);
    const conflicts = (await readAllRaw('sync_conflicts')).filter((item) => item.ownerId === user.id);
    const result = [];
    for (const conflict of conflicts) {
      const details = await decryptPayload(
        conflict.encryptedDetails,
        key,
        user.id,
        'sync_conflicts',
        conflict.id
      );
      const localValue = details.queuedOperation.deleted
        ? null
        : await decryptPayload(
          details.queuedOperation.payload,
          key,
          user.id,
          'sync_queue',
          conflict.recordId
        );
      const remoteValue = details.remote && !details.remote.deleted
        ? await hydrateCloudRecord(details.remote, user.id)
        : null;
      result.push({
        ...conflict,
        localValue,
        remoteValue,
        remoteDeleted: Boolean(details.remote?.deleted),
      });
    }
    return result;
  },
  async resolveSyncConflict(conflictId, resolution) {
    if (!['local', 'remote'].includes(resolution)) throw new Error('Escolha qual versão manter.');
    const user = await currentUser();
    if (!user) throw new Error('Entre na sua conta antes de resolver conflitos.');
    const conflict = (await readAllRaw('sync_conflicts')).find(
      (item) => item.id === conflictId && item.ownerId === user.id
    );
    if (!conflict) throw new Error('Este conflito já foi resolvido ou pertence a outra conta.');
    const details = await decryptPayload(
      conflict.encryptedDetails,
      getVaultKey(user.id),
      user.id,
      'sync_conflicts',
      conflict.id
    );
    const queued = await readOneRaw('sync_queue', conflict.queueId);
    if (!queued || queued.operationId !== details.queuedOperation.operationId) {
      throw new Error('A operação local mudou enquanto o conflito estava aberto. Atualize a tela e tente novamente.');
    }
    if (resolution === 'local') {
      queued.operationId = crypto.randomUUID();
      queued.expectedRevision = Number(details.remote?.revision) || 0;
      queued.revision = queued.expectedRevision;
      delete queued.rpcPayload;
      await runTransaction(['sync_queue', 'sync_conflicts', conflict.storeName], (tx) => {
        tx.objectStore('sync_queue').put(queued);
        tx.objectStore('sync_conflicts').delete(conflict.id);
        const request = tx.objectStore(conflict.storeName).get(
          localRecordKey(user.id, conflict.storeName, conflict.recordId)
        );
        request.onsuccess = () => {
          const record = request.result;
          if (record?.ownerId === user.id) {
            record.revision = queued.expectedRevision;
            tx.objectStore(conflict.storeName).put(record);
          }
        };
      });
      scheduleQueuePush();
      return true;
    }
    if (!details.remote) throw new Error('Não há uma versão remota para escolher. Mantenha a versão local.');
    if (details.remoteDeleted) {
      if (details.remoteDeleted) await deleteLocalValue(conflict.storeName, conflict.recordId, user.id);
      await runTransaction(['sync_queue', 'sync_conflicts'], (tx) => {
        tx.objectStore('sync_queue').delete(conflict.queueId);
        tx.objectStore('sync_conflicts').delete(conflict.id);
      });
      return true;
    }
    const remoteValue = await hydrateCloudRecord(details.remote, user.id);
    await writeLocalValue(conflict.storeName, remoteValue, user.id);
    await runTransaction(['sync_queue', 'sync_conflicts'], (tx) => {
      tx.objectStore('sync_queue').delete(conflict.queueId);
      tx.objectStore('sync_conflicts').delete(conflict.id);
    });
    return true;
  },
  cleanupOrphanedImages,
  getLegacyDataSummary,
  migrateOwnedLocalRecords,
  claimLegacyDataForCurrentUser,
};

export function cancelPendingSync() {
  syncGeneration += 1;
  activeSyncController?.abort();
  activeSyncController = null;
  if (queueRetryTimer) {
    clearTimeout(queueRetryTimer);
    queueRetryTimer = null;
  }
  queueRetryAttempt = 0;
  scheduledQueuePushPromise = null;
}

export { getCloudStatus, syncWithSupabase };
