import { getSupabaseClient, supabaseConfigured } from './supabase.js';
import { decryptBlob, decryptPayload, encryptBlob, encryptPayload, isEncryptedPayload } from './crypto.js';
import { getVaultKey } from './vault.js';

const DB_NAME = 'paula-frutuoso-db';
const DB_VERSION = 8;
const CLOUD_STORES = ['clients', 'products', 'sales', 'payments', 'activities', 'notes', 'expense_sheets', 'service_records', 'profiles', 'cash_entries', 'investments'];
const NOTE_IMAGE_BUCKET = 'note-images';
const CLOUD_STATUS_KEY = 'pf-supabase-status';
let dbPromise;
let queuePushPromise;
let scheduledQueuePushPromise;

function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      [...CLOUD_STORES, 'settings', 'auth', 'sync_queue'].forEach((store) => {
        if (!db.objectStoreNames.contains(store)) db.createObjectStore(store, { keyPath: 'id' });
      });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return dbPromise;
}

function runTransaction(storeNames, action) {
  return openDB().then((db) => new Promise((resolve, reject) => {
    const tx = db.transaction([...new Set(storeNames)], 'readwrite');
    let result;
    tx.oncomplete = () => resolve(result);
    tx.onabort = () => reject(tx.error || new Error('A gravação local foi cancelada.'));
    tx.onerror = () => reject(tx.error || new Error('Falha ao gravar os dados locais.'));
    try {
      result = action(tx);
    } catch (error) {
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
  return data.session?.user || null;
}

async function localOwnerId(storeName) {
  if (!CLOUD_STORES.includes(storeName)) return null;
  if (!supabaseConfigured) return 'local';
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
  return rows.filter((row) => row.ownerId === ownerId)
    .map((row) => fromLocalRecord(storeName, row))
    .filter(Boolean);
}

async function readOneForOwner(storeName, recordId, ownerId) {
  if (!CLOUD_STORES.includes(storeName)) return readOneRaw(storeName, recordId);
  const row = await readOneRaw(storeName, localRecordKey(ownerId, storeName, recordId));
  return row?.ownerId === ownerId ? fromLocalRecord(storeName, row) : null;
}

function syncQueueEntry(storeName, recordId, value, ownerId, deleted = false) {
  return {
    id: `${ownerId}:${storeName}:${recordId}`,
    ownerId,
    storeName,
    recordId,
    payload: deleted ? null : value,
    deleted,
    updatedAt: value?.updatedAt || new Date().toISOString(),
  };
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

function recordTimestamp(value) {
  for (const candidate of [value?.updatedAt, value?.createdAt, value?.capturedAt, value?.reviewedAt]) {
    const timestamp = Date.parse(candidate || '');
    if (Number.isFinite(timestamp)) return timestamp;
  }
  return 0;
}

function withRecordTimestamp(value) {
  const updatedAt = value.updatedAt || value.createdAt || value.capturedAt || value.reviewedAt || new Date().toISOString();
  return { ...value, updatedAt };
}

async function writeLocalValue(storeName, value, ownerId) {
  const storedValue = CLOUD_STORES.includes(storeName)
    ? { ...value, id: localRecordKey(ownerId, storeName, value.id), recordId: value.id, ownerId }
    : value;
  await runTransaction([storeName], (tx) => tx.objectStore(storeName).put(storedValue));
}

async function deleteLocalValue(storeName, id, ownerId) {
  const localId = CLOUD_STORES.includes(storeName) ? localRecordKey(ownerId, storeName, id) : id;
  await runTransaction([storeName], (tx) => tx.objectStore(storeName).delete(localId));
}

async function upsertCloudRecord(userId, storeName, value) {
  const supabase = await getSupabaseClient();
  const key = getVaultKey(userId);
  const timestampedValue = withRecordTimestamp(value);
  const payload = { ...timestampedValue };
  let previousImagePath = '';
  if (storeName === 'notes') {
    previousImagePath = value.imagePath || '';
    delete payload.image;
    if (value.image instanceof Blob) {
      const imagePath = `${userId}/${value.id}.enc`;
      const { error: uploadError } = await supabase.storage
        .from(NOTE_IMAGE_BUCKET)
        .upload(imagePath, await encryptBlob(value.image, key, userId), {
          upsert: true,
          contentType: 'application/octet-stream',
        });
      if (uploadError) throw uploadError;
      payload.imagePath = imagePath;
    }
  }

  const { error } = await supabase.from('app_records').upsert({
    owner_id: userId,
    store_name: storeName,
    record_id: value.id,
    payload: await encryptPayload(payload, key, userId),
    updated_at: timestampedValue.updatedAt,
    deleted: false,
  }, { onConflict: 'owner_id,store_name,record_id' });
  if (error) throw error;
  if (previousImagePath && previousImagePath !== payload.imagePath) {
    const { error: removeError } = await supabase.storage
      .from(NOTE_IMAGE_BUCKET)
      .remove([previousImagePath]);
    if (removeError) throw removeError;
  }
}

async function deleteCloudRecord(userId, operation) {
  const supabase = await getSupabaseClient();
  const key = getVaultKey(userId);
  if (operation.storeName === 'notes') {
    const { data, error } = await supabase.from('app_records')
      .select('payload')
      .eq('owner_id', userId)
      .eq('store_name', operation.storeName)
      .eq('record_id', operation.recordId)
      .maybeSingle();
    if (error) throw error;
    const payload = await decryptPayload(data?.payload || {}, key, userId);
    if (payload?.imagePath) {
      const { error: imageError } = await supabase.storage
        .from(NOTE_IMAGE_BUCKET)
        .remove([payload.imagePath]);
      if (imageError) throw imageError;
    }
  }
  const { error } = await supabase.from('app_records').upsert({
    owner_id: userId,
    store_name: operation.storeName,
    record_id: operation.recordId,
    payload: await encryptPayload({}, key, userId),
    updated_at: operation.updatedAt,
    deleted: true,
  }, { onConflict: 'owner_id,store_name,record_id' });
  if (error) throw error;
}

async function pushPendingQueue(userId) {
  if (queuePushPromise) return queuePushPromise;
  queuePushPromise = (async () => {
    while (true) {
      const operations = (await readAllRaw('sync_queue')).filter((operation) => operation.ownerId === userId);
      if (!operations.length) return;
      for (const operation of operations) {
        await resolveQueuedOperation(userId, operation);
        await runTransaction(['sync_queue'], (tx) => tx.objectStore('sync_queue').delete(operation.id));
      }
    }
  })();
  try {
    await queuePushPromise;
  } finally {
    queuePushPromise = null;
  }
}

async function drainPendingQueue(userId) {
  while (true) {
    await pushPendingQueue(userId);
    const pending = (await readAllRaw('sync_queue')).some((operation) => operation.ownerId === userId);
    if (!pending) return;
  }
}

async function resolveQueuedOperation(userId, operation) {
  const supabase = await getSupabaseClient();
  const { data: remote, error } = await supabase.from('app_records')
    .select('store_name,record_id,payload,updated_at,deleted')
    .eq('owner_id', userId)
    .eq('store_name', operation.storeName)
    .eq('record_id', operation.recordId)
    .maybeSingle();
  if (error) throw error;

  const localTimestamp = Date.parse(operation.updatedAt || operation.payload?.updatedAt || '') || 0;
  const remoteTimestamp = Date.parse(remote?.updated_at || remote?.payload?.updatedAt || '') || 0;
  if (remote && remoteTimestamp > localTimestamp) {
    if (remote.deleted) await deleteLocalValue(operation.storeName, operation.recordId, userId);
    else {
      const value = await hydrateCloudRecord(remote, userId);
      await writeLocalValue(operation.storeName, value, userId);
      if (!isEncryptedPayload(remote.payload)) await upsertCloudRecord(userId, operation.storeName, value);
    }
    return;
  }

  if (operation.deleted) await deleteCloudRecord(userId, operation);
  else await upsertCloudRecord(userId, operation.storeName, operation.payload);
}

function scheduleQueuePush() {
  if (!supabaseConfigured || scheduledQueuePushPromise) return;
  let ownerId = '';
  let completed = false;
  scheduledQueuePushPromise = (async () => {
    try {
      const user = await currentUser();
      if (!user) return;
      ownerId = user.id;
      await drainPendingQueue(user.id);
      completed = true;
      saveLocalStatus('synced', '', user.id);
    } catch (error) {
      reportSyncError(error, ownerId);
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
  const payload = await decryptPayload(row.payload || {}, getVaultKey(userId), userId);
  const value = { ...(payload || {}), id: row.record_id };
  value.updatedAt ||= row.updated_at;
  if (row.store_name === 'notes' && value.imagePath) {
    const { data, error } = await supabase.storage.from(NOTE_IMAGE_BUCKET).download(value.imagePath);
    if (error) throw error;
    value.image = value.imagePath.endsWith('.enc')
      ? await decryptBlob(data, getVaultKey(userId), userId, value.imageType || 'application/octet-stream')
      : data;
    value.imageType ||= value.image.type;
  }
  return value;
}

async function getCloudStatus() {
  if (!supabaseConfigured) return { state: 'not-configured', pending: 0, lastSyncedAt: '' };
  const user = await currentUser();
  if (!user) return { state: 'signed-out', pending: 0, lastSyncedAt: '' };
  const [pending, saved] = await Promise.all([
    readAllRaw('sync_queue').then((operations) => operations.filter((operation) => operation.ownerId === user.id)),
    Promise.resolve(readSavedStatus(user.id)),
  ]);
  return {
    state: pending.length ? 'pending' : saved?.state || 'ready',
    pending: pending.length,
    lastSyncedAt: saved?.lastSyncedAt || '',
    message: saved?.message || '',
  };
}

async function syncWithSupabase() {
  let ownerId = '';
  try {
    if (!supabaseConfigured) throw new Error('Configure o projeto Supabase no arquivo .env.local primeiro.');
    const user = await currentUser();
    if (!user) throw new Error('Entre na sua conta antes de sincronizar com o Supabase.');
    ownerId = user.id;
    getVaultKey(user.id);
    saveLocalStatus('syncing', '', ownerId);
    await drainPendingQueue(user.id);
    const remoteRows = await fetchCloudRecords(user.id);

    const remoteByStore = new Map(CLOUD_STORES.map((store) => [store, new Map()]));
    for (const row of remoteRows || []) {
      if (remoteByStore.has(row.store_name)) {
        remoteByStore.get(row.store_name).set(row.record_id, row);
      }
    }

    for (const storeName of CLOUD_STORES) {
      const localRows = await readAllForOwner(storeName, user.id);
      const localById = new Map(localRows.map((row) => [row.id, row]));
      const remoteById = remoteByStore.get(storeName);
      const ids = new Set([...localById.keys(), ...remoteById.keys()]);

      for (const id of ids) {
        const local = localById.get(id);
        const remote = remoteById.get(id);
        if (!remote) {
          const value = withRecordTimestamp(local);
          await writeLocalValue(storeName, value, user.id);
          await upsertCloudRecord(user.id, storeName, value);
          continue;
        }

        const remoteTimestamp = Date.parse(remote.updated_at || remote.payload?.updatedAt || '') || 0;
        const localTimestamp = recordTimestamp(local);
        if (local && localTimestamp > remoteTimestamp) {
          const value = withRecordTimestamp(local);
          await writeLocalValue(storeName, value, user.id);
          await upsertCloudRecord(user.id, storeName, value);
        } else if (remote.deleted) {
          if (local) await deleteLocalValue(storeName, id, user.id);
        } else {
          const value = await hydrateCloudRecord(remote, user.id);
          await writeLocalValue(storeName, value, user.id);
          if (!isEncryptedPayload(remote.payload)) await upsertCloudRecord(user.id, storeName, value);
        }
      }
    }

    saveLocalStatus('synced', '', ownerId);
    return getCloudStatus();
  } catch (error) {
    reportSyncError(error, ownerId);
    throw error;
  }
}

async function getLegacyDataSummary() {
  const counts = await Promise.all(CLOUD_STORES.map(async (storeName) => {
    const rows = await readAllRaw(storeName);
    return [storeName, rows.filter((row) => row?.id != null && !row.ownerId && !row.recordId).length];
  }));
  return Object.fromEntries(counts.filter(([, count]) => count > 0));
}

async function claimLegacyDataForCurrentUser() {
  const user = await currentUser();
  if (!user) throw new Error('Entre na sua conta antes de transferir os dados antigos.');
  let total = 0;

  for (const storeName of CLOUD_STORES) {
    const rows = await readAllRaw(storeName);
    const existingIds = new Set(rows.map((row) => row.id));
    const legacyRows = rows.filter((row) => row?.id != null && !row.ownerId && !row.recordId)
      .filter((row) => !existingIds.has(localRecordKey(user.id, storeName, String(row.id))));
    if (!legacyRows.length) continue;

    await runTransaction([storeName, 'sync_queue'], (tx) => {
      const store = tx.objectStore(storeName);
      const queueStore = tx.objectStore('sync_queue');
      legacyRows.forEach((row) => {
        const value = withRecordTimestamp({ ...row, id: String(row.id) });
        store.delete(row.id);
        store.put({
          ...value,
          id: localRecordKey(user.id, storeName, value.id),
          recordId: value.id,
          ownerId: user.id,
        });
        queueStore.put(syncQueueEntry(storeName, value.id, value, user.id));
      });
    });
    total += legacyRows.length;
  }

  if (total) scheduleQueuePush();
  return total;
}

async function fetchCloudRecords(userId) {
  const supabase = await getSupabaseClient();
  const rows = [];
  const pageSize = 500;
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await supabase.from('app_records')
      .select('store_name,record_id,payload,updated_at,deleted')
      .eq('owner_id', userId)
      .range(from, from + pageSize - 1);
    if (error) throw error;
    rows.push(...data);
    if (data.length < pageSize) return rows;
  }
}

export const database = {
  async batch(operations) {
    if (!operations.length) return [];
    const cloudOperation = operations.find(({ store }) => CLOUD_STORES.includes(store));
    const ownerId = cloudOperation ? await localOwnerId(cloudOperation.store) : null;
    const values = operations.map(({ value }) => ({
      ...value,
      id: value.id || crypto.randomUUID(),
      updatedAt: new Date().toISOString(),
    }));
    const storedValues = operations.map(({ store }, index) => (
      CLOUD_STORES.includes(store)
        ? { ...values[index], id: localRecordKey(ownerId, store, values[index].id), recordId: values[index].id, ownerId }
        : values[index]
    ));
    const queue = supabaseConfigured ? operations.flatMap(({ store }, index) => (
      CLOUD_STORES.includes(store) ? [syncQueueEntry(store, values[index].id, values[index], ownerId)] : []
    )) : [];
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
      updatedAt: new Date().toISOString(),
    };
    const storedValue = CLOUD_STORES.includes(storeName)
      ? { ...saved, id: localRecordKey(ownerId, storeName, saved.id), recordId: saved.id, ownerId }
      : saved;
    const queue = supabaseConfigured && CLOUD_STORES.includes(storeName)
      ? [syncQueueEntry(storeName, saved.id, saved, ownerId)]
      : [];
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
    const queue = supabaseConfigured && CLOUD_STORES.includes(storeName)
      ? [syncQueueEntry(storeName, id, { updatedAt: new Date().toISOString() }, ownerId, true)]
      : [];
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
  getLegacyDataSummary,
  claimLegacyDataForCurrentUser,
};

export { getCloudStatus, syncWithSupabase };
