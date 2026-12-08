// Places inside a forecast's areas: for each category, the places whose center lies where that
// category shows on the map, largest first. "Shows" is what's drawn: the same smoothed outlines
// and circles as the map, and where areas overlap, the one drawn on top (the higher category).
// This is the rule outlook.js uses for SPC risks (a place's center inside the area). It says
// where the drawn areas are, nothing about impacts, and it is only as complete as the place list.
//
// Places: public/data/cities.json (scripts/build-cities.mjs): US Census 2025 incorporated places
// of 10,000 people or more, ranked by metro area (Natural Earth) so a metro's main city leads.
// PLACES_SOURCE names them for a credit.
//
// placesByCategory(doc, cities, { n }) -> Map(categoryId -> [{ name, st, lon, lat }]) (at most n
//   each; a name already listed for the category isn't repeated, so Kansas City, MO stands for
//   both). Categories with no places map to [].
// placeLabel(p) -> "Tulsa, OK"
// No DOM: tested in Node (scripts/test-forecast.mjs).

import { lonLatToWorld } from '../projection.js';
import { worldGeom, areasInOrder, catMap } from './shapes.js';

export const PLACES_SOURCE = 'Places: US Census Bureau';
export const placeLabel = (p) => `${p.name}, ${p.st}`;

// Nonzero winding (the fill rule the map paints areas with): holes drawn the other way round count.
function winding([x, y], ring) {
  let w = 0;
  for (let i = 0, n = ring.length; i < n; i++) {
    const [x1, y1] = ring[i];
    const [x2, y2] = ring[(i + 1) % n];
    if (y1 <= y) {
      if (y2 > y && (x2 - x1) * (y - y1) - (x - x1) * (y2 - y1) > 0) w++;
    } else if (y2 <= y && (x2 - x1) * (y - y1) - (x - x1) * (y2 - y1) < 0) w--;
  }
  return w;
}
const insideArea = (pt, g) => (g.polys || []).some((rings) => rings.reduce((w, r) => w + winding(pt, r), 0) !== 0);
const boundsOf = (g) => {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const rings of g.polys || [])
    for (const r of rings)
      for (const [x, y] of r) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
  return { x0, y0, x1, y1 };
};

export function placesByCategory(doc, cities, { n = 3 } = {}) {
  const out = new Map((doc?.categories || []).map((c) => [c.id, []]));
  if (!doc || !Array.isArray(cities) || n <= 0) return out;
  const cats = catMap(doc);
  // Top of the drawing order first: the first area holding a place is the one showing there.
  const areas = areasInOrder(doc)
    .filter((f) => cats.has(f.properties.category))
    .reverse()
    .map((f) => {
      const g = worldGeom(f);
      return { cat: f.properties.category, g, b: boundsOf(g) };
    });
  if (!areas.length) return out;
  const names = new Map([...out.keys()].map((id) => [id, new Set()]));
  let open = out.size;
  // cities: largest first, so each list fills in rank order and stops at n.
  for (const c of cities) {
    if (!open) break;
    const [name, st, lon, lat] = c;
    if (!Number.isFinite(lon) || !Number.isFinite(lat)) continue;
    const pt = lonLatToWorld([lon, lat]);
    const a = areas.find((x) => pt[0] >= x.b.x0 && pt[0] <= x.b.x1 && pt[1] >= x.b.y0 && pt[1] <= x.b.y1 && insideArea(pt, x.g));
    if (!a) continue;
    const list = out.get(a.cat);
    if (list.length >= n || names.get(a.cat).has(name)) continue;
    names.get(a.cat).add(name);
    list.push({ name, st, lon, lat });
    if (list.length === n) open--;
  }
  return out;
}
