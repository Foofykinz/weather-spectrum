// Tests for the data gateway (npm test in gateway-worker). The upstream services and the clock
// are fakes; test/live.mjs runs it against the real services.
import assert from 'node:assert/strict';
import { createGateway, createCache, createLimiter, ADAPTERS, BUNDLES, ALLOWED_HOSTS, CONTRACT } from '../src/index.js';

let passed = 0;
const failures = [];
const tests = [];
const test = (name, fn) => tests.push([name, fn]);
const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));

const NOW = Date.UTC(2026, 11, 7, 18, 0, 0);
const FC = (extra = {}) => JSON.stringify({ type: 'FeatureCollection', features: [{ type: 'Feature', properties: { ISSUE_ISO: '2026-12-07T16:30:00Z' } }], updated: '2026-12-07T17:59:00Z', ...extra });

// A fake upstream: answer(url) -> { status, body } | 'hang' | 'fail'. Records calls and concurrency.
function upstream(answer) {
  const calls = [];
  let running = 0;
  const f = async (url, opts) => {
    calls.push({ url, headers: opts.headers });
    running++;
    f.peak = Math.max(f.peak, running);
    try {
      await tick(5);
      const a = await answer(url, calls.length);
      if (a === 'fail') throw new TypeError('fetch failed');
      if (a === 'hang')
        return await new Promise((_, rej) => opts.signal.addEventListener('abort', () => rej(new DOMException('aborted', 'AbortError'))));
      const headers = new Headers(a.headers || {});
      return { ok: a.status >= 200 && a.status < 300, status: a.status, headers, text: async () => a.body };
    } finally {
      running--;
    }
  };
  f.calls = calls;
  f.peak = 0;
  return f;
}
const ok200 = (body = FC()) => ({ status: 200, body });
function setup(answer, opts = {}) {
  const clock = { t: NOW };
  const up = upstream(answer);
  const gw = createGateway({ fetch: up, now: () => clock.t, limiter: createLimiter({ burst: 1000, now: () => clock.t }), ...opts });
  const get = async (path, headers = {}) => {
    const res = await gw.handle(new Request(`https://gw.test${path}`, { headers }));
    return { status: res.status, headers: res.headers, body: await res.json().catch(() => null) };
  };
  return { gw, up, get, clock };
}

// ---- Allow-list and validation (no request reaches a source)
test('only the listed sources: an unknown one, another path or another method is refused', async () => {
  const { get, up, gw } = setup(() => ok200());
  assert.equal((await get('/v1/anything')).status, 404);
  assert.equal((await get('/v1/https://evil.example/')).status, 404);
  assert.equal((await get('/proxy?url=https://evil.example/')).status, 404);
  const post = await gw.handle(new Request('https://gw.test/v1/nws-alerts', { method: 'POST', body: '{}' }));
  assert.equal(post.status, 405);
  assert.equal(up.calls.length, 0);
});

test('parameters are validated: unknown names, bad values, missing ones and impossible windows are 400', async () => {
  const { get, up } = setup(() => ok200());
  for (const q of [
    '/v1/nws-alerts?url=https://evil.example',
    '/v1/nws-alerts?area=Oklahoma',
    '/v1/spc-outlook?day=4&kind=cat',
    '/v1/spc-outlook?day=1&kind=../../etc',
    '/v1/spc-outlook?day=3&kind=torn',
    '/v1/spc-outlook?day=1',
    '/v1/iem-sbw?begin=2026-12-05T00:00Z&end=2026-12-08T00:00Z',
    '/v1/iem-sbw?begin=2026-12-06T00:00Z&end=2026-12-05T00:00Z',
    '/v1/iem-sbw?begin=2027-01-01T00:00Z&end=2027-01-02T00:00Z',
    '/v1/level3-list?site=TLX&product=N0B&hour=2026_12_07',
    '/v1/level3-list?site=TL&product=N0B&hour=2026_12_07_17',
    '/v1/level3-list?site=TLX&product=XYZ&hour=2026_12_07_17',
    '/v1/live-alerts?area=OK',
  ]) {
    const r = await get(q);
    assert.equal(r.status, 400, q);
    assert.ok(r.body.error, q);
  }
  assert.equal(up.calls.length, 0);
});

test('every adapter reaches only its own allowed host', () => {
  const samples = {
    'nws-alerts': { area: 'OK' },
    'spc-outlook': { day: 1, kind: 'torn' },
    'iem-sbw': { begin: '2026-12-05T18:00Z', end: '2026-12-06T18:00Z' },
    'level3-list': { site: 'TLX', product: 'N0B', hour: '2026_12_07_17' },
  };
  for (const [name, a] of Object.entries(ADAPTERS)) assert.ok(ALLOWED_HOSTS.includes(new URL(a.url(samples[name])).host), name);
  for (const b of Object.values(BUNDLES)) for (const [ad] of Object.values(b.parts)) assert.ok(ADAPTERS[ad]);
});

// ---- The answer
test('an answer carries the contract, its source, when it was fetched, its data time and freshness', async () => {
  const { get, up } = setup(() => ok200());
  const r = await get('/v1/nws-alerts?area=OK');
  assert.equal(r.status, 200);
  assert.equal(r.body.format, CONTRACT.format);
  assert.equal(r.body.version, 1);
  assert.equal(r.body.adapter, 'nws-alerts');
  assert.deepEqual(r.body.params, { area: 'OK' });
  assert.equal(r.body.source.host, 'api.weather.gov');
  assert.equal(r.body.source.url, 'https://api.weather.gov/alerts/active?status=actual&area=OK');
  assert.equal(r.body.source.credit, 'National Weather Service');
  assert.equal(r.body.fetchedAt, new Date(NOW).toISOString());
  assert.equal(r.body.dataTime, '2026-12-07T17:59:00Z');
  assert.equal(r.body.maxAgeSec, 60);
  assert.equal(r.body.stale, false);
  assert.equal(r.body.data.features.length, 1);
  assert.match(r.headers.get('Cache-Control'), /max-age=60/);
  assert.match(up.calls[0].headers['User-Agent'], /WeatherSpectrum/);
});

test('a source that sends the wrong shape is a 502 and is not kept', async () => {
  const { get, up } = setup((u, n) => (n === 1 ? ok200('<html>maintenance</html>') : n === 2 ? ok200(JSON.stringify({ type: 'Feature' })) : ok200()));
  assert.equal((await get('/v1/nws-alerts')).status, 502);
  assert.equal((await get('/v1/nws-alerts')).status, 502);
  const r = await get('/v1/nws-alerts');
  assert.equal(r.status, 200);
  assert.equal(up.calls.length, 3);
});

test('a source answering an error is a 502 naming it; its Retry-After is passed on', async () => {
  const { get } = setup(() => ({ status: 503, body: 'busy', headers: { 'Retry-After': '30' } }));
  const r = await get('/v1/spc-outlook?day=1&kind=cat');
  assert.equal(r.status, 502);
  assert.match(r.body.error, /www\.spc\.noaa\.gov answered 503/);
  assert.equal(r.headers.get('Retry-After'), '30');
});

test('a source that never answers ends at the deadline (504), body included', async () => {
  const { get } = setup(() => 'hang', { timeoutMs: 50 });
  const t0 = Date.now();
  const r = await get('/v1/nws-alerts');
  assert.equal(r.status, 504);
  assert.match(r.body.error, /didn't answer/);
  assert.ok(Date.now() - t0 < 1000);
});

// ---- Coalescing and caching
test('identical requests at the same time share one upstream request', async () => {
  const { get, up } = setup(() => ok200());
  const rs = await Promise.all(Array.from({ length: 8 }, () => get('/v1/spc-outlook?day=1&kind=torn')));
  assert.ok(rs.every((r) => r.status === 200));
  assert.equal(up.calls.length, 1);
});

test('a fresh answer comes from the cache with its age; once expired it is fetched again', async () => {
  const { get, up, clock } = setup(() => ok200());
  await get('/v1/nws-alerts');
  clock.t += 30e3;
  const r = await get('/v1/nws-alerts');
  assert.equal(up.calls.length, 1);
  assert.equal(r.body.ageSec, 30);
  assert.match(r.headers.get('Cache-Control'), /max-age=30/);
  clock.t += 31e3;
  await get('/v1/nws-alerts');
  assert.equal(up.calls.length, 2);
});

test('when the source fails, the last answer is served stale (said so) for a while, then not at all', async () => {
  let down = false;
  const { get, clock, gw } = setup(() => (down ? { status: 500, body: 'error' } : ok200()));
  await get('/v1/nws-alerts');
  down = true;
  clock.t += 5 * 60e3;
  const r = await get('/v1/nws-alerts');
  assert.equal(r.status, 200);
  assert.equal(r.body.stale, true);
  assert.match(r.body.error, /answered 500/);
  assert.equal(r.body.ageSec, 300);
  assert.match(r.headers.get('Cache-Control'), /max-age=0/);
  assert.equal(gw.health()['nws-alerts'].stale, 1);
  clock.t += 2 * 3600e3; // past its stale allowance (an hour for a 60 s answer)
  assert.equal((await get('/v1/nws-alerts')).status, 502);
});

test('the cache is bounded by entries and by bytes, least recently used let go first', () => {
  const c = createCache({ maxEntries: 3, maxBytes: 100 });
  c.set('a', { bytes: 10 });
  c.set('b', { bytes: 10 });
  c.set('c', { bytes: 10 });
  c.get('a');
  c.set('d', { bytes: 10 });
  assert.equal(c.get('b'), null);
  assert.ok(c.get('a') && c.get('c') && c.get('d'));
  c.set('big', { bytes: 90 });
  assert.ok(c.stats().bytes <= 100);
  c.set('huge', { bytes: 500 });
  assert.equal(c.get('huge'), null);
});

test('past hours and past windows are kept a day; current ones a minute', () => {
  const now = NOW;
  assert.equal(ADAPTERS['level3-list'].ttl({ hour: '2026_12_07_17' }, now), 60);
  assert.equal(ADAPTERS['level3-list'].ttl({ hour: '2026_12_07_16' }, now), 86400);
  assert.equal(ADAPTERS['iem-sbw'].ttl({ end: '2026-12-07T17:30Z' }, now), 60);
  assert.equal(ADAPTERS['iem-sbw'].ttl({ end: '2026-12-06T18:00Z' }, now), 86400);
});

test('a Level III listing becomes the list of file names, with the newest scan time as its data time', async () => {
  const xml = '<?xml version="1.0"?><ListBucketResult><KeyCount>2</KeyCount><IsTruncated>false</IsTruncated><Contents><Key>TLX_N0B_2026_12_07_17_01_53</Key></Contents><Contents><Key>TLX_N0B_2026_12_07_17_08_50</Key></Contents></ListBucketResult>';
  const { get } = setup(() => ok200(xml));
  const r = await get('/v1/level3-list?site=TLX&product=N0B&hour=2026_12_07_17');
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.data.keys, ['TLX_N0B_2026_12_07_17_01_53', 'TLX_N0B_2026_12_07_17_08_50']);
  assert.equal(r.body.dataTime, '2026-12-07T17:08:50Z');
  const cut = setup(() => ok200(xml.replace('false', 'true')));
  assert.equal((await cut.get('/v1/level3-list?site=TLX&product=N0B&hour=2026_12_07_17')).status, 502);
});

// ---- Protection
test('requests per client are rate limited (429 with Retry-After), each client separately', async () => {
  const clock = { t: NOW };
  const { get } = setup(() => ok200(), { limiter: createLimiter({ burst: 3, perSec: 1, now: () => clock.t }) });
  const a = { 'CF-Connecting-IP': '203.0.113.1' };
  for (let i = 0; i < 3; i++) assert.equal((await get('/v1/nws-alerts', a)).status, 200);
  const r = await get('/v1/nws-alerts', a);
  assert.equal(r.status, 429);
  assert.equal(r.headers.get('Retry-After'), '1');
  assert.equal((await get('/v1/nws-alerts', { 'CF-Connecting-IP': '203.0.113.2' })).status, 200);
  clock.t += 2000;
  assert.equal((await get('/v1/nws-alerts', a)).status, 200);
});

test('requests per source host are capped; past a bounded line, busy (503)', async () => {
  const { get, up } = setup(async () => {
    await tick(20);
    return ok200();
  }, { perHost: 2, waitingPerHost: 3 });
  const hours = Array.from({ length: 8 }, (_, i) => `2026_12_0${1 + (i % 7)}_${String(10 + i).padStart(2, '0')}`);
  const rs = await Promise.all(hours.map((h) => get(`/v1/iem-sbw?begin=${h.slice(0, 10).replace(/_/g, '-')}T00:00Z&end=${h.slice(0, 10).replace(/_/g, '-')}T${h.slice(11)}:00Z`)));
  assert.ok(up.peak <= 2, `peak ${up.peak}`);
  assert.equal(rs.filter((r) => r.status === 200).length, 5);
  assert.ok(rs.filter((r) => r.status === 503).every((r) => r.headers.get('Retry-After') === '5'));
});

test('cross-origin reads only from the listed sites', async () => {
  const { get } = setup(() => ok200());
  assert.equal((await get('/v1/nws-alerts', { Origin: 'https://theweatherspectrum.com' })).headers.get('Access-Control-Allow-Origin'), 'https://theweatherspectrum.com');
  assert.equal((await get('/v1/nws-alerts', { Origin: 'https://elsewhere.example' })).headers.get('Access-Control-Allow-Origin'), null);
});

// ---- Bundles and health
test('a bundle answers each part with its own status: one failing makes it partial, not failed', async () => {
  const { get } = setup((u) => (u.includes('spc.noaa.gov') ? { status: 500, body: 'x' } : ok200()));
  const r = await get('/v1/live-alerts');
  assert.equal(r.status, 200);
  assert.equal(r.body.partial, true);
  assert.equal(r.body.parts.alerts.stale, false);
  assert.equal(r.body.parts.alerts.data.features.length, 1);
  assert.match(r.body.parts.outlook.error, /answered 500/);
  assert.match(r.headers.get('Cache-Control'), /max-age=0/);
  const all = setup(() => 'fail');
  assert.equal((await all.get('/v1/live-alerts')).status, 502);
});

test('health says, per source, the last success and failure, the error, the latency and the cache', async () => {
  let n = 0;
  const { get } = setup(() => (++n === 2 ? { status: 503, body: '' } : ok200()));
  await get('/v1/nws-alerts');
  await get('/v1/spc-outlook?day=1&kind=cat');
  const h = await get('/v1/health');
  assert.equal(h.status, 200);
  assert.equal(h.headers.get('Cache-Control'), 'no-store');
  assert.equal(h.body.adapters['nws-alerts'].lastSuccess, new Date(NOW).toISOString());
  assert.equal(h.body.adapters['nws-alerts'].failures, 0);
  assert.equal(h.body.adapters['spc-outlook'].failures, 1);
  assert.match(h.body.adapters['spc-outlook'].lastError, /503/);
  assert.equal(h.body.cache.entries, 1);
  assert.deepEqual(h.body.bundles, ['live-alerts']);
});

for (const [name, fn] of tests) {
  try {
    await fn();
    passed++;
  } catch (err) {
    failures.push(`${name}: ${err.message}`);
  }
}
console.log(`${passed} passed, ${failures.length} failed`);
for (const f of failures) console.log(`FAIL ${f}`);
process.exit(failures.length ? 1 : 0);
