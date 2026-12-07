// Builds public/data/stats/: the historical records behind Studio's
// statistics (maps, charts and data cards; src/studio/stats).
//
// Sources (public domain):
//   NOAA/NWS Storm Prediction Center Severe Weather Database
//   https://www.spc.noaa.gov/wcm/data/  (field notes: SPC_severe_database_description.pdf)
//     1950-<LAST>_all_tornadoes.csv   every tornado with its per-state segments
//     1955-<LAST>_hail.csv            every hail report
//     1955-<LAST>_wind.csv            every damaging wind report
//   us-atlas 3.0.1 (ISC), from the US Census Bureau's 1:10,000,000 cartographic
//   boundary files: state and county outlines (downloaded by this script).
//
// Output:
//   index.json                 dataset version, sources, coverage, counts and notes
//   ev/<hazard>/<year>.json    every record of a year (rows: see src/studio/stats/agg.js)
//   cube-<hazard>.f<format>.json  aggregates per year x state x month, plus the nation ("US");
//                              the format (AGG_FORMAT in agg.js) is in the name, so a page built for
//                              another format never reads it as its own
// Every file carries the dataset version (v); index.json names it and the format, and the
// browser checks each file against it (src/studio/stats/store.js).
//   geo-states.json            state outlines incl. Alaska, Hawaii, Puerto Rico ({ AL: [ring, ...] })
//   geo-counties.json          county outlines by state and county FIPS ({ TX127: [ring, ...] })
//
// Method (docs/studio-stats.md):
//   Tornadoes: a tornado is its whole-track record (sg 1). Its per-state
//   segments (sg 2) say which states it touched and its rating, length,
//   width, deaths and injuries in each; continuation records (sg -9) carry
//   counties past the fourth. A one-state tornado's segment is its whole record.
//   Hail and wind: one record is one report. Exact duplicates (same date,
//   time, state, place and size or speed) are removed and counted.
//
// Usage: node scripts/build-stats.mjs <folder with the three csv files>
// Optional: STATS_VERSION (default spc-<LAST>-<file date>).
//
// Tornadoes from Tornado Spectrum's database (the same SPC release), instead of the tornado CSV:
//   TORNADO_EXPORT=<folder> node scripts/build-stats.mjs <folder with the hail and wind csv files>
// The folder is written by tornado-spectrum/workers/tornado-data/scripts/export-studio.mjs
// (manifest.json and ev/tornado/<year>.json). It is used only if its release equals VERSION and
// every file matches the SHA-256 in its manifest; otherwise the build stops. Built December 7, 2026,
// the export was byte-identical to the files this script writes from the CSV (all 76 years).

import { readFileSync, writeFileSync, mkdirSync, rmSync, statSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { feature } from 'topojson-client';
import { emptyAgg, addTornado, addHail, addWind, mergeAgg, encodeAgg, AGG_FORMAT } from '../src/studio/stats/agg.js';

const LAST = 2025;
const dir = process.argv[2];
if (!dir) throw new Error('Usage: node scripts/build-stats.mjs <folder with the SPC csv files>');
const OUT = 'public/data/stats';
const FILES = { tornado: `1950-${LAST}_all_tornadoes.csv`, hail: `1955-${LAST}_hail.csv`, wind: `1955-${LAST}_wind.csv` };
const SPC_DATE = process.env.SPC_DATE || '2026-04-24'; // the files' Last-Modified at SPC
const VERSION = process.env.STATS_VERSION || `spc-${LAST}-${SPC_DATE}`;

function* rowsOf(file) {
  const text = readFileSync(join(dir, file), 'utf8');
  const lines = text.split(/\r?\n/);
  const head = lines[0].split(',');
  const col = Object.fromEntries(head.map((h, i) => [h, i]));
  for (let i = 1; i < lines.length; i++) {
    if (!lines[i]) continue;
    const f = lines[i].split(',');
    yield (k) => f[col[k]];
  }
}
const minutes = (t) => {
  const m = /^(\d{1,2}):(\d{2})/.exec(t || '');
  return m ? +m[1] * 60 + +m[2] : -1;
};
const r3 = (n) => Math.round(Number(n) * 1000) / 1000;
const r2 = (n) => Math.round(Number(n) * 100) / 100;
const fipsOf = (g) => ['f1', 'f2', 'f3', 'f4'].map((k) => +g(k)).filter((x) => x > 0);

const notes = { tornado: {}, hail: {}, wind: {} };
const byYear = { tornado: new Map(), hail: new Map(), wind: new Map() };
const push = (h, y, row) => {
  if (!byYear[h].has(y)) byYear[h].set(y, []);
  byYear[h].get(y).push(row);
};

// ---- tornadoes from Tornado Spectrum's database export (TORNADO_EXPORT), checked before use
const TORNADO_EXPORT = process.env.TORNADO_EXPORT;
function readTornadoExport(dir) {
  const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));
  if (manifest.release !== VERSION) throw new Error(`Tornado export is release ${manifest.release}, this build is ${VERSION}`);
  for (const [file, hash] of Object.entries(manifest.files)) {
    const body = readFileSync(join(dir, file), 'utf8');
    if (createHash('sha256').update(body).digest('hex') !== hash) throw new Error(`Tornado export file ${file} does not match its manifest`);
    const { v, hazard, year, rows } = JSON.parse(body);
    if (v !== VERSION || hazard !== 'tornado') throw new Error(`Tornado export file ${file} is ${v} ${hazard}`);
    for (const row of rows) push('tornado', year, row);
  }
  Object.assign(notes.tornado, manifest.notes);
  console.log(`tornadoes from ${dir}: ${manifest.records} records, release ${manifest.release}`);
}

// ---- tornadoes: whole-track records (sg 1), their per-state segments (sg 2, same year, number and date),
// and continuation records (sg -9: counties past the fourth, for the segment of their state)
if (TORNADO_EXPORT) readTornadoExport(TORNADO_EXPORT);
else {
  const whole = new Map(); // `${yr}|${om}` -> [tornado, ...] (numbers repeat in a few years)
  const list = [];
  let tzOther = 0;
  // Numbers from 2016 on are like 2405211701-01 (the whole track), -02 and -03 (its state segments).
  const all = [...rowsOf(FILES.tornado)].map((g) => ({ sg: g('sg'), y: +g('yr'), om: g('om').replace(/-\d+$/, ''), date: g('date'), st: g('st'), g }));
  for (const r of all) {
    if (r.sg !== '1') continue;
    const g = r.g;
    const tz = +g('tz');
    if (tz !== 3) tzOther++;
    const t = {
      y: r.y,
      date: r.date,
      st: r.st,
      ns: +g('ns'),
      wholeFips: fipsOf(g),
      segs: [],
      row: [+g('mo'), +g('dy'), minutes(g('time')), tz, +g('mag'), +g('fc'), +g('inj'), +g('fat'), r3(g('slat')), r3(g('slon')), r3(g('elat')), r3(g('elon')), r2(g('len')), +g('wid')],
    };
    const k = `${r.y}|${r.om}`;
    if (!whole.has(k)) whole.set(k, []);
    whole.get(k).push(t);
    list.push(t);
  }
  // Since 2016 a tornado's number is its start time, so two tornadoes that started the same
  // minute share it: a segment belongs to the multi-state record, a continuation to the record
  // (or segment) of its own state; ties go to the one with the same date.
  const ownerOf = (r) => {
    const c = whole.get(`${r.y}|${r.om}`) || [];
    if (c.length <= 1) return c[0] || null;
    const score = (t) => (t.date === r.date ? 4 : 0) + (r.sg === '2' ? (t.ns > 1 ? 2 : 0) : t.st === r.st || t.segs.some((s) => s[0] === r.st) ? 2 : 0);
    return c.reduce((b, t) => (score(t) > score(b) ? t : b), c[0]);
  };
  let orphanSegs = 0;
  let orphanCont = 0;
  for (const r of all)
    if (r.sg === '2') {
      const t = ownerOf(r);
      if (!t) orphanSegs++;
      else t.segs.push([r.st, +r.g('mag'), r2(r.g('len')), +r.g('inj'), +r.g('fat'), +r.g('wid'), fipsOf(r.g)]);
    }
  for (const r of all)
    if (r.sg !== '1' && r.sg !== '2') {
      const t = ownerOf(r);
      const more = fipsOf(r.g);
      const seg = t?.segs.find((s) => s[0] === r.st);
      if (seg) seg[6].push(...more);
      else if (t && !t.segs.length && t.st === r.st) t.wholeFips.push(...more);
      else orphanCont++;
    }
  let segMismatch = 0;
  for (const t of list) {
    // A one-state tornado: its whole record is its one segment.
    if (!t.segs.length) t.segs.push([t.st, t.row[4], t.row[12], t.row[6], t.row[7], t.row[13], t.wholeFips]);
    else if (t.segs.length !== t.ns) {
      // A few records (19) list a state twice or a different number of states than they say
      // (numbers that repeat in SPC's data): one segment per state, merged, so a state counts the tornado once.
      segMismatch++;
      const by = new Map();
      for (const s of t.segs) {
        const m = by.get(s[0]);
        if (!m) by.set(s[0], s);
        else by.set(s[0], [s[0], Math.max(m[1], s[1]), r2(m[2] + s[2]), m[3] + s[3], m[4] + s[4], Math.max(m[5], s[5]), [...m[6], ...s[6]]]);
      }
      t.segs = [...by.values()];
    }
    for (const s of t.segs) s[6] = [...new Set(s[6])]; // a county listed twice counts once
    t.row.push(t.segs);
    push('tornado', t.y, t.row);
  }
  Object.assign(notes.tornado, { orphanSegs, orphanCont, segMismatch, tzOther });
}

// ---- hail and wind reports
for (const h of ['hail', 'wind']) {
  const seen = new Set();
  let dupes = 0;
  let n = 0;
  for (const g of rowsOf(FILES[h])) {
    const y = +g('yr');
    const key = [g('date'), g('time'), g('st'), g('slat'), g('slon'), g('mag'), h === 'wind' ? g('mt') : ''].join('|');
    if (seen.has(key)) {
      dupes++;
      continue;
    }
    seen.add(key);
    n++;
    // Deaths and injuries are left off when both are zero (most reports): rows read them as 0.
    const tail = (inj, fat) => (fat ? [inj, fat] : inj ? [inj] : []);
    const base = [+g('mo'), +g('dy'), g('st'), +g('f1') || 0];
    if (h === 'hail') push(h, y, [...base, r2(g('mag')), r2(g('slat')), r2(g('slon')), ...tail(+g('inj'), +g('fat'))]);
    else push(h, y, [...base, Math.round(Number(g('mag'))), (g('mt') || '').trim(), r2(g('slat')), r2(g('slon')), ...tail(+g('inj'), +g('fat'))]);
  }
  Object.assign(notes[h], { duplicatesRemoved: dupes, records: n });
}

// Rows in date order within a year (the file's "om" numbers aren't chronological before 2007).
const order = (h) => (h === 'tornado' ? (a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2] : (a, b) => a[0] - b[0] || a[1] - b[1]);
for (const h of Object.keys(byYear)) for (const rows of byYear[h].values()) rows.sort(order(h));

// ---- write
rmSync(join(OUT, 'ev'), { recursive: true, force: true });
for (const f of readdirSync(OUT)) if (/^cube-/.test(f)) rmSync(join(OUT, f)); // summaries of an earlier format
const coverage = {};
const sizes = {};
for (const h of Object.keys(byYear)) {
  mkdirSync(join(OUT, 'ev', h), { recursive: true });
  const years = [...byYear[h].keys()].sort((a, b) => a - b);
  const cube = { v: VERSION, format: AGG_FORMAT, hazard: h, years: [years[0], years.at(-1)], cells: {} };
  let records = 0;
  let bytes = 0;
  const states = new Set();
  for (const y of years) {
    const rows = byYear[h].get(y);
    records += rows.length;
    const body = JSON.stringify({ v: VERSION, hazard: h, year: y, rows });
    bytes += body.length;
    writeFileSync(join(OUT, 'ev', h, `${y}.json`), body);
    // Cube cells: state x month (segments for tornadoes), and the nation (whole tracks, each tornado once).
    const cell = {};
    const at = (st, mo) => ((cell[st] ||= {})[mo] ||= emptyAgg(h));
    rows.forEach((r, i) => {
      const mo = r[0];
      if (h === 'tornado') {
        addTornado(at('US', mo), r, y, i, r[14], true);
        for (const s of r[14]) {
          states.add(s[0]);
          addTornado(at(s[0], mo), r, y, i, [s]);
        }
      } else {
        states.add(r[2]);
        const add = h === 'hail' ? addHail : addWind;
        add(at('US', mo), r, y, i);
        add(at(r[2], mo), r, y, i);
      }
    });
    cube.cells[y] = Object.fromEntries(Object.entries(cell).map(([st, months]) => [st, Object.fromEntries(Object.entries(months).map(([mo, a]) => [mo, encodeAgg(a)]))]));
  }
  const cubeText = JSON.stringify(cube);
  writeFileSync(join(OUT, `cube-${h}.f${AGG_FORMAT}.json`), cubeText);
  coverage[h] = { first: years[0], last: years.at(-1), records, states: [...states].sort(), final: true };
  sizes[h] = { events: bytes, cube: cubeText.length };
  console.log(`${h}: ${records} records, ${years.length} years, events ${(bytes / 1e6).toFixed(1)} MB, cube ${(cubeText.length / 1e6).toFixed(2)} MB`);
}

// ---- outlines
const ATLAS = 'https://cdn.jsdelivr.net/npm/us-atlas@3.0.1/';
const STATE_FIPS = {
  '01': 'AL', '02': 'AK', '04': 'AZ', '05': 'AR', '06': 'CA', '08': 'CO', '09': 'CT', '10': 'DE', '11': 'DC', '12': 'FL', '13': 'GA', '15': 'HI',
  '16': 'ID', '17': 'IL', '18': 'IN', '19': 'IA', '20': 'KS', '21': 'KY', '22': 'LA', '23': 'ME', '24': 'MD', '25': 'MA',
  '26': 'MI', '27': 'MN', '28': 'MS', '29': 'MO', '30': 'MT', '31': 'NE', '32': 'NV', '33': 'NH', '34': 'NJ', '35': 'NM',
  '36': 'NY', '37': 'NC', '38': 'ND', '39': 'OH', '40': 'OK', '41': 'OR', '42': 'PA', '44': 'RI', '45': 'SC', '46': 'SD',
  '47': 'TN', '48': 'TX', '49': 'UT', '50': 'VT', '51': 'VA', '53': 'WA', '54': 'WV', '55': 'WI', '56': 'WY', '72': 'PR',
};
// Rings as [x0, y0, dx, dy, ...] in hundredths of a degree (about 1 km), first point absolute.
const packRings = (geom) => {
  const polys = geom.type === 'Polygon' ? [geom.coordinates] : geom.coordinates;
  const out = [];
  for (const poly of polys)
    for (const ring of poly) {
      const pts = [];
      let px = null;
      let py = null;
      for (const [lon, lat] of ring) {
        const x = Math.round(lon * 100);
        const y = Math.round(lat * 100);
        if (px === null) pts.push(x, y);
        else if (x !== px || y !== py) pts.push(x - px, y - py);
        else continue;
        px = x;
        py = y;
      }
      if (pts.length >= 6) out.push(pts);
    }
  return out;
};
const topo = async (name) => {
  const res = await fetch(ATLAS + name);
  if (!res.ok) throw new Error(`${name}: download failed (${res.status})`);
  return res.json();
};
const st10 = await topo('states-10m.json');
const geoStates = {};
for (const f of feature(st10, st10.objects.states).features) {
  const code = STATE_FIPS[String(f.id).padStart(2, '0')];
  if (code) geoStates[code] = packRings(f.geometry);
}
writeFileSync(join(OUT, 'geo-states.json'), JSON.stringify({ source: 'US Census Bureau cartographic boundaries 1:10,000,000 (us-atlas 3.0.1)', states: geoStates }));
const co10 = await topo('counties-10m.json');
const geoCounties = {};
const names = {};
for (const f of feature(co10, co10.objects.counties).features) {
  const id = String(f.id).padStart(5, '0');
  const st = STATE_FIPS[id.slice(0, 2)];
  if (!st) continue;
  geoCounties[`${st}${id.slice(2)}`] = packRings(f.geometry);
  names[`${st}${id.slice(2)}`] = f.properties?.name || '';
}
writeFileSync(join(OUT, 'geo-counties.json'), JSON.stringify({ source: 'US Census Bureau cartographic boundaries 1:10,000,000 (us-atlas 3.0.1)', names, counties: geoCounties }));

// Records whose county isn't on the county map (codes changed since, or none recorded).
const onMap = new Set(Object.keys(geoCounties));
for (const h of Object.keys(byYear)) {
  let none = 0;
  let off = 0;
  for (const rows of byYear[h].values())
    for (const r of rows) {
      const list = h === 'tornado' ? r[14].flatMap((s) => (s[6].length ? s[6].map((c) => `${s[0]}${String(c).padStart(3, '0')}`) : [null])) : [r[3] ? `${r[2]}${String(r[3]).padStart(3, '0')}` : null];
      for (const c of list) {
        if (!c) none++;
        else if (!onMap.has(c)) off++;
      }
    }
  Object.assign(notes[h], { countyNotRecorded: none, countyNotOnMap: off });
}

writeFileSync(
  join(OUT, 'index.json'),
  JSON.stringify(
    {
      version: VERSION,
      format: AGG_FORMAT,
      built: new Date().toISOString().slice(0, 10),
      source: {
        name: 'NOAA/NWS Storm Prediction Center Severe Weather Database',
        url: 'https://www.spc.noaa.gov/wcm/',
        files: Object.values(FILES),
        updated: SPC_DATE,
        ...(TORNADO_EXPORT ? { tornadoes: `Tornado Spectrum's tornado database, release ${VERSION} (the same SPC file)` } : {}),
      },
      coverage,
      notes,
      sizes,
      geo: 'US Census Bureau cartographic boundaries 1:10,000,000 (us-atlas 3.0.1)',
    },
    null,
    1
  )
);
console.log('notes', JSON.stringify(notes));
console.log('counties', Object.keys(geoCounties).length, 'geo-counties', statSync(join(OUT, 'geo-counties.json')).size, 'geo-states', statSync(join(OUT, 'geo-states.json')).size);
