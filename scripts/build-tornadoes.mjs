// Builds public/data/tornadoes-notable.json for the studio's "On this day"
// short: every tornado in the Storm Prediction Center's official database
// (1950 onward) rated (E)F3 or stronger, or that killed anyone, plus how many
// tornadoes in total were recorded that day.
//
// Source: SPC Severe Weather Database, 1950-2025_actual_tornadoes.csv
// https://www.spc.noaa.gov/wcm/data/1950-2025_actual_tornadoes.csv
// Field notes (SPC's documentation, https://www.spc.noaa.gov/wcm/data/SPC_severe_database_description.pdf):
//   tz 3 = Central Standard Time, 9 = GMT; mag -9 = unknown; sg 1 = a record
//   for the whole track (sg 2 and -9 are its per-state pieces); elat/elon 0 =
//   no end point; len in miles, wid in yards. Ratings are F-scale before
//   February 2007 and EF-scale after.
//
// Also builds public/data/tornadoes/YYYY.json for the tornado tracks posts and
// videos: every tornado of the year, [mo, dy, time, tz, states, mag, inj, fat,
// slat, slon, elat, elon, len, wid] (same fields as above, without the year).
//
// Usage: node scripts/build-tornadoes.mjs <path to the csv>
// Output: { source, tornadoes: [[yr, mo, dy, time, tz, states, mag, inj, fat,
//   slat, slon, elat, elon, len, wid]], dayCounts: { 'YYYY-MM-DD': n } }

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const src = process.argv[2];
if (!src) throw new Error('Pass the path to the SPC tornado csv');
const [head, ...rows] = readFileSync(src, 'utf8').trim().split(/\r?\n/);
const cols = head.split(',');
const col = Object.fromEntries(cols.map((c, i) => [c, i]));

const whole = []; // whole-track records
const pieces = new Map(); // `${yr}|${om}` -> states of the per-state pieces
for (const line of rows) {
  const v = line.split(',');
  const get = (k) => v[col[k]];
  const key = `${get('yr')}|${get('om')}`;
  if (get('sg') === '1') whole.push(v);
  else {
    if (!pieces.has(key)) pieces.set(key, []);
    pieces.get(key).push(get('st'));
  }
}

const dayCounts = {};
const out = [];
for (const v of whole) {
  const get = (k) => v[col[k]];
  const date = get('date');
  dayCounts[date] = (dayCounts[date] || 0) + 1;
  const mag = Number(get('mag'));
  const fat = Number(get('fat'));
  if (!(mag >= 3 || fat >= 1)) continue;
  const key = `${get('yr')}|${get('om')}`;
  const states = [...new Set([get('st'), ...(pieces.get(key) || [])])].join(',');
  const n = (k) => Math.round(Number(get(k)) * 1000) / 1000;
  out.push([+get('yr'), +get('mo'), +get('dy'), get('time').slice(0, 5), +get('tz'), states, mag, +get('inj'), fat, n('slat'), n('slon'), n('elat'), n('elon'), n('len'), +get('wid')]);
}
// Only the day counts the notable tornadoes need.
const needed = Object.fromEntries(out.map((t) => {
  const d = `${t[0]}-${String(t[1]).padStart(2, '0')}-${String(t[2]).padStart(2, '0')}`;
  return [d, dayCounts[d]];
}));
writeFileSync(
  'public/data/tornadoes-notable.json',
  JSON.stringify({ source: 'NOAA/NWS Storm Prediction Center Severe Weather Database, 1950-2025', tornadoes: out, dayCounts: needed })
);
console.log(`tornadoes-notable.json: ${out.length} tornadoes, ${Object.keys(needed).length} days`);

// Every tornado, one file per year.
const byYear = new Map();
for (const v of whole) {
  const get = (k) => v[col[k]];
  const key = `${get('yr')}|${get('om')}`;
  const states = [...new Set([get('st'), ...(pieces.get(key) || [])])].join(',');
  const n = (k) => Math.round(Number(get(k)) * 1000) / 1000;
  const yr = +get('yr');
  if (!byYear.has(yr)) byYear.set(yr, []);
  byYear.get(yr).push([+get('mo'), +get('dy'), get('time').slice(0, 5), +get('tz'), states, +get('mag'), +get('inj'), +get('fat'), n('slat'), n('slon'), n('elat'), n('elon'), n('len'), +get('wid')]);
}
mkdirSync('public/data/tornadoes', { recursive: true });
let total = 0;
for (const [yr, list] of byYear) {
  writeFileSync(`public/data/tornadoes/${yr}.json`, JSON.stringify({ source: 'NOAA/NWS Storm Prediction Center Severe Weather Database', year: yr, tornadoes: list }));
  total += list.length;
}
console.log(`tornadoes/: ${byYear.size} years, ${total} tornadoes, last year ${Math.max(...byYear.keys())}`);
