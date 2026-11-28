// Builds public/data/cities.json: towns and cities of the lower 48 for the
// studio video maps, from Natural Earth's populated places (public domain).
//
// Source: ne_10m_populated_places_simple.geojson, natural-earth-vector v5.1.2
// https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/ne_10m_populated_places_simple.geojson
//
// Usage: node scripts/build-cities.mjs <path to that file>
// Output: [[name, state, lon, lat, population], ...], largest first.

import { readFileSync, writeFileSync } from 'node:fs';

const src = process.argv[2];
if (!src) throw new Error('Pass the path to ne_10m_populated_places_simple.geojson');
const geo = JSON.parse(readFileSync(src, 'utf8'));

const STATE_CODES = {
  Alabama: 'AL', Arizona: 'AZ', Arkansas: 'AR', California: 'CA', Colorado: 'CO', Connecticut: 'CT', Delaware: 'DE', 'District of Columbia': 'DC',
  Florida: 'FL', Georgia: 'GA', Idaho: 'ID', Illinois: 'IL', Indiana: 'IN', Iowa: 'IA', Kansas: 'KS', Kentucky: 'KY', Louisiana: 'LA', Maine: 'ME',
  Maryland: 'MD', Massachusetts: 'MA', Michigan: 'MI', Minnesota: 'MN', Mississippi: 'MS', Missouri: 'MO', Montana: 'MT', Nebraska: 'NE', Nevada: 'NV',
  'New Hampshire': 'NH', 'New Jersey': 'NJ', 'New Mexico': 'NM', 'New York': 'NY', 'North Carolina': 'NC', 'North Dakota': 'ND', Ohio: 'OH', Oklahoma: 'OK',
  Oregon: 'OR', Pennsylvania: 'PA', 'Rhode Island': 'RI', 'South Carolina': 'SC', 'South Dakota': 'SD', Tennessee: 'TN', Texas: 'TX', Utah: 'UT',
  Vermont: 'VT', Virginia: 'VA', Washington: 'WA', 'West Virginia': 'WV', Wisconsin: 'WI', Wyoming: 'WY',
};

// Spelling fixes for names Natural Earth has wrong.
const FIX = { Barlett: 'Bartlett' };

const out = [];
for (const f of geo.features) {
  const p = f.properties;
  if (p.adm0_a3 !== 'USA' && p.sov_a3 !== 'US1') continue;
  const st = STATE_CODES[p.adm1name];
  if (!st) continue; // Alaska, Hawaii, territories
  const pop = Math.max(p.pop_max || 0, p.pop_min || 0);
  if (pop < 20000) continue;
  const name = p.nameascii || p.name;
  out.push([FIX[name] || name, st, Math.round(p.longitude * 1000) / 1000, Math.round(p.latitude * 1000) / 1000, pop, p.pop_min || 0]);
}
// Natural Earth sometimes gives a suburb its whole metro area's population
// (Irvine gets Los Angeles's). When a place's metro figure is more than 4
// times its own and a bigger city is within about 40 miles, rank it by its own.
const near = (a, b) => Math.abs(a[2] - b[2]) < 0.75 && Math.abs(a[3] - b[3]) < 0.6;
// Decided from the original figures, then applied, so file order doesn't matter.
const own = out.filter((c) => c[4] > 4 * c[5] && c[5] > 0 && out.some((o) => o !== c && o[4] >= c[4] && near(o, c) && o[5] > c[5]));
for (const c of own) c[4] = c[5];
out.forEach((c) => c.pop());
out.sort((a, b) => b[4] - a[4]);
writeFileSync('public/data/cities.json', JSON.stringify(out));
console.log(`cities.json: ${out.length} places`);
