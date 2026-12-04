// Saved Studio projects, kept in this browser (IndexedDB): nothing is
// uploaded. A project is { id, name, created, updated, template, label,
// state, preview }, where state is the editor snapshot (see Studio.jsx):
// data choices, your wording and design, kept apart. The data itself is not
// stored: it loads again from the source when the project opens.
// The list reads only the index (projectIndex: name, label, dates, picture),
// so it stays quick however big the projects are; a body loads when opened.

import { run as runIn, runAll, newId, projectIndexOf } from './db.js';
import { migrateForecast } from './forecast/model.js';

// The editor snapshot's version. 1: the original; 2: + forecast (a custom
// forecast document, or null); 3: your layers become a composition document
// (composition/migrate.js toSnapshotV3, run by Studio, which knows each
// shape's layout). Older snapshots are brought up to date when a project
// opens, so every saved project keeps opening; the stored one is replaced
// only when the project is saved again.
export const SNAPSHOT_VERSION = 3;
export function migrateSnapshot(st) {
  if (!st || typeof st !== 'object') return st;
  let s = { ...st };
  if (!s.v || s.v < 2) s = { ...s, v: 2, forecast: null };
  if (s.forecast) s.forecast = migrateForecast(s.forecast);
  return s;
}

const run = (mode, fn) => runIn('projects', mode, fn);

// -> [{ id, name, label, template, created, updated, preview, forecast }] newest first.
export async function listProjects() {
  const [index, ids] = await runAll(['projectIndex', 'projects'], 'readonly', (st) => {
    const a = st.projectIndex.getAll();
    const b = st.projects.getAllKeys();
    return { get result() {
      return [a.result, b.result];
    } };
  });
  let list = index || [];
  // A project saved without its index entry (written by an older copy of Studio): indexed now.
  const known = new Set(list.map((p) => p.id));
  const missing = (ids || []).filter((id) => !known.has(id));
  if (missing.length) {
    const bodies = await Promise.all(missing.map((id) => getProject(id)));
    const add = bodies.filter(Boolean).map(projectIndexOf);
    await runAll(['projectIndex'], 'readwrite', (st) => add.forEach((x) => st.projectIndex.put(x)));
    list = [...list, ...add];
  }
  const live = new Set(ids || []);
  return list.filter((p) => live.has(p.id)).sort((a, b) => b.updated - a.updated);
}
export const getProject = (id) => run('readonly', (s) => s.get(id));
// The body and its index entry together (both or neither).
// Revisions (for syncing later, docs/accounts-and-cloud.md): every save gets a new
// opaque rev and records the rev it replaced (baseRev), read in the same
// transaction, so a save can tell whether another tab or device saved in between.
export const revise = (stored, next, rev = newId()) => ({ ...next, rev, baseRev: stored?.rev ?? null });
// expectRev: the rev this tab last loaded or saved. If the stored project has
// moved on since (another tab saved it), nothing is written and the save fails
// with a ProjectConflict carrying the newer project, so a stale tab never
// overwrites newer work. The check and the write are one transaction.
export class ProjectConflict extends Error {
  constructor(stored) {
    super('This project was changed in another tab.');
    this.name = 'ProjectConflict';
    this.stored = stored;
  }
}
export const putProject = (p, { expectRev } = {}) => {
  let saved = p;
  let clash = null;
  return runAll(['projects', 'projectIndex'], 'readwrite', (st) => {
    st.projects.get(p.id).onsuccess = (e) => {
      const stored = e.target.result;
      if (expectRev !== undefined && stored && (stored.rev ?? null) !== expectRev) {
        clash = stored;
        return;
      }
      saved = revise(stored, p);
      st.projects.put(saved);
      st.projectIndex.put(projectIndexOf(saved));
    };
  }).then(() => {
    if (clash) throw new ProjectConflict(clash);
    return saved;
  });
};
export const deleteProject = (id) =>
  runAll(['projects', 'projectIndex'], 'readwrite', (st) => {
    st.projects.delete(id);
    st.projectIndex.delete(id);
  });
export const newProjectId = newId;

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
