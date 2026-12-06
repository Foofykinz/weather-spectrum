// Tests for the GLM lightning Worker's ingest run and its views (npm test in glm-worker).
// NOAA's bucket and R2 are fakes; flash extraction is replaced (the HDF5 decoding is glm.js's).
import assert from 'node:assert/strict';
import { run, respond, holesOf, mergeStores, STORE_KEY, MAX_TRIES } from '../src/index.js';

console.log = () => {};

// 2026-12-06 18:00:00 UTC is day 340.
const NOW = Date.UTC(2026, 11, 6, 18, 0, 0);
const tok = (ms) => {
  const d = new Date(ms);
  const doy = Math.floor((Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - Date.UTC(d.getUTCFullYear(), 0, 1)) / 864e5) + 1;
  const p = (n, w = 2) => String(n).padStart(w, '0');
  return `${d.getUTCFullYear()}${p(doy, 3)}${p(d.getUTCHours())}${p(d.getUTCMinutes())}${p(d.getUTCSeconds())}${Math.floor(d.getUTCMilliseconds() / 100)}`;
};
const keyOf = (sat, startMs) => `GLM-L2-LCFA/2026/340/17/OR_GLM-L2-LCFA_G${sat}_s${tok(startMs)}_e${tok(startMs + 20e3)}_c${tok(startMs + 21e3)}.nc`;
// Files ending in the last `n` 20-second periods before `now`.
const filesFor = (sat, n, now = NOW) => Array.from({ length: n }, (_, i) => keyOf(sat, now - (n - i) * 20e3 - 20e3));

function fakeR2() {
  let obj = null;
  let v = 0;
  return {
    writes: 0,
    get raw() { return obj && JSON.parse(obj.body); },
    async get(k) {
      assert.equal(k, STORE_KEY);
      if (!obj) return null;
      const { body, etag } = obj;
      return { etag, json: async () => JSON.parse(body) };
    },
    async put(k, body, opts = {}) {
      if (opts.onlyIf?.etagMatches && opts.onlyIf.etagMatches !== obj?.etag) return null;
      this.writes++;
      obj = { body, etag: `e${++v}` };
      return { etag: obj.etag };
    },
    // Another run's write landing between this run's read and its write.
    sneak(mutate) {
      const s = JSON.parse(obj.body);
      mutate(s);
      obj = { body: JSON.stringify(s), etag: `e${++v}` };
    },
  };
}

// listing: sat -> keys | Error; files: key -> 'ok' | 'fail' | 'hang'
function fakeNoaa({ listing, files = {} }) {
  const calls = [];
  const listed = {};
  const get = async (url, { signal } = {}) => {
    calls.push(url);
    const sat = url.match(/noaa-goes(\d\d)/)[1];
    if (url.includes('?list-type=2')) {
      const l = listing[sat];
      if (l instanceof Error) throw l;
      if (l === 'hang') return new Promise((_, rej) => signal.addEventListener('abort', () => rej(new Error('aborted'))));
      // A run lists two hours (the previous, then this one); the keys come once, with the second.
      const nth = (listed[sat] = (listed[sat] || 0) + 1);
      const body = nth % 2 === 0 ? l.map((k) => `<Key>${k}</Key>`).join('') : '';
      return new Response(`<ListBucketResult>${body}</ListBucketResult>`);
    }
    const key = decodeURIComponent(new URL(url).pathname.slice(1));
    const how = files[key] || 'ok';
    if (how === 'fail') return new Response('nope', { status: 503 });
    if (how === 'hang') return new Promise((_, rej) => signal.addEventListener('abort', () => rej(new Error('aborted'))));
    return new Response(new Uint8Array([1, 2, 3]));
  };
  return { get, calls };
}
const extract = (_buf, sat, start) => [[35, sat === '19' ? -97 : -115, 1.5 + start.getUTCSeconds() / 100]];

let passed = 0;
const failures = [];
const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test('first run stores both satellites, at most 9 files each, in one write', async () => {
  const env = { GLM: fakeR2() };
  const { get } = fakeNoaa({ listing: { 19: filesFor(19, 12), 18: filesFor(18, 3) } });
  const r = await run(env, { get, extract, now: NOW });
  assert.equal(r.written, true);
  assert.equal(r.added, 12);
  assert.equal(env.GLM.writes, 1);
  const s = env.GLM.raw;
  assert.equal(s.chunks.filter((c) => c.sat === 'G19').length, 9, 'catch-up limit per satellite');
  assert.equal(s.chunks.filter((c) => c.sat === 'G18').length, 3);
  assert.equal(s.health.G19.failures, 0);
  assert.ok(s.health.G19.lastSuccess && s.health.G18.newestEnd);
  assert.deepEqual(s.errors, []);
});

test('a satellite whose listing fails keeps the other satellite\'s chunks, and says which failed', async () => {
  const env = { GLM: fakeR2() };
  const { get } = fakeNoaa({ listing: { 19: filesFor(19, 3), 18: new Error('connection reset') } });
  const r = await run(env, { get, extract, now: NOW });
  assert.equal(r.added, 3);
  const s = env.GLM.raw;
  assert.equal(s.chunks.length, 3);
  assert.equal(s.health.G18.failures, 1);
  assert.match(s.health.G18.lastError, /connection reset/);
  assert.equal(s.health.G18.lastSuccess, null);
  assert.equal(s.health.G19.failures, 0);
  assert.deepEqual(s.errors, ['G18: connection reset']);
});

test('a listing that never answers ends at its deadline instead of holding the run', async () => {
  const env = { GLM: fakeR2() };
  const { get } = fakeNoaa({ listing: { 19: filesFor(19, 2), 18: 'hang' } });
  const t0 = Date.now();
  const r = await run(env, { get, extract, now: NOW });
  assert.ok(Date.now() - t0 < 12000, 'the 10-second listing deadline');
  assert.match(r.errors[0], /G18: .*didn't answer within 10 s/);
  assert.equal(env.GLM.raw.chunks.length, 2);
});

test('a file that fails is tried again next run, then listed as a gap (missing, not zero flashes), and the satellite moves on', async () => {
  const env = { GLM: fakeR2() };
  const keys = filesFor(19, 3);
  const bad = keys[1];
  const noaa = fakeNoaa({ listing: { 19: keys, 18: [] }, files: { [bad]: 'fail' } });
  await run(env, { get: noaa.get, extract, now: NOW });
  let s = env.GLM.raw;
  assert.equal(s.chunks.length, 1, 'stops at the failed file (kept in order for the next run)');
  assert.equal(s.tries[bad], 1);
  assert.equal(s.gaps.length, 0);
  for (let i = 1; i < MAX_TRIES; i++) await run(env, { get: noaa.get, extract, now: NOW + i * 1000 });
  s = env.GLM.raw;
  assert.equal(s.chunks.length, 2, 'the files after it were read');
  assert.equal(s.gaps.length, 1);
  assert.equal(s.gaps[0].sat, 'G19');
  assert.match(s.gaps[0].reason, /503/);
  // The views: the gap is listed with its reason; a chunk with no flashes is a chunk (n: 0), not a gap.
  const idx = await (await respond('index.json', env)).json();
  assert.equal(idx.gaps.length, 1);
  assert.equal(idx.gaps[0].reason.includes('503'), true);
  assert.equal(idx.health.G19.failures >= 1, true);
});

test('a chunk with no flashes is kept as a chunk with n: 0', async () => {
  const env = { GLM: fakeR2() };
  const { get } = fakeNoaa({ listing: { 19: filesFor(19, 2), 18: [] } });
  await run(env, { get, extract: () => [], now: NOW });
  const idx = await (await respond('index.json', env)).json();
  assert.deepEqual(idx.chunks.map((c) => c.n), [0, 0]);
  assert.deepEqual(idx.gaps, []);
});

test('periods skipped after an outage (past the catch-up limit) show as gaps, not as quiet', async () => {
  const env = { GLM: fakeR2() };
  const early = NOW - 10 * 60e3;
  await run(env, { get: fakeNoaa({ listing: { 19: filesFor(19, 2, early), 18: [] } }).get, extract, now: early });
  // ten minutes later: 30 new files, 9 are read
  await run(env, { get: fakeNoaa({ listing: { 19: filesFor(19, 32, NOW), 18: [] } }).get, extract, now: NOW });
  const idx = await (await respond('index.json', env)).json();
  assert.equal(idx.gaps.length, 1);
  assert.equal(idx.gaps[0].reason, 'not processed');
  assert.ok(Date.parse(idx.gaps[0].end) - Date.parse(idx.gaps[0].start) > 5 * 60e3);
});

test('a run that finds nothing new and nothing expiring writes nothing', async () => {
  const env = { GLM: fakeR2() };
  const keys = filesFor(19, 2);
  await run(env, { get: fakeNoaa({ listing: { 19: keys, 18: [] } }).get, extract, now: NOW });
  const r = await run(env, { get: fakeNoaa({ listing: { 19: keys, 18: [] } }).get, extract, now: NOW + 1000 });
  assert.equal(r.written, false);
  assert.equal(env.GLM.writes, 1);
});

test('an overlapping run\'s write is merged, never overwritten', async () => {
  const env = { GLM: fakeR2() };
  await run(env, { get: fakeNoaa({ listing: { 19: filesFor(19, 1, NOW - 20e3), 18: [] } }).get, extract, now: NOW - 20e3 });
  const other = { path: 'chunks/g18/1', sat: 'G18', start: new Date(NOW - 40e3).toISOString(), end: new Date(NOW - 20e3).toISOString(), flashes: [[40, -120, 1]] };
  const { get } = fakeNoaa({ listing: { 19: filesFor(19, 2), 18: [] } });
  // the other run writes while this one is reading NOAA
  const sneakyGet = async (url, o) => {
    if (url.includes('noaa-goes18') && url.includes('list-type')) env.GLM.sneak((s) => s.chunks.push(other));
    return get(url, o);
  };
  const r = await run(env, { get: sneakyGet, extract, now: NOW });
  assert.equal(r.merged, true);
  assert.equal(r.written, true);
  const paths = env.GLM.raw.chunks.map((c) => c.path);
  assert.ok(paths.includes('chunks/g18/1'), 'the other run\'s chunk survives');
  assert.equal(new Set(paths).size, paths.length, 'each period once');
  assert.equal(paths.filter((p) => p.startsWith('chunks/g19/')).length, 2);
});

test('the run stops starting files past its time budget (the rest next run)', async () => {
  const env = { GLM: fakeR2() };
  let t = 0;
  const { get } = fakeNoaa({ listing: { 19: filesFor(19, 5), 18: filesFor(18, 5) } });
  const r = await run(env, { get, extract: (...a) => ((t += 15000), extract(...a)), now: NOW, budget: 40000, clock: () => t });
  assert.ok(r.added < 10 && r.added >= 3, `added ${r.added}`);
});

test('the window keeps 15 minutes: older chunks, gaps and tries go', async () => {
  const env = { GLM: fakeR2() };
  await run(env, { get: fakeNoaa({ listing: { 19: filesFor(19, 2, NOW - 20 * 60e3), 18: [] } }).get, extract, now: NOW - 20 * 60e3 });
  await run(env, { get: fakeNoaa({ listing: { 19: filesFor(19, 1), 18: [] } }).get, extract, now: NOW });
  assert.equal(env.GLM.raw.chunks.length, 1);
});

test('holesOf: contiguous periods have none; a missing period is found per satellite', () => {
  const c = (sat, s) => ({ sat, start: new Date(s).toISOString(), end: new Date(s + 20e3).toISOString() });
  assert.deepEqual(holesOf([c('G19', 0), c('G19', 20e3), c('G18', 0)]), []);
  const h = holesOf([c('G19', 0), c('G19', 60e3)]);
  assert.equal(h.length, 1);
  assert.equal(h[0].start, new Date(20e3).toISOString());
  assert.equal(h[0].end, new Date(60e3).toISOString());
});

test('mergeStores keeps the newest position per satellite', () => {
  const base = { chunks: [], latency: [], gaps: [], tries: {} };
  const m = mergeStores({ ...base, last: { 19: 5, 18: 1 } }, { ...base, last: { 19: 3, 18: 9 } });
  assert.deepEqual(m.last, { 19: 5, 18: 9 });
});

test('views: window has flashes, index has counts, unknown chunk is 404, no data yet is 503', async () => {
  const env = { GLM: fakeR2() };
  assert.equal((await respond('index.json', env)).status, 503);
  await run(env, { get: fakeNoaa({ listing: { 19: filesFor(19, 1), 18: [] } }).get, extract, now: NOW });
  const w = await (await respond('window.json', env)).json();
  assert.equal(w.chunks[0].flashes.length, 1);
  const idx = await (await respond('index.json', env)).json();
  assert.equal(idx.chunks[0].flashes, undefined);
  assert.equal(idx.chunks[0].n, 1);
  const one = await respond(w.chunks[0].path, env);
  assert.equal(one.status, 200);
  assert.match(one.headers.get('Cache-Control'), /immutable/);
  assert.equal((await respond('chunks/g19/1.json', env)).status, 404);
  const st = await (await respond('status.json', env)).json();
  assert.ok(st.health.G19 && st.health.G18);
});

for (const [name, fn] of tests) {
  try {
    await fn();
    passed++;
  } catch (err) {
    failures.push(`${name}: ${err.message}`);
  }
}
process.stdout.write(`${passed} passed, ${failures.length} failed\n`);
for (const f of failures) process.stdout.write(`FAIL ${f}\n`);
process.exit(failures.length ? 1 : 0);
