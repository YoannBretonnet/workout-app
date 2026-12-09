// Accès IndexedDB. Schéma versionné : toute évolution passe par une migration
// dans upgrade(), jamais par une suppression de données.

export const DB_NAME = 'workout-app';
export const DB_VERSION = 1;

export const STORES = {
  settings: { keyPath: 'key' },
  exercises: { keyPath: 'id' },
  templates: { keyPath: 'id' },
  workouts: { keyPath: 'id', indexes: ['startedAt', 'status'] },
  sets: { keyPath: 'id', indexes: ['workoutId', 'exerciseId'] },
  results: { keyPath: 'id', indexes: ['workoutId', 'exerciseId'] },
  progression: { keyPath: 'exerciseId' },
  milestones: { keyPath: 'id', indexes: ['exerciseId'] },
  bodyweight: { keyPath: 'id', indexes: ['date'] },
  reviews: { keyPath: 'id' },
  media: { keyPath: 'id', indexes: ['exerciseId'] },
};

function upgrade(db, oldVersion) {
  if (oldVersion < 1) {
    for (const [name, def] of Object.entries(STORES)) {
      const store = db.createObjectStore(name, { keyPath: def.keyPath });
      for (const idx of def.indexes ?? []) store.createIndex(idx, idx);
    }
  }
  // Migrations futures : if (oldVersion < 2) { ... }
}

function req(r) {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

function done(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('Transaction annulée'));
  });
}

export class Database {
  constructor(idb) {
    this.idb = idb;
  }

  static async open(factory = globalThis.indexedDB, name = DB_NAME) {
    const r = factory.open(name, DB_VERSION);
    r.onupgradeneeded = (e) => upgrade(r.result, e.oldVersion);
    const idb = await req(r);
    return new Database(idb);
  }

  close() {
    this.idb.close();
  }

  async get(store, key) {
    const tx = this.idb.transaction(store);
    return req(tx.objectStore(store).get(key));
  }

  async getAll(store) {
    const tx = this.idb.transaction(store);
    return req(tx.objectStore(store).getAll());
  }

  async getAllBy(store, index, value) {
    const tx = this.idb.transaction(store);
    return req(tx.objectStore(store).index(index).getAll(value));
  }

  async put(store, value) {
    const tx = this.idb.transaction(store, 'readwrite');
    tx.objectStore(store).put(value);
    await done(tx);
    return value;
  }

  async putMany(store, values) {
    const tx = this.idb.transaction(store, 'readwrite');
    const s = tx.objectStore(store);
    for (const v of values) s.put(v);
    await done(tx);
  }

  async delete(store, key) {
    const tx = this.idb.transaction(store, 'readwrite');
    tx.objectStore(store).delete(key);
    await done(tx);
  }

  async clear(store) {
    const tx = this.idb.transaction(store, 'readwrite');
    tx.objectStore(store).clear();
    await done(tx);
  }

  // Remplace le contenu de plusieurs magasins en une seule transaction (restauration).
  async replaceAll(data) {
    const names = Object.keys(STORES);
    const tx = this.idb.transaction(names, 'readwrite');
    for (const name of names) {
      const s = tx.objectStore(name);
      s.clear();
      for (const v of data[name] ?? []) s.put(v);
    }
    await done(tx);
  }
}

export function uid() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
