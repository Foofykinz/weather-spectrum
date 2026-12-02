// Saved Studio projects, kept in this browser (IndexedDB): nothing is
// uploaded. A project is { id, name, created, updated, template, label,
// state, preview }, where state is the editor snapshot (see Studio.jsx):
// data choices, your wording and design, kept apart. The data itself is not
// stored: it loads again from the source when the project opens.

import { run as runIn, newId } from './db.js';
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

export const listProjects = () => run('readonly', (s) => s.getAll()).then((list) => (list || []).sort((a, b) => b.updated - a.updated));
export const getProject = (id) => run('readonly', (s) => s.get(id));
export const putProject = (p) => run('readwrite', (s) => s.put(p)).then(() => p);
export const deleteProject = (id) => run('readwrite', (s) => s.delete(id));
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
