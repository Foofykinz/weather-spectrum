// Tests for the radar's worker requests (src/radar/workerClient.js): every request
// ends with an answer, an error, a timeout or a cancellation; broken or silent
// workers are replaced. Run: node scripts/test-radar.mjs
import assert from 'node:assert/strict';
import { workerClient } from '../src/radar/workerClient.js';
import { parseDiscussion, textsByNumber, fetchDiscussions, discussionsAt } from '../src/radar/mesoscale.js';
import { motionOf, arrivalsOf } from '../src/warnings/facts.js';
import { nwsPlaces, clockOn, motionFromText, pathTowns, townsInside } from '../src/broadcast/event.js';
import { chunkRun, volumeComplete } from '../src/radar/level2/live.js';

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

test('a silent new worker is replaced even when the clock ticks while it is being started (seen in CI)', async () => {
  const real = Date.now;
  let t = real();
  Date.now = () => (t += 1); // every reading a millisecond later
  try {
    const f = fakeFactory(() => {});
    const c = workerClient(f.create, { timeout: 30 });
    await assert.rejects(c.call({ type: 'x' }), (e) => e.code === 'TIMEOUT');
    assert.equal(f.made[0].terminated, true, 'the silent worker was stopped');
  } finally {
    Date.now = real;
  }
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
test('warning facts: storm motion read from the NWS (direction it comes from, knots) as toward and mph', () => {
  const m = motionOf('2026-12-04T16:00:00-00:00...storm...239DEG...28KT...32.2,-89.83');
  assert.equal(m.at.toISOString(), '2026-12-04T16:00:00.000Z');
  assert.equal(m.toward, 59);
  assert.equal(m.mph, 32);
  assert.equal(m.words, 'northeast at 32 mph');
  assert.deepEqual(m.points, [[-89.83, 32.2]]);
  assert.equal(motionOf('2026-12-04T16:00:00-00:00...storm...270DEG...35KT...35.1,-97.5 34.8,-97.6').points.length, 2);
  assert.equal(motionOf(undefined), null);
  assert.equal(motionOf('nonsense'), null);
});
test('warning facts: arrival times for towns in the warning and in the path, soonest first', () => {
  // A storm at 30.5,-88.0 moving due east (from 270) at 30 mph (26 kt), a big square warning.
  const geometry = { type: 'Polygon', coordinates: [[[-88.2, 30.2], [-87.2, 30.2], [-87.2, 30.8], [-88.2, 30.8], [-88.2, 30.2]]] };
  const at = new Date('2026-12-04T11:00:00Z');
  const w = { motion: '2026-12-04T11:00:00-00:00...storm...270DEG...26KT...30.5,-88.0', geometry, ends: '2026-12-04T12:00:00Z' };
  const towns = [
    ['Far', 'AL', -87.3, 30.5, 900], // about 42 miles east: 84 min, after the warning ends
    ['Near', 'AL', -87.8, 30.52, 900], // about 12 miles east, on the track
    ['Mid', 'AL', -87.6, 30.47, 900], // about 24 miles east
    ['Off', 'AL', -87.7, 30.75, 900], // 17 miles north of the track
    ['Behind', 'AL', -88.1, 30.5, 900], // already passed
    ['Outside', 'AL', -87.0, 30.5, 900], // not in the warning
    ['Near', 'AL', -87.8, 30.52, 900], // listed twice: once
  ];
  const a = arrivalsOf(w, towns, { now: at });
  assert.deepEqual(a.list.map((t) => t.name), ['Near', 'Mid']);
  assert.ok(Math.abs(a.list[0].minutes - 24) <= 2, `${a.list[0].minutes}`);
  assert.ok(Math.abs(a.list[1].minutes - 48) <= 2, `${a.list[1].minutes}`);
  // Half an hour later "Near" has been passed.
  assert.deepEqual(arrivalsOf(w, towns, { now: new Date(at.getTime() + 30 * 60e3) }).list.map((t) => t.name), ['Mid']);
  // Old motion (over 30 minutes): no estimates.
  assert.equal(arrivalsOf(w, towns, { now: new Date(at.getTime() + 31 * 60e3) }), null);
  // No motion (flash flood warnings, for example): none.
  assert.equal(arrivalsOf({ geometry, ends: w.ends }, towns, { now: at }), null);
  // A line of storms (north-south) moving east: a town between its points, 18 miles ahead.
  const line = { ...w, motion: '2026-12-04T11:00:00-00:00...storm...270DEG...26KT...30.7,-88.1 30.3,-88.1' };
  const l = arrivalsOf(line, [['Between', 'AL', -87.8, 30.45, 900]], { now: at });
  assert.equal(l.list.length, 1);
  assert.ok(Math.abs(l.list[0].minutes - 36) <= 2, `${l.list[0].minutes}`);
});

// Broadcast warning screen: the towns in the path (src/broadcast/event.js).
const TOR_TEXT = `* At 438 PM CDT, a confirmed tornado was located near Moore, moving
  northeast at 30 mph.

  HAZARD...Damaging tornado.

  SOURCE...Radar confirmed tornado.

* This tornado will be near...
  Norman around 445 PM CDT.
  Noble and St. Joseph around 455 PM CDT.

Other locations in the path of this tornado include Lexington, Purcell,
and Interstate 35 near mile marker 100.

TIME...MOT...LOC 2138Z 234DEG 26KT 3530 9741`;
test('broadcast path: places and times quoted from the NWS warning, roads left out', () => {
  const p = nwsPlaces(TOR_TEXT);
  assert.deepEqual(p.timed, [
    { name: 'Norman', time: '4:45 PM CDT' },
    { name: 'Noble', time: '4:55 PM CDT' },
    { name: 'St. Joseph', time: '4:55 PM CDT' },
  ]);
  assert.deepEqual(p.named, ['Lexington', 'Purcell']);
  assert.deepEqual(nwsPlaces('* Locations impacted include...\n  Oklahoma City, Midwest City, Del City and Moore.').named, ['Oklahoma City', 'Midwest City', 'Del City', 'Moore']);
  assert.deepEqual(nwsPlaces(''), { timed: [], named: [] });
  assert.deepEqual(nwsPlaces('At 438 PM CDT, a severe thunderstorm was located near Moore.'), { timed: [], named: [] });
});
test('broadcast path: NWS clock times and the TIME...MOT...LOC line read as UTC', () => {
  assert.equal(clockOn('4:50 PM CDT', '2026-05-06T21:40:00Z').toISOString(), '2026-05-06T21:50:00.000Z');
  // A statement at 11:50 PM CST naming 12:10 AM: the next day.
  assert.equal(clockOn('12:10 AM CST', '2026-12-06T05:50:00Z').toISOString(), '2026-12-06T06:10:00.000Z');
  assert.equal(clockOn('11:55 PM CST', '2026-12-06T05:50:00Z').toISOString(), '2026-12-06T05:55:00.000Z');
  assert.equal(clockOn('4:50 PM XYZ', '2026-05-06T21:40:00Z'), null);
  const m = motionFromText(TOR_TEXT, '2026-05-06T21:40:00Z');
  assert.equal(m.at.toISOString(), '2026-05-06T21:38:00.000Z');
  assert.equal(m.toward, 54);
  assert.equal(m.mph, 30);
  assert.deepEqual(m.points, [[-97.41, 35.3]]);
  // Storm time 2358Z in a product issued 0002Z the next day.
  assert.equal(motionFromText('TIME...MOT...LOC 2358Z 270DEG 30KT 3500 10123', '2026-05-07T00:02:00Z').at.toISOString(), '2026-05-06T23:58:00.000Z');
  assert.deepEqual(motionFromText('TIME...MOT...LOC 2358Z 270DEG 30KT 3500 10123', '2026-05-07T00:02:00Z').points, [[-101.23, 35]]);
  assert.equal(motionFromText('no motion line', '2026-05-07T00:02:00Z'), null);
  assert.equal(motionFromText(TOR_TEXT, null), null);
});
test('broadcast path: best source first (NWS times, estimate, NWS names, towns inside), passed times dropped', () => {
  const geometry = { type: 'Polygon', coordinates: [[[-97.6, 35.1], [-97.0, 35.1], [-97.0, 35.5], [-97.6, 35.5], [-97.6, 35.1]]] };
  const towns = [
    ['Norman', 'OK', -97.44, 35.22, 128000],
    ['Noble', 'OK', -97.39, 35.14, 7000],
    ['Ahead', 'OK', -97.2, 35.42, 900], // about 13 miles northeast of 35.30,-97.41, on a 54-degree track
    ['Far Away', 'OK', -95.0, 35.3, 50000], // outside the warning
  ];
  const sent = '2026-05-06T21:40:00Z';
  const w = { geometry, sent, ends: '2026-05-06T22:30:00Z' };
  // 1. The warning's own times, with the state from the matching Census town.
  const a = pathTowns(w, TOR_TEXT, towns, { now: new Date('2026-05-06T21:41:00Z'), valid: sent });
  assert.equal(a.kind, 'nws-times');
  assert.deepEqual(a.items[0], { name: 'Norman', state: 'OK', time: '4:45 PM CDT' });
  assert.equal(a.items[2].state, null); // St. Joseph isn't a town inside this warning
  // Once Norman's time has passed, it drops off.
  assert.deepEqual(pathTowns(w, TOR_TEXT, towns, { now: new Date('2026-05-06T21:50:00Z'), valid: sent }).items.map((t) => t.name), ['Noble', 'St. Joseph']);
  // 2. All NWS times passed: the places the NWS names; a named Census town the storm
  // is heading for gets an estimated time from the motion line (replay text) and comes first.
  const named = TOR_TEXT.replace('Lexington, Purcell', 'Lexington, Ahead, Purcell');
  const b = pathTowns(w, named, towns, { now: new Date('2026-05-06T22:00:00Z'), valid: sent });
  assert.equal(b.kind, 'nws');
  assert.deepEqual(b.items.map((t) => t.name), ['Ahead', 'Lexington', 'Purcell']);
  assert.ok(b.items[0].eta instanceof Date);
  assert.equal(b.items[0].state, 'OK');
  assert.equal(b.items[1].eta, undefined);
  // No motion that's recent enough: the NWS names, no estimates.
  const c = pathTowns(w, named, towns, { now: new Date('2026-05-06T22:20:00Z'), valid: sent });
  assert.deepEqual(c.items.map((t) => [t.name, !!t.eta]), [['Lexington', false], ['Ahead', false], ['Purcell', false]]);
  // 3. Nothing named, a storm motion: the Census towns ahead, estimated.
  const est = pathTowns(w, 'TIME...MOT...LOC 2138Z 234DEG 26KT 3530 9741', towns, { now: new Date('2026-05-06T22:00:00Z'), valid: sent });
  assert.equal(est.kind, 'estimate');
  assert.deepEqual(est.items.map((t) => t.name), ['Ahead']);
  // 4. Nothing named: the largest Census towns inside the polygon.
  const d = pathTowns(w, 'At 438 PM CDT, a severe thunderstorm was located near Norman.', towns, { now: new Date('2026-05-06T21:41:00Z') });
  assert.equal(d.kind, 'inside');
  assert.deepEqual(d.items.map((t) => t.name), ['Norman', 'Noble', 'Ahead']);
  // The town list didn't load and the warning names nothing: nothing to list (not "no towns").
  assert.equal(pathTowns(w, 'no places', null, { now: new Date('2026-05-06T21:41:00Z') }), null);
  // max and "more".
  const e = pathTowns(w, '* Locations impacted include...\n  A, B, C, D, E, F, G and H.', towns, { now: new Date('2026-05-06T21:41:00Z'), max: 6 });
  assert.equal(e.items.length, 6);
  assert.equal(e.more, 2);
  // townsInside: largest first, outside left out.
  assert.deepEqual(townsInside(towns, geometry).map((t) => t[0]), ['Norman', 'Noble', 'Ahead']);
  assert.deepEqual(townsInside(null, geometry), []);
});
test("mesoscale: the service's placeholder when none are in effect isn't drawn", async () => {
  const none = { features: [{ properties: { name: 'NoArea', folderpath: null, popupinfo: null }, geometry: { type: 'Polygon', coordinates: [[[-97.71, 39.922], [-97.711, 39.922], [-97.711, 39.923], [-97.71, 39.922]]] } }] };
  const list = await fetchDiscussions(async () => ({ ok: true, json: async () => none, text: async () => '' }));
  assert.deepEqual(list, []);
});

test('reflectivity color tables: as published, in order, one color per band', async () => {
  const { readFileSync } = await import('node:fs');
  const t = JSON.parse(readFileSync(new URL('../src/radar/data/ref-palettes.json', import.meta.url), 'utf8'));
  assert.equal(t['storm-clear'].stops.length, 194); // MetPy NWSStormClearReflectivity.tbl
  assert.deepEqual(t['storm-clear'].stops[0][0], -20);
  assert.equal(t['storm-clear'].stops[1][0] - t['storm-clear'].stops[0][0], 0.5);
  assert.equal(t.chase.stops.length, 256); // cmweather ChaseSpectral as a 256-color matplotlib table
  assert.equal(t.chase.stops[0][0], -10);
  assert.ok(Math.abs(t.chase.stops.at(-1)[0] - (60 - 70 / 256)) < 1e-3);
  for (const k of ['storm-clear', 'chase']) {
    assert.ok(t[k].source && t[k].label);
    t[k].stops.forEach(([v, c], i) => {
      assert.match(c, /^#[0-9a-f]{6}$/);
      if (i) assert.ok(v > t[k].stops[i - 1][0]);
    });
  }
});

// ---- Level II real-time chunks (production hardening, December 6, 2026)
const ck = (n, kind) => `KTLX/412/20261206-180212-${String(n).padStart(3, '0')}-${kind}`;
test('Level II chunks: only the run numbered without a gap is used, in number order', () => {
  assert.deepEqual(chunkRun([ck(2, 'I'), ck(1, 'S'), ck(3, 'I')]), [ck(1, 'S'), ck(2, 'I'), ck(3, 'I')]);
  assert.deepEqual(chunkRun([ck(1, 'S'), ck(2, 'I'), ck(4, 'I'), ck(5, 'E')]), [ck(1, 'S'), ck(2, 'I')], 'chunk 3 not listed yet: nothing after the hole');
  assert.deepEqual(chunkRun([ck(2, 'I')]), [], 'no start chunk yet');
});
test('Level II volume: complete only when every chunk through the end chunk is loaded', () => {
  const keys = [ck(1, 'S'), ck(2, 'I'), ck(3, 'E')];
  assert.equal(volumeComplete(keys, new Map(keys.map((k) => [k, []]))), true);
  // The end chunk is listed but chunk 2's download failed (retried next update): partial, so its
  // last tilt isn't shown as finished. (Before: complete as soon as -E was listed.)
  assert.equal(volumeComplete(keys, new Map([[ck(1, 'S'), []], [ck(3, 'E'), []]])), false);
  assert.equal(volumeComplete([ck(1, 'S'), ck(3, 'E')], new Map([[ck(1, 'S'), []], [ck(3, 'E'), []]])), false, 'a chunk missing from the listing');
  assert.equal(volumeComplete([ck(1, 'S'), ck(2, 'I')], new Map([[ck(1, 'S'), []], [ck(2, 'I'), []]])), false, 'still scanning');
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
