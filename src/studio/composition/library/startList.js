// Which templates have starting points, and their names (library/starts.js applies them). Kept
// apart from the applier so Studio can list them without loading Remix's modules.
import { SEVERE_STARTS } from './severeStarts.js';

const BY_TEMPLATE = { pSevere: SEVERE_STARTS };
export const startsFor = (template) => BY_TEMPLATE[template] || [];
export const startDesign = (template, id) => startsFor(template).find((d) => d.id === id) || null;
// The starting point a piece is in now (its id), or null.
export const startOf = (doc) => (/^start:/.test(doc?.remix?.library || '') ? doc.remix.library.slice(6) : null);
