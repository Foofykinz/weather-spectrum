// Tests for what saving says could mislead (plan L7: src/studio/composition/advice.js): a piece
// without its time, a map of colored data without its key, sample words left in. Never a block:
// the function only lists them.
// Run: node scripts/test-advice.mjs
import assert from 'node:assert/strict';
import { exportAdvice, saysWhen, SAMPLE_LINES } from '../src/studio/composition/advice.js';
import { newElement } from '../src/studio/composition/document.js';
import { PRESETS, presetElements } from '../src/studio/composition/presets.js';
import { PLACEHOLDER } from '../src/studio/composition/library/starts.js';

let passed = 0;
const failures = [];
function test(name, fn) {
  try {
    fn();
    passed++;
    console.log('  ok  ', name);
  } catch (e) {
    failures.push(name);
    console.log('  FAIL', name, '\n       ', e.message);
  }
}
const doc = (...elements) => ({ elements });
const kinds = (d, o) => exportAdvice(d, o).map((a) => a.kind).sort();
const text = (t, more = {}) => newElement('text', { text: t, ...more });
const radarMap = (more = {}) => newElement('map', { id: 'm1', name: 'Radar map', map: { view: { w: -100, e: -90, s: 30, n: 40 }, basemap: 'plain', layers: [{ ref: 'radar' }] }, ...more });
const needsKey = { mapNeedsKey: (m) => (m.map.layers || []).some((l) => l.ref && l.ref !== 'satellite') };

console.log('Time');
test('a map of weather with nothing saying when: one warning, on the map', () => {
  const a = exportAdvice(doc(radarMap(), newElement('legend', { source: { map: 'm1' } }), text('Storms ahead')), needsKey);
  assert.deepEqual(a.map((x) => x.kind), ['time']);
  assert.equal(a[0].id, 'm1');
  assert.match(a[0].message, /says when/);
});
test('a date in the words, a times element, or a template: no warning', () => {
  const base = [radarMap(), newElement('legend', { source: { map: 'm1' } })];
  assert.deepEqual(kinds(doc(...base, text('Storms on May 6, 2024')), needsKey), []);
  assert.deepEqual(kinds(doc(...base, newElement('validity', { source: { map: 'm1' } })), needsKey), []);
  assert.deepEqual(kinds(doc(...base, newElement('template', { template: 'bRadar' })), needsKey), []);
  assert.deepEqual(kinds(doc(...base, text('Updated 4:30 PM CST')), needsKey), []);
  assert.deepEqual(kinds(doc(...base, text('SPC Day 1, 1630Z')), needsKey), []);
});
test('a date only in the credit line is not enough (it can be when the data was read)', () => {
  const credit = newElement('credit', { source: { data: true } });
  const a = exportAdvice(doc(radarMap(), newElement('legend', { source: { map: 'm1' } }), credit), { ...needsKey, wordsOf: (e) => (e.type === 'credit' ? 'Data: NWS (read Dec 9, 2026)' : null) });
  assert.deepEqual(a.map((x) => x.kind), ['time']);
});
test('words bound to data count as drawn (wordsOf), over the stored text', () => {
  const t = text('', { source: { template: 'time' } });
  assert.deepEqual(kinds(doc(radarMap(), newElement('legend', { source: { map: 'm1' } }), t), { ...needsKey, wordsOf: (e) => (e.source?.template ? 'Valid until 7:45 PM CST' : null) }), []);
});
test("a map that draws its own time (a radar pane) dates the piece; a legend part's fact lines count as its words", () => {
  const key = newElement('legend', { source: { map: 'm1', template: true } });
  assert.deepEqual(kinds(doc(radarMap(), key), { ...needsKey, mapSaysWhen: () => true }), []);
  assert.deepEqual(kinds(doc(radarMap(), key), { ...needsKey, wordsOf: (e) => (e.type === 'legend' ? 'Flood Warning until 9:00 PM EST' : null) }), []);
  assert.deepEqual(kinds(doc(radarMap(), key), needsKey), ['time']);
});
test('statistics parts state their period unless that line is turned off', () => {
  const chart = newElement('chart');
  assert.deepEqual(kinds(doc(chart)), []);
  assert.deepEqual(kinds(doc({ ...chart, note: 'off' })), ['time']);
  assert.deepEqual(kinds(doc({ ...chart, note: 'Tornadoes, 2011' })), []);
  const stat = newElement('stat');
  assert.deepEqual(kinds(doc({ ...stat, sub: 'off' })), ['time']);
});
test('no weather data (only words and shapes): nothing to date', () => {
  assert.deepEqual(kinds(doc(text('Stay weather aware'), newElement('rect'))), []);
  assert.deepEqual(kinds(doc(newElement('map'))), [], 'a basemap with no data layers');
});
test('hidden elements neither need nor give a time', () => {
  assert.deepEqual(kinds(doc({ ...radarMap(), hidden: true })), []);
  assert.deepEqual(kinds(doc(radarMap(), newElement('legend', { source: { map: 'm1' } }), text('May 6, 2024', { hidden: true })), needsKey), ['time']);
});
test('saysWhen: dates and times read, ordinary words do not', () => {
  for (const t of ['April 27-28, 2024', 'Dec. 10', '2021-12-10', '12:33 AM CST', '1630Z', '7 PM', 'Monday', 'Tonight', 'Oklahoma, 2024', '5/6/24']) assert.ok(saysWhen(t), t);
  for (const t of ['Where the tornadoes were', 'Satellite view', 'Highest surveyed rating in each county', 'EF4 near Bartlesville', '40 mph gusts', 'May cause damage']) assert.ok(!saysWhen(t), t);
});

console.log('Legend');
test('a statistics map with no key: warned; with its own key: not', () => {
  const sm = newElement('statmap', { id: 's1' });
  assert.deepEqual(kinds(doc(sm)), ['legend']);
  assert.deepEqual(kinds(doc(sm, newElement('legend', { source: { map: 's1' } }))), []);
  assert.deepEqual(kinds(doc(sm, newElement('legend', { source: { map: 'other' } }))), ['legend'], 'a key for another map does not count');
  assert.deepEqual(kinds(doc(sm, newElement('legend', { source: { map: 's1' }, hidden: true }))), ['legend'], 'a hidden key does not count');
});
test('a map whose layers need a key (Studio says which): warned; satellite alone: not', () => {
  const t = text('May 6, 2024');
  assert.deepEqual(kinds(doc(radarMap(), t), needsKey), ['legend']);
  assert.deepEqual(kinds(doc(radarMap({ map: { view: { w: -100, e: -90, s: 30, n: 40 }, basemap: 'plain', layers: [{ ref: 'satellite' }] } }), t), needsKey), []);
});
test("a second map of the same data (a design's closer view) is read with the first map's key", () => {
  const t = text('May 6, 2024');
  const key = newElement('legend', { source: { map: 'm1' } });
  const closer = (layers) => newElement('map', { id: 'm2', name: 'Closer view', map: { view: { w: -96, e: -94, s: 34, n: 36 }, basemap: 'plain', layers } });
  assert.deepEqual(kinds(doc(radarMap(), key, closer([{ ref: 'radar' }]), t), needsKey), [], 'same data as the keyed map');
  const a = exportAdvice(doc(radarMap(), key, closer([{ ref: 'radar' }, { ref: 'lightning' }]), t), needsKey);
  assert.deepEqual(a.map((x) => [x.kind, x.id]), [['legend', 'm2']], 'data the keyed map does not show still needs its key');
  assert.deepEqual(kinds(doc(radarMap(), closer([{ ref: 'radar' }]), t), needsKey), ['legend', 'legend'], 'no key anywhere: both said');
  assert.deepEqual(kinds(doc(radarMap({ hidden: true }), key, closer([{ ref: 'radar' }]), t), needsKey), ['legend'], 'a hidden keyed map vouches for nothing');
});

console.log('Placeholders');
test("an element still showing the sample words it came with: warned; once changed: not", () => {
  const e = text('42', { placeholder: '42' });
  const a = exportAdvice(doc(e));
  assert.deepEqual(a.map((x) => x.kind), ['placeholder']);
  assert.match(a[0].message, /"42" is sample wording/);
  assert.deepEqual(kinds(doc({ ...e, text: '87' })), []);
});
test("Studio's known sample lines, in pieces made before elements remembered theirs", () => {
  for (const t of SAMPLE_LINES) assert.deepEqual(kinds(doc(text(t))), ['placeholder'], t);
  assert.deepEqual(kinds(doc(text('HEADLINE HERE'))), ['placeholder'], 'any case');
  assert.deepEqual(kinds(doc(text('  Your   text '))), ['placeholder'], 'any spacing');
  assert.deepEqual(kinds(doc(text('Your text about the storm'))), [], 'only whole lines');
  assert.deepEqual(kinds(doc(text(''))), [], 'empty text is not a sample');
  assert.deepEqual(kinds(doc(text('Headline here', { hidden: true }))), [], 'hidden: not in the file');
});
test('starting points and the element library mark their sample words', () => {
  assert.equal(PLACEHOLDER.headline, 'Headline here');
  let marked = 0;
  for (const p of PRESETS) {
    for (const e of presetElements(p.id, { w: 1080, h: 1350 }) || []) {
      if (e.type !== 'text') continue;
      if (e.placeholder != null) {
        assert.equal(e.placeholder, e.text, `${p.id}: the mark is the words it came with`);
        marked++;
      }
    }
  }
  assert.ok(marked >= 20, `${marked} sample texts marked`);
  const banner = PRESETS.flatMap((p) => presetElements(p.id, { w: 1080, h: 1350 }) || []).find((e) => e.text === 'BREAKING WEATHER');
  if (banner) assert.equal(banner.placeholder, undefined, "a banner's own label is not a sample");
});

console.log('Together');
test('every case on one piece: each said once, and the list is only advice', () => {
  const a = exportAdvice(doc(newElement('statmap', { id: 's1', note: 'off' }), text('Your title')));
  assert.deepEqual(a.map((x) => x.kind).sort(), ['legend', 'placeholder', 'time']);
  for (const x of a) assert.ok(x.id && x.message && !('block' in x) && !('loading' in x));
});

console.log(`${passed} passed, ${failures.length} failed`);
for (const f of failures) console.log(`FAIL ${f}`);
process.exit(failures.length ? 1 : 0);
