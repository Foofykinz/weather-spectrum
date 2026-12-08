// A layout's wireframe: what occupies each part of the frame, ignoring color, type and decor.
// Two designs whose wireframes mostly agree are the same composition dressed differently;
// Remix counts (and offers) only designs whose wireframes differ.
//
// wireframe(doc, format) -> a 10 x 10 grid (row-major string) of
//   M map or photo, T headline (kicker, title, second line), N numbers (counts, cards, charts),
//   I other information (legend, facts, times, credits, brand), . nothing
// wireDistance(a, b) -> the share of cells that differ (0..1)
// No DOM: tested in Node (scripts/test-remix.mjs).

import { boxIn, sizeIn } from '../document.js';
import { roleOf } from './roles.js';

export const GRID = 10;
// Below this, two designs share one wireframe.
export const DISTINCT = 0.3;

const CAT = { map: 'M', photo: 'M', title: 'T', kicker: 'T', subtitle: 'T', count: 'N', countLabel: 'N', chartLabel: 'N', card: 'N', chart: 'N' };
const SKIP = new Set(['background', 'decor', 'template', 'overlay', 'user', 'callout']);

export function wireframe(doc, format = doc.canvas.format) {
  const [w, h] = sizeIn(doc, format);
  // In draw order: the topmost element at a cell's middle names the cell.
  const els = doc.elements
    .filter((e) => !e.hidden && !SKIP.has(roleOf(e, doc)))
    .map((e) => ({ c: CAT[roleOf(e, doc)] || 'I', b: boxIn(doc, e, format) }));
  let out = '';
  for (let r = 0; r < GRID; r++)
    for (let c = 0; c < GRID; c++) {
      const x = ((c + 0.5) / GRID) * w;
      const y = ((r + 0.5) / GRID) * h;
      let cell = '.';
      for (const e of els) if (x >= e.b.x && x <= e.b.x + e.b.w && y >= e.b.y && y <= e.b.y + e.b.h) cell = e.c;
      out += cell;
    }
  return out;
}

export function wireDistance(a, b) {
  let d = 0;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) d++;
  return d / a.length;
}

// Groups of designs that share a wireframe (greedy: each joins the first group within DISTINCT).
export function wireGroups(frames, limit = DISTINCT) {
  const groups = [];
  for (const [id, f] of frames) {
    const g = groups.find((x) => wireDistance(x.f, f) < limit);
    if (g) g.ids.push(id);
    else groups.push({ f, ids: [id] });
  }
  return groups;
}
