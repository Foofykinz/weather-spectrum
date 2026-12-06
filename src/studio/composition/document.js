// The composition document: one creative project (a graphic, a forecast or a
// video's scenes) as plain, versioned, serializable data. No DOM, canvases,
// players, promises or callbacks ever go in it; what's loaded or drawn lives
// in the render resources (render.js) and the editor's own state.
//
// Positions and sizes are canvas pixels of the composition's own size
// (canvas.w x canvas.h). Other shapes keep their own boxes as overrides in
// variants, so adjusting one shape never disturbs another.
//
// Elements are never changed in place: every edit makes a new element object
// (commands.js). The undo history shares unchanged elements between steps by
// that rule (undoHistory.js), as the map renderer's caches do.
//
// No DOM: tested in Node (scripts/test-composition.mjs).

import { statDefaults } from '../stats/defaults.js';

export const COMPOSITION_SCHEMA = 1;

let seq = 0;
export const newId = (prefix = 'e') =>
  `${prefix}${Date.now().toString(36)}${(seq++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

// The standard output shapes (canvas.js FORMATS) and the YouTube thumbnail.
export const SIZES = {
  '9x16': [1080, 1920],
  '16x9': [1920, 1080],
  '1x1': [1080, 1080],
  '4x5': [1080, 1350],
  thumb: [1280, 720],
};
// Custom sizes: a canvas this size is drawn and encoded in the browser's
// memory (4 bytes a pixel, a few copies while exporting), so it's kept within
// what browsers reliably allow for a canvas and for H.264 encoding.
export const MIN_SIDE = 64;
export const MAX_SIDE = 4096;
export const MAX_PIXELS = 4096 * 2304;
export function validSize(w, h) {
  if (!Number.isFinite(w) || !Number.isFinite(h)) return 'Width and height must be numbers.';
  if (w < MIN_SIDE || h < MIN_SIDE) return `Each side must be at least ${MIN_SIDE} pixels.`;
  if (w > MAX_SIDE || h > MAX_SIDE) return `Each side can be at most ${MAX_SIDE} pixels.`;
  if (w * h > MAX_PIXELS) return `At most ${(MAX_PIXELS / 1e6).toFixed(1)} million pixels (for example 4096 x 2304).`;
  return null;
}

export const ELEMENT_TYPES = ['text', 'callout', 'value', 'table', 'rect', 'ellipse', 'line', 'image', 'clip', 'map', 'legend', 'credit', 'validity', 'designation', 'group', 'template', 'chart', 'statmap', 'stat', 'replay'];

// Protected elements: required information that can be moved and restyled
// but not deleted, hidden, covered, shrunk or pushed off (integrity checks
// run on the final frame, Milestone C).
// A legend is required too: it's how the colors on the map are read.
export const PROTECTED_TYPES = new Set(['credit', 'validity', 'designation', 'legend']);
// Of those, the ones the rules above are enforced on. A source credit isn't: it can be
// hidden, deleted, faded, covered or made small, and never stops a save.
export const REQUIRED_TYPES = new Set(['validity', 'designation', 'legend']);

const BASE = { rotation: 0, opacity: 1, locked: false, hidden: false, parent: null, name: '' };

// A new element of a type, with sensible defaults; props override them.
export function newElement(type, props = {}) {
  if (!ELEMENT_TYPES.includes(type)) throw new Error(`Unknown element type: ${type}`);
  const box = { x: 100, y: 100, w: 400, h: 200 };
  const d = {
    text: { box: { x: 100, y: 100, w: 600, h: 120 }, text: 'Your text', style: { font: 'inter', size: 64, weight: 800, color: '#ffffff', align: 'center', valign: 'middle', lineHeight: 1.15, letterSpacing: 0, case: 'none', fill: null, padding: 16, radius: 12, stroke: null, strokeW: 0, shadow: true, fit: 'wrap' } },
    // A label pointing at a place on a map: its box is yours to move; its
    // pointer goes to `at` (lon/lat) through the map panel `map`'s view.
    callout: { box: { x: 100, y: 100, w: 360, h: 90 }, text: 'Label', at: [-97, 35], map: null, style: { size: 34, weight: 800, color: '#ffffff', accent: '#38bdf8', fill: 'rgba(8,12,22,0.9)', radius: 12, shadow: true } },
    // A weather value from an official product (bindings.js), drawn like text.
    value: { box: { x: 100, y: 100, w: 360, h: 160 }, bind: { source: 'warnings', field: 'Tornado Warning', mode: 'live', pinned: null, format: { decimals: 0, prefix: '', suffix: '', units: true } }, style: { font: 'inter', size: 120, weight: 900, color: '#38bdf8', align: 'center', valign: 'middle', lineHeight: 1.1, letterSpacing: 0, case: 'none', fill: null, padding: 8, radius: 12, stroke: null, strokeW: 0, shadow: true, fit: 'shrink' } },
    // Rows from an official product (bindings.js tableRows).
    table: { box: { x: 100, y: 100, w: 560, h: 520 }, bind: { source: 'temps', field: 'high', offset: 1, rows: 8, order: 'desc', mode: 'live', pinned: null }, style: { font: 'inter', size: 34, weight: 700, color: '#ffffff', accent: '#38bdf8', fill: 'rgba(8,12,22,0.85)', stripe: 'rgba(255,255,255,0.05)', radius: 18, padding: 18, header: true, shadow: true } },
    rect: { box, style: { fill: 'rgba(8,12,22,0.75)', stroke: '#38bdf8', strokeW: 4, radius: 18, shadow: true, gradient: null } },
    ellipse: { box: { x: 100, y: 100, w: 300, h: 300 }, style: { fill: null, stroke: '#38bdf8', strokeW: 8, shadow: true, gradient: null } },
    line: { box: { x: 100, y: 100, w: 400, h: 0 }, points: [[0, 0], [1, 0]], style: { stroke: '#38bdf8', strokeW: 12, head: 'arrow', tail: 'none', shadow: true, dash: null } },
    image: { box, asset: null, style: { fit: 'cover', focus: [0.5, 0.5], radius: 0, stroke: null, strokeW: 0, shadow: false } },
    clip: { box, asset: null, trimIn: 0, sound: 0, style: { fit: 'cover', radius: 18, stroke: '#ffffff', strokeW: 5, shadow: true } },
    map: { box: { x: 0, y: 200, w: 1080, h: 800 }, map: { view: { w: -125, e: -66.9, s: 24.4, n: 49.4 }, basemap: 'plain', look: null, layers: [], link: null, labels: true, roads: false }, style: { radius: 0, stroke: null, strokeW: 0 } },
    legend: { box: { x: 40, y: 1000, w: 1000, h: 120 }, source: null, style: { layout: 'horizontal', size: 30, color: '#ffffff', fill: null, radius: 12 } },
    credit: { box: { x: 40, y: 1260, w: 1000, h: 60 }, source: null, style: { size: 24, color: 'rgba(255,255,255,0.78)', fill: null, align: 'center' } },
    validity: { box: { x: 40, y: 1200, w: 1000, h: 50 }, source: null, style: { size: 28, color: '#fbbf24', fill: null, align: 'center' } },
    designation: { box: { x: 340, y: 30, w: 400, h: 56 }, source: null, style: { size: 26, color: '#ffffff', fill: null, align: 'center' } },
    group: { box: { x: 0, y: 0, w: 0, h: 0 } },
    template: { box: { x: 0, y: 0, w: 1080, h: 1920 }, template: null },
    // Statistics from the historical records (src/studio/stats): a chart, a map colored by state or county, a data card.
    chart: statDefaults('chart'),
    statmap: statDefaults('statmap'),
    stat: statDefaults('stat'),
    // Drawn by an Outbreak Replay (src/studio/outbreak): its timeline or its legend.
    replay: { box: { x: 60, y: 980, w: 960, h: 40 }, replay: { kind: 'timeline' }, style: { color: '#f8fafc', accent: '#ff3b3b', size: 20 } },
  }[type];
  const el = { ...BASE, ...d, ...props, id: props.id || newId(), type };
  el.style = { ...(d.style || {}), ...(props.style || {}) };
  if (!d.style && !props.style) delete el.style;
  el.box = { ...d.box, ...(props.box || {}) };
  return el;
}

// A new, empty composition.
export function newComposition({ name = 'Untitled', format = '4x5', size = null, background = '#0b1220', kind = 'graphic' } = {}) {
  const [w, h] = size || SIZES[format] || SIZES['4x5'];
  const now = Date.now();
  return {
    schema: COMPOSITION_SCHEMA,
    id: newId('c'),
    name,
    kind, // 'graphic' | 'forecast' | 'video'
    created: now,
    updated: now,
    canvas: { w, h, format: SIZES[format] && !size ? format : 'custom', background: { type: 'solid', color: background } },
    elements: [], // drawn in order: later on top; a group's children follow their parent's place in order
    variants: {}, // format -> { size: [w, h], boxes: { elementId: box } }: other shapes' own layouts
    maps: {}, // linked camera groups: linkId -> { view }
    bindings: {}, // bindingId -> { source, field, format, units, product, mode: 'live' | 'pinned', pinned: snapshot id }
    assets: [], // { id, kind: 'image' | 'video' | 'audio' | 'font', name } (the files live in the asset store, not here)
    brand: { kitId: null, overrides: {} },
    scenes: [], // video scenes (Milestone E)
    timeline: { duration: 0 },
    captions: null,
    audio: null,
    integrity: { independent: false, issued: null, validFrom: null, validTo: null, tz: null },
    export: { format: 'png', background: 'opaque', scale: 1 },
  };
}

// Is this a well-formed composition? -> a list of problems (empty: fine).
export function checkComposition(doc) {
  const out = [];
  if (!doc || typeof doc !== 'object') return ['Not a composition.'];
  if (doc.schema !== COMPOSITION_SCHEMA) out.push(`Unknown schema ${doc.schema}.`);
  const sizeErr = validSize(doc.canvas?.w, doc.canvas?.h);
  if (sizeErr) out.push(sizeErr);
  if (!Array.isArray(doc.elements)) return [...out, 'Elements missing.'];
  const ids = new Set();
  for (const e of doc.elements) {
    if (!e?.id) out.push('An element has no id.');
    else if (ids.has(e.id)) out.push(`Two elements share the id ${e.id}.`);
    else ids.add(e.id);
    if (!ELEMENT_TYPES.includes(e?.type)) out.push(`Unknown element type ${e?.type}.`);
    if (!e?.box || ![e.box.x, e.box.y, e.box.w, e.box.h].every(Number.isFinite)) out.push(`Element ${e?.id} has no valid box.`);
  }
  for (const e of doc.elements) {
    if (e.parent && !ids.has(e.parent)) out.push(`Element ${e.id} belongs to a missing group.`);
    if (e.parent && doc.elements.find((x) => x.id === e.parent)?.type !== 'group') out.push(`Element ${e.id}'s parent isn't a group.`);
  }
  return out;
}

// A box from one canvas size to another when a shape has no box of its own
// for an element: the same relative place, scaled evenly (never stretched);
// a template fills the new canvas.
export function mapBox(box, [fw, fh], [tw, th], type = null) {
  if (type === 'template') return { x: 0, y: 0, w: tw, h: th };
  const sx = tw / fw;
  const sy = th / fh;
  const k = Math.min(sx, sy);
  const w = box.w * k;
  const h = box.h * k;
  return { x: (box.x + box.w / 2) * sx - w / 2, y: (box.y + box.h / 2) * sy - h / 2, w, h };
}
// The canvas size of a shape for this composition.
export const sizeIn = (doc, format) => (!format || format === doc.canvas.format ? [doc.canvas.w, doc.canvas.h] : doc.variants?.[format]?.size || SIZES[format] || [doc.canvas.w, doc.canvas.h]);
// The box an element has in a shape: its own there (the variant's), or its
// composition box mapped to that shape's size.
export function boxIn(doc, el, format = null) {
  if (!format || format === doc.canvas.format) return el.box;
  const own = doc.variants?.[format]?.boxes?.[el.id];
  if (own) return own;
  const to = sizeIn(doc, format);
  if (to[0] === doc.canvas.w && to[1] === doc.canvas.h) return el.box;
  return mapBox(el.box, [doc.canvas.w, doc.canvas.h], to, el.type);
}
