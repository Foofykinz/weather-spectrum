// Tests for Outbreak Replay's data (src/studio/outbreak): reading NWS warning products into each
// warning's life, the warnings in effect over time, the statistics (each warning counted once), the
// event found from the data, and video time <-> event time. The December 5, 2026 numbers were
// checked by hand against the products (docs/outbreak-replay-progress.md).
// Run: node scripts/test-outbreak.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { vtecTime, readPolygon, readMotion, readTags, readProduct, lifeOf, keyOf, ugcStates, legacyOf, sameWarning, resolveKey } from '../src/studio/outbreak/vtec.js';
import { stepAt, stateAt, statsAt, activeCount, uniqueLives, clusters, eventOf, transitions, stormChain, overlaps } from '../src/studio/outbreak/lifecycle.js';
import { plan, at, videoAt, lengthOf, minutesPerSecond } from '../src/studio/outbreak/clock.js';
import { missingScans, issuanceLife, pool, wallToUtc, frameRange, frameKey, loadFrame, focusStorm, loadEvent, getJson, migrateKeys } from '../src/studio/outbreak/archive.js';
import { createReplay, stormPlace, stateOfUgc } from '../src/studio/outbreak/replay.js';
import { frameDocument, frameComposition, FRAME_PRESETS, FRAME_SHAPES } from '../src/studio/outbreak/frameDocument.js';
import { binsOf, statesOf as statesCounted, rampColor, TIME_RAMP } from '../src/studio/outbreak/draw.js';
import { zoneForStates } from '../src/studio/zones.js';
import { madeOf, rebind } from '../src/studio/outbreak/relayout.js';
import { newElement } from '../src/studio/composition/document.js';
import { scanFor, zoomFor, tilesFor, tileUrl, tileWorld, createRadar } from '../src/studio/outbreak/radar.js';
import { warningFrame, footprintPolys, kindOf, WARNING_LOOK } from '../src/studio/outbreak/draw.js';
import { replayDocument, replayComposition, REPLAY_PRESETS, REPLAY_SHAPES, viewFor, retime, withPresetReplay, withoutPresetReplay } from '../src/studio/outbreak/document.js';
import { SIZES } from '../src/studio/composition/document.js';
import { createCamera, highlights } from '../src/studio/outbreak/camera.js';

let passed = 0;
const failures = [];
const asyncTests = [];
const test = (name, fn) => {
  try {
    fn();
    passed++;
  } catch (e) {
    failures.push([name, e]);
  }
};
const atest = (name, fn) => asyncTests.push([name, fn]);

const FIX = JSON.parse(readFileSync(new URL('./fixtures/outbreak-2026-12-05.json', import.meta.url)));
const rec = (id) => FIX.records[id];
const lifeFor = (id) => {
  const [wfo, etn] = id.split('-');
  return lifeOf(rec(id), { wfo, phen: 'TO', sig: 'W', etn: +etn });
};
const ALL = uniqueLives(Object.keys(FIX.records).map(lifeFor));
const Z = (s) => Date.parse(s);
const hm = (ms) => new Date(ms).toISOString().slice(11, 16);

// ---------- Reading products
test('VTEC times: 261206T1015Z is UTC; 000000T0000Z means unchanged', () => {
  assert.equal(vtecTime('261206T1015Z'), Z('2026-12-06T10:15:00Z'));
  assert.equal(vtecTime('000000T0000Z'), null);
});
test('LAT...LON over several lines, west longitudes, closed; five-digit longitudes past 100W', () => {
  const p = readPolygon('LAT...LON 3298 9026 3286 9015 3269 9044\n      3273 9055 3301 10147\nTIME...MOT...LOC');
  assert.deepEqual(p[0], [-90.26, 32.98]);
  assert.deepEqual(p[4], [-101.47, 33.01]);
  assert.deepEqual(p[p.length - 1], p[0]);
});
test('TIME...MOT...LOC: time, direction moving from, speed, position', () => {
  assert.deepEqual(readMotion('TIME...MOT...LOC 0930Z 230DEG 35KT 3281 9051 \n'), { at: '0930', from: 230, kt: 35, points: [[-90.51, 32.81]] });
});
test('tags as written: TORNADO...OBSERVED, TORNADO DAMAGE THREAT...CATASTROPHIC; none when absent', () => {
  assert.deepEqual(readTags('TORNADO...OBSERVED\nTORNADO DAMAGE THREAT...CATASTROPHIC\n'), { tornado: 'OBSERVED', damage: 'CATASTROPHIC' });
  assert.deepEqual(readTags('MAX HAIL SIZE...1.00 IN'), { tornado: null, damage: null });
});
test('a partial cancellation is two segments for one warning: CAN and CON', () => {
  const s = readProduct(rec('JAN-54').svs.find((x) => x.product_id === '202612060931-KJAN-WWUS54-SVSJAN').text);
  assert.deepEqual(s.map((x) => [x.key, x.action]), [['KJAN.TO.W.0054', 'CAN'], ['KJAN.TO.W.0054', 'CON']]);
  assert.equal(s[1].tornado, 'RADAR INDICATED');
});

// ---------- Lives
test('OUN 109 (Ada): issued PDS, observed at 01:15Z, back to radar indicated without the PDS tag at 01:28Z, expired 01:44Z', () => {
  const l = lifeFor('OUN-109');
  assert.equal(l.key, 'KOUN.TO.W.0109.2026', 'canonical: with the year of issuance');
  assert.equal(l.legacyKey, 'KOUN.TO.W.0109');
  assert.deepEqual(l.steps.map((s) => [hm(s.at), s.kind, s.tornado, s.damage]), [
    ['01:07', 'issued', 'RADAR INDICATED', 'CONSIDERABLE'],
    ['01:15', 'continued', 'OBSERVED', 'CONSIDERABLE'],
    ['01:28', 'continued', 'RADAR INDICATED', null],
    ['01:44', 'expired', 'RADAR INDICATED', null],
  ]);
  assert.equal(l.ends, Z('2026-12-06T01:45:00Z'));
});
test('JAN 54: the partial cancellation keeps the warning going with the CON polygon', () => {
  const l = lifeFor('JAN-54');
  const part = l.steps.find((s) => s.kind === 'cancelled-part');
  assert.ok(part && part.polygon.length > 3);
  assert.equal(stepAt(l, part.at + 60e3), part);
});
test('LZK 40: a correction (RRA) stands for its product', () => {
  const l = lifeFor('LZK-40');
  assert.ok(l.steps.some((s) => /-RRA$/.test(s.product)));
});
test('a correction replaces the product it corrects (same product, later suffix)', () => {
  const r = rec('OUN-109');
  const first = r.svs[0];
  const wrong = { ...first, text: first.text.replace('TORNADO...OBSERVED', 'TORNADO...RADAR INDICATED') };
  const l = lifeOf({ report: r.report, svs: [wrong, { ...first, product_id: `${first.product_id}-RRA` }, ...r.svs.slice(1)] }, 'KOUN.TO.W.0109');
  assert.equal(l.steps[1].tornado, 'OBSERVED');
  assert.equal(l.steps.length, 4);
});
test('FFC 35: an expiry ends the warning at its end time', () => {
  const l = lifeFor('FFC-35');
  assert.equal(l.steps[l.steps.length - 1].kind, 'expired');
  assert.equal(l.ends, Z('2026-12-05T11:15:00Z'));
  assert.equal(stepAt(l, Z('2026-12-05T11:15:00Z')), null);
});
test('a cancellation ends it at the statement time', () => {
  const l = ALL.find((x) => x.steps.some((s) => s.kind === 'cancelled'));
  const c = l.steps.find((s) => s.kind === 'cancelled');
  assert.equal(l.ends, c.at);
  assert.equal(stepAt(l, c.at), null);
  assert.ok(stepAt(l, c.at - 1));
});
test('every December 5 statement is read: 119 continuations (82 + 37 partial cancellations), 59 cancellations, 20 expiries', () => {
  const k = {};
  for (const l of ALL) for (const s of l.steps) k[s.kind] = (k[s.kind] || 0) + 1;
  assert.deepEqual(k, { issued: 78, continued: 82, 'cancelled-part': 37, cancelled: 22, expired: 20 });
});
test("each warning's end matches the archive's own end time, unless cancelled", () => {
  for (const [id, r] of Object.entries(FIX.records)) {
    const l = ALL.find((x) => x.key === lifeFor(id).key);
    if (l.steps.some((s) => s.kind === 'cancelled')) assert.ok(l.ends <= Z(r.utc_expire), id);
    else assert.equal(l.ends, Z(r.utc_expire), id);
  }
});

// ---------- Counting
test('December 5 (checked by hand): 78 tornado warnings; PDS 4 (OUN 106, 107, 109, SHV 80); observed 21; no emergencies', () => {
  const s = statsAt(ALL);
  assert.equal(s.issued, 78);
  assert.equal(s.pds, 4);
  assert.equal(s.observed, 21);
  assert.equal(s.emergencies, 0);
  const pds = ALL.filter((l) => l.steps.some((x) => x.damage === 'CONSIDERABLE')).map((l) => l.key).sort();
  assert.deepEqual(pds, ['KOUN.TO.W.0106.2026', 'KOUN.TO.W.0107.2026', 'KOUN.TO.W.0109.2026', 'KSHV.TO.W.0080.2026']);
});
test('a warning is counted once, however many statements and however often it is loaded', () => {
  const twice = uniqueLives([...ALL, ...Object.keys(FIX.records).map(lifeFor)]);
  assert.equal(twice.length, 78);
  assert.equal(statsAt(twice).issued, 78);
});
test('tags count as they happen: OUN 109 counts as observed from 01:15Z, not before', () => {
  const l = [lifeFor('OUN-109')];
  assert.equal(statsAt(l, Z('2026-12-06T01:14:00Z')).observed, 0);
  assert.equal(statsAt(l, Z('2026-12-06T01:15:00Z')).observed, 1);
  assert.equal(statsAt(l, Z('2026-12-06T01:30:00Z')).pds, 1, 'it stays counted after the tag is dropped');
});
test('in effect at each minute matches a count of each warning, and the peak is the most at once (12 at 00:13Z)', () => {
  let peak = 0;
  for (let t = Z('2026-12-05T10:00:00Z'); t <= Z('2026-12-06T11:00:00Z'); t += 60e3) {
    const brute = ALL.filter((l) => stepAt(l, t)).length;
    assert.equal(activeCount(ALL, t).now, brute, new Date(t).toISOString());
    assert.equal(stateAt(ALL, t).active.length, brute);
    peak = Math.max(peak, brute);
  }
  const s = statsAt(ALL);
  assert.equal(s.peak, peak);
  assert.equal(s.peak, 12);
  assert.equal(hm(s.peakAt), '00:13');
});
test('one ending and another starting the same minute are not counted together', () => {
  const a = { key: 'A', issued: 0, ends: 600e3, steps: [{ at: 0, kind: 'issued' }] };
  const b = { key: 'B', issued: 600e3, ends: 1200e3, steps: [{ at: 600e3, kind: 'issued' }] };
  assert.equal(statsAt([a, b]).peak, 1);
  assert.equal(transitions([a, b])[1].what, 'ended');
});
test('statistics before the first warning are zeros', () => {
  assert.deepEqual(statsAt(ALL, Z('2026-12-05T00:00:00Z')), { issued: 0, active: 0, peak: 0, peakAt: null, pds: 0, emergencies: 0, observed: 0 });
});

// ---------- The event, from the data
test('the event: 77 warnings in the southern Plains and lower Mississippi valley, 19:52Z Dec 5 to 10:30Z Dec 6; the Georgia morning warning left out and named', () => {
  const ev = eventOf(ALL);
  assert.equal(ev.lives.length, 77);
  assert.equal(new Date(ev.start).toISOString(), '2026-12-05T19:52:00.000Z');
  assert.equal(new Date(ev.end).toISOString(), '2026-12-06T10:30:00.000Z');
  assert.deepEqual(ev.left.map((g) => [g.lives.length, g.lives[0].office]), [[1, 'KFFC']]);
  assert.deepEqual(ev.box, [-101.47, 31.22, -90.15, 36.5]);
  const s = statsAt(ev.lives);
  assert.deepEqual([s.issued, s.pds, s.observed, s.emergencies, s.peak], [77, 4, 20, 0, 12]);
});
test('groups are found by place and time: far apart or hours apart are separate', () => {
  const mk = (key, lon, lat, t) => ({ key, issued: t, ends: t + 1800e3, steps: [{ at: t, polygon: [[lon, lat], [lon + 0.2, lat], [lon, lat + 0.2], [lon, lat]] }] });
  const g = clusters([mk('a', -97, 35, 0), mk('b', -96, 35, 600e3), mk('c', -84, 34, 0), mk('d', -97, 35, 10 * 3600e3)]);
  assert.deepEqual(g.map((x) => x.lives.map((l) => l.key).join('')), ['ab', 'c', 'd']);
});

// ---------- Video time <-> event time
const PB = { open: 3, replay: 30, close: 5, start: Z('2026-12-05T20:00:00Z'), end: Z('2026-12-06T10:00:00Z') };
test('the parts: opening, replay, closing; the clock stands at the start during the opening and at the end after', () => {
  assert.equal(lengthOf(PB), 38);
  assert.deepEqual([at(PB, 1).part, at(PB, 1).t], ['open', PB.start]);
  assert.equal(at(PB, 3).part, 'replay');
  assert.equal(at(PB, 3).t, PB.start);
  assert.deepEqual([at(PB, 34).part, at(PB, 34).t], ['close', PB.end]);
});
test('a steady replay: 14 hours in 30 seconds is 28 minutes a second, and halfway is halfway', () => {
  assert.ok(Math.abs(minutesPerSecond(PB) - 28) < 1e-9);
  assert.ok(Math.abs(at(PB, 18).t - (PB.start + 7 * 3600e3)) < 1);
});
test('a hold stands the clock still for its length, and the rest speeds up to keep the length', () => {
  const pb = { ...PB, holds: [{ at: Z('2026-12-06T01:15:00Z'), len: 4 }] };
  const v = videoAt(pb, Z('2026-12-06T01:15:00Z'));
  assert.equal(at(pb, v + 2).t, Z('2026-12-06T01:15:00Z'));
  assert.equal(at(pb, v + 2).hold, true);
  assert.ok(at(pb, v + 4.01).t > Z('2026-12-06T01:15:00Z'));
  assert.ok(Math.abs(at(pb, 32.999).t - PB.end) < 60e3);
  assert.ok(Math.abs(minutesPerSecond(pb) - 840 / 26) < 1e-9);
});
test('a slow passage runs at its rate relative to the rest', () => {
  const pb = { ...PB, slow: [{ from: Z('2026-12-06T00:00:00Z'), to: Z('2026-12-06T02:00:00Z'), rate: 0.25 }] };
  const a = videoAt(pb, Z('2026-12-06T00:00:00Z'));
  const b = videoAt(pb, Z('2026-12-06T02:00:00Z'));
  const c = videoAt(pb, Z('2026-12-06T04:00:00Z'));
  assert.ok(Math.abs((b - a) / (c - b) - 4) < 1e-6);
  assert.ok(Math.abs(videoAt(pb, PB.end) - 33) < 1e-6);
});
test('video time and event time are inverses through the replay', () => {
  const pb = { ...PB, holds: [{ at: Z('2026-12-06T00:13:00Z'), len: 3 }], slow: [{ from: Z('2026-12-06T01:00:00Z'), to: Z('2026-12-06T02:00:00Z'), rate: 0.5 }] };
  const p = plan(pb);
  for (let t = PB.start; t <= PB.end; t += 17 * 60e3) assert.ok(Math.abs(at(pb, videoAt(pb, t, p), p).t - t) < 1000, new Date(t).toISOString());
});
test('holds longer than half the replay are shortened in proportion', () => {
  const pb = { ...PB, holds: [{ at: PB.start + 3600e3, len: 20 }, { at: PB.start + 7200e3, len: 20 }] };
  const h = plan(pb).pieces.filter((x) => x.hold);
  assert.deepEqual(h.map((x) => x.v1 - x.v0), [7.5, 7.5]);
});

// ---------- Archive helpers
test('missing radar scans are listed, but not the last 15 minutes (not archived yet) or the future', () => {
  const s = Z('2026-12-06T09:00:00Z');
  const have = [s, s + 300e3, s + 900e3];
  assert.deepEqual(missingScans(have, s, s + 3600e3, { now: s + 1800e3 }).map(hm), ['09:10']);
});
test('a warning whose statements cannot be read is drawn from its issuance, marked and explained', () => {
  const l = issuanceLife({ wfo: 'OUN', phen: 'TO', sig: 'W', etn: 7, year: 2026, issued: 0, expires: 1800e3, polygon: [[0, 0], [1, 0], [0, 1], [0, 0]] });
  assert.equal(l.key, 'KOUN.TO.W.0007.2026');
  assert.equal(l.legacyKey, 'KOUN.TO.W.0007');
  assert.equal(l.partial, true);
  assert.equal(l.ends, 1800e3);
  assert.match(l.notes[0], /issuance only/);
});
atest('loading runs a few at a time and keeps the order', async () => {
  let running = 0;
  let most = 0;
  const out = await pool([5, 1, 4, 2, 3, 0], 2, async (x) => {
    running++;
    most = Math.max(most, running);
    await new Promise((r) => setTimeout(r, x * 3));
    running--;
    return x * 10;
  });
  assert.deepEqual(out, [50, 10, 40, 20, 30, 0]);
  assert.equal(most, 2);
});
test('keys are office.phenomenon.significance.number, and the year for the canonical key', () => {
  assert.equal(keyOf({ office: 'KSHV', phen: 'TO', sig: 'W', etn: 80 }), 'KSHV.TO.W.0080');
  assert.equal(keyOf({ office: 'KSHV', phen: 'TO', sig: 'W', etn: 80, year: 2026 }), 'KSHV.TO.W.0080.2026');
  assert.equal(legacyOf('KSHV.TO.W.0080.2026'), 'KSHV.TO.W.0080');
  assert.equal(legacyOf('KSHV.TO.W.0080'), 'KSHV.TO.W.0080');
});

// ---------- Canonical warning identity and VTEC edge cases (production hardening, December 2026).
// Synthetic products in the NWS format, for what December 5 doesn't have.
const product = (action, etn, b, e, { office = 'KOUN', phen = 'TO', poly = '3500 9700 3510 9690 3490 9680', tags = 'TORNADO...RADAR INDICATED', segs } = {}) =>
  (segs || [{ action, etn, b, e }]).map((s) => `OKC001-\n/O.${s.action}.${office}.${phen}.W.${String(s.etn).padStart(4, '0')}.${s.b}-${s.e}/\n\nLAT...LON ${poly}\n${tags}\n`).join('$\n') + '$\n';
const recOf = (issue, svs) => ({ report: { text: issue.text, valid: issue.valid, product_id: issue.id }, svs: svs.map((s) => ({ text: s.text, valid: s.valid, product_id: s.id })) });

test('New Year: event numbers start again, so the same number in two years is two warnings', () => {
  const a = lifeOf(recOf({ text: product('NEW', 1, '260101T0300Z', '260101T0345Z'), valid: '2026-01-01T03:00:00Z', id: 'a' }, []), 'KOUN.TO.W.0001');
  const b = lifeOf(recOf({ text: product('NEW', 1, '270101T0300Z', '270101T0345Z'), valid: '2027-01-01T03:00:00Z', id: 'b' }, []), 'KOUN.TO.W.0001');
  assert.equal(a.key, 'KOUN.TO.W.0001.2026');
  assert.equal(b.key, 'KOUN.TO.W.0001.2027');
  assert.equal(uniqueLives([a, b]).length, 2, 'not merged into one');
  assert.equal(resolveKey([a, b], 'KOUN.TO.W.0001'), null, 'a legacy key that could mean either is not guessed');
  assert.equal(resolveKey([a, b], 'KOUN.TO.W.0001.2027'), b);
});
test('New Year: a warning issued at 23:50Z on December 31 keeps its year after midnight', () => {
  const l = lifeOf(
    recOf({ text: product('NEW', 412, '261231T2350Z', '270101T0030Z'), valid: '2026-12-31T23:50:00Z', id: 'n' }, [
      { text: product('CON', 412, '000000T0000Z', '270101T0030Z'), valid: '2027-01-01T00:10:00Z', id: 's1' },
      { text: product('EXP', 412, '000000T0000Z', '270101T0030Z'), valid: '2027-01-01T00:30:00Z', id: 's2' },
    ]),
    'KOUN.TO.W.0412'
  );
  assert.equal(l.key, 'KOUN.TO.W.0412.2026');
  assert.equal(l.ends, Date.UTC(2027, 0, 1, 0, 30));
  assert.deepEqual(l.steps.map((s) => s.kind), ['issued', 'continued', 'expired']);
});
test("issuance text missing: the loader's year names it, not the first statement's (after midnight)", () => {
  const l = lifeOf(recOf({ text: '', valid: '2026-12-31T23:50:00Z', id: 'n' }, [{ text: product('CON', 412, '000000T0000Z', '270101T0030Z'), valid: '2027-01-01T00:10:00Z', id: 's1' }]), { wfo: 'OUN', phen: 'TO', sig: 'W', etn: 412, year: 2026 });
  assert.equal(l.key, 'KOUN.TO.W.0412.2026');
  assert.ok(l.notes.some((n) => /issuance product missing/.test(n)));
});
test('leap day: 280229T2330Z is February 29, 2028 (UTC)', () => {
  assert.equal(vtecTime('280229T2330Z'), Date.UTC(2028, 1, 29, 23, 30));
  assert.equal(new Date(vtecTime('280229T2330Z')).getUTCDate(), 29);
});
test('extension (EXT): the warning continues to its new end time', () => {
  const l = lifeOf(recOf({ text: product('NEW', 9, '260415T2000Z', '260415T2045Z'), valid: '2026-04-15T20:00:00Z', id: 'n' }, [{ text: product('EXT', 9, '000000T0000Z', '260415T2115Z'), valid: '2026-04-15T20:30:00Z', id: 'x' }]), 'KOUN.TO.W.0009');
  assert.equal(l.steps[1].kind, 'extended');
  assert.equal(l.ends, Date.UTC(2026, 3, 15, 21, 15));
});
test('upgrade (UPG): the warning ends at the statement, as upgraded', () => {
  const l = lifeOf(recOf({ text: product('NEW', 30, '260415T2000Z', '260415T2045Z', { phen: 'SV', tags: '' }), valid: '2026-04-15T20:00:00Z', id: 'n' }, [{ text: product('UPG', 30, '000000T0000Z', '260415T2045Z', { phen: 'SV', tags: '' }), valid: '2026-04-15T20:12:00Z', id: 'u' }]), 'KOUN.SV.W.0030');
  assert.equal(l.steps[1].kind, 'upgraded');
  assert.equal(l.ends, Date.UTC(2026, 3, 15, 20, 12));
  assert.equal(l.key, 'KOUN.SV.W.0030.2026');
});
test('time zones never enter: VTEC times are UTC on the night clocks change (DST ended November 1, 2026)', () => {
  // 07:30Z is 1:30 CST after the change (and was 1:30 CDT an hour before): the key and times are UTC either way.
  const l = lifeOf(recOf({ text: product('NEW', 77, '261101T0730Z', '261101T0815Z'), valid: '2026-11-01T07:30:00Z', id: 'n' }, []), 'KOUN.TO.W.0077');
  assert.equal(l.issued, Date.UTC(2026, 10, 1, 7, 30));
  assert.equal(l.ends, Date.UTC(2026, 10, 1, 8, 15));
});
test('sameWarning: a legacy key matches its canonical key; two years never match', () => {
  assert.equal(sameWarning('KOUN.TO.W.0109', 'KOUN.TO.W.0109.2026'), true);
  assert.equal(sameWarning('KOUN.TO.W.0109.2025', 'KOUN.TO.W.0109.2026'), false);
  assert.equal(sameWarning('', ''), true);
  assert.equal(sameWarning('', 'KOUN.TO.W.0109.2026'), false);
});
test('a project saved with a legacy storm key focuses the same storm (canonical key back)', () => {
  const ev = { date: '2026-12-05', lives: ALL, reports: [], scans: [], missing: [], range: { start: 0, end: 0 } };
  const k = ALL.find((l) => l.office.endsWith('TSA') && l.etn === 72);
  const a = focusStorm(ev, k.legacyKey);
  const b = focusStorm(ev, k.key);
  assert.equal(a.storm.key, k.key);
  assert.deepEqual(a.counted, b.counted);
});
test('a kept event from before canonical keys: every list naming a warning is migrated, once', () => {
  const lives = ALL.slice(0, 3).map((l) => ({ ...l, key: l.legacyKey }));
  delete lives[0].legacyKey;
  const ev = { lives, event: { keys: lives.map((l) => l.key) }, inEvent: lives.map((l) => l.key), counted: [lives[1].key], storm: { key: lives[1].key, keys: [lives[1].key] }, missing: [{ what: 'statements', key: lives[2].key }, { what: 'radar scan', at: 1 }] };
  migrateKeys(ev);
  const want = ALL.slice(0, 3).map((l) => l.key);
  assert.deepEqual(ev.lives.map((l) => l.key), want);
  assert.deepEqual(ev.event.keys, want);
  assert.deepEqual(ev.inEvent, want);
  assert.deepEqual(ev.counted, [want[1]]);
  assert.equal(ev.storm.key, want[1]);
  assert.equal(ev.missing[0].key, want[2]);
  assert.equal(ev.lives[0].legacyKey, ALL[0].legacyKey);
  const again = JSON.stringify(migrateKeys(ev));
  assert.equal(again, JSON.stringify(ev), 'already canonical: unchanged');
});

// ---------- Radar
const SCANS = [0, 300e3, 600e3, 1200e3]; // 15 minutes missing between 10 and 20
test('the scan shown at a time is the newest at or before it (never a later one); none before the first', () => {
  assert.equal(scanFor(SCANS, -1), null);
  assert.equal(scanFor(SCANS, 299e3).scan, 0);
  assert.equal(scanFor(SCANS, 300e3).scan, 300e3);
  assert.deepEqual(scanFor(SCANS, 1100e3), { scan: 600e3, age: 500e3, index: 2 });
});
test('radar tiles: the IEM archive address for the scan time, levels capped at 9', () => {
  assert.equal(tileUrl(Date.UTC(2026, 11, 6, 0, 15), { z: 7, x: 29, y: 51 }), 'https://mesonet.agron.iastate.edu/cache/tile.py/1.0.0/ridge::USCOMP-N0Q-202612060015/7/29/51.png');
  assert.equal(zoomFor(1e6), 9);
  assert.equal(zoomFor(120), 8);
  assert.equal(zoomFor(120, 2), 9);
});
test('the tiles cover the view exactly (their edges at or past each side)', () => {
  const cam = { cx: -97, cy: 36, k: 120 };
  const ts = tilesFor(cam, 1920, 1080, 8);
  const w = ts.map(tileWorld);
  const left = Math.min(...w.map((t) => t.wx));
  const right = Math.max(...w.map((t) => t.wx + t.size));
  assert.ok(left <= cam.cx - 960 / cam.k && right >= cam.cx + 960 / cam.k);
  assert.ok(ts.length > 20 && ts.length < 120, String(ts.length));
});
atest('the preview shows a whole earlier scan until the wanted one is all here; an export waits for the exact one', async () => {
  const gate = {};
  const fetcher = (u) => new Promise((res) => (gate[u] = () => res({ ok: true, blob: async () => ({ size: 1000, u }) })));
  const r = createRadar({ scans: SCANS, fetcher, decode: async (b) => ({ u: b.u, close() {} }), parallel: 64 });
  const cam = { cx: -97, cy: 36, k: 40 };
  const p0 = r.pick(0, cam, 400, 300);
  assert.equal(p0.shown, null);
  assert.equal(p0.loading, true);
  await new Promise((res) => setTimeout(res));
  for (const f of Object.values(gate)) f();
  await new Promise((res) => setTimeout(res, 10));
  assert.equal(r.pick(0, cam, 400, 300).shown, 0);
  // At 5 minutes: scan 0 shown (complete) while 300e3 loads; never a mix of the two.
  const p1 = r.pick(300e3, cam, 400, 300);
  assert.deepEqual([p1.want, p1.shown, p1.loading], [300e3, 0, true]);
  assert.ok(p1.list.length && p1.list.every((t) => t.url.includes('USCOMP-N0Q-197001010000/')), 'every tile of the one scan shown');
  const done = r.ensure(300e3, cam, 400, 300);
  await new Promise((res) => setTimeout(res));
  for (const f of Object.values(gate)) f();
  const e = await done;
  assert.equal(e.scan, 300e3);
  assert.equal(r.pick(300e3, cam, 400, 300).shown, 300e3);
});
// (Changed December 6, 2026, production hardening: an export frame's tiles are held until the frame
// is drawn, even past the count, so a frame needing more tiles than the count is never drawn with
// holes; the count holds again once the frame lets them go.)
atest('compressed tiles stay within their budget, oldest let go first; decoded ones within their count once a frame lets them go', async () => {
  const closed = [];
  const r = createRadar({ scans: [0], blobBudget: 5000, decoded: 3, fetcher: async (u) => ({ ok: true, blob: async () => ({ size: 1000, u }) }), decode: async (b) => ({ u: b.u, close() { closed.push(b.u); } }) });
  const e = await r.ensure(0, { cx: -97, cy: 36, k: 200 }, 1600, 1600);
  let st = r.stats();
  assert.ok(st.blobBytes <= 5000, JSON.stringify(st));
  assert.equal(e.missing, 0, 'every tile of the export frame is here to draw');
  assert.equal(st.bitmaps, e.list.length, 'held for the frame');
  r.release();
  st = r.stats();
  assert.ok(st.bitmaps <= 3, JSON.stringify(st));
  assert.equal(closed.length, e.list.length - st.bitmaps, 'the ones let go are closed');
});
atest('a tile that fails twice is drawn without and listed, not waited for forever', async () => {
  const r = createRadar({ scans: [0], fetcher: async () => ({ ok: false }), decode: async () => ({}) });
  const e = await r.ensure(0, { cx: -97, cy: 36, k: 40 }, 300, 300);
  assert.ok(e.missing > 0 && e.missing === e.list.length);
  assert.equal(r.failed().length, e.list.length);
});

// ---------- Archive requests (production hardening, December 6, 2026)
atest("IEM JSON: a 429 waits the server's Retry-After, a 5xx a growing randomized wait, a 404 isn't asked again", async () => {
  const waited = [];
  const wait = async (ms) => waited.push(ms);
  let n = 0;
  const seq = [new Response('', { status: 429, headers: { 'Retry-After': '2' } }), new Response('', { status: 502 }), new Response('{"ok":1}', { status: 200 })];
  const j = await getJson('https://x.test/a', { get: async () => seq[n++], wait, random: () => 1 });
  assert.deepEqual(j, { ok: 1 });
  assert.deepEqual(waited, [2000, 1200], 'Retry-After 2 s, then backoff for the second retry (600 * 2)');
  let asked = 0;
  await assert.rejects(getJson('https://x.test/b', { get: async () => (asked++, new Response('', { status: 404 })), wait }), /404/);
  assert.equal(asked, 1);
  asked = 0;
  await assert.rejects(getJson('https://x.test/c', { get: async () => (asked++, new Response('', { status: 503 })), wait }), /503/);
  assert.deepEqual([asked, waited.length], [3, 4], 'three tries, no wait after the last');
});
atest("IEM JSON: a network failure on every try names the archive that couldn't be reached (not only \"Failed to fetch\")", async () => {
  let asked = 0;
  const get = async () => {
    asked++;
    throw new TypeError('Failed to fetch');
  };
  await assert.rejects(getJson('https://mesonet.agron.iastate.edu/geojson/sbw.py', { get, wait: async () => {} }), (e) => /Iowa Environmental Mesonet archive \(mesonet\.agron\.iastate\.edu\) couldn't be reached after 3 tries/.test(e.message) && e.cause?.message === 'Failed to fetch');
  assert.equal(asked, 3);
});
atest('IEM JSON: a cancel during the wait between tries ends it at once', async () => {
  const c = new AbortController();
  const p = getJson('https://x.test/d', { get: async () => new Response('', { status: 503 }), signal: c.signal });
  setTimeout(() => c.abort(), 20);
  const t0 = Date.now();
  await assert.rejects(p, (e) => e.name === 'AbortError');
  assert.ok(Date.now() - t0 < 400);
});
atest('pool: once cancelled, nothing new starts and it rejects', async () => {
  const c = new AbortController();
  const started = [];
  const p = pool([1, 2, 3, 4, 5, 6], 2, async (x) => {
    started.push(x);
    if (x === 2) c.abort();
    await new Promise((res) => setTimeout(res, 5));
    return x;
  }, { signal: c.signal });
  await assert.rejects(p, (e) => e.name === 'AbortError');
  assert.deepEqual(started, [1, 2]);
});

// ---------- Radar tile lifecycle (production hardening, December 6, 2026)
const CAM = { cx: -97, cy: 36, k: 40 };
const tick = (ms = 0) => new Promise((res) => setTimeout(res, ms));
const png = (u) => ({ ok: true, status: 200, headers: new Map(), blob: async () => ({ size: 1000, u }) });
const bitmap = (b) => ({ u: b.u, closed: false, close() { this.closed = true; } });
const noWait = async () => {};
// The view's tiles, and one of them (the first) singled out as the bad one.
const VIEW = tilesFor(CAM, 300, 300, zoomFor(CAM.k)).map((t) => tileUrl(0, t));
const isBad = (u) => u === VIEW[0];
atest('a request that never answers (and ignores its signal) ends at its deadline and is counted missing, as a timeout', async () => {
  const r = createRadar({ scans: [0], fetcher: () => new Promise(() => {}), decode: async (b) => bitmap(b), timeout: 30, tries: 2, wait: noWait });
  const t0 = Date.now();
  const e = await r.ensure(0, CAM, 300, 300);
  assert.ok(Date.now() - t0 < 2000, 'settles');
  assert.equal(e.missing, e.list.length);
  assert.ok(e.failures.every((f) => f.kind === 'timeout'), JSON.stringify(e.failures[0]));
  assert.equal(r.stats().timeouts, e.list.length * 2, 'each try timed out');
});
atest('a body that stops half way ends at the deadline too', async () => {
  const r = createRadar({ scans: [0], fetcher: async () => ({ ok: true, status: 200, headers: new Map(), blob: () => new Promise(() => {}) }), decode: async (b) => bitmap(b), timeout: 30, tries: 1, wait: noWait });
  const e = await r.ensure(0, CAM, 300, 300);
  assert.ok(e.missing > 0 && e.failures.every((f) => f.kind === 'timeout'));
});
atest('an image that cannot be decoded is counted missing (not silently skipped), and the frame is still complete', async () => {
  const r = createRadar({ scans: [0], fetcher: async (u) => png(u), decode: async (b) => (isBad(b.u) ? Promise.reject(new Error('bad PNG')) : bitmap(b)), wait: noWait });
  const e = await r.ensure(0, CAM, 300, 300);
  const bad = e.list.filter((x) => isBad(x.url)).length;
  assert.ok(bad > 0, 'the test view has a bad tile');
  assert.equal(e.missing, bad);
  assert.ok(e.failures.every((f) => f.kind === 'decode'));
  assert.equal(r.stats().decodeFailures, bad);
  const p = r.pick(0, CAM, 300, 300);
  assert.deepEqual([p.shown, p.loading, p.gaps], [0, false, bad], 'the preview shows the scan, saying how many tiles it lacks');
});
atest('an empty body is not a tile: asked again, then missing', async () => {
  let n = 0;
  const r = createRadar({ scans: [0], fetcher: async () => (n++, { ok: true, status: 200, headers: new Map(), blob: async () => ({ size: 0 }) }), decode: async (b) => bitmap(b), tries: 2, wait: noWait });
  const e = await r.ensure(0, CAM, 300, 300);
  assert.equal(n, e.list.length * 2);
  assert.ok(e.failures.every((f) => f.kind === 'empty'));
});
atest("429 with Retry-After: every request pauses for the server's time, then the tile arrives", async () => {
  let first = true;
  const at = [];
  const r = createRadar({
    scans: [0],
    parallel: 1,
    fetcher: async (u) => {
      at.push(Date.now());
      if (first) {
        first = false;
        return { ok: false, status: 429, headers: new Map([['Retry-After', '0.15']]) };
      }
      return png(u);
    },
    decode: async (b) => bitmap(b),
  });
  const t0 = Date.now();
  const e = await r.ensure(0, CAM, 300, 300);
  assert.equal(e.missing, 0);
  assert.equal(r.stats().rateLimited, 1);
  assert.ok(at[1] - t0 >= 140, `waited ${at[1] - t0} ms`);
});
atest('Retry-After longer than is worth waiting: missing for now, not waited for', async () => {
  const r = createRadar({ scans: [0], fetcher: async () => ({ ok: false, status: 429, headers: new Map([['Retry-After', '3600']]) }), decode: async (b) => bitmap(b) });
  const t0 = Date.now();
  const e = await r.ensure(0, CAM, 300, 300);
  assert.ok(Date.now() - t0 < 1000 && e.missing === e.list.length);
});
atest('a temporary failure recovers after its cool-down; a 404 stays missing', async () => {
  let down = true;
  let asked404 = 0;
  const r = createRadar({
    scans: [0],
    cooldown: 40,
    fetcher: async (u) => {
      if (isBad(u)) return asked404++, { ok: false, status: 404, headers: new Map() };
      return down ? { ok: false, status: 502, headers: new Map() } : png(u);
    },
    decode: async (b) => bitmap(b),
    wait: noWait,
  });
  const e1 = await r.ensure(0, CAM, 300, 300);
  assert.equal(e1.missing, e1.list.length);
  const n404 = asked404;
  assert.equal(n404, 1, '404 asked once, not retried');
  down = false;
  assert.equal((await r.ensure(0, CAM, 300, 300)).missing, e1.list.length, 'within the cool-down: still missing, not asked');
  await tick(60);
  const e2 = await r.ensure(0, CAM, 300, 300);
  assert.equal(e2.missing, n404, 'the 502s recovered; the 404s did not');
  assert.ok(e2.failures.every((f) => f.status === 404));
  assert.equal(asked404, n404, 'a 404 is not asked again');
});
atest('dispose: waiting exports settle at once, in-flight requests are cancelled, and late answers are not kept', async () => {
  const gates = [];
  const signals = [];
  let decodes = 0;
  const r = createRadar({ scans: [0], parallel: 2, fetcher: (u, o) => (signals.push(o.signal), new Promise((res) => gates.push(() => res(png(u))))), decode: async (b) => (decodes++, bitmap(b)) });
  const pending = r.ensure(0, CAM, 300, 300);
  const pre = r.prefetch([{ t: 0, cam: { cx: -90, cy: 40, k: 40 }, w: 300, h: 300 }]);
  await tick();
  assert.equal(r.stats().running, 2);
  r.dispose();
  const e = await pending;
  await pre;
  assert.ok(e.missing > 0);
  assert.ok(signals.every((s) => s.aborted), 'in-flight requests aborted');
  for (const g of gates) g(); // the answers arrive late
  await tick(10);
  const st = r.stats();
  assert.deepEqual([st.blobs, st.bitmaps, decodes], [0, 0, 0], JSON.stringify(st));
  r.dispose(); // twice is harmless
  const after = await r.ensure(0, CAM, 300, 300);
  assert.equal(after.list.length, 0, 'nothing is started after dispose');
});
atest('a cancelled export stops waiting at once (the downloads go on for the preview)', async () => {
  const r = createRadar({ scans: [0], fetcher: () => new Promise(() => {}), decode: async (b) => bitmap(b), timeout: 60000 });
  const c = new AbortController();
  const p = r.ensure(0, CAM, 300, 300, 1, { signal: c.signal });
  await tick();
  c.abort();
  const e = await p;
  assert.ok(e.failures.every((f) => f.kind === 'cancelled'));
  r.dispose();
});
atest('a decode that lands after dispose is closed, never kept', async () => {
  let release;
  const bm = bitmap({ u: 'x' });
  const r = createRadar({ scans: [0], parallel: 1, fetcher: async (u) => png(u), decode: () => new Promise((res) => (release = () => res(bm))) });
  const p = r.ensure(0, { cx: -97, cy: 36, k: 2 }, 10, 10);
  for (let i = 0; i < 20 && !release; i++) await tick(1);
  r.dispose();
  release();
  await p;
  await tick();
  assert.equal(bm.closed, true);
});
atest('what the screen needs goes ahead of prefetching', async () => {
  const order = [];
  const gates = [];
  const r = createRadar({ scans: [0, 300e3], parallel: 1, fetcher: (u) => (order.push(u), new Promise((res) => gates.push(() => res(png(u))))), decode: async (b) => bitmap(b) });
  r.prefetch([{ t: 300e3, cam: CAM, w: 300, h: 300 }]);
  r.pick(0, CAM, 300, 300);
  for (let i = 0; i < 400; i++) {
    if (gates.length) gates.shift()();
    await tick();
  }
  assert.ok(order[1].includes('197001010000/'), `the screen's scan second (after the one already running): ${order[1]}`);
  r.dispose();
});

// ---------- Drawing decisions
test('a new warning pulses for its first second of video, then is steady; an ended one fades out, then is gone', () => {
  const l = lifeFor('FFC-35');
  const vOf = (ms) => (ms - l.issued) / 60e3; // one event minute a video second
  const f0 = warningFrame([l], l.issued, 0.5, vOf)[0];
  assert.ok(f0.pulse > 0.4 && f0.pulse < 0.6 && f0.alpha === 1);
  assert.equal(warningFrame([l], l.issued + 5 * 60e3, 5, vOf)[0].pulse, null);
  const endV = vOf(l.ends);
  const fading = warningFrame([l], l.ends + 1, endV + WARNING_LOOK.fadeLen / 2, vOf)[0];
  assert.ok(fading.ended && fading.alpha > 0 && fading.alpha < 1);
  assert.equal(warningFrame([l], l.ends + 60e3, endV + 2, vOf).length, 0);
});
test('observed, PDS and emergency are told apart, the most serious drawn on top', () => {
  assert.equal(kindOf({ tornado: 'OBSERVED', damage: null }), 'observed');
  assert.equal(kindOf({ tornado: 'OBSERVED', damage: 'CONSIDERABLE' }), 'pds');
  assert.equal(kindOf({ damage: 'CATASTROPHIC' }), 'emergency');
  const t = Z('2026-12-06T01:20:00Z');
  const fr = warningFrame(ALL, t, 100, () => 0);
  assert.equal(fr[fr.length - 1].life.key, 'KOUN.TO.W.0109.2026');
  assert.equal(fr[fr.length - 1].kind, 'pds');
});
test("the footprint is every polygon a warning had by then (each statement's), nothing after", () => {
  const l = lifeFor('OUN-109');
  assert.equal(footprintPolys([l], Z('2026-12-06T01:20:00Z')).length, 2);
  assert.equal(footprintPolys([l], Z('2026-12-06T02:00:00Z')).length, l.steps.filter((s) => s.polygon).length);
  assert.equal(footprintPolys([l], Z('2026-12-06T01:00:00Z')).length, 0);
});

// ---------- Presets and shapes
const INFO = { date: '2026-12-05', title: 'December 5\u20136, 2026', sub: 'Oklahoma, Arkansas and Texas', box: [-101.47, 31.22, -90.15, 36.5], core: [-99, 32, -92, 36], counts: { pds: 4, observed: 20, emergencies: 0, reports: 10 } };
test('every preset is laid out for every shape as its own layout (the same pieces, placed for each)', () => {
  for (const p of REPLAY_PRESETS) {
    const doc = replayDocument(p.id, '16x9', INFO);
    assert.deepEqual(Object.keys(doc.variants).sort(), ['1x1', '4x5', '9x16'], p.id);
    for (const [f, v] of Object.entries(doc.variants)) {
      const [w, h] = SIZES[f];
      for (const e of doc.elements.filter((x) => x.type !== 'template')) {
        const b = v.boxes[e.id];
        assert.ok(b && b.x >= -1 && b.y >= -1 && b.x + b.w <= w + 1 && b.y + b.h <= h + 1, `${p.id} ${f} ${e.name}`);
      }
    }
  }
});
test("each shape frames the event for itself; the tall one frames where most warnings were", () => {
  const doc = replayDocument('vertical', '9x16', INFO);
  const map = doc.elements.find((e) => e.type === 'map');
  const v = map.map.view;
  assert.ok(v.w <= -99 && v.e >= -92, JSON.stringify(v));
  assert.ok(doc.variants['16x9'].views[map.id].w <= -101.47);
  const vw = viewFor([-100, 30, -90, 36], [1080, 1920]);
  assert.ok(Math.abs(((vw.e - vw.w) * Math.cos((33 * Math.PI) / 180)) / (vw.n - vw.s) - 1080 / 1920) < 0.01);
});
test('counts never shown for what the event never had (except in Detailed); words always bound, never typed', () => {
  const none = { ...INFO, counts: { pds: 0, observed: 0, emergencies: 0, reports: 0 } };
  const b = replayComposition('broadcast', [1920, 1080], none).elements.map((e) => e.source?.replay).filter(Boolean);
  assert.ok(!b.includes('pds') && !b.includes('observed'));
  const d = replayComposition('detailed', [1920, 1080], none).elements.map((e) => e.source?.replay).filter(Boolean);
  assert.ok(d.includes('pds') && d.includes('emergencies'));
  for (const p of REPLAY_PRESETS) for (const e of replayComposition(p.id, [1080, 1920], INFO).elements) if (/^Count/.test(e.name)) assert.ok(e.source?.replay && !e.text, e.name);
});
test('Raw: the radar and the tornado warnings only, the whole frame, in every shape; no words, reports, opening or closing', () => {
  for (const f of REPLAY_SHAPES) {
    const doc = replayDocument('raw', f, { ...INFO, playback: { open: 3, close: 6 } });
    const els = doc.elements.filter((e) => e.type !== 'template');
    assert.deepEqual(els.map((e) => e.type), ['map'], f);
    const [w, h] = SIZES[f];
    assert.deepEqual(els[0].box, { x: 0, y: 0, w, h });
    assert.equal(doc.replay.layers.reports, false);
    assert.equal(els[0].map.replay.camera.mode, f === '9x16' ? 'follow' : 'fixed', f);
    assert.equal(doc.replay.playback.open, 0);
    assert.equal(doc.replay.playback.close, 0);
  }
});
test('Warnings only: no radar, steady warnings on the terrain map, held in every shape; Raw stays off the site', () => {
  for (const f of REPLAY_SHAPES) {
    const doc = replayDocument('warnings', f, INFO);
    const els = doc.elements.filter((e) => e.type !== 'template');
    assert.deepEqual(els.map((e) => e.type), ['map'], f);
    assert.equal(els[0].map.basemap, 'terrain');
    assert.equal(els[0].map.replay.camera.mode, 'fixed', f);
    assert.deepEqual(doc.replay.layers, { radar: false, reports: false });
    assert.equal(doc.replay.look.warnings.pulse, 'none');
    assert.equal(doc.replay.playback.open + doc.replay.playback.close, 0);
  }
  assert.equal(replayDocument('raw', '16x9', INFO).elements.find((e) => e.type === 'map').map.basemap, 'plain');
  assert.ok(REPLAY_PRESETS.find((p) => p.id === 'raw').local && !REPLAY_PRESETS.find((p) => p.id === 'warnings').local);
});
test('leaving a bare preset puts its settings back; what you set yourself stays', () => {
  const bare = withPresetReplay('warnings', { playback: { open: 3, replay: 50, close: 6 }, layers: { reports: true }, look: { warnings: { pulse: 'ring', fadeLen: 2 } } });
  const back = withoutPresetReplay('warnings', bare);
  assert.deepEqual(back.layers, {});
  assert.deepEqual(back.look.warnings, { fadeLen: 2 });
  assert.equal(back.playback.open, 3);
  assert.equal(back.playback.replay, 50);
});
test('the opening and closing follow the timing: a longer replay moves the closing; no closing hides it', () => {
  const doc = replayDocument('cinematic', '16x9', INFO);
  const before = doc.replay.playback;
  const p1 = retime(doc.elements, before, { ...before, replay: 60 });
  const close = doc.elements.find((e) => e.name === 'Closing count');
  assert.equal(p1[close.id].time.from, before.open + 60);
  const p2 = retime(doc.elements, before, { ...before, close: 0 });
  assert.equal(p2[close.id].hidden, true);
  const count = doc.elements.find((e) => e.name.startsWith('Count:'));
  assert.equal(p2[count.id].time.to, null);
});
test('the replay is a video composition that keeps its settings and the layout it made', () => {
  const doc = replayDocument('cinematic', '4x5', INFO);
  assert.equal(doc.kind, 'video');
  assert.equal(doc.replay.date, '2026-12-05');
  assert.equal(doc.replayTemplate.ids.length, doc.elements.length - 1);
  assert.ok(doc.elements.some((e) => e.type === 'credit' && e.source?.replay));
});

// ---------- Cameras
const EV = eventOf(ALL);
const RPB = { open: 3, replay: 36, close: 6, start: EV.start, end: EV.end };
const RP = { lives: EV.lives, length: () => lengthOf(RPB), moment: (v) => at(RPB, v), vOf: (ms) => videoAt(RPB, ms) };
const OV = { w: -103, s: 29.5, e: -88.5, n: 38 };
const inView = (vw, [lon, lat]) => lon >= vw.w && lon <= vw.e && lat >= vw.s && lat <= vw.n;
test('the fixed camera is no camera (the map keeps its own view and keyframes)', () => assert.equal(createCamera(RP, { mode: 'fixed', overview: OV }), null));
for (const mode of ['follow', 'focus', 'tour'])
  test(`${mode}: the same moment always gives the same view, and it never jumps (each frame moves less than 2% of the width, zooms less than 3%)`, () => {
    const a = createCamera(RP, { mode, overview: OV, aspect: 16 / 9 });
    const b = createCamera(RP, { mode, overview: OV, aspect: 16 / 9 });
    let prev = null;
    for (let v = 0; v < lengthOf(RPB); v += 1 / 30) {
      const x = a(v);
      assert.deepEqual(x, b(v));
      if (prev) {
        const w = prev.e - prev.w;
        assert.ok(Math.abs((x.w + x.e) / 2 - (prev.w + prev.e) / 2) < w * 0.02, `${mode} at ${v.toFixed(2)}`);
        assert.ok(Math.abs(Math.log((x.e - x.w) / w)) < 0.03, `${mode} zoom at ${v.toFixed(2)}`);
      }
      prev = x;
    }
  });
test('the opening and the closing are on the overview', () => {
  const c = createCamera(RP, { mode: 'tour', overview: OV, aspect: 16 / 9 });
  for (const v of [0.2, lengthOf(RPB) - 0.2]) {
    const x = c(v);
    // (The map's own view, fitted to the shape: all of it shown, centered the same.)
    assert.ok(x.w <= OV.w + 0.01 && x.e >= OV.e - 0.01 && x.s <= OV.s + 0.01 && x.n >= OV.n - 0.01, JSON.stringify(x));
    assert.ok(Math.abs((x.w + x.e) / 2 - (OV.w + OV.e) / 2) < 0.05, JSON.stringify(x));
  }
});
test('the tour: highlights within an hour are one visit (Sulphur, Marlow and Ada together), framed while their warnings are in effect', () => {
  assert.deepEqual(highlights(EV.lives).map((h) => h.life.key), ['KOUN.TO.W.0106.2026', 'KOUN.TO.W.0107.2026', 'KOUN.TO.W.0109.2026', 'KSHV.TO.W.0080.2026']);
  const c = createCamera(RP, { mode: 'tour', overview: OV, aspect: 16 / 9 });
  const visit = c.highlights[0];
  assert.deepEqual(visit.lives.map((l) => l.key), ['KOUN.TO.W.0106.2026', 'KOUN.TO.W.0107.2026', 'KOUN.TO.W.0109.2026']);
  const mid = visit.v + 0.5;
  const x = c(mid);
  assert.ok(x.e - x.w < (OV.e - OV.w) / 1.8, 'closer than the overview');
  for (const l of visit.lives) {
    const p = l.steps[0].polygon;
    assert.ok(p.every((q) => inView(x, q)), l.key);
  }
  // Still in effect while it's framed: never a close look at warnings already over.
  assert.ok(visit.lives.some((l) => stepAt(l, RP.moment(mid).t)));
});
test('follow keeps the warnings in effect in view (their middles, nearly always)', () => {
  const c = createCamera(RP, { mode: 'follow', overview: OV, aspect: 9 / 16 });
  let n = 0;
  let inside = 0;
  for (let v = 3; v < 39; v += 0.5) {
    const t = RP.moment(v).t;
    const x = c(v);
    for (const l of EV.lives) {
      const st = stepAt(l, t);
      if (!st?.polygon) continue;
      const xs = st.polygon.map((q) => q[0]);
      const ys = st.polygon.map((q) => q[1]);
      n++;
      if (inView(x, [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2])) inside++;
    }
  }
  assert.ok(inside / n > 0.85, `${inside} of ${n}`);
});
test("places in the warnings' own words, per statement: OUN 109 near Ada, then near northwestern Ada when observed", () => {
  const l = lifeFor('OUN-109');
  assert.deepEqual(l.steps.map((x) => x.place), ['near Ada', 'near northwestern Ada', 'near Sasakwa', null]);
  assert.equal(Object.keys(FIX.records).map(lifeFor).filter((x) => !x.place).length, 0);
});


// ---------- A time frame of warnings (the still graphic)
test('wall-clock times in a zone, daylight saving included', () => {
  assert.equal(new Date(wallToUtc('2026-12-05', 'America/Chicago')).toISOString(), '2026-12-05T06:00:00.000Z');
  assert.equal(new Date(wallToUtc('2026-07-04T18:30', 'America/New_York')).toISOString(), '2026-07-04T22:30:00.000Z');
  assert.equal(new Date(wallToUtc('2026-03-08T12:00', 'America/Chicago')).toISOString(), '2026-03-08T17:00:00.000Z'); // CDT began 2 AM that day
  assert.equal(new Date(wallToUtc('2026-12-05T00:00', 'UTC')).toISOString(), '2026-12-05T00:00:00.000Z');
});
test('a day is its zone\'s midnight to midnight (25 hours when the clocks go back); a frame is up to 7 days', () => {
  const r = frameRange({ mode: 'day', day: '2026-12-05' }, 'America/Chicago');
  assert.equal(r.end - r.start, 24 * 3600e3);
  const fall = frameRange({ mode: 'day', day: '2026-11-01' }, 'America/Chicago');
  assert.equal(fall.end - fall.start, 25 * 3600e3);
  assert.ok(frameRange({ mode: 'range', from: '2026-12-05T18:00', to: '2026-12-05T12:00' }, 'UTC').error);
  assert.ok(frameRange({ mode: 'range', from: '2026-12-01T00:00', to: '2026-12-09T00:00' }, 'UTC').error);
  assert.ok(!frameRange({ mode: 'range', from: '2026-12-01T00:00', to: '2026-12-08T00:00' }, 'UTC').error);
  assert.notEqual(frameKey({ mode: 'day', day: '2026-12-05', zone: 'auto', state: '' }), frameKey({ mode: 'day', day: '2026-12-05', zone: 'auto', state: 'OK' }));
});
// loadFrame against the fixture (its records stand in for the archive).
const fixtureGet = async (url) => {
  const u = new URL(url);
  if (u.pathname.endsWith('/sbw.py')) {
    const features = Object.entries(FIX.records).map(([id]) => {
      const l = lifeFor(id);
      const [wfo, etn] = id.split('-');
      return { properties: { wfo, phenomena: 'TO', significance: 'W', status: 'NEW', eventid: +etn, year: 2026, issue: new Date(l.issued).toISOString(), expire_utc: new Date(l.steps[0].ends).toISOString() }, geometry: { type: 'Polygon', coordinates: [l.steps[0].polygon] } };
    });
    return new Response(JSON.stringify({ features }), { status: 200 });
  }
  if (u.pathname.endsWith('/vtec_event.py')) return new Response(JSON.stringify(FIX.records[`${u.searchParams.get('wfo')}-${u.searchParams.get('etn')}`]), { status: 200 });
  return new Response('{}', { status: 404 });
};
atest('December 5, 2026 (Central, midnight to midnight): every warning issued that day, counted once', async () => {
  const d = await loadFrame({ mode: 'day', day: '2026-12-05', zone: 'auto', state: '' }, { zoneOf: zoneForStates, get: fixtureGet, now: Z('2026-12-07T00:00Z') });
  assert.equal(d.zone, 'America/Chicago');
  assert.equal(new Date(d.frame.start).toISOString(), '2026-12-05T06:00:00.000Z');
  // The fixture's warnings issued from 06Z Dec 5 to 06Z Dec 6: FFC 35 (10:45Z) and the event's, up to 06Z.
  const want = ALL.filter((l) => l.issued >= Z('2026-12-05T06:00Z') && l.issued < Z('2026-12-06T06:00Z'));
  assert.equal(d.lives.length, want.length);
  assert.ok(d.lives.some((l) => l.key === 'KFFC.TO.W.0035.2026'));
  assert.equal(new Set(d.lives.map((l) => l.key)).size, d.lives.length);
  const r = createReplay(d, { layers: { radar: false, reports: false } });
  assert.equal(r.still, true);
  const pf = r.provenance();
  assert.deepEqual(pf.sources.map((x) => x.id), ['warnings'], 'a time frame draws no radar: none recorded');
  assert.equal(pf.sources[0].warnings.length, want.length);
  assert.equal(r.words('total', 0), String(want.length));
  assert.equal(r.words('frame', 0), 'Saturday, December 5, 2026, midnight to midnight CST');
  assert.equal(r.words('frameLine', 0), 'Saturday, midnight to midnight CST');
  assert.equal(r.words('pds', 0), String(statsAt(want, Infinity).pds));
  assert.equal(r.words('peak', 0), String(statsAt(want, Infinity).peak));
  assert.match(r.words('note', 0), /not the paths of tornadoes/);
  assert.match(r.credit(), /^Warnings: NWS tornado warnings issued in this time frame/);
  assert.doesNotMatch(r.credit(), /Radar/);
  // By hour: every warning in exactly one local hour; the busiest hour is the biggest bin.
  const { bins, per } = binsOf(r);
  assert.equal(per, 'hour');
  assert.equal(bins.length, 24);
  assert.equal(bins.reduce((a, b) => a + b.n, 0), want.length);
  const top = Math.max(...bins.map((b) => b.n));
  assert.match(r.words('busiest', 0), new RegExp(`^Busiest hour: .+ CST, ${top} warnings issued`));
  assert.equal(r.words('busiest', 0), `Busiest hour: 6 to 7 PM CST, ${top} warnings issued`);
  // By state: each warning in each state it covered.
  const st = statesCounted(r);
  assert.equal(st[0][0], 'OK');
  assert.ok(st.reduce((a, b) => a + b[1], 0) >= want.length);
  r.dispose();
});
atest('one state: only warnings that covered part of it; the zone follows it', async () => {
  const d = await loadFrame({ mode: 'day', day: '2026-12-05', zone: 'auto', state: 'GA' }, { zoneOf: zoneForStates, get: fixtureGet, now: Z('2026-12-07T00:00Z') });
  assert.equal(d.zone, 'America/New_York');
  assert.deepEqual(d.lives.map((l) => l.key), ['KFFC.TO.W.0035.2026']);
  const r = createReplay(d, {});
  assert.equal(r.words('total', 0), '1');
  assert.equal(r.words('totalWords', 0), 'tornado warning');
  assert.match(r.words('note', 0), /covered part of Georgia/);
});
atest('a custom time frame in UTC: from 00Z to 06Z December 6', async () => {
  const d = await loadFrame({ mode: 'range', from: '2026-12-06T00:00', to: '2026-12-06T06:00', zone: 'UTC', state: '' }, { zoneOf: zoneForStates, get: fixtureGet, now: Z('2026-12-07T00:00Z') });
  const want = ALL.filter((l) => l.issued >= Z('2026-12-06T00:00Z') && l.issued < Z('2026-12-06T06:00Z'));
  assert.equal(d.lives.length, want.length);
  const r = createReplay(d, {});
  assert.equal(r.words('frame', 0), 'Dec 6, 2026, 12:00 AM to 6:00 AM UTC');
  assert.equal(binsOf(r).bins.length, 6);
});
atest('a frame in the future is refused; a frame under way says "so far"', async () => {
  await assert.rejects(loadFrame({ mode: 'day', day: '2027-01-01', zone: 'UTC' }, { get: fixtureGet, now: Z('2026-12-06T00:00Z') }), /future/);
  const d = await loadFrame({ mode: 'day', day: '2026-12-05', zone: 'UTC', state: '' }, { get: fixtureGet, now: Z('2026-12-05T21:00Z') });
  assert.ok(d.ongoing);
  assert.ok(d.lives.every((l) => l.issued < Z('2026-12-05T21:00Z')));
  assert.match(createReplay(d, {}).words('frame', 0), /so far \(as of 9:00 PM UTC\)/);
});
test('the time ramp runs from its first color to its last', () => {
  assert.equal(rampColor(0), TIME_RAMP[0]);
  assert.equal(rampColor(1), TIME_RAMP[TIME_RAMP.length - 1]);
  assert.equal(rampColor(-1), TIME_RAMP[0]);
});
test('the time frame graphic: three presets laid out for every shape, inside the frame, counts bound to the data', () => {
  const info = { date: 'k', title: 'December 5, 2026', box: [-100, 30, -90, 37], core: [-99, 32, -95, 36], counts: { observed: 20, pds: 4, emergencies: 0 }, per: 'hour', states: 4 };
  for (const p of FRAME_PRESETS)
    for (const f of FRAME_SHAPES) {
      const doc = frameDocument(p.id, f, info);
      const [W, H] = SIZES[f];
      assert.equal(doc.canvas.w, W);
      for (const e of doc.elements.filter((x) => x.type !== 'template')) {
        const b = e.box;
        assert.ok(b.x >= -1 && b.y >= -1 && b.x + b.w <= W + 1 && b.y + b.h <= H + 1 && b.w > 0 && b.h > 0, `${p.id} ${f}: ${e.name} ${JSON.stringify(b)}`);
      }
      // Text never overlaps text (except a label under its own number).
      const texts = doc.elements.filter((x) => x.type === 'text' || x.type === 'credit' || x.type === 'replay');
      for (let i = 0; i < texts.length; i++)
        for (let j = i + 1; j < texts.length; j++) {
          const a = texts[i].box;
          const b = texts[j].box;
          const over = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 2 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 2;
          assert.ok(!over, `${p.id} ${f}: ${texts[i].name} overlaps ${texts[j].name}`);
        }
      const names = doc.elements.map((e) => e.name);
      assert.ok(names.includes('Total') && names.includes('Data sources') && names.includes('Legend'));
      assert.ok(doc.elements.filter((e) => e.source?.replay).every((e) => typeof e.source.replay === 'string' || e.type === 'credit'));
      assert.equal(doc.replay.frame, true);
      if (p.id === 'breakdown') assert.ok(names.includes('Warnings by hour') && names.includes('Warnings by state'));
      if (p.id !== 'clean') assert.ok(!names.includes('Count: Tornado emergencies'), 'no emergencies: no counter for them');
      for (const g of FRAME_SHAPES) if (g !== f) assert.ok(doc.variants[g], `${p.id} ${f}: a ${g} layout`);
      // The map's area is most of a tall frame's middle, and never under the header text.
      const map = doc.elements.find((e) => e.type === 'map');
      assert.ok(map.box.h * map.box.w > W * H * (p.id === 'breakdown' && (f === '1x1' || f === '4x5') ? 0.2 : 0.3), `${p.id} ${f}: map ${JSON.stringify(map.box)}`);
    }
});


test('new data for a piece you made: your edits stay; only what the template wrote and you left alone follows the data', () => {
  const mark = (d) => ({ ...d, replayTemplate: { ...d.replayTemplate, name: d.name, made: madeOf(d) } });
  const a = mark(frameDocument('numbers', '4x5', { date: 'day5', title: 'December 5, 2026', box: [-100, 30, -90, 37], counts: { observed: 1, pds: 1 }, per: 'hour', states: 4 }));
  const b = mark(frameDocument('numbers', '4x5', { date: 'day6', kicker: 'TORNADO WARNINGS · OKLAHOMA', title: 'December 6, 2026', box: [-99, 34, -95, 37], counts: { observed: 1, pds: 1 }, per: 'hour', states: 1 }));
  const byName = (d, n) => d.elements.find((e) => e.name === n);
  // You: a new title, the total moved and bigger, the map moved in 1:1 only, the note deleted, a text of your own, colors by time.
  let cur = { ...a, replay: { ...a.replay, kept: 'm1', keptAt: 1, look: { warnings: { colorBy: 'time' } } } };
  cur = { ...cur, elements: cur.elements.map((e) => (e.name === 'Title' ? { ...e, text: 'Friday night' } : e.name === 'Total' ? { ...e, box: { ...e.box, x: 300 }, style: { ...e.style, size: 200 } } : e)).filter((e) => e.name !== 'Note') };
  cur.elements.push(newElement('text', { name: 'Mine', text: 'My words', box: { x: 10, y: 10, w: 100, h: 40 } }));
  const mapId = byName(cur, 'Warnings map').id;
  cur.variants = { ...cur.variants, '1x1': { ...cur.variants['1x1'], views: { [mapId]: { w: -1, s: 1, e: 2, n: 3 } } } };
  const r = rebind(cur, b);
  assert.ok(r, 'kept');
  assert.equal(byName(r, 'Title').text, 'Friday night'); // yours
  assert.equal(byName(r, 'Kicker').text, 'TORNADO WARNINGS · OKLAHOMA'); // the template's, for the new data
  assert.equal(byName(r, 'Total').box.x, 300);
  assert.equal(byName(r, 'Total').style.size, 200);
  assert.ok(!byName(r, 'Note'));
  assert.equal(byName(r, 'Mine').text, 'My words');
  assert.deepEqual(byName(r, 'Warnings map').map.view, byName(b, 'Warnings map').map.view); // 4:5 framing untouched: follows
  assert.deepEqual(r.variants['1x1'].views[mapId], { w: -1, s: 1, e: 2, n: 3 }); // you framed 1:1: stays
  assert.deepEqual(r.variants['9x16'].views[mapId], b.variants['9x16'].views[byName(b, 'Warnings map').id]);
  assert.equal(r.replay.date, 'day6');
  assert.equal(r.replay.kept, undefined); // the old data's copy goes (the new data is kept)
  assert.equal(r.replay.look.warnings.colorBy, 'time');
  assert.equal(r.elements.length, cur.elements.length);
  assert.deepEqual(r.elements.map((e) => e.id), cur.elements.map((e) => e.id));
  // Next time, its "made" is the new data's: the kicker you left follows again.
  const c = mark(frameDocument('numbers', '4x5', { date: 'day7', title: 'December 7, 2026', box: [-100, 30, -90, 37], counts: {}, per: 'hour', states: 2 }));
  assert.equal(byName(rebind(r, c), 'Kicker').text, 'TORNADO WARNINGS');
  // (That day had no PDS warnings: the layout for it has no PDS counter, but yours keeps it.)
  assert.ok(!byName(c, 'Count: PDS warnings') && byName(rebind(r, c), 'Count: PDS warnings'));
  // Another preset, or a layout without "made": not kept (laid out afresh).
  assert.equal(rebind(cur, mark(frameDocument('breakdown', '4x5', { date: 'x', title: 't', box: [-100, 30, -90, 37], counts: {}, per: 'hour', states: 1 }))), null);
  assert.equal(rebind({ ...cur, replayTemplate: { ...cur.replayTemplate, made: undefined } }, b), null);
});
test("a replay's new date keeps your piece and timing, but not the old event's holds", () => {
  const mark = (d) => ({ ...d, replayTemplate: { ...d.replayTemplate, name: d.name, made: madeOf(d) } });
  const info = (date, title) => ({ date, title, sub: 'Oklahoma', box: [-100, 30, -90, 37], counts: { pds: 1, observed: 1 } });
  const a = mark(replayDocument('cinematic', '16x9', info('2026-12-05', 'December 5, 2026')));
  const cur = { ...a, replay: { ...a.replay, playback: { ...a.replay.playback, replay: 50, holds: [{ at: 1, len: 1.5 }], slow: [{ from: 1, to: 2, rate: 0.5 }] } } };
  const r = rebind(cur, mark(replayDocument('cinematic', '16x9', info('2024-04-26', 'April 26, 2024'))));
  assert.equal(r.replay.playback.replay, 50);
  assert.deepEqual(r.replay.playback.holds, []);
  assert.deepEqual(r.replay.playback.slow, []);
  assert.equal(r.elements.find((e) => e.name === 'Title').text, 'April 26, 2024');
});

// ---------- One storm (the Siloam Springs, AR tornado warning, TSA 72, 12:28 AM CST December 6)
test('county codes to states: both states of a two-state statement; a place gets a state only when there is one', () => {
  assert.deepEqual(ugcStates('ARC007-OKC041-060715-'), ['AR', 'OK']);
  assert.deepEqual(ugcStates('ARC007-015-087-060745-'), ['AR']);
  assert.equal(stateOfUgc('ARC007-OKC041-060715-'), null);
  assert.equal(stateOfUgc('ARC007-060715-'), 'AR');
});
test('polygons overlap: crossing, one inside the other, apart', () => {
  const sq = (x, y, s) => [[x, y], [x + s, y], [x + s, y + s], [x, y + s], [x, y]];
  assert.ok(overlaps(sq(0, 0, 2), sq(1, 1, 2)));
  assert.ok(overlaps(sq(0, 0, 4), sq(1, 1, 1)));
  assert.ok(!overlaps(sq(0, 0, 1), sq(2, 2, 1)));
});
test('TSA 72 is its own storm: TSA 73 (southwest of Hobbs State Park while 72 was near Pea Ridge) does not overlap it', () => {
  const k = ALL.find((l) => l.office.endsWith('TSA') && l.etn === 72).key;
  assert.deepEqual(stormChain(ALL, k).map((l) => l.etn), [72]);
  assert.equal(stormChain(ALL, 'nope'), null);
});
test('a chain: a warning issued over part of the one in effect continues it, both ways', () => {
  const sq = (x, y, s) => [[x, y], [x + s, y], [x + s, y + s], [x, y + s], [x, y]];
  const L = (etn, issued, ends, poly) => ({ key: 'K' + etn, phen: 'TO', etn, issued, ends, steps: [{ at: issued, kind: 'issued', polygon: poly }] });
  const a = L(1, 0, 100, sq(0, 0, 1));
  const b = L(2, 90, 200, sq(0.8, 0.8, 1));
  const c = L(3, 190, 300, sq(1.6, 1.6, 1));
  const far = L(4, 95, 200, sq(5, 5, 1));
  assert.deepEqual(stormChain([a, b, c, far], 'K3').map((l) => l.etn), [1, 2, 3]);
});
test('focusing the storm: counts its warning only, draws the neighbor, keeps its report, starts 20 minutes early', () => {
  const k = ALL.find((l) => l.office.endsWith('TSA') && l.etn === 72).key;
  const report = { time: new Date(Z('2026-12-06T06:26:00Z')), kind: { id: 'tornado' }, city: 'Siloam Springs', st: 'AR', lon: -94.54, lat: 36.19 };
  const elsewhere = { time: new Date(Z('2026-12-06T06:40:00Z')), kind: { id: 'tornado' }, city: 'Far', st: 'MS', lon: -89, lat: 33 };
  const ev = { date: '2026-12-05', lives: ALL, reports: [report, elsewhere], scans: [Z('2026-12-05T20:00:00Z'), Z('2026-12-06T06:30:00Z')], missing: [{ what: 'radar scan', at: Z('2026-12-05T21:00:00Z') }], range: { start: 0, end: 0 } };
  const f = focusStorm(ev, k);
  assert.equal(f.event.start, Z('2026-12-06T06:08:00Z'));
  assert.deepEqual(f.counted, [k]);
  assert.ok(f.inEvent.some((x) => x.includes('.0073.')));
  assert.deepEqual(f.reports, [report]);
  assert.deepEqual(f.scans, [Z('2026-12-06T06:30:00Z')]);
  assert.deepEqual(f.missing, []);
  const rp = createReplay(f, {});
  assert.equal(rp.stats(1e9).issued, 1);
  assert.equal(rp.stats(1e9).observed, 1);
  assert.equal(stormPlace(rp), 'Siloam Springs, AR');
  assert.match(rp.words('note', 1e9), /other warnings nearby are shown, not counted/);
  // Provenance (docs/data-provenance.md): every loaded warning with the products it was read from,
  // the sources, the derived storm chain; kept whether or not the layers or the credit are shown.
  const pv = JSON.parse(JSON.stringify(createReplay(f, { layers: { warnings: false, radar: false, reports: false } }).provenance()));
  assert.equal(pv.format, 'ws-provenance');
  const w = pv.sources.find((x) => x.id === 'warnings');
  assert.equal(w.shown, false, 'recorded though not shown');
  assert.ok(w.warnings.some((x) => x.key === k && x.products.length >= 1 && x.products.every((p) => /^\d{12}-K\w{3}-/.test(p))), JSON.stringify(w.warnings.find((x) => x.key === k)));
  assert.equal(pv.sources.find((x) => x.id === 'reports').count, 1);
  assert.equal(pv.sources.find((x) => x.id === 'radar').scans, 1);
  assert.ok(pv.derived.some((x) => /stormChain/.test(x)));
});

// ---------- An outbreak followed across days (loadEvent). The saved warnings (real IEM records)
// are served from their issuances, shifted in time, through a stand-in for the network.
const ISSUED = ALL.filter((l) => l.phen === 'TO').map((l) => ({ wfo: l.office.replace(/^K/, ''), etn: l.etn, issued: l.issued, ends: l.steps[0].ends ?? l.ends, polygon: l.steps[0].polygon }));
const archiveStandIn = (shift, { fail = [], extra = [] } = {}) => {
  const asked = [];
  const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  const get = async (url) => {
    const u = new URL(url);
    if (u.pathname.endsWith('/sbw.py')) {
      const a = Date.parse(u.searchParams.get('sts'));
      const b = Date.parse(u.searchParams.get('ets'));
      asked.push([u.searchParams.get('sts'), u.searchParams.get('ets')]);
      if (fail.includes(u.searchParams.get('sts'))) return json({ error: 'unavailable' }, 404);
      const features = [...ISSUED.map((w) => ({ ...w, issued: w.issued + shift, ends: w.ends + shift })), ...extra].filter((w) => w.issued >= a && w.issued < b).map((w) => ({
        properties: { significance: 'W', phenomena: 'TO', status: 'NEW', wfo: w.wfo, eventid: w.etn, year: 2026, issue: new Date(w.issued).toISOString(), expire_utc: new Date(w.ends).toISOString() },
        geometry: { type: 'Polygon', coordinates: [w.polygon] },
      }));
      return json({ features });
    }
    if (u.pathname.endsWith('/radar.py')) return json({ scans: [] });
    return json({}, 404); // each warning's statements: not served (shown from the issuance)
  };
  return { get, asked };
};
const wholeEvent = (shift) => eventOf(ISSUED.map((w) => issuanceLife({ ...w, phen: 'TO', sig: 'W', issued: w.issued + shift, expires: w.ends + shift })));
const loadWith = (date, standIn) => loadEvent({ date }, { get: standIn.get, loadReports: async () => [], now: Z('2026-12-20T00:00:00Z') });
atest('an outbreak running past the day it was picked on is followed into the next day, whole', async () => {
  const shift = -12 * 3600e3; // the outbreak moved to 07:52Z Dec 5 to about 00Z Dec 6: past the Dec 4 window's 12Z end
  const want = wholeEvent(shift);
  const st = archiveStandIn(shift);
  const ev = await loadWith('2026-12-04', st);
  assert.equal(ev.event.keys.length, want.lives.length);
  assert.equal(ev.event.start, want.start);
  assert.equal(ev.event.end, want.end);
  assert.deepEqual(st.asked.slice(0, 2), [['2026-12-04T00:00Z', '2026-12-05T12:00Z'], ['2026-12-05T12:00Z', '2026-12-06T12:00Z']]);
  assert.ok(!ev.missing.some((m) => m.what === 'warnings'));
});
atest('an outbreak already going when the day begins is followed into the day before', async () => {
  const want = wholeEvent(0);
  const st = archiveStandIn(0);
  const ev = await loadWith('2026-12-06', st); // its window starts 00Z Dec 6, hours into the outbreak
  assert.equal(ev.event.keys.length, want.lives.length);
  assert.equal(ev.event.start, want.start);
  assert.ok(st.asked.some(([a, b]) => a === '2026-12-05T00:00Z' && b === '2026-12-06T00:00Z'));
});
atest("a day that can't be loaded isn't guessed at: what was loaded stays, and it's said", async () => {
  const shift = -12 * 3600e3;
  const st = archiveStandIn(shift, { fail: ['2026-12-05T12:00Z'] });
  const ev = await loadWith('2026-12-04', st);
  const inFirst = wholeEvent(shift).lives.filter((l) => l.issued < Z('2026-12-05T12:00:00Z')).length;
  assert.equal(ev.event.keys.length, inFirst);
  const cut = ev.missing.find((m) => m.what === 'warnings');
  assert.equal(cut.side, 'later');
  assert.equal(cut.from, Z('2026-12-05T12:00:00Z'));
  assert.equal(st.asked.filter(([a]) => a === '2026-12-05T12:00Z').length, 1); // not asked again
});
atest("a bigger, separate outbreak the next day doesn't take over the one being followed", async () => {
  const shift = -12 * 3600e3;
  // Twice as many warnings, 25 degrees west (over 1,000 km clear of it), the next afternoon (made up for this test only).
  const far = [0, 1].flatMap((n) => ISSUED.map((w) => ({ ...w, wfo: 'XXX', etn: 5000 + n * 1000 + w.etn, issued: w.issued + 6 * 3600e3, ends: w.ends + 6 * 3600e3, polygon: w.polygon.map(([x, y]) => [x - 25, y]) })));
  const ev = await loadWith('2026-12-04', archiveStandIn(shift, { extra: far }));
  assert.equal(ev.event.keys.length, wholeEvent(shift).lives.length);
  assert.ok(ev.event.keys.every((k) => !k.includes('XXX')));
});
atest('a replay never runs past the time its warnings were loaded through', async () => {
  // The next day can't be loaded: warnings issued after 12Z aren't known, so the replay stops at 12Z
  // even though some loaded warnings were still in effect then.
  const shift = -12 * 3600e3;
  const ev = await loadWith('2026-12-04', archiveStandIn(shift, { fail: ['2026-12-05T12:00Z'] }));
  const edge = Z('2026-12-05T12:00:00Z');
  assert.equal(ev.event.end, edge);
  assert.ok(ev.lives.some((l) => ev.event.keys.includes(l.key) && l.ends > edge));
});
atest('a day inside the outbreak picked with its own start and end is never extended', async () => {
  const st = archiveStandIn(0);
  await loadEvent({ date: '2026-12-05', start: Z('2026-12-05T18:00:00Z'), end: Z('2026-12-06T12:00:00Z') }, { get: st.get, loadReports: async () => [], now: Z('2026-12-20T00:00:00Z') });
  assert.equal(st.asked.length, 1);
});

for (const [name, fn] of asyncTests) {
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
