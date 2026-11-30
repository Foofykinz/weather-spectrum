// Builds public/data/cities.json: the towns and cities of the lower 48 used for
// map labels and for "near ..." / "includes ..." wording in the studio.
//
// Sources (all public domain):
//   US Census Bureau 2025 Gazetteer, places: official names and locations
//     https://www2.census.gov/geo/docs/maps-data/data/gazetteer/2025_Gazetteer/2025_Gaz_place_national.zip
//   US Census Bureau Vintage 2025 population estimates, cities and towns
//     https://www2.census.gov/programs-surveys/popest/datasets/2020-2025/cities/totals/sub-est2025.csv
//   Natural Earth populated places (metro-area populations, used only to
//     rank big cities by their metro area, so Atlanta and Miami outrank
//     larger-by-city-limits places on the zoomed-out map; and for a few large
//     unincorporated places the Census estimates don't cover)
//     https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/ne_10m_populated_places_simple.geojson
//
// Every incorporated place of 10,000 people or more (2025 estimate) is kept.
// Smaller towns (300 to 9,999 people) go in public/data/towns.json, for labels
// on close-up maps only (never for "near ..." wording).
//
// Usage: node scripts/build-cities.mjs <gazetteer .txt> <sub-est2025.csv> <natural earth .geojson>
// Output: [[name, state, lon, lat, rank population], ...], largest first.

import { readFileSync, writeFileSync } from 'node:fs';

const [gazPath, popPath, nePath] = process.argv.slice(2);
if (!gazPath || !popPath || !nePath) throw new Error('Usage: node scripts/build-cities.mjs <gazetteer txt> <sub-est csv> <natural earth geojson>');

const FAR = new Set(['AK', 'HI', 'PR']);
const MIN_POP = 10000;
const TOWN_POP = 300;
const towns = [];

// "Moore city" -> "Moore"; "Nashville-Davidson metropolitan government (balance)" -> "Nashville";
// "San Buenaventura (Ventura) city" -> "Ventura"; "Boise City city" -> "Boise".
function cleanName(raw) {
  let n = raw.replace(/ \(balance\)$/, '');
  const alias = /^.*? \(([^)]+)\)/.exec(n);
  if (alias) n = alias[1];
  const consolidated = /(government|urban county|county|\(balance\))/i.test(raw) && /[-/]/.test(n);
  n = n.replace(/ (city and borough|consolidated government|metropolitan government|metro government|unified government|urban county|county|city|town|village|borough|municipality|plantation|corporation)$/i, '');
  if (consolidated) n = n.split(/[-/]/)[0];
  return { 'Boise City': 'Boise' }[n] || n;
}

// Population estimates (Latin-1): place totals are SUMLEV 162.
const popLines = readFileSync(popPath, 'latin1').split(/\r?\n/);
const head = popLines[0].split(',');
const ix = Object.fromEntries(head.map((h, i) => [h, i]));
const popOf = new Map();
for (const line of popLines.slice(1)) {
  if (!line.startsWith('162,')) continue;
  // Names can hold commas inside quotes.
  const v = line.match(/("([^"]*)"|[^,]*)(,|$)/g).map((s) => s.replace(/,$/, '').replace(/^"|"$/g, ''));
  popOf.set(`${v[ix.STATE]}${v[ix.PLACE]}`, +v[ix.POPESTIMATE2025]);
}

// Gazetteer: names and locations, joined by GEOID (state + place code).
const places = [];
const gaz = readFileSync(gazPath, 'utf8').split(/\r?\n/);
const gh = gaz[0].split('|').map((s) => s.trim());
const gi = Object.fromEntries(gh.map((h, i) => [h, i]));
for (const line of gaz.slice(1)) {
  if (!line.trim()) continue;
  const v = line.split('|').map((s) => s.trim());
  const st = v[gi.USPS];
  if (FAR.has(st)) continue;
  const pop = popOf.get(v[gi.GEOID]);
  if (!pop || pop < TOWN_POP) continue;
  if (pop < MIN_POP) {
    towns.push([cleanName(v[gi.NAME]), st, Math.round(+v[gi.INTPTLONG] * 1000) / 1000, Math.round(+v[gi.INTPTLAT] * 1000) / 1000, pop]);
    continue;
  }
  places.push({ name: cleanName(v[gi.NAME]), st, lon: Math.round(+v[gi.INTPTLONG] * 1000) / 1000, lat: Math.round(+v[gi.INTPTLAT] * 1000) / 1000, pop, rank: pop });
}

// Natural Earth: metro populations for ranking, matched by name and state.
const STATE_CODES = {
  Alabama: 'AL', Arizona: 'AZ', Arkansas: 'AR', California: 'CA', Colorado: 'CO', Connecticut: 'CT', Delaware: 'DE', 'District of Columbia': 'DC',
  Florida: 'FL', Georgia: 'GA', Idaho: 'ID', Illinois: 'IL', Indiana: 'IN', Iowa: 'IA', Kansas: 'KS', Kentucky: 'KY', Louisiana: 'LA', Maine: 'ME',
  Maryland: 'MD', Massachusetts: 'MA', Michigan: 'MI', Minnesota: 'MN', Mississippi: 'MS', Missouri: 'MO', Montana: 'MT', Nebraska: 'NE', Nevada: 'NV',
  'New Hampshire': 'NH', 'New Jersey': 'NJ', 'New Mexico': 'NM', 'New York': 'NY', 'North Carolina': 'NC', 'North Dakota': 'ND', Ohio: 'OH', Oklahoma: 'OK',
  Oregon: 'OR', Pennsylvania: 'PA', 'Rhode Island': 'RI', 'South Carolina': 'SC', 'South Dakota': 'SD', Tennessee: 'TN', Texas: 'TX', Utah: 'UT',
  Vermont: 'VT', Virginia: 'VA', Washington: 'WA', 'West Virginia': 'WV', Wisconsin: 'WI', Wyoming: 'WY',
};
const norm = (s) =>
  s
    .toLowerCase()
    .replace(/, d\.c\.$/, '')
    .replace(/^ft\.? /, 'fort ')
    .replace(/^st\.? /, 'saint ')
    .replace(/[^a-z]/g, '');
const ne = [];
for (const f of JSON.parse(readFileSync(nePath, 'utf8')).features) {
  const p = f.properties;
  if (p.adm0_a3 !== 'USA' && p.sov_a3 !== 'US1') continue;
  const st = STATE_CODES[p.adm1name];
  if (!st) continue;
  ne.push({ name: p.nameascii || p.name, st, lon: p.longitude, lat: p.latitude, max: Math.max(p.pop_max || 0, p.pop_min || 0), min: p.pop_min || 0 });
}
// A suburb Natural Earth gives its whole metro's population (Irvine gets Los
// Angeles's) ranks by its own: decided from the original figures.
const nearNE = (a, b) => Math.abs(a.lon - b.lon) < 0.75 && Math.abs(a.lat - b.lat) < 0.6;
const suburbs = new Set(ne.filter((c) => c.max > 4 * c.min && c.min > 0 && ne.some((o) => o !== c && o.max >= c.max && nearNE(o, c) && o.min > c.min)));
const byKey = new Map(places.map((p) => [`${norm(p.name)}|${p.st}`, p]));
let matched = 0;
let added = 0;
for (const c of ne) {
  const metro = suburbs.has(c) ? c.min : c.max;
  const hit = byKey.get(`${norm(c.name)}|${c.st}`);
  if (hit) {
    hit.rank = Math.max(hit.rank, metro);
    matched++;
  } else if (metro >= 20000 && !places.some((p) => p.st === c.st && Math.abs(p.lon - c.lon) < 0.05 && Math.abs(p.lat - c.lat) < 0.05)) {
    // Not an incorporated place (e.g. Metairie): kept from Natural Earth.
    places.push({ name: c.name, st: c.st, lon: Math.round(c.lon * 1000) / 1000, lat: Math.round(c.lat * 1000) / 1000, pop: c.min || metro, rank: metro });
    added++;
  }
}

places.sort((a, b) => b.rank - a.rank);
writeFileSync('public/data/cities.json', JSON.stringify(places.map((p) => [p.name, p.st, p.lon, p.lat, p.rank])));
towns.sort((a, b) => b[4] - a[4]);
writeFileSync('public/data/towns.json', JSON.stringify(towns));
console.log(`towns.json: ${towns.length} towns`);
console.log(`cities.json: ${places.length} places (${matched} ranked by metro area, ${added} from Natural Earth only)`);
