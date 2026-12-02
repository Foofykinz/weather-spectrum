// Studio's storage in this browser (IndexedDB): saved projects and brand
// kits. Nothing is uploaded.

const DB = 'ws-studio';
const VERSION = 4; // 1: projects; 2: + brandKits; 3: + media (your audio files); 4: + designs (your layouts and components)
const STORES = ['projects', 'brandKits', 'media', 'designs'];
let dbPromise = null;

function open() {
  if (typeof indexedDB === 'undefined') return Promise.reject(new Error("Studio can't save in this browser."));
  dbPromise ||= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, VERSION);
    req.onupgradeneeded = () => {
      for (const s of STORES) if (!req.result.objectStoreNames.contains(s)) req.result.createObjectStore(s, { keyPath: 'id' });
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => {
        db.close(); // another tab is upgrading
        dbPromise = null;
      };
      resolve(db);
    };
    req.onblocked = () => reject(new Error('Close the other Studio tabs and try again.'));
    req.onerror = () => {
      dbPromise = null;
      reject(new Error("Studio can't save in this browser window (private browsing or storage turned off)."));
    };
  });
  return dbPromise;
}

// run('projects', 'readwrite', (store) => store.put(x)) -> the request's result.
export async function run(store, mode, fn) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, mode);
    const req = fn(tx.objectStore(store));
    tx.oncomplete = () => resolve(req?.result);
    tx.onerror = () => reject(tx.error || new Error("That couldn't be saved."));
    tx.onabort = () => reject(tx.error || new Error('Storage is full. Delete a few projects and try again.'));
  });
}

export const newId = () => (crypto.randomUUID ? crypto.randomUUID() : `i${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`);
