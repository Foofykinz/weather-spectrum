// Hail plugin Worker tests. Synthetic data only (a small made-up MESH field and swath rows):
// nothing here reads Hail Spectrum.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { deflateSync, gunzipSync } from 'node:zlib';
import worker, { readOnlySource, ROUTE_RE, REPORT_RE, CACHE, isLive, resetCoverage, resetRecent, DB_SLOTS, setOverloadWait } from '../src/index.js';
import { crc32, MESH_BANDS, MESH_BAND_ROWS, MESH_COLS } from '../../src/studio/animation/archive/meshDay.js';
import { openGrid } from '../../src/studio/animation/archive/sparse.js';
import { loadMesh } from '../../src/studio/animation/products/mesh.js';
import { regionOf } from '../../src/studio/animation/region.js';

let passed = 0, failed = 0;
async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`PASS ${name}`);
  } catch (e) {
    failed++;
    console.log(`FAIL ${name}: ${e.stack || e}`);
  }
}

// A made-up daily field: one 3 x 3 km patch of 2.2 in (558.8 mm -> 5588 tenths... capped to int16)
// near Wichita, and one 0.3 in cell (below the 0.5 in floor) elsewhere.
const LAT0 = 54.995, LON0 = -129.995;
function fakeField() {
  const rowOf = (lat) => Math.round((LAT0 - lat) / 0.01), colOf = (lon) => Math.round((lon - LON0) / 0.01);
  const hits = [];
  for (let di = 0; di < 3; di++) for (let dj = 0; dj < 3; dj++) hits.push([rowOf(37.7) + di, colOf(-97.3) + dj, 559]);
  hits.push([rowOf(40), colOf(-90), 76]);
  const bands = [];
  for (let b = 0; b < MESH_BANDS; b++) {
    const v = new Int16Array(MESH_BAND_ROWS * MESH_COLS);
    for (const [i, j, x] of hits) if (Math.floor(i / MESH_BAND_ROWS) === b) v[(i % MESH_BAND_ROWS) * MESH_COLS + j] = x;
    bands.push(deflateSync(Buffer.from(v.buffer)));
  }
  const head = Buffer.alloc(4 + MESH_BANDS * 12);
  head.writeUInt32BE(MESH_BANDS, 0);
  let off = head.length;
  bands.forEach((z, b) => {
    head.writeUInt32BE(off, 4 + b * 12);
    head.writeUInt32BE(z.length, 8 + b * 12);
    head.writeUInt32BE(crc32(z), 12 + b * 12);
    off += z.length;
  });
  return new Uint8Array(Buffer.concat([head, ...bands]));
}
const FIELD = fakeField();
const HOURS = Array.from({ length: 24 }, (_, h) => `h${h}`);

function fakeEnv({ days = { '2024-05-20': { hoursAvailable: HOURS, hoursMissing: [] } }, swaths = {}, cov = { first: '2020-10-14', last: '2026-09-13' }, r2Fails = false, slow = 0, overloads = 0 } = {}) {
  const calls = [];
  let env;
  const obj = (body) => ({ text: async () => (typeof body === 'string' ? body : ''), arrayBuffer: async () => body.buffer.slice(body.byteOffset, body.byteOffset + body.byteLength) });
  return (env = {
    calls,
    overloads,
    ALLOWED_ORIGINS: 'https://theweatherspectrum.com',
    HAIL_SOURCE: {
      async get(key) {
        calls.push(['get', key]);
        if (r2Fails) throw new Error('R2 down');
        const m = /(\d{4}-\d{2}-\d{2})\.(bin|json)$/.exec(key);
        const d = m && days[m[1]];
        if (!d) return null;
        return m[2] === 'json' ? obj(JSON.stringify(d)) : obj(FIELD);
      },
      put() {
        throw new Error('put must never be called');
      },
      delete() {
        throw new Error('delete must never be called');
      },
    },
    HAIL_DB: {
      prepare(sql) {
        calls.push(['sql', sql]);
        const st = {
          binds: [],
          bind(...b) {
            st.binds = b;
            return st;
          },
          async all() {
            if (/MIN\(|MAX\(|COUNT\(/.test(sql)) throw new Error('a table scan must never be sent');
            if (env.overloads-- > 0) throw new Error('D1_ERROR: D1 DB is overloaded. Too many resources consumed within a 10 second window.');
            env.live = (env.live || 0) + 1;
            env.peak = Math.max(env.peak || 0, env.live);
            await new Promise((r) => setTimeout(r, slow));
            env.live--;
            if (/SELECT 1 AS hit/.test(sql)) return { results: st.binds[0] <= cov.last ? [{ hit: 1 }] : [], meta: {} };
            return { results: swaths[st.binds[0]] || [], meta: {} };
          },
          run() {
            throw new Error('run must never be called');
          },
        };
        return st;
      },
      exec() {
        throw new Error('exec must never be called');
      },
      batch() {
        throw new Error('batch must never be called');
      },
    },
  });
}
const ctx = { waitUntil() {} };
const get = (env, path, origin = 'https://theweatherspectrum.com') => worker.fetch(new Request(`https://hail.test${path}`, { headers: origin ? { Origin: origin } : {} }), env, ctx);

await test('the code never writes: no put/delete/exec/batch/run, and the bindings are reached only through readOnlySource', () => {
  const src = readFileSync(new URL('../src/index.js', import.meta.url), 'utf8').replace(/\/\/.*$/gm, '');
  // The only such calls allowed: the edge cache's put, the in-memory in-flight map's delete, and a regex's exec.
  const rest = src.replace(/\bcache\.put\(/g, '').replace(/\b(inflight|recent)\.delete\(/g, '').replace(/\b(ROUTE_RE|REPORT_RE)\.exec\(/g, '');
  assert.ok(!/\.(put|delete|exec|batch|run|dump)\s*\(/.test(rest), `a write-capable call appears: ${rest.match(/\.(put|delete|exec|batch|run|dump)\s*\([^)]*/)?.[0]}`);
  assert.ok(!/\b(INSERT|UPDATE|DELETE\s+FROM|DROP|ALTER|CREATE|REPLACE|PRAGMA)\b/.test(src), 'a write statement appears');
  assert.equal((src.match(/env\.HAIL_(SOURCE|DB|EVENTS)/g) || []).length, 3, 'HAIL_SOURCE, HAIL_DB and HAIL_EVENTS used once each, in readOnlySource');
});

await test('readOnlySource refuses any other key and any statement but one SELECT', async () => {
  const src = readOnlySource(fakeEnv());
  await assert.rejects(() => src.get('hail-swaths/efc/2020/x/raster.png'));
  await assert.rejects(() => src.get('hail-swaths/mesh-daily/v1/../secret.json'));
  await assert.rejects(() => src.select("DELETE FROM hail_swaths WHERE id = 1"));
  await assert.rejects(() => src.select('SELECT 1; DROP TABLE hail_swaths'));
  assert.equal((await src.select('SELECT 1 AS x')).length, 0);
});

await test('a MESH day is computed from the field: stats, frames, and the record the loader expects', async () => {
  const env = fakeEnv();
  const res = await get(env, '/v1/hail/mesh/v1/days/2024/05/2024-05-20.json');
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('Cache-Control'), CACHE.final, 'a complete day long ago is final');
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), 'https://theweatherspectrum.com');
  const rec = await res.json();
  assert.equal(rec.date, '2024-05-20');
  assert.equal(rec.complete, true);
  assert.equal(rec.peakMm, 55.9, 'the 2.2 in patch');
  assert.ok(rec.km2GE1in > 6 && rec.km2GE1in < 10, `9 cells of ~0.88 km² >= 1 in: ${rec.km2GE1in}`);
  assert.equal(rec.km2GE2in, rec.km2GE1in, '2.2 in is also >= 2 in');
  assert.ok(rec.cells >= 1 && rec.cells <= 4, 'the 0.3 in cell is below the floor');
  const g = await get(env, '/v1/hail/mesh/v1/days/2024/05/2024-05-20.wsgrid.gz');
  const grid = openGrid(new Uint8Array(gunzipSync(Buffer.from(await g.arrayBuffer()))));
  assert.equal(grid.header.product, 'mrms-mesh-hail-day');
  assert.equal(grid.header.frames.length, 3);
  assert.ok(env.calls.every(([k, v]) => k === 'get' && /mesh-daily\/v1\/2024-05-20\.(bin|json)$/.test(v)), 'only the day field and sidecar were read');
});

await test('a day asked twice (its record, then its grids) is computed once', async () => {
  resetRecent();
  const env = fakeEnv();
  await get(env, '/v1/hail/mesh/v1/days/2024/05/2024-05-20.json');
  await get(env, '/v1/hail/mesh/v1/days/2024/05/2024-05-20.wsgrid.gz');
  assert.equal(env.calls.filter(([k, v]) => k === 'get' && v.endsWith('.bin')).length, 1, 'the field was read once');
});

await test('missing is never zero: a day Hail Spectrum lacks is a 404, a read failure a 503, neither cached', async () => {
  const miss = await get(fakeEnv(), '/v1/hail/mesh/v1/days/2019/01/2019-01-05.json');
  assert.equal(miss.status, 404);
  assert.equal(miss.headers.get('Cache-Control'), 'no-store');
  const down = await get(fakeEnv({ r2Fails: true }), '/v1/hail/mesh/v1/days/2024/05/2024-05-21.json');
  assert.equal(down.status, 503);
  assert.equal(down.headers.get('Cache-Control'), 'no-store');
  assert.ok(!/R2 down/.test(await down.text()), 'no internal detail leaked');
});

await test('a day still gaining radar hours, or missing hours, is cached briefly', async () => {
  const today = new Date().toISOString().slice(0, 10);
  assert.ok(isLive(today) && !isLive('2024-05-20'));
  const env = fakeEnv({ days: { [today]: { hoursAvailable: HOURS, hoursMissing: [] }, '2024-05-22': { hoursAvailable: HOURS.slice(0, 20), hoursMissing: [3] } } });
  const [Y, M] = today.split('-');
  assert.equal((await get(env, `/v1/hail/mesh/v1/days/${Y}/${M}/${today}.json`)).headers.get('Cache-Control'), CACHE.live);
  const part = await get(env, '/v1/hail/mesh/v1/days/2024/05/2024-05-22.json');
  assert.equal(part.headers.get('Cache-Control'), CACHE.live);
  assert.equal((await part.json()).complete, false);
});

await test('storm swaths: inside the table, rows (an empty day is a real zero); outside, a 404 (unknown)', async () => {
  resetCoverage();
  resetRecent();
  const env = fakeEnv({ swaths: { '2024-05-20': [{ centroid_lon: -97.31, centroid_lat: 37.69, max_hail_in: 1.99, start_utc: '2024-05-20T21:00:00Z', end_utc: '2024-05-20T22:30:00Z' }, { centroid_lon: -98, centroid_lat: 38, max_hail_in: 10, start_utc: null, end_utc: null }] } });
  const day = await (await get(env, '/v1/hail/events/v1/days/2024/05/2024-05-20.json')).json();
  assert.equal(day.rows.length, 2);
  assert.deepEqual(day.rows[0], [-97.31, 37.69, 1.5, 540, 630]);
  assert.equal(day.rows[1][2], 4, '10 is the "4 in or larger" class, never 10 in');
  const empty = await (await get(env, '/v1/hail/events/v1/days/2024/01/2024-01-03.json')).json();
  assert.equal(empty.rows.length, 0);
  assert.equal(empty.complete, true);
  const out = await get(env, '/v1/hail/events/v1/days/2026/10/2026-10-01.json');
  assert.equal(out.status, 404, 'after the table ends: unknown, not zero storms');
  const sqls = env.calls.filter(([k]) => k === 'sql').map(([, s]) => s);
  assert.equal(sqls.filter((s) => /SELECT 1 AS hit/.test(s)).length, 2, 'the later-day check only for the two empty days');
  assert.ok(sqls.every((s) => /^SELECT /.test(s)));
});

await test("a burst of new days never has more than DB_SLOTS queries on Hail Spectrum's database at once", async () => {
  resetRecent();
  const env = fakeEnv({ slow: 30 });
  await Promise.all(Array.from({ length: 12 }, (_, i) => get(env, `/v1/hail/events/v1/days/2023/03/2023-03-${String(i + 1).padStart(2, '0')}.json`)));
  assert.ok(env.peak <= DB_SLOTS, `peak ${env.peak}`);
  assert.ok(env.peak >= 1);
});

await test('a busy database ("overloaded") is retried, then a 503 with Retry-After; other errors are not retried', async () => {
  setOverloadWait(5);
  resetRecent();
  const ok = await get(fakeEnv({ overloads: 2 }), '/v1/hail/events/v1/days/2023/05/2023-05-01.json');
  assert.equal(ok.status, 200, 'two overloads, then it answers');
  resetRecent();
  const busy = await get(fakeEnv({ overloads: 5 }), '/v1/hail/events/v1/days/2023/05/2023-05-02.json');
  assert.equal(busy.status, 503);
  assert.equal(busy.headers.get('Retry-After'), '5');
  setOverloadWait(1000);
});

await test('routes, dates, methods and origins are checked', async () => {
  assert.ok(ROUTE_RE.test('/v1/hail/mesh/v1/days/2024/05/2024-05-20.wsgrid.gz'));
  assert.ok(!ROUTE_RE.test('/v1/hail/mesh/v1/days/2024/05/2024-05-20.bin'));
  assert.ok(!ROUTE_RE.test('/v1/hail/events/v1/days/2024/05/2024-05-20.wsgrid.gz'));
  assert.equal((await get(fakeEnv(), '/v1/hail/mesh/v1/days/2024/02/2024-02-30.json')).status, 404, 'not a date');
  const post = await worker.fetch(new Request('https://hail.test/v1/hail/events/v1/days/2024/05/2024-05-20.json', { method: 'POST' }), fakeEnv(), ctx);
  assert.equal(post.status, 405);
  const foreign = await get(fakeEnv(), '/v1/hail/mesh/v1/days/2024/05/2024-05-20.json', 'https://example.com');
  assert.equal(foreign.headers.get('Access-Control-Allow-Origin'), null);
});

await test("Animation Corner's own loader reads the plugin unchanged", async () => {
  resetCoverage();
  resetRecent();
  const env = fakeEnv({ swaths: { '2024-05-20': [{ centroid_lon: -97.31, centroid_lat: 37.69, max_hail_in: 1.49, start_utc: null, end_utc: null }] } });
  const fetchImpl = (url) => worker.fetch(new Request(url, { headers: { Origin: 'https://theweatherspectrum.com' } }), env, ctx);
  const d = await loadMesh({ from: '2024-05-20', to: '2024-05-21', region: regionOf({ kind: 'national' }), base: 'https://hail.test/v1', fetchImpl, inflate: async (b) => new Uint8Array(gunzipSync(b)) });
  assert.equal(d.days.length, 2);
  assert.equal(d.days[0].missing, false);
  assert.equal(d.days[1].missing, true, 'the day the field lacks is missing, not zero');
  assert.equal(d.days[0].swaths1, 1, 'the swath (1 in class, inside the Lower 48) is counted');
});

// ---- Preliminary storm reports (made-up rows shaped like Hail Spectrum's storm-events tables) ----
const NOW = Date.parse('2026-12-23T18:00:00Z');
function eventsEnv({ cover = { 2026: '2026-07' }, spcFirst = '260704', ncei = [], spc = [], overloads = 0 } = {}) {
  const env = fakeEnv({ overloads });
  env.sqls = [];
  env.HAIL_EVENTS = {
    prepare(sql) {
      env.sqls.push(sql);
      const st = {
        binds: [],
        bind(...b) {
          st.binds = b;
          return st;
        },
        async all() {
          if (/MIN\(|MAX\(|COUNT\(/.test(sql)) throw new Error('a table scan must never be sent');
          env.live = (env.live || 0) + 1;
          env.peak = Math.max(env.peak || 0, env.live);
          await new Promise((r) => setTimeout(r, 1));
          env.live--;
          const [h, a, b] = st.binds;
          const inWin = (r) => r.hazard === h && r.ts_utc >= a && r.ts_utc < b;
          if (/FROM ncei_years/.test(sql)) return { results: cover[st.binds[0]] ? [{ covered_through: cover[st.binds[0]] }] : [], meta: {} };
          if (/FROM raw_spc_reports/.test(sql)) return { results: spcFirst ? [{ file_date: spcFirst }] : [], meta: {} };
          if (/FROM source_state/.test(sql)) return { results: [{ last_ok_at: '2026-12-23T17:45:00Z' }], meta: {} };
          if (/type = 'NCEI'/.test(sql)) return { results: ncei.filter((r) => inWin(r) && r.event_type === st.binds[3]), meta: {} };
          if (/type = 'SPC_PRELIM'/.test(sql)) return { results: spc.filter(inWin), meta: {} };
          throw new Error('unexpected query ' + sql);
        },
        run() {
          throw new Error('run must never be called');
        },
      };
      return st;
    },
    exec() {
      throw new Error('exec must never be called');
    },
    batch() {
      throw new Error('batch must never be called');
    },
  };
  return env;
}
const N = (o) => ({ hazard: 'hail', event_type: 'Hail', state_fips: '38', cz_type: 'C', cz_fips: '43', magnitude_type: '', magnitude_unit: 'in', lat: 46.71, lon: -99.83, ...o });
const P = (o) => ({ hazard: 'wind', state: 'SD', magnitude_unit: 'mph', lat: 43.82, lon: -99.83, ...o });
const { readReportMonth } = await import('../../src/studio/animation/archive/reportMonth.js');
const readWith = (env, hz, ym) => readReportMonth(hz, ym, (sql, ...b) => readOnlySource(env).selectEvents(sql, ...b), { now: NOW });

await test('reports: a month NCEI covers is NCEI rows in Studio\'s shape, dated in CST, states from FIPS', async () => {
  const env = eventsEnv({ ncei: [N({ ts_utc: '2026-07-20T01:25:00Z', magnitude: 1.25 }), N({ ts_utc: '2026-07-02T03:00:00Z', magnitude: 2, state_fips: '72', cz_type: 'Z', cz_fips: '5' }), N({ ts_utc: '2026-07-01T03:00:00Z', magnitude: 3 }), N({ ts_utc: '2026-07-10T03:00:00Z', magnitude: 1, state_fips: '99' }), N({ ts_utc: '2026-07-11T03:00:00Z', magnitude: 1, event_type: 'Marine Hail' })] });
  const rec = await readWith(env, 'hail', '2026-07');
  assert.equal(rec.status, 'preliminary');
  assert.deepEqual(rec.parts.map((p) => p.source), ['ncei']);
  // July 2 03Z is July 1 CST (in July); July 1 03Z is June 30 CST (June's file, not this one). A zone (not county) has FIPS 0.
  assert.deepEqual(rec.rows, [[7, 1, 'PR', 0, 2, 46.71, -99.83], [7, 19, 'ND', 43, 1.25, 46.71, -99.83]]);
  assert.equal(rec.skipped, 1, 'unknown state left out and counted');
  assert.ok(env.sqls.every((q) => /^SELECT /.test(q)));
  assert.ok(!env.sqls.some((q) => /SPC_PRELIM/.test(q)), 'no SPC rows for an NCEI month');
});

await test('reports: months after NCEI are SPC rows; mph becomes kt; an unknown speed is null, never zero', async () => {
  const env = eventsEnv({ spc: [P({ ts_utc: '2026-08-02T00:05:00Z', magnitude: 62 }), P({ ts_utc: '2026-08-03T20:00:00Z', magnitude: null })] });
  const rec = await readWith(env, 'wind', '2026-08');
  assert.deepEqual(rec.parts.map((p) => p.source), ['spc']);
  assert.deepEqual(rec.rows, [[8, 1, 'SD', 0, 54, '', 43.82, -99.83], [8, 3, 'SD', 0, null, '', 43.82, -99.83]]);
  assert.equal(rec.spcAsOf, '2026-12-23T17:45:00Z');
  assert.equal(rec.complete, true);
});

await test('reports: the layers meet at one instant, so a report is never in both (or neither)', async () => {
  // Both layers hold the same storm near the boundary (NCEI's July ends at Aug 1 06Z: midnight CST).
  const ncei = [N({ hazard: 'wind', event_type: 'Thunderstorm Wind', magnitude: 50, magnitude_unit: 'kt', magnitude_type: 'MG', ts_utc: '2026-08-01T05:30:00Z' }), N({ hazard: 'wind', event_type: 'Thunderstorm Wind', magnitude: 50, magnitude_unit: 'kt', magnitude_type: 'MG', ts_utc: '2026-08-01T06:30:00Z' })];
  const spc = [P({ ts_utc: '2026-08-01T05:30:00Z', magnitude: 58 }), P({ ts_utc: '2026-08-01T06:30:00Z', magnitude: 58 })];
  const jul = await readWith(eventsEnv({ ncei, spc }), 'wind', '2026-07');
  const aug = await readWith(eventsEnv({ ncei, spc }), 'wind', '2026-08');
  assert.equal(jul.rows.length + aug.rows.length, 2, 'each instant once');
  assert.deepEqual(jul.rows[0].slice(0, 6), [7, 31, 'ND', 43, 50, 'MG'], 'before the cut: NCEI');
  assert.deepEqual(aug.rows[0].slice(0, 6), [8, 1, 'SD', 0, 50, ''], 'after the cut: SPC (58 mph = 50 kt)');
});

await test('reports: unknown months are 404 (never empty): before both layers, or in the future; this month is partial and brief', async () => {
  resetRecent();
  assert.equal(await readWith(eventsEnv({ cover: {} }), 'hail', '2026-06'), null, 'no NCEI cover and SPC starts July 4');
  assert.equal(await readWith(eventsEnv(), 'hail', '2027-01'), null, 'the future');
  const env = eventsEnv({ spc: [P({ hazard: 'hail', magnitude: 1, magnitude_unit: 'in', ts_utc: '2026-12-14T20:00:00Z' })] });
  const now = await readWith(env, 'hail', '2026-12');
  assert.equal(now.complete, false, 'the month under way');
  assert.equal(now.rows.length, 1);
  const res = await worker.fetch(new Request('https://hail.test/v1/hail/reports/v1/hail/2026/2026-06.json', { headers: { Origin: 'https://theweatherspectrum.com' } }), eventsEnv({ cover: {} }), ctx);
  assert.equal(res.status, 404);
  assert.equal(res.headers.get('Cache-Control'), 'no-store', 'a 404 is not cached');
});

await test('reports route: shape, caching, CORS, refusals; a read failure is a 503', async () => {
  resetRecent();
  assert.ok(REPORT_RE.test('/v1/hail/reports/v1/wind/2026/2026-08.json'));
  assert.ok(!REPORT_RE.test('/v1/hail/reports/v1/tornado/2026/2026-08.json'));
  assert.ok(!REPORT_RE.test('/v1/hail/reports/v1/hail/2026/2026-13.json'));
  const env = eventsEnv({ ncei: [N({ ts_utc: '2026-05-20T20:00:00Z', magnitude: 1.75 })] });
  const res = await get(env, '/v1/hail/reports/v1/hail/2026/2026-05.json');
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('Cache-Control'), CACHE.settled);
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), 'https://theweatherspectrum.com');
  const body = await res.json();
  assert.equal(body.format, 'ws-report-month');
  assert.equal(body.rows.length, 1);
  assert.equal((await get(env, '/v1/hail/reports/v1/hail/2025/2026-05.json')).status, 404, 'year and month must agree');
  const broken = eventsEnv();
  delete broken.HAIL_EVENTS;
  resetRecent();
  const down = await get(broken, '/v1/hail/reports/v1/hail/2026/2026-04.json');
  assert.equal(down.status, 503);
  assert.equal(down.headers.get('Cache-Control'), 'no-store');
});

console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
