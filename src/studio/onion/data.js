// The live weather under The onion command center's posts. Official products only, through the
// loaders Studio already uses (SPC and NWS) plus two of its own: the National Hurricane Center's
// outlook areas (NOAA's map service) and GOES-East's color infrared picture (NASA GIBS).
//
// Failure strategy: each product loads on its own with a deadline; one that fails says so by name
// and leaves the others alone. "Nothing there" (an empty outlook) and "couldn't load" are never
// the same thing: status 'ready' with no areas, or 'failed'. Kept 5 minutes (at most 16 products),
// dropped by Refresh; failures are never kept.

import { fetchBuffered } from '../../utils/fetchTimeout.js';
import { fetchOutlook, DEFAULT_FILL, CATEGORIES, outlookUnreachable } from '../../broadcast/spc';
import { loadThreat, hatchLevel, loadAlerts, alertShapes, defaultAlertColor } from '../briefing';
import { STATES } from '../../warnings/history';
import { lonLatToWorld, worldToLonLat } from '../projection.js';
import { targetsOf, insideRing, ringArea, pointIn } from './model.js';

const KEEP_MS = 5 * 60e3;
const MAX_KEPT = 16;
const NHC = 'https://mapservices.weather.noaa.gov/tropical/rest/services/tropical/NHC_tropical_weather/MapServer';
export const NHC_CURRENT_MS = 24 * 3600e3;

const toWorld = (r) => r.map(lonLatToWorld);
const polysOf = (g) => (!g ? [] : g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : []).filter((p) => p.length && p[0].length > 2);
const areaOf = (geometry, more) => {
  const polys = polysOf(geometry).map((p) => p.map(toWorld));
  return { ...more, rings: polys.flat(), outers: polys.map((p) => p[0]) };
};

// SPC: a hazard's probabilities with the hatched areas over them, or the risk categories.
// -> { kind, day, areas: [{ rings, outers, fill, stroke, hatch, label }], max (%), top, hatched, targets, valid, issued }
async function loadSpc(kind, day) {
  const now = Date.now();
  if (kind === 'cat') {
    const o = await fetchOutlook(day);
    if (!o) throw new Error(outlookUnreachable(day) ? "SPC couldn't be reached. Try Refresh in a moment." : `SPC has no day ${day} outlook up right now.`);
    if (o.expire && o.expire < now) throw new Error("SPC's newest outlook has expired. Try Refresh in a moment.");
    const level = (f) => CATEGORIES.findIndex((c) => c.id === f.properties.LABEL);
    const feats = o.features.filter((f) => polysOf(f.geometry).length).sort((a, b) => level(a) - level(b));
    const areas = feats.map((f) => areaOf(f.geometry, { fill: f.properties.fill || DEFAULT_FILL[f.properties.LABEL] || '#888888', stroke: f.properties.stroke || '#000000', hatch: 0, label: f.properties.LABEL }));
    return { kind, day, areas, max: null, top: o.top?.name || '', hatched: false, targets: areas.length ? targetsOf(areas[areas.length - 1].outers) : [], valid: o.valid, issued: o.issued };
  }
  const { geo } = await loadThreat(day, kind);
  const p = geo.features?.[0]?.properties || {};
  const date = (iso) => (iso ? new Date(iso) : null);
  const expire = date(p.EXPIRE_ISO);
  if (expire && expire < now) throw new Error("SPC's newest outlook has expired. Try Refresh in a moment.");
  const pct = (f) => Math.round(parseFloat(f.properties.LABEL) * 100);
  const feats = (geo.features || []).filter((f) => polysOf(f.geometry).length);
  const probs = feats.filter((f) => !hatchLevel(f) && pct(f) > 0).sort((a, b) => pct(a) - pct(b));
  const marks = feats.filter(hatchLevel).sort((a, b) => hatchLevel(a) - hatchLevel(b));
  const areas = [
    ...probs.map((f) => areaOf(f.geometry, { fill: f.properties.fill || '#888888', stroke: f.properties.stroke || '#000000', hatch: 0, label: `${pct(f)}%` })),
    ...marks.map((f) => areaOf(f.geometry, { fill: null, stroke: '#000000', hatch: hatchLevel(f), label: 'hatched' })),
  ];
  const max = probs.length ? pct(probs[probs.length - 1]) : 0;
  let targets = probs.length ? targetsOf(areas[probs.length - 1].outers) : [];
  const hatched = probs.length > 0 && marks.length > 0;
  if (hatched) {
    // Words about a strong tornado point only inside the hatched area (that's what the hatching means).
    const rings = areas.filter((a) => a.hatch).flatMap((a) => a.outers);
    const inHatch = targets.filter((t) => rings.some((r) => insideRing(r, ...lonLatToWorld(t))));
    targets = inHatch.length ? inHatch : targetsOf(rings);
  }
  return { kind, day, areas: probs.length ? areas : [], max, top: '', hatched, targets, valid: date(p.VALID_ISO), issued: date(p.ISSUE_ISO) };
}

// Every alert in effect, by type with how many; and one type's areas.
const loadAlertList = async (fresh) => {
  const a = await loadAlerts(fresh);
  return { ...a, events: a.events.map((e) => ({ ...e, color: defaultAlertColor(e.event) })) };
};
async function loadAlertAreas(event, fresh) {
  const { alerts, asOf } = await loadAlerts(fresh);
  const shapes = await alertShapes(alerts, event);
  // (A zone file's rings are all separate pieces.)
  const areas = shapes.map((s) => {
    const a = areaOf(s.geometry, {});
    const code = (s.p.geocode?.UGC || [])[0]?.slice(0, 2);
    return { rings: a.rings, outers: a.rings, state: STATES[code] || null };
  });
  return { event, color: defaultAlertColor(event), areas: areas.filter((a) => a.outers.length), asOf };
}

// The Hurricane Center's seven-day areas. Its map service keeps the last outlook up for days after
// it ends (out of season), so its age is checked: older than a day isn't "current".
const LEVELS = { low: '#f2dc19', medium: '#ff9500', high: '#ff2020' };
export function parseNhc(j, now = Date.now()) {
  if (!Array.isArray(j?.features)) throw new Error("The Hurricane Center's areas couldn't be read.");
  let issued = null;
  const areas = [];
  for (const f of j.features) {
    const p = f.properties || {};
    const m = /(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})$/.exec(String(p.idp_source || ''));
    const t = m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) : +p.idp_filedate || null;
    if (t && (!issued || t > issued)) issued = t;
    const level = String(p.risk7day || '').toLowerCase();
    if (!LEVELS[level]) continue; // ("nearZero": the Hurricane Center no longer expects anything there)
    const a = areaOf(f.geometry, { level, prob: String(p.prob7day || '').trim(), color: LEVELS[level], basin: p.basin || '' });
    if (!a.outers.length) continue;
    const big = a.outers.reduce((x, y) => (ringArea(y) > ringArea(x) ? y : x));
    areas.push({ ...a, target: worldToLonLat(pointIn(big)) });
  }
  areas.sort((a, b) => (b.basin === 'Atlantic') - (a.basin === 'Atlantic') || parseInt(b.prob, 10) - parseInt(a.prob, 10));
  const when = issued ? new Date(issued) : null;
  return {
    areas,
    issued: when,
    issuedText: when ? `issued ${when.toLocaleString('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' })}` : 'issue time not given',
    current: !!issued && now - issued < NHC_CURRENT_MS,
  };
}
async function loadNhc() {
  const r = await fetchBuffered(`${NHC}/3/query?where=1%3D1&outFields=*&outSR=4326&f=geojson`);
  if (!r.ok) throw new Error(`The Hurricane Center's map service returned ${r.status}. Try Refresh in a moment.`);
  return parseNhc(await r.json());
}

// The newest color infrared picture: every 10 minutes back from 30 minutes ago, as Studio's
// satellite graphic does. Colors are NASA GIBS's own for cloud-top temperature.
const IR = 'GOES-East_ABI_Band13_Clean_Infrared';
export const irUrl = (time) => `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/${IR}/default/${time.toISOString().slice(0, 19)}Z/GoogleMapsCompatible_Level6/{z}/{y}/{x}.png`;
const imageLoads = (url, ms = 12000) =>
  new Promise((res) => {
    const img = new Image();
    const end = (ok) => {
      clearTimeout(timer);
      img.onload = img.onerror = null;
      res(ok);
    };
    const timer = setTimeout(() => {
      end(false);
      img.src = '';
    }, ms);
    img.crossOrigin = 'anonymous';
    img.onload = () => end(img.naturalWidth > 0);
    img.onerror = () => end(false);
    img.src = url;
  });
async function loadInfrared() {
  let t = Math.floor((Date.now() - 30 * 60e3) / 600e3) * 600e3;
  for (let i = 0; i < 9; i++, t -= 600e3) {
    const time = new Date(t);
    if (await imageLoads(irUrl(time).replace('{z}', 3).replace('{y}', 3).replace('{x}', 2))) return { time };
  }
  throw new Error("The newest satellite picture couldn't be loaded. Try Refresh in a moment.");
}

// Everything a post's map asks for, kept and reported on together.
// .scene(post) -> { spc, wind, alerts, alertEvents, nhc, satTime, loading: [names], failed: [{ what, why }], notes: [string] }
export function createOnionData(onChange) {
  const kept = new Map(); // key -> { status, data, error, at }  (least recently used first)
  let fresh = 0;
  let gone = false;
  const ask = (key, load) => {
    let e = kept.get(key);
    if (e && e.status !== 'loading' && Date.now() - e.at > KEEP_MS) e = null;
    if (!e) {
      e = { status: 'loading', data: null, error: null, at: Date.now() };
      const mine = e;
      load()
        .then((data) => Object.assign(mine, { status: 'ready', data, at: Date.now() }))
        .catch((err) => Object.assign(mine, { status: 'failed', error: err?.message || "It couldn't be loaded.", at: Date.now() }))
        .finally(() => !gone && kept.get(key) === mine && onChange());
    }
    kept.delete(key);
    kept.set(key, e);
    while (kept.size > MAX_KEPT) kept.delete(kept.keys().next().value);
    return e;
  };
  return {
    scene(post) {
      const { map, kind } = post;
      const out = { spc: null, wind: null, alerts: {}, alertEvents: null, nhc: null, satTime: null, loading: [], failed: [], notes: [] };
      const take = (what, e) => {
        if (e.status === 'loading') out.loading.push(what);
        if (e.status === 'failed') out.failed.push({ what, why: e.error });
        return e.data;
      };
      if (map.spc) {
        const word = { torn: 'tornado', wind: 'wind', hail: 'hail', cat: 'severe risk', prob: 'severe' }[map.spc];
        out.spc = take(`SPC ${word} outlook`, ask(`spc|${map.spc}|${map.day}`, () => loadSpc(map.spc, map.day)));
        if (out.spc && !out.spc.areas.length) out.notes.push(`SPC has no ${word} areas for day ${map.day} right now.`);
        // (A close-up's box also says whether damaging wind is in SPC's outlook.)
        if (kind === 'closeup' && map.day <= 2) out.wind = take('SPC wind outlook', ask(`spc|wind|${map.day}`, () => loadSpc('wind', map.day)));
      }
      const list = ask('alerts', () => loadAlertList(fresh));
      if (map.alerts.length) take('NWS alerts', list);
      out.alertEvents = list.data?.events || null;
      if (list.data)
        for (const ev of map.alerts) {
          if (!list.data.events.some((e) => e.event === ev)) continue; // (none in effect)
          const a = take(ev, ask(`alert|${ev}`, () => loadAlertAreas(ev, fresh)));
          if (a) out.alerts[ev] = a;
        }
      if (list.data && map.alerts.length && !map.alerts.some((ev) => list.data.events.some((e) => e.event === ev))) out.notes.push('None of the chosen NWS alerts are in effect right now.');
      if (map.nhc) {
        const n = take('Hurricane Center outlook', ask('nhc', loadNhc));
        if (n) {
          out.nhc = { ...n, show: n.current || !!map.nhcOld };
          if (!n.areas.length) out.notes.push(`The Hurricane Center has no areas marked right now (last outlook ${n.issuedText}).`);
          else if (!n.current) out.notes.push(`The Hurricane Center's last outlook is old (${n.issuedText}), so it isn't shown as today's.`);
        }
      }
      if (map.base === 'infrared') out.satTime = take('Satellite picture', ask('ir', loadInfrared))?.time || null;
      return out;
    },
    refresh() {
      fresh += 1;
      kept.clear();
      onChange();
    },
    dispose() {
      gone = true;
      kept.clear();
    },
  };
}
