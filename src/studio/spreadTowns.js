// Towns to name for an area: the largest ones, spread across it, so one metro
// (Dallas, Plano, Garland, Frisco) doesn't stand for an area that reaches far
// beyond it. Every town named is still inside the area; only which ones are
// named changes. No DOM: tested in Node (scripts/test-studio.mjs).
//
// towns: [{ name, st, lon, lat, ... }] largest first (cities.json order).
// rings: the area's [lon, lat] rings (for its size).
// -> up to n towns, largest first, each at least `gap` miles from the others,
//    where gap is a fifth of the area's width (at least 25 miles).
const MI_PER_DEG = 69.05;

export function areaMiles(rings) {
  let [w, s, e, n] = [180, 90, -180, -90];
  for (const r of rings)
    for (const [x, y] of r) {
      w = Math.min(w, x);
      e = Math.max(e, x);
      s = Math.min(s, y);
      n = Math.max(n, y);
    }
  if (w > e) return 0;
  const kx = MI_PER_DEG * Math.cos((((s + n) / 2) * Math.PI) / 180);
  return Math.hypot((e - w) * kx, (n - s) * MI_PER_DEG);
}

export function milesBetween(a, b) {
  const kx = MI_PER_DEG * Math.cos((((a.lat + b.lat) / 2) * Math.PI) / 180);
  return Math.hypot((a.lon - b.lon) * kx, (a.lat - b.lat) * MI_PER_DEG);
}

export function spreadTowns(towns, rings, n = 4) {
  const gap = Math.max(25, areaMiles(rings) / 5);
  const picked = [];
  for (const t of towns) {
    if (picked.length >= n) break;
    if (picked.every((p) => milesBetween(p, t) >= gap)) picked.push(t);
  }
  return picked;
}
