// Collect the official warning timeline for each event page, from the IEM
// archive of NWS warnings, and save it with the site (src/seo/event-data.json).
// Run by hand when adding an event:  node scripts/build-events.mjs [slug ...]
// (with slugs, only those events are fetched; the others are kept as saved).
//
// For each event: every tornado warning (and severe thunderstorm warning) in
// effect over the tornado's path while it was on the ground, with its issue
// and end times and each follow-up statement (time, first headline line).
// Nothing is summarized: lines are taken from the products themselves.
import { readFileSync, writeFileSync } from 'node:fs';
import { EVENT_PATHS } from '../src/seo/eventPaths.js';

const IEM = 'https://mesonet.agron.iastate.edu';
// Points along each tornado's path and its time window: src/seo/eventPaths.js.
const EVENTS = EVENT_PATHS;

const get = async (url) => {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return r.json();
};

function inside(geom, lon, lat) {
  const polys = geom.type === 'Polygon' ? [geom.coordinates] : geom.coordinates;
  let hit = false;
  for (const rings of polys) for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i];
      const [xj, yj] = ring[j];
      if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) hit = !hit;
    }
  }
  return hit;
}

// First line of the product's headline ("...A TORNADO WARNING REMAINS...") or
// its "* At ..." sentence, cleaned up.
// A headline starts a line ("HAZARD...60 mph wind" in the middle of a line isn't one). A statement
// in several segments (a cancel for one county, then "...REMAINS IN EFFECT" for the rest) is read
// from its segment still in effect, so the update's own words aren't lost behind the cancel.
function headline(text) {
  let t = text.replace(/\r/g, '');
  const segs = t.split(/\n\$\$\n/);
  const live = segs.length > 1 && segs.find((s) => /\/O\.(CON|EXT|EXA|EXB)\./.test(s));
  if (live && live !== segs[0]) t = `${t.split(/\n\s*\n/).slice(0, 2).join('\n\n')}\n\n${live.trim()}`;
  const h = /(?:^|\n)\.\.\.([^\n][\s\S]*?)\.\.\.(?:\n|$)/.exec(t.split(/\n\s*\n/).slice(2).join('\n\n'));
  if (h && h[1].length < 300) return h[1].replace(/\s+/g, ' ').trim();
  const at = /\*?\s*AT (\d{3,4} [AP]M [A-Z]{3})[^\n]*(?:\n(?!\n)[^\n]*)*/i.exec(t);
  return at ? at[0].replace(/^\*\s*/, '').replace(/\s+/g, ' ').trim().slice(0, 300) : null;
}

const only = process.argv.slice(2);
const out = only.length ? JSON.parse(readFileSync('src/seo/event-data.json', 'utf8')) : {};
for (const [slug, ev] of Object.entries(EVENTS)) {
  if (only.length && !only.includes(slug)) continue;
  const seen = new Map();
  const t0 = Date.parse(ev.start.replace('Z', ':00Z'));
  const t1 = Date.parse(ev.end.replace('Z', ':00Z'));
  for (let t = t0; t <= t1; t += 10 * 60e3) {
    const ts = new Date(t).toISOString().slice(0, 16) + 'Z';
    const j = await get(`${IEM}/geojson/sbw.py?ts=${ts}`);
    for (const f of j.features) {
      const p = f.properties;
      if (p.wfo !== ev.wfo || !['TO', 'SV'].includes(p.phenomena) || p.significance !== 'W') continue;
      if (!ev.points.some(([lat, lon]) => inside(f.geometry, lon, lat))) continue;
      seen.set(`${p.phenomena}.${p.eventid}`, { phen: p.phenomena, etn: p.eventid, year: p.year });
    }
  }
  const warnings = [];
  for (const w of seen.values()) {
    const e = await get(`${IEM}/json/vtec_event.py?wfo=${ev.wfo}&year=${w.year}&phenomena=${w.phen}&significance=W&etn=${w.etn}`);
    const updates = (e.svs || []).map((s) => ({ time: s.valid, line: headline(s.text || '') })).filter((u) => u.line);
    warnings.push({
      phen: w.phen,
      etn: w.etn,
      issued: e.utc_issue,
      expires: e.utc_expire,
      first: headline(e.report?.text || ''),
      tags: {
        tornado: /TORNADO\.\.\.(OBSERVED|RADAR INDICATED)/i.exec(e.report?.text || '')?.[1]?.toUpperCase() || null,
        emergency: /TORNADO EMERGENCY/i.test([e.report?.text, ...(e.svs || []).map((s) => s.text)].join(' ')),
      },
      counties: [...new Set((e.ugcs || []).map((u) => `${u.name}, ${u.ugc.slice(0, 2)}`))],
      updates,
      link: `${IEM}/vtec/?year=${w.year}&wfo=K${ev.wfo}&phenomena=${w.phen}&significance=W&eventid=${String(w.etn).padStart(4, '0')}`,
    });
  }
  warnings.sort((a, b) => Date.parse(a.issued) - Date.parse(b.issued));
  out[slug] = { warnings };
  console.log(slug, warnings.map((w) => `${w.phen}#${w.etn} ${w.issued}-${w.expires} updates:${w.updates.length}${w.tags.emergency ? ' EMERGENCY' : ''}`));
}
writeFileSync('src/seo/event-data.json', JSON.stringify(out, null, 1));
