// Tests for Tornado replay's data (src/studio/tornado): which warnings, reports and scans belong
// to an event. The warnings are the real NWS products of December 5-6, 2026 (the Outbreak Replay
// fixture), the path the Siloam Springs event's (src/seo/eventPaths.js).
// Run: node scripts/test-tornado.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { lifeOf } from '../src/studio/outbreak/vtec.js';
import { uniqueLives } from '../src/studio/outbreak/lifecycle.js';
import { EVENT_PATHS, pathBox } from '../src/seo/eventPaths.js';
import { createReplay } from '../src/studio/outbreak/replay.js';
import { tornadoDocument, tornadoComposition, TORNADO_PRESETS, TORNADO_SHAPES, presetsFor, kickerOf, MAX_FACTS } from '../src/studio/tornado/document.js';
import { SIZES } from '../src/studio/composition/document.js';
import { madeOf, rebind } from '../src/studio/outbreak/relayout.js';
import { replayDocument } from '../src/studio/outbreak/document.js';
import { insideRing, windowOf, pathLives, pathReports, boxOfPath, scansInWindow, scanAt, LEVEL3_FROM } from '../src/studio/tornado/select.js';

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
const FIX = JSON.parse(readFileSync(new URL('./fixtures/outbreak-2026-12-05.json', import.meta.url)));
const ALL = uniqueLives(
  Object.keys(FIX.records).map((id) => {
    const [wfo, etn] = id.split('-');
    return lifeOf(FIX.records[id], { wfo, phen: 'TO', sig: 'W', etn: +etn });
  }),
);
const SILOAM = EVENT_PATHS['siloam-springs-tornado-2026'];
const Z = (s) => Date.parse(s);

test('every event has a window (start before end, UTC) and at least two path points', () => {
  for (const [slug, p] of Object.entries(EVENT_PATHS)) {
    const w = windowOf(p);
    assert.ok(Number.isFinite(w.start) && w.end > w.start, slug);
    assert.ok(p.points.length >= 2 && p.points.every(([lat, lon]) => lat > 17 && lat < 50 && lon < -65 && lon > -125), slug);
  }
  assert.deepEqual(windowOf(SILOAM), { start: Z('2026-12-06T06:20:00Z'), end: Z('2026-12-06T06:40:00Z') });
  assert.deepEqual(pathBox('siloam-springs-tornado-2026'), boxOfPath(SILOAM));
});
test('point in polygon', () => {
  const sq = [[0, 0], [2, 0], [2, 2], [0, 2], [0, 0]];
  assert.ok(insideRing([1, 1], sq));
  assert.ok(!insideRing([3, 1], sq));
});
test("Siloam Springs: TSA 72 covered the path; TSA 73 (another storm, to the southeast) and the day's others didn't", () => {
  const got = pathLives(ALL, SILOAM);
  assert.deepEqual(got.map((l) => l.etn), [72]);
  assert.match(got[0].office, /TSA$/);
});
test('a warning outside the window is not the event, even over the path', () => {
  const w72 = ALL.find((l) => l.etn === 72 && /TSA/.test(l.office));
  const late = { ...SILOAM, start: '2026-12-06T08:00Z', end: '2026-12-06T09:00Z' };
  assert.deepEqual(pathLives([w72], late), []);
});
test('reports: tornado reports in the window near the path only', () => {
  const r = (time, lat, lon, id = 'tornado') => ({ time: new Date(Z(time)), lat, lon, kind: { id } });
  const at = r('2026-12-06T06:26:00Z', 36.19, -94.54);
  const hail = r('2026-12-06T06:26:00Z', 36.19, -94.54, 'hail');
  const far = r('2026-12-06T06:30:00Z', 33, -89);
  const early = r('2026-12-06T05:00:00Z', 36.19, -94.54);
  assert.deepEqual(pathReports([at, hail, far, early], SILOAM), [at]);
});
test('scans: the window plus the one before it; the scan shown is the newest at or before the moment', () => {
  const s = [5, 1, 3, 9, 7].map((t) => ({ t }));
  const w = scansInWindow(s, { start: 4, end: 8 });
  assert.deepEqual(w.map((x) => x.t), [3, 5, 7]);
  assert.equal(scanAt(w, 2), null);
  assert.equal(scanAt(w, 3).t, 3);
  assert.equal(scanAt(w, 6.9).t, 5);
  assert.equal(scanAt(w, 100).t, 7);
});
test('Level III from April 2020, Level II before (as on the event pages)', () => {
  assert.equal(LEVEL3_FROM, '2020-04-01');
  assert.ok('2026-12-06' >= LEVEL3_FROM && '2013-05-20' < LEVEL3_FROM);
});

// ---------- The replay core with one radar (a stand-in source: the real one loads in the browser)
const fakeSite = (scans) => {
  const subs = new Set();
  return {
    site: { icao: 'KINX', name: 'Tulsa' },
    level3: true,
    status: (p) => (scans[p] ? 'ok' : 'loading'),
    ensure: async () => {},
    pick: (p, t) => scanAt(scans[p] || [], t),
    missing: () => [{ what: 'radar scan', key: 'x', product: 'ref' }],
    onChange: (fn) => (subs.add(fn), () => subs.delete(fn)),
    dispose: () => {},
  };
};
const siloamData = (site) => {
  const lives = pathLives(ALL, SILOAM);
  const { start, end } = windowOf(SILOAM);
  return {
    date: 'siloam-springs-tornado-2026',
    tornadoEvent: { place: 'Siloam Springs, Arkansas', dateText: 'December 6, 2026', rating: 'Not yet rated', sources: [{ label: 'NWS Tulsa tornado warning' }] },
    siteRadar: site,
    zone: 'America/Chicago',
    lives,
    event: { keys: lives.map((l) => l.key), box: boxOfPath(SILOAM, 0.35), start, end, left: [] },
    inEvent: lives.map((l) => l.key),
    counted: lives.map((l) => l.key),
    reports: [],
    scans: [],
    range: { start, end },
    missing: [],
  };
};
test('one radar: the scan at or before the moment, its product, a switch to CC at a moment, the scan words', () => {
  const ref = [{ t: Z('2026-12-06T06:20:00Z'), details: { id: 'r1' } }, { t: Z('2026-12-06T06:29:00Z'), details: { id: 'r2' } }];
  const cc = [{ t: Z('2026-12-06T06:30:30Z'), details: { id: 'c1' } }];
  const rp = createReplay(siloamData(fakeSite({ ref, cc })), {});
  const at = (iso) => rp.vOf(Z(iso));
  const el = { map: { view: null, replay: { product: 'ref', switch: { to: 'cc', at: Z('2026-12-06T06:30:00Z') } } } };
  assert.equal(rp.mapData(el, at('2026-12-06T06:25:00Z')).radar.details.id, 'r1');
  assert.equal(rp.mapData(el, at('2026-12-06T06:29:30Z')).radar.details.id, 'r2');
  assert.equal(rp.mapData(el, at('2026-12-06T06:30:10Z')).radar, null); // CC has no scan yet at 06:30:10: none shown, none invented
  assert.equal(rp.words('scan', 0), 'KINX: no scan yet');
  assert.equal(rp.mapData(el, at('2026-12-06T06:31:00Z')).radar.details.id, 'c1');
  assert.equal(rp.words('scan', 0), 'KINX correlation coefficient 12:30 AM CST');
  // Provenance names the site radar and the scan it couldn't read.
  const r = rp.provenance().sources.find((x) => x.id === 'radar');
  assert.equal(r.data, 'NOAA NEXRAD Level III, KINX');
  assert.equal(r.scansMissing, 1);
});
test('one radar: the credit names the radar and the facts sources, and the scan it could not read', () => {
  const rp = createReplay(siloamData(fakeSite({ ref: [] })), {});
  const c = rp.credit();
  assert.ok(c.includes('NOAA NEXRAD Level III, KINX (Tulsa)'), c);
  assert.match(c, /Facts: NWS Tulsa tornado warning/);
  assert.match(c, /1 radar scan missing from the archive/);
});
test("the event's words and the NWS's: place, date, rating; captions from the issuance and the confirmation", () => {
  const rp = createReplay(siloamData(fakeSite({ ref: [] })), {});
  assert.equal(rp.words('place', 0), 'Siloam Springs, Arkansas');
  assert.equal(rp.words('rating', 0), 'Not yet rated');
  // (Statements are timed when they were issued: the confirmation came out at 12:31, its text "At 1230 AM".)
  assert.equal(rp.firstObserved(), Z('2026-12-06T06:31:00Z'));
  assert.equal(rp.words('callout', rp.vOf(Z('2026-12-06T06:28:00Z')) + 0.2), 'Tornado warning issued over Siloam Springs · 12:28 AM CST');
  assert.equal(rp.words('callout', rp.vOf(Z('2026-12-06T06:31:00Z')) + 0.2), 'Tornado observed near Siloam Springs · 12:31 AM CST');
});
test('Outbreak Replay is unchanged: no issuance captions without one radar', () => {
  const d = siloamData(null);
  delete d.siteRadar;
  const rp = createReplay(d, {});
  assert.equal(rp.words('callout', rp.vOf(Z('2026-12-06T06:28:00Z')) + 0.2), '');
});

// ---------- The template
const INFO = {
  date: 'siloam-springs-tornado-2026',
  place: 'Siloam Springs, Arkansas',
  dateText: 'December 6, 2026',
  rating: 'Not yet rated',
  box: boxOfPath(SILOAM, 0.35),
  facts: [['Rating', 'Not yet rated (NWS damage survey not yet published)'], ['Tornado warning', '12:28 to 1:15 AM CST, NWS Tulsa'], ['Confirmed', '12:30 AM CST'], ['Storm report', '12:26 AM CST'], ['Storm motion', 'Northeast at 55 mph'], ['Warned counties', 'Delaware County, OK and Benton County, AR'], ['NWS office', 'Tulsa, Oklahoma']],
  switchAt: Z('2026-12-06T06:31:00Z'),
  dualPol: true,
};
test('the kicker is the rating as the event page gives it, never a guess', () => {
  assert.equal(kickerOf('EF5'), 'EF5 TORNADO');
  assert.equal(kickerOf('EF4 (estimated 195 mph)'), 'EF4 TORNADO');
  assert.equal(kickerOf('Not yet rated'), 'TORNADO · NOT YET RATED');
});
test('debris signature is offered only with dual-pol and a moment the NWS said a tornado was observed', () => {
  assert.ok(presetsFor(INFO).some((p) => p.id === 'debris'));
  assert.ok(!presetsFor({ ...INFO, dualPol: false }).some((p) => p.id === 'debris'));
  assert.ok(!presetsFor({ ...INFO, switchAt: null }).some((p) => p.id === 'debris'));
});
test('every preset in every shape: the same pieces (so a piece moves between shapes), all inside the frame', () => {
  for (const p of TORNADO_PRESETS) {
    const doc = tornadoDocument(p.id, '16x9', INFO);
    assert.deepEqual(Object.keys(doc.variants).sort(), ['1x1', '4x5', '9x16'], p.id);
    for (const f of TORNADO_SHAPES) {
      const [W, H] = SIZES[f];
      const c = tornadoComposition(p.id, [W, H], INFO);
      for (const e of c.elements) {
        const b = e.box;
        assert.ok(b.x >= -0.5 && b.y >= -0.5 && b.x + b.w <= W + 0.5 && b.y + b.h <= H + 0.5 && b.w > 0 && b.h > 0, `${p.id} ${f} ${e.name} ${JSON.stringify(b)}`);
      }
    }
  }
});
test("the maps: Cinematic one map of reflectivity; split reflectivity and velocity; debris switches to CC at the NWS's word; each shape frames every map", () => {
  const maps = (id) => tornadoDocument(id, '9x16', INFO).elements.filter((e) => e.type === 'map');
  assert.deepEqual(maps('cinematic').map((m) => m.map.replay.product), ['ref']);
  assert.deepEqual(maps('split').map((m) => m.map.replay.product), ['ref', 'vel']);
  assert.deepEqual(maps('debris')[0].map.replay.switch, { to: 'cc', at: Z('2026-12-06T06:31:00Z') });
  const d = tornadoDocument('split', '16x9', INFO);
  assert.equal(Object.keys(d.variants['9x16'].views).length, 2);
});
test("the facts are the event page's own (the first six), as plain editable text", () => {
  const d = tornadoDocument('cinematic', '16x9', INFO);
  const vals = d.elements.filter((e) => e.name.startsWith('Fact ') && !e.name.endsWith(': label')).map((e) => e.text);
  assert.deepEqual(vals, INFO.facts.slice(0, MAX_FACTS).map((f) => f[1]));
  assert.ok(d.elements.every((e) => e.type !== 'text' || !e.source || e.source.replay || e.source.brand));
  assert.equal(d.elements.find((e) => e.name === 'Title').text, 'Siloam Springs, Arkansas');
});
test("another event keeps your piece: the template's words follow (the place, the facts) where you haven't changed them", () => {
  const mark = (d) => ({ ...d, replayTemplate: { ...d.replayTemplate, name: d.name, made: madeOf(d) } });
  const a = mark(tornadoDocument('cinematic', '16x9', INFO));
  const mine = { ...a, elements: a.elements.map((e) => (e.name === 'Fact 2' ? { ...e, text: 'my words' } : e.name === 'Title' ? { ...e, box: { ...e.box, x: 300 } } : e)) };
  const moore = { ...INFO, date: 'moore-tornado-2013', place: 'Moore, Oklahoma', dateText: 'May 20, 2013', rating: 'EF5', facts: [['Rating', 'EF5'], ['On the ground', '2:56 to 3:35 PM CDT'], ['Path length', 'About 14 miles'], ['Maximum width', '1.1 miles'], ['Deaths', '24'], ['Injuries', '212']] };
  const r = rebind(mine, mark(tornadoDocument('cinematic', '16x9', moore)));
  const by = (n) => r.elements.find((e) => e.name === n);
  assert.equal(by('Title').text, 'Moore, Oklahoma');
  assert.equal(by('Title').box.x, 300);
  assert.equal(by('Fact 1').text, 'EF5');
  assert.equal(by('Fact 2').text, 'my words');
  assert.equal(r.replay.date, 'moore-tornado-2013');
});
test("an Outbreak Replay piece isn't rebound to a tornado replay (or the other way)", () => {
  const mark = (d) => ({ ...d, replayTemplate: { ...d.replayTemplate, name: d.name, made: madeOf(d) } });
  const o = mark(replayDocument('cinematic', '16x9', { date: '2026-12-05', title: 't', sub: 's', box: [-100, 30, -90, 37], counts: {} }));
  assert.equal(rebind(o, mark(tornadoDocument('cinematic', '16x9', INFO))), null);
});

// ---------- The site radar's lifecycle (production hardening, December 6, 2026)
const { createSiteRadar } = await import('../src/studio/tornado/siteRadar.js');
const atests = [];
const atest = (name, fn) => atests.push([name, fn]);
const SITE = { icao: 'KTLX', id: 'TLX' };
const WIN = { start: Date.UTC(2013, 4, 20, 19), end: Date.UTC(2013, 4, 20, 20) };
const KEYS = Array.from({ length: 12 }, (_, i) => `TLX_N0B_${WIN.start + i * 300e3}`);
const keyT = (k) => Number(k.split('_').pop());
const fakeIo = ({ list, read } = {}) => ({
  getProduct: () => ({ archive: { level3: () => ['N0B'], colors: null } }),
  listLevel3Before: list || (async () => KEYS),
  level3KeyTime: keyT,
  fetchLevel3Key: read || (async (k) => ({ validTime: new Date(keyT(k)), details: { k } })),
  listLevel2Before: async () => [],
  level2KeyTime: keyT,
  fetchLevel2Key: async () => {
    throw new Error('not used');
  },
});
const noWait = async () => {};
atest('a scan that fails once is tried again (not missing); one that fails twice is listed missing, never replaced', async () => {
  const tries = new Map();
  const io = fakeIo({
    read: async (k) => {
      const n = (tries.get(k) || 0) + 1;
      tries.set(k, n);
      if (k === KEYS[3] && n === 1) throw new Error('busy');
      if (k === KEYS[5]) throw new Error('unreadable');
      return { validTime: new Date(keyT(k)), details: { k } };
    },
  });
  const r = createSiteRadar({ site: SITE, level3: true, win: WIN, io, wait: noWait });
  const out = await r.ensure('ref');
  assert.equal(out.scans.length, 12 - 1);
  assert.ok(out.scans.some((s) => s.details.k === KEYS[3]), 'the brief failure recovered');
  assert.deepEqual(r.missing().map((m) => m.key), [KEYS[5]]);
  assert.equal(r.pick('ref', keyT(KEYS[5]) + 1).details.k, KEYS[4], 'the scan before stays, with its own time');
});
atest('dispose cancels the load (the listing is aborted), and nothing that lands afterwards is kept', async () => {
  let seen = null;
  let release;
  const io = fakeIo({ list: (site, code, end, count, signal) => ((seen = signal), new Promise((res) => (release = () => res(KEYS)))) });
  const r = createSiteRadar({ site: SITE, level3: true, win: WIN, io });
  let notified = 0;
  r.onChange(() => notified++);
  const job = r.ensure('ref');
  for (let i = 0; i < 20 && !release; i++) await new Promise((res) => setTimeout(res, 1));
  r.dispose();
  assert.equal(seen.aborted, true);
  release();
  await assert.rejects(job, (e) => e.name === 'AbortError');
  assert.deepEqual([r.scans('ref').length, notified, r.status('ref')], [0, 0, 'idle']);
  await assert.rejects(r.ensure('ref'), (e) => e.name === 'AbortError');
  assert.equal(r.pick('ref', WIN.end), null);
});
atest('a load that failed for a reason that may pass is loaded again when next asked for (after a short wait); "no scans" is not', async () => {
  let clock = 0;
  let down = true;
  let lists = 0;
  const io = fakeIo({
    list: async () => {
      lists++;
      if (down) throw new Error('network');
      return KEYS;
    },
  });
  const r = createSiteRadar({ site: SITE, level3: true, win: WIN, io, now: () => clock });
  await assert.rejects(r.ensure('ref'));
  assert.equal(r.status('ref'), 'error');
  down = false;
  r.pick('ref', WIN.end);
  await new Promise((res) => setTimeout(res, 5));
  assert.equal(lists, 1, 'not straight away');
  clock = 20000;
  r.pick('ref', WIN.end);
  await new Promise((res) => setTimeout(res, 5));
  assert.equal(r.status('ref'), 'ok');
  const none = createSiteRadar({ site: SITE, level3: true, win: WIN, io: fakeIo({ list: async () => [] }), now: () => clock });
  await assert.rejects(none.ensure('ref'), /No reflectivity scans/);
  clock = 99e9;
  none.pick('ref', WIN.end);
  await new Promise((res) => setTimeout(res, 5));
  assert.equal(none.status('ref'), 'error', 'no scans stays an answer, not a retry');
});
for (const [name, fn] of atests) {
  try {
    await fn();
    passed++;
  } catch (e) {
    failures.push([name, e]);
  }
}

for (const [name, e] of failures) console.log(`FAIL ${name}\n  ${e.message.split('\n').slice(0, 6).join('\n  ')}`);
console.log(`\n${passed} passed, ${failures.length} failed`);
process.exit(failures.length ? 1 : 0);
