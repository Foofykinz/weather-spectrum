// Animation Corner unit tests (no DOM, no network). Synthetic data here is
// test-only and labelled as such; it is never shipped as weather.
import { NA5, createLaea, cellOf, cellCenter, lonLatToGridXY, windowOfBox, gridProjection } from '../src/studio/animation/archive/grid.js';
import { packGrid, openGrid, frameFromEntries, sumFrames, maxFrames, encodeFrame, decodeFrame, SparseFrame } from '../src/studio/animation/archive/sparse.js';
import { createAccumulator, frameTotals } from '../src/studio/animation/accumulate.js';
import { buildTimeline, activityWeights } from '../src/studio/animation/timeline.js';
import { regionOf, CONUS_BOX, wherePhrase } from '../src/studio/animation/region.js';
import { loadLightning, cropFrame, regionMask, mergeGaps } from '../src/studio/animation/products/lightning.js';
import { buildLookup, rasterize, normalize } from '../src/studio/animation/render/density.js';
import { rampLut, logScale, logTicks, scaleTop } from '../src/studio/animation/ramps.js';
import { camForBox } from '../src/studio/projection.js';
import { gzipSync } from 'node:zlib';
import { animDocument, retimeAnim, ANIM_SHAPES } from '../src/studio/animation/document.js';
import { ANIM_TEMPLATES, defaultSpec } from '../src/studio/animation/templates.js';
import { phasesOf, DEFAULT_PLAYBACK } from '../src/studio/animation/controller.js';
import { createMeshView } from '../src/studio/animation/products/meshView.js';
import { SIZES } from '../src/studio/composition/document.js';
import { loadEventRecords } from '../src/studio/animation/products/events.js';
import { createEventsView } from '../src/studio/animation/products/eventsView.js';
import { createAnimation } from '../src/studio/animation/controller.js';
import { pickMilestones, milestoneAt, scopeWord, roundCounts } from '../src/studio/animation/milestones.js';
import { classOf as efcClass, assertReadOnly, rowsToDay, selectFor } from './animation/efc-events.mjs';
import { readEfcDay, AFTER_SQL, DAY_SQL, EFC_FIRST_DAY } from '../src/studio/animation/archive/efcDay.js';
import { countSwaths } from '../src/studio/animation/products/mesh.js';
import { archiveBase, DEFAULT_ARCHIVE, hailBase, DEFAULT_HAIL } from '../src/studio/animation/archive/fetch.js';
import { buildMonth, dayFromBins, dailyKeys, monthsBetween, dayCoverage } from '../src/studio/animation/archive/glmDaily.js';
import { rollMonth, staleMonths } from './animation/glm-daily.mjs';
import { scan as uploadScan } from './animation/archive-upload.mjs';
import { assertTarget, gapsOf as uploadGaps, registrySql, DATASETS } from './animation/archive-upload.mjs';

let passed = 0;
const failures = [];
async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`PASS ${name}`);
  } catch (e) {
    failures.push(name);
    console.log(`FAIL ${name}: ${e.stack || e.message}`);
  }
}
const assert = (c, m) => {
  if (!c) throw new Error(m || 'assertion failed');
};
const eq = (a, b, m) => assert(a === b, `${m || ''} expected ${b}, got ${a}`);
const near = (a, b, tol, m) => assert(Math.abs(a - b) <= tol, `${m || ''} expected ${b}±${tol}, got ${a}`);

// ── grid ──────────────────────────────────────────────────────────────────
await test('grid: LAEA round trip (sub-micro-degree)', () => {
  const p = createLaea(45, -100);
  for (let lat = 15; lat <= 60; lat += 3.1)
    for (let lon = -140; lon <= -55; lon += 4.7) {
      const [x, y] = p.forward(lon, lat);
      const [a, b] = p.inverse(x, y);
      near(a, lon, 1e-6);
      near(b, lat, 1e-6);
    }
});
await test('grid: equal area — a 1°x1° box has its ellipsoidal area at 25°N and 50°N', () => {
  // Exact ellipsoid area of a lat/lon quad via the authalic sphere.
  const a = 6378137, f = 1 / 298.257223563, e2 = f * (2 - f), e = Math.sqrt(e2);
  const q = (s) => (1 - e2) * (s / (1 - e2 * s * s) - (1 / (2 * e)) * Math.log((1 - e * s) / (1 + e * s)));
  const exact = (lat1, lat2, dlon) => (a * a / 2) * (q(Math.sin((lat2 * Math.PI) / 180)) - q(Math.sin((lat1 * Math.PI) / 180))) * ((dlon * Math.PI) / 180);
  const p = gridProjection(NA5);
  for (const lat of [25, 50]) {
    // Shoelace in projected metres over a densified ring.
    const ring = [];
    const N = 200;
    for (let i = 0; i <= N; i++) ring.push([-100 + i / N, lat]);
    for (let i = 0; i <= N; i++) ring.push([-99, lat + i / N]);
    for (let i = 0; i <= N; i++) ring.push([-99 - i / N, lat + 1]);
    for (let i = 0; i <= N; i++) ring.push([-100, lat + 1 - i / N]);
    let A = 0;
    const xy = ring.map(([lo, la]) => p.forward(lo, la));
    for (let i = 0; i < xy.length - 1; i++) A += xy[i][0] * xy[i + 1][1] - xy[i + 1][0] * xy[i][1];
    near(Math.abs(A / 2) / exact(lat, lat + 1, 1), 1, 1e-4, `area ratio at ${lat}N`);
  }
});
await test('grid: covers the MRMS CONUS domain; cell lookup is consistent', () => {
  for (const [lon, lat] of [[-130, 20], [-60, 20], [-130, 55], [-60, 55], [-97.5, 35.2]]) assert(cellOf(NA5, lon, lat) >= 0, `${lon},${lat} outside`);
  const i = cellOf(NA5, -97.5, 35.2);
  eq(cellOf(NA5, ...cellCenter(NA5, i)), i, 'centre maps back to its cell');
  eq(cellOf(NA5, 0, 0), -1, 'far outside');
});
await test('grid: windowOfBox contains every point of the box', () => {
  const box = { w: -102.1, e: -94.6, s: 36.9, n: 40.1 };
  const w = windowOfBox(NA5, box);
  for (let lat = box.s; lat <= box.n; lat += 0.4)
    for (let lon = box.w; lon <= box.e; lon += 0.4) {
      const [c, r] = lonLatToGridXY(NA5, lon, lat);
      assert(c >= w.c0 && c < w.c1 && r >= w.r0 && r < w.r1);
    }
});

// ── sparse container ──────────────────────────────────────────────────────
await test('sparse: frame and container round trip', () => {
  const f1 = frameFromEntries([[5, 3], [2, 1], [1000000, 70000], [7, 0]]);
  eq(f1.size, 3, 'zero entries dropped');
  const f2 = frameFromEntries([]);
  const bytes = packGrid({ product: 'test', grid: { id: 'x', cols: 1490, rows: 960 } }, [f1, f2, f1]);
  const g = openGrid(bytes);
  eq(g.count, 3);
  eq(g.header.product, 'test');
  const back = g.frameAt(2);
  eq([...back.idx].join(), '2,5,1000000');
  eq([...back.val].join(), '1,3,70000');
  eq(g.frameAt(1).size, 0);
});
await test('sparse: damaged files are refused, not read as zeros', () => {
  const bytes = packGrid({ grid: { id: 'x', cols: 10, rows: 10 } }, [frameFromEntries([[3, 2]])]);
  let threw = false;
  try {
    openGrid(bytes.subarray(0, bytes.length - 1)).frameAt(0);
  } catch {
    threw = true;
  }
  assert(threw, 'truncated frame must throw');
  threw = false;
  try {
    const b = bytes.slice();
    b[0] = 0;
    openGrid(b);
  } catch {
    threw = true;
  }
  assert(threw, 'bad magic must throw');
  threw = false;
  try {
    decodeFrame(Uint8Array.from([1, 200]), 100); // cell 200 in a 100-cell grid
  } catch {
    threw = true;
  }
  assert(threw, 'out-of-grid index must throw');
});
await test('sparse: sum and max of frames', () => {
  const a = frameFromEntries([[1, 2], [4, 5]]), b = frameFromEntries([[1, 7], [9, 1]]);
  eq([...sumFrames([a, b]).val].join(), '9,5,1');
  eq([...maxFrames([a, b]).val].join(), '7,5,1');
});

// ── accumulation ──────────────────────────────────────────────────────────
// Synthetic frames (test-only): 200 one-hour bins over 50 cells.
function synthFrames(n = 200, cells = 50, seed = 7) {
  let s = seed;
  const rnd = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const frames = [];
  for (let i = 0; i < n; i++) {
    const m = new Map();
    const k = Math.floor(rnd() * 8);
    for (let j = 0; j < k; j++) m.set(Math.floor(rnd() * cells), 1 + Math.floor(rnd() * 20));
    const f = frameFromEntries(m);
    frames.push({ t0: i * 3600e3, t1: (i + 1) * 3600e3, idx: f.idx, val: f.val });
  }
  return frames;
}
await test('accumulate: same moment -> same grid, whatever was played before', () => {
  const frames = synthFrames();
  const ref = createAccumulator({ cells: 50, frames });
  const want = ref.stateAt(123.5 * 3600e3).grid.slice();
  const a = createAccumulator({ cells: 50, frames });
  for (const t of [199, 3, 150, 0, 124, 60, 123.9, 10]) a.stateAt(t * 3600e3); // scrub around
  eq(a.stateAt(123.5 * 3600e3).grid.join(), want.join(), 'after scrubbing');
  const b = createAccumulator({ cells: 50, frames });
  for (let t = 0; t <= 123.5; t += 0.25) b.stateAt(t * 3600e3); // play forward
  eq(b.stateAt(123.5 * 3600e3).grid.join(), want.join(), 'after playing');
  const c = createAccumulator({ cells: 50, frames });
  for (let t = 200; t >= 123.5; t -= 0.5) c.stateAt(t * 3600e3); // play backward
  eq(c.stateAt(123.5 * 3600e3).grid.join(), want.join(), 'after reverse scrubbing');
});
await test('accumulate: totals reconcile with frames; partial bins never count', () => {
  const frames = synthFrames();
  const acc = createAccumulator({ cells: 50, frames });
  const tot = frameTotals(frames);
  const st = acc.stateAt(100.99 * 3600e3); // inside bin 100: 100 bins complete
  eq(st.k, 100);
  const sumGrid = st.grid.reduce((a, b) => a + b, 0);
  eq(sumGrid, tot.slice(0, 100).reduce((a, b) => a + b, 0), 'grid sum == frame totals');
  eq(acc.stateAt(-1).k, 0, 'before the start: nothing');
  eq(acc.stateAt(1e15).k, 200, 'after the end: everything');
  eq(acc.stateAt(1e15).grid.reduce((a, b) => a + b, 0), tot.reduce((a, b) => a + b, 0));
});
await test('accumulate: max and threshold-count ops', () => {
  const frames = [
    { t0: 0, t1: 1, idx: Uint32Array.of(0, 1), val: Uint32Array.of(10, 30) },
    { t0: 1, t1: 2, idx: Uint32Array.of(0, 2), val: Uint32Array.of(25, 5) },
    { t0: 2, t1: 3, idx: Uint32Array.of(0), val: Uint32Array.of(20) },
  ];
  eq([...createAccumulator({ cells: 3, frames, op: 'max' }).stateAt(3).grid].join(), '25,30,5');
  eq([...createAccumulator({ cells: 3, frames, op: 'count', threshold: 20 }).stateAt(3).grid].join(), '2,1,0');
});
await test('accumulate: recent glow fades with age; the bin in progress is cosmetic only', () => {
  const frames = [
    { t0: 0, t1: 10, idx: Uint32Array.of(0), val: Uint32Array.of(10) },
    { t0: 10, t1: 20, idx: Uint32Array.of(1), val: Uint32Array.of(10) },
  ];
  const acc = createAccumulator({ cells: 2, frames });
  const out = new Float32Array(2);
  acc.recentAt(15, 20, out);
  near(out[0], 7.5, 1e-6, 'completed 5 ago of 20 persistence');
  near(out[1], 5, 1e-6, 'half-way through the current bin');
  eq(acc.stateAt(15).grid.join(), '10,0', 'counts only the completed bin');
});
await test('accumulate: memory stays within budget for a big grid', () => {
  const frames = synthFrames(2000, 1000);
  const acc = createAccumulator({ cells: 1000, frames, budgetBytes: 1 << 20 });
  for (let t = 0; t < 2000; t += 37) acc.stateAt(t * 3600e3);
  assert(acc.bytes() <= (1 << 20) + 4000 * 2, `bytes ${acc.bytes()}`);
});

// ── timeline ──────────────────────────────────────────────────────────────
await test('timeline: intro, run, hold, outro map to data time', () => {
  const tl = buildTimeline([{ kind: 'intro', dur: 2 }, { kind: 'run', dur: 10, from: 0, to: 1000 }, { kind: 'hold', dur: 1 }, { kind: 'outro', dur: 3 }]);
  eq(tl.total, 16);
  eq(tl.at(0).kind, 'intro');
  eq(tl.at(0).data, 0);
  eq(tl.at(7).data, 500);
  eq(tl.at(12.5).kind, 'hold');
  eq(tl.at(12.5).data, 1000);
  eq(tl.at(16).kind, 'outro');
  eq(tl.at(99).t, 16, 'clamped');
  eq(tl.videoAt(500), 7);
});
await test('timeline: compression spends time on activity, monotone, flagged', () => {
  const w = activityWeights([0, 0, 0, 100, 100, 0, 0, 0, 0, 0]);
  const tl = buildTimeline([{ kind: 'run', dur: 10, from: 0, to: 10, warp: w }]);
  let prev = -1;
  for (let t = 0; t <= 10; t += 0.05) {
    const d = tl.at(t).data;
    assert(d >= prev - 1e-12, 'monotone');
    prev = d;
  }
  assert(tl.at(5).compressed, 'flagged');
  const busy = tl.videoAt(5) - tl.videoAt(3); // two busy steps
  const quiet = tl.videoAt(10) - tl.videoAt(5); // five quiet ones
  assert(busy > quiet, `busy ${busy} vs quiet ${quiet}`);
  near(tl.at(tl.videoAt(4.2)).data, 4.2, 1e-9, 'inverse');
});
await test('timeline: reveal stages are known at every moment', () => {
  const tl = buildTimeline([{ kind: 'run', dur: 4, from: 0, to: 10 }, { kind: 'reveal', dur: 2, stage: 0 }, { kind: 'reveal', dur: 2, stage: 1 }]);
  eq(tl.at(1).stage, null);
  eq(tl.at(5).stage, 0);
  near(tl.at(5).stageProgress, 0.5, 1e-9);
  eq(tl.at(7).stage, 1);
  eq(tl.at(5).data, 10, 'data parked at the end during reveals');
});

// ── geography ─────────────────────────────────────────────────────────────
const square = [{ st: 'KS', rings: [[[-102, 37], [-94.6, 37], [-94.6, 40], [-102, 40], [-102, 37]]], box: [-102, 37, -94.6, 40] }];
await test('region: states, radius and box inclusion', () => {
  const ks = regionOf({ kind: 'states', states: ['ks'] }, square);
  eq(ks.label, 'Kansas');
  assert(ks.contains(-98, 38.5) && !ks.contains(-93, 38.5));
  const rr = regionOf({ kind: 'radius', center: [-97.5, 35.5], miles: 50, label: 'Oklahoma City' });
  assert(rr.contains(-97.5, 36.1) && !rr.contains(-97.5, 36.4), '50 mi ≈ 0.72° of latitude');
  const bx = regionOf({ kind: 'box', box: { w: -100, e: -90, s: 30, n: 40 } });
  assert(bx.contains(-95, 35) && !bx.contains(-89, 35));
  let threw = false;
  try {
    regionOf({ kind: 'states', states: ['ZZ'] }, square);
  } catch {
    threw = true;
  }
  assert(threw, 'unknown state refused');
});

// ── lightning adapter (synthetic archive, test-only) ──────────────────────
function fakeArchive() {
  // Two days; day 2 is missing from the archive. Bins of 10 min.
  const date = '2025-05-16';
  const cell = cellOf(NA5, -98, 38.5); // inside the test "Kansas"
  const outside = cellOf(NA5, -90, 35);
  const frames = [];
  const coverage = { G19: [], G18: [] };
  for (let b = 0; b < 144; b++) {
    frames.push(frameFromEntries(b === 120 ? [[cell, 5], [outside, 9]] : b === 121 ? [[cell, 2]] : []));
    coverage.G19.push(b === 130 ? 0 : 30); // one bin with no East files
    coverage.G18.push(30);
  }
  const header = {
    product: 'goes-glm-flash-density', grid: { id: NA5.id, cols: NA5.cols, rows: NA5.rows }, binMinutes: 10, expectedFilesPerBin: 30,
    satellites: [{ sat: 'G19', sector: 'lon >= -110' }, { sat: 'G18', sector: 'lon < -110' }], coverage, measure: 'test',
  };
  const gz = gzipSync(packGrid(header, frames));
  const files = {
    [`/a/lightning/glm/v1/days/2025/05/${date}.json`]: JSON.stringify({ date, flashes: 16 }),
    [`/a/lightning/glm/v1/bins/2025/05/${date}.wsgrid.gz`]: gz,
  };
  return async (url) => {
    const body = files[url];
    if (!body) return new Response('nope', { status: 404 });
    return new Response(body, { status: 200 });
  };
}
await test('lightning: crops to the region, counts reconcile, missing day is a gap (not zero)', async () => {
  const region = regionOf({ kind: 'states', states: ['KS'] }, square);
  const { gunzipSync } = await import('node:zlib');
  const d = await loadLightning({ from: '2025-05-16', to: '2025-05-17', region, stepMinutes: 60, base: '/a', fetchImpl: fakeArchive(), inflate: async (b) => new Uint8Array(gunzipSync(b)) });
  eq(d.total, 7, 'only the Kansas cell (5 + 2)');
  eq(d.days[0].flashes, 7);
  eq(d.days[1].flashes, null, 'missing day has no count');
  assert(d.days[1].missing);
  eq(d.frames.length, 24, 'hourly frames for the archived day only');
  eq(d.steps.length, 48);
  eq(d.steps[30].flashes, null, 'missing day steps are null');
  const acc = createAccumulator({ cells: d.win.cols * d.win.rows, frames: d.frames });
  eq(acc.stateAt(d.to).grid.reduce((a, b) => a + b, 0), d.total, 'grid == total');
  const g130 = d.gaps.find((g) => g.from === Date.parse('2025-05-16T21:00:00Z'));
  assert(g130 && g130.coverage < 1, 'the bin with no East files is a partial-coverage gap');
  assert(d.gaps.some((g) => g.why === 'not in the archive'));
});
await test('lightning: a step that is not a multiple of the archive bin is refused', async () => {
  const region = regionOf({ kind: 'states', states: ['KS'] }, square);
  const { gunzipSync } = await import('node:zlib');
  let threw = false;
  try {
    await loadLightning({ from: '2025-05-16', to: '2025-05-16', region, stepMinutes: 25, base: '/a', fetchImpl: fakeArchive(), inflate: async (b) => new Uint8Array(gunzipSync(b)) });
  } catch {
    threw = true;
  }
  assert(threw);
});
// The daily rollup: the same fake day, as the month file the builder writes.
async function fakeMonthArchive({ withMonth = true } = {}) {
  const { gunzipSync } = await import('node:zlib');
  const inner = fakeArchive();
  const bins = await (await inner('/a/lightning/glm/v1/bins/2025/05/2025-05-16.wsgrid.gz')).arrayBuffer();
  const g = openGrid(new Uint8Array(gunzipSync(Buffer.from(bins))));
  const r = dayFromBins({ ...g.header, date: '2025-05-16' }, g.header.frames.map((_, b) => g.frameAt(b)), { complete: false });
  const { header, frames } = buildMonth('2025-05', new Map([['2025-05-16', r]]), g.header);
  const month = gzipSync(packGrid(header, frames));
  return async (url) => (withMonth && url === `/a/${dailyKeys('2025-05').grid}` ? new Response(month, { status: 200 }) : inner(url));
}
const inflateNode = async (b) => new Uint8Array((await import('node:zlib')).gunzipSync(b));
await test('lightning daily: a month file gives the same day as the 10-minute files (and missing stays missing)', async () => {
  const region = regionOf({ kind: 'states', states: ['KS'] }, square);
  const a = await loadLightning({ from: '2025-05-16', to: '2025-05-17', region, stepMinutes: 1440, base: '/a', fetchImpl: await fakeMonthArchive(), inflate: inflateNode });
  const b = await loadLightning({ from: '2025-05-16', to: '2025-05-17', region, stepMinutes: 1440, base: '/a', fetchImpl: await fakeMonthArchive({ withMonth: false }), inflate: inflateNode });
  const h = await loadLightning({ from: '2025-05-16', to: '2025-05-17', region, stepMinutes: 60, base: '/a', fetchImpl: fakeArchive(), inflate: inflateNode });
  for (const [d, how] of [[a, 'month file'], [b, 'built from the day files']]) {
    eq(d.total, h.total, `${how}: the same total as hourly`);
    eq(d.frames.length, 1, `${how}: one frame for the one held day`);
    eq(d.steps.length, 2);
    eq(d.days[1].flashes, null, `${how}: the day not held has no count`);
    assert(d.days[1].missing && d.gaps.some((g) => g.why === 'not in the archive'), `${how}: and is a gap`);
    // Kansas is East: one 10-minute bin of 144 had no East files.
    assert(Math.abs(d.steps[0].coverage - 143 / 144) < 1e-9, `${how}: coverage ${d.steps[0].coverage}`);
    assert(d.gaps.some((g) => g.coverage < 1 && g.from === Date.parse('2025-05-16T00:00:00Z')), `${how}: the partial day is a gap`);
  }
  eq(JSON.stringify([...a.frames[0].idx]), JSON.stringify([...b.frames[0].idx]));
  eq(JSON.stringify([...a.frames[0].val]), JSON.stringify([...b.frames[0].val]));
  const acc = createAccumulator({ cells: a.win.cols * a.win.rows, frames: a.frames });
  eq(acc.stateAt(a.to).grid.reduce((x, y) => x + y, 0), a.total, 'grid == total');
});
await test('lightning daily: up to a year a day at a time; hourly and 10-minute stay at 62 days', async () => {
  const region = regionOf({ kind: 'states', states: ['KS'] }, square);
  const f = await fakeMonthArchive();
  const y = await loadLightning({ from: '2025-01-01', to: '2025-12-31', region, stepMinutes: 1440, base: '/a', fetchImpl: f, inflate: inflateNode });
  eq(y.days.length, 365);
  eq(y.days.filter((d) => !d.missing).length, 1, 'only the held day has a count');
  eq(y.total, 7);
  let threw = '';
  try {
    await loadLightning({ from: '2025-01-01', to: '2026-01-02', region, stepMinutes: 1440, base: '/a', fetchImpl: f, inflate: inflateNode });
  } catch (e) {
    threw = e.message;
  }
  assert(/366 days/.test(threw), threw);
  threw = '';
  try {
    await loadLightning({ from: '2025-05-01', to: '2025-07-02', region, stepMinutes: 60, base: '/a', fetchImpl: f, inflate: inflateNode });
  } catch (e) {
    threw = e.message;
  }
  assert(/62 days/.test(threw) && /a day at a time/.test(threw), threw);
  eq(monthsBetween('2024-11-20', '2025-02-01').join(), '2024-11,2024-12,2025-01,2025-02');
  eq(dayCoverage({ inArchive: false }, ['east']), null, 'a day not held has no coverage (not 0)');
});
await test('lightning daily: the builder sums days exactly, skips unchanged months, refuses a damaged day', async () => {
  const { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { createHash } = await import('node:crypto');
  const out = mkdtempSync(join(tmpdir(), 'ws-daily-'));
  try {
    const bins = Buffer.from(await (await fakeArchive()('/a/lightning/glm/v1/bins/2025/05/2025-05-16.wsgrid.gz')).arrayBuffer());
    const sha = createHash('sha256').update(bins).digest('hex');
    mkdirSync(join(out, 'lightning/glm/v1/bins/2025/05'), { recursive: true });
    mkdirSync(join(out, 'lightning/glm/v1/days/2025/05'), { recursive: true });
    writeFileSync(join(out, 'lightning/glm/v1/bins/2025/05/2025-05-16.wsgrid.gz'), bins);
    const rec = { date: '2025-05-16', flashes: 16, complete: false, sha256: sha };
    writeFileSync(join(out, 'lightning/glm/v1/days/2025/05/2025-05-16.json'), JSON.stringify(rec));
    const r1 = rollMonth(out, '2025-05');
    eq(r1.status, 'built');
    eq(r1.record.flashes, 16, 'all cells, inside and outside any region');
    eq(r1.record.daysInArchive, 1);
    eq(r1.record.complete, false, 'a partial month is not complete');
    eq(r1.record.days[0].inArchive, false);
    eq(rollMonth(out, '2025-05').status, 'unchanged');
    // A day file added after the month was built makes the month stale (the uploader refuses then).
    eq(staleMonths(out).length, 0);
    writeFileSync(join(out, 'lightning/glm/v1/bins/2025/05/2025-05-17.wsgrid.gz'), bins);
    writeFileSync(join(out, 'lightning/glm/v1/days/2025/05/2025-05-17.json'), JSON.stringify({ ...rec, date: '2025-05-17' }));
    eq(staleMonths(out).join(), '2025-05', 'a new day makes its month stale');
    rmSync(join(out, 'lightning/glm/v1/bins/2025/05/2025-05-17.wsgrid.gz'));
    rmSync(join(out, 'lightning/glm/v1/days/2025/05/2025-05-17.json'));
    eq(staleMonths(out).length, 0);
    // A day whose record disagrees with its grids is refused, not rolled up.
    writeFileSync(join(out, 'lightning/glm/v1/days/2025/05/2025-05-16.json'), JSON.stringify({ ...rec, flashes: 17 }));
    let threw = '';
    try {
      rollMonth(out, '2025-05', { force: true });
    } catch (e) {
      threw = e.message;
    }
    assert(/sums to 16/.test(threw), threw);
    writeFileSync(join(out, 'lightning/glm/v1/days/2025/05/2025-05-16.json'), JSON.stringify({ ...rec, sha256: 'x'.repeat(64) }));
    threw = '';
    try {
      rollMonth(out, '2025-05', { force: true });
    } catch (e) {
      threw = e.message;
    }
    assert(/checksum/.test(threw), threw);
    // The uploader sees the month, keyed by its first day, and its gaps name the days not held.
    const m = uploadScan(out, DATASETS.glmDaily);
    eq(m.length, 1);
    eq(m[0].day, '2025-05-01');
    eq(m[0].dataKey, 'lightning/glm/v1/daily/2025/2025-05.wsgrid.gz');
    const month = openGrid(new Uint8Array((await import('node:zlib')).gunzipSync(readFileSync(m[0].dataPath))));
    const gaps = uploadGaps(m[0].rec, m[0].day, month.header);
    eq(gaps.filter((g) => g.reason === 'day not in the archive').length, 30);
    assert(gaps.some((g) => /G19: 30 of 4320 files missing upstream/.test(g.reason)), JSON.stringify(gaps.filter((g) => g.reason !== 'day not in the archive')));
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});
await test('EFC days: outside the table is unknown (never zero storms), and the table is never scanned', async () => {
  const asked = [];
  const table = { '2024-05-20': [{ centroid_lon: -97, centroid_lat: 38, max_hail_in: 1.49, start_utc: null, end_utc: null }] };
  const last = '2026-09-13';
  const select = async (sql, d) => {
    asked.push(sql);
    if (sql === DAY_SQL) return table[d] || [];
    if (sql === AFTER_SQL) return d <= last ? [{ hit: 1 }] : [];
    throw new Error('unexpected query');
  };
  eq((await readEfcDay('2024-05-20', select)).rows.length, 1);
  const quiet = await readEfcDay('2024-01-03', select);
  eq(quiet.rows.length, 0, 'an empty day inside the table is a real zero');
  eq(await readEfcDay('2026-09-20', select), null, 'after the table: unknown');
  const before = asked.length;
  eq(await readEfcDay('2019-06-01', select), null, 'before the backfill: unknown, and no query sent');
  eq(asked.length, before);
  assert(asked.every((q) => !/MIN\(|MAX\(|COUNT\(/.test(q)), 'no aggregate over the table');
  eq(asked.filter((q) => q === AFTER_SQL).length, 2, 'the later-day check only for the two empty days');
  assert(/INDEXED BY idx_hail_swaths_convective_day/.test(AFTER_SQL) && /LIMIT 1$/.test(AFTER_SQL));
  eq(assertReadOnly(AFTER_SQL), AFTER_SQL);
  eq(EFC_FIRST_DAY, '2020-10-14');
});
await test('lightning: gaps merge only when adjacent and alike', () => {
  const g = mergeGaps([{ from: 0, to: 10, why: 'a' }, { from: 10, to: 20, why: 'a' }, { from: 20, to: 30, why: 'b' }]);
  eq(g.length, 2);
  eq(g[0].to, 20);
});

// ── rendering (pure parts) ────────────────────────────────────────────────
await test('density: lookup + raster place a cell where it is on the map', () => {
  const region = regionOf({ kind: 'box', box: { w: -100, e: -96, s: 37, n: 40 } });
  const { win } = regionMask(NA5, region);
  const W = 400, H = 300;
  const cam = camForBox(region.box, { w: W, h: H });
  const lk = buildLookup(NA5, win, cam, W, H);
  const vals = new Float32Array(win.cols * win.rows);
  const c = cellOf(NA5, -98, 38.5);
  const local = (Math.floor(c / NA5.cols) - win.r0) * win.cols + ((c % NA5.cols) - win.c0);
  vals[local] = 1;
  const px = rasterize(lk, win, vals, null, { ramp: 'spectrum', smooth: false });
  // The brightest pixel should be near the frame position of -98, 38.5.
  let best = -1, bi = 0;
  for (let p = 0; p < lk.rw * lk.rh; p++) if (px[p * 4 + 3] > best) (best = px[p * 4 + 3]), (bi = p);
  const x = ((bi % lk.rw) + 0.5) / lk.s, y = (Math.floor(bi / lk.rw) + 0.5) / lk.s;
  const wx = cam.cx + (x - W / 2) / cam.k;
  near(wx, -98, 0.08, 'longitude of the lit pixel');
  assert(best > 0);
});
await test('ramps: monotone lightness; log scale and ticks', () => {
  for (const id of ['spectrum', 'magma', 'inferno', 'viridis', 'cividis', 'ice']) {
    const lut = rampLut(id);
    const L = (i) => 0.2126 * lut[i * 3] + 0.7152 * lut[i * 3 + 1] + 0.0722 * lut[i * 3 + 2];
    assert(L(255) > L(128) && L(128) > L(10), `${id} brightens`);
  }
  const f = logScale(1000);
  eq(f(0), 0);
  near(f(1000), 1, 1e-9);
  near(f(Math.sqrt(1000)), 0.5, 1e-9);
  eq(logTicks(1000).join(), '1,3,10,30,100,300,1000');
  eq(scaleTop([0, 0, 1, 2, 3, 900]), 1000);
  eq(normalize(Uint32Array.of(0, 10), 10, new Float32Array(2))[1], 1);
});

// ── layout (found in the rendered contact sheets, Dec 23) ─────────────────
const READING = ['Kicker', 'Title', 'Second line', 'Highlight', 'Date', 'Count', 'Count words', 'Legend', 'Activity chart', 'Data note', 'Your name', 'Data sources'];
const overlaps = (a, b) => a.x < b.x + b.w - 1 && b.x < a.x + a.w - 1 && a.y < b.y + b.h - 1 && b.y < a.y + a.h - 1;
await test('layout: every template is laid out for every shape (same elements: Studio switches shapes by variant)', () => {
  for (const t of ANIM_TEMPLATES) {
    const spec = defaultSpec(t.id);
    const info = { box: CONUS_BOX, title: t.label, kind: t.kind, playback: { ...DEFAULT_PLAYBACK, ...spec.playback } };
    for (const f of ANIM_SHAPES) {
      const doc = animDocument(t.id, f, info, spec);
      const others = ANIM_SHAPES.filter((x) => x !== f);
      assert(others.every((x) => doc.variants[x]?.boxes), `${t.id} ${f}: variants ${Object.keys(doc.variants)}`);
    }
  }
});
await test('layout: nothing leaves the frame and the reading elements never overlap, in every shape', () => {
  for (const t of ANIM_TEMPLATES) {
    const spec = defaultSpec(t.id);
    const info = { box: CONUS_BOX, title: t.label, kind: t.kind, playback: { ...DEFAULT_PLAYBACK, ...spec.playback } };
    const doc = animDocument(t.id, '16x9', info, spec);
    for (const f of ANIM_SHAPES) {
      const [W, H] = SIZES[f];
      const boxOf = (e) => (f === '16x9' ? e.box : doc.variants[f].boxes[e.id]);
      const els = doc.elements.filter((e) => e.type !== 'template');
      for (const e of els) {
        const b = boxOf(e);
        assert(b.x >= -1 && b.y >= -1 && b.x + b.w <= W + 1 && b.y + b.h <= H + 1, `${t.id} ${f}: ${e.name} leaves the frame ${JSON.stringify(b)}`);
      }
      const reading = READING.map((n) => els.find((e) => e.name === n)).filter(Boolean);
      for (let i = 0; i < reading.length; i++)
        for (let j = i + 1; j < reading.length; j++) assert(!overlaps(boxOf(reading[i]), boxOf(reading[j])), `${t.id} ${f}: ${reading[i].name} overlaps ${reading[j].name}`);
    }
  }
});
await test("layout: the closing starts where the product's timeline closes (a reveal is not intro + run + hold)", () => {
  const segs = [{ kind: 'intro', dur: 2.5 }, ...Array.from({ length: 8 }, (_, i) => ({ kind: 'reveal', stage: i, dur: 2.6 })), { kind: 'hold', dur: 1 }, { kind: 'outro', dur: 5 }];
  const ph = phasesOf(buildTimeline(segs));
  near(ph.closeAt, 2.5 + 8 * 2.6 + 1, 1e-9);
  const t = ANIM_TEMPLATES.find((x) => x.kind === 'reveal');
  const spec = defaultSpec(t.id);
  const doc = animDocument(t.id, '16x9', { box: CONUS_BOX, title: 'x', kind: 'reveal', playback: { ...DEFAULT_PLAYBACK, ...spec.playback }, closeAt: ph.closeAt }, spec);
  const closing = doc.elements.filter((e) => e.animRole === 'outro');
  assert(closing.length >= 4 && closing.every((e) => e.time.from >= ph.closeAt - 1e-9), 'closing elements start at the close');
  // Retiming keeps each closing element's offset from the close.
  const offs = closing.map((e) => e.time.from - ph.closeAt);
  const fix = retimeAnim(doc.elements, { ...DEFAULT_PLAYBACK, outro: 5 }, { closeAt: ph.closeAt + 4 });
  closing.forEach((e, i) => near(fix[e.id].time.from - (ph.closeAt + 4), offs[i], 1e-6, e.name));
});
await test('mesh view: a full-size grid (1.4 million cells) builds without spreading it into a call', () => {
  const win = windowOfBox(NA5, CONUS_BOX, 0);
  const cells = win.cols * win.rows;
  assert(cells > 3e5, `full window (${cells} cells)`); // far past what a spread call takes
  // Test-only synthetic frames (not weather).
  const frame = (t0, n) => ({ t0, t1: t0 + 86400000, idx: Uint32Array.from({ length: n }, (_, i) => i * 7), val: Uint16Array.from({ length: n }, () => 400) });
  const f1 = frame(0, 1000), f2 = frame(86400000, 1000);
  const a = (n) => ({ idx: Uint32Array.from({ length: n }, (_, i) => i * 7), val: Uint16Array.from({ length: n }, () => 250) });
  const data = { product: 'mesh', grid: NA5, win, frames: [f1, f2], area1: [a(1000), a(1000)], area2: [a(0), a(0)], days: [{ date: 'a', t0: 0, t1: 86400000, km2GE1in: 25000 }, { date: 'b', t0: 86400000, t1: 2 * 86400000, km2GE1in: 25000 }], gaps: [], from: 0, to: 2 * 86400000 };
  const v = createMeshView(data, { data: { measure: 'max' }, playback: DEFAULT_PLAYBACK });
  assert(v && typeof v.words === 'function');
  v.dispose?.();
});


// ── storm records: filters and reveals (synthetic rows, test-only) ────────
// Row shapes as public/data/stats/ev/<hazard>/<year>.json holds them.
const fakeStore = (rows) => ({ records: async (h, y) => (rows[h]?.[y] || []) });
const HAIL_ROWS = { hail: { 2024: [
  [3, 1, 'KS', 0, 0.75, 38.5, -98.0, 0, 0],
  [3, 2, 'KS', 0, 1.0, 38.6, -98.1, 0, 0],
  [4, 9, 'TX', 0, 1.75, 31.0, -99.0, 0, 0],
  [5, 5, 'TX', 0, 2.5, 31.5, -99.5, 0, 0],
  [5, 6, 'OK', 0, 4.0, 35.5, -97.5, 0, 0],
  [6, 1, 'NE', 0, 0, 41.0, -99.0, 0, 0],
] } };
await test('records: the smallest-report filter keeps exactly the reports at or above it', async () => {
  const region = regionOf({ kind: 'national' });
  const all = await loadEventRecords({ hazard: 'hail', region, from: '2024-01-01', to: '2024-12-31', store: fakeStore(HAIL_ROWS) });
  const sig = await loadEventRecords({ hazard: 'hail', region, from: '2024-01-01', to: '2024-12-31', store: fakeStore(HAIL_ROWS), min: 2 });
  eq(all.items.length, 6, 'all');
  eq(sig.items.length, 2, 'significant');
  assert(sig.items.every((it) => it.v >= 2), 'only >= 2 in');
  eq(sig.min, 2, 'filter carried');
  const tx = await loadEventRecords({ hazard: 'hail', region: regionOf({ kind: 'states', states: ['TX'] }, [{ st: 'TX', rings: [[[-106, 26], [-93.5, 26], [-93.5, 36.5], [-106, 36.5], [-106, 26]]], box: [-106, 26, -93.5, 36.5] }]), from: '2024-01-01', to: '2024-12-31', store: fakeStore(HAIL_ROWS) });
  eq(tx.items.length, 2, 'state inclusion');
});
await test('records: a year past the final records is said plainly (no file request, no 404)', async () => {
  const region = regionOf({ kind: 'national' });
  let asked = 0;
  const store = { index: async () => ({ coverage: { hail: { first: 1955, last: 2025 }, tornado: { first: 1950, last: 2025 } } }), records: async () => (asked++, []) };
  const now = Date.parse('2026-12-23T18:00:00Z');
  const fetchImpl = async () => { throw new Error('no fetch expected'); };
  const tor = await loadEventRecords({ hazard: 'tornado', region, from: '2026-01-01', to: '2026-12-22', store, now, fetchImpl }).then(() => null, (e) => e);
  assert(tor && /go through 2025\. 2026 isn't in Animation Corner yet: choose dates up to Dec 31, 2025/.test(tor.message), tor?.message);
  const future = await loadEventRecords({ hazard: 'hail', region, from: '2027-01-01', to: '2027-03-01', store, now, fetchImpl }).then(() => null, (e) => e);
  assert(/go through 2025/.test(future?.message), 'a future year: ' + future?.message);
  const mixed = await loadEventRecords({ hazard: 'hail', region, from: '2025-06-01', to: '2026-06-01', store, now, fetchImpl }).then(() => null, (e) => e);
  assert(/can't be combined with final years/.test(mixed?.message), 'final and preliminary never mixed: ' + mixed?.message);
  eq(asked, 0, 'no year file requested');
  const early = await loadEventRecords({ hazard: 'hail', region, from: '1950-01-01', to: '1950-12-31', store, now, fetchImpl }).then(() => null, (e) => e);
  assert(/start in 1955/.test(early?.message), 'before the first year');
  const ok = await loadEventRecords({ hazard: 'hail', region, from: '2025-01-01', to: '2025-12-31', store, now, fetchImpl });
  eq(ok.items.length, 0, 'covered year loads');
});
await test('records: preliminary 2026 reports load a month at a time through the hail plugin, labeled preliminary', async () => {
  const region = regionOf({ kind: 'national' });
  const store = { index: async () => ({ coverage: { hail: { first: 1955, last: 2025 }, wind: { first: 1955, last: 2025 } } }), records: async () => { throw new Error('no final file for 2026'); } };
  const now = Date.parse('2026-12-23T18:00:00Z');
  // Synthetic month files (test-only), shaped like the plugin's answers.
  const month = (hazard, ym, rows, extra = {}) => ({ format: 'ws-report-month', hazard, month: ym, status: 'preliminary', sources: [ym < '2026-08' ? 'NOAA NCEI Storm Events Database (published months)' : 'NOAA Storm Prediction Center preliminary storm reports'], nceiThrough: '2026-07', spcAsOf: '2026-12-23T17:45:00Z', complete: true, generated: '2026-12-23T18:00:00Z', rows, ...extra });
  const files = {
    'hail/2026/2026-07.json': month('hail', '2026-07', [[7, 19, 'ND', 43, 1.25, 46.71, -99.83]]),
    'hail/2026/2026-08.json': month('hail', '2026-08', [[8, 2, 'KS', 0, 2.5, 38.5, -98.0], [8, 3, 'KS', 0, 1, 38.6, -98.1]]),
    'wind/2026/2026-12.json': month('wind', '2026-12', [[12, 14, 'MS', 0, null, '', 32.3, -90.2], [12, 14, 'MS', 0, 54, '', 32.4, -90.1]], { complete: false }),
  };
  const urls = [];
  const fetchImpl = async (url) => {
    urls.push(url);
    const k = /reports\/v1\/(.+)$/.exec(url)?.[1];
    const body = files[k];
    return body ? new Response(JSON.stringify(body), { status: 200 }) : new Response('{}', { status: 404 });
  };
  const base = 'https://hail.test/v1';
  const rec = await loadEventRecords({ hazard: 'hail', region, from: '2026-07-01', to: '2026-08-31', store, now, fetchImpl, base });
  eq(rec.items.length, 3, 'all three reports');
  assert(rec.prelim && rec.prelim.sources.length === 2 && rec.prelim.nceiThrough === '2026-07', 'labeled preliminary, both layers named');
  assert(urls.every((u) => u.startsWith(base + '/hail/reports/v1/hail/2026/')), 'read through the plugin');
  const view = createEventsView(rec, { template: 'animHailYear', product: 'hail', kind: 'accumulate', playback: { run: 10, intro: 1, hold: 1, outro: 2 } }, { region });
  assert(/preliminary/i.test(view.credit()) && /NCEI through July 2026/.test(view.credit()), view.credit());
  eq(view.words('kicker', { kind: 'run', data: rec.from }), 'PRELIMINARY HAIL REPORTS', 'the kicker says preliminary');
  const sep = await loadEventRecords({ hazard: 'hail', region, from: '2026-09-01', to: '2026-09-30', store, now, fetchImpl, base }).then(() => null, (e) => e);
  assert(/No preliminary hail reports are known for September 2026/.test(sep?.message), 'a month the plugin lacks is named: ' + sep?.message);
  const late = await loadEventRecords({ hazard: 'wind', region, from: '2026-12-01', to: '2026-12-23', store, now, fetchImpl, base }).then(() => null, (e) => e);
  assert(/go through December 22, 2026/.test(late?.message), 'today is not finished: ' + late?.message);
  const w = await loadEventRecords({ hazard: 'wind', region, from: '2026-12-01', to: '2026-12-22', store, now, fetchImpl, base });
  eq(w.items.length, 2);
  eq(w.items.filter((it) => it.v == null).length, 1, 'an unknown speed stays unknown');
  const wv = createEventsView(w, { template: 'animWindYear', product: 'wind', kind: 'accumulate', playback: { run: 10, intro: 1, hold: 1, outro: 2 } }, { region });
  wv.configure?.({ format: '16x9' });
  const sub = wv.words('subtitle', { kind: 'run', data: w.from + 86400000 });
  assert(/Ring: estimated or not stated/.test(sub), 'rings say "estimated or not stated": ' + sub);
  assert(/don't say which/.test(wv.words('note', { kind: 'run', data: w.from })), 'the note says SPC reports do not say');
  assert(/preliminary/i.test(wv.credit()), wv.credit());
});
await test('records: hail by size reveals each size once, and every report ends up shown', async () => {
  const region = regionOf({ kind: 'national' });
  const rec = await loadEventRecords({ hazard: 'hail', region, from: '2024-01-01', to: '2024-12-31', store: fakeStore(HAIL_ROWS) });
  const spec = { template: 'animHailBySize', product: 'hail', kind: 'reveal', playback: { intro: 1, hold: 1, outro: 2, category: 2, all: 1 } };
  const view = createEventsView(rec, spec, { region });
  const anim = createAnimation(view, spec);
  // all + 4 sizes (each has a report) + "no size recorded".
  eq(anim.length(), 1 + 1 + 4 * 2 + 2 + 1 + 2, 'timeline length');
  const at = (t) => anim.timeline.at(t);
  const w = (k, t) => view.words(k, at(t));
  eq(w('kicker', 3), 'HAIL REPORTS BY SIZE');
  eq(w('date', 3), 'Under 1 in', 'first size stage');
  eq(w('count', 3), '1', 'one report under 1 in');
  eq(w('date', 9), '3 in or larger');
  eq(w('count', 9), '1');
  eq(w('date', 11), 'No size recorded');
  eq(w('count', 15), '6', 'closing: every report');
  eq(w('busiest', 15), 'Largest: 4 in');
  // Same moment, same words, whatever was asked before (determinism).
  const a = w('countWords', 5.5);
  w('countWords', 14); w('countWords', 0.2);
  eq(w('countWords', 5.5), a, 'deterministic');
});
await test('records: titles say the filter (significant hail, wind in mph)', async () => {
  const region = regionOf({ kind: 'national' });
  const rec = await loadEventRecords({ hazard: 'hail', region, from: '2024-01-01', to: '2024-12-31', store: fakeStore(HAIL_ROWS), min: 2 });
  const spec = { product: 'hail', kind: 'reports', playback: { intro: 1, run: 10, hold: 1, outro: 2 } };
  const view = createEventsView(rec, spec, { region });
  const m = createAnimation(view, spec).timeline.at(13);
  eq(view.words('kicker', m), 'SIGNIFICANT HAIL REPORTS');
  assert(/of 2 in or larger/.test(view.words('subtitle', m)), view.words('subtitle', m));
  eq(view.words('countWords', m), 'significant hail reports');
  const WIND = { wind: { 2024: [[5, 1, 'KS', 0, 70, 'MG', 38, -98, 0, 0], [5, 2, 'KS', 0, 80, 'EG', 38, -97, 0, 0], [5, 3, 'KS', 0, 55, 'MG', 38, -96, 0, 0]] } };
  const wr = await loadEventRecords({ hazard: 'wind', region, from: '2024-01-01', to: '2024-12-31', store: fakeStore(WIND), min: 65 });
  eq(wr.items.length, 2, 'wind >= 65 kt');
  const wv = createEventsView(wr, spec, { region });
  const wm = createAnimation(wv, spec).timeline.at(13);
  assert(/of 75 mph or more/.test(wv.words('subtitle', wm)), wv.words('subtitle', wm));
  eq(wv.words('largest', wm), 'Strongest measured gust so far: 81 mph', 'measured only (the 80 kt estimate is not a measured gust)');
});

await test('region: area words read naturally for every kind of area', () => {
  eq(wherePhrase(regionOf({ kind: 'national' })), 'over the Lower 48');
  eq(wherePhrase(regionOf({ kind: 'radius', center: [-97.5, 35.5], miles: 50, label: 'Oklahoma City' }), 'in'), 'within 50 miles of Oklahoma City');
  eq(wherePhrase(regionOf({ kind: 'states', states: ['KS'] }, square), 'in'), 'in Kansas');
});

await test('milestones: spaced, one at a time, deterministic, scoped (never "record")', () => {
  const from = 0, to = 1000;
  const c = [{ at: 100, pr: 1, text: 'a' }, { at: 120, pr: 5, text: 'b' }, { at: 600, pr: 3, text: 'c' }, { at: 2000, pr: 9, text: 'outside' }];
  const L = pickMilestones(c, { from, to, gap: 0.1 });
  eq(L.map((m) => m.text).join(), 'b,c', 'higher priority wins within the gap; out-of-range dropped');
  eq(pickMilestones([...c].reverse(), { from, to, gap: 0.1 }).map((m) => m.text).join(), 'b,c', 'input order does not matter');
  eq(milestoneAt(L, 119, { from, to }), '', 'not before it happens');
  eq(milestoneAt(L, 150, { from, to, show: 0.12 }), 'b');
  eq(milestoneAt(L, 260, { from, to, show: 0.12 }), '', 'gone after its time');
  eq(milestoneAt(L, 650, { from, to, show: 0.12 }), 'c');
  const cst = 6 * 3600000;
  eq(scopeWord(Date.UTC(2024, 0, 1) + cst, Date.UTC(2025, 0, 1) + cst, cst), 'of 2024');
  eq(scopeWord(Date.UTC(2024, 3, 1) + cst, Date.UTC(2024, 6, 1) + cst, cst), 'in this period');
  eq(roundCounts(2600).join(), '1000,2000');
  const S = pickMilestones([{ at: 500, pr: 9, text: 'top' }, { at: 520, pr: 5, text: 'past fact', slide: 0.15 }], { from, to, gap: 0.1 });
  eq(S.map((m) => `${m.text}@${m.at}`).join(), 'top@500,past fact@600', 'a past fact waits for a clear moment');
});
await test('records: highlights come from the records and say what they are', async () => {
  const region = regionOf({ kind: 'national' });
  const rec = await loadEventRecords({ hazard: 'hail', region, from: '2024-01-01', to: '2024-12-31', store: fakeStore(HAIL_ROWS) });
  const spec = { product: 'hail', kind: 'reports', playback: { intro: 1, run: 10, hold: 1, outro: 2 } };
  const view = createEventsView(rec, spec, { region });
  const ms = view.milestones();
  assert(ms.length >= 1 && ms.every((m) => !/record/i.test(m.text)), JSON.stringify(ms));
  const big = ms.find((m) => /Largest hail of 2024: 4 in, May 6, Oklahoma/.test(m.text));
  assert(big, 'largest hail highlight: ' + JSON.stringify(ms));
  const anim = createAnimation(view, spec);
  // Shown while the run passes it; nothing in the opening or closing; off when switched off.
  let seen = false;
  for (let t = 0; t <= anim.length(); t += 0.05) {
    const m = anim.timeline.at(t);
    const w = view.words('milestone', m);
    if (m.kind === 'intro' || m.kind === 'outro') assert(!w, 'none in opening/closing');
    if (w === big.text) seen = true;
  }
  assert(seen, 'shown during the run');
  view.configure({ ...spec, look: { notes: false } });
  for (let t = 0; t <= anim.length(); t += 0.25) eq(view.words('milestone', anim.timeline.at(t)), '', 'off');
});

await test("hail swaths: Hail Spectrum's D1 only ever gets one SELECT; sizes are classes, never measurements", () => {
  assertReadOnly(selectFor('2025-05-16'));
  for (const bad of ["DELETE FROM hail_swaths", "SELECT 1; DROP TABLE hail_swaths", "UPDATE hail_swaths SET x=1", "PRAGMA table_info(x)"]) {
    let threw = false;
    try { assertReadOnly(bad); } catch { threw = true; }
    assert(threw, bad);
  }
  let threw = false;
  try { selectFor("2025-05-16' OR 1=1 --"); } catch { threw = true; }
  assert(threw, 'date is validated before it is put in the query');
  eq(efcClass(0.99), 0.5); eq(efcClass(1.49), 1); eq(efcClass(3.99), 3); eq(efcClass(10), 4, 'the open-ended top class is "4 in or larger"');
  // Test-only synthetic rows.
  const d = rowsToDay('2025-05-16', [
    { centroid_lon: -97.5, centroid_lat: 35.5, max_hail_in: 1.49, start_utc: '2025-05-16T20:00:00Z', end_utc: '2025-05-16T22:30:00Z' },
    { centroid_lon: -100.2, centroid_lat: 23.5, max_hail_in: 2.49, start_utc: '2025-05-17T01:00:00Z', end_utc: '2025-05-17T02:00:00Z' },
    { centroid_lon: -98, centroid_lat: 36, max_hail_in: 0.99, start_utc: '2025-05-16T13:00:00Z', end_utc: '2025-05-16T14:00:00Z' },
  ]);
  eq(d.rows.length, 3);
  eq(d.rows[0][3], 480, 'minutes from 12Z');
  const ok = regionOf({ kind: 'box', box: { w: -104, e: -94, s: 33, n: 40 } });
  eq(countSwaths(d, ok, 1), 1, '1 in+ swaths with their centroid in the area');
  eq(countSwaths(null, ok, 1), null, 'no file: no count (not zero)');
});

// ── archive uploader (scripts/animation/archive-upload.mjs) ───────────────
await test("uploader: refuses Hail Spectrum's storage and anything not allowlisted", () => {
  const throws = (f) => { try { f(); } catch { return true; } return false; };
  assert(throws(() => assertTarget('hail-spectrum-hail-swaths', 'weather-spectrum-archive-registry')), 'hail bucket refused');
  assert(throws(() => assertTarget('weather-spectrum-archive', 'hail-spectrum-storm-notifications')), 'hail database refused');
  assert(throws(() => assertTarget('some-other-bucket', 'weather-spectrum-archive-registry')), 'unknown bucket refused');
  assertTarget('weather-spectrum-archive', 'weather-spectrum-archive-registry');
});
await test('uploader: missing bins and hours become gaps (never zero), SQL has no own transaction', () => {
  const header = { start: '2025-05-16T00:00:00Z', binMinutes: 10, expectedFilesPerBin: 30, coverage: { G19: Array(144).fill(30), G18: Array(144).fill(30).map((v, i) => (i === 74 ? 28 : v)) } };
  const g = uploadGaps({ binMinutes: 10 }, '2025-05-16', header);
  eq(g.length, 1);
  eq(g[0].from, '2025-05-16T12:20:00Z');
  assert(/G18: 2 of 30/.test(g[0].reason));
  // Both satellites short in the same bin: one row (the registry key is the start time), naming both.
  const both = { ...header, coverage: { G19: header.coverage.G18, G18: header.coverage.G18 } };
  const b2 = uploadGaps({ binMinutes: 10 }, '2025-05-16', both);
  eq(b2.length, 1, 'one gap per start time');
  assert(/G19: 2 of 30.*; G18: 2 of 30/.test(b2[0].reason), 'both satellites named');
  const month = { binMinutes: 1440, days: [{ date: '2025-05-06', inArchive: true, sats: { east: 'G19', west: 'G18' }, expected: { east: 4320, west: 4320 }, present: { east: 4319, west: 4318 } }] };
  const mg = uploadGaps({}, '2025-05-01', month);
  eq(mg.length, 1, 'month: one gap per day');
  assert(/G19: 1 of 4320.*; G18: 2 of 4320/.test(mg[0].reason), 'month: both satellites named');
  const m = uploadGaps({ hoursMissing: [3] }, '2025-05-16');
  eq(m[0].from, '2025-05-16T15:00:00Z', 'MESH hour index from 12Z');
  const sql = registrySql(DATASETS.glm, [{ day: '2025-05-16', metaKey: 'a', dataKey: 'b', dataBytes: 9, sha: 'x', header, rec: { complete: false, flashes: 5, filesExpected: 10, filesPresent: 9, processing: 'p', generated: 'g', product: 'goes-glm-flash-density' } }], { host: 'h', at: 't', args: {} });
  assert(!/BEGIN|COMMIT/.test(sql) && /coverage_gaps/.test(sql) && /ON CONFLICT/.test(sql), 'sql shape');
  assert(/'G18: 2 of 30 files missing upstream'/.test(sql), 'gap row');
});

await test('archive address: production reads the deployed Worker; dev and test builds read /archive', () => {
  eq(archiveBase({ PROD: true }), DEFAULT_ARCHIVE);
  eq(archiveBase({ PROD: true, VITE_E2E: '1' }), '/archive');
  eq(archiveBase({ DEV: true }), '/archive');
  eq(archiveBase({ PROD: true, VITE_ARCHIVE_URL: 'http://127.0.0.1:8787/v1' }), 'http://127.0.0.1:8787/v1');
  assert(/^https:\/\/.+\/v1$/.test(DEFAULT_ARCHIVE));
  // Hail: the plugin that reads Hail Spectrum in place (production only).
  eq(hailBase({ PROD: true }), DEFAULT_HAIL);
  eq(hailBase({ PROD: true, VITE_E2E: '1' }), '/archive');
  eq(hailBase({ DEV: true }), '/archive');
  eq(hailBase({ PROD: true, VITE_HAIL_URL: 'http://127.0.0.1:8788/v1' }), 'http://127.0.0.1:8788/v1');
  assert(DEFAULT_HAIL !== DEFAULT_ARCHIVE && /\/v1$/.test(DEFAULT_HAIL));
});

console.log(`${passed} passed, ${failures.length} failed`);
for (const f of failures) console.log(`FAIL ${f}`);
process.exit(failures.length ? 1 : 0);
