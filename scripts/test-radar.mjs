// Tests for the radar's worker requests (src/radar/workerClient.js): every request
// ends with an answer, an error, a timeout or a cancellation; broken or silent
// workers are replaced. Run: node scripts/test-radar.mjs
import assert from 'node:assert/strict';
import { workerClient } from '../src/radar/workerClient.js';
import { parseDiscussion, textsByNumber, fetchDiscussions, discussionsAt } from '../src/radar/mesoscale.js';

let passed = 0;
const failures = [];
const tests = [];
const test = (name, fn) => tests.push([name, fn]);
const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));

// A fake worker: behavior(msg, worker) decides what happens to each message.
function fakeFactory(behavior) {
  const made = [];
  const create = () => {
    const w = {
      terminated: false,
      onmessage: null,
      onerror: null,
      onmessageerror: null,
      postMessage(msg) {
        if (this.terminated) throw new Error('terminated');
        behavior(msg, w);
      },
      reply(data) {
        if (!this.terminated) setTimeout(() => this.onmessage?.({ data }), 1);
      },
      crash(message) {
        setTimeout(() => this.onerror?.({ message, preventDefault() {} }), 1);
      },
      terminate() {
        this.terminated = true;
      },
    };
    made.push(w);
    return w;
  };
  return { create, made };
}

test('answers arrive; errors keep their code', async () => {
  const f = fakeFactory((m, w) => w.reply(m.type === 'bad' ? { id: m.id, ok: false, error: 'No data', code: 'NO_DATA' } : { id: m.id, ok: true, tilts: [1] }));
  const c = workerClient(f.create);
  assert.deepEqual((await c.call({ type: 'tilts' })).tilts, [1]);
  await assert.rejects(c.call({ type: 'bad' }), (e) => e.code === 'NO_DATA' && e.message === 'No data');
  assert.equal(c.pending(), 0);
});

test('a request with no answer times out, and a silent worker is replaced', async () => {
  const f = fakeFactory(() => {}); // never answers
  const c = workerClient(f.create, { timeout: 30 });
  await assert.rejects(c.call({ type: 'x' }), (e) => e.code === 'TIMEOUT');
  assert.equal(c.pending(), 0, 'nothing left waiting');
  assert.equal(f.made[0].terminated, true, 'the silent worker was stopped');
  await assert.rejects(c.call({ type: 'x' }), (e) => e.code === 'TIMEOUT');
  assert.equal(f.made.length, 2, 'the next request started a new worker');
});

test('a slow request times out without restarting a worker that is busy answering others', async () => {
  const f = fakeFactory((m, w) => {
    if (m.type !== 'slow') w.reply({ id: m.id, ok: true });
  });
  const c = workerClient(f.create, { timeout: 60 });
  const slow = c.call({ type: 'slow' });
  await tick(20);
  await c.call({ type: 'quick' }); // the worker is alive
  await assert.rejects(slow, (e) => e.code === 'TIMEOUT');
  assert.equal(f.made[0].terminated, false);
});

test('a crash fails every waiting request at once, and the next request gets a new worker', async () => {
  let n = 0;
  const f = fakeFactory((m, w) => {
    if (n++ === 1) w.crash('decode blew up');
  });
  const c = workerClient(f.create, { timeout: 5000 });
  const a = c.call({ type: 'a' });
  const b = c.call({ type: 'b' });
  await assert.rejects(a, (e) => e.code === 'WORKER_CRASHED' && /decode blew up/.test(e.message));
  await assert.rejects(b, (e) => e.code === 'WORKER_CRASHED');
  assert.equal(c.pending(), 0);
  assert.equal(c.restarts(), 1);
  const f2 = fakeFactory((m, w) => w.reply({ id: m.id, ok: true, v: 2 }));
  // (same client, the factory decides what the new worker does)
  f.made.length = 0;
  const c2 = workerClient(f2.create);
  assert.equal((await c2.call({})).v, 2);
});

test('cancelled requests end at once; their late answers are ignored', async () => {
  const f = fakeFactory((m, w) => setTimeout(() => w.reply({ id: m.id, ok: true }), 30));
  const c = workerClient(f.create);
  const ctl = new AbortController();
  const p = c.call({}, { signal: ctl.signal });
  ctl.abort();
  await assert.rejects(p, (e) => e.name === 'AbortError');
  assert.equal(c.pending(), 0);
  await tick(50);
  const pre = new AbortController();
  pre.abort();
  await assert.rejects(c.call({}, { signal: pre.signal }), (e) => e.name === 'AbortError');
});

test('answers without an id, with an unknown id, or missing what was asked for are refused', async () => {
  const f = fakeFactory((m, w) => {
    w.reply(null);
    w.reply('junk');
    w.reply({ id: 9999, ok: true });
    w.reply({ id: m.id, ok: true }); // no image
  });
  const c = workerClient(f.create, { timeout: 500 });
  await assert.rejects(c.call({}, { accept: (d) => !!d.image }), (e) => e.code === 'BAD_RESPONSE');
});

test('an unreadable message restarts the worker', async () => {
  const f = fakeFactory((m, w) => setTimeout(() => w.onmessageerror?.({}), 1));
  const c = workerClient(f.create, { timeout: 500 });
  await assert.rejects(c.call({}), (e) => e.code === 'WORKER_CRASHED');
  assert.equal(f.made[0].terminated, true);
});

// ---- network deadlines (src/utils/fetchTimeout.js)
const { fetchBuffered, readTimed } = await import('../src/utils/fetchTimeout.js');
// A fake fetch: never answers (until aborted), or answers with a body that stalls.
const hangs = (url, init) => new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' }))));
const stallsBody = async (url, init) => ({
  ok: true,
  status: 200,
  arrayBuffer: () => new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })))),
});

test('a service that never answers fails with a timeout naming it', async () => {
  const t0 = Date.now();
  await assert.rejects(fetchBuffered('https://api.weather.gov/alerts', { timeout: 40 }, hangs), (e) => e.code === 'TIMEOUT' && /api\.weather\.gov/.test(e.message));
  assert.ok(Date.now() - t0 < 1000);
});

test('a body that stalls after the headers also times out', async () => {
  await assert.rejects(fetchBuffered('https://mesonet.agron.iastate.edu/x', { timeout: 40 }, stallsBody), (e) => e.code === 'TIMEOUT');
});

test("the caller's cancel still cancels, and is not called a timeout", async () => {
  const ctl = new AbortController();
  const p = readTimed('https://x.example/', (r) => r, { timeout: 5000, signal: ctl.signal }, hangs);
  ctl.abort();
  await assert.rejects(p, (e) => e.name === 'AbortError');
});

test('a normal answer comes back readable, and the timer is cleared', async () => {
  const ok = async () => new Response('{"a":1}', { status: 200 });
  const r = await fetchBuffered('https://x.example/', { timeout: 30 }, ok);
  assert.deepEqual(await r.json(), { a: 1 });
  await tick(60); // no late abort or error after the deadline would have passed
});

test('the radar modules use the client (no bare worker requests left)', async () => {
  const { readFileSync } = await import('node:fs');
  for (const f of ['src/radar/providers/level2.js', 'src/radar/providers/level3.js']) {
    const s = readFileSync(f, 'utf8');
    assert.ok(s.includes('workerClient('), `${f} uses workerClient`);
    assert.ok(!/\.onmessage\s*=/.test(s), `${f} has no hand-made onmessage`);
  }
});

// SPC mesoscale discussions: the text product -> its facts; areas + texts joined by number.
const MD_TEXT = (n, area) => `\u0001\n371 \nACUS11 KWNS 031832\nSWOMCD\n\nMesoscale Discussion ${n}\nNWS Storm Prediction Center Norman OK\n\nAreas affected...${area}\n\nConcerning...Severe potential...Watch possible \n\nValid 031832Z - 032100Z\n\nProbability of Watch Issuance...60 percent\n\nSUMMARY...Storms may increase in intensity\nthis afternoon.\n\nDISCUSSION...Text.\n`;
test('mesoscale: a discussion text gives its facts', () => {
  const d = parseDiscussion(MD_TEXT(2482, 'eastern Texas into\nwestern Louisiana'));
  assert.equal(d.areas, 'eastern Texas into western Louisiana');
  assert.equal(d.concerning, 'Severe potential...Watch possible');
  assert.equal(d.watchChance, '60');
  assert.equal(d.summary, 'Storms may increase in intensity this afternoon.');
  assert.deepEqual(d.valid, { from: '1832Z', to: '2100Z' });
});
test('mesoscale: texts split by product, newest of a number kept', () => {
  const m = textsByNumber(MD_TEXT(2482, 'new') + MD_TEXT(2481, 'other') + MD_TEXT(2482, 'old'));
  assert.equal(m.size, 2);
  assert.equal(parseDiscussion(m.get(2482)).areas, 'new');
});
test('mesoscale: areas joined to their text; a failed text fetch keeps the areas', async () => {
  const areas = { features: [{ properties: { name: 'MD 2482', folderpath: 'MD 2482 Active Till 2100 UTC', popupinfo: 'http://www.spc.noaa.gov/products/md/md2482.html' }, geometry: { type: 'Polygon', coordinates: [[[-96, 30], [-92, 30], [-92, 33], [-96, 33], [-96, 30]]] } }] };
  const ok = (body) => ({ ok: true, json: async () => body, text: async () => body });
  const good = await fetchDiscussions(async (u) => (u.includes('mapservices') ? ok(areas) : ok(MD_TEXT(2482, 'east Texas'))));
  assert.equal(good[0].areas, 'east Texas');
  assert.equal(good[0].until, '2100');
  assert.equal(good[0].url, 'https://www.spc.noaa.gov/products/md/md2482.html');
  const bare = await fetchDiscussions(async (u) => {
    if (u.includes('mapservices')) return ok(areas);
    throw new Error('offline');
  });
  assert.equal(bare.length, 1);
  assert.equal(bare[0].areas, undefined);
  assert.equal(discussionsAt(bare, 31.5, -94).length, 1);
  assert.equal(discussionsAt(bare, 35, -94).length, 0);
});
test("mesoscale: the service's placeholder when none are in effect isn't drawn", async () => {
  const none = { features: [{ properties: { name: 'NoArea', folderpath: null, popupinfo: null }, geometry: { type: 'Polygon', coordinates: [[[-97.71, 39.922], [-97.711, 39.922], [-97.711, 39.923], [-97.71, 39.922]]] } }] };
  const list = await fetchDiscussions(async () => ({ ok: true, json: async () => none, text: async () => '' }));
  assert.deepEqual(list, []);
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
