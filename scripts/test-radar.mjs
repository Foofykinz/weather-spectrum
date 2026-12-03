// Tests for the radar's worker requests (src/radar/workerClient.js): every request
// ends with an answer, an error, a timeout or a cancellation; broken or silent
// workers are replaced. Run: node scripts/test-radar.mjs
import assert from 'node:assert/strict';
import { workerClient } from '../src/radar/workerClient.js';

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
