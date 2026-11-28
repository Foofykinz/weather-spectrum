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

const out = [];
for (const f of geo.features) {
  const p = f.properties;
  if (p.adm0_a3 !== 'USA' && p.sov_a3 !== 'US1') continue;
  const st = STATE_CODES[p.adm1name];
  if (!st) continue; // Alaska, Hawaii, territories
  const pop = Math.max(p.pop_max || 0, p.pop_min || 0);
  if (pop < 20000) continue;
  out.push([p.nameascii || p.name, st, Math.round(p.longitude * 1000) / 1000, Math.round(p.latitude * 1000) / 1000, pop]);
}
out.sort((a, b) => b[4] - a[4]);
writeFileSync('public/data/cities.json', JSON.stringify(out));
console.log(`cities.json: ${out.length} places`);
