const memory = new Map();
const database = typeof indexedDB === 'undefined' ? Promise.resolve(null) : new Promise(resolve => {
  const request = indexedDB.open('list-notebook', 1);
  request.onupgradeneeded = () => request.result.createObjectStore('reports', { keyPath: 'key' });
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => resolve(null);
  request.onblocked = () => resolve(null);
});

export function getPreference(name) {
  try {
    return localStorage.getItem('list:' + name);
  } catch {
    return null;
  }
}

export function setPreference(name, value) {
  try {
    localStorage.setItem('list:' + name, value);
  } catch {
    // The editor can still export projects when browser preferences are unavailable.
  }
}

async function transaction(mode, operation) {
  const db = await database;
  if (!db) return null;
  return new Promise((resolve, reject) => {
    const tx = db.transaction('reports', mode);
    const request = operation(tx.objectStore('reports'));
    tx.oncomplete = () => resolve(request.result);
    tx.onabort = () => reject(tx.error || new Error('Хранилище недоступно.'));
  });
}

export async function listReports() {
  const records = await transaction('readonly', store => store.getAll());
  return (records || [...memory.values()]).sort((a, b) => b.updated - a.updated);
}

export async function getReport(key) {
  return memory.get(key) || await transaction('readonly', store => store.get(key));
}

export async function putReport(key, doc) {
  const record = { key, doc: structuredClone(doc), updated: Date.now() };
  memory.set(key, record);
  const result = await transaction('readwrite', store => store.put(record));
  return result !== null;
}

export function newKey() {
  return globalThis.crypto?.randomUUID?.() || `report-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}
