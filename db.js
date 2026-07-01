// Kosha data layer — a small promise-based wrapper around IndexedDB.
// Stores: subjects, units, resources, quizzes, meta

const DB_NAME = 'kosha-db';
const DB_VERSION = 1;
let _dbPromise = null;

function openDb() {
  if (_dbPromise) return _dbPromise;
  _dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (e) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains('subjects')) {
        const s = db.createObjectStore('subjects', { keyPath: 'id' });
        s.createIndex('order', 'order');
      }
      if (!db.objectStoreNames.contains('units')) {
        const u = db.createObjectStore('units', { keyPath: 'id' });
        u.createIndex('subjectId', 'subjectId');
      }
      if (!db.objectStoreNames.contains('resources')) {
        const r = db.createObjectStore('resources', { keyPath: 'id' });
        r.createIndex('unitId', 'unitId');
      }
      if (!db.objectStoreNames.contains('quizzes')) {
        const q = db.createObjectStore('quizzes', { keyPath: 'id' });
        q.createIndex('unitId', 'unitId');
      }
      if (!db.objectStoreNames.contains('meta')) {
        db.createObjectStore('meta', { keyPath: 'key' });
      }
    };
    req.onsuccess = (e) => resolve(e.target.result);
    req.onerror = (e) => reject(e.target.error);
  });
  return _dbPromise;
}

function uid() {
  return (crypto.randomUUID ? crypto.randomUUID() : 'id-' + Date.now() + '-' + Math.random().toString(16).slice(2));
}

function tx(storeName, mode) {
  return openDb().then((db) => db.transaction(storeName, mode).objectStore(storeName));
}

function reqToPromise(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

const DB = {
  uid,

  async put(storeName, obj) {
    const store = await tx(storeName, 'readwrite');
    await reqToPromise(store.put(obj));
    return obj;
  },

  async get(storeName, id) {
    const store = await tx(storeName, 'readonly');
    return reqToPromise(store.get(id));
  },

  async delete(storeName, id) {
    const store = await tx(storeName, 'readwrite');
    return reqToPromise(store.delete(id));
  },

  async all(storeName) {
    const store = await tx(storeName, 'readonly');
    return reqToPromise(store.getAll());
  },

  async byIndex(storeName, indexName, value) {
    const store = await tx(storeName, 'readonly');
    const idx = store.index(indexName);
    return reqToPromise(idx.getAll(value));
  },

  async clearAll() {
    const db = await openDb();
    const names = ['subjects', 'units', 'resources', 'quizzes', 'meta'];
    await Promise.all(names.map((n) => new Promise((res, rej) => {
      const r = db.transaction(n, 'readwrite').objectStore(n).clear();
      r.onsuccess = res; r.onerror = () => rej(r.error);
    })));
  },

  // Cascade deletes -----------------------------------------------------
  async deleteSubjectCascade(subjectId) {
    const units = await DB.byIndex('units', 'subjectId', subjectId);
    for (const u of units) {
      await DB.deleteUnitCascade(u.id);
    }
    await DB.delete('subjects', subjectId);
  },

  async deleteUnitCascade(unitId) {
    const resources = await DB.byIndex('resources', 'unitId', unitId);
    for (const r of resources) await DB.delete('resources', r.id);
    const quizzes = await DB.byIndex('quizzes', 'unitId', unitId);
    for (const q of quizzes) await DB.delete('quizzes', q.id);
    await DB.delete('units', unitId);
  },

  // Storage estimate ------------------------------------------------------
  async estimateUsage() {
    if (navigator.storage && navigator.storage.estimate) {
      try {
        const { usage, quota } = await navigator.storage.estimate();
        return { usage, quota };
      } catch (e) { return null; }
    }
    return null;
  }
};
