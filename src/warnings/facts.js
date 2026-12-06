// Facts read from a live NWS warning, for posts: the storm's motion and the
// estimated times it reaches the towns in its path. Only what the warning
// says, and arrival times only as estimates from its stated storm motion.
// No DOM: tested in Node (scripts/test-radar.mjs).

const KT_TO_MPH = 1.15078;
const MI_PER_DEG_LAT = 69.05;
const POINTS = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'];
const SHORT = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

// "2026-12-04T16:00:00-00:00...storm...239DEG...28KT...32.2,-89.83" (a line of storms has
// several points: "...32.2,-89.83 32.0,-89.9") -> { at, from, toward, mph, points: [[lon, lat]], words }
// or null. "from" is the direction the storm comes from, as the NWS gives it.
export function motionOf(raw) {
  const m = /^(\S+?)\.\.\.[^.]*\.\.\.(\d{1,3})DEG\.\.\.(\d{1,3})KT\.\.\.(.+)$/.exec(String(raw || '').trim());
  if (!m) return null;
  const at = new Date(m[1]);
  const points = [...m[4].matchAll(/(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/g)].map((p) => [+p[2], +p[1]]);
  if (Number.isNaN(at.getTime()) || !points.length) return null;
  const from = +m[2] % 360;
  const toward = (from + 180) % 360;
  const mph = Math.round(+m[3] * KT_TO_MPH);
  const i = Math.round(toward / 45) % 8;
  return { at, from, toward, mph, points, dir: SHORT[i], words: mph ? `${POINTS[i]} at ${mph} mph` : 'stationary' };
}

export function insideRings(rings, lon, lat) {
  let ok = false;
  for (const r of rings) {
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const [xi, yi] = r[i];
      const [xj, yj] = r[j];
      if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) ok = !ok;
    }
  }
  return ok;
}
export const ringsOfGeometry = (g) => (!g ? [] : g.type === 'Polygon' ? g.coordinates : g.type === 'MultiPolygon' ? g.coordinates.flat() : []);

// Miles along the storm's motion before it reaches a town (null if it isn't headed
// there): for one storm point, the town must lie within `width` miles of its track;
// for a line, the line moving along its motion must cross the town.
function milesTo(motion, lon, lat, width) {
  const lat0 = motion.points[0][1];
  const kx = MI_PER_DEG_LAT * Math.cos((lat0 * Math.PI) / 180);
  const xy = ([x, y]) => [(x - motion.points[0][0]) * kx, (y - lat0) * MI_PER_DEG_LAT];
  const a = (motion.toward * Math.PI) / 180;
  const u = [Math.sin(a), Math.cos(a)];
  const t = xy([lon, lat]);
  const pts = motion.points.map(xy);
  if (pts.length === 1) {
    const d = [t[0] - pts[0][0], t[1] - pts[0][1]];
    const along = d[0] * u[0] + d[1] * u[1];
    const cross = Math.abs(d[0] * u[1] - d[1] * u[0]);
    return cross <= width ? along : null;
  }
  let best = null;
  for (let i = 0; i < pts.length - 1; i++) {
    // p + s (q - p) + k u = t  ->  s (where on the line) and k (miles along the motion), by Cramer's rule
    const p = pts[i];
    const e = [pts[i + 1][0] - p[0], pts[i + 1][1] - p[1]];
    const det = e[0] * u[1] - u[0] * e[1];
    if (Math.abs(det) < 1e-9) continue;
    const r = [t[0] - p[0], t[1] - p[1]];
    const s = (r[0] * u[1] - u[0] * r[1]) / det;
    const k = (e[0] * r[1] - e[1] * r[0]) / det;
    if (s < -0.1 || s > 1.1) continue;
    if (best == null || Math.abs(k) < Math.abs(best)) best = k;
  }
  return best;
}

// The towns in the warning that the storm is moving toward, with estimated arrival
// times, soonest first. towns: [[name, state, lon, lat, population], ...].
// Leaves out towns already passed (more than a mile behind), arrivals after the warning
// ends, and everything when the storm motion is older than maxAgeMin or there is none.
// -> { at (motion time), motion, list: [{ name, state, eta: Date, minutes }] } or null
export function arrivalsOf(w, towns, { now = new Date(), max = 4, width = 6, maxAgeMin = 30 } = {}) {
  const motion = w?.motion ? (typeof w.motion === 'string' ? motionOf(w.motion) : w.motion) : null;
  if (!motion || !motion.mph) return null;
  if (now - motion.at > maxAgeMin * 60e3) return null;
  const rings = ringsOfGeometry(w.geometry);
  if (!rings.length) return null;
  const ends = w.ends ? new Date(w.ends).getTime() : Infinity;
  const seen = new Set();
  const list = [];
  for (const [name, state, lon, lat] of towns) {
    const key = `${name}|${state}`;
    if (seen.has(key) || !insideRings(rings, lon, lat)) continue;
    seen.add(key);
    const miles = milesTo(motion, lon, lat, width);
    if (miles == null || miles < -1) continue;
    const eta = new Date(motion.at.getTime() + (Math.max(0, miles) / motion.mph) * 3600e3);
    if (eta.getTime() > ends || eta.getTime() < now.getTime() - 2 * 60e3) continue;
    list.push({ name, state, eta, minutes: Math.max(0, Math.round((eta - now) / 60e3)) });
  }
  list.sort((a, b) => a.eta - b.eta);
  return list.length ? { at: motion.at, motion, list: list.slice(0, max) } : null;
}
