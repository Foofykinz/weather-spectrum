// Studio's storage in this browser (IndexedDB): saved projects, brand kits,
// your files, designs and kept data. Nothing is uploaded.

const DB = 'ws-studio';
// 1: projects; 2: + brandKits; 3: + media (your files); 4: + designs (your layouts and components);
// 5: + projectIndex (what the project list shows, apart from each project's body) and
//    snapshots (data kept as it was: pinned map products).
const VERSION = 5;
const STORES = ['projects', 'brandKits', 'media', 'designs', 'projectIndex', 'snapshots'];
let dbPromise = null;

// What the project list shows of a project (never its body).
export const projectIndexOf = (p) => ({
  id: p.id,
  name: p.name,
  label: p.label || '',
  template: p.template || null,
  created: p.created || 0,
  updated: p.updated || 0,
  preview: p.preview || null,
  forecast: !!p.state?.forecast,
  rev: p.rev || null, // the saved revision (projects.js), for syncing without reading bodies
});

function open() {
  if (typeof indexedDB === 'undefined') return Promise.reject(new Error("Studio can't save in this browser."));
  dbPromise ||= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      const fresh = !db.objectStoreNames.contains('projectIndex');
      for (const s of STORES) if (!db.objectStoreNames.contains(s)) db.createObjectStore(s, { keyPath: 'id' });
      // The index, from the projects already saved (in the same upgrade, so it's never half made).
      if (fresh && db.objectStoreNames.contains('projects')) {
        const tx = req.transaction;
        const index = tx.objectStore('projectIndex');
        tx.objectStore('projects').openCursor().onsuccess = (e) => {
          const c = e.target.result;
          if (!c) return;
          index.put(projectIndexOf(c.value));
          c.continue();
        };
      }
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

// Storage running out, said plainly (with how much is used, when the browser tells).
export const FULL = 'Storage in this browser is full.';
async function fullMessage() {
  let used = '';
  try {
    const e = await navigator.storage?.estimate?.();
    if (e?.usage) used = ` Studio is using ${Math.round(e.usage / 1048576)} MB of about ${Math.round((e.quota || 0) / 1048576)} MB.`;
  } catch {
    // no estimate
  }
  return `${FULL}${used} Delete projects or files you no longer need (My projects, Library > Media), or save a backup and clear old work.`;
}
const failed = async (err, fallback) => {
  if (err?.name === 'QuotaExceededError' || /quota/i.test(err?.message || '')) return new Error(await fullMessage());
  return err instanceof Error && err.message ? err : new Error(fallback);
};

// run('projects', 'readwrite', (store) => store.put(x)) -> the request's result.
export async function run(store, mode, fn) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, mode);
    const req = fn(tx.objectStore(store));
    tx.oncomplete = () => resolve(req?.result);
    tx.onerror = () => failed(tx.error, "That couldn't be saved.").then(reject);
    tx.onabort = () => failed(tx.error, 'Storage is full. Delete a few projects and try again.').then(reject);
  });
}
// Several stores in one transaction (all written or none): runAll(['a', 'b'], 'readwrite', ({ a, b }) => ...).
export async function runAll(stores, mode, fn) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(stores, mode);
    let out;
    try {
      out = fn(Object.fromEntries(stores.map((s) => [s, tx.objectStore(s)])));
    } catch (err) {
      // Nothing already asked for in this transaction is kept.
      try {
        tx.abort();
      } catch {
        // already finished
      }
      reject(err);
      return;
    }
    tx.oncomplete = () => resolve(out?.result ?? out);
    tx.onerror = () => failed(tx.error, "That couldn't be saved.").then(reject);
    tx.onabort = () => failed(tx.error, 'Storage is full. Delete a few projects and try again.').then(reject);
  });
}

export const newId = () => (crypto.randomUUID ? crypto.randomUUID() : `i${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`);
