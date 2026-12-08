// The design library: curated, art-directed compositions (drawn first as prototypes, then written
// as engine data; docs/studio-design-library-plan.md). A design places a piece's own elements by
// role in every shape and styles them; its words, legend, times and map stay bound to the piece's
// data. Remix offers these designs, for the pieces they fit, instead of generic rearrangements.
//
// libraryFor(doc) -> [{ design, ok, why }] (every design of the piece's kind, and whether it fits)
// applyLibraryDesign(doc, design, { locks, extents }) -> { doc, problems } (problems: validateRemix)
// roomView(ext, box, room, fill) -> a lon/lat view in the box's proportions with ext in the room
// No DOM: tested in Node (scripts/test-library.mjs).

import { newElement, newId, boxIn, sizeIn } from '../document.js';
import { roleOf, kindOf } from '../remix/roles.js';
import { viewIn, weatherExtent } from '../remix/views.js';
import { lockStyle } from '../remix/styles.js';
import { validateRemix } from '../remix/validate.js';
import { lonLatToWorld, worldToLonLat } from '../../projection.js';
import { FORECAST_DESIGNS } from './forecast.js';

export const LIBRARY = FORECAST_DESIGNS.map((d) => ({ ...d, kind: 'forecast' }));
export const libraryDesign = (id) => LIBRARY.find((d) => d.id === id) || null;
export const SHAPES = ['4x5', '1x1', '9x16', '16x9'];
// A design's look for a map that a Colors or Fonts lock keeps as it is.
const MAP_COLOR_KEYS = ['basemap', 'look', 'areaOpacity', 'marks'];
const round = (b) => ({ x: Math.round(b.x * 10) / 10, y: Math.round(b.y * 10) / 10, w: Math.round(b.w * 10) / 10, h: Math.round(b.h * 10) / 10, r: 0 });

const shapesOf = (doc) => [doc.canvas.format, ...Object.keys(doc.variants || {}).filter((f) => f !== doc.canvas.format)];
const forecastMap = (e) => e.type === 'map' && (e.map?.layers || []).some((l) => l.forecast);

// The piece's parts by the roles a design places.
function partsOf(doc) {
  const role = new Map(doc.elements.map((e) => [e.id, roleOf(e, doc)]));
  const find = (r, ok = () => true) => doc.elements.find((e) => role.get(e.id) === r && ok(e)) || null;
  const times = doc.elements.filter((e) => e.type === 'validity');
  return {
    role,
    background: find('background'),
    map: find('map', forecastMap),
    maps: doc.elements.filter((e) => role.get(e.id) === 'map'),
    title: find('title'),
    // (The template's own second line before other words read as one: a starting point's description.)
    subtitle: find('subtitle', (e) => e.source?.forecast === 'subtitle') || find('subtitle', (e) => !e.startRole),
    legend: find('legend', (e) => !!e.source?.forecast),
    designation: find('designation'),
    valid: times.find((e) => !e.libraryPart) || null,
    issued: times.find((e) => e.libraryPart === 'issued') || null,
    times,
    brand: find('brand', (e) => e.type === 'text'),
    credit: find('credit'),
  };
}

export function libraryFor(doc) {
  const kind = kindOf(doc);
  return LIBRARY.filter((d) => d.kind === kind).map((design) => {
    const p = partsOf(doc);
    const missingShape = shapesOf(doc).find((f) => !design.shapes[f]);
    let why = null;
    if (missingShape) why = `It has no ${missingShape} layout yet.`;
    else if (!p.map || p.maps.length !== 1) why = 'It is made for a piece with one forecast map.';
    else if (!p.legend || !p.valid || !p.title || !p.designation) why = 'It needs the forecast’s title, legend, times and designation.';
    else if (p.times.filter((e) => !e.libraryPart).length !== 1) why = 'It is made for a piece with one set of times.';
    return { design, ok: !why, why };
  });
}

// A view (lon/lat) of the box's proportions that puts ext in the middle of the room (canvas
// pixels, inside the box), filling fill of it: what camForBox draws is then exactly that.
export function roomView(ext, box, room, fill = 0.9) {
  const [x0, y0] = lonLatToWorld([ext.w, ext.s]);
  const [x1, y1] = lonLatToWorld([ext.e, ext.n]);
  const k = Math.min((room.w * fill) / Math.max(1e-9, x1 - x0), (room.h * fill) / Math.max(1e-9, y1 - y0));
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  const left = cx - (room.x + room.w / 2 - box.x) / k;
  const top = cy + (room.y + room.h / 2 - box.y) / k;
  const [w, n] = worldToLonLat([left, top]);
  const [e, s] = worldToLonLat([left + box.w / k, top - box.h / k]);
  const r = (v) => Math.round(v * 1e5) / 1e5;
  return { w: r(w), e: r(e), s: r(s), n: r(n) };
}

const decorElement = (d, box) =>
  d.line
    ? newElement('line', { name: d.name, box: round(box), decor: true, points: [[0, 0], [1, box.h ? 1 : 0]], style: { stroke: '#ffffff', strokeW: 2, head: 'none', tail: 'none', shadow: false, dash: null, ...d.style } })
    : newElement('rect', { name: d.name, box: round(box), decor: true, style: { fill: null, gradient: null, stroke: null, strokeW: 0, radius: 0, shadow: false, ...d.style } });

// From a starting point (library/starts.js): what it hid of the template's comes back (a
// forecast's second line), and its own headline and description words go into Layers, hidden (a
// starting point shows them again). The forecast's own title, its headline there, stays the title.
const fromStart = (doc) =>
  !/^start:/.test(doc.remix?.library || '')
    ? doc
    : { ...doc, elements: doc.elements.map((e) => (e.startHidden ? { ...e, hidden: false, startHidden: false } : e.startRole && !e.source && !e.hidden ? { ...e, hidden: true, libHidden: true } : e)) };

export function applyLibraryDesign(doc0, design, { locks = {}, extents = {} } = {}) {
  const fit = libraryFor(doc0).find((x) => x.design.id === design.id);
  if (!fit?.ok) return { doc: null, problems: [{ check: 'fit', message: fit?.why || 'This design is not for this kind of piece.' }] };
  const doc = fromStart(doc0);
  const main = doc.canvas.format;
  const shapes = shapesOf(doc);
  const p = partsOf(doc);
  const S = design.styles;
  const lockedWhole = (el, r) => !el || el.locked || (locks.branding && r === 'brand') || (locks.maps && r === 'map');
  const styled = (patch) => lockStyle(patch, { colors: !!locks.colors, fonts: !!locks.fonts });
  const variants = structuredClone(doc.variants || {});
  // A design's sizes are pixels against each shape's short side (1080 in every
  // standard shape), so every shape draws them at the same scale: the same
  // rule recipe Remix uses (k = short side / the main shape's short side).
  const [W0, H0] = sizeIn(doc, main);
  for (const f of shapes) {
    if (f === main) continue;
    const [W, H] = sizeIn(doc, f);
    variants[f] = { ...(variants[f] || {}), size: [W, H], k: Math.min(W, H) / Math.min(W0, H0) };
  }
  const boxes = (f) => {
    if (f === main) return null;
    variants[f] = variants[f] || {};
    variants[f].boxes = variants[f].boxes || {};
    return variants[f].boxes;
  };
  const placed = new Map(); // id -> the element as placed
  const place = (el, key, style) => {
    if (!el) return;
    if (lockedWhole(el, p.role.get(el.id) || key)) {
      placed.set(el.id, el);
      return;
    }
    let next = { ...el, style: { ...(el.style || {}), ...styled(style || {}) } };
    for (const f of shapes) {
      const b = design.shapes[f][key];
      if (!b) continue;
      if (f === main) next = { ...next, box: round(b) };
      else boxes(f)[el.id] = round(b);
    }
    placed.set(el.id, next);
  };

  // ---- the map: its look, and in every shape its box and a view with the weather in the room
  if (!lockedWhole(p.map, 'map')) {
    const ms = S.map;
    let look = { ...ms.map };
    if (locks.colors) for (const k of MAP_COLOR_KEYS) delete look[k];
    if (locks.fonts) {
      delete look.labelFont;
      if (look.marks) look = { ...look, marks: { ...look.marks, font: undefined } };
    }
    let el = { ...p.map, style: { ...(p.map.style || {}), ...styled(ms.style || {}) }, map: { ...p.map.map, ...look } };
    for (const f of shapes) {
      const L = design.shapes[f].map;
      // Framed on the weather where Studio knows its bounds; otherwise the map keeps its own view
      // (drawn whole in the new box). Framing a view itself would zoom out again at every design.
      const data = extents[p.map.id] || null;
      const ext = data ? weatherExtent(viewIn(doc, p.map, f), boxIn(doc, p.map, f), data) : null;
      const view = ext ? roomView(ext, L.box, L.room || L.box, L.fill ?? 0.9) : viewIn(doc, p.map, f);
      if (f === main) el = { ...el, box: round(L.box), map: { ...el.map, view } };
      else {
        boxes(f)[el.id] = round(L.box);
        variants[f].views = { ...(variants[f].views || {}), [el.id]: view };
      }
    }
    placed.set(el.id, el);
  } else placed.set(p.map.id, p.map);

  // ---- the background, and the words in their places
  // (A template's background comes locked: it's the page, and a design restyles it, as Remix
  // always has; a Colors lock keeps it.)
  if (p.background && !locks.colors) placed.set(p.background.id, { ...p.background, style: { ...p.background.style, ...styled(S.background) } });
  place(p.subtitle, 'subtitle', S.subtitle);
  place(p.title, 'title', S.title);
  place(p.legend, 'legend', S.legend);
  place(p.designation, 'designation', S.designation);
  place(p.brand, 'brand', S.brand);
  place(p.credit, 'credit', S.credit);
  // The times: the valid times, and (a second, bound element) the issue time, when the design shows
  // them apart. A locked times element stays whole.
  let issued = null;
  const splits = !!design.shapes[main].issued && !lockedWhole(p.valid, 'validity');
  if (splits) {
    place(p.valid, 'valid', { ...S.valid, part: 'valid' });
    const base = p.issued || { ...p.valid, id: newId('e'), name: 'Issue time', libraryPart: 'issued', anim: p.valid.anim };
    issued = { ...base, source: p.valid.source, locked: false, hidden: p.valid.hidden };
    place(issued, 'issued', { ...S.issued, part: 'issued' });
    issued = placed.get(issued.id);
  } else if (p.valid) {
    place(p.valid, 'valid', lockedWhole(p.valid, 'validity') ? null : { ...S.valid, part: 'both' });
  }
  // An issue time of an earlier design stays while the valid times (locked) still show only theirs.
  const validPart = (placed.get(p.valid?.id) || p.valid)?.style?.part || 'both';
  if (!issued && p.issued && validPart !== 'both') {
    place(p.issued, 'issued', design.shapes[main].issued ? { ...S.issued, part: 'issued' } : null);
    issued = placed.get(p.issued.id);
  }

  // ---- decor: the design's (replacing any earlier decor that isn't locked), the same in every shape
  const decor = (design.shapes[main].decor || []).map((d) => {
    const el = decorElement(d, d.box);
    for (const f of shapes) {
      if (f === main) continue;
      const own = (design.shapes[f].decor || []).find((x) => x.name === d.name);
      boxes(f)[el.id] = round(own ? own.box : { x: 0, y: 0, w: 0, h: 0 });
    }
    return { el, over: !!d.over, line: !!d.line };
  });

  // ---- drawing order: background, decor under the map, the map (and its callouts), decor over
  // it, the design's words, then everything else of yours as it was
  const gone = new Set(doc.elements.filter((e) => (p.role.get(e.id) === 'decor' && !e.locked) || (e.libraryPart && e.id !== issued?.id && !e.locked)).map((e) => e.id));
  const orderOf = (el) => placed.get(el.id) || el;
  const head = [p.background, ...decor.filter((d) => !d.over && !d.line).map((d) => d.el), p.map, ...doc.elements.filter((e) => p.role.get(e.id) === 'callout' && e.map === p.map.id), ...decor.filter((d) => d.over && !d.line).map((d) => d.el), ...decor.filter((d) => d.line).map((d) => d.el)].filter(Boolean);
  const wordsEls = [p.subtitle, p.title, p.legend, p.designation, p.valid, issued, p.brand, p.credit].filter(Boolean);
  const used = new Set([...head, ...wordsEls].map((e) => e.id));
  const rest = doc.elements.filter((e) => !used.has(e.id) && !gone.has(e.id));
  const elements = [...head.map(orderOf), ...wordsEls.map(orderOf), ...rest];
  for (const f of Object.keys(variants)) if (variants[f]?.boxes) for (const id of gone) delete variants[f].boxes[id];
  const next = { ...doc, elements, variants, remix: { ...(doc.remix || {}), library: design.id, recipe: null, family: null, params: {}, treatments: {} } };
  return { doc: next, problems: validateRemix(doc, next, { locks, extents }) };
}
