// Backups: everything Studio keeps in this browser (projects, designs, brand
// kits and, if you like, your files) in one file you can keep anywhere, and
// restoring from one. Nothing is uploaded.
//
// The file is JSON: { format, version, created, projects, designs, brandKits,
// snapshots (products kept as they were), media: [{ id, name, type, created, data (base64) }] }. Raw bytes in records
// (a brand kit's font) are kept as { $bytes: base64 }.
//
// Restoring checks everything first (checkBackup) and adds what's new: a
// project whose id is already here comes back as a copy ("restored"); a
// file, design or brand kit already here is left as it is. Nothing here is
// ever replaced or deleted by a restore.

import { run, runAll } from './db.js';
import { putProject, migrateSnapshot } from './projects.js';
import { checkComposition } from './composition/document.js';
import { newId } from './db.js';

export const BACKUP_FORMAT = 'weather-spectrum-studio-backup';
export const BACKUP_VERSION = 1;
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

// The backup file. media: include your files (they're most of the size).
// onProgress(done, total). -> { blob, counts }
export async function makeBackup({ media = true, onProgress = () => {} } = {}) {
  const [projects, designs, brandKits, files, snapshots] = await Promise.all([
    run('projects', 'readonly', (s) => s.getAll()),
    run('designs', 'readonly', (s) => s.getAll()).catch(() => []),
    run('brandKits', 'readonly', (s) => s.getAll()),
    media ? run('media', 'readonly', (s) => s.getAll()) : [],
    run('snapshots', 'readonly', (s) => s.getAll()).catch(() => []),
  ]);
  const parts = [
    `{"format":${JSON.stringify(BACKUP_FORMAT)},"version":${BACKUP_VERSION},"created":${Date.now()},`,
    `"projects":${JSON.stringify(enc(projects || []))},`,
    `"designs":${JSON.stringify(enc(designs || []))},`,
    `"brandKits":${JSON.stringify(enc(brandKits || []))},`,
    `"snapshots":${JSON.stringify(snapshots || [])},`,
    '"media":[',
  ];
  const list = files || [];
  for (const [i, m] of list.entries()) {
    onProgress(i, list.length);
    if (!m?.blob) continue;
    const data = b64(new Uint8Array(await m.blob.arrayBuffer()));
    parts.push(`${i ? ',' : ''}${JSON.stringify({ id: m.id, name: m.name || '', type: m.type || m.blob.type || '', created: m.created || 0, data })}`);
  }
  onProgress(list.length, list.length);
  parts.push(']}');
  return { blob: new Blob(parts, { type: 'application/json' }), counts: { projects: (projects || []).length, designs: (designs || []).length, brandKits: (brandKits || []).length, media: list.length } };
}

// Is this a Studio backup, and what in it can be restored? No DOM, no storage.
// -> { problems: [why the whole file can't be used], skipped: [what's left out and why], ok: { projects, designs, brandKits, media } }
export function checkBackup(b) {
  const problems = [];
  const skipped = [];
  if (!b || typeof b !== 'object' || b.format !== BACKUP_FORMAT) return { problems: ["This isn't a Weather Spectrum Studio backup."], skipped, ok: null };
  if (b.version !== BACKUP_VERSION) return { problems: [`This backup was made by a newer Studio (format ${b.version}). Update the page and try again.`], skipped, ok: null };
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
  for (const m of arr('media')) {
    if (!m || typeof m.id !== 'string' || typeof m.data !== 'string') skipped.push(`${m?.name || 'A file'}: not complete`);
    else if (m.data.length * 0.75 > MAX_FILE) skipped.push(`${m.name || 'A file'}: larger than Studio keeps`);
    else ok.media.push(m);
  }
  return { problems, skipped, ok };
}

// Restores from a backup file (a File or Blob). -> { added: { projects, designs, brandKits, media }, kept, skipped }
export async function restoreBackup(file, { onProgress = () => {} } = {}) {
  let b;
  try {
    b = JSON.parse(await file.text());
  } catch {
    throw new Error("This file can't be read as a Studio backup.");
  }
  const { problems, skipped, ok } = checkBackup(b);
  if (problems.length && !ok) throw new Error(problems[0]);
  if (problems.length) skipped.push(...problems);
  const [haveProjects, haveMedia, haveKits, haveDesigns] = await Promise.all([
    run('projects', 'readonly', (s) => s.getAllKeys()),
    run('media', 'readonly', (s) => s.getAllKeys()),
    run('brandKits', 'readonly', (s) => s.getAllKeys()),
    run('designs', 'readonly', (s) => s.getAllKeys()).catch(() => []),
  ]);
  const has = (list) => new Set(list || []);
  const [P, M, K, D] = [has(haveProjects), has(haveMedia), has(haveKits), has(haveDesigns)];
  const added = { projects: 0, designs: 0, brandKits: 0, media: 0 };
  let kept = 0;
  const total = ok.media.length + ok.projects.length + ok.designs.length + ok.brandKits.length;
  let done = 0;
  const step = () => onProgress(++done, total);
  // Kept product versions and files first: the projects that use them then open with them.
  const haveSnaps = has(await run('snapshots', 'readonly', (s) => s.getAllKeys()).catch(() => []));
  for (const r of ok.snapshots) if (!haveSnaps.has(r.id)) await run('snapshots', 'readwrite', (s) => s.put(r));
  for (const m of ok.media) {
    if (M.has(m.id)) kept++;
    else {
      const blob = new Blob([unb64(m.data)], { type: m.type || '' });
      await run('media', 'readwrite', (s) => s.put({ id: m.id, name: m.name || '', type: blob.type, blob, created: m.created || Date.now() }));
      added.media++;
    }
    step();
  }
  for (const k of ok.brandKits) {
    if (K.has(k.id)) kept++;
    else {
      await run('brandKits', 'readwrite', (s) => s.put(dec(k)));
      added.brandKits++;
    }
    step();
  }
  for (const d of ok.designs) {
    if (d.id != null && D.has(d.id)) kept++;
    else {
      await runAll(['designs'], 'readwrite', (st) => st.designs.put({ ...dec(d), id: d.id ?? newId() }));
      added.designs++;
    }
    step();
  }
  for (const p of ok.projects) {
    const rec = dec(p);
    await putProject(P.has(p.id) ? { ...rec, id: newId(), name: `${rec.name} (restored)` } : rec);
    added.projects++;
    step();
  }
  return { added, kept, skipped };
}
