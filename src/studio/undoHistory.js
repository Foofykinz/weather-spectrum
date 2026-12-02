// Studio's undo history and saved-project state, kept incrementally.
//
// The editor snapshot (Studio.jsx) used to be turned into one JSON string on
// every update, and every undo step kept a whole copy. With a big custom
// forecast (thousands of points) that cost milliseconds per update and
// megabytes per step. Now the snapshot is an "entry": the small parts as one
// string (the skeleton), and the big lists (forecast shapes, your layers) one
// string per item. An item's string is made once per item object and shared
// by every step that still has that item, so a step holds only what changed.
//
// This relies on Studio's rule that shapes and layers are never changed in
// place (an edit makes a new object), the same rule the map renderer's caches
// rely on (forecast/render.js).
//
// entry: { skel, f: string[] | null (forecast shapes), l: string[] (layers),
//   c: string[] | null (a composition's elements, snapshot v3) }.

const itemJson = new WeakMap(); // shape or layer object -> its JSON

function jsonOf(o) {
  if (!o || typeof o !== 'object') return JSON.stringify(o ?? null);
  let s = itemJson.get(o);
  if (s === undefined) {
    s = JSON.stringify(o);
    itemJson.set(o, s);
  }
  return s;
}

// The lists are left in the skeleton as their length, so they come back in
// the same place (key order is part of what a saved project restores).
export function encodeSnapshot(snap) {
  const fc = snap.forecast;
  const feats = fc && Array.isArray(fc.features) ? fc.features : null;
  const hasLayers = 'layers' in snap;
  const layers = Array.isArray(snap.layers) ? snap.layers : [];
  const comp = snap.composition;
  const els = comp && Array.isArray(comp.elements) ? comp.elements : null;
  const skel = JSON.stringify({
    ...snap,
    forecast: feats ? { ...fc, features: feats.length } : fc,
    ...(hasLayers ? { layers: layers.length } : {}),
    ...(comp !== undefined ? { composition: els ? { ...comp, elements: els.length } : comp } : {}),
  });
  return { skel, f: feats ? feats.map(jsonOf) : null, l: layers.map(jsonOf), c: els ? els.map(jsonOf) : null };
}

// A fresh copy of the snapshot (nothing shared with the editor's own objects).
// The new shapes and layers are remembered with their strings, so the first
// update after an undo doesn't have to make them again.
export function decodeSnapshot(e) {
  const s = JSON.parse(e.skel);
  const parse = (str) => {
    const o = JSON.parse(str);
    if (o && typeof o === 'object') itemJson.set(o, str);
    return o;
  };
  if (s.forecast && e.f) s.forecast.features = e.f.map(parse);
  if ('layers' in s) s.layers = e.l.map(parse);
  if (s.composition && e.c) s.composition.elements = e.c.map(parse);
  return s;
}

const sameList = (a, b) => {
  if (a === b) return true;
  if (!a || !b || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; // the same string object is the quick case
  return true;
};
export const sameSnapshot = (a, b) => !!a && !!b && a.skel === b.skel && sameList(a.f, b.f) && sameList(a.l, b.l) && sameList(a.c ?? null, b.c ?? null);

// Bytes held by these entries together (each shared string counted once).
export function historyBytes(entries) {
  const seen = new Set();
  let n = 0;
  for (const e of entries) {
    if (!e) continue;
    for (const s of [e.skel, ...(e.f || []), ...e.l, ...(e.c || [])])
      if (!seen.has(s)) {
        seen.add(s);
        n += s.length;
      }
  }
  return n;
}

// Undo keeps up to MAX_STEPS steps, and lets the oldest go while the history
// holds more than MAX_BYTES (but always keeps MIN_STEPS).
export const MAX_STEPS = 100;
export const MAX_BYTES = 48 * 1024 * 1024;
export const MIN_STEPS = 5;
// Exceptionally large documents: past this the history keeps fewer than
// MIN_STEPS (at least one), since five copies' worth of changes wouldn't fit.
export const HARD_BYTES = 160 * 1024 * 1024;

// h: { past, future, last } (Studio's history). Drops the oldest steps over the limits.
export function trimHistory(h, { maxSteps = MAX_STEPS, maxBytes = MAX_BYTES, minSteps = MIN_STEPS, hardBytes = HARD_BYTES } = {}) {
  while (h.past.length > maxSteps) h.past.shift();
  let bytes = historyBytes([...h.past, ...h.future, h.last]);
  while (bytes > maxBytes && h.past.length > minSteps) {
    h.past.shift();
    bytes = historyBytes([...h.past, ...h.future, h.last]);
  }
  // An exceptionally large document: even the steps always kept hold more
  // than the hard limit, so fewer are kept (at least one).
  while (bytes > hardBytes && h.past.length > 1) {
    h.past.shift();
    bytes = historyBytes([...h.past, ...h.future, h.last]);
  }
}
