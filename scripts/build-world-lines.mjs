// Land and borders outside the United States, for The onion command center's maps
// (src/studio/onion/map.js): Natural Earth 1:50m countries and populated places (public domain,
// naturalearthdata.com). The US comes from states.json, which is finer, so lines that follow
// the US border or coast are left out here (two versions of one border would draw double).
//
//   node scripts/build-world-lines.mjs <ne_50m_admin_0_countries.geojson> <ne_50m_populated_places_simple.geojson>
//
// -> public/data/world-lines.json
//   { land: [ring], whole: [1 | 0: this ring is drawn as a line as it is], lines: [line], places: [[name, lon, lat, population]] }
//   ring/line: [x0, y0, dx, dy, ...] in hundredths of a degree, each point from the one before.
import { readFileSync, writeFileSync } from 'node:fs';

const [countriesFile, placesFile] = process.argv.slice(2);
if (!countriesFile || !placesFile) {
  console.error('usage: node scripts/build-world-lines.mjs <countries.geojson> <places.geojson>');
  process.exit(1);
}
const read = (f) => JSON.parse(readFileSync(f, 'utf8'));
const WIN = { w: -180, e: 30, s: -40, n: 75 }; // the Americas, the Atlantic, west Africa and Europe
const states = JSON.parse(readFileSync(new URL('../public/data/states.json', import.meta.url), 'utf8'));

// The US border and coast as a grid of 0.1 degree squares: a point is "on it" within about 0.15 degrees.
const near = new Set();
const cell = (x, y) => `${Math.round(x * 10)}|${Math.round(y * 10)}`;
for (const rings of Object.values(states))
  for (const r of rings)
    for (let i = 1; i < r.length; i++) {
      const [x0, y0] = r[i - 1];
      const [x1, y1] = r[i];
      const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 0.05));
      for (let j = 0; j <= n; j++) for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) near.add(cell(x0 + ((x1 - x0) * j) / n + a / 10, y0 + ((y1 - y0) * j) / n + b / 10));
    }
const onUS = ([x, y]) => near.has(cell(x, y));

// Points that move a line by less than about 0.02 degrees are left out (Douglas-Peucker).
function thin(pts, tol = 0.02) {
  if (pts.length < 4) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const mid = pts.length >> 1;
  keep[mid] = 1; // (a closed ring starts and ends at one point)
  const stack = [[0, mid], [mid, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    const [x0, y0] = pts[a];
    const [x1, y1] = pts[b];
    const len = Math.hypot(x1 - x0, y1 - y0) || 1e-9;
    let far = 0;
    let at = -1;
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs((x1 - x0) * (y0 - pts[i][1]) - (x0 - pts[i][0]) * (y1 - y0)) / len;
      if (d > far) [far, at] = [d, i];
    }
    if (far > tol) {
      keep[at] = 1;
      stack.push([a, at], [at, b]);
    }
  }
  return pts.filter((_, i) => keep[i]);
}
const enc = (raw) => {
  const pts = thin(raw);
  const out = [];
  let px = 0;
  let py = 0;
  for (const [x, y] of pts) {
    const X = Math.round(x * 100);
    const Y = Math.round(y * 100);
    if (out.length && X === px && Y === py) continue;
    out.push(X - px, Y - py);
    [px, py] = [X, Y];
  }
  return out;
};
const meets = (r) => r.some(([x, y]) => x > WIN.w && x < WIN.e && y > WIN.s && y < WIN.n);
const land = [];
const whole = [];
const lines = [];
for (const f of read(countriesFile).features) {
  const us = f.properties.ADM0_A3 === 'USA';
  const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
  for (const [ring] of polys) {
    if (!meets(ring)) continue;
    const mid = ring.reduce((a, [, y]) => a + y, 0) / ring.length;
    // (Of the US, only what states.json doesn't draw: Alaska and Hawaii are kept if they're missing there.)
    if (us && ring.filter(onUS).length > ring.length / 3) continue;
    if (us && mid > 24.4 && mid < 49.5 && ring[0][0] > -125) continue;
    const e = enc(ring);
    if (e.length < 8) continue;
    land.push(e);
    const free = !ring.some(onUS);
    whole.push(free ? 1 : 0);
    if (free) continue;
    let run = [];
    const flush = () => {
      if (run.length > 1) lines.push(enc(run));
      run = [];
    };
    for (const p of ring) {
      if (onUS(p)) flush();
      else run.push(p);
    }
    flush();
  }
}
const places = read(placesFile)
  .features.filter((f) => f.properties.adm0_a3 !== 'USA')
  .map((f) => [f.properties.name, +f.geometry.coordinates[0].toFixed(2), +f.geometry.coordinates[1].toFixed(2), f.properties.pop_max])
  .filter(([, x, y]) => x > -130 && x < -10 && y > 5 && y < 62)
  .sort((a, b) => b[3] - a[3]);
const json = JSON.stringify({ land, whole, lines: lines.filter((l) => l.length >= 4), places });
writeFileSync(new URL('../public/data/world-lines.json', import.meta.url), json);
console.log(`${land.length} land rings, ${lines.length} lines, ${places.length} places, ${(json.length / 1024).toFixed(0)} KB`);
