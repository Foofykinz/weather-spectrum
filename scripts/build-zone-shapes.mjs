// Builds public/data/zone-shapes.json: the outlines of every NWS public
// forecast zone in the lower 48 (the areas most watches, warnings and
// advisories are issued for, e.g. TXZ086), keyed by UGC code. The studio's
// "Warnings & advisories" post draws alerts with these instead of asking the
// NWS API for each zone (a big winter storm can cover hundreds).
//
// Source: the IEM copy of the NWS UGC database (current definitions), the same
// as scripts/build-ugc-shapes.mjs. Run when NWS zone definitions change:
//   node scripts/build-zone-shapes.mjs
//
// Format: as ugc-shapes.json. { "TXZ086": [[x0, y0, dx, dy, ...], ...ring] },
// lon/lat x 100, first point absolute, then differences.

import { writeFileSync, mkdirSync } from 'node:fs';

const URL = 'https://mesonet.agron.iastate.edu/api/1/nws/ugcs.geojson';
const MARINE = /^(AM|AN|GM|LC|LE|LH|LM|LO|LS|PH|PK|PM|PS|PZ|SL)Z/;
const FAR = /^(AK|HI|PR|VI|GU|AS|MP)/;

const res = await fetch(URL);
if (!res.ok) throw new Error(`UGC download failed (${res.status})`);
const geo = await res.json();

const out = {};
let rings = 0;
for (const f of geo.features) {
  const ugc = f.properties.ugc;
  if (!f.geometry || ugc[2] !== 'Z' || MARINE.test(ugc) || FAR.test(ugc)) continue;
  const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
  const list = (out[ugc] ||= []);
  for (const poly of polys) {
    for (const ring of poly) {
      const enc = [];
      let px = 0;
      let py = 0;
      for (const [lon, lat] of ring) {
        const x = Math.round(lon * 100);
        const y = Math.round(lat * 100);
        if (enc.length && x === px && y === py) continue;
        enc.push(enc.length ? x - px : x, enc.length ? y - py : y);
        px = x;
        py = y;
      }
      if (enc.length >= 6) {
        list.push(enc);
        rings++;
      }
    }
  }
}

mkdirSync('public/data', { recursive: true });
const json = JSON.stringify(out);
writeFileSync('public/data/zone-shapes.json', json);
console.log(`${Object.keys(out).length} zones, ${rings} rings, ${(json.length / 1024).toFixed(0)} KB`);
