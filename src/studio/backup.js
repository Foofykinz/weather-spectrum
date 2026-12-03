// Backups: everything Studio keeps in this browser (projects, designs, brand
// kits and, if you like, your files) in one file you can keep anywhere, and
// restoring from one. Nothing is uploaded.
//
// Format 2 (made now; .wsbackup): binary, so files are copied as they are
// instead of being read into memory and turned into text.
//   bytes 0-15   "WS-STUDIO-BACKUP"
//   bytes 16-19  format version (2), little-endian
//   bytes 20-23  manifest length in bytes
//   bytes 24-27  CRC-32 of the manifest
//   manifest     JSON: { format, version, created, projects, designs, brandKits,
//                snapshots, dataBytes, media: [{ id, name, type, created, offset, size, crc }] }
//   data         each file's bytes, one after another (offset from the start of data)
// Raw bytes inside records (a brand kit's font) are kept as { $bytes: base64 }.
//
// Format 1 (made before December 2026): one JSON file with files as base64.
// Still restored.
//
// Restoring checks everything first (checkBackup, each file's CRC-32) and adds
// what's new in one storage transaction: if anything fails, nothing is added.
// A project whose id is already here comes back as a copy ("restored"); a file,
// design or brand kit already here is left as it is. Nothing here is ever
// replaced or deleted by a restore.

import { run, runAll, projectIndexOf, newId } from './db.js';
import { migrateSnapshot } from './projects.js';
import { checkComposition } from './composition/document.js';

export const BACKUP_FORMAT = 'weather-spectrum-studio-backup';
export const BACKUP_VERSION = 2;
export const BACKUP_EXT = '.wsbackup';
const MAGIC = 'WS-STUDIO-BACKUP';
const HEAD = 28;
const MAX_FILE = 300e6; // as Studio's own limit for a clip

// ---------- bytes <-> base64, in pieces (large files never become one huge string at once)
function b64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
function unb64(str) {
  const bin = atob(str);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
// Records with raw bytes, as JSON (and back).
const enc = (v) => {
  if (v instanceof ArrayBuffer) return { $bytes: b64(new Uint8Array(v)) };
  if (ArrayBuffer.isView(v)) return { $bytes: b64(new Uint8Array(v.buffer, v.byteOffset, v.byteLength)) };
  if (Array.isArray(v)) return v.map(enc);
  if (v && typeof v === 'object' && !(v instanceof Blob)) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, enc(x)]));
  return v;
};
const dec = (v) => {
  if (Array.isArray(v)) return v.map(dec);
  if (v && typeof v === 'object') {
    if (typeof v.$bytes === 'string' && Object.keys(v).length === 1) return unb64(v.$bytes).buffer;
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, dec(x)]));
  }
  return v;
};

// ---------- CRC-32, read in pieces (a 300 MB clip is never held at once)
const TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
const crcAdd = (crc, bytes) => {
  let c = crc ^ 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
export const crc32 = (bytes) => crcAdd(0, bytes);
export async function crc32Blob(blob) {
  let crc = 0;
  const step = 4 << 20;
  for (let at = 0; at < blob.size; at += step) crc = crcAdd(crc, new Uint8Array(await blob.slice(at, at + step).arrayBuffer()));
  return crc;
}

// ---------- the file (no storage: tests use these directly)

// -> Blob. media: [{ id, name, type, created, blob }]. The files' bytes are referenced, not copied.
export async function packBackup({ projects = [], designs = [], brandKits = [], snapshots = [], media = [], created = Date.now() }, onProgress = () => {}) {
  const list = media.filter((m) => m?.blob);
  const entries = [];
  let offset = 0;
  for (const [i, m] of list.entries()) {
    onProgress(i, list.length);
    entries.push({ id: m.id, name: m.name || '', type: m.type || m.blob.type || '', created: m.created || 0, offset, size: m.blob.size, crc: await crc32Blob(m.blob) });
    offset += m.blob.size;
  }
  onProgress(list.length, list.length);
  const manifest = new TextEncoder().encode(
    JSON.stringify({ format: BACKUP_FORMAT, version: BACKUP_VERSION, created, projects: enc(projects), designs: enc(designs), brandKits: enc(brandKits), snapshots, dataBytes: offset, media: entries })
  );
  const head = new Uint8Array(HEAD);
  head.set(new TextEncoder().encode(MAGIC), 0);
  const view = new DataView(head.buffer);
  view.setUint32(16, BACKUP_VERSION, true);
  view.setUint32(20, manifest.length, true);
  view.setUint32(24, crc32(manifest), true);
  return new Blob([head, manifest, ...list.map((m) => m.blob)], { type: 'application/octet-stream' });
}

// Is this a Studio backup, and what in it can be restored? No DOM, no storage.
// b: the manifest (format 2) or the whole parsed file (format 1).
// -> { problems: [why the whole file can't be used], skipped: [what's left out and why], ok: { projects, designs, brandKits, media, snapshots } }
export function checkBackup(b) {
  const problems = [];
  const skipped = [];
  if (!b || typeof b !== 'object' || b.format !== BACKUP_FORMAT) return { problems: ["This isn't a Weather Spectrum Studio backup."], skipped, ok: null };
  if (b.version !== 1 && b.version !== 2) return { problems: [`This backup was made by a newer Studio (format ${b.version}). Update the page and try again.`], skipped, ok: null };
  const arr = (k) => (Array.isArray(b[k]) ? b[k] : (problems.push(`The backup's ${k} are damaged.`), []));
  const ok = { projects: [], designs: [], brandKits: [], media: [], snapshots: [] };
  for (const r of Array.isArray(b.snapshots) ? b.snapshots : []) if (r && typeof r.id === 'string' && typeof r.refId === 'string') ok.snapshots.push(r);
  for (const p of arr('projects')) {
    const name = typeof p?.name === 'string' ? p.name : 'A project';
    if (!p || typeof p.id !== 'string' || typeof p.state !== 'object' || !p.state) {
      skipped.push(`${name}: not a complete project`);
      continue;
    }
    try {
      const st = migrateSnapshot(p.state);
      const bad = st.composition ? checkComposition(st.composition) : [];
      if (bad.length) {
        skipped.push(`${name}: its design is damaged (${bad[0]})`);
        continue;
      }
      ok.projects.push({ ...p, name: String(p.name || 'Restored project').slice(0, 120) });
    } catch (err) {
      skipped.push(`${name}: it can't be read (${err.message})`);
    }
  }
  for (const d of arr('designs')) {
    if (d && Array.isArray(d.elements) && d.canvas) ok.designs.push(d);
    else skipped.push(`${d?.name || 'A design'}: not a complete design`);
  }
  for (const k of arr('brandKits')) {
    if (k && typeof k.id === 'string') ok.brandKits.push(k);
    else skipped.push('A brand kit: not complete');
  }
  const whole = (n) => Number.isSafeInteger(n) && n >= 0;
  for (const m of arr('media')) {
    const name = m?.name || 'A file';
    if (!m || typeof m.id !== 'string') skipped.push(`${name}: not complete`);
    else if (b.version === 1) {
      if (typeof m.data !== 'string') skipped.push(`${name}: not complete`);
      else if (m.data.length * 0.75 > MAX_FILE) skipped.push(`${name}: larger than Studio keeps`);
      else ok.media.push(m);
    } else if (!whole(m.offset) || !whole(m.size) || !whole(m.crc) || !whole(b.dataBytes) || m.offset + m.size > b.dataBytes) skipped.push(`${name}: not complete`);
    else if (m.size > MAX_FILE) skipped.push(`${name}: larger than Studio keeps`);
    else ok.media.push(m);
  }
  return { problems, skipped, ok };
}

const UNREADABLE = "This file can't be read as a Studio backup.";
async function headOf(file) {
  if (file.size < HEAD) return null;
  const head = new Uint8Array(await file.slice(0, HEAD).arrayBuffer());
  if (new TextDecoder().decode(head.subarray(0, 16)) !== MAGIC) return null;
  const view = new DataView(head.buffer);
  return { version: view.getUint32(16, true), length: view.getUint32(20, true), crc: view.getUint32(24, true) };
}

// Reads and checks a backup file (a File or Blob), format 2 or 1, without storage.
// -> { skipped, ok } where each ok.media entry has a blob (a part of the file, for format 2); throws when the file can't be used at all.
export async function readBackup(file, onProgress = () => {}) {
  const head = await headOf(file);
  let b;
  let dataAt = 0;
  if (head) {
    if (head.version > BACKUP_VERSION) throw new Error(`This backup was made by a newer Studio (format ${head.version}). Update the page and try again.`);
    if (HEAD + head.length > file.size) throw new Error('This backup file is incomplete (it ends early, as if saving or copying it was interrupted). Nothing was restored.');
    const bytes = new Uint8Array(await file.slice(HEAD, HEAD + head.length).arrayBuffer());
    if (crc32(bytes) !== head.crc) throw new Error('This backup file is damaged (its list of contents fails its check). Nothing was restored.');
    try {
      b = JSON.parse(new TextDecoder().decode(bytes));
    } catch {
      throw new Error(UNREADABLE);
    }
    dataAt = HEAD + head.length;
    if (b?.version === 2 && Number.isSafeInteger(b.dataBytes) && dataAt + b.dataBytes > file.size)
      throw new Error('This backup file is incomplete (it ends early, as if saving or copying it was interrupted). Nothing was restored.');
  } else {
    // Format 1: JSON (read whole; such files were made whole in memory too).
    try {
      b = JSON.parse(await file.text());
    } catch {
      throw new Error(UNREADABLE);
    }
    if (b?.version === 2) throw new Error(UNREADABLE); // format 2 only exists as the binary file
  }
  const { problems, skipped, ok } = checkBackup(b);
  if (problems.length && !ok) throw new Error(problems[0]);
  skipped.push(...problems);
  const media = [];
  for (const [i, m] of ok.media.entries()) {
    onProgress(i, ok.media.length);
    if (b.version === 1) {
      media.push({ ...m, blob: new Blob([unb64(m.data)], { type: m.type || '' }) });
      continue;
    }
    const blob = file.slice(dataAt + m.offset, dataAt + m.offset + m.size, m.type || '');
    if ((await crc32Blob(blob)) !== m.crc) skipped.push(`${m.name || 'A file'}: damaged in the backup (fails its check)`);
    else media.push({ ...m, blob });
  }
  return { skipped, ok: { ...ok, media } };
}

// ---------- with this browser's storage

// The backup file. media: include your files (they're most of the size).
// onProgress(done, total). -> { blob, counts, name }
export async function makeBackup({ media = true, onProgress = () => {} } = {}) {
  const [projects, designs, brandKits, files, snapshots] = await Promise.all([
    run('projects', 'readonly', (s) => s.getAll()),
    run('designs', 'readonly', (s) => s.getAll()).catch(() => []),
    run('brandKits', 'readonly', (s) => s.getAll()),
    media ? run('media', 'readonly', (s) => s.getAll()) : [],
    run('snapshots', 'readonly', (s) => s.getAll()).catch(() => []),
  ]);
  const list = (files || []).filter((m) => m?.blob);
  const blob = await packBackup({ projects: projects || [], designs: designs || [], brandKits: brandKits || [], snapshots: snapshots || [], media: list }, onProgress);
  return {
    blob,
    name: `studio-backup-${new Date().toISOString().slice(0, 10)}${BACKUP_EXT}`,
    counts: { projects: (projects || []).length, designs: (designs || []).length, brandKits: (brandKits || []).length, media: list.length },
  };
}

// Restores from a backup file (a File or Blob). -> { added: { projects, designs, brandKits, media }, kept, skipped }
// Everything is checked first, then written in one transaction: all of it or none.
export async function restoreBackup(file, { onProgress = () => {} } = {}) {
  const { skipped, ok } = await readBackup(file, (d, t) => onProgress(d, t, 'checking'));
  const stores = ['projects', 'projectIndex', 'media', 'brandKits', 'designs', 'snapshots'];
  const keys = (s) => run(s, 'readonly', (st) => st.getAllKeys()).then((k) => new Set(k || []));
  const [P, M, K, D, S] = await Promise.all(['projects', 'media', 'brandKits', 'designs', 'snapshots'].map(keys));
  const added = { projects: 0, designs: 0, brandKits: 0, media: 0 };
  let kept = 0;
  const total = ok.media.length + ok.projects.length + ok.designs.length + ok.brandKits.length;
  onProgress(0, total, 'saving');
  // Decoded before the transaction: nothing may wait inside it.
  const projects = ok.projects.map((p) => {
    const rec = dec(p);
    return P.has(p.id) ? { ...rec, id: newId(), name: `${rec.name} (restored)` } : rec;
  });
  await runAll(stores, 'readwrite', (st) => {
    for (const r of ok.snapshots) if (!S.has(r.id)) st.snapshots.put(r);
    for (const m of ok.media) {
      if (M.has(m.id)) kept++;
      else {
        st.media.put({ id: m.id, name: m.name || '', type: m.blob.type || m.type || '', blob: m.blob, created: m.created || Date.now() });
        added.media++;
      }
    }
    for (const k of ok.brandKits) {
      if (K.has(k.id)) kept++;
      else {
        st.brandKits.put(dec(k));
        added.brandKits++;
      }
    }
    for (const d of ok.designs) {
      if (d.id != null && D.has(d.id)) kept++;
      else {
        st.designs.put({ ...dec(d), id: d.id ?? newId() });
        added.designs++;
      }
    }
    for (const p of projects) {
      st.projects.put(p);
      st.projectIndex.put(projectIndexOf(p));
      added.projects++;
    }
  });
  onProgress(total, total, 'saving');
  return { added, kept, skipped };
}
