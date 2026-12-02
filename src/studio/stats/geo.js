// Geography for statistical maps: an equal-area projection (Albers conic,
// the standard for U.S. statistical maps: a state's size on the map is its
// size on the ground, so big states don't look more important than they are),
// with Alaska, Hawaii and Puerto Rico as insets, and where each state's label goes.
//
// Outlines: public/data/stats/geo-states.json and geo-counties.json (rings as
// [x0, y0, dx, dy, ...] in hundredths of a degree). Projected coordinates are
// "map units": the lower 48 span about 0..1000 across; y grows downward.
// Pure apart from toPaths (Path2D, browser only).

const RAD = Math.PI / 180;
function albers(lat1, lat2, lat0, lon0) {
  const n = (Math.sin(lat1 * RAD) + Math.sin(lat2 * RAD)) / 2;
  const C = Math.cos(lat1 * RAD) ** 2 + 2 * n * Math.sin(lat1 * RAD);
  const rho0 = Math.sqrt(C - 2 * n * Math.sin(lat0 * RAD)) / n;
  return (lon, lat) => {
    const th = n * (lon - lon0) * RAD;
    const rho = Math.sqrt(Math.max(0, C - 2 * n * Math.sin(lat * RAD))) / n;
    return [rho * Math.sin(th), -(rho0 - rho * Math.cos(th))];
  };
}
const P = {
  conus: albers(29.5, 45.5, 37.5, -96),
  AK: albers(55, 65, 50, -154),
  HI: albers(8, 18, 3, -157),
  PR: albers(17, 19, 18, -66.4),
};
// Bounds of each part in its own projection (computed once from known corners).
const bboxOf = (proj, pts) => {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [lon, lat] of pts) {
    const [x, y] = proj(lon, lat);
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  }
  return [x0, y0, x1, y1];
};
const B = {
  conus: bboxOf(P.conus, [[-124.8, 48.4], [-124.4, 40], [-117.1, 32.5], [-97.4, 25.8], [-80.1, 25.1], [-81.4, 30.7], [-75.5, 35.2], [-66.9, 44.8], [-69.2, 47.5], [-95.2, 49.4], [-110, 49], [-123, 49], [-104, 49], [-87.5, 47.5], [-104.5, 29.5], [-100, 49], [-120, 49]]),
  AK: bboxOf(P.AK, [[-179.2, 51.2], [-168, 65.6], [-141, 70.1], [-130, 55], [-141, 60], [-156.8, 71.3], [-165, 54], [-150, 59]]),
  HI: bboxOf(P.HI, [[-160.3, 21.9], [-154.8, 19.5], [-155.9, 18.9], [-159.8, 22.2], [-156, 20.8]]),
  PR: bboxOf(P.PR, [[-67.3, 18.0], [-65.2, 18.5], [-67.2, 18.5], [-65.6, 17.9]]),
};
const W0 = 1000; // the lower 48's width in map units
const sc = W0 / (B.conus[2] - B.conus[0]);
const conusH = (B.conus[3] - B.conus[1]) * sc;
// Where each inset sits, in map units: [x, y, width] (height follows its shape).
const INSET = { AK: [10, conusH * 0.8, 170], HI: [205, conusH * 0.86, 100], PR: [880, conusH * 0.93, 64] };
function placer(part) {
  if (part === 'conus') return (x, y) => [(x - B.conus[0]) * sc, (y - B.conus[1]) * sc];
  const b = B[part];
  const [ix, iy, iw] = INSET[part];
  const s = iw / (b[2] - b[0]);
  return (x, y) => [ix + (x - b[0]) * s, iy + (y - b[1]) * s];
}
const PLACE = { conus: placer('conus'), AK: placer('AK'), HI: placer('HI'), PR: placer('PR') };
export const partOf = (st) => (st === 'AK' || st === 'HI' || st === 'PR' ? st : 'conus');
// A point (lon, lat) of a state's map part -> map units.
export function project(lon, lat, st) {
  const part = partOf(st);
  const l = part === 'AK' && lon > 0 ? lon - 360 : lon;
  const [x, y] = P[part](l, lat);
  return PLACE[part](x, y);
}
// The whole map's extent (map units), insets included or not.
export const MAP_EXTENT = { w: W0, h: conusH * 1.02 };
export const insetBoxes = () =>
  Object.fromEntries(
    ['AK', 'HI', 'PR'].map((p) => {
      const b = B[p];
      const [ix, iy, iw] = INSET[p];
      return [p, { x: ix, y: iy, w: iw, h: ((b[3] - b[1]) * iw) / (b[2] - b[0]) }];
    })
  );

// Unpacks a stored outline into projected rings: [[x, y, x, y, ...], ...].
export function projectRings(packed, st) {
  const out = [];
  for (const r of packed) {
    const ring = [];
    let x = r[0];
    let y = r[1];
    for (let i = 0; i < r.length; i += 2) {
      if (i) {
        x += r[i];
        y += r[i + 1];
      }
      const [px, py] = project(x / 100, y / 100, st);
      ring.push(px, py);
    }
    out.push(ring);
  }
  return out;
}
export function ringsBox(rings) {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const r of rings)
    for (let i = 0; i < r.length; i += 2) {
      x0 = Math.min(x0, r[i]);
      x1 = Math.max(x1, r[i]);
      y0 = Math.min(y0, r[i + 1]);
      y1 = Math.max(y1, r[i + 1]);
    }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}
// Path2D per feature (browser only), in map units.
export function toPath(rings) {
  const p = new Path2D();
  for (const r of rings) {
    p.moveTo(r[0], r[1]);
    for (let i = 2; i < r.length; i += 2) p.lineTo(r[i], r[i + 1]);
    p.closePath();
  }
  return p;
}

// Label points (lon, lat): where a state's name reads best (its visual middle, not its centroid).
export const LABEL_AT = {
  AL: [-86.75, 32.7], AK: [-152, 63.5], AZ: [-111.7, 34.2], AR: [-92.4, 34.8], CA: [-119.6, 37.0], CO: [-105.5, 39.0], CT: [-72.7, 41.6], DE: [-75.5, 39.0], DC: [-77.03, 38.9],
  FL: [-81.6, 28.3], GA: [-83.4, 32.6], HI: [-156.9, 20.3], ID: [-114.6, 43.6], IL: [-89.2, 40.1], IN: [-86.3, 39.9], IA: [-93.5, 42.0], KS: [-98.4, 38.5], KY: [-85.0, 37.5],
  LA: [-92.3, 30.9], ME: [-69.2, 45.3], MD: [-76.7, 39.1], MA: [-71.8, 42.3], MI: [-84.7, 43.3], MN: [-94.3, 46.1], MS: [-89.7, 32.7], MO: [-92.5, 38.4], MT: [-109.6, 47.0],
  NE: [-99.8, 41.5], NV: [-116.9, 39.2], NH: [-71.6, 43.7], NJ: [-74.6, 40.1], NM: [-106.1, 34.4], NY: [-75.3, 42.9], NC: [-79.3, 35.5], ND: [-100.5, 47.5], OH: [-82.8, 40.3],
  OK: [-97.3, 35.5], OR: [-120.5, 43.9], PA: [-77.6, 40.9], RI: [-71.5, 41.7], SC: [-80.9, 33.8], SD: [-100.2, 44.4], TN: [-86.4, 35.8], TX: [-99.0, 31.3], UT: [-111.7, 39.3],
  VT: [-72.7, 44.0], VA: [-78.6, 37.5], WA: [-120.4, 47.4], WV: [-80.7, 38.6], WI: [-89.9, 44.6], WY: [-107.5, 43.0], PR: [-66.45, 18.2],
};
// Too small to hold a label on a national map: labeled in a column off the Atlantic coast, with a leader line.
export const SMALL_STATES = ['VT', 'NH', 'MA', 'RI', 'CT', 'NJ', 'DE', 'MD', 'DC'];
export function labelSpots(nationwide) {
  const out = {};
  for (const [st, [lon, lat]] of Object.entries(LABEL_AT)) {
    const [x, y] = project(lon, lat, st);
    out[st] = { x, y, at: [x, y], side: false };
  }
  if (nationwide) {
    // The column: right of the coast, below Maine, from Vermont down to DC.
    const x = 975;
    const top = project(-70, 43.3, 'NE')[1];
    SMALL_STATES.forEach((st, i) => {
      const at = [out[st].x, out[st].y];
      out[st] = { x, y: top + i * 0.034 * conusH, at, side: true };
    });
  }
  return out;
}
