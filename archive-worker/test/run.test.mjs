// Tests for the archive Worker (npm test in archive-worker). R2 and the edge cache are fakes.
import assert from 'node:assert/strict';
import worker, { KEY_RE, CACHE, corsFor } from '../src/index.js';

console.log = () => {};
let passed = 0;
const failures = [];
async function test(name, fn) {
  try {
    await fn();
    passed++;
    process.stdout.write(`PASS ${name}\n`);
  } catch (e) {
    failures.push(name);
    process.stdout.write(`FAIL ${name}: ${e.stack || e.message}\n`);
  }
}

function fakeR2(objects) {
  const reads = [];
  return {
    reads,
    async get(key, opts) {
      reads.push(key);
      const o = objects[key];
      if (!o) return null;
      const etag = o.etag || 'abc';
      const meta = { etag, httpEtag: `"${etag}"`, size: o.body.length, customMetadata: o.meta || {}, httpMetadata: o.http || {} };
      if (opts?.onlyIf?.etagDoesNotMatch === etag) return meta; // (no body: not modified)
      return { ...meta, body: new Blob([o.body]).stream() };
    },
  };
}
function fakeCache() {
  const m = new Map();
  return { m, async match(req) { const r = m.get(req.url); return r ? r.clone() : undefined; }, async put(req, res) { m.set(req.url, res); } };
}
const ctx = () => {
  const waits = [];
  return { waits, waitUntil: (p) => waits.push(p) };
};
const env = (objects) => ({ ARCHIVE: fakeR2(objects) });
const ORIGIN = 'https://theweatherspectrum.com';
const req = (path, init = {}) => new Request(`https://archive.example${path}`, { headers: { Origin: ORIGIN, ...(init.headers || {}) }, method: init.method || 'GET' });
const DAY = 'lightning/glm/v1/days/2025/05/2025-05-15.json';
const BINS = 'lightning/glm/v1/bins/2025/05/2025-05-15.wsgrid.gz';

await test('keys: only the archive patterns (no traversal, no listing)', () => {
  for (const k of [DAY, BINS, 'hail/mesh/v1/days/2025/05/2025-05-15.json', 'hail/mesh/v1/days/2025/05/2025-05-15.wsgrid.gz', 'manifests/glm-flash-density.json', 'hail/events/v1/days/2025/05/2025-05-15.json', 'lightning/glm/v1/daily/2025/2025-05.json', 'lightning/glm/v1/daily/2025/2025-05.wsgrid.gz']) assert.ok(KEY_RE.test(k), k);
  for (const k of ['', 'lightning/', '../secrets', 'lightning/glm/v1/days/2025/05/../../x.json', 'hail/mesh/v1/days/2025/05/2025-05-15.bin', 'manifests/../x.json', 'manifests/A.json', 'hail/events/v1/days/2025/05/2025-05-15.wsgrid.gz', 'lightning/glm/v1/bins/2025/05/2025-05-15.json', 'lightning/glm/v1/daily/2025/05/2025-05.json', 'lightning/glm/v1/daily/2025/2025-5.wsgrid.gz', 'lightning/glm/v1/daily/2025/2025-05-01.json']) assert.ok(!KEY_RE.test(k), k);
});

await test('a complete day: served with its type, a week at the edge, an ETag; no Content-Encoding', async () => {
  globalThis.caches = { default: fakeCache() };
  const e = env({ [BINS]: { body: 'GRIDBYTES', meta: { complete: 'true' } } });
  const c = ctx();
  const res = await worker.fetch(req(`/v1/${BINS}`), e, c);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('Content-Type'), 'application/octet-stream');
  assert.equal(res.headers.get('Content-Encoding'), null);
  assert.equal(res.headers.get('Cache-Control'), CACHE.complete);
  assert.equal(res.headers.get('ETag'), '"abc"');
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), ORIGIN);
  assert.equal(await res.text(), 'GRIDBYTES');
  await Promise.all(c.waits);
  // A second request is an edge-cache hit: no R2 read.
  const res2 = await worker.fetch(req(`/v1/${BINS}`), e, ctx());
  assert.equal(await res2.text(), 'GRIDBYTES');
  assert.equal(e.ARCHIVE.reads.length, 1);
  // The cached copy holds no CORS header of its own (another origin gets its own).
  const stored = [...globalThis.caches.default.m.values()][0];
  assert.equal(stored.headers.get('Access-Control-Allow-Origin'), null);
});

await test("completeness from the object's own Cache-Control (as the uploader sets it); unknown policies count as incomplete", async () => {
  globalThis.caches = { default: fakeCache() };
  let res = await worker.fetch(req(`/v1/${DAY}`), env({ [DAY]: { body: '{}', http: { cacheControl: CACHE.complete } } }), ctx());
  assert.equal(res.headers.get('Cache-Control'), CACHE.complete);
  globalThis.caches = { default: fakeCache() };
  res = await worker.fetch(req(`/v1/${DAY}`), env({ [DAY]: { body: '{}', http: { cacheControl: 'public, max-age=31536000, immutable' } } }), ctx());
  assert.equal(res.headers.get('Cache-Control'), CACHE.incomplete);
});

await test('an incomplete day is cached briefly (it may be completed)', async () => {
  globalThis.caches = { default: fakeCache() };
  const res = await worker.fetch(req(`/v1/${DAY}`), env({ [DAY]: { body: '{}', meta: { complete: 'false' } } }), ctx());
  assert.equal(res.headers.get('Cache-Control'), CACHE.incomplete);
  assert.equal(res.headers.get('Content-Type'), 'application/json');
});

await test('missing is a 404 that is never cached (the page shows a gap, not zero)', async () => {
  globalThis.caches = { default: fakeCache() };
  const c = ctx();
  const res = await worker.fetch(req(`/v1/${DAY}`), env({}), c);
  assert.equal(res.status, 404);
  assert.equal(res.headers.get('Cache-Control'), 'no-store');
  await Promise.all(c.waits);
  assert.equal(globalThis.caches.default.m.size, 0);
});

await test('If-None-Match: 304 without a body', async () => {
  globalThis.caches = { default: fakeCache() };
  const res = await worker.fetch(req(`/v1/${DAY}`, { headers: { 'If-None-Match': '"abc"' } }), env({ [DAY]: { body: '{}', meta: { complete: 'true' } } }), ctx());
  assert.equal(res.status, 304);
  assert.equal(await res.text(), '');
});

await test('CORS only for allowed origins; methods other than GET/HEAD/OPTIONS refused', async () => {
  globalThis.caches = { default: fakeCache() };
  const other = new Request(`https://archive.example/v1/${DAY}`, { headers: { Origin: 'https://elsewhere.example' } });
  const res = await worker.fetch(other, env({ [DAY]: { body: '{}' } }), ctx());
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), null);
  assert.deepEqual(corsFor(new Request('https://a/', { headers: { Origin: 'http://localhost:5173' } }), { ALLOWED_ORIGINS: 'http://localhost:5173' })['Access-Control-Allow-Origin'], 'http://localhost:5173');
  const post = await worker.fetch(new Request(`https://archive.example/v1/${DAY}`, { method: 'POST', headers: { Origin: ORIGIN } }), env({}), ctx());
  assert.equal(post.status, 405);
  const pre = await worker.fetch(new Request(`https://archive.example/v1/${DAY}`, { method: 'OPTIONS', headers: { Origin: ORIGIN } }), env({}), ctx());
  assert.equal(pre.status, 204);
  assert.equal(pre.headers.get('Access-Control-Allow-Methods'), 'GET, HEAD, OPTIONS');
});

await test('a storage failure is a 503 the page can retry (not cached, no detail leaked)', async () => {
  globalThis.caches = { default: fakeCache() };
  const e = { ARCHIVE: { async get() { throw new Error('internal: bucket xyz unavailable'); } } };
  const res = await worker.fetch(req(`/v1/${DAY}`), e, ctx());
  assert.equal(res.status, 503);
  assert.ok(!(await res.text()).includes('xyz'));
});

process.stdout.write(`${passed} passed, ${failures.length} failed\n`);
process.exit(failures.length ? 1 : 0);
