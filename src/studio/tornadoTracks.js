import { cityList } from './canvas';
import { fetchBuffered } from '../utils/fetchTimeout.js';

// The tornadoes of one or more days (midnight to midnight Central Standard
// Time, as the SPC record dates them), for the tornado tracks post and video. Which tornadoes there were, and their
// facts (time, rating, deaths, injuries, path length and width), come from the
// official record wherever it exists:
//   Through LAST_OFFICIAL_YEAR: the Storm Prediction Center's Severe Weather
//     Database (public/data/tornadoes/YYYY.json, scripts/build-tornadoes.mjs).
//     Each tornado's path is drawn from the NWS damage survey of it when one
//     can be matched (start point within 4 miles, within a day); otherwise as
//     a straight line from its recorded start to its end.
//   After that (the current year): the NWS Damage Assessment Toolkit's
//     surveys, which are preliminary. Their dates are entered by hand, so any
//     whose name gives a different date are listed as warnings.

export const LAST_OFFICIAL_YEAR = 2025;
const DAT = 'https://services.dat.noaa.gov/arcgis/rest/services/nws_damageassessmenttoolkit/DamageViewer/FeatureServer';
const pad2 = (n) => String(n).padStart(2, '0');

const yearCache = new Map();
const loadYear = (yr) => {
  if (!yearCache.has(yr))
    yearCache.set(
      yr,
      fetch(`/data/tornadoes/${yr}.json`)
        .then((r) => (r.ok ? r.json() : { tornadoes: [] }))
        .catch((err) => {
          yearCache.delete(yr);
          throw err;
        })
    );
  return yearCache.get(yr);
};

async function datLines(start, end) {
  const ts = (d) => `TIMESTAMP '${d.toISOString().slice(0, 19).replace('T', ' ')}'`;
  const where = `stormdate >= ${ts(start)} AND stormdate < ${ts(end)}`;
  const url = `${DAT}/1/query?where=${encodeURIComponent(where)}&outFields=event_id,efscale,length,width,fatalities,injuries,stormdate,starttime&outSR=4326&f=geojson`;
  const r = await fetchBuffered(url);
  if (!r.ok) throw new Error(`The NWS damage survey service returned ${r.status}`);
  const j = await r.json();
  if (j.error) throw new Error(j.error.message || 'The NWS damage survey service had an error');
  return (j.features || []).filter((f) => f.geometry);
}
const linePts = (g) => (g.type === 'LineString' ? g.coordinates : g.type === 'MultiLineString' ? g.coordinates.flat() : []);

// The day (Central Standard Time) of the newest dated survey, YYYY-MM-DD.
export async function latestTrackDay() {
  const now = new Date().toISOString().slice(0, 19).replace('T', ' ');
  const where = encodeURIComponent(`stormdate IS NOT NULL AND stormdate <= TIMESTAMP '${now}'`);
  const r = await fetchBuffered(`${DAT}/1/query?where=${where}&outFields=stormdate&orderByFields=stormdate%20DESC&resultRecordCount=1&returnGeometry=false&f=json`);
  const j = r.ok ? await r.json() : null;
  const t = j?.features?.[0]?.attributes?.stormdate;
  if (!t) return null;
  const d = new Date(t - 6 * 3600e3);
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}

export const miles = (lon1, lat1, lon2, lat2) => Math.hypot((lon2 - lon1) * 69.17 * Math.cos(((lat1 + lat2) / 2) * (Math.PI / 180)), (lat2 - lat1) * 69.17);
// Rating as written: F-scale before February 2007, EF after; U when unknown.
const ratingOf = (mag, utc) => (mag < 0 ? (utc >= Date.UTC(2007, 1, 1) ? 'EFU' : 'FU') : `${utc >= Date.UTC(2007, 1, 1) ? 'EF' : 'F'}${mag}`);

// Nearest city (20,000+ people) to a path, within 10 miles: { name, st } or null.
export function nearestCity(path) {
  let best = null;
  for (const [name, st, lon, lat] of cityList() || []) {
    for (const [x, y] of path) {
      const d = miles(lon, lat, x, y);
      if (d <= 10 && (!best || d < best.d)) best = { name, st, d };
    }
  }
  return best;
}

// -> { tornadoes: [{ utc, mag, rating, states, inj, fat, len, wid, path, surveyed, name }], official, start, end, days, warnings }
export async function loadTornadoDays(day, days = 1) {
  const start = new Date(`${day}T06:00:00Z`); // midnight CST
  const end = new Date(start.getTime() + days * 86400e3);
  const yr = start.getUTCFullYear();
  if (yr <= LAST_OFFICIAL_YEAR) {
    const years = [...new Set([yr, new Date(end.getTime() - 1).getUTCFullYear()])].filter((y) => y <= LAST_OFFICIAL_YEAR);
    const files = await Promise.all(years.map((y) => loadYear(y).then((f) => ({ y, f }))));
    const list = [];
    for (const { y, f } of files) {
      for (const [mo, dy, time, tz, states, mag, inj, fat, slat, slon, elat, elon, len, wid] of f.tornadoes) {
        const [hh, mm] = time.split(':').map(Number);
        // Times are Central Standard Time (tz 3), or GMT (tz 9).
        const utc = Date.UTC(y, mo - 1, dy, hh, mm) + (tz === 3 ? 6 * 3600e3 : 0);
        if (utc < start.getTime() || utc >= end.getTime()) continue;
        const s = [slon, slat];
        const e = elat && elon ? [elon, elat] : s;
        list.push({ utc, mag, rating: ratingOf(mag, utc), states: states.split(','), inj, fat, len, wid, start: s, path: [s, e], surveyed: false, name: null });
      }
    }
    // Survey paths, matched by start point and date (each used once).
    let surveys = [];
    try {
      surveys = await datLines(new Date(start.getTime() - 86400e3), new Date(end.getTime() + 86400e3));
    } catch {
      surveys = []; // paths are a bonus; the record stands on its own
    }
    const used = new Set();
    for (const t of list) {
      let best = null;
      surveys.forEach((f, i) => {
        if (used.has(i)) return;
        const pts = linePts(f.geometry);
        if (!pts.length) return;
        const when = f.properties.starttime || f.properties.stormdate;
        if (when && Math.abs(when - t.utc) > 36 * 3600e3) return;
        const d = Math.min(miles(pts[0][0], pts[0][1], t.start[0], t.start[1]), miles(pts[pts.length - 1][0], pts[pts.length - 1][1], t.start[0], t.start[1]));
        if (d <= 4 && (!best || d < best.d)) best = { i, d, pts, f };
      });
      if (best) {
        used.add(best.i);
        // Survey lines may be drawn either way round; start at the recorded start.
        const pts = best.pts;
        const flip = miles(pts[0][0], pts[0][1], t.start[0], t.start[1]) > miles(pts[pts.length - 1][0], pts[pts.length - 1][1], t.start[0], t.start[1]);
        t.path = flip ? pts.slice().reverse() : pts;
        t.surveyed = true;
        t.name = best.f.properties.event_id || null;
      }
    }
    list.sort((a, b) => a.utc - b.utc);
    return { tornadoes: list, official: true, start, end, days, warnings: [] };
  }
  // Current year: preliminary surveys.
  const lines = await datLines(start, end);
  const warnings = [];
  const list = lines
    .map((f) => {
      const p = f.properties;
      const path = linePts(f.geometry);
      const ef = /^EF[0-5]$/.test(p.efscale) ? +p.efscale[2] : -1;
      const m = /(\d{1,2})\/(\d{1,2})\/(\d{2,4})/.exec(p.event_id || '');
      if (m && p.stormdate) {
        const y = m[3].length === 2 ? 2000 + +m[3] : +m[3];
        const rec = new Date(p.stormdate - 6 * 3600e3);
        if (Date.UTC(y, +m[1] - 1, +m[2]) !== Date.UTC(rec.getUTCFullYear(), rec.getUTCMonth(), rec.getUTCDate()))
          warnings.push(`"${p.event_id}" is dated ${rec.toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' })} in the survey records.`);
      }
      return {
        utc: p.starttime || p.stormdate,
        mag: ef,
        rating: ef < 0 ? 'EFU' : `EF${ef}`,
        states: [],
        inj: p.injuries > 0 ? p.injuries : 0,
        fat: p.fatalities > 0 ? p.fatalities : 0,
        len: p.length > 0 ? p.length : 0,
        wid: p.width > 0 ? p.width : 0,
        start: path[0],
        path,
        surveyed: true,
        name: p.event_id || null,
      };
    })
    .filter((t) => t.path.length)
    .sort((a, b) => a.utc - b.utc);
  return { tornadoes: list, official: false, start, end, days, warnings };
}

// "Palm Beach Tornado 11/21/26" -> "Palm Beach"
export const trackName = (s) =>
  String(s || '')
    .replace(/\s*\d{1,2}\/\d{1,2}\/\d{2,4}\s*$/, '')
    .replace(/\s*tornado\s*$/i, '')
    .trim();

// Colors by rating number (-1: unknown), weakest to strongest.
export const RATING_COLORS = ['#7dd3fc', '#4ade80', '#facc15', '#fb923c', '#ef4444', '#d946ef'];
export const ratingColor = (mag) => (mag >= 0 ? RATING_COLORS[mag] : '#9ca3af');
// Busiest area: the tornadoes near the one with the most others near it.
export function busiest(tornadoes) {
  const mid = (t) => t.path[Math.floor(t.path.length / 2)];
  const near = (a, b) => Math.abs(a[0] - b[0]) < 6 && Math.abs(a[1] - b[1]) < 4;
  let best = 0;
  let bestN = -1;
  tornadoes.forEach((t, i) => {
    const n = tornadoes.reduce((k, o) => k + (near(mid(t), mid(o)) ? 1 : 0), 0);
    if (n > bestN) [best, bestN] = [i, n];
  });
  return tornadoes.filter((t) => near(mid(tornadoes[best]), mid(t)));
}
