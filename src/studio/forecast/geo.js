// Geometry for hand-drawn forecasts: measuring, simplifying, smoothing,
// validating and repairing shapes. Pure functions (no DOM), tested in Node
// (scripts/test-forecast.mjs).
//
// Coordinates: GeoJSON order, [lon, lat] in degrees. Planar work
// (simplifying, crossings, areas on screen) happens in Mercator world
// coordinates (projection.js), where the map is drawn, so what you see is
// what is measured. Distances and circles use the sphere.

import { lonLatToWorld, worldToLonLat } from '../projection.js';

const RAD = Math.PI / 180;
export const EARTH_R = 6371008.8; // mean Earth radius, meters
export const MI = 1609.344; // meters in a mile

// ---------- the sphere

// Great-circle distance in meters.
export function distance([lon1, lat1], [lon2, lat2]) {
  const dLat = (lat2 - lat1) * RAD;
  const dLon = (lon2 - lon1) * RAD;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * RAD) * Math.cos(lat2 * RAD) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_R * Math.asin(Math.min(1, Math.sqrt(a)));
}
// The point dist meters from p on a bearing (degrees clockwise from north).
export function destination([lon, lat], bearing, dist) {
  const d = dist / EARTH_R;
  const b = bearing * RAD;
  const f1 = lat * RAD;
  const f2 = Math.asin(Math.sin(f1) * Math.cos(d) + Math.cos(f1) * Math.sin(d) * Math.cos(b));
  const l2 = lon * RAD + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(f1), Math.cos(d) - Math.sin(f1) * Math.sin(f2));
  return [((((l2 / RAD + 540) % 360) + 360) % 360) - 180, f2 / RAD];
}
// Initial bearing from a to b (degrees clockwise from north).
export function bearing([lon1, lat1], [lon2, lat2]) {
  const y = Math.sin((lon2 - lon1) * RAD) * Math.cos(lat2 * RAD);
  const x = Math.cos(lat1 * RAD) * Math.sin(lat2 * RAD) - Math.sin(lat1 * RAD) * Math.cos(lat2 * RAD) * Math.cos((lon2 - lon1) * RAD);
  return ((Math.atan2(y, x) / RAD) + 360) % 360;
}
// A circle of radius meters around center: every point that far on the
// ground (so it looks taller than wide on a Mercator map, as it should).
// A closed GeoJSON ring.
export function geodesicCircle(center, radius, n = 96) {
  const ring = [];
  for (let i = 0; i < n; i++) ring.push(destination(center, (i / n) * 360, radius));
  ring.push(ring[0].slice());
  return ring;
}
// Area of a lon/lat ring on the sphere, square meters (always positive).
export function sphericalArea(ring) {
  let s = 0;
  const pts = openRing(ring);
  for (let i = 0; i < pts.length; i++) {
    const [l1, f1] = pts[i];
    const [l2, f2] = pts[(i + 1) % pts.length];
    s += (l2 - l1) * RAD * (2 + Math.sin(f1 * RAD) + Math.sin(f2 * RAD));
  }
  return Math.abs((s * EARTH_R * EARTH_R) / 2);
}

// ---------- rings

const same = (a, b, eps = 1e-12) => Math.abs(a[0] - b[0]) <= eps && Math.abs(a[1] - b[1]) <= eps;
// Without the repeated closing point.
export const openRing = (ring) => (ring.length > 1 && same(ring[0], ring[ring.length - 1]) ? ring.slice(0, -1) : ring.slice());
// With it (GeoJSON rings end where they start).
export const closeRing = (ring) => {
  const r = openRing(ring);
  return r.length ? [...r, r[0].slice()] : r;
};
// Consecutive repeats removed (a click that landed twice in one place).
export function dedupe(pts, eps = 1e-9) {
  const out = [];
  for (const p of pts) if (!out.length || !same(out[out.length - 1], p, eps)) out.push(p);
  return out;
}
// Signed area of an open or closed planar ring (shoelace); counterclockwise > 0 in y-up coordinates.
export function signedArea(ring) {
  const r = openRing(ring);
  let a = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += (r[j][0] - r[i][0]) * (r[j][1] + r[i][1]);
  return a / 2;
}
export const planarArea = (ring) => Math.abs(signedArea(ring));
// GeoJSON's right-hand rule: outer rings counterclockwise, holes clockwise.
export function orientRing(ring, outer = true) {
  const r = closeRing(ring);
  const ccw = signedArea(r.map(lonLatToWorld)) > 0;
  return ccw === outer ? r : r.slice().reverse();
}

// Even-odd point in ring (planar).
export function inRing([x, y], ring) {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}
// Point in a Polygon's or MultiPolygon's rings (holes respected).
export function inPolygon(p, polygons) {
  for (const rings of polygons) {
    if (!rings.length || !inRing(p, rings[0])) continue;
    if (!rings.slice(1).some((h) => inRing(p, h))) return true;
  }
  return false;
}

// Distance from p to segment ab, and where along it (t 0..1).
export function toSegment([px, py], [ax, ay], [bx, by]) {
  const dx = bx - ax;
  const dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)));
  return { d: Math.hypot(px - (ax + t * dx), py - (ay + t * dy)), t };
}

// ---------- crossings

function cross(o, a, b) {
  return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
}
// Where segments ab and cd cross, strictly inside both (null if they don't).
export function segmentCrossing(a, b, c, d) {
  const d1 = cross(c, d, a);
  const d2 = cross(c, d, b);
  const d3 = cross(a, b, c);
  const d4 = cross(a, b, d);
  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) {
    const t = d1 / (d1 - d2);
    return [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
  }
  return null;
}
// Every place a closed planar ring crosses itself: [{ i, j, at }] (segment i
// is ring[i]->ring[i+1]). Neighboring segments share a point and never count.
export function selfCrossings(ring, limit = Infinity) {
  const r = openRing(ring);
  const n = r.length;
  const out = [];
  if (n < 4) return out;
  // Bounding boxes first: most pairs are far apart.
  const box = r.map((p, i) => {
    const q = r[(i + 1) % n];
    return [Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.max(p[0], q[0]), Math.max(p[1], q[1])];
  });
  for (let i = 0; i < n; i++)
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue; // they share the first point
      const A = box[i];
      const B = box[j];
      if (A[2] < B[0] || B[2] < A[0] || A[3] < B[1] || B[3] < A[1]) continue;
      const at = segmentCrossing(r[i], r[(i + 1) % n], r[j], r[(j + 1) % n]);
      if (at) {
        out.push({ i, j, at });
        if (out.length >= limit) return out;
      }
    }
  return out;
}
// Splits a planar ring that crosses itself into simple rings (a figure
// eight becomes two lobes; a small overshoot loop from freehand drawing
// becomes a sliver). Rings smaller than minShare of the whole are dropped.
// -> array of open rings, largest first.
export function splitCrossings(ring, minShare = 0.02) {
  const total = planarArea(ring);
  const work = [openRing(ring)];
  const done = [];
  let guard = 0;
  while (work.length && guard++ < 500) {
    const r = work.pop();
    const [c] = selfCrossings(r, 1);
    if (!c) {
      done.push(r);
      continue;
    }
    const a = [...r.slice(0, c.i + 1), c.at, ...r.slice(c.j + 1)];
    const b = [c.at, ...r.slice(c.i + 1, c.j + 1)];
    for (const piece of [a, b]) if (dedupe(piece).length >= 3) work.push(dedupe(piece));
  }
  return done.filter((r) => planarArea(r) >= total * minShare && r.length >= 3).sort((x, y) => planarArea(y) - planarArea(x));
}

// ---------- simplifying and smoothing (planar points)

// Douglas-Peucker: drops points closer than tol to the line through their neighbors.
export function simplifyLine(pts, tol) {
  if (pts.length <= 2 || !(tol > 0)) return pts.slice();
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [s, e] = stack.pop();
    let best = -1;
    let bestD = tol;
    for (let i = s + 1; i < e; i++) {
      const { d } = toSegment(pts[i], pts[s], pts[e]);
      if (d > bestD) {
        bestD = d;
        best = i;
      }
    }
    if (best > 0) {
      keep[best] = 1;
      stack.push([s, best], [best, e]);
    }
  }
  return pts.filter((_, i) => keep[i]);
}
// A closed ring simplified the same way (split at its two farthest points
// so the result doesn't depend on where drawing started).
export function simplifyRing(ring, tol) {
  const r = openRing(ring);
  if (r.length <= 4 || !(tol > 0)) return r;
  let far = 0;
  let farD = -1;
  for (let i = 1; i < r.length; i++) {
    const d = Math.hypot(r[i][0] - r[0][0], r[i][1] - r[0][1]);
    if (d > farD) {
      farD = d;
      far = i;
    }
  }
  const a = simplifyLine(r.slice(0, far + 1), tol);
  const b = simplifyLine([...r.slice(far), r[0]], tol);
  const out = [...a, ...b.slice(1, -1)];
  return out.length >= 3 ? out : r;
}
// Simplified, but never changing the area by more than maxChange (a share):
// the tolerance halves until it doesn't.
export function simplifyRingKeepArea(ring, tol, maxChange = 0.01) {
  const a0 = planarArea(ring);
  let t = tol;
  for (let i = 0; i < 8; i++) {
    const s = simplifyRing(ring, t);
    if (!a0 || Math.abs(planarArea(s) - a0) / a0 <= maxChange) return s;
    t /= 2;
  }
  return openRing(ring);
}
// Moving average over a stroke (window: points each side); ends stay put
// (open lines) or wrap (closed rings). Smooths a shaky hand.
export function smoothPoints(pts, window, closed = false) {
  const w = Math.round(window);
  if (w < 1 || pts.length < 3) return pts.slice();
  const n = pts.length;
  return pts.map((p, i) => {
    if (!closed && (i === 0 || i === n - 1)) return p.slice();
    let sx = 0;
    let sy = 0;
    let c = 0;
    for (let k = -w; k <= w; k++) {
      let j = i + k;
      if (closed) j = ((j % n) + n) % n;
      else if (j < 0 || j >= n) continue;
      sx += pts[j][0];
      sy += pts[j][1];
      c++;
    }
    return [sx / c, sy / c];
  });
}
// Averaging pulls a ring's edge inward; scale it back about its centroid so
// the area is what was drawn.
export function restoreArea(ring, area) {
  const a = planarArea(ring);
  if (!a || !area) return ring;
  const r = openRing(ring);
  const cx = r.reduce((s, p) => s + p[0], 0) / r.length;
  const cy = r.reduce((s, p) => s + p[1], 0) / r.length;
  const f = Math.sqrt(area / a);
  return r.map(([x, y]) => [cx + (x - cx) * f, cy + (y - cy) * f]);
}
// A smooth curve through the points (centripetal Catmull-Rom: no loops or
// overshoot at sharp turns). Passes through every point you placed.
export function spline(pts, closed = false, steps = 8) {
  const P = closed ? openRing(pts) : pts;
  const n = P.length;
  if (n < 3) return closed ? closeRing(P) : P.slice();
  const out = [];
  const get = (i) => (closed ? P[((i % n) + n) % n] : P[Math.max(0, Math.min(n - 1, i))]);
  const segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const p0 = get(i - 1);
    const p1 = get(i);
    const p2 = get(i + 1);
    const p3 = get(i + 2);
    const t01 = Math.pow(Math.hypot(p1[0] - p0[0], p1[1] - p0[1]), 0.5) || 1e-9;
    const t12 = Math.pow(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]), 0.5) || 1e-9;
    const t23 = Math.pow(Math.hypot(p3[0] - p2[0], p3[1] - p2[1]), 0.5) || 1e-9;
    const m1 = [0, 1].map((k) => (p2[k] - p1[k] + t12 * ((p1[k] - p0[k]) / t01 - (p2[k] - p0[k]) / (t01 + t12))));
    const m2 = [0, 1].map((k) => (p2[k] - p1[k] + t12 * ((p3[k] - p2[k]) / t23 - (p3[k] - p1[k]) / (t12 + t23))));
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      const t2 = t * t;
      const t3 = t2 * t;
      const h00 = 2 * t3 - 3 * t2 + 1;
      const h10 = t3 - 2 * t2 + t;
      const h01 = -2 * t3 + 3 * t2;
      const h11 = t3 - t2;
      out.push([0, 1].map((k) => h00 * p1[k] + h10 * m1[k] + h01 * p2[k] + h11 * m2[k]));
    }
  }
  if (closed) out.push(out[0].slice());
  else out.push(P[n - 1].slice());
  return out;
}

// ---------- lon/lat helpers (through the map's projection)

export const toWorldPts = (pts) => pts.map(lonLatToWorld);
export const toLonLatPts = (pts) => pts.map((p) => round(worldToLonLat(p)));
// 6 decimals: about 10 cm, plenty for a hand-drawn forecast, and small files.
const round = ([lon, lat]) => [Math.round(lon * 1e6) / 1e6, Math.round(lat * 1e6) / 1e6];
export const roundLonLat = round;

// Planar length of a line in world units.
export function lineLength(pts) {
  let s = 0;
  for (let i = 1; i < pts.length; i++) s += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  return s;
}
// Points every `step` along a line, with the direction there: [{ p, angle }]
// (angle of travel, radians, in the coordinates given). For front symbols.
export function alongLine(pts, step, offset = step / 2) {
  const out = [];
  let next = offset;
  let walked = 0;
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1];
    const [bx, by] = pts[i];
    const len = Math.hypot(bx - ax, by - ay);
    if (!len) continue;
    while (next <= walked + len) {
      const t = (next - walked) / len;
      out.push({ p: [ax + (bx - ax) * t, ay + (by - ay) * t], angle: Math.atan2(by - ay, bx - ax), i: out.length });
      next += step;
    }
    walked += len;
  }
  return out;
}

// ---------- validation

export const LIMITS = { lon: [-180, 180], lat: [-85, 85], maxPoints: 20000 };
const finitePair = (p) => Array.isArray(p) && p.length >= 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]);
const inRange = ([lon, lat]) => lon >= LIMITS.lon[0] && lon <= LIMITS.lon[1] && lat >= LIMITS.lat[0] && lat <= LIMITS.lat[1];

// Checks a geometry for drawing and saving. -> { ok, errors: [text], warnings: [text], crossings }
// Errors make it unusable; warnings are drawn anyway (a ring that crosses
// itself fills predictably by the nonzero rule, and can be fixed).
// Geometries are never changed in place (an edit makes a new one), so each
// is checked once.
const checked = new WeakMap();
export function checkGeometry(g) {
  if (g && typeof g === 'object') {
    let r = checked.get(g);
    if (!r) {
      r = checkGeometryNow(g);
      checked.set(g, r);
    }
    return r;
  }
  return checkGeometryNow(g);
}
function checkGeometryNow(g) {
  const errors = [];
  const warnings = [];
  let crossings = 0;
  if (!g || typeof g !== 'object') return { ok: false, errors: ['No geometry.'], warnings, crossings };
  const allowed = ['Point', 'LineString', 'Polygon', 'MultiPolygon', 'MultiLineString'];
  if (!allowed.includes(g.type)) return { ok: false, errors: [`${g.type || 'Unknown'} shapes aren't supported.`], warnings, crossings };
  const pts = (list) => {
    let count = 0;
    for (const p of list) {
      if (!finitePair(p)) {
        errors.push('A point has no valid coordinates.');
        return count;
      }
      if (!inRange(p)) {
        errors.push('A point is off the map (longitude -180 to 180, latitude -85 to 85).');
        return count;
      }
      count++;
    }
    return count;
  };
  let total = 0;
  const ring = (r, label) => {
    if (!Array.isArray(r)) return errors.push(`${label} isn't a list of points.`);
    total += pts(r);
    const open = dedupe(openRing(r));
    if (open.length < 3) return errors.push(`${label} needs at least 3 different points.`);
    const w = open.map(lonLatToWorld);
    const x = selfCrossings(w, 50).length;
    crossings += x;
    // A ring that crosses itself can have no net area (a figure eight): measure its pieces.
    const area = x ? splitCrossings(w, 0).reduce((s, p) => s + planarArea(p), 0) : planarArea(w);
    if (area < 1e-10) return errors.push(`${label} has no area.`);
    return null;
  };
  if (g.type === 'Point') {
    if (!finitePair(g.coordinates)) errors.push('The point has no valid coordinates.');
    else if (!inRange(g.coordinates)) errors.push('The point is off the map.');
  } else if (g.type === 'LineString' || g.type === 'MultiLineString') {
    const lines = g.type === 'LineString' ? [g.coordinates] : g.coordinates;
    if (!Array.isArray(lines) || !lines.length) errors.push('The line has no points.');
    else
      for (const l of lines) {
        if (!Array.isArray(l)) {
          errors.push("A line isn't a list of points.");
          continue;
        }
        total += pts(l);
        if (dedupe(l).length < 2) errors.push('A line needs at least 2 different points.');
      }
  } else {
    const polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
    if (!Array.isArray(polys) || !polys.length) errors.push('The area has no outline.');
    else
      polys.forEach((rings, i) => {
        if (!Array.isArray(rings) || !rings.length) return errors.push('An area has no outline.');
        rings.forEach((r, j) => ring(r, j ? `A hole in area ${i + 1}` : polys.length > 1 ? `Area ${i + 1}` : 'The area'));
        return null;
      });
  }
  if (total > LIMITS.maxPoints) errors.push(`It has ${total.toLocaleString('en-US')} points; the most one shape can have is ${LIMITS.maxPoints.toLocaleString('en-US')}.`);
  if (crossings) warnings.push(crossings === 1 ? 'The outline crosses itself once.' : `The outline crosses itself ${crossings} times.`);
  return { ok: !errors.length, errors: [...new Set(errors)], warnings, crossings };
}

// A polygon or multipolygon with its crossing outlines split into simple
// areas (holes kept with the area they sit in). -> a Polygon or MultiPolygon, or null.
export function repairPolygon(g) {
  const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
  const out = [];
  for (const rings of polys) {
    const outers = splitCrossings(rings[0].map(lonLatToWorld));
    const holes = rings.slice(1).flatMap((h) => splitCrossings(h.map(lonLatToWorld), 0));
    for (const o of outers) {
      const mine = holes.filter((h) => inRing(h[0], o));
      out.push([orientRing(toLonLatPts(o), true), ...mine.map((h) => orientRing(toLonLatPts(h), false))]);
    }
  }
  if (!out.length) return null;
  return out.length === 1 ? { type: 'Polygon', coordinates: out[0] } : { type: 'MultiPolygon', coordinates: out };
}

// The box around a set of features, padded (for "Fit my forecast" and "Zoom to it").
export function boxOfFeatures(features) {
  let w = Infinity;
  let e = -Infinity;
  let s = Infinity;
  let n = -Infinity;
  const add = ([lon, lat]) => {
    w = Math.min(w, lon);
    e = Math.max(e, lon);
    s = Math.min(s, lat);
    n = Math.max(n, lat);
  };
  const walk = (c) => (typeof c[0] === 'number' ? add(c) : c.forEach(walk));
  for (const f of features) {
    if (!f.geometry) continue;
    walk(f.geometry.coordinates);
    if (f.properties.role === 'circle') {
      const r = (f.properties.radius || 0) / 111320;
      const [lon, lat] = f.geometry.coordinates;
      add([lon - r / Math.cos((lat * Math.PI) / 180), lat - r]);
      add([lon + r / Math.cos((lat * Math.PI) / 180), lat + r]);
    }
  }
  if (!Number.isFinite(w)) return null;
  // Padded in Mercator so the margin looks even, at least about 60 miles across.
  const [x0, y0] = lonLatToWorld([w, s]);
  const [x1, y1] = lonLatToWorld([e, n]);
  const px = Math.max(0.9, (x1 - x0) * 0.12);
  const py = Math.max(0.9, (y1 - y0) * 0.12);
  const [W0, S0] = worldToLonLat([x0 - px, y0 - py]);
  const [E0, N0] = worldToLonLat([x1 + px, y1 + py]);
  return { w: W0, e: E0, s: S0, n: N0 };
}
