// A forecast's areas as they are drawn, without the DOM: each feature's geometry in world
// coordinates (smoothed outlines and circles exactly as painted), the areas in drawing order
// (a higher category paints over a lower one) and the categories by id. Used by render.js to
// paint and by places.js to say which places lie in which area.
// Tested in Node (scripts/test-forecast.mjs).

import { lonLatToWorld } from '../projection.js';
import { geodesicCircle, spline, openRing } from './geo.js';

// ---------- geometry in world coordinates (cached per feature object: edits make new ones)

const worldCache = new WeakMap();
const ringW = (ring, smooth) => {
  const w = openRing(ring).map(lonLatToWorld);
  return smooth && w.length >= 3 ? spline(w, true, 8) : [...w, w[0]];
};
// -> { polys: [[ring]] } | { lines: [pts] } | { point }
export function worldGeom(f) {
  let g = worldCache.get(f);
  if (g) return g;
  const p = f.properties || {};
  const geo = f.geometry || {};
  if (p.role === 'circle' && geo.type === 'Point') g = { polys: [[geodesicCircle(geo.coordinates, Math.max(0, p.radius || 0), 96).map(lonLatToWorld)]] };
  else if (geo.type === 'Polygon') g = { polys: [geo.coordinates.map((r) => ringW(r, p.smooth))] };
  else if (geo.type === 'MultiPolygon') g = { polys: geo.coordinates.map((rings) => rings.map((r) => ringW(r, p.smooth))) };
  else if (geo.type === 'LineString') {
    const w = geo.coordinates.map(lonLatToWorld);
    g = { lines: [p.smooth && w.length >= 3 ? spline(w, false, 8) : w] };
  } else if (geo.type === 'MultiLineString') g = { lines: geo.coordinates.map((l) => l.map(lonLatToWorld)) };
  else if (geo.type === 'Point') g = { point: lonLatToWorld(geo.coordinates) };
  else g = {};
  worldCache.set(f, g);
  return g;
}
export const isArea = (f) => f.properties?.role === 'zone' || f.properties?.role === 'circle';

export const catMap = (doc) => new Map((doc.categories || []).map((c) => [c.id, c]));
// Areas in drawing order: by category order (no category first), then list order.
export function areasInOrder(doc) {
  const cats = catMap(doc);
  return (doc.features || [])
    .map((f, i) => ({ f, i }))
    .filter(({ f }) => isArea(f) && !f.properties.hidden)
    .sort((a, b) => (cats.get(a.f.properties.category)?.order ?? -1) - (cats.get(b.f.properties.category)?.order ?? -1) || a.i - b.i)
    .map((x) => x.f);
}

// The forecast as a design shows it: its areas at a map's own fill opacity (map.areaOpacity, a
// design choice: 0.3 to 1), every category alike, so the legend's swatches (drawn from the same
// categories) always match the map. null: as the forecast's categories set it. Same input, same
// object (no new copy a frame).
const shownCache = new WeakMap();
export function withAreaOpacity(doc, opacity) {
  if (!doc || opacity == null || !Number.isFinite(+opacity)) return doc;
  const op = Math.max(0.3, Math.min(1, +opacity));
  let m = shownCache.get(doc);
  if (!m) shownCache.set(doc, (m = new Map()));
  if (!m.has(op)) m.set(op, { ...doc, categories: (doc.categories || []).map((c) => ({ ...c, fillOpacity: op })) });
  return m.get(op);
}
// The opacity a composition's forecast maps set (the first visible one that sets it), or null.
export const areaOpacityIn = (comp) => (comp?.elements || []).find((e) => e.type === 'map' && !e.hidden && e.map?.areaOpacity != null && (e.map.layers || []).some((l) => l.forecast))?.map.areaOpacity ?? null;
