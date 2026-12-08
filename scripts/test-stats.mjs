// Tests for Studio's statistics engine (src/studio/stats).
//   1. Hand-made records with known answers (duplicates, multi-state tornadoes,
//      unknown ratings, F and EF, missing sizes and speeds, empty regions,
//      invalid and partial date ranges, units, comparisons, division by zero).
//   2. The built records (public/data/stats) against counts computed here,
//      independently, from SPC's own csv files (pass the folder that holds them,
//      or set SPC_DIR; skipped, and said so, without it).
//   3. The summary (cube) and the records give the same answers.
// Run: node scripts/test-stats.mjs [folder with the SPC csv files]
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { runQuery, normalizeQuery } from '../src/studio/stats/query.js';
import { emptyAgg, addTornado, addHail, addWind, mergeAgg, encodeAgg, decodeAgg, isEF } from '../src/studio/stats/agg.js';
import { formatValue } from '../src/studio/stats/catalog.js';
import { createStatsStore } from '../src/studio/stats/store.js';
import { niceTicks, naturalBreaks, quantileBreaks, roundBreaks, classOf, classLabels, RAMPS, contrastRatio, inkOn } from '../src/studio/stats/chartmath.js';
import { mapScale, chartProblem } from '../src/studio/stats/draw.js';
import { project, labelSpots } from '../src/studio/stats/geo.js';
import { statPresetElements, STAT_PRESETS, themePatches, pinData, liveData, statCredit, statIssues, recordDetails, isStat } from '../src/studio/stats/elements.js';
import { newElement, newComposition, checkComposition } from '../src/studio/composition/document.js';
import { applyCommand, CommandRefused } from '../src/studio/composition/commands.js';
import { poseAt } from '../src/studio/composition/animate.js';
import { STAT_TEMPLATES, statsDocument, STAT_SHAPES } from '../src/studio/stats/templates.js';
import { boxIn, sizeIn } from '../src/studio/composition/document.js';
import { loadEvents, eventProblem, eventWords, eventDefaults } from '../src/studio/stats/events.js';
import { tornadoesOf, rowsOf, statesAlong } from '../src/studio/stats/prelim.js';
import { relayout } from '../src/studio/stats/relayout.js';

let passed = 0;
const failures = [];
const tests = [];
const test = (name, fn) => tests.push([name, fn]);

// ---- a hand-made source: the same shape as public/data/stats
function fixtureSource(byYear, coverage) {
  const index = {
    version: 'fixture-1',
    source: { name: 'Fixture records', url: 'about:blank', updated: '2026-01-01' },
    coverage,
  };
  const cubes = {};
  for (const h of Object.keys(byYear)) {
    const cells = {};
    for (const [y, rows] of Object.entries(byYear[h])) {
      const cell = {};
      const at = (st, mo) => ((cell[st] ||= {})[mo] ||= emptyAgg(h));
      rows.forEach((r, i) => {
        if (h === 'tornado') {
          addTornado(at('US', r[0]), r, +y, i, r[14], true);
          for (const s of r[14]) addTornado(at(s[0], r[0]), r, +y, i, [s]);
        } else {
          const add = h === 'hail' ? addHail : addWind;
          add(at('US', r[0]), r, +y, i);
          add(at(r[2], r[0]), r, +y, i);
        }
      });
      cells[y] = Object.fromEntries(Object.entries(cell).map(([st, m]) => [st, Object.fromEntries(Object.entries(m).map(([mo, a]) => [mo, encodeAgg(a)]))]));
    }
    cubes[h] = { cells };
  }
  return { index, cube: async (h) => cubes[h], year: async (h, y) => byYear[h]?.[y] || [], countyNames: async () => ({ OK109: 'Oklahoma', OK027: 'Cleveland', KS173: 'Sedgwick' }) };
}
// tornado row: [mo, dy, min, tz, mag, fc, inj, fat, slat, slon, elat, elon, len, wid, segs]
const T = (mo, dy, mag, segs, extra = {}) => [mo, dy, 600, 3, mag, extra.fc || 0, extra.inj || 0, extra.fat || 0, 35, -97, 35.1, -96.9, segs.reduce((s, x) => s + x[2], 0), 100, segs];
const seg = (st, mag, len, counties = [], fat = 0) => [st, mag, len, 0, fat, 100, counties];
const fx = fixtureSource(
  {
    tornado: {
      2006: [T(5, 1, 3, [seg('OK', 3, 10, [109])]), T(5, 2, -9, [seg('KS', -9, 1, [173])])],
      2007: [
        T(1, 20, 4, [seg('OK', 4, 20, [27])]), // F-scale (before February 1, 2007)
        T(2, 1, 2, [seg('OK', 2, 5, [109])]), // EF from February 1, 2007
        T(4, 10, 3, [seg('OK', 3, 30, [109]), seg('KS', 2, 12, [173])], { fat: 2 }), // crosses OK into KS
        T(4, 11, -9, [seg('KS', -9, 0.5)]), // unknown rating
        T(6, 1, 0, [seg('TX', 0, 0.2, [1])], { fc: 1 }), // estimated rating
      ],
    },
    hail: {
      2007: [
        [5, 1, 'OK', 109, 1.75, 35.4, -97.5],
        [5, 1, 'OK', 109, 4.5, 35.5, -97.4, 2], // two injured
        [5, 2, 'KS', 173, 4.5, 37.7, -97.3],
        [6, 9, 'TX', 0, 0, 30, -98], // size not given, county not recorded
      ],
    },
    wind: {
      2007: [
        [5, 1, 'OK', 109, 70, 'EG', 35.4, -97.5],
        [5, 1, 'OK', 109, 61, 'MG', 35.5, -97.4],
        [5, 2, 'KS', 173, 0, '', 37.7, -97.3], // damage only, no speed
      ],
    },
  },
  {
    tornado: { first: 2006, last: 2007, states: ['KS', 'OK', 'TX'] },
    hail: { first: 2007, last: 2007, states: ['KS', 'OK', 'TX'] },
    wind: { first: 2007, last: 2007, states: ['KS', 'OK'] },
  }
);
const rowOf = (res, key) => res.rows.find((r) => String(r.key) === String(key));

test('a tornado crossing states counts in each state, once nationally', async () => {
  const byState = await runQuery({ hazard: 'tornado', group: 'state', from: '2007-01-01', to: '2007-12-31' }, fx);
  assert.equal(rowOf(byState, 'OK').value, 3);
  assert.equal(rowOf(byState, 'KS').value, 2);
  const nation = await runQuery({ hazard: 'tornado', from: '2007-01-01', to: '2007-12-31' }, fx);
  assert.equal(nation.rows[0].value, 5);
  assert.equal(byState.total.value, 5, 'the total under a state map is each tornado once');
  assert.ok(byState.provenance.limitations.some((l) => /each state it touched/.test(l)));
  // A region of two states counts the crossing tornado once.
  const region = await runQuery({ hazard: 'tornado', states: ['OK', 'KS'], from: '2007-01-01', to: '2007-12-31' }, fx);
  assert.equal(region.rows[0].value, 4);
  assert.equal(region.tier, 'records');
});

test('F and EF are not mixed silently; unknown ratings are their own class', async () => {
  const dist = await runQuery({ hazard: 'tornado', group: 'class', from: '2007-01-01', to: '2007-12-31' }, fx);
  const v = (k) => rowOf(dist, k)?.value;
  assert.equal(v('F4'), 1);
  assert.equal(v('EF3'), 1);
  assert.equal(v('EF2'), 1);
  assert.equal(v('EFU'), 1);
  assert.equal(v('EF0'), 1);
  assert.equal(v('F3'), 0);
  // Strongest across the change of scale: said as (E)F, with the note.
  const max = await runQuery({ hazard: 'tornado', measure: 'max', from: '2007-01-01', to: '2007-12-31' }, fx);
  assert.equal(max.rows[0].text, 'F4');
  assert.ok(max.provenance.limitations.some((l) => /not equivalent/.test(l)));
  const efOnly = await runQuery({ hazard: 'tornado', measure: 'max', scale: 'EF', from: '2007-01-01', to: '2007-12-31' }, fx);
  assert.equal(efOnly.rows[0].text, 'EF3');
  // A state with only an unknown-rated tornado: "Unrated only", not zero.
  const ks06 = await runQuery({ hazard: 'tornado', measure: 'max', group: 'state', from: '2006-01-01', to: '2006-12-31' }, fx);
  assert.equal(rowOf(ks06, 'KS').status, 'unknown');
  assert.equal(rowOf(ks06, 'KS').text, 'Unrated only');
  assert.equal(rowOf(ks06, 'TX').status, 'zero');
  assert.equal(rowOf(ks06, 'TX').text, 'None');
});

test('estimated ratings can be left out; it uses the records', async () => {
  const all = await runQuery({ hazard: 'tornado', from: '2007-01-01', to: '2007-12-31' }, fx);
  const no = await runQuery({ hazard: 'tornado', estimated: false, from: '2007-01-01', to: '2007-12-31' }, fx);
  assert.equal(all.rows[0].value - no.rows[0].value, 1);
});

test('hail: largest with ties, sizes not given, injuries, units', async () => {
  const r = await runQuery({ hazard: 'hail', measure: 'max', from: '2007-01-01', to: '2007-12-31' }, fx);
  assert.equal(r.rows[0].value, 4.5);
  assert.equal(r.rows[0].ties, 2);
  assert.equal(r.rows[0].text, '4.50 in.');
  const cm = await runQuery({ hazard: 'hail', measure: 'max', units: { size: 'cm' }, from: '2007-01-01', to: '2007-12-31' }, fx);
  assert.equal(cm.rows[0].text, '11.4 cm');
  const byState = await runQuery({ hazard: 'hail', measure: 'max', group: 'state', from: '2007-01-01', to: '2007-12-31' }, fx);
  assert.equal(rowOf(byState, 'TX').status, 'unknown');
  assert.equal(rowOf(byState, 'TX').text, 'Size not given');
  const inj = await runQuery({ hazard: 'hail', measure: 'inj', from: '2007-01-01', to: '2007-12-31' }, fx);
  assert.equal(inj.rows[0].value, 2);
  const dist = await runQuery({ hazard: 'hail', group: 'class', from: '2007-01-01', to: '2007-12-31' }, fx);
  assert.equal(rowOf(dist, 'unk').value, 1);
  assert.equal(dist.total.value, 4);
});

test('wind: highest measured gust vs any; knots shown in mph; damage-only reports counted', async () => {
  const m = await runQuery({ hazard: 'wind', measure: 'max', from: '2007-01-01', to: '2007-12-31' }, fx);
  assert.equal(m.rows[0].value, 61);
  assert.equal(m.rows[0].text, '70 mph'); // 61 kt
  const any = await runQuery({ hazard: 'wind', measure: 'max', windType: 'any', from: '2007-01-01', to: '2007-12-31' }, fx);
  assert.equal(any.rows[0].text, '81 mph'); // 70 kt estimated
  const kt = await runQuery({ hazard: 'wind', measure: 'max', units: { speed: 'kt' }, from: '2007-01-01', to: '2007-12-31' }, fx);
  assert.equal(kt.rows[0].text, '61 kt');
  const ks = await runQuery({ hazard: 'wind', measure: 'max', group: 'state', from: '2007-01-01', to: '2007-12-31' }, fx);
  assert.equal(rowOf(ks, 'KS').status, 'unknown');
  const n = await runQuery({ hazard: 'wind', from: '2007-01-01', to: '2007-12-31' }, fx);
  assert.equal(n.rows[0].value, 3);
});

test('dates: invalid, reversed, partly and wholly outside the records', async () => {
  assert.match((await runQuery({ hazard: 'hail', from: '2007-02-30', to: '2007-12-31' }, fx)).error, /start date is not a valid date/);
  assert.match((await runQuery({ hazard: 'hail', from: '2007-06-01', to: '2007-05-01' }, fx)).error, /after the end/);
  assert.match((await runQuery({ hazard: 'hail', from: '1990-01-01', to: '1990-12-31' }, fx)).error, /cover 2007 to 2007/);
  const part = await runQuery({ hazard: 'hail', from: '2005-01-01', to: '2007-12-31' }, fx);
  assert.equal(part.rows[0].value, 4);
  assert.ok(part.provenance.limitations.some((l) => /start in 2007/.test(l)), 'clipping is said, not silent');
  // Part of a month: from the records, only those days.
  const day = await runQuery({ hazard: 'hail', from: '2007-05-02', to: '2007-05-31' }, fx);
  assert.equal(day.rows[0].value, 1);
  assert.equal(day.tier, 'records');
});

test('empty regions and counties are zero, not missing', async () => {
  const r = await runQuery({ hazard: 'wind', states: ['TX'], from: '2007-01-01', to: '2007-12-31' }, fx);
  assert.equal(r.rows[0].value, 0);
  assert.equal(r.rows[0].status, 'zero');
  const c = await runQuery({ hazard: 'tornado', group: 'county', from: '2007-01-01', to: '2007-12-31' }, fx);
  assert.equal(rowOf(c, 'OK109').value, 2);
  assert.equal(rowOf(c, 'OK109').label, 'Oklahoma, OK');
  assert.equal(rowOf(c, 'KS173').value, 1);
  const hc = await runQuery({ hazard: 'hail', group: 'county', from: '2007-01-01', to: '2007-12-31' }, fx);
  assert.equal(rowOf(hc, 'TX?').label, 'County not recorded, TX');
  assert.match((await runQuery({ hazard: 'tornado', measure: 'len', group: 'county' }, fx)).error, /isn't recorded by county/);
});

test('months and seasons; by month keeps every month asked for, zeros included', async () => {
  const r = await runQuery({ hazard: 'tornado', group: 'month', from: '2007-01-01', to: '2007-12-31' }, fx);
  assert.equal(r.rows.length, 12);
  assert.equal(rowOf(r, 4).value, 2);
  assert.equal(rowOf(r, 3).status, 'zero');
  const spring = await runQuery({ hazard: 'tornado', months: [3, 4, 5], from: '2006-01-01', to: '2007-12-31' }, fx);
  assert.equal(spring.rows[0].value, 4);
});

test('comparisons: previous year, average, division by zero', async () => {
  const prev = await runQuery({ hazard: 'tornado', group: 'state', from: '2007-01-01', to: '2007-12-31', compare: { kind: 'prev' } }, fx);
  const ok = rowOf(prev, 'OK');
  assert.equal(ok.compare.value, 1);
  assert.equal(ok.compare.change, 2);
  assert.equal(ok.compare.pct, 200);
  assert.equal(ok.compare.label, '2006');
  const tx = rowOf(prev, 'TX');
  assert.equal(tx.compare.value, 0);
  assert.equal(tx.compare.pct, null, 'no percent change from zero');
  assert.match(tx.compare.note, /can't be given/);
  const avg = await runQuery({ hazard: 'tornado', from: '2007-01-01', to: '2007-12-31', compare: { kind: 'avg', from: 2006, to: 2007 } }, fx);
  assert.equal(avg.rows[0].compare.value, 3.5);
  assert.match(avg.rows[0].compare.label, /2006-2007 average/);
});

test('yearly average divides by the years in the period', async () => {
  const r = await runQuery({ hazard: 'tornado', measure: 'perYear', from: '2006-01-01', to: '2007-12-31' }, fx);
  assert.equal(r.rows[0].value, 3.5);
  assert.equal(r.rows[0].text, '3.5');
});

test('rankings: ties ordered by records then name; limit keeps only real values', async () => {
  const r = await runQuery({ hazard: 'hail', measure: 'max', group: 'state', limit: 5, from: '2007-01-01', to: '2007-12-31' }, fx);
  assert.deepEqual(r.rows.map((x) => x.key), ['OK', 'KS']); // 4.50 both; OK has more reports
});

test('the summary and the records agree (fixture)', async () => {
  for (const q of [
    { hazard: 'tornado', group: 'state', measure: 'count' },
    { hazard: 'tornado', group: 'month', measure: 'max' },
    { hazard: 'tornado', group: 'class' },
    { hazard: 'hail', group: 'state', measure: 'max' },
    { hazard: 'wind', group: 'none', measure: 'count', min: 50 },
  ]) {
    const a = await runQuery(q, fx);
    const b = await runQuery(q, fx, { forceRecords: true });
    assert.equal(a.tier, 'summary');
    assert.deepEqual(a.rows.map((r) => [r.key, r.value, r.status]), b.rows.map((r) => [r.key, r.value, r.status]), JSON.stringify(q));
  }
});

test('aggregates: encode and decode round trip; merging is order-free', () => {
  const a = addTornado(emptyAgg('tornado'), T(5, 1, 3, [seg('OK', 3, 10)]), 2010, 0);
  const b = addTornado(emptyAgg('tornado'), T(5, 2, 3, [seg('OK', 3, 12)]), 2009, 4);
  assert.deepEqual(decodeAgg('tornado', encodeAgg(a), 2010), a);
  assert.deepEqual(mergeAgg(a, b).maxEF, mergeAgg(b, a).maxEF);
  assert.deepEqual(mergeAgg(a, b).maxEF.refs, [[2009, 4], [2010, 0]]);
  assert.equal(isEF(2007, 1), false);
  assert.equal(isEF(2007, 2), true);
  assert.equal(formatValue(87, 'speed', { speed: 'kmh' }), '161 km/h');
  assert.equal(normalizeQuery({ months: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] }).months, null);
});

test('axes start at zero with round steps', () => {
  assert.deepEqual(niceTicks(536, 4).ticks, [0, 200, 400, 600]);
  assert.deepEqual(niceTicks(7.02, 4).ticks, [0, 2, 4, 6, 8]);
  assert.equal(niceTicks(0.4, 4).min, 0);
});

test('map classes: natural breaks, rounding, labels, a value on a break', () => {
  const v = [1, 2, 2, 3, 10, 11, 12, 40, 41, 45];
  assert.deepEqual(naturalBreaks(v, 3), [3, 12]);
  assert.equal(classOf(3, [3, 12]), 0, 'a value equal to a break is in its class');
  assert.equal(classOf(4, [3, 12]), 1);
  assert.deepEqual(roundBreaks([3.2, 147, 1234]), [3, 150, 1200]);
  assert.deepEqual(classLabels([3, 12], 1, 45), ['1–3', '4–12', '13+']);
  assert.deepEqual(quantileBreaks([5, 5, 5, 5], 4), [], 'all equal: one class');
});

test('sequential ramps run one way (each step further from the page than the last)', () => {
  for (const [id, r] of Object.entries(RAMPS)) {
    const light = r.light.map((c) => contrastRatio(c, '#ffffff'));
    const dark = r.dark.map((c) => contrastRatio(c, '#000000'));
    for (let i = 1; i < light.length; i++) assert.ok(light[i] > light[i - 1], `${id} light step ${i}`);
    for (let i = 1; i < dark.length; i++) assert.ok(dark[i] > dark[i - 1], `${id} dark step ${i}`);
  }
  assert.equal(inkOn('#fde725'), '#111111');
  assert.equal(inkOn('#440154'), '#ffffff');
});

test('map scale: zero, unknown and values get different colors; ratings get one class each', async () => {
  const res = await runQuery({ hazard: 'tornado', measure: 'max', group: 'state', from: '2006-01-01', to: '2006-12-31' }, fx);
  const el = { smap: {}, style: { mode: 'dark', ramp: 'ember', zero: '#111111', unknown: '#222222' } };
  const sc = mapScale(el, res);
  assert.deepEqual(sc.classes.map((c) => c.label), ['F3']);
  assert.deepEqual(sc.statuses.map((x) => x.status), ['zero', 'unknown']);
  assert.equal(sc.colorOf(rowOf(res, 'TX')), '#111111');
  assert.equal(sc.colorOf(rowOf(res, 'KS')), '#222222');
  assert.notEqual(sc.colorOf(rowOf(res, 'OK')), '#111111');
});

test('charts refuse misleading forms', async () => {
  const byState = await runQuery({ hazard: 'tornado', group: 'state', from: '2007-01-01', to: '2007-12-31' }, fx);
  assert.match(chartProblem('pie', byState), /more than the whole/);
  const strongest = await runQuery({ hazard: 'hail', measure: 'max', group: 'state', from: '2007-01-01', to: '2007-12-31' }, fx);
  assert.match(chartProblem('donut', strongest), /parts of a whole/);
  assert.match(chartProblem('line', byState), /through time/);
  const classes = await runQuery({ hazard: 'tornado', group: 'class', from: '2007-01-01', to: '2007-12-31' }, fx);
  assert.equal(chartProblem('donut', classes), null);
});

test('projection: the lower 48 about 1000 wide; small states labeled in a column', () => {
  const [wx] = project(-124.7, 48.4, 'WA');
  const [ex] = project(-67, 44.9, 'ME');
  assert.ok(ex - wx > 900 && ex - wx < 1010, String(ex - wx));
  const s = labelSpots(true);
  assert.equal(s.RI.side, true);
  assert.equal(s.TX.side, false);
  assert.ok(s.DC.y > s.VT.y);
});

test('statistics elements: new ones are valid, every library piece in every shape', () => {
  for (const t of ['chart', 'statmap', 'stat']) {
    const e = newElement(t);
    assert.ok(e.data?.q && e.style?.theme, t);
    assert.deepEqual(checkComposition(applyCommand(newComposition(), { type: 'add', elements: [e] })), []);
  }
  for (const [w, h] of [[1080, 1920], [1920, 1080], [1080, 1080], [1080, 1350]])
    for (const p of STAT_PRESETS) {
      const els = statPresetElements(p.id, { w, h, theme: 'editorial', year: 2024 });
      assert.ok(els?.length, p.id);
      for (const e of els) assert.ok(e.box.x >= -1 && e.box.y >= -1 && e.box.x + e.box.w <= w + 1 && e.box.y + e.box.h <= h + 1, `${p.id} ${w}x${h} ${e.type} outside`);
      assert.ok(els.filter(isStat).every((e) => e.style.theme === 'editorial'));
    }
});

// (Changed 2026-12-08, owner: a legend is yours to hide or delete, like any element.)
test("a statistics map's legend is yours to hide or delete, goes with its map, and follows a copy", () => {
  const [map, legend] = statPresetElements('statMap', { w: 1080, h: 1350 });
  let d = applyCommand(newComposition(), { type: 'add', elements: [map, legend] });
  assert.deepEqual(applyCommand(d, { type: 'remove', ids: [legend.id] }).elements.map((e) => e.id), [map.id]);
  assert.equal(applyCommand(d, { type: 'update', id: legend.id, patch: { hidden: true } }).elements.find((e) => e.id === legend.id).hidden, true);
  const gone = applyCommand(d, { type: 'remove', ids: [map.id] });
  assert.equal(gone.elements.length, 0);
  // A copy of the map brings its own legend, bound to the copy (still required).
  const dup = applyCommand(d, { type: 'duplicate', ids: [map.id], offset: 10 });
  const maps = dup.elements.filter((e) => e.type === 'statmap');
  const legends = dup.elements.filter((e) => e.type === 'legend' && e.source?.stat);
  assert.equal(maps.length, 2);
  assert.deepEqual(legends.map((l) => l.source.map).sort(), maps.map((m) => m.id).sort());
});

test('kept values: the result and its data version travel in the element; live goes back', async () => {
  const res = await runQuery({ hazard: 'tornado', group: 'state', from: '2007-01-01', to: '2007-12-31' }, fx);
  const el = newElement('chart', { data: { q: res.q, qy: null, mode: 'live', pinned: null } });
  const data = pinData(el.data, { status: 'ready', result: res, second: null }, 'fixture-1', Date.UTC(2026, 11, 2));
  assert.equal(data.mode, 'pinned');
  assert.equal(data.pinned.version, 'fixture-1');
  assert.deepEqual(data.pinned.result.rows, JSON.parse(JSON.stringify(res.rows)));
  assert.ok(JSON.stringify(data).length < 20000);
  assert.equal(pinData(el.data, { status: 'loading' }, 'x'), null, 'nothing to keep while loading');
  assert.deepEqual(liveData(data), { ...data, mode: 'live', pinned: null });
  // The credit names the source once, and kept values with their version.
  const live = statCredit([{ el, state: { status: 'ready', result: res } }, { el, state: { status: 'ready', result: res } }]);
  assert.equal(live.length, 1);
  assert.match(live[0], /Fixture records \(final, updated 2026-01-01\)/);
  const kept = statCredit([{ el: { ...el, data }, state: { status: 'ready', result: data.pinned.result } }]);
  assert.match(kept[0], /values kept 2026-12-02, data version fixture-1/);
});

test('a piece with loading, unavailable or misleading statistics is not saved', async () => {
  const byState = await runQuery({ hazard: 'tornado', group: 'state', from: '2007-01-01', to: '2007-12-31' }, fx);
  const els = [
    newElement('chart', { id: 'a', name: 'Loading chart' }),
    newElement('chart', { id: 'b' }),
    newElement('chart', { id: 'c', chart: { kind: 'pie' } }),
    newElement('stat', { id: 'd', hidden: true }),
  ];
  const states = { a: { status: 'loading' }, b: { status: 'unavailable', why: 'No records.' }, c: { status: 'ready', result: byState }, d: { status: 'loading' } };
  const out = statIssues(els, (e) => states[e.id], (e, s) => chartProblem(e.chart.kind, s.result));
  assert.deepEqual(out.map((x) => x.id), ['a', 'b', 'c']);
  assert.match(out[0].message, /^Loading chart is still loading/);
  assert.match(out[2].message, /more than the whole/);
});

test('a design preset over a piece: colors and type change, sizes stay, words made in a role follow', () => {
  const [map, legend] = statPresetElements('statMap', { w: 1080, h: 1350, theme: 'broadcast' });
  const card = statPresetElements('statNumber', { theme: 'broadcast' })[0];
  card.style.valueSize = 200;
  const title = newElement('text', { text: 'Title', statRole: 'title' });
  const other = newElement('text', { text: 'Mine' });
  const doc = { ...newComposition(), elements: [map, legend, card, title, other] };
  const { patches, background } = themePatches(doc, 'editorial');
  const byId = Object.fromEntries(patches);
  assert.equal(byId[card.id].style.titleFont, 'playfair');
  assert.equal(byId[card.id].style.mode, 'light');
  assert.equal(byId[card.id].style.valueSize, 200, 'a size you set stays');
  assert.equal(byId[map.id].style.ramp, 'ember');
  assert.equal(byId[legend.id].style.mode, 'light');
  assert.equal(byId[title.id].style.font, 'playfair');
  assert.ok(!byId[other.id], 'your own text is left alone');
  assert.deepEqual(background, { type: 'solid', color: '#f5efe4' });
  assert.equal(themePatches(doc, 'editorial', { background: false }).background, null);
});

test("a record's where and when", () => {
  const names = { OK027: 'Cleveland', OK087: 'McClain', LA019: 'Calcasieu' };
  const t = [5, 20, 1236, 3, 5, 0, 0, 24, 35.3, -97.6, 35.34, -97.4, 13.85, 1300, [['OK', 5, 13.85, 0, 24, 1300, [87, 27]]]];
  assert.deepEqual(recordDetails('tornado', 2013, t, names), { place: 'McClain County and 1 more, Oklahoma', date: 'May 20, 2013' });
  const multi = [4, 27, 0, 3, 4, 0, 0, 0, 0, 0, 0, 0, 0, 0, [['MS', 4, 1, 0, 0, 1, [1]], ['AL', 4, 1, 0, 0, 1, [1]]]];
  assert.equal(recordDetails('tornado', 2011, multi, names).place, 'Mississippi and Alabama');
  assert.deepEqual(recordDetails('hail', 2024, [1, 8, 'LA', 19, 2, 30.13, -93.22], names), { place: 'Calcasieu Parish, Louisiana', date: 'January 8, 2024' });
  assert.equal(recordDetails('hail', 2024, [1, 8, 'TX', 999, 2, 0, 0], names).place, 'Texas', 'a county not in the outlines: the state');
});

test('"Draw in": the data draws over the entrance; still pictures are whole', () => {
  const el = { anim: { in: { kind: 'draw', dur: 2 } } };
  assert.equal(poseAt(el, { local: null, from: 0, to: null }).reveal, 1);
  assert.equal(poseAt(el, { local: 1, from: 0, to: 4 }).reveal, 0.5);
  assert.equal(poseAt(el, { local: 3, from: 0, to: 4 }).reveal, 1);
  assert.equal(poseAt({}, { local: 1, from: 0, to: 4 }).reveal, 1);
});

test('statistics templates: valid in every shape, the same pieces placed for each, nothing off the canvas', () => {
  for (const tp of STAT_TEMPLATES)
    for (const f of STAT_SHAPES) {
      const doc = statsDocument(tp.id, { theme: 'cinematic', year: 2024 }, f);
      assert.deepEqual(checkComposition(doc), [], `${tp.id} ${f}`);
      assert.equal(doc.elements.find((e) => e.type === 'template').hidden, true);
      assert.ok(doc.elements.some((e) => e.type === 'credit' && e.source?.data), `${tp.id}: the Data sources credit`);
      for (const m of doc.elements.filter((e) => e.type === 'statmap')) assert.ok(doc.elements.some((e) => e.type === 'legend' && e.source?.map === m.id), `${tp.id}: a legend for its map`);
      for (const g of STAT_SHAPES) {
        assert.ok(g === f || doc.variants[g], `${tp.id} ${f}: its own layout in ${g}`);
        const [w, h] = sizeIn(doc, g);
        for (const e of doc.elements.filter((x) => x.type !== 'template')) {
          const b = boxIn(doc, e, g);
          assert.ok(b.x >= -1 && b.y >= -1 && b.x + b.w <= w + 1 && b.y + b.h <= h + 1, `${tp.id} made in ${f}, shown in ${g}: ${e.name || e.type} outside ${JSON.stringify(b)}`);
        }
      }
      // Pieces don't overlap (apart from a legend's own place under its map).
      const boxes = doc.elements.filter((e) => e.type !== 'template').map((e) => ({ e, b: e.box }));
      for (let i = 0; i < boxes.length; i++)
        for (let j = i + 1; j < boxes.length; j++) {
          const [a, c] = [boxes[i].b, boxes[j].b];
          const ov = Math.max(0, Math.min(a.x + a.w, c.x + c.w) - Math.max(a.x, c.x)) * Math.max(0, Math.min(a.y + a.h, c.y + c.h) - Math.max(a.y, c.y));
          assert.ok(ov < 4, `${tp.id} ${f}: ${boxes[i].e.name} and ${boxes[j].e.name} overlap`);
        }
    }
});
test("a statistics template records its layout's elements (they go when the template is left)", () => {
  for (const t of STAT_TEMPLATES) {
    const d = statsDocument(t.id, { theme: 'broadcast', year: 2025, state: 'OK', from: '2011-04-25', to: '2011-04-28' }, '4x5');
    const own = d.elements.filter((e) => e.type !== 'template').map((e) => e.id);
    assert.deepEqual([...d.statsTemplate.ids].sort(), own.sort(), t.id);
  }
});

// QA ST-115: another year lays the template out again without taking your work away.
test('ST-115: laying a template out again keeps your elements and your changes to its pieces', () => {
  let d = statsDocument('sHail', { theme: 'broadcast', year: 2025 }, '4x5');
  const title = d.elements.find((e) => e.type === 'text' && e.statRole === 'title');
  const cards = d.elements.filter((e) => e.type === 'stat');
  const kicker = d.elements.find((e) => e.type === 'text' && e.statRole === 'kicker');
  // Your work: a text, a group of a rect and an image (one hidden, one locked), placed between layout pieces;
  // the title moved and recolored, the first card recolored, the second pinned, the kicker hidden; another shape's box.
  const mine = newElement('text', { name: 'QA YEAR SWITCH', text: 'QA YEAR SWITCH 17d', box: { x: 100, y: 900, w: 500, h: 80 } });
  const group = newElement('group', { name: 'My group', box: { x: 50, y: 50, w: 200, h: 200 } });
  const rect = newElement('rect', { name: 'Box', parent: group.id, hidden: true, box: { x: 50, y: 50, w: 100, h: 100 } });
  const img = newElement('image', { name: 'Logo', parent: group.id, locked: true, asset: 'brand:logo', box: { x: 150, y: 150, w: 100, h: 100 } });
  const at = d.elements.findIndex((e) => e.id === title.id);
  const els = [...d.elements];
  els.splice(at + 1, 0, group, rect, img);
  els.push(mine);
  d = { ...d, elements: els.map((e) => (e.id === title.id ? { ...e, box: { ...e.box, x: e.box.x + 40 }, style: { ...e.style, color: '#ff0000' } } : e.id === cards[0].id ? { ...e, style: { ...e.style, valueSize: 50 } } : e.id === cards[1]?.id ? { ...e, data: { ...e.data, mode: 'pinned', pinned: { version: 'v', at: 1, result: { value: 9 } } } } : e.id === kicker.id ? { ...e, hidden: true } : e)) };
  const sq = Object.keys(d.variants)[0];
  d = { ...d, variants: { ...d.variants, [sq]: { ...d.variants[sq], boxes: { ...d.variants[sq].boxes, [mine.id]: { x: 1, y: 2, w: 3, h: 4 } } } } };
  const out = relayout(d, statsDocument('sHail', { theme: 'broadcast', year: 2024 }, '4x5'));
  assert.deepEqual(checkComposition(out), []);
  // Yours: all there, unchanged, in the same order, with its other-shape box.
  for (const e of [mine, group, rect, img]) assert.deepEqual(out.elements.find((x) => x.id === e.id), d.elements.find((x) => x.id === e.id), e.name);
  const ids = out.elements.map((e) => e.id);
  const nTitle = out.elements.find((e) => e.type === 'text' && e.statRole === 'title');
  assert.equal(ids.indexOf(group.id), ids.indexOf(nTitle.id) + 1, 'the group stays just above the title');
  assert.ok(ids.indexOf(mine.id) > ids.indexOf(img.id));
  assert.deepEqual(out.variants[sq].boxes[mine.id], { x: 1, y: 2, w: 3, h: 4 });
  // The layout's pieces: the new year's data and words, with your changes.
  assert.deepEqual(out.statsTemplate.ids.length, d.statsTemplate.ids.length);
  assert.equal(nTitle.box.x, title.box.x + 40);
  assert.equal(nTitle.style.color, '#ff0000');
  const nCards = out.elements.filter((e) => e.type === 'stat');
  assert.equal(nCards[0].style.valueSize, 50);
  assert.match(nCards[0].label, /2024/, 'the recolored card still takes the new year');
  assert.equal(nCards[0].data.q.from, '2024-01-01');
  if (nCards[1]) assert.equal(nCards[1].data.mode, 'pinned', 'a pinned statistic keeps its numbers');
  assert.equal(out.elements.find((e) => e.type === 'text' && e.statRole === 'kicker').hidden, true);
  assert.match(out.elements.find((e) => e.type === 'text' && e.statRole === 'kicker').text, /2024/);
  // What you didn't touch follows the new layout exactly; and laying out again twice changes nothing more.
  const fresh = statsDocument('sHail', { theme: 'broadcast', year: 2024 }, '4x5');
  const again = relayout(out, statsDocument('sHail', { theme: 'broadcast', year: 2024 }, '4x5'));
  assert.equal(again.elements.length, out.elements.length);
  assert.equal(again.elements.find((e) => e.type === 'text' && e.statRole === 'title').style.color, '#ff0000');
  const untouched = (doc) => doc.elements.filter((e) => e.type === 'map' || e.type === 'statmap').map(({ id, ...e }) => e); // eslint-disable-line no-unused-vars
  assert.deepEqual(untouched(out), untouched(fresh));
});
test('ST-115: a project laid out before changes were recorded keeps your elements and colors', () => {
  const d0 = statsDocument('sHail', { theme: 'broadcast', year: 2025 }, '4x5');
  const { made, background, ...oldRecord } = d0.statsTemplate; // eslint-disable-line no-unused-vars
  const mine = newElement('text', { name: 'Mine', text: 'Mine', box: { x: 10, y: 10, w: 100, h: 40 } });
  const map = d0.elements.find((e) => e.type === 'statmap');
  const d = { ...d0, statsTemplate: oldRecord, elements: [...d0.elements.map((e) => (e.id === map?.id ? { ...e, style: { ...e.style, ramp: 'QA' } } : e)), mine] };
  const out = relayout(d, statsDocument('sHail', { theme: 'broadcast', year: 2024 }, '4x5'));
  assert.ok(out.elements.some((e) => e.id === mine.id));
  if (map) assert.equal(out.elements.find((e) => e.type === 'statmap').style.ramp, 'QA');
});

test('a state profile is about its state; an event recap about its dates', () => {
  const st = statsDocument('sState', { state: 'KS', year: 2025 }, '4x5');
  const qs = st.elements.filter(isStat).map((e) => e.data.q);
  assert.ok(qs.every((q) => q.states?.[0] === 'KS'));
  assert.ok(st.elements.some((e) => e.type === 'text' && /Kansas/.test(e.text)));
  const ev = statsDocument('sEvent', { from: '2013-05-18', to: '2013-05-21' }, '4x5');
  assert.ok(ev.elements.filter(isStat).every((e) => e.data.q.from === '2013-05-18' && e.data.q.to === '2013-05-21'));
  assert.ok(ev.elements.some((e) => e.text === 'May 18-21, 2013'));
});

// ---- Findings of the December 2026 engineering review (each test failed before its fix).
// Fixture: one tornado inside April 25-28 and one outside it every year, leap days in 2004
// and 2008, the switch from F to EF on February 1, 2007, and wind reports of every
// measurement type.
const fx2 = fixtureSource(
  {
    tornado: {
      2003: [T(4, 10, 1, [seg('OK', 1, 2)]), T(4, 26, 2, [seg('OK', 2, 4)])],
      2004: [T(2, 29, 1, [seg('OK', 1, 1)]), T(4, 10, 1, [seg('OK', 1, 1)]), T(4, 26, 1, [seg('OK', 1, 1)]), T(4, 27, 3, [seg('OK', 3, 9)])],
      2005: [T(4, 10, 1, [seg('OK', 1, 1)]), T(4, 26, 0, [seg('OK', 0, 1)])],
      2006: [T(4, 10, 2, [seg('OK', 2, 1)]), T(4, 26, 1, [seg('OK', 1, 1)])],
      2007: [T(1, 15, 4, [seg('OK', 4, 20)]), T(4, 10, 1, [seg('OK', 1, 1)]), T(4, 26, 2, [seg('OK', 2, 3)])],
      2008: [T(2, 29, 0, [seg('OK', 0, 1)]), T(4, 10, 1, [seg('OK', 1, 1)]), T(4, 26, 4, [seg('KS', 4, 30)])],
      2009: [T(4, 26, 1, [seg('OK', 1, 2)])],
    },
    hail: { 2008: [[5, 1, 'OK', 109, 3, 35.4, -97.5], [5, 2, 'KS', 173, 4.25, 37.7, -97.3], [5, 3, 'TX', 1, 1, 30, -98]] },
    wind: {
      2008: [
        [5, 1, 'NY', 1, 88, 'MS', 42, -75], // measured sustained: not a gust
        [5, 2, 'NY', 1, 70, 'MG', 42, -75],
        [5, 3, 'NY', 1, 95, 'EG', 42, -75],
        [5, 4, 'NY', 1, 60, 'ES', 42, -75],
        [5, 5, 'NY', 1, 0, '', 42, -75], // damage only, type not recorded
        [5, 6, 'PA', 1, 66, 'EG', 41, -77],
      ],
    },
  },
  {
    tornado: { first: 2003, last: 2009, states: ['KS', 'OK'] },
    hail: { first: 2008, last: 2008, states: ['KS', 'OK', 'TX'] },
    wind: { first: 2008, last: 2008, states: ['NY', 'PA'] },
  }
);

test('review 1: an average of the same dates uses only those dates in each year', async () => {
  const r = await runQuery({ hazard: 'tornado', from: '2009-04-25', to: '2009-04-28', compare: { kind: 'avg', from: 2003, to: 2008 } }, fx2);
  assert.equal(r.rows[0].value, 1);
  // One tornado on April 25-28 in each year but 2004 (two): 7 in 6 years. Whole Aprils would give 2.
  assert.ok(Math.abs(r.rows[0].compare.value - 7 / 6) < 1e-9, `got ${r.rows[0].compare.value}`);
  assert.equal(r.rows[0].compare.years, 6);
  assert.match(r.rows[0].compare.label, /2003-2008 average for the same dates/);
});

test('review 1: year to date against the same dates of earlier years', async () => {
  const r = await runQuery({ hazard: 'tornado', from: '2009-01-01', to: '2009-04-26', compare: { kind: 'avg', from: 2003, to: 2008 } }, fx2);
  assert.equal(r.rows[0].compare.value, 15 / 6); // Jan 1 to Apr 26: 2, 3, 2, 2, 3, 3
});

test('review 1: leap days: February 29 counts only in leap years, and never breaks a comparison', async () => {
  const feb = await runQuery({ hazard: 'tornado', from: '2008-02-01', to: '2008-02-29', compare: { kind: 'avg', from: 2003, to: 2007 } }, fx2);
  assert.equal(feb.rows[0].compare.unavailable, undefined, feb.rows[0].compare.unavailable);
  assert.equal(feb.rows[0].compare.value, 1 / 5); // only 2004 had one (Feb 29)
  const leap = await runQuery({ hazard: 'tornado', from: '2008-02-29', to: '2008-02-29', compare: { kind: 'avg', from: 2003, to: 2007 } }, fx2);
  assert.equal(leap.rows[0].compare.years, 1, 'only 2004 has a February 29');
  assert.equal(leap.rows[0].compare.value, 1);
  assert.ok(leap.provenance.limitations.some((l) => /February 29/.test(l)));
  const prev = await runQuery({ hazard: 'tornado', from: '2008-02-29', to: '2008-02-29', compare: { kind: 'prev' } }, fx2);
  assert.equal(prev.rows[0].compare.unavailable, undefined);
});

test('review 1: a period across the new year compares with the same dates across earlier new years', async () => {
  const r = await runQuery({ hazard: 'tornado', from: '2008-12-01', to: '2009-02-28', compare: { kind: 'avg', from: 2003, to: 2007 } }, fx2);
  assert.equal(r.rows[0].compare.unavailable, undefined, r.rows[0].compare.unavailable);
  assert.equal(r.rows[0].compare.value, 1 / 5); // Jan 15, 2007; Feb 29, 2004 and 2008 are outside Dec 1 - Feb 28
  assert.match(r.rows[0].compare.label, /2003\/04-2007\/08/);
  const long = await runQuery({ hazard: 'tornado', from: '2007-01-01', to: '2008-06-30', compare: { kind: 'avg', from: 2003, to: 2005 } }, fx2);
  assert.match(long.rows[0].compare.unavailable, /shorter than a year/);
});

test('review 1: comparison years outside the records are left out and said, never averaged as zero', async () => {
  const r = await runQuery({ hazard: 'tornado', from: '2009-04-25', to: '2009-04-28', compare: { kind: 'avg', from: 2000, to: 2004 } }, fx2);
  assert.equal(r.rows[0].compare.years, 2);
  assert.equal(r.rows[0].compare.value, 3 / 2);
  assert.match(r.rows[0].compare.label, /2003-2004/);
  assert.match(r.rows[0].compare.note || '', /2 of the 5 years/);
  const prev = await runQuery({ hazard: 'tornado', from: '2004-01-01', to: '2005-12-31', compare: { kind: 'prev' } }, fx2);
  assert.match(prev.rows[0].compare.unavailable || '', /before the records/);
  const yearly = await runQuery({ hazard: 'tornado', group: 'year', from: '2009-01-01', to: '2009-12-31', compare: { kind: 'avg', from: 2003, to: 2008 } }, fx2);
  assert.ok(yearly.error || yearly.rows.every((x) => x.compare?.unavailable), 'by year against an average is refused');
});

test('review 2: an F-only or EF-only choice limits counts, rankings, averages and totals', async () => {
  const all = await runQuery({ hazard: 'tornado', from: '2003-01-01', to: '2009-12-31' }, fx2);
  const ef = await runQuery({ hazard: 'tornado', scale: 'EF', from: '2003-01-01', to: '2009-12-31' }, fx2);
  const f = await runQuery({ hazard: 'tornado', scale: 'F', from: '2003-01-01', to: '2009-12-31' }, fx2);
  assert.equal(all.rows[0].value, 17);
  assert.equal(ef.rows[0].value, 6);
  assert.equal(f.rows[0].value, 11);
  const byState = await runQuery({ hazard: 'tornado', scale: 'EF', group: 'state', from: '2003-01-01', to: '2009-12-31' }, fx2);
  assert.equal(rowOf(byState, 'OK').value, 5);
  assert.equal(rowOf(byState, 'KS').value, 1);
  const len = await runQuery({ hazard: 'tornado', measure: 'len', scale: 'EF', from: '2003-01-01', to: '2009-12-31' }, fx2);
  assert.equal(len.rows[0].value, 1 + 3 + 1 + 1 + 30 + 2);
  // EF ratings began February 1, 2007: 2007 to 2009 is three years (2007 in part).
  const per = await runQuery({ hazard: 'tornado', measure: 'perYear', scale: 'EF', from: '2003-01-01', to: '2009-12-31' }, fx2);
  assert.equal(per.rows[0].value, 2);
  assert.ok(per.provenance.limitations.some((l) => /Enhanced Fujita/.test(l) && /February 1, 2007/.test(l)));
  const none = await runQuery({ hazard: 'tornado', scale: 'EF', from: '2003-01-01', to: '2006-12-31' }, fx2);
  assert.match(none.error || '', /EF scale/);
});

test('review 3: measured gusts, estimated gusts and sustained winds are told apart', async () => {
  const q = { hazard: 'wind', measure: 'max', states: ['NY'], from: '2008-01-01', to: '2008-12-31' };
  const mg = await runQuery(q, fx2);
  assert.equal(mg.rows[0].value, 70, 'the highest measured gust is not the 88 kt sustained wind');
  assert.match(mg.measure.about, /measured gust/i);
  const legacy = await runQuery({ ...q, windType: 'measured' }, fx2);
  assert.equal(legacy.rows[0].value, 70, 'older saved queries asking for measured gusts get measured gusts');
  const ms = await runQuery({ ...q, windTypes: ['MS'] }, fx2);
  assert.equal(ms.rows[0].value, 88);
  assert.match(ms.measure.about, /sustained/i);
  const any = await runQuery({ ...q, windType: 'any' }, fx2);
  assert.equal(any.rows[0].value, 95);
  assert.doesNotMatch(any.measure.about, /gust/i, 'any type includes sustained winds, so it is not called a gust');
  const gusts = await runQuery({ hazard: 'wind', windTypes: ['MG', 'EG'], from: '2008-01-01', to: '2008-12-31' }, fx2);
  assert.equal(gusts.rows[0].value, 3);
  const fast = await runQuery({ hazard: 'wind', windTypes: ['EG'], min: 65, from: '2008-01-01', to: '2008-12-31' }, fx2);
  assert.equal(fast.rows[0].value, 2);
  const unk = await runQuery({ hazard: 'wind', windTypes: ['U'], from: '2008-01-01', to: '2008-12-31' }, fx2);
  assert.equal(unk.rows[0].value, 1);
  const pa = await runQuery({ ...q, states: ['PA'] }, fx2);
  assert.equal(pa.rows[0].status, 'unknown');
  assert.match(pa.rows[0].text, /No measured gusts/);
});

test('review 4: a maximum never falls below the requested minimum', async () => {
  const hail = await runQuery({ hazard: 'hail', measure: 'max', min: 4, group: 'state', from: '2008-01-01', to: '2008-12-31' }, fx2);
  assert.equal(rowOf(hail, 'KS').value, 4.25);
  assert.equal(rowOf(hail, 'OK').status, 'zero', 'a 3-inch stone is not a 4-inch-or-larger record');
  assert.equal(rowOf(hail, 'OK').value, null);
  const torn = await runQuery({ hazard: 'tornado', measure: 'max', scale: 'EF', min: 4, group: 'state', from: '2008-01-01', to: '2008-12-31' }, fx2);
  assert.equal(rowOf(torn, 'KS').value, 4);
  assert.equal(rowOf(torn, 'OK').status, 'zero');
  const wind = await runQuery({ hazard: 'wind', measure: 'max', min: 74, states: ['NY'], from: '2008-01-01', to: '2008-12-31' }, fx2);
  assert.equal(wind.rows[0].status, 'zero', 'no measured gust of 74 kt or more');
});

test('review 5: rating limits: whole tracks nationally, the state segment in a state, the area in a region', async () => {
  // fx: Apr 10, 2007 is EF3 overall, EF3 in Oklahoma, EF2 in Kansas (30 + 12 miles).
  const nat = await runQuery({ hazard: 'tornado', measure: 'len', min: 3, from: '2007-01-01', to: '2007-12-31' }, fx);
  assert.equal(nat.rows[0].value, 20 + 42, 'national totals use whole tracks');
  const weak = await runQuery({ hazard: 'tornado', max: 2, from: '2007-01-01', to: '2007-12-31' }, fx);
  assert.equal(weak.rows[0].value, 2, 'an EF3 tornado is not "EF2 or weaker" nationally because of its Kansas segment');
  const weakLen = await runQuery({ hazard: 'tornado', measure: 'len', max: 2, from: '2007-01-01', to: '2007-12-31' }, fx);
  assert.equal(Math.round(weakLen.rows[0].value * 10) / 10, 5.2, 'unrated tornadoes are left out under a rating limit');
  const ks = await runQuery({ hazard: 'tornado', min: 3, states: ['KS'], from: '2007-01-01', to: '2007-12-31' }, fx);
  assert.equal(ks.rows[0].value, 0, "in Kansas it's EF2");
  const region = await runQuery({ hazard: 'tornado', max: 2, states: ['OK', 'KS'], from: '2007-01-01', to: '2007-12-31' }, fx);
  assert.equal(region.rows[0].value, 1, 'in Oklahoma and Kansas together it is EF3 (Feb 1 is the only EF2-or-weaker rated one)');
  // The map applies the same rule as the statistics.
  const ev = await loadEvents({ hazard: 'tornado', from: '2007-01-01', to: '2007-12-31', states: ['KS'], min: 3 }, fx, 2007);
  assert.equal(ev.total, ks.rows[0].value);
  const words = eventWords({ hazard: 'tornado', from: '2007-01-01', to: '2007-12-31', states: ['KS'], min: 3 }, ev);
  assert.match(words.credit, /rating in the chosen state/i);
});

test('review 5: event layers: "measured gusts" are measured gusts', async () => {
  const ev = await loadEvents({ hazard: 'wind', from: '2008-01-01', to: '2008-12-31', states: ['NY'], measured: true }, fx2, 2008);
  assert.deepEqual(ev.items.map((x) => x.v), [81], 'the 88 kt sustained wind is not a measured gust (70 kt = 81 mph)');
});

test('review 6: files of another dataset version are not mixed in', async () => {
  const files = (ixV, cubeV) => ({
    'x/index.json': { version: ixV, format: 2, source: { name: 'F', url: '', updated: '' }, coverage: { hail: { first: 2008, last: 2008, states: ['OK'] } } },
    'x/cube-hail.f2.json': { v: cubeV, format: 2, cells: { 2008: { US: { 5: encodeAgg(addHail(emptyAgg('hail'), [5, 1, 'OK', 1, 2, 0, 0], 2008, 0)) } } } },
  });
  const served = [];
  const make = (sets) =>
    createStatsStore({
      base: 'x',
      fetchFn: async (u) => {
        served.push(u);
        const path = u.split('?')[0];
        const f = (sets.length > 1 && served.filter((s) => s.startsWith('x/index.json')).length > 1 ? sets[1] : sets[0])[path];
        return f ? { ok: true, status: 200, text: async () => JSON.stringify(f) } : { ok: false, status: 404 };
      },
    });
  // The page has the old index; the server already has new files: the store notices, reloads the index, and answers from one version.
  const s1 = make([files('A', 'B'), files('B', 'B')]);
  const r1 = await s1.query({ hazard: 'hail', from: '2008-01-01', to: '2008-12-31' });
  assert.equal(r1.error, undefined, r1.error);
  assert.equal(r1.provenance.version, 'B');
  assert.ok(served.some((u) => /cube-hail\.f2\.json\?v=/.test(u)), 'files are asked for by version');
  // A file that stays on another version is an error, not a mixed answer.
  served.length = 0;
  const s2 = make([files('A', 'B')]);
  const r2 = await s2.query({ hazard: 'hail', from: '2008-01-01', to: '2008-12-31' });
  assert.match(r2.error || '', /updated|version/i);
});

// ---- the built records against SPC's own files
const spcDir = process.argv[2] || process.env.SPC_DIR;
const nodeStore = createStatsStore({
  base: 'public/data/stats',
  fetchFn: async (u) => {
    const p = u.split('?')[0];
    if (!existsSync(p)) return { ok: false, status: 404 };
    const text = readFileSync(p, 'utf8');
    return { ok: true, text: async () => text };
  },
});
const csv = (file) => {
  const [h, ...rows] = readFileSync(join(spcDir, file), 'utf8').trim().split(/\r?\n/);
  const c = Object.fromEntries(h.split(',').map((x, i) => [x, i]));
  return rows.map((l) => {
    const v = l.split(',');
    return (k) => v[c[k]];
  });
};
if (spcDir && existsSync(join(spcDir, '1950-2025_all_tornadoes.csv'))) {
  const torn = csv('1950-2025_all_tornadoes.csv');
  const hail = csv('1955-2025_hail.csv');
  const wind = csv('1955-2025_wind.csv');
  const q = (x) => nodeStore.query(x);
  test('SPC: national tornado counts by year equal whole-track records (1950, 1974, 2011, 2024)', async () => {
    for (const y of [1950, 1974, 2011, 2024]) {
      const want = torn.filter((g) => g('sg') === '1' && +g('yr') === y).length;
      const got = await q({ hazard: 'tornado', from: `${y}-01-01`, to: `${y}-12-31` });
      assert.equal(got.rows[0].value, want, String(y));
    }
  });
  test("SPC: state tornado counts follow SPC's rule (state records: sn = 1)", async () => {
    // Every state, three years (SPC's numbers repeat in a few records: at most one state-year may differ by one).
    let off = 0;
    for (const y of [1974, 2011, 2024]) {
      const want = {};
      for (const g of torn) if (+g('yr') === y && g('sn') === '1') want[g('st')] = (want[g('st')] || 0) + 1;
      const got = await q({ hazard: 'tornado', group: 'state', from: `${y}-01-01`, to: `${y}-12-31` });
      for (const [st, n] of Object.entries(want)) {
        const v = rowOf(got, st)?.value;
        if (v !== n) off += Math.abs((v || 0) - n);
      }
    }
    assert.equal(off, 0);
  });
  test('SPC: 2011 tornado deaths by state (sn = 1) and nationally (sg = 1)', async () => {
    let nat = 0;
    let al = 0;
    for (const g of torn) {
      if (+g('yr') !== 2011) continue;
      if (g('sg') === '1') nat += +g('fat');
      if (g('sn') === '1' && g('st') === 'AL') al += +g('fat');
    }
    assert.equal((await q({ hazard: 'tornado', measure: 'fat', from: '2011-01-01', to: '2011-12-31' })).rows[0].value, nat);
    assert.equal(rowOf(await q({ hazard: 'tornado', measure: 'fat', group: 'state', from: '2011-01-01', to: '2011-12-31' }), 'AL').value, al);
  });
  test('SPC: EF ratings in 2024 (national, whole tracks)', async () => {
    const want = {};
    for (const g of torn) if (+g('yr') === 2024 && g('sg') === '1') want[g('mag')] = (want[g('mag')] || 0) + 1;
    const got = await q({ hazard: 'tornado', group: 'class', from: '2024-01-01', to: '2024-12-31' });
    for (const [mag, n] of Object.entries(want)) assert.equal(rowOf(got, mag === '-9' ? 'EFU' : `EF${mag}`).value, n, mag);
  });
  test('SPC: largest hail by state, 1955-2025 (TX, KS, NE, SD)', async () => {
    const want = {};
    for (const g of hail) want[g('st')] = Math.max(want[g('st')] || 0, Number(g('mag')));
    const got = await q({ hazard: 'hail', measure: 'max', group: 'state' });
    for (const st of ['TX', 'KS', 'NE', 'SD', 'OK']) assert.equal(rowOf(got, st).value, want[st], st);
    assert.equal(got.rows[0].value, Math.max(...Object.values(want)));
  });
  test('SPC: hail reports in 2023 by state, minus exact duplicates', async () => {
    const seen = new Set();
    const want = {};
    for (const g of hail) {
      if (+g('yr') !== 2023) continue;
      const k = [g('date'), g('time'), g('st'), g('slat'), g('slon'), g('mag')].join('|');
      if (seen.has(k)) continue;
      seen.add(k);
      want[g('st')] = (want[g('st')] || 0) + 1;
    }
    const got = await q({ hazard: 'hail', group: 'state', from: '2023-01-01', to: '2023-12-31' });
    for (const st of ['TX', 'KS', 'MN', 'CO']) assert.equal(rowOf(got, st).value, want[st], st);
  });
  test('SPC: highest measured gust (MG only), Texas 2006-2025 and New York 2017', async () => {
    // Computed here from the csv alone (not from Studio's aggregation code).
    const best = (st, y0, y1, types) => {
      let v = 0;
      for (const g of wind) if (+g('yr') >= y0 && +g('yr') <= y1 && g('st') === st && types.includes(g('mt'))) v = Math.max(v, Math.round(Number(g('mag'))));
      return v;
    };
    assert.equal((await q({ hazard: 'wind', measure: 'max', states: ['TX'], from: '2006-01-01', to: '2025-12-31' })).rows[0].value, best('TX', 2006, 2025, ['MG']));
    const ny = await q({ hazard: 'wind', measure: 'max', states: ['NY'], from: '2017-01-01', to: '2017-12-31' });
    assert.equal(ny.rows[0].value, best('NY', 2017, 2017, ['MG']));
    assert.notEqual(ny.rows[0].value, best('NY', 2017, 2017, ['MG', 'MS']), 'New York 2017: a sustained wind was higher than any measured gust');
    const ms = await q({ hazard: 'wind', measure: 'max', windTypes: ['MS'], states: ['NY'], from: '2017-01-01', to: '2017-12-31' });
    assert.equal(ms.rows[0].value, best('NY', 2017, 2017, ['MS']));
  });
  test('SPC: April 25-28, 2011 against the 1991-2020 average of the same dates', async () => {
    let n2011 = 0;
    let base = 0;
    for (const g of torn) {
      if (g('sg') !== '1' || +g('mo') !== 4 || +g('dy') < 25 || +g('dy') > 28) continue;
      if (+g('yr') === 2011) n2011++;
      if (+g('yr') >= 1991 && +g('yr') <= 2020) base++;
    }
    const got = await q({ hazard: 'tornado', from: '2011-04-25', to: '2011-04-28', compare: { kind: 'avg', from: 1991, to: 2020 } });
    assert.equal(got.rows[0].value, n2011);
    assert.ok(Math.abs(got.rows[0].compare.value - base / 30) < 1e-9, `${got.rows[0].compare.value} vs ${base / 30}`);
  });
  test('SPC: EF-only and F-only tornado counts, 2000-2010 (EF from February 1, 2007)', async () => {
    let ef = 0;
    let f = 0;
    for (const g of torn) {
      if (g('sg') !== '1' || +g('yr') < 2000 || +g('yr') > 2010) continue;
      if (g('date') >= '2007-02-01') ef++;
      else f++;
    }
    assert.equal((await q({ hazard: 'tornado', scale: 'EF', from: '2000-01-01', to: '2010-12-31' })).rows[0].value, ef);
    assert.equal((await q({ hazard: 'tornado', scale: 'F', from: '2000-01-01', to: '2010-12-31' })).rows[0].value, f);
  });
  test('SPC: hail of 4 inches or larger in 2010, by state: none below 4 inches', async () => {
    const want = {};
    for (const g of hail) if (+g('yr') === 2010 && Number(g('mag')) >= 4) want[g('st')] = Math.max(want[g('st')] || 0, Number(g('mag')));
    const got = await q({ hazard: 'hail', measure: 'max', min: 4, group: 'state', from: '2010-01-01', to: '2010-12-31' });
    for (const r of got.rows) {
      if (want[r.key]) assert.equal(r.value, want[r.key], r.key);
      else assert.ok(r.status === 'zero' && r.value == null, `${r.key}: ${r.value}`);
    }
  });
  test('SPC: tornadoes rated (E)F2 or weaker nationally in 2011 (whole-track ratings)', async () => {
    let want = 0;
    for (const g of torn) if (g('sg') === '1' && +g('yr') === 2011 && +g('mag') >= 0 && +g('mag') <= 2) want++;
    assert.equal((await q({ hazard: 'tornado', max: 2, from: '2011-01-01', to: '2011-12-31' })).rows[0].value, want);
  });
  test('SPC: wind reports of 65 kt or more in 2020 (summary classes) equal the records', async () => {
    const seen = new Set();
    let want = 0;
    for (const g of wind) {
      if (+g('yr') !== 2020) continue;
      const k = [g('date'), g('time'), g('st'), g('slat'), g('slon'), g('mag'), g('mt')].join('|');
      if (seen.has(k)) continue;
      seen.add(k);
      if (Math.round(Number(g('mag'))) >= 65) want++;
    }
    const got = await q({ hazard: 'wind', min: 65, from: '2020-01-01', to: '2020-12-31' });
    assert.equal(got.tier, 'summary');
    assert.equal(got.rows[0].value, want);
  });
  test('SPC: longest tornado track on record', async () => {
    let want = 0;
    for (const g of torn) if (g('sg') === '1') want = Math.max(want, Number(g('len')));
    const got = await q({ hazard: 'tornado', measure: 'maxLen' });
    assert.equal(got.rows[0].value, want);
  });
  test('summary and records agree on real data (2011 by state, hail 2015 by month, wind 1998 classes)', async () => {
    const src = await nodeStore.source();
    for (const x of [
      { hazard: 'tornado', group: 'state', measure: 'max', from: '2011-01-01', to: '2011-12-31' },
      { hazard: 'tornado', group: 'month', measure: 'fat', from: '2011-01-01', to: '2011-12-31' },
      { hazard: 'hail', group: 'month', measure: 'max', from: '2015-01-01', to: '2015-12-31' },
      { hazard: 'wind', group: 'class', from: '1998-01-01', to: '1998-12-31' },
    ]) {
      const a = await runQuery(x, src);
      const b = await runQuery(x, src, { forceRecords: true });
      assert.deepEqual(a.rows.map((r) => [r.key, r.value, r.status]), b.rows.map((r) => [r.key, r.value, r.status]), JSON.stringify(x));
    }
  });
} else console.log('(SPC csv folder not given: the checks against the raw records were skipped)');

test('event layers: dates, states, ratings, sizes and measured gusts filter the records', async () => {
  const ev = (p) => loadEvents({ ...eventDefaults(p.hazard || 'tornado', 2007).events, ...p }, fx, 2007);
  const all = await ev({});
  assert.equal(all.total, 5);
  assert.deepEqual(all.items.map((x) => x.mag), [-9, 0, 2, 3, 4], 'weakest first, so the strongest draw on top');
  const ok = await ev({ states: ['OK'] });
  assert.equal(ok.total, 3, 'a tornado that touched the state counts');
  assert.equal((await ev({ states: ['OK'], min: 3 })).total, 2);
  assert.equal((await ev({ from: '2007-04-10', to: '2007-04-11' })).total, 2);
  const jan = all.items.find((x) => x.mo === 1);
  const feb = all.items.find((x) => x.mo === 2);
  assert.equal(jan.ef, false, 'F before February 1, 2007');
  assert.equal(feb.ef, true);
  assert.deepEqual(jan.a, [-97, 35]);
  assert.deepEqual(jan.b, [-96.9, 35.1]);
  assert.equal((await ev({ hazard: 'hail', min: 2 })).total, 2);
  assert.equal((await ev({ hazard: 'hail', states: ['KS'] })).total, 1);
  const measured = await ev({ hazard: 'wind', measured: true });
  assert.equal(measured.total, 1);
  assert.equal(measured.items[0].v, 70, '61 knots is 70 mph');
  assert.equal((await ev({ hazard: 'wind', min: 65 })).total, 2, 'damage-only reports have no speed to meet a minimum');
});

test('event layers: settings that cannot be drawn say why; the words say what a mark is', async () => {
  const base = eventDefaults('tornado', 2025).events;
  assert.equal(eventProblem(base), null);
  assert.match(eventProblem({ ...base, from: '2025-05-01', to: '2025-04-01' }), /after/);
  assert.match(eventProblem({ ...base, from: '1990-01-01' }), /up to 30 years/);
  assert.match(eventProblem({ ...base, hazard: 'hail', from: '1950-01-01', to: '1950-12-31' }), /from 1955/);
  assert.match(eventProblem({ ...base, to: '2026-03-01' }), /to 2025/);
  await assert.rejects(loadEvents({ ...base, from: 'x' }, fx, 2025), /dates/);
  const t = eventWords({ ...base, from: '2007-01-01', to: '2007-12-31' }, await loadEvents({ ...base, from: '2007-01-01', to: '2007-12-31' }, fx, 2007));
  assert.match(t.credit, /straight lines/);
  assert.match(t.credit, /not surveyed paths/);
  assert.equal(t.scale, '(E)F', 'a period across February 2007 is (E)F');
  assert.match(eventWords({ ...base, hazard: 'hail' }, { total: 1, items: [] }).title, /^1 hail report,/);
  // What's left out is said: dates, place, smallest shown.
  const sc = eventWords({ ...base, from: '2011-04-25', to: '2011-04-28', states: ['AL'], min: 3 }, { total: 18, items: [{ ef: true }] });
  assert.equal(sc.scope, 'Apr 25-28, 2011 · Alabama · EF3 or stronger');
  assert.match(sc.credit, /^Tornado tracks \(Apr 25-28, 2011 · Alabama · EF3 or stronger\)/);
  assert.equal(eventWords({ ...base, hazard: 'wind', measured: true, min: 65 }, { total: 2, items: [] }).scope, '2025 · 65 mph or more · measured gusts');
  assert.match(eventWords({ ...base, hazard: 'wind' }, { total: 3, items: [] }).what, /estimated/);
});

test('event layers agree with the summaries (real records, April 27, 2011, and Oklahoma in 2013)', async () => {
  const src = await nodeStore.source();
  for (const p of [{ from: '2011-04-27', to: '2011-04-27' }, { from: '2013-01-01', to: '2013-12-31', states: ['OK'] }, { from: '2011-04-25', to: '2011-04-28', min: 4 }]) {
    const ev = await loadEvents({ hazard: 'tornado', states: [], min: null, ...p }, nodeStore, 2025);
    const q = await runQuery({ hazard: 'tornado', from: p.from, to: p.to, states: p.states, min: p.min ?? undefined }, src);
    assert.equal(ev.total, q.rows[0].value, JSON.stringify(p));
  }
  const hail = await loadEvents({ hazard: 'hail', from: '2025-05-01', to: '2025-05-31', states: ['TX'], min: 2 }, nodeStore, 2025);
  const hq = await runQuery({ hazard: 'hail', from: '2025-05-01', to: '2025-05-31', states: ['TX'], min: 2 }, src);
  assert.equal(hail.total, hq.rows[0].value);
});

test('store: a year of records is let go past the budget', async () => {
  const small = createStatsStore({
    base: 'public/data/stats',
    budget: 3e6,
    fetchFn: async (u) => ({ ok: true, text: async () => readFileSync(u.split('?')[0], 'utf8') }),
  });
  for (const y of [2019, 2020, 2021, 2022, 2023, 2024]) await small.year('hail', y);
  assert.ok(small.bytes() <= 3e6, `held ${small.bytes()}`);
  assert.ok(small.yearsHeld() < 6);
});

// ---- preliminary year (NWS damage surveys, prelim.js): never mixed or compared with final years
// Two square "states": A from -100 to -99, B from -99 to -98 (lat 35 to 36).
const sq = (st, x0) => ({ st, rings: [[[x0, 35], [x0 + 1, 35], [x0 + 1, 36], [x0, 36], [x0, 35]]], box: [x0, 35, x0 + 1, 36] });
const SHAPES = [sq('AA', -100), sq('BB', -99)];
const survey = (ef, t, path, extra = {}) => ({ attributes: { efscale: ef, starttime: t, endtime: t + 10 * 60e3, length: extra.len ?? 10, width: 100, injuries: extra.inj || 0, fatalities: 0, startlon: path[0][0], startlat: path[0][1], endlon: path.at(-1)[0], endlat: path.at(-1)[1] }, geometry: { paths: [path] } });
const t0 = Date.UTC(2026, 4, 20, 22); // May 20, 2026, 4 pm CST
test('prelim: wind damage and N/A surveys are left out; EFU is an unknown rating', () => {
  const t = tornadoesOf([survey('EF2', t0, [[-99.8, 35.5], [-99.6, 35.5]]), survey('TSTM/Wind', t0, [[-99.5, 35.5], [-99.4, 35.5]]), survey('N/A', t0, [[-99.5, 35.6], [-99.4, 35.6]]), survey('EFU', t0 + 3600e3, [[-99.9, 35.2], [-99.85, 35.2]])]);
  assert.deepEqual(t.map((x) => x.mag), [2, -9]);
});
test('prelim: one tornado surveyed by two offices is joined (ends where and when the next starts)', () => {
  const a = survey('EF1', t0, [[-99.5, 35.5], [-99.1, 35.5]], { len: 22 });
  const b = survey('EF3', t0 + 12 * 60e3, [[-99.1, 35.5], [-98.7, 35.5]], { len: 23, inj: 2 });
  const far = survey('EF0', t0 + 12 * 60e3, [[-98.2, 35.9], [-98.1, 35.9]]);
  const t = tornadoesOf([a, b, far]);
  assert.equal(t.length, 2);
  assert.equal(t[0].mag, 3);
  assert.equal(t[0].len, 45);
  assert.equal(t[0].inj, 2);
});
test('prelim: states come from the path, with each state\'s share of the length', () => {
  const s = statesAlong(SHAPES, [[-99.5, 35.5], [-98.5, 35.5]]);
  assert.deepEqual(s.map((x) => x[0]), ['AA', 'BB']);
  assert.ok(Math.abs(s[0][1] - 0.5) < 0.05 && Math.abs(s[1][1] - 0.5) < 0.05);
  const rows = rowsOf(tornadoesOf([survey('EF2', t0, [[-99.5, 35.5], [-98.5, 35.5]], { len: 56 })]), SHAPES, 2026);
  assert.equal(rows.length, 1);
  assert.deepEqual(rows[0].slice(0, 5), [5, 20, 16 * 60, 3, 2]);
  assert.deepEqual(rows[0][14].map((g) => [g[0], g[1]]), [['AA', 2], ['BB', 2]]);
});
test('prelim: a year after the final records reads the surveys, says so, and compares with nothing', async () => {
  const rows = rowsOf(tornadoesOf([survey('EF2', t0, [[-99.5, 35.5], [-98.5, 35.5]]), survey('EF4', t0 + 86400e3, [[-99.8, 35.2], [-99.7, 35.3]])]), SHAPES, 2026);
  const asked = [];
  const src = { ...fx, year: async (h, y) => (asked.push(y), y === 2026 ? rows : fx.year(h, y)), prelim: { tornado: { first: 2026, last: 2026, source: { name: 'Survey fixture', url: 'about:blank' }, asOf: () => '2026-12-03T12:00:00Z' } } };
  const r = await runQuery({ hazard: 'tornado', measure: 'max', group: 'state', from: '2026-01-01', to: '2026-12-31', compare: { kind: 'prev' } }, src);
  assert.ok(!r.error, r.error);
  assert.equal(r.provenance.status, 'preliminary');
  assert.match(r.provenance.credit, /Survey fixture, 2026 \(preliminary, as of .*incomplete\)/);
  assert.equal(r.rows.find((x) => x.key === 'AA').value, 4);
  assert.equal(r.rows.find((x) => x.key === 'BB').value, 2);
  assert.ok(r.rows.every((x) => !x.compare), 'no comparison with final years');
  assert.ok(r.provenance.limitations.some((x) => /Comparisons use the final records only/.test(x)));
  assert.deepEqual([...new Set(asked)], [2026]);
  // A period that starts in the final years stops at them (and says the next year is preliminary).
  const mixed = await runQuery({ hazard: 'tornado', from: '2007-01-01', to: '2026-12-31' }, src);
  assert.ok(!mixed.error, mixed.error);
  assert.equal(mixed.provenance.status, 'final');
  assert.ok(mixed.provenance.limitations.some((x) => /2026 is preliminary/.test(x)));
  // Hail has no preliminary year.
  const hail = await runQuery({ hazard: 'hail', from: '2026-01-01', to: '2026-12-31' }, src);
  assert.ok(hail.error);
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
