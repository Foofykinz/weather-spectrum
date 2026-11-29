// Saved Studio projects, kept in this browser (IndexedDB): nothing is
// uploaded. A project is { id, name, created, updated, template, label,
// state, preview }, where state is the editor snapshot (see Studio.jsx):
// data choices, your wording and design, kept apart. The data itself is not
// stored: it loads again from the source when the project opens.

const DB = 'ws-studio';
const STORE = 'projects';
let dbPromise = null;

function open() {
  if (typeof indexedDB === 'undefined') return Promise.reject(new Error("Projects can't be saved in this browser."));
  dbPromise ||= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE, { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => {
      dbPromise = null;
      reject(new Error("Projects can't be saved in this browser window (private browsing or storage turned off)."));
    };
  });
  return dbPromise;
}

async function run(mode, fn) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const req = fn(tx.objectStore(STORE));
    tx.oncomplete = () => resolve(req?.result);
    tx.onerror = () => reject(tx.error || new Error("The project couldn't be saved."));
    tx.onabort = () => reject(tx.error || new Error('Storage is full. Delete a few projects and try again.'));
  });
}

export const listProjects = () => run('readonly', (s) => s.getAll()).then((list) => (list || []).sort((a, b) => b.updated - a.updated));
export const getProject = (id) => run('readonly', (s) => s.get(id));
export const putProject = (p) => run('readwrite', (s) => s.put(p)).then(() => p);
export const deleteProject = (id) => run('readwrite', (s) => s.delete(id));
export const newProjectId = () => (crypto.randomUUID ? crypto.randomUUID() : `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`);

// A small picture of the preview for the project list.
export function previewOf(canvas, width = 240) {
  if (!canvas?.width) return null;
  try {
    const c = document.createElement('canvas');
    c.width = width;
    c.height = Math.round((canvas.height / canvas.width) * width);
    c.getContext('2d').drawImage(canvas, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.72);
  } catch {
    return null;
  }
}
