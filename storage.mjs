const memory = new Map();
const database = new Promise(resolve => {
  const request = indexedDB.open('list-notebook', 1);
  request.onupgradeneeded = () => request.result.createObjectStore('reports', { keyPath: 'key' });
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => resolve(null);
  request.onblocked = () => resolve(null);
}).catch(() => null);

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
  const records = await transaction('readonly', store => store.getAll()).catch(() => null);
  const merged = new Map((records || []).map(record => [record.key, record]));
  // A failed write must not hide a new draft or expose its older saved copy.
  for (const [key, record] of memory) merged.set(key, record);
  return {
    available: records !== null,
    reports: [...merged.values()].sort((a, b) => b.updated - a.updated)
  };
}

export async function getReport(key) {
  return memory.get(key) || await transaction('readonly', store => store.get(key));
}

export async function putReport(key, doc) {
  const record = { key, doc: structuredClone(doc), updated: Date.now() };
  memory.set(key, record);
  const result = await transaction('readwrite', store => store.put(record));
  // Do not retain large images after a successful write or shadow edits from another tab.
  if (result !== null && memory.get(key) === record) memory.delete(key);
  return result !== null;
}

export function newKey() {
  return globalThis.crypto?.randomUUID?.() || `report-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export async function deleteReport(id) {
  // A failed transaction must leave the in-memory copy recoverable.
  if (await database) await transaction('readwrite', store => store.delete(id));
  memory.delete(id);
  try {
    localStorage.removeItem('list:section:' + id);
    if (getPreference('active') === id) localStorage.removeItem('list:active');
  } catch {
    // Preferences may be blocked independently of IndexedDB.
  }
}
