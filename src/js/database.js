import { getSupabaseClient, supabaseConfigured } from './supabase.js';

const DB_NAME = 'paula-frutuoso-db';
const DB_VERSION = 4;
const CLOUD_STORES = ['clients', 'products', 'sales', 'payments', 'activities', 'notes', 'expense_sheets'];
const NOTE_IMAGE_BUCKET = 'note-images';
const CLOUD_STATUS_KEY = 'pf-supabase-status';
let dbPromise;
let queuePushPromise;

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

function readAll(storeName) {
  return openDB().then((db) => new Promise((resolve, reject) => {
    const request = db.transaction(storeName, 'readonly').objectStore(storeName).getAll();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  }));
}

function readOne(storeName, id) {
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

function syncQueueEntry(storeName, recordId, value, deleted = false) {
  return {
    id: `${storeName}:${recordId}`,
    storeName,
    recordId,
    payload: deleted ? null : value,
    deleted,
    updatedAt: value?.updatedAt || new Date().toISOString(),
  };
}

function saveLocalStatus(state, error = '') {
  const previous = readSavedStatus();
  const status = {
    state,
    message: error,
    updatedAt: new Date().toISOString(),
    lastSyncedAt: state === 'synced' ? new Date().toISOString() : previous?.lastSyncedAt || '',
  };
  localStorage.setItem(CLOUD_STATUS_KEY, JSON.stringify(status));
  window.dispatchEvent(new CustomEvent('pf-supabase-sync-status', { detail: status }));
  return status;
}

function readSavedStatus() {
  try {
    return JSON.parse(localStorage.getItem(CLOUD_STATUS_KEY) || 'null');
  } catch {
    return null;
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', scheduleQueuePush);
}

function reportSyncError(error) {
  const message = error?.message || 'Erro desconhecido ao sincronizar.';
  saveLocalStatus('error', message);
  window.dispatchEvent(new CustomEvent('pf-supabase-sync-error', { detail: { message } }));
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

async function writeLocalValue(storeName, value) {
  await runTransaction([storeName], (tx) => tx.objectStore(storeName).put(value));
}

async function deleteLocalValue(storeName, id) {
  await runTransaction([storeName], (tx) => tx.objectStore(storeName).delete(id));
}

async function upsertCloudRecord(userId, storeName, value) {
  const supabase = await getSupabaseClient();
  const timestampedValue = withRecordTimestamp(value);
  const payload = { ...timestampedValue };
  if (storeName === 'notes') {
    delete payload.image;
    if (value.image instanceof Blob) {
      const imagePath = `${userId}/${value.id}`;
      const { error: uploadError } = await supabase.storage
        .from(NOTE_IMAGE_BUCKET)
        .upload(imagePath, value.image, {
          upsert: true,
          contentType: value.imageType || value.image.type || 'application/octet-stream',
        });
      if (uploadError) throw uploadError;
      payload.imagePath = imagePath;
    }
  }

  const { error } = await supabase.from('app_records').upsert({
    owner_id: userId,
    store_name: storeName,
    record_id: value.id,
    payload,
    updated_at: timestampedValue.updatedAt,
    deleted: false,
  }, { onConflict: 'owner_id,store_name,record_id' });
  if (error) throw error;
}

async function deleteCloudRecord(userId, operation) {
  const supabase = await getSupabaseClient();
  if (operation.storeName === 'notes') {
    const { data, error } = await supabase.from('app_records')
      .select('payload')
      .eq('owner_id', userId)
      .eq('store_name', operation.storeName)
      .eq('record_id', operation.recordId)
      .maybeSingle();
    if (error) throw error;
    if (data?.payload?.imagePath) {
      const { error: imageError } = await supabase.storage
        .from(NOTE_IMAGE_BUCKET)
        .remove([data.payload.imagePath]);
      if (imageError) throw imageError;
    }
  }
  const { error } = await supabase.from('app_records').upsert({
    owner_id: userId,
    store_name: operation.storeName,
    record_id: operation.recordId,
    payload: {},
    updated_at: operation.updatedAt,
    deleted: true,
  }, { onConflict: 'owner_id,store_name,record_id' });
  if (error) throw error;
}

async function pushPendingQueue(userId) {
  if (queuePushPromise) return queuePushPromise;
  queuePushPromise = (async () => {
    while (true) {
      const operations = await readAll('sync_queue');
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
    if (!(await readAll('sync_queue')).length) return;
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
    if (remote.deleted) await deleteLocalValue(operation.storeName, operation.recordId);
    else await writeLocalValue(operation.storeName, await hydrateCloudRecord(remote));
    return;
  }

  if (operation.deleted) await deleteCloudRecord(userId, operation);
  else await upsertCloudRecord(userId, operation.storeName, operation.payload);
}

function scheduleQueuePush() {
  if (!supabaseConfigured) return;
  currentUser()
    .then(async (user) => {
      if (!user) return;
      await drainPendingQueue(user.id);
      saveLocalStatus('synced');
    })
    .catch(reportSyncError);
}

async function hydrateCloudRecord(row) {
  const supabase = await getSupabaseClient();
  const value = { ...(row.payload || {}), id: row.record_id };
  value.updatedAt ||= row.updated_at;
  if (row.store_name === 'notes' && value.imagePath) {
    const { data, error } = await supabase.storage.from(NOTE_IMAGE_BUCKET).download(value.imagePath);
    if (error) throw error;
    value.image = data;
    value.imageType = data.type || value.imageType;
  }
  return value;
}

async function getCloudStatus() {
  if (!supabaseConfigured) return { state: 'not-configured', pending: 0, lastSyncedAt: '' };
  const [user, pending] = await Promise.all([currentUser(), readAll('sync_queue')]);
  const saved = readSavedStatus();
  if (!user) return { state: 'signed-out', pending: pending.length, lastSyncedAt: saved?.lastSyncedAt || '' };
  return {
    state: pending.length ? 'pending' : saved?.state || 'ready',
    pending: pending.length,
    lastSyncedAt: saved?.lastSyncedAt || '',
    message: saved?.message || '',
  };
}

async function syncWithSupabase() {
  try {
    if (!supabaseConfigured) throw new Error('Configure o projeto Supabase no arquivo .env.local primeiro.');
    const user = await currentUser();
    if (!user) throw new Error('Entre na sua conta antes de sincronizar com o Supabase.');
    saveLocalStatus('syncing');
    await drainPendingQueue(user.id);
    const remoteRows = await fetchCloudRecords(user.id);

    const remoteByStore = new Map(CLOUD_STORES.map((store) => [store, new Map()]));
    for (const row of remoteRows || []) {
      if (remoteByStore.has(row.store_name)) {
        remoteByStore.get(row.store_name).set(row.record_id, row);
      }
    }

    for (const storeName of CLOUD_STORES) {
      const localRows = await readAll(storeName);
      const localById = new Map(localRows.map((row) => [row.id, row]));
      const remoteById = remoteByStore.get(storeName);
      const ids = new Set([...localById.keys(), ...remoteById.keys()]);

      for (const id of ids) {
        const local = localById.get(id);
        const remote = remoteById.get(id);
        if (!remote) {
          const value = withRecordTimestamp(local);
          await writeLocalValue(storeName, value);
          await upsertCloudRecord(user.id, storeName, value);
          continue;
        }

        const remoteTimestamp = Date.parse(remote.updated_at || remote.payload?.updatedAt || '') || 0;
        const localTimestamp = recordTimestamp(local);
        if (local && localTimestamp > remoteTimestamp) {
          const value = withRecordTimestamp(local);
          await writeLocalValue(storeName, value);
          await upsertCloudRecord(user.id, storeName, value);
        } else if (remote.deleted) {
          if (local) await deleteLocalValue(storeName, id);
        } else {
          const value = await hydrateCloudRecord(remote);
          await writeLocalValue(storeName, value);
        }
      }
    }

    saveLocalStatus('synced');
    return getCloudStatus();
  } catch (error) {
    reportSyncError(error);
    throw error;
  }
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
    const values = operations.map(({ value }) => ({
      ...value,
      id: value.id || crypto.randomUUID(),
      updatedAt: new Date().toISOString(),
    }));
    const queue = supabaseConfigured ? operations.flatMap(({ store }, index) => (
      CLOUD_STORES.includes(store) ? [syncQueueEntry(store, values[index].id, values[index])] : []
    )) : [];
    await runTransaction(
      [...operations.map(({ store }) => store), ...(queue.length ? ['sync_queue'] : [])],
      (tx) => {
        operations.forEach(({ store }, index) => tx.objectStore(store).put(values[index]));
        queue.forEach((entry) => tx.objectStore('sync_queue').put(entry));
      }
    );
    if (queue.length) scheduleQueuePush();
    return values;
  },
  async getAll(storeName) {
    return readAll(storeName);
  },
  async get(storeName, id) {
    return readOne(storeName, id);
  },
  async put(storeName, value) {
    const saved = {
      ...value,
      id: value.id || crypto.randomUUID(),
      updatedAt: new Date().toISOString(),
    };
    const queue = supabaseConfigured && CLOUD_STORES.includes(storeName)
      ? [syncQueueEntry(storeName, saved.id, saved)]
      : [];
    await runTransaction(
      [storeName, ...(queue.length ? ['sync_queue'] : [])],
      (tx) => {
        tx.objectStore(storeName).put(saved);
        queue.forEach((entry) => tx.objectStore('sync_queue').put(entry));
      }
    );
    if (queue.length) scheduleQueuePush();
    return saved;
  },
  async delete(storeName, id) {
    const queue = supabaseConfigured && CLOUD_STORES.includes(storeName)
      ? [syncQueueEntry(storeName, id, { updatedAt: new Date().toISOString() }, true)]
      : [];
    await runTransaction(
      [storeName, ...(queue.length ? ['sync_queue'] : [])],
      (tx) => {
        tx.objectStore(storeName).delete(id);
        queue.forEach((entry) => tx.objectStore('sync_queue').put(entry));
      }
    );
    if (queue.length) scheduleQueuePush();
  },
};

export { getCloudStatus, syncWithSupabase };
