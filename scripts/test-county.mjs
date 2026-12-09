// Tests for a state's counties shaded by the data you choose (src/studio/stats/county.js, plan L5a),
// against real responses kept as a fixture (scripts/fixtures/county-ok-2024-04-27.json: Oklahoma,
// storm days April 27-28, 2024, from the IEM, the NWS Damage Assessment Toolkit and SPC). No network.
// Run: node scripts/test-county.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { countyShapes, countyAt, countiesAlong, warningResult, reportResult, surveyResult, outlookResult, ownResult, tallyOf, tallyWords, windowOf, officesFor, countyQuery, OUTLOOK_CLASSES, MAX_DAYS } from '../src/studio/stats/county.js';
import { tornadoesOf } from '../src/studio/stats/prelim.js';

let passed = 0;
const failures = [];
async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log('  ok  ', name);
  } catch (e) {
    failures.push(name);
    console.log('  FAIL', name, '\n       ', e.message);
  }
}
const fx = JSON.parse(readFileSync(new URL('./fixtures/county-ok-2024-04-27.json', import.meta.url)));
const geo = JSON.parse(readFileSync(new URL('../public/data/stats/geo-counties.json', import.meta.url)));
const OK = countyShapes(geo, ['OK']);
const Q = { states: ['OK'], from: '2024-04-27', to: '2024-04-28', group: 'county' };
const row = (r, name) => r.allRows.find((x) => x.label === name);
const START = Date.parse('2024-04-27T12:00Z');
const END = Date.parse('2024-04-29T12:00Z');

await test('the outlines: all 77 Oklahoma counties, each a place a point can be found in', () => {
  assert.equal(OK.length, 77);
  assert.equal(countyAt(OK, -97.52, 35.47)?.name, 'Oklahoma'); // Oklahoma City
  assert.equal(countyAt(OK, -95.99, 36.15)?.name, 'Tulsa');
  assert.equal(countyAt(OK, -90, 40), null);
});
await test('time frames are storm days (12Z to 12Z) and bounded', () => {
  assert.deepEqual(windowOf({ from: '2024-04-27', to: '2024-04-28' }), { start: START, end: END });
  assert.deepEqual(windowOf({ from: '2024-04-27' }), { start: START, end: START + 86400e3 });
  assert.ok(windowOf({ from: '2024-04-28', to: '2024-04-27' }).error);
  assert.ok(windowOf({ from: '2024-02-30' }).error);
  assert.ok(windowOf({ from: '2023-01-01', to: '2024-12-31' }).error, `over ${MAX_DAYS} days`);
});
await test('warnings: each county counts the tornado warnings that named it, issued in the time frame (checked against the raw rows)', () => {
  const r = warningResult({ ...Q, source: 'warnings', phen: 'TO', sig: 'W' }, fx.events, OK);
  assert.equal(r.allRows.length, 77);
  // Independently, from the archive's rows: distinct warnings per county code.
  const want = new Map();
  for (const e of fx.events) {
    const t = Date.parse(e.issue);
    if (e.phenomena !== 'TO' || e.significance !== 'W' || !/^OKC\d{3}$/.test(e.ugc) || t < START || t >= END) continue;
    const k = `OK${e.ugc.slice(3)}`;
    if (!want.has(k)) want.set(k, new Set());
    want.get(k).add(`${e.wfo}.${e.eventid}`);
  }
  for (const x of r.allRows) assert.equal(x.status === 'ok' ? x.value : 0, want.get(x.key)?.size || 0, x.label);
  assert.ok(row(r, 'Murray').value > 0, 'Murray County was warned');
  assert.equal(row(r, 'Cimarron').status, 'zero', 'the Panhandle had none: a real zero');
  assert.equal(r.provenance.status, 'final');
  assert.match(r.provenance.when, /Apr 27, 2024 to Apr 28, 2024/);
  // "Warned or not": one class in the NWS's tornado warning red.
  const any = warningResult({ ...Q, source: 'warnings', phen: 'TO', sig: 'W', measure: 'any' }, fx.events, OK);
  assert.deepEqual(any.classes, [{ label: 'Warned', color: '#FF0000' }]);
  assert.equal(any.allRows.filter((x) => x.status === 'ok').length, want.size);
  // Severe thunderstorm warnings are their own product.
  const sv = warningResult({ ...Q, source: 'warnings', phen: 'SV', sig: 'W' }, fx.events, OK);
  assert.notEqual(sv.total.value, r.total.value);
  assert.equal(tallyWords(r), `${r.total.value} tornado warnings`);
});
await test('warnings: the offices asked are those whose counties are in the state', () => {
  assert.deepEqual(officesFor(fx.ugcs, ['OK']), ['AMA', 'OUN', 'SHV', 'TSA']);
});
await test("storm reports: placed by location, each in the county the report itself names; preliminary", () => {
  const r = reportResult({ ...Q, source: 'reports' }, fx.lsr, OK);
  const kept = fx.lsr.filter((x) => ['TORNADO', 'HAIL', 'TSTM WND GST', 'TSTM WND DMG'].includes(x.typetext) && Date.parse(x.valid) >= START && Date.parse(x.valid) < END);
  assert.equal(r.total.value, kept.length);
  for (const x of kept) assert.equal(countyAt(OK, x.lon, x.lat)?.name.toUpperCase(), String(x.county).toUpperCase());
  const byName = new Map();
  for (const x of kept) byName.set(x.county.toUpperCase(), (byName.get(x.county.toUpperCase()) || 0) + 1);
  for (const x of r.allRows) assert.equal(x.status === 'ok' ? x.value : 0, byName.get(x.label.toUpperCase()) || 0, x.label);
  assert.equal(r.provenance.status, 'preliminary');
  // Only tornado reports.
  const t = reportResult({ ...Q, source: 'reports', kinds: ['tornado'] }, fx.lsr, OK);
  assert.equal(t.total.value, kept.filter((x) => x.typetext === 'TORNADO').length);
  // At the service's limit, no counts (they could be short).
  assert.ok(reportResult({ ...Q, source: 'reports' }, fx.lsr, OK, { truncated: true }).error);
});
await test('damage surveys: the highest rating along each path, with the paths (Marietta EF4, Sulphur EF3)', () => {
  const r = surveyResult({ ...Q, source: 'surveys' }, tornadoesOf(fx.surveys), OK);
  assert.equal(row(r, 'Love').text, 'EF4');
  assert.equal(row(r, 'Carter').text, 'EF4');
  assert.equal(row(r, 'Murray').text, 'EF3');
  assert.equal(row(r, 'Cimarron').status, 'zero');
  assert.equal(r.paths.length, r.total.value);
  assert.ok(r.paths.every((p) => p.path.length >= 2));
  assert.equal(r.measure.what, 'rating');
  assert.equal(r.provenance.status, 'preliminary');
  // The banner's tally: tornadoes by rating, most severe first, adding up.
  const tally = tallyOf(r);
  assert.equal(tally[0].label, 'EF4');
  assert.equal(tally.reduce((a, x) => a + x.value, 0), r.total.value);
  assert.match(tallyWords(r), /^Preliminary: 1 EF4 · 2 EF3 · 2 EF2 · \d+ EF1 · \d+ EF0$/);
});
await test('a path crossing counties lists each one it crosses, in order', () => {
  // West to east along 35.47 N, through Oklahoma City: Canadian County, then Oklahoma County, then on east.
  const keys = countiesAlong(OK, [[-98.0, 35.47], [-97.0, 35.47]]);
  const names = keys.map((k) => OK.find((c) => c.key === k).name);
  assert.deepEqual(names.slice(0, 2), ['Canadian', 'Oklahoma']);
  assert.ok(names.length >= 3);
});
await test("the SPC outlook: each county's highest category over any part of it, in SPC's colors", () => {
  const r = outlookResult({ ...Q, source: 'outlook', day: 1 }, fx.outlook, OK);
  assert.equal(r.measure.what, 'category');
  assert.deepEqual(r.classes.map((c) => c.color), OUTLOOK_CLASSES.map((c) => c.color));
  // A county wholly inside the Moderate area (its middle and corners): Moderate.
  const mdt = fx.outlook.features.find((f) => f.properties.LABEL === 'MDT');
  assert.ok(mdt, 'the fixture has a Moderate area');
  assert.equal(row(r, 'Oklahoma').text, 'Moderate');
  // Every county is in some area that day (the whole state had at least thunderstorms forecast) or a real "none".
  assert.equal(r.allRows.length, 77);
  assert.ok(r.allRows.every((x) => x.status === 'ok' || x.status === 'zero'));
  assert.match(r.provenance.when, /^Valid 2024-04-27 20:00Z to 2024-04-28 12:00Z$/);
});
await test('your own values: a category, "pending" and not set are three different things', () => {
  const r = ownResult({ ...Q, source: 'own', classes: [{ label: 'EF-1', color: '#aaa' }, { label: 'EF-2', color: '#f00' }], values: { OK109: 1, OK027: 'pending', OK017: 7 } }, OK);
  assert.equal(r.allRows.find((x) => x.key === 'OK109').text, 'EF-2');
  assert.equal(r.allRows.find((x) => x.key === 'OK027').status, 'pending');
  assert.equal(r.allRows.find((x) => x.key === 'OK017').status, 'nodata', 'a value outside the categories is not set');
  assert.equal(r.allRows.find((x) => x.key === 'OK001').status, 'nodata');
  assert.equal(r.provenance.status, 'yours');
  assert.match(r.provenance.source, /not an official product/);
});
await test('the network path: a failed service is a reason, never an empty map', async () => {
  const fail = { json: async () => { throw new Error('IEM unreachable'); }, outlook: async () => null, tornadoesOf };
  const r = await countyQuery({ ...Q, source: 'warnings', phen: 'TO', sig: 'W' }, geo, fail);
  assert.equal(r.error, 'IEM unreachable');
  assert.equal(r.failed, true);
  assert.ok((await countyQuery({ ...Q, source: 'outlook' }, geo, fail)).error);
  assert.ok((await countyQuery({ ...Q, states: null, source: 'own' }, geo, fail)).error, 'no state');
  // With the fixture as the network: the same result as the pure function.
  const net = { json: async (u) => (u.includes('ugcs.json') ? { data: fx.ugcs } : u.includes('vtec_events_bywfo') ? { events: fx.events.filter((e) => u.includes(`wfo=${e.wfo}&`)) } : {}), outlook: async () => fx.outlook, tornadoesOf };
  const a = await countyQuery({ ...Q, source: 'warnings', phen: 'TO', sig: 'W' }, geo, net);
  assert.equal(a.total.value, warningResult({ ...Q, source: 'warnings', phen: 'TO', sig: 'W' }, fx.events, OK).total.value);
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);
