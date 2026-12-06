// Tornado replay (docs/tornado-replay-plan.md): what of the archive belongs to one event. Pure,
// tested in Node (scripts/test-tornado.mjs).
//
// An event (/events/<slug>) has a window (UTC) and points along its path (src/seo/eventPaths.js).
// Its warnings are the tornado and severe thunderstorm warnings in effect in the window whose area,
// at any statement, covered a point of the path; its reports, the tornado reports in the window
// near the path. Nothing else is taken, nothing is added.

export const LEVEL3_FROM = '2020-04-01';
// The event page's radar products: Level III (every low-level scan) from April 2020, Level II
// (one lowest-tilt scan per volume) before. [product id, tilt].
export const SITE_PRODUCTS = {
  level3: { ref: ['site-reflectivity', undefined], vel: ['site-vel-tilt', 'N0'], cc: ['site-cc', 'N0'] },
  level2: { ref: ['l2-ref', undefined], vel: ['l2-vel', undefined], cc: ['l2-cc', undefined] },
};
export const PRODUCT_WORDS = { ref: 'Reflectivity', vel: 'Velocity', cc: 'Correlation coefficient' };

// Point in polygon ([lon, lat] rings).
export function insideRing([x, y], ring) {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

// path: { start, end (ISO 'YYYY-MM-DDTHH:MMZ'), points: [[lat, lon], ...] } -> { start, end } ms.
export const windowOf = (path) => ({ start: Date.parse(path.start.replace('Z', ':00Z')), end: Date.parse(path.end.replace('Z', ':00Z')) });

// Lives (outbreak/vtec.js) in effect in the window that covered a path point at any statement.
export function pathLives(lives, path) {
  const { start, end } = windowOf(path);
  const pts = path.points.map(([lat, lon]) => [lon, lat]);
  return lives
    .filter((l) => l.issued < end && (l.ends ?? l.issued) > start)
    .filter((l) => l.steps.some((s) => s.polygon?.length > 2 && pts.some((p) => insideRing(p, s.polygon))))
    .sort((a, b) => a.issued - b.issued);
}

// The box around the path, padded: [w, s, e, n].
export function boxOfPath(path, pad = 0) {
  const lats = path.points.map((p) => p[0]);
  const lons = path.points.map((p) => p[1]);
  return [Math.min(...lons) - pad, Math.min(...lats) - pad, Math.max(...lons) + pad, Math.max(...lats) + pad];
}

// Tornado reports in the window, within `pad` degrees of the path's box.
export function pathReports(reports, path, pad = 0.25) {
  const { start, end } = windowOf(path);
  const [w, s, e, n] = boxOfPath(path, pad);
  return reports.filter((r) => r.kind?.id === 'tornado' && +r.time >= start && +r.time <= end && r.lon >= w && r.lon <= e && r.lat >= s && r.lat <= n);
}

// Scans in the window (each { t, ... }), in time order, plus the last one before it (what the
// radar showed when the window opened).
export function scansInWindow(scans, { start, end }) {
  const sorted = [...scans].sort((a, b) => a.t - b.t);
  const before = sorted.filter((s) => s.t < start).pop();
  return [...(before ? [before] : []), ...sorted.filter((s) => s.t >= start && s.t <= end)];
}

// The scan shown at time t: the newest at or before t (none before the first).
export function scanAt(scans, t) {
  let lo = 0;
  let hi = scans.length - 1;
  let best = null;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (scans[mid].t <= t) {
      best = scans[mid];
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return best;
}
