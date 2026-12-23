// Equal-area analysis grid for Animation Corner's historical archives.
//
// Density is only meaningful when every cell covers the same ground area, so
// counts are binned on a Lambert Azimuthal Equal-Area grid (WGS84 ellipsoid,
// Snyder 1987 "Map Projections — A Working Manual", pp. 187-190, the same
// formulas as EPSG method 9820) centred on North America. Every cell is
// exactly CELL_KM x CELL_KM of ground (25 km² at 5 km), at any latitude, so
// "flashes per cell" is a true areal density: divide by cellAreaKm2 for
// flashes per km².
//
// The grid is the measurement. Map zoom, canvas size and any cosmetic glow
// never change it; renderers sample it (see render/density.js).
//
// Pure module: no DOM, no Node APIs. Used by ingest scripts and the browser.

const A = 6378137; // WGS84 semi-major axis (m)
const F = 1 / 298.257223563;
const E2 = F * (2 - F);
const E = Math.sqrt(E2);
const RAD = Math.PI / 180;

function qOf(sinPhi) {
  const es = E * sinPhi;
  return (1 - E2) * (sinPhi / (1 - es * es) - (1 / (2 * E)) * Math.log((1 - es) / (1 + es)));
}

const QP = qOf(1);
const RQ = A * Math.sqrt(QP / 2); // authalic radius, ≈ 6371007.2 m

// Inverse authalic latitude series (Snyder eq. 3-18).
const C1 = E2 / 3 + (31 * E2 * E2) / 180 + (517 * E2 * E2 * E2) / 5040;
const C2 = (23 * E2 * E2) / 360 + (251 * E2 * E2 * E2) / 3780;
const C3 = (761 * E2 * E2 * E2) / 45360;

export function createLaea(lat0, lon0) {
  const phi1 = lat0 * RAD;
  const beta1 = Math.asin(qOf(Math.sin(phi1)) / QP);
  const sinB1 = Math.sin(beta1), cosB1 = Math.cos(beta1);
  const m1 = Math.cos(phi1) / Math.sqrt(1 - E2 * Math.sin(phi1) ** 2);
  const D = (A * m1) / (RQ * cosB1);
  const lam0 = lon0 * RAD;

  // [lon, lat] degrees -> [x, y] metres. Returns null for the antipode.
  function forward(lon, lat) {
    const beta = Math.asin(Math.max(-1, Math.min(1, qOf(Math.sin(lat * RAD)) / QP)));
    const sinB = Math.sin(beta), cosB = Math.cos(beta);
    const dl = lon * RAD - lam0;
    const den = 1 + sinB1 * sinB + cosB1 * cosB * Math.cos(dl);
    if (den <= 1e-12) return null;
    const B = RQ * Math.sqrt(2 / den);
    return [B * D * cosB * Math.sin(dl), (B / D) * (cosB1 * sinB - sinB1 * cosB * Math.cos(dl))];
  }

  // [x, y] metres -> [lon, lat] degrees.
  function inverse(x, y) {
    const xs = x / D, ys = y * D;
    const rho = Math.hypot(xs, ys);
    if (rho < 1e-9) return [lon0, lat0];
    const ce = 2 * Math.asin(Math.min(1, rho / (2 * RQ)));
    const sinC = Math.sin(ce), cosC = Math.cos(ce);
    const beta = Math.asin(cosC * sinB1 + (ys * sinC * cosB1) / rho);
    const lam = lam0 + Math.atan2(xs * sinC, rho * cosB1 * cosC - ys * sinB1 * sinC);
    const phi = beta + C1 * Math.sin(2 * beta) + C2 * Math.sin(4 * beta) + C3 * Math.sin(6 * beta);
    let lon = lam / RAD;
    if (lon > 180) lon -= 360;
    if (lon < -180) lon += 360;
    return [lon, phi / RAD];
  }

  return { forward, inverse };
}

// The v1 North America grid. Extent covers the MRMS CONUS domain (20-55°N,
// 130-60°W) with margin, so lightning and MESH-derived products share cells.
// Changing anything here is a new grid id (and a new archive version).
export const NA5 = Object.freeze({
  id: 'laea-na-5km-v1',
  crs: 'LAEA, WGS84 ellipsoid, lat0 45°N, lon0 100°W (EPSG:9820 method)',
  lat0: 45,
  lon0: -100,
  cellKm: 5,
  x0: -3250000, // west edge (m)
  y0: 1900000, // north edge (m); rows run north to south
  cols: 1490,
  rows: 960,
});

const projCache = new Map();
export function gridProjection(grid) {
  let p = projCache.get(grid.id);
  if (!p) {
    p = createLaea(grid.lat0, grid.lon0);
    projCache.set(grid.id, p);
  }
  return p;
}

export function cellAreaKm2(grid) {
  return grid.cellKm * grid.cellKm;
}

// Fractional column/row (cell centres at integer + 0.5) for a lon/lat, or null
// outside the projection. Callers decide what "outside the grid" means.
export function lonLatToGridXY(grid, lon, lat) {
  const xy = gridProjection(grid).forward(lon, lat);
  if (!xy) return null;
  const m = grid.cellKm * 1000;
  return [(xy[0] - grid.x0) / m, (grid.y0 - xy[1]) / m];
}

// Cell index (row-major) for a lon/lat, or -1 if outside the grid.
export function cellOf(grid, lon, lat) {
  const g = lonLatToGridXY(grid, lon, lat);
  if (!g) return -1;
  const c = Math.floor(g[0]), r = Math.floor(g[1]);
  if (c < 0 || r < 0 || c >= grid.cols || r >= grid.rows) return -1;
  return r * grid.cols + c;
}

export function cellCenter(grid, index) {
  const c = index % grid.cols, r = Math.floor(index / grid.cols);
  const m = grid.cellKm * 1000;
  return gridProjection(grid).inverse(grid.x0 + (c + 0.5) * m, grid.y0 - (r + 0.5) * m);
}

// Smallest cell window [c0, r0, c1, r1) covering a lon/lat box {w,e,s,n}
// (sampled along its edges, since straight lat/lon edges curve in LAEA).
export function windowOfBox(grid, box, pad = 1) {
  let c0 = Infinity, r0 = Infinity, c1 = -Infinity, r1 = -Infinity;
  const N = 24;
  for (let i = 0; i <= N; i++) {
    const f = i / N;
    for (const [lon, lat] of [
      [box.w + (box.e - box.w) * f, box.s],
      [box.w + (box.e - box.w) * f, box.n],
      [box.w, box.s + (box.n - box.s) * f],
      [box.e, box.s + (box.n - box.s) * f],
    ]) {
      const g = lonLatToGridXY(grid, lon, lat);
      if (!g) continue;
      c0 = Math.min(c0, g[0]); c1 = Math.max(c1, g[0]);
      r0 = Math.min(r0, g[1]); r1 = Math.max(r1, g[1]);
    }
  }
  if (!Number.isFinite(c0)) return null;
  const w = {
    c0: Math.max(0, Math.floor(c0) - pad),
    r0: Math.max(0, Math.floor(r0) - pad),
    c1: Math.min(grid.cols, Math.ceil(c1) + pad),
    r1: Math.min(grid.rows, Math.ceil(r1) + pad),
  };
  if (w.c1 <= w.c0 || w.r1 <= w.r0) return null;
  w.cols = w.c1 - w.c0;
  w.rows = w.r1 - w.r0;
  return w;
}
