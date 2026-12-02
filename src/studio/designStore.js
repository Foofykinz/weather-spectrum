// Your saved designs and components (composition/designs.js), kept in this
// browser like projects. { id, name, kind, saved, ...design }
import { run as runIn, newId } from './db.js';

const run = (mode, fn) => runIn('designs', mode, fn);
export const listDesigns = () => run('readonly', (s) => s.getAll()).then((l) => (l || []).sort((a, b) => b.saved - a.saved));
export const putDesign = (d) => {
  const rec = { ...d, id: d.id || newId() };
  return run('readwrite', (s) => s.put(rec)).then(() => rec);
};
export const deleteDesign = (id) => run('readwrite', (s) => s.delete(id));
