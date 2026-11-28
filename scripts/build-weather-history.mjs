// Builds public/data/weather-history/01.json ... 12.json for the studio's
// "On this day" shorts: notable weather of every kind on each date, from two
// official NOAA records. (Tornadoes have their own, longer record:
// scripts/build-tornadoes.mjs.)
//
// 1) NOAA NCEI Storm Events Database, 1996 onward (all event types are recorded
//    from 1996), grouped by NWS episode (one weather system in one area):
//    https://www.ncei.noaa.gov/pub/data/swdi/stormevents/csvfiles/
//    StormEvents_details-ftp_v1.0_dYYYY_c*.csv.gz
//    Kept when an episode killed 3 or more people, caused $25 million or more
//    in damage (dollars of that year, as recorded), or had hail of 4 inches or
//    more or wind of 100 mph or more. Episodes of only tornadoes are left to
//    the tornado record.
// 2) NOAA National Hurricane Center HURDAT2 best tracks (Atlantic), 1900 on:
//    https://www.nhc.noaa.gov/data/hurdat/hurdat2-1851-2025-092326.txt
//    One entry per hurricane landfall (record identifier L, status HU) in the
//    lower 48.
//
// Drought is left out (its episodes run for months, so a date means little).
// Usage: node scripts/build-weather-history.mjs <folder with the .csv.gz files> <hurdat2 .txt>

import { readFileSync, readdirSync, writeFileSync, mkdirSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { join } from 'node:path';

const [dir, hurdatPath] = process.argv.slice(2);
if (!dir || !hurdatPath) throw new Error('Usage: node scripts/build-weather-history.mjs <storm events folder> <hurdat2 file>');

const STATE_CODES = {
  ALABAMA: 'AL', ARIZONA: 'AZ', ARKANSAS: 'AR', CALIFORNIA: 'CA', COLORADO: 'CO', CONNECTICUT: 'CT', DELAWARE: 'DE', 'DISTRICT OF COLUMBIA': 'DC',
  FLORIDA: 'FL', GEORGIA: 'GA', IDAHO: 'ID', ILLINOIS: 'IL', INDIANA: 'IN', IOWA: 'IA', KANSAS: 'KS', KENTUCKY: 'KY', LOUISIANA: 'LA', MAINE: 'ME',
  MARYLAND: 'MD', MASSACHUSETTS: 'MA', MICHIGAN: 'MI', MINNESOTA: 'MN', MISSISSIPPI: 'MS', MISSOURI: 'MO', MONTANA: 'MT', NEBRASKA: 'NE', NEVADA: 'NV',
  'NEW HAMPSHIRE': 'NH', 'NEW JERSEY': 'NJ', 'NEW MEXICO': 'NM', 'NEW YORK': 'NY', 'NORTH CAROLINA': 'NC', 'NORTH DAKOTA': 'ND', OHIO: 'OH', OKLAHOMA: 'OK',
  OREGON: 'OR', PENNSYLVANIA: 'PA', 'RHODE ISLAND': 'RI', 'SOUTH CAROLINA': 'SC', 'SOUTH DAKOTA': 'SD', TENNESSEE: 'TN', TEXAS: 'TX', UTAH: 'UT',
  VERMONT: 'VT', VIRGINIA: 'VA', WASHINGTON: 'WA', 'WEST VIRGINIA': 'WV', WISCONSIN: 'WI', WYOMING: 'WY',
};
const SKIP = /^(Drought|Marine|Rip Current|Sneakerwave|Waterspout|Funnel Cloud|Seiche|Astronomical Low Tide|Dense Smoke|Dense Fog|Freezing Fog)/;

// RFC 4180 line parser (quoted fields may hold commas; narratives have no newlines in these files).
function parseLine(line) {
  const out = [];
  let cur = '';
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (q) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') q = false;
      else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') {
      out.push(cur);
      cur = '';
    } else cur += ch;
  }
  out.push(cur);
  return out;
}
const dollars = (s) => {
  const m = /^([\d.]+)([KMB])?$/i.exec(String(s || '').trim());
  if (!m) return 0;
  return parseFloat(m[1]) * ({ K: 1e3, M: 1e6, B: 1e9 }[(m[2] || '').toUpperCase()] || 1);
};
const r2 = (v) => Math.round(v * 100) / 100;

// ---------- Storm Events episodes
const episodes = new Map();
const files = readdirSync(dir).filter((f) => /^StormEvents_details.*\.csv\.gz$/.test(f)).sort();
// Newest compilation of each year only.
const byYear = new Map();
for (const f of files) byYear.set(/_d(\d{4})_/.exec(f)[1], f);
for (const f of byYear.values()) {
  const lines = gunzipSync(readFileSync(join(dir, f))).toString('utf8').split(/\r?\n/);
  const cols = parseLine(lines[0]);
  const c = Object.fromEntries(cols.map((k, i) => [k, i]));
  for (let i = 1; i < lines.length; i++) {
    if (!lines[i]) continue;
    const v = parseLine(lines[i]);
    const type = v[c.EVENT_TYPE];
    const st = STATE_CODES[v[c.STATE]];
    if (!st || SKIP.test(type)) continue;
    const id = v[c.EPISODE_ID] || `e${v[c.EVENT_ID]}`;
    let e = episodes.get(id);
    if (!e) {
      e = { types: new Map(), states: new Set(), deaths: 0, injuries: 0, damage: 0, hail: 0, wind: 0, begin: null, end: null, pts: [], ugcs: new Set(), zoneStates: new Set(), narrative: v[c.EPISODE_NARRATIVE] || '' };
      episodes.set(id, e);
    }
    const ym = v[c.BEGIN_YEARMONTH];
    const begin = `${ym.slice(0, 4)}-${ym.slice(4)}-${v[c.BEGIN_DAY].padStart(2, '0')}`;
    const eym = v[c.END_YEARMONTH];
    const end = `${eym.slice(0, 4)}-${eym.slice(4)}-${v[c.END_DAY].padStart(2, '0')}`;
    if (!e.begin || begin < e.begin) e.begin = begin;
    if (!e.end || end > e.end) e.end = end;
    const deaths = +v[c.DEATHS_DIRECT] + +v[c.DEATHS_INDIRECT];
    const damage = dollars(v[c.DAMAGE_PROPERTY]) + dollars(v[c.DAMAGE_CROPS]);
    const t = e.types.get(type) || { n: 0, deaths: 0, damage: 0 };
    t.n++;
    t.deaths += deaths;
    t.damage += damage;
    e.types.set(type, t);
    e.states.add(st);
    e.deaths += deaths;
    e.injuries += +v[c.INJURIES_DIRECT] + +v[c.INJURIES_INDIRECT];
    e.damage += damage;
    const mag = parseFloat(v[c.MAGNITUDE]);
    if (type === 'Hail' && mag > e.hail) e.hail = mag;
    // Wind magnitudes are in knots.
    if (/Wind/.test(type) && mag > 0 && Math.round(mag * 1.15078) > e.wind) e.wind = Math.round(mag * 1.15078);
    const lat = parseFloat(v[c.BEGIN_LAT]);
    const lon = parseFloat(v[c.BEGIN_LON]);
    if (Number.isFinite(lat) && Number.isFinite(lon) && lat && lon) e.pts.push([r2(lon), r2(lat), type]);
    if (v[c.CZ_TYPE] === 'C') e.ugcs.add(`${st}C${v[c.CZ_FIPS].padStart(3, '0')}`);
    else e.zoneStates.add(st);
  }
}

const out = Array.from({ length: 12 }, () => ({ episodes: [], hurricanes: [] }));
let kept = 0;
for (const e of episodes.values()) {
  const types = [...e.types.entries()];
  if (types.every(([t]) => t === 'Tornado')) continue;
  if (!(e.deaths >= 3 || e.damage >= 25e6 || e.hail >= 4 || e.wind >= 100)) continue;
  // The kind: the type behind the most deaths, then damage, then reports.
  const [kind] = types.sort((a, b) => b[1].deaths - a[1].deaths || b[1].damage - a[1].damage || b[1].n - a[1].n)[0];
  // A sentence or two of the NWS episode narrative, for reference in the studio.
  const nar = e.narrative.replace(/\s+/g, ' ').trim();
  const cut = nar.length > 280 ? nar.slice(0, nar.lastIndexOf('. ', 280) + 1 || 280) : nar;
  // At most 40 points, spread through the list.
  const step = Math.max(1, Math.ceil(e.pts.length / 40));
  out[+e.begin.slice(5, 7) - 1].episodes.push({
    d: e.begin,
    end: e.end,
    kind,
    types: Object.fromEntries(types.map(([t, x]) => [t, x.n])),
    states: [...e.states],
    deaths: e.deaths,
    injuries: e.injuries,
    damage: Math.round(e.damage),
    hail: e.hail || null,
    wind: e.wind || null,
    pts: e.pts.filter((_, i) => i % step === 0),
    ugcs: [...e.ugcs].slice(0, 400),
    zoneStates: [...e.zoneStates],
    narrative: cut,
  });
  kept++;
}

// ---------- HURDAT2 landfalls
const states = JSON.parse(readFileSync('public/data/states.json', 'utf8'));
function stateAt(lon, lat) {
  for (const [code, rings] of Object.entries(states)) {
    let hit = false;
    for (const ring of rings)
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [xi, yi] = ring[i];
        const [xj, yj] = ring[j];
        if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) hit = !hit;
      }
    if (hit) return code;
  }
  return null;
}
// Landfall points sit on the coastline, so test a little way inland too.
const landState = (lon, lat) => stateAt(lon, lat) || stateAt(lon, lat + 0.15) || stateAt(lon - 0.15, lat) || stateAt(lon + 0.15, lat) || stateAt(lon, lat - 0.15);
const category = (kt) => (kt >= 137 ? 5 : kt >= 113 ? 4 : kt >= 96 ? 3 : kt >= 83 ? 2 : kt >= 64 ? 1 : 0);
const hl = readFileSync(hurdatPath, 'utf8').split(/\r?\n/);
let landfalls = 0;
for (let i = 0; i < hl.length; i++) {
  const head = hl[i].split(',').map((s) => s.trim());
  if (!/^AL\d{6}$/.test(head[0])) continue;
  const n = +head[2];
  const rows = hl.slice(i + 1, i + 1 + n).map((l) => l.split(',').map((s) => s.trim()));
  i += n;
  const year = +head[0].slice(4);
  if (year < 1900) continue;
  const pt = (r) => {
    const lat = parseFloat(r[4]) * (r[4].endsWith('S') ? -1 : 1);
    const lon = parseFloat(r[5]) * (r[5].endsWith('W') ? -1 : 1);
    return [r2(lon), r2(lat)];
  };
  const track = rows.map((r) => [...pt(r), +r[6], `${r[0]}${r[1]}`]);
  for (const r of rows) {
    if (r[2] !== 'L' || r[3] !== 'HU') continue;
    const [lon, lat] = pt(r);
    const st = landState(lon, lat);
    if (!st) continue; // landfall outside the lower 48
    const d = `${r[0].slice(0, 4)}-${r[0].slice(4, 6)}-${r[0].slice(6, 8)}`;
    const kt = +r[6];
    out[+r[0].slice(4, 6) - 1].hurricanes.push({
      d,
      time: r[1],
      name: head[1] === 'UNNAMED' ? null : head[1].charAt(0) + head[1].slice(1).toLowerCase(),
      id: head[0],
      cat: category(kt),
      windMph: Math.round((kt * 1.15078) / 5) * 5,
      windKt: kt,
      pressure: +r[7] > 0 ? +r[7] : null,
      at: [lon, lat],
      state: st,
      track,
    });
    landfalls++;
  }
}

mkdirSync('public/data/weather-history', { recursive: true });
out.forEach((m, i) => {
  m.source = 'NOAA NCEI Storm Events Database (1996 on) and NOAA NHC HURDAT2 (1900 on)';
  writeFileSync(`public/data/weather-history/${String(i + 1).padStart(2, '0')}.json`, JSON.stringify(m));
});
console.log(`weather-history: ${kept} episodes, ${landfalls} hurricane landfalls`);
