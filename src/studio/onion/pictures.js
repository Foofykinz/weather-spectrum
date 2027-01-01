// Alex's own photos and logos, kept on his device only (IndexedDB "ws-onion"; nothing is uploaded).
// A post holds a picture's id and place; the picture itself is here. The last 12 used are kept, and
// any the post being worked on uses. Where the browser won't store anything (a private window), they
// last as long as the page is open.
const DB = 'ws-onion';
const STORE = 'pictures';
export const KEEP = 12;
const MAX_SIDE = 2000; // (the largest post is 1920 wide)
const MAX_FILE = 40e6;

const open = () =>
  new Promise((res, rej) => {
    const t = setTimeout(() => rej(new Error('storage')), 5000);
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' });
    req.onsuccess = () => {
      clearTimeout(t);
      req.result.onversionchange = () => req.result.close();
      res(req.result);
    };
    req.onerror = req.onblocked = () => {
      clearTimeout(t);
      rej(req.error || new Error('storage'));
    };
  });
async function run(mode, fn) {
  const db = await open();
  try {
    return await new Promise((res, rej) => {
      const tx = db.transaction(STORE, mode);
      const req = fn(tx.objectStore(STORE));
      tx.oncomplete = () => res(req?.result);
      tx.onerror = tx.onabort = () => rej(tx.error || new Error('storage'));
    });
  } finally {
    db.close();
  }
}
// A blob as an <img>, ready to draw (turned the right way up by the browser).
async function decode(blob) {
  const url = URL.createObjectURL(blob);
  const img = new Image();
  img.src = url;
  try {
    await img.decode();
    return { img, url };
  } catch (e) {
    URL.revokeObjectURL(url);
    throw e;
  }
}
// The file made no larger than a post needs; a see-through logo stays see-through.
async function shrink(file) {
  if (file.size > MAX_FILE) throw new Error('That file is too big. Use one under 40 MB.');
  let d;
  try {
    d = await decode(file);
  } catch {
    throw new Error("That picture couldn't be opened. Use a JPG or PNG.");
  }
  try {
    // (Some SVG logos state no size of their own.)
    const w0 = d.img.naturalWidth || 1000;
    const h0 = d.img.naturalHeight || 1000;
    const k = Math.min(1, MAX_SIDE / Math.max(w0, h0));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w0 * k));
    c.height = Math.max(1, Math.round(h0 * k));
    c.getContext('2d').drawImage(d.img, 0, 0, c.width, c.height);
    const blob = await new Promise((res) => c.toBlob(res, file.type === 'image/jpeg' ? 'image/jpeg' : 'image/png', 0.92));
    const out = { blob, ratio: c.width / c.height };
    c.width = c.height = 0;
    if (!blob) throw new Error("That picture couldn't be opened. Use a JPG or PNG.");
    return out;
  } finally {
    URL.revokeObjectURL(d.url);
  }
}

// .get(id) -> an image to draw | null (still loading) | 'missing'; .list() -> [{ id, url, ratio }] newest first;
// .add(file) -> { id, ratio, kept }; .use(id); .remove(id); .dispose(). onChange: something loaded.
export function createPictures(onChange) {
  const held = new Map(); // id -> { img, url, ratio, used }
  let ready = false;
  let gone = false;
  const hold = async (row) => {
    const d = await decode(row.blob);
    if (gone) return URL.revokeObjectURL(d.url);
    held.set(row.id, { ...d, ratio: row.ratio, used: row.used, blob: row.blob });
    return null;
  };
  (async () => {
    const rows = await run('readonly', (s) => s.getAll()).catch(() => []);
    await Promise.all(rows.map((r) => hold(r).catch(() => {})));
    ready = true;
    if (!gone) onChange();
  })();
  const store = (id) => {
    const h = held.get(id);
    return run('readwrite', (s) => s.put({ id, blob: h.blob, ratio: h.ratio, used: h.used }));
  };
  const drop = (id) => {
    const h = held.get(id);
    if (h) URL.revokeObjectURL(h.url);
    held.delete(id);
    return run('readwrite', (s) => s.delete(id)).catch(() => {});
  };
  return {
    get: (id) => held.get(id)?.img || (ready ? 'missing' : null),
    list: () => [...held].map(([id, h]) => ({ id, url: h.url, ratio: h.ratio, used: h.used })).sort((a, b) => b.used - a.used),
    async add(file, inUse = []) {
      const { blob, ratio } = await shrink(file);
      const id = `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
      await hold({ id, blob, ratio, used: Date.now() });
      const kept = await store(id).then(() => true, () => false);
      for (const old of this.list().filter((p) => p.id !== id && !inUse.includes(p.id)).slice(KEEP - 1)) drop(old.id);
      if (!gone) onChange();
      return { id, ratio, kept };
    },
    use(id) {
      const h = held.get(id);
      if (!h) return;
      h.used = Date.now();
      store(id).catch(() => {});
    },
    async remove(id) {
      await drop(id);
      if (!gone) onChange();
    },
    dispose() {
      gone = true;
      for (const h of held.values()) URL.revokeObjectURL(h.url);
      held.clear();
    },
  };
}
