// The operations center's collection (src/ops/diagnostics.js) and the request hook in
// src/utils/fetchTimeout.js: what is kept, what is scrubbed, the limits, and that nothing is sent.
//   node scripts/test-ops.mjs
import assert from 'node:assert/strict';

const failures = [];
let passed = 0;
async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`PASS ${name}`);
  } catch (err) {
    failures.push([name, err]);
    console.log(`FAIL ${name}\n  ${err.message.split('\n').slice(0, 6).join('\n  ')}`);
  }
}

// Nothing in this file may reach the network: any fetch is a failure.
let networkCalls = 0;
globalThis.fetch = async () => {
  networkCalls++;
  throw new Error('no network in this test');
};

const D = await import('../src/ops/diagnostics.js');
const { observeRequests, fetchBuffered } = await import('../src/utils/fetchTimeout.js');
const fakeStorage = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), m };
};

await test('scrubbing: query strings and hashes come off URLs, paths and messages', () => {
  assert.equal(D.scrubPath('/studio?template=x&token=abc#y'), '/studio');
  const t = D.scrubText('GET https://api.weather.gov/alerts/active?area=OK&key=secret failed; see /x?y=1');
  assert.ok(!t.includes('secret') && !t.includes('area=OK'), t);
  assert.ok(t.includes('https://api.weather.gov/alerts/active'), t);
  assert.equal(D.scrubText('x'.repeat(2000)).length, 500);
});

await test('errors: kept with kind, page and build; the same one again is counted, not repeated', () => {
  let t = Date.parse('2026-12-07T12:00:00Z');
  const s = D.createStore(fakeStorage(), () => t);
  s.recordError({ message: 'boom', path: '/radar?x=1', stack: 'Error: boom\n at a\n at b' });
  t += 60000;
  s.recordError({ message: 'boom', path: '/radar' });
  s.recordError({ message: 'boom', path: '/studio' });
  const e = s.snapshot().errors;
  assert.equal(e.length, 2);
  assert.equal(e[0].count, 2);
  assert.equal(e[0].path, '/radar');
  assert.equal(e[0].first, '2026-12-07T12:00:00.000Z');
  assert.equal(e[0].last, '2026-12-07T12:01:00.000Z');
  assert.equal(e[0].build, D.BUILD.id);
});

await test(`errors: at most ${D.MAX_ERRORS}, oldest let go first`, () => {
  const s = D.createStore(fakeStorage());
  for (let i = 0; i < D.MAX_ERRORS + 20; i++) s.recordError({ message: `e${i}`, path: '/' });
  const e = s.snapshot().errors;
  assert.equal(e.length, D.MAX_ERRORS);
  assert.equal(e[0].message, 'e20');
});

await test('sources: by host only, never the URL; failures say why; at most MAX_SOURCES hosts', () => {
  let t = 1e12;
  const s = D.createStore(fakeStorage(), () => (t += 1000));
  s.recordRequest({ url: 'https://api.weather.gov/alerts/active?area=OK', ok: true, status: 200, ms: 123.4 });
  s.recordRequest({ url: 'https://api.weather.gov/points/1,2', ok: false, status: 503 });
  s.recordRequest({ url: 'https://www.spc.noaa.gov/x.geojson', ok: false, error: 'no answer in time' });
  const snap = s.snapshot();
  const json = JSON.stringify(snap);
  assert.ok(!json.includes('area=OK') && !json.includes('/points/'), 'no paths or queries kept');
  assert.deepEqual([snap.sources['api.weather.gov'].ok, snap.sources['api.weather.gov'].failed, snap.sources['api.weather.gov'].ms], [1, 1, 123]);
  assert.equal(snap.sources['api.weather.gov'].lastError, 'answered 503');
  assert.equal(snap.sources['www.spc.noaa.gov'].lastError, 'no answer in time');
  for (let i = 0; i < D.MAX_SOURCES + 5; i++) s.recordRequest({ url: `https://h${i}.example/`, ok: true });
  assert.equal(Object.keys(s.snapshot().sources).length, D.MAX_SOURCES);
});

await test("data time: the newest the source's data carried is kept; a bad time is ignored", () => {
  const s = D.createStore(fakeStorage());
  s.recordDataTime('api.weather.gov', '2026-12-07T17:00:00Z');
  s.recordDataTime('api.weather.gov', '2026-12-07T16:00:00Z');
  s.recordDataTime('https://api.weather.gov/alerts', 'not a time');
  assert.equal(s.snapshot().sources['api.weather.gov'].dataTime, '2026-12-07T17:00:00.000Z');
});

await test('kept between visits (storage), and a damaged record starts fresh instead of failing', () => {
  const st = fakeStorage();
  const a = D.createStore(st);
  a.recordError({ message: 'kept', path: '/' });
  a.flush();
  assert.equal(D.createStore(st).snapshot().errors[0].message, 'kept');
  st.setItem('ws-ops-v1', '{not json');
  assert.deepEqual(D.createStore(st).snapshot().errors, []);
  const blocked = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } };
  const b = D.createStore(blocked);
  b.recordError({ message: 'in memory', path: '/' });
  b.flush();
  assert.equal(b.snapshot().errors[0].message, 'in memory');
});

await test('clear empties the record', () => {
  const st = fakeStorage();
  const s = D.createStore(st);
  s.recordError({ message: 'x', path: '/' });
  s.clear();
  assert.deepEqual(s.snapshot().errors, []);
  assert.deepEqual(D.createStore(st).snapshot().errors, []);
});

await test('transmission is off: sendReport refuses and nothing reaches the network', async () => {
  assert.equal(D.TRANSMISSION.enabled, false);
  assert.ok(Object.isFrozen(D.TRANSMISSION));
  const before = networkCalls;
  const r = await D.sendReport(D.createStore(fakeStorage()));
  assert.equal(r.sent, false);
  assert.match(r.why, /owner approves/);
  // Even told it's on, there's no sending code until it's approved.
  assert.equal((await D.sendReport(null, { enabled: true, endpoint: 'https://x.example' })).sent, false);
  assert.equal(networkCalls, before);
});

await test('a report holds the shown data and the build, nothing more', () => {
  const s = D.createStore(fakeStorage());
  s.recordError({ message: 'x', path: '/a?b=c' });
  const r = s.buildReport();
  assert.deepEqual(Object.keys(r).sort(), ['at', 'build', 'errors', 'format', 'sources', 'v', 'version']);
  assert.ok(!JSON.stringify(r).includes('b=c'));
});

await test('installOps: page errors, rejections and failed resources are recorded; a cancelled request is not', () => {
  const handlers = {};
  const win = { addEventListener: (t, fn) => (handlers[t] = fn) };
  D.installOps(win);
  D.installOps(win); // (once only)
  const n0 = D.ops.snapshot().errors.length;
  handlers.error({ message: 'TypeError: x is undefined', error: new TypeError('x is undefined'), target: win });
  handlers.unhandledrejection({ reason: new Error('decode failed') });
  handlers.unhandledrejection({ reason: Object.assign(new Error('aborted'), { name: 'AbortError' }) });
  handlers.error({ message: '', target: { tagName: 'IMG', src: 'https://tiles.example/1/2/3.png?k=1' } });
  const added = D.ops.snapshot().errors.slice(n0);
  assert.deepEqual(added.map((e) => e.kind), ['error', 'rejection', 'resource']);
  assert.equal(added[2].message, 'img failed to load: tiles.example');
});

await test('the request hook: success, failure and timeout are heard; a request the caller cancelled is not; a faulty observer breaks nothing', async () => {
  const heard = [];
  observeRequests((r) => heard.push(r));
  const ok = async () => new Response('{}', { status: 200 });
  const bad = async () => new Response('x', { status: 502 });
  const down = async () => { throw new TypeError('fetch failed'); };
  const hang = (u, o) => new Promise((_, rej) => o.signal.addEventListener('abort', () => rej(new DOMException('aborted', 'AbortError'))));
  await fetchBuffered('https://a.example/x?q=1', {}, ok);
  await fetchBuffered('https://a.example/x', {}, bad);
  await assert.rejects(fetchBuffered('https://b.example/', {}, down));
  await assert.rejects(fetchBuffered('https://c.example/', { timeout: 20 }, hang), /didn't answer/);
  const ctl = new AbortController();
  const p = fetchBuffered('https://d.example/', { signal: ctl.signal }, hang);
  ctl.abort();
  await assert.rejects(p);
  assert.deepEqual(heard.map((r) => [new URL(r.url).host, r.ok, r.status]), [['a.example', true, 200], ['a.example', false, 502], ['b.example', false, null], ['c.example', false, null]]);
  assert.equal(heard[3].error, 'no answer in time');
  observeRequests(() => { throw new Error('observer bug'); });
  assert.equal((await fetchBuffered('https://a.example/', {}, ok)).status, 200);
  observeRequests(null);
});

console.log(`\n${passed} passed, ${failures.length} failed`);
process.exit(failures.length ? 1 : 0);
