// The quality gate: judges an alternative by what Studio actually drew, not by its boxes.
// (docs/studio-art-direction.md §4.) validateRemix guarantees the weather and the required
// information are there; this asks whether they are well set: nothing cut off or overflowing,
// readable sizes, a headline that leads, no runt words, a map that shows its weather.
//
// Input: the document and the renderer's report (renderComposition: overflow, clipped, drawn),
// plus optional measures the caller made (mapFill: [{ id, share }], the share of each map's box
// its weather fills). Pure: no canvas, no DOM (Node tests call it with fixture reports).
// Sizes are in the composition's units, scaled to a 1080-wide frame.

import { roleOf } from './roles.js';
import { boxIn, sizeIn } from '../document.js';
import { viewIn, rectIn } from './views.js';

export const QUALITY = {
  required: 16, // required information (times, designation, legend words), at 1080 wide
  credit: 13, // source credits: they never block a save, but Remix doesn't offer 9 px small print
  brand: 14, // your name or site: small print it isn't
  lead: 1.5, // the headline at least this many times the largest supporting words
  runt: 0.3, // a headline's last line narrower than this share of its widest line is a runt
  squeeze: 0.55, // a headline shrunk below this share of its own size didn't fit its room
  fill: 0.3, // a map's weather fills at least this share of its box (when measured)
  timesLines: 2, // the times wrap to two lines at most ("Issued …" / "Valid …"): more is a column too narrow
  creditLines: 3, // a credit to three, unless it's long and its lines are full (30+ characters each):
  creditChars: 30, // a long credit (an Outbreak Replay's sources) takes the lines it needs
  fillBleed: 0.18, // ... of a full-bleed map (most of a whole frame is surroundings by nature)
};
// (Calibrated on the five hand-directed outlook designs, docs/studio-art-direction.md: framed maps
// 52 to 83%, the full-bleed broadcast 23%; Remix's rejected split, a wide outlook in a tall half, 28%.)

const SUPPORT = new Set(['subtitle', 'fact', 'validity', 'designation', 'legend', 'credit', 'kicker', 'clock']);

// The share of each map's box (in the frame) its weather fills, in shape f, for the maps whose
// weather Studio knows (extents: { [map id]: lon/lat bounds }).
export function mapFills(doc, f = doc.canvas.format, extents = {}) {
  const [W, H] = sizeIn(doc, f);
  const out = [];
  for (const m of doc.elements) {
    if (m.type !== 'map' || m.hidden || !extents[m.id]) continue;
    const box = boxIn(doc, m, f);
    const r = rectIn(viewIn(doc, m, f), extents[m.id], box);
    if (!r) continue;
    const vis = { x: Math.max(box.x, 0), y: Math.max(box.y, 0) };
    vis.w = Math.min(box.x + box.w, W) - vis.x;
    vis.h = Math.min(box.y + box.h, H) - vis.y;
    const ix = Math.max(0, Math.min(r.x + r.w, vis.x + vis.w) - Math.max(r.x, vis.x));
    const iy = Math.max(0, Math.min(r.y + r.h, vis.y + vis.h) - Math.max(r.y, vis.y));
    if (vis.w > 0 && vis.h > 0) out.push({ id: m.id, share: (ix * iy) / (vis.w * vis.h), bleed: vis.w * vis.h >= 0.8 * W * H });
  }
  return out;
}

// mapFill: measured fills ([{ id, share, bleed }]); or extents and format, to measure them here.
// baseline: the original piece's own problems (qualityProblems of it): a remix is judged only on
// what it adds (your own note that already overflowed is yours, not the remix's).
export function qualityProblems(doc, report, { mapFill = null, extents = null, format = doc?.canvas?.format, baseline = [] } = {}) {
  const all = problemsOf(doc, report, mapFill || (extents && doc ? mapFills(doc, format, extents) : []), format);
  // (A map's fill is always judged: Remix frames maps on their weather, so a low fill is its own.)
  const had = new Set(baseline.filter((p) => p.check !== 'fill').map((p) => `${p.check}|${p.id}`));
  return all.filter((p) => !had.has(`${p.check}|${p.id}`));
}

function problemsOf(doc, report, mapFill, format = doc?.canvas?.format) {
  const out = [];
  if (!doc || !report) return out;
  const by = new Map(doc.elements.map((e) => [e.id, e]));
  const name = (id) => by.get(id)?.name || 'An element';
  // "At 1080": the frame's short side, as the save checks measure (integrity.js minPx). (It was the
  // canvas width: a 16:9 frame's 16 px words read as 9 px, and Remix offered nothing in 16:9.)
  const [W, H] = format && doc.canvas?.format ? sizeIn(doc, format) : [doc.canvas?.w || 1080, doc.canvas?.h || 1080];
  const at1080 = 1080 / (Math.min(W, H) || 1080);
  for (const o of report.overflow || []) if (by.has(o.id)) out.push({ check: 'overflow', id: o.id, message: `${name(o.id)}: its words don't fit.` });
  for (const o of report.clipped || []) if (by.has(o.id)) out.push({ check: 'clipped', id: o.id, message: `${name(o.id)}: cut off at the frame's edge.` });

  const drawn = (report.drawn || []).filter((d) => by.has(d.id) && !by.get(d.id).hidden);
  let title = null;
  let support = 0;
  for (const d of drawn) {
    const el = by.get(d.id);
    const role = roleOf(el, doc);
    const px = d.size * at1080;
    if (['validity', 'designation', 'legend'].includes(el.type) && px < QUALITY.required - 0.01) out.push({ check: 'small', id: d.id, message: `${name(d.id)}: drawn at ${px.toFixed(1)} px (at least ${QUALITY.required}).` });
    else if (role === 'brand' && px < QUALITY.brand - 0.01) out.push({ check: 'small', id: d.id, message: `${name(d.id)}: drawn at ${px.toFixed(1)} px (at least ${QUALITY.brand}).` });
    else if (role === 'credit' && px < QUALITY.credit - 0.01) out.push({ check: 'small', id: d.id, message: `${name(d.id)}: drawn at ${px.toFixed(1)} px (at least ${QUALITY.credit}).` });
    if (el.type === 'validity' && d.lines > QUALITY.timesLines) out.push({ check: 'wrap', id: d.id, message: `${name(d.id)}: wraps to ${d.lines} lines (a column too narrow for them).` });
    const perLine = (d.text || []).join(' ').length / Math.max(1, d.lines || 1);
    if (role === 'credit' && d.lines > QUALITY.creditLines && (!d.text || perLine < QUALITY.creditChars)) out.push({ check: 'wrap', id: d.id, message: `${name(d.id)}: wraps to ${d.lines} lines of about ${Math.round(perLine)} characters (a column too narrow for it).` });
    if (role === 'title' && (!title || d.size > title.size)) title = d;
    else if (SUPPORT.has(role)) support = Math.max(support, d.size);
  }
  if (title) {
    const el = by.get(title.id);
    if (support && title.size < support * QUALITY.lead) out.push({ check: 'hierarchy', id: title.id, message: `The headline (${(title.size * at1080).toFixed(0)} px) doesn't lead the words around it (${(support * at1080).toFixed(0)} px).` });
    const own = el.style?.size;
    if (own && title.size < own * QUALITY.squeeze) out.push({ check: 'squeezed', id: title.id, message: `The headline shrank to ${Math.round((title.size / own) * 100)}% to fit its room.` });
    const w = title.widths || [];
    if (w.length > 1) {
      const widest = Math.max(...w);
      const last = w[w.length - 1];
      if (widest > 0 && last < widest * QUALITY.runt) out.push({ check: 'runt', id: title.id, message: `The headline's last line ("${(title.text || []).at(-1) || ''}") is a runt.` });
    }
  }
  for (const m of mapFill) if (m.share != null && m.share < (m.bleed ? QUALITY.fillBleed : QUALITY.fill)) out.push({ check: 'fill', id: m.id, message: `${name(m.id)}: its weather fills only ${Math.round(m.share * 100)}% of the map.` });
  return out;
}
