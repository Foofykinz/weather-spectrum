import { fetchBuffered } from '../../utils/fetchTimeout.js';

// The current year's tornadoes, preliminary: the NWS Damage Assessment Toolkit's
// surveys (public domain), as records in the same row format as the final ones
// (agg.js), so the statistics engine reads them the same way. The final record
// (SPC's Severe Weather Database) replaces them when SPC publishes the year.
//
// What a survey gives, and what it doesn't:
//   - Surveyed tornadoes, with ratings (EF0-EF5, EFU unknown), path length (miles),
//     width (yards), deaths and injuries. Wind damage surveys ("TSTM/Wind") and
//     surveys with no rating category ("N/A") are left out.
//   - It's incomplete during the year: not every tornado has been surveyed or entered.
//   - The states a tornado touched aren't recorded: they're worked out here from its
//     surveyed path (each point placed in a state outline). No counties.
//   - A tornado crossing between two NWS offices' areas can be surveyed as two tracks.
//     Two tracks the same day where one ends within 1.5 miles and 30 minutes of where
//     and when the other starts are joined into one tornado.
//   - Times: the survey's start time (or its date) in Central Standard Time, as SPC dates.
//
// No DOM: runs in Node and in the browser.

const DAT = 'https://services.dat.noaa.gov/arcgis/rest/services/nws_damageassessmenttoolkit/DamageViewer/FeatureServer/1/query';
export const PRELIM_SOURCE = { name: 'NWS Damage Assessment Toolkit damage surveys', url: 'https://apps.dat.noaa.gov/stormdamage/damageviewer/' };

const miles = (a, b) => Math.hypot((b[0] - a[0]) * 69.17 * Math.cos(((a[1] + b[1]) / 2) * (Math.PI / 180)), (b[1] - a[1]) * 69.17);

// State outlines (geo-states.json, packed: [x0, y0, dx, dy, ...] in hundredths of a degree) as lon/lat rings with boxes.
export function stateShapes(geo) {
  const out = [];
  for (const [st, packed] of Object.entries(geo?.states || {})) {
    const rings = packed.map((r) => {
      const ring = [];
      let x = r[0];
      let y = r[1];
      for (let i = 0; i < r.length; i += 2) {
        if (i) {
          x += r[i];
          y += r[i + 1];
        }
        ring.push([x / 100, y / 100]);
      }
      return ring;
    });
    const xs = rings.flat().map((p) => p[0]);
    const ys = rings.flat().map((p) => p[1]);
    out.push({ st, rings, box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] });
  }
  return out;
}
function inRings(rings, [lon, lat]) {
  let hit = false;
  for (const ring of rings)
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i];
      const [xj, yj] = ring[j];
      if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) hit = !hit;
    }
  return hit;
}
function stateAt(shapes, p) {
  for (const s of shapes) if (p[0] >= s.box[0] && p[0] <= s.box[2] && p[1] >= s.box[1] && p[1] <= s.box[3] && inRings(s.rings, p)) return s.st;
  return null;
}
// The path's states, in order, with the share of its length in each: [[st, share], ...].
// Points every half mile or so, so a short crossing isn't missed.
export function statesAlong(shapes, path) {
  const pts = [];
  for (let i = 0; i < path.length; i++) {
    if (i) {
      const a = path[i - 1];
      const b = path[i];
      const n = Math.min(400, Math.ceil(miles(a, b) / 0.5));
      for (let k = 1; k < n; k++) pts.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
    }
    pts.push(path[i]);
  }
  const share = new Map();
  let last = null;
  for (let i = 0; i < pts.length; i++) {
    const st = stateAt(shapes, pts[i]) || last; // a point just off a coast or a border line: the state before it
    if (!st) continue;
    last = st;
    const d = i ? miles(pts[i - 1], pts[i]) : 0;
    share.set(st, (share.get(st) || 0) + d);
  }
  const total = [...share.values()].reduce((a, b) => a + b, 0);
  return [...share.entries()].map(([st, d]) => [st, total > 0 ? d / total : 1 / share.size]);
}

const ratingOf = (s) => (/^EF[0-5]$/.test(s) ? +s[2] : /^EFU$/i.test(s) ? -9 : null); // null: not a tornado survey

// Surveys -> tornadoes (joined across offices), each { utc, mag, inj, fat, len, wid, path }.
export function tornadoesOf(features) {
  const list = [];
  for (const f of features) {
    const a = f.attributes || f.properties || {};
    const mag = ratingOf(String(a.efscale || '').trim());
    if (mag == null) continue;
    const g = f.geometry;
    const path = g?.paths ? g.paths.flat() : g?.coordinates ? (g.type === 'MultiLineString' ? g.coordinates.flat() : g.coordinates) : [];
    const start = a.startlon && a.startlat ? [a.startlon, a.startlat] : path[0];
    const end = a.endlon && a.endlat ? [a.endlon, a.endlat] : path[path.length - 1];
    const pts = path.length ? path : [start, end].filter(Boolean);
    if (!pts.length) continue;
    // Survey lines may be drawn either way round: start at the recorded start.
    const flip = start && miles(pts[0], start) > miles(pts[pts.length - 1], start);
    list.push({
      utc: a.starttime || a.stormdate,
      end: a.endtime || a.starttime || a.stormdate,
      mag,
      inj: a.injuries > 0 ? a.injuries : 0,
      fat: a.fatalities > 0 ? a.fatalities : 0,
      len: a.length > 0 ? a.length : 0,
      wid: a.width > 0 ? a.width : 0,
      path: flip ? pts.slice().reverse() : pts,
    });
  }
  list.sort((x, y) => x.utc - y.utc);
  // One tornado surveyed by two offices: join a track that starts where and when another ends.
  const out = [];
  for (const t of list) {
    const prev = out.find((o) => t.utc - o.end >= -10 * 60e3 && t.utc - o.end <= 30 * 60e3 && miles(o.path[o.path.length - 1], t.path[0]) <= 1.5);
    if (prev) {
      prev.path = [...prev.path, ...t.path];
      prev.end = Math.max(prev.end, t.end);
      prev.mag = Math.max(prev.mag, t.mag);
      prev.inj += t.inj;
      prev.fat += t.fat;
      prev.len += t.len;
      prev.wid = Math.max(prev.wid, t.wid);
      prev.joined = (prev.joined || 1) + 1;
    } else out.push({ ...t });
  }
  return out;
}

// Tornadoes -> rows (agg.js): [mo, dy, min, tz, mag, fc, inj, fat, slat, slon, elat, elon, len, wid, segs].
// A tornado's rating in each state it touched is its overall rating (surveys don't rate each state).
// Deaths and injuries are kept with the state the tornado started in.
export function rowsOf(tornadoes, shapes, year) {
  const rows = [];
  for (const t of tornadoes) {
    const cst = new Date(t.utc - 6 * 3600e3);
    if (cst.getUTCFullYear() !== year) continue;
    const states = statesAlong(shapes, t.path);
    if (!states.length) continue; // outside every state (offshore)
    const segs = states.map(([st, share], i) => [st, t.mag, +(t.len * share).toFixed(2), i ? 0 : t.inj, i ? 0 : t.fat, t.wid, []]);
    const s = t.path[0];
    const e = t.path[t.path.length - 1];
    rows.push([cst.getUTCMonth() + 1, cst.getUTCDate(), cst.getUTCHours() * 60 + cst.getUTCMinutes(), 3, t.mag, 0, t.inj, t.fat, s[1], s[0], e[1], e[0], +t.len.toFixed(2), Math.round(t.wid), segs]);
  }
  rows.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);
  return rows;
}

// A year's surveys from the service (pages of up to 2,000), with paths simplified to about 500 m.
// Each page within 45 s, body included (a page of 2,000 paths is several megabytes).
export async function fetchSurveys(year, fetchFn = (u) => fetchBuffered(u, { timeout: 45000 })) {
  const ts = (d) => `TIMESTAMP '${d.toISOString().slice(0, 19).replace('T', ' ')}'`;
  const from = new Date(Date.UTC(year, 0, 1, 6)); // midnight CST
  const to = new Date(Date.UTC(year + 1, 0, 1, 6));
  const where = `stormdate >= ${ts(new Date(from.getTime() - 86400e3))} AND stormdate < ${ts(new Date(to.getTime() + 86400e3))}`;
  const fields = 'objectid,stormdate,starttime,endtime,startlat,startlon,endlat,endlon,length,width,injuries,fatalities,efscale';
  const out = [];
  for (let offset = 0; offset < 50000; offset += 2000) {
    const url = `${DAT}?where=${encodeURIComponent(where)}&outFields=${fields}&orderByFields=objectid&resultOffset=${offset}&resultRecordCount=2000&returnGeometry=true&maxAllowableOffset=0.005&geometryPrecision=4&outSR=4326&f=json`;
    const r = await fetchFn(url);
    if (!r.ok) throw new Error(`The NWS damage survey service returned ${r.status}.`);
    const j = await r.json();
    if (j.error) throw new Error(j.error.message || 'The NWS damage survey service had an error.');
    out.push(...(j.features || []));
    if (!j.exceededTransferLimit && (j.features || []).length < 2000) break;
  }
  return out;
}

// -> { rows, asOf, surveys, tornadoes, joined }
export async function loadPrelimTornadoes(year, geoStates, fetchFn) {
  const features = await fetchSurveys(year, fetchFn);
  const tornadoes = tornadoesOf(features);
  const rows = rowsOf(tornadoes, stateShapes(geoStates), year);
  return { rows, asOf: new Date().toISOString(), surveys: features.length, tornadoes: rows.length, joined: tornadoes.filter((t) => t.joined).length };
}
