// Builds public/data/roads/: the major roads of the lower 48 for Studio's
// close-up maps (interstates, US routes and state routes, with their numbers).
//
// Source (public domain): US Census Bureau TIGER/Line 2025, primary and
// secondary roads by state
//   https://www2.census.gov/geo/tiger/TIGER2025/PRISECROADS/tl_2025_<state>_prisecroads.zip
//
// Two levels, each split into squares so a map loads only what it shows:
//   lo/<lon>_<lat>.json  4-degree squares: interstates and US routes, simplified to about 300 m
//   hi/<lon>_<lat>.json  1-degree squares: interstates, US and state routes, simplified to about 40 m
// A road goes in the square where it starts (the map loads a margin of squares around its view).
// Each file: [[kind, ref, x0, y0, dx1, dy1, ...], ...]; kind 'I' interstate, 'U' US route,
// 'S' state route, 'F' other freeway (no number); coordinates are 1/10,000 degree.
//
// Usage: node scripts/build-roads.mjs <folder of tl_2025_XX_prisecroads .shp/.dbf>

import { readdirSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import * as shapefile from 'shapefile';

const dir = process.argv[2];
if (!dir) throw new Error('Usage: node scripts/build-roads.mjs <folder with the .shp and .dbf files>');

// What a road is drawn as, and the number it's signed with, from its TIGER
// route type and name: [kind, ref] or null (county roads and local streets).
// State routes also come filed as common names ("Ky-56", "Hwy 56") or other
// (Texas "FM 1960"); interstate business loops are surface roads, drawn as
// state-level roads without an interstate shield.
const STATEISH = /^(?:[NSEW] )?(?:State |St )?(?:Hwy|Highway|Rte|Route|SR|FM|Farm Rd|Ranch Rd|RM|Loop|Spur|[A-Z][a-z]-)\s*-?\s*\d/i;
const firstNumber = (n) => /(\d+[A-Z]?)/.exec(n)?.[1] || null;
function classify(p) {
  const n = String(p.FULLNAME || '');
  const t = p.RTTYP;
  if (t === 'I') {
    if (/\bBus\b/i.test(n)) return ['S', null];
    const r = /I-\s*(\d+[A-Z]?)/.exec(n)?.[1];
    return r ? ['I', r] : p.MTFCC === 'S1100' ? ['F', null] : null;
  }
  if (t === 'U') {
    const m = /US (?:Hwy|Rte)\s*(\d+[A-Z]?)(?:\s+(Alt|Byp|Bus))?/i.exec(n);
    return m ? ['U', m[2] ? `${m[1]} ${m[2]}` : m[1]] : null;
  }
  if (t === 'S') return ['S', firstNumber(n)];
  if ((t === 'M' || t === 'O') && STATEISH.test(n)) return ['S', firstNumber(n)];
  if (t === 'C') return null;
  return p.MTFCC === 'S1100' ? ['F', null] : null; // other limited-access roads (named freeways, tollways)
}

// Douglas-Peucker in degrees.
function simplify(pts, tol) {
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    const [ax, ay] = pts[a];
    const [bx, by] = pts[b];
    const dx = bx - ax;
    const dy = by - ay;
    const len = Math.hypot(dx, dy) || 1e-12;
    let worst = -1;
    let at = -1;
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs(dy * pts[i][0] - dx * pts[i][1] + bx * ay - by * ax) / len;
      if (d > worst) {
        worst = d;
        at = i;
      }
    }
    if (worst > tol) {
      keep[at] = 1;
      stack.push([a, at], [at, b]);
    }
  }
  return pts.filter((_, i) => keep[i]);
}

const LEVELS = {
  lo: { size: 4, tol: 0.003, kinds: new Set(['I', 'U', 'F']) },
  hi: { size: 1, tol: 0.0004, kinds: new Set(['I', 'U', 'S', 'F']) },
};
const cells = { lo: new Map(), hi: new Map() };
const add = (level, kind, ref, pts) => {
  const L = LEVELS[level];
  if (!L.kinds.has(kind)) return;
  const s = simplify(pts, L.tol);
  if (s.length < 2) return;
  const key = `${Math.floor(s[0][0] / L.size) * L.size}_${Math.floor(s[0][1] / L.size) * L.size}`;
  const q = s.map(([x, y]) => [Math.round(x * 1e4), Math.round(y * 1e4)]);
  const out = [kind, ref, q[0][0], q[0][1]];
  for (let i = 1; i < q.length; i++) out.push(q[i][0] - q[i - 1][0], q[i][1] - q[i - 1][1]);
  if (!cells[level].has(key)) cells[level].set(key, []);
  cells[level].get(key).push(out);
};

const counts = { I: 0, U: 0, S: 0, F: 0, skipped: 0 };
for (const f of readdirSync(dir).filter((x) => x.endsWith('.shp')).sort()) {
  const src = await shapefile.open(join(dir, f), join(dir, f.replace(/\.shp$/, '.dbf')));
  for (;;) {
    const r = await src.read();
    if (r.done) break;
    const p = r.value.properties;
    const c = classify(p);
    if (!c) {
      counts.skipped++;
      continue;
    }
    const [kind, ref] = c;
    counts[kind]++;
    const g = r.value.geometry;
    const lines = g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : [];
    for (const pts of lines) for (const level of Object.keys(LEVELS)) add(level, kind, ref, pts);
  }
  console.log(f);
}

const outDir = 'public/data/roads';
rmSync(outDir, { recursive: true, force: true });
let files = 0;
let bytes = 0;
for (const level of Object.keys(LEVELS)) {
  mkdirSync(join(outDir, level), { recursive: true });
  for (const [key, list] of cells[level]) {
    // Interstates last, so they draw on top.
    list.sort((a, b) => 'FSUI'.indexOf(a[0]) - 'FSUI'.indexOf(b[0]));
    const s = JSON.stringify(list);
    writeFileSync(join(outDir, level, `${key}.json`), s);
    files++;
    bytes += s.length;
  }
}
// Which squares exist (a map asks only for these).
writeFileSync(join(outDir, 'index.json'), JSON.stringify(Object.fromEntries(Object.keys(LEVELS).map((l) => [l, [...cells[l].keys()].sort()]))));
console.log(counts, `${files} files, ${(bytes / 1e6).toFixed(1)} MB`);
