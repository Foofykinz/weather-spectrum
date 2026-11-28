// Builds public/data/states.json: outlines of the lower 48 states and DC, for
// the video studio's maps (src/studio). { "OK": [ring, ring, ...], ... } where
// each ring is [[lon, lat], ...] rounded to 0.01 degree; holes and islands are
// rings too (fill with the even-odd rule).
//
// Source: us-atlas 3.0.1 (ISC), from the US Census Bureau's 1:10,000,000
// cartographic boundary files (public domain).
// Run when needed:  node scripts/build-states.mjs

import { writeFileSync, mkdirSync } from 'node:fs';
import { feature } from 'topojson-client';

const URL = 'https://cdn.jsdelivr.net/npm/us-atlas@3.0.1/states-10m.json';
const FIPS = {
  '01': 'AL', '04': 'AZ', '05': 'AR', '06': 'CA', '08': 'CO', '09': 'CT', '10': 'DE', '11': 'DC', '12': 'FL', '13': 'GA',
  '16': 'ID', '17': 'IL', '18': 'IN', '19': 'IA', '20': 'KS', '21': 'KY', '22': 'LA', '23': 'ME', '24': 'MD', '25': 'MA',
  '26': 'MI', '27': 'MN', '28': 'MS', '29': 'MO', '30': 'MT', '31': 'NE', '32': 'NV', '33': 'NH', '34': 'NJ', '35': 'NM',
  '36': 'NY', '37': 'NC', '38': 'ND', '39': 'OH', '40': 'OK', '41': 'OR', '42': 'PA', '44': 'RI', '45': 'SC', '46': 'SD',
  '47': 'TN', '48': 'TX', '49': 'UT', '50': 'VT', '51': 'VA', '53': 'WA', '54': 'WV', '55': 'WI', '56': 'WY',
};

const res = await fetch(URL);
if (!res.ok) throw new Error(`State download failed (${res.status})`);
const topo = await res.json();
const r = (n) => Math.round(n * 100) / 100;
const out = {};
for (const f of feature(topo, topo.objects.states).features) {
  const code = FIPS[String(f.id).padStart(2, '0')];
  if (!code) continue; // Alaska, Hawaii and territories: not on the lower-48 map
  const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
  out[code] = polys.flat().map((ring) => ring.map(([x, y]) => [r(x), r(y)]).filter((p, i, a) => i === 0 || p[0] !== a[i - 1][0] || p[1] !== a[i - 1][1]));
}
mkdirSync('public/data', { recursive: true });
const json = JSON.stringify(out);
writeFileSync('public/data/states.json', json);
console.log(`${Object.keys(out).length} states, ${(json.length / 1024).toFixed(0)} KB`);
