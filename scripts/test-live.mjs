// Live data streams (production hardening, December 6, 2026): warnings and watches are independent,
// each says when it last succeeded and whether its last try failed, an expired warning is never shown
// as in effect, and "none in effect" is only said of a current feed.
// Run: node scripts/test-live.mjs
import assert from 'node:assert/strict';
import { emptyLiveState, nextLiveState, pruneExpired, warningsCurrent, STALE_MS } from '../src/radar/providers/warnings.js';
import { createGlmStore } from '../src/radar/providers/glm.js';

let passed = 0;
const failures = [];
const test = (name, fn) => {
  try {
    fn();
    passed++;
  } catch (e) {
    failures.push([name, e]);
  }
};

const T0 = Date.UTC(2026, 11, 6, 20, 0);
const iso = (ms) => new Date(ms).toISOString();
const warn = (id, sentMin, endMin) => ({ id, key: id, sent: iso(T0 + sentMin * 60e3), ends: iso(T0 + endMin * 60e3), type: { event: 'Tornado Warning' } });
const watch = (id, endMin) => ({ id, ugcs: ['OKC001'], sent: iso(T0 - 3600e3), ends: iso(T0 + endMin * 60e3), type: { event: 'Tornado Watch' } });
const ok = (value) => ({ status: 'fulfilled', value });
const bad = (msg) => ({ status: 'rejected', reason: new Error(msg) });

test('a watch failure does not hold back or throw away the warnings update', () => {
  const s = nextLiveState(emptyLiveState(), { warnings: ok([warn('a', -5, 30)]), watches: bad('watches 503') }, T0);
  assert.deepEqual(s.warnings.map((w) => w.id), ['a']);
  assert.equal(s.streams.warnings.status, 'ok');
  assert.equal(s.streams.watches.status, 'error');
  assert.equal(s.updated.getTime(), T0, 'warnings updated');
  assert.match(s.error.message, /watches/);
  assert.equal(warningsCurrent(s, T0), true, 'the warnings are current even though watches failed');
});
test('a warnings failure keeps the watches update, and the old warnings stay marked as not current', () => {
  let s = nextLiveState(emptyLiveState(), { warnings: ok([warn('a', -5, 30)]), watches: ok([watch('w', 120)]) }, T0);
  s = nextLiveState(s, { warnings: bad('api.weather.gov 502'), watches: ok([watch('w', 120), watch('v', 120)]) }, T0 + 60e3);
  assert.deepEqual(s.watches.map((w) => w.id), ['w', 'v']);
  assert.deepEqual(s.warnings.map((w) => w.id), ['a'], 'last list kept');
  assert.equal(s.streams.warnings.failures, 1);
  assert.equal(s.streams.warnings.lastSuccess.getTime(), T0, 'last success is still the first poll');
  assert.equal(warningsCurrent(s, T0 + 60e3), false, 'a failed last try is not current');
});
test('an expired warning is taken off even while the feed fails; one with no readable end time is kept', () => {
  let s = nextLiveState(emptyLiveState(), { warnings: ok([warn('a', -5, 10), warn('b', -5, 40), { ...warn('c', -5, 0), ends: null }]), watches: ok([watch('w', 15)]) }, T0);
  s = nextLiveState(s, { warnings: bad('down'), watches: bad('down') }, T0 + 20 * 60e3);
  assert.deepEqual(s.warnings.map((w) => w.id), ['b', 'c']);
  assert.deepEqual(s.watches, []);
  const same = pruneExpired(s, T0 + 21 * 60e3);
  assert.equal(same, s, 'nothing to take off: the same state');
});
test('a new list replaces the old one whole (a cancelled warning is gone at once)', () => {
  let s = nextLiveState(emptyLiveState(), { warnings: ok([warn('a', -5, 30), warn('b', -5, 30)]), watches: ok([]) }, T0);
  s = nextLiveState(s, { warnings: ok([warn('b', -5, 30)]), watches: ok([]) }, T0 + 60e3);
  assert.deepEqual(s.warnings.map((w) => w.id), ['b']);
});
test('stale: not refreshed for 5 minutes is not current, even without an error', () => {
  const s = nextLiveState(emptyLiveState(), { warnings: ok([]), watches: ok([]) }, T0);
  assert.equal(warningsCurrent(s, T0 + STALE_MS - 1), true);
  assert.equal(warningsCurrent(s, T0 + STALE_MS + 1), false);
});
test('never read: not current (an empty list is not "none in effect")', () => {
  assert.equal(warningsCurrent(emptyLiveState(), T0), false);
  const s = nextLiveState(emptyLiveState(), { warnings: bad('down'), watches: bad('down') }, T0);
  assert.deepEqual([s.warnings.length, s.updated, warningsCurrent(s, T0)], [0, null, false]);
});
test('data time is the newest NWS message in the stream; kept when a try fails', () => {
  let s = nextLiveState(emptyLiveState(), { warnings: ok([warn('a', -30, 30), warn('b', -2, 30)]), watches: ok([]) }, T0);
  assert.equal(s.streams.warnings.dataTime.getTime(), T0 - 2 * 60e3);
  s = nextLiveState(s, { warnings: bad('x'), watches: ok([]) }, T0 + 60e3);
  assert.equal(s.streams.warnings.dataTime.getTime(), T0 - 2 * 60e3);
});
test('the county outlines are their own stream: a failure there leaves warnings and watches as read', () => {
  const s = nextLiveState(emptyLiveState(), { warnings: ok([warn('a', -5, 30)]), watches: ok([watch('w', 60)]), shapes: bad('ugc-shapes 500') }, T0);
  assert.deepEqual([s.warnings.length, s.watches.length, s.shapes, s.streams.shapes.status], [1, 1, null, 'error']);
  assert.equal(warningsCurrent(s, T0), true);
});
test('loop frames (no streams): current unless they carry an error', () => {
  assert.equal(warningsCurrent({ warnings: [], at: new Date(T0) }, T0), true);
  assert.equal(warningsCurrent({ warnings: [], error: new Error('x') }, T0), false);
});

// ---- GLM lightning in the browser: missing is not zero
const atest = async (name, fn) => {
  try {
    await fn();
    passed++;
  } catch (e) {
    failures.push([name, e]);
  }
};
{
  const now = Date.now();
  const at = (s) => new Date(now - s * 1000).toISOString();
  const chunk = (sat, endS, flashes = []) => ({ path: `chunks/g${sat.slice(1)}/${endS}.json`, sat, start: at(endS + 20), end: at(endS), flashes });
  const serve = (routes) => async (url) => {
    const k = url.replace('https://glm.test/', '');
    const v = typeof routes[k] === 'function' ? routes[k]() : routes[k];
    if (v instanceof Error) throw v;
    return v == null ? new Response('', { status: 404 }) : new Response(JSON.stringify(v), { status: 200 });
  };
  const a = chunk('G19', 100, [[35, -97, 2]]);
  const b = chunk('G19', 80);
  const c = chunk('G19', 60, [[35, -97, 1]]);
  const routes = {
    'window.json': { generated: at(90), chunks: [a] },
    'index.json': { generated: at(50), chunks: [a, b, c].map(({ flashes, ...x }) => ({ ...x, n: flashes.length })), gaps: [{ sat: 'G18', start: at(200), end: at(140), reason: 'not processed' }], health: { G18: { lastError: 'noaa-goes18 timed out', lastSuccess: at(300) } } },
    [b.path]: b,
    [c.path]: () => new Error('network down'),
  };
  const store = createGlmStore({ get: serve(routes), base: 'https://glm.test' });
  await store.refresh();
  const s = await store.refresh();
  await atest('GLM: a chunk with no flashes is a quiet period; one that failed to download is a gap with its reason', () => {
    assert.equal(s.flashes.length, 1, 'only the first chunk has a flash (b had none; c is missing)');
    const g = s.gaps.find((x) => x.sat === 'G19');
    assert.ok(g, 'the failed chunk is a gap');
    assert.match(g.reason, /network down/);
    assert.ok(!s.gaps.some((x) => x.start === Date.parse(b.start)), 'the empty chunk is not a gap');
  });
  await atest('GLM: the Worker gaps and a failing satellite are passed on', () => {
    assert.ok(s.gaps.some((x) => x.sat === 'G18' && x.reason === 'not processed'));
    assert.ok(s.missingSec >= 80, `missing ${s.missingSec} s`);
    assert.deepEqual(s.failing.map((f) => f.sat), ['G18']);
  });
  await atest('GLM: a failed chunk is asked for again, and stops being a gap once it arrives', async () => {
    routes[c.path] = c;
    const s2 = await store.refresh();
    assert.equal(s2.flashes.length, 2);
    assert.ok(!s2.gaps.some((x) => x.sat === 'G19'));
  });
  await atest('GLM: a Worker without gaps or health (the one deployed before this change) still works', async () => {
    const old = createGlmStore({ get: serve({ 'window.json': { generated: at(90), chunks: [a] } }), base: 'https://glm.test' });
    const s3 = await old.refresh();
    assert.equal(s3.flashes.length, 1);
    assert.deepEqual(s3.gaps, []);
    assert.equal(s3.missingSec, 0);
    assert.deepEqual(s3.failing, []);
  });
}

// ---- The data gateway from the browser (src/utils/dataGateway.js): the source directly unless a
// gateway is set, and directly again whenever the gateway fails.
{
  const { viaGateway, configuredGateway, resetGatewayCooldown, DEFAULT_GATEWAY } = await import('../src/utils/dataGateway.js');
  const { createGateway } = await import('../gateway-worker/src/index.js');
  const FCJ = { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {} }], updated: '2026-12-07T17:59:00Z' };
  let directCalls = 0;
  const direct = async () => (directCalls++, { type: 'FeatureCollection', features: [], from: 'direct' });
  const answer = (status, body) => async () => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });
  await atest('gateway: without one configured, the source is asked directly (as before)', async () => {
    const r = await viaGateway('nws-alerts', {}, direct, { base: '' });
    assert.equal(r.via, 'direct');
    assert.equal(r.data.from, 'direct');
  });
  await atest('gateway: through the real gateway code, the data and where it came from', async () => {
    const gw = createGateway({ fetch: async () => ({ ok: true, status: 200, headers: new Headers(), text: async () => JSON.stringify(FCJ) }) });
    const r = await viaGateway('nws-alerts', { area: 'OK' }, direct, { base: 'https://gw.test/', get: (u) => gw.handle(new Request(u)) });
    assert.equal(r.via, 'gateway');
    assert.equal(r.data.features.length, 1);
    assert.equal(r.meta.source.host, 'api.weather.gov');
    assert.equal(r.meta.dataTime, '2026-12-07T17:59:00Z');
    assert.equal(r.meta.stale, false);
  });
  for (const [why, get] of [
    ['an error', answer(502, { format: 'ws-gateway', version: 1, error: 'down' })],
    ['an unknown contract', answer(200, { format: 'ws-gateway', version: 2, data: FCJ })],
    ['not JSON', answer(200, '<html>')],
    ['unreachable', async () => { throw new TypeError('fetch failed'); }],
    ['no answer in time', (u, o) => new Promise((_, rej) => o.signal.addEventListener('abort', () => rej(new DOMException('aborted', 'AbortError'))))],
  ]) {
    await atest(`gateway: ${why} -> the source directly, the reason kept`, async () => {
      resetGatewayCooldown();
      const before = directCalls;
      const r = await viaGateway('nws-alerts', {}, direct, { base: 'https://gw.test', get, timeout: 50 });
      assert.equal(r.via, 'direct');
      assert.equal(directCalls, before + 1);
      assert.ok(r.gatewayError);
    });
  }
  await atest('gateway: the address: production builds use the deployed one; development, tests and "off" go direct', () => {
    assert.equal(configuredGateway({ PROD: true }), DEFAULT_GATEWAY);
    assert.equal(configuredGateway({ PROD: false, DEV: true }), '');
    assert.equal(configuredGateway({}), '');
    assert.equal(configuredGateway({ PROD: true, VITE_DATA_GATEWAY: 'off' }), '');
    assert.equal(configuredGateway({ PROD: false, VITE_DATA_GATEWAY: 'https://gw.example' }), 'https://gw.example');
  });
  await atest('gateway: after a failure it rests (no slow failed request before every direct one), then is asked again', async () => {
    resetGatewayCooldown();
    let t = 1000;
    let asked = 0;
    let works = false;
    const get = async () => (asked++, works ? new Response(JSON.stringify({ format: 'ws-gateway', version: 1, data: FCJ, stale: false })) : new Response('{}', { status: 502 }));
    const o = { base: 'https://rest.test', get, now: () => t, cooldownMs: 120000 };
    assert.equal((await viaGateway('nws-alerts', {}, direct, o)).via, 'direct');
    assert.equal(asked, 1);
    works = true;
    t += 60000;
    const r = await viaGateway('nws-alerts', {}, direct, o);
    assert.equal(r.via, 'direct');
    assert.match(r.gatewayError, /skipped/);
    assert.equal(asked, 1, 'not asked while resting');
    assert.equal((await viaGateway('spc-outlook', { day: 1, kind: 'cat' }, direct, o)).via, 'gateway', 'only that adapter rests');
    t += 61000;
    assert.equal((await viaGateway('nws-alerts', {}, direct, o)).via, 'gateway');
  });
  await atest("gateway: a stale answer (the gateway's source failed) -> the source directly first; the stale one only if that fails too", async () => {
    resetGatewayCooldown();
    const staleAnswer = answer(200, { format: 'ws-gateway', version: 1, data: FCJ, stale: true, error: 'NWS 503', fetchedAt: '2026-12-07T17:00:00Z' });
    const a = await viaGateway('nws-alerts', {}, direct, { base: 'https://gw.test', get: staleAnswer });
    assert.equal(a.via, 'direct');
    assert.equal(a.data.from, 'direct');
    assert.match(a.gatewayError, /stale/);
    const b = await viaGateway('nws-alerts', {}, async () => { throw new Error('NWS down'); }, { base: 'https://gw.test', get: staleAnswer });
    assert.equal(b.via, 'gateway');
    assert.equal(b.meta.stale, true);
    assert.equal(b.meta.fetchedAt, '2026-12-07T17:00:00Z');
  });
  await atest("gateway: when the source itself fails too, that error isn't hidden", async () => {
    resetGatewayCooldown();
    await assert.rejects(viaGateway('nws-alerts', {}, async () => { throw new Error('api.weather.gov unreachable'); }, { base: 'https://gw.test', get: answer(500, {}) }), /api.weather.gov unreachable/);
  });
}

// The IEM's move to iem.weather.im: event replays saved before it are filed under the old address.
await atest('saved replays: data saved under the old IEM address answers requests to the new one, without the network', async () => {
  const { addSaved, archiveFetch } = await import('../src/radar/savedData.js');
  const { IEM, OLD_IEM } = await import('../src/utils/iem.js');
  const path = '/geojson/sbw.py?ts=202612230030';
  addSaved({ [OLD_IEM + path]: 'saved copy' });
  const real = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error('asked the network'); };
  try {
    assert.equal(await (await archiveFetch(IEM + path)).text(), 'saved copy');
    assert.equal(await (await archiveFetch(OLD_IEM + path)).text(), 'saved copy');
    await assert.rejects(archiveFetch(IEM + '/geojson/sbw.py?ts=202612230031'), /asked the network/);
  } finally {
    globalThis.fetch = real;
  }
});

for (const [name, e] of failures) console.log(`FAIL ${name}\n  ${e.message.split('\n').slice(0, 6).join('\n  ')}`);
console.log(`\n${passed} passed, ${failures.length} failed`);
process.exit(failures.length ? 1 : 0);
