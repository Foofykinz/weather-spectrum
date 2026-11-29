// Saved Studio projects, kept in this browser (IndexedDB): nothing is
// uploaded. A project is { id, name, created, updated, template, label,
// state, preview }, where state is the editor snapshot (see Studio.jsx):
// data choices, your wording and design, kept apart. The data itself is not
// stored: it loads again from the source when the project opens.

import { run as runIn, newId } from './db';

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
