// Geography for Animation Corner: one inclusion rule shared by the map, the
// counts and the statistics, so they always agree.
//
// spec:
//   { kind: 'national' }                          lower 48 (the CONUS box)
//   { kind: 'states', states: ['KS', ...] }       inside the states' outlines
//   { kind: 'radius', center: [lon, lat], miles, label }
//   { kind: 'box', box: { w, e, s, n }, label }
//
// Gridded products include a cell when its CENTRE is inside; point products
// (reports, track start points) when the point is inside. Tornado tracks
// follow the existing statistics rule instead (any state segment inside —
// see products/tornado.js), because tracks are lines, not points.
//
// geo: decoded state outlines, [{ st, rings: [[lon, lat]...], box }]
// (stats/prelim.js stateShapes(geo-states.json)). Pure module.

import { STATES as STATE_NAMES } from '../../warnings/history.js';

export const CONUS_BOX = { w: -125, e: -66.5, s: 24.3, n: 49.5 };
const MI_PER_DEG_LAT = 69.0;

function inRings(rings, lon, lat) {
  let hit = false;
  for (const ring of rings)
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i];
      const [xj, yj] = ring[j];
      if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) hit = !hit;
    }
  return hit;
}

// The area as words after a noun: "over the Lower 48", "over Kansas", "within 150 miles of
// Oklahoma City" (prep: 'over' or 'in'). Titles and sentences read naturally in every area kind.
export function wherePhrase(region, prep = 'over') {
  if (!region || region.kind === 'national') return `${prep} the Lower 48`;
  if (region.kind === 'radius') return region.label.replace(/^Within/, 'within');
  return `${prep} ${region.label}`;
}

export function regionOf(spec, shapes = []) {
  const kind = spec?.kind || 'national';
  if (kind === 'states') {
    const codes = (spec.states || []).map((s) => String(s).toUpperCase());
    const picked = shapes.filter((s) => codes.includes(s.st));
    if (!picked.length) throw new Error(`No outline for ${codes.join(', ') || 'the chosen state'}.`);
    let w = 180, s = 90, e = -180, n = -90;
    for (const p of picked) {
      w = Math.min(w, p.box[0]); s = Math.min(s, p.box[1]); e = Math.max(e, p.box[2]); n = Math.max(n, p.box[3]);
    }
    return {
      kind,
      states: codes,
      label: codes.length === 1 ? STATE_NAMES[codes[0]] || codes[0] : codes.length <= 3 ? codes.map((c) => STATE_NAMES[c] || c).join(', ') : `${codes.length} states`,
      box: { w, e, s, n },
      outline: picked.flatMap((p) => p.rings),
      contains: (lon, lat) => {
        if (lon < w || lon > e || lat < s || lat > n) return false;
        for (const p of picked) if (lon >= p.box[0] && lon <= p.box[2] && lat >= p.box[1] && lat <= p.box[3] && inRings(p.rings, lon, lat)) return true;
        return false;
      },
    };
  }
  if (kind === 'radius') {
    const [lon0, lat0] = spec.center;
    const mi = Math.max(5, Math.min(600, +spec.miles || 100));
    const dLat = mi / MI_PER_DEG_LAT;
    const dLon = dLat / Math.max(0.2, Math.cos((lat0 * Math.PI) / 180));
    const R = 3958.8;
    const rad = Math.PI / 180;
    return {
      kind,
      label: spec.label ? `Within ${mi} miles of ${spec.label}` : `Within ${mi} miles`,
      box: { w: lon0 - dLon, e: lon0 + dLon, s: lat0 - dLat, n: lat0 + dLat },
      outline: [Array.from({ length: 73 }, (_, i) => {
        const a = (i / 72) * 2 * Math.PI;
        return [lon0 + dLon * Math.cos(a), lat0 + dLat * Math.sin(a)];
      })],
      // Great-circle distance (haversine).
      contains: (lon, lat) => {
        const dp = (lat - lat0) * rad, dl = (lon - lon0) * rad;
        const h = Math.sin(dp / 2) ** 2 + Math.cos(lat0 * rad) * Math.cos(lat * rad) * Math.sin(dl / 2) ** 2;
        return 2 * R * Math.asin(Math.min(1, Math.sqrt(h))) <= mi;
      },
    };
  }
  const box = kind === 'box' ? spec.box : CONUS_BOX;
  if (!(box && box.e > box.w && box.n > box.s)) throw new Error('The map area needs west < east and south < north.');
  const lower48 = kind === 'national' ? shapes.filter((s) => !['AK', 'HI', 'PR', 'VI', 'GU', 'AS', 'MP'].includes(s.st)) : null;
  return {
    kind,
    label: kind === 'box' ? spec.label || 'Custom area' : 'Lower 48 states',
    box: { ...box },
    outline: lower48 ? lower48.flatMap((p) => p.rings) : [[[box.w, box.s], [box.e, box.s], [box.e, box.n], [box.w, box.n], [box.w, box.s]]],
    contains: lower48 && lower48.length
      ? (lon, lat) => {
          for (const p of lower48) if (lon >= p.box[0] && lon <= p.box[2] && lat >= p.box[1] && lat <= p.box[3] && inRings(p.rings, lon, lat)) return true;
          return false;
        }
      : (lon, lat) => lon >= box.w && lon <= box.e && lat >= box.s && lat <= box.n,
  };
}
