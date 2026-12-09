// A state's counties, shaded by the data you choose (plan L5a): the statistics map's other
// sources. Each source becomes the same result the statistics engine gives (query.js), so the
// map, its legend and the data cards read it the same way.
//
// Query (q.source picks the source; q.states: one state or more, q.group: 'county'):
//   warnings  NWS warnings or watches by county, from the IEM's VTEC archive (the counties each
//             product's own county list named). { phen: 'TO'|'SV'|'FF', sig: 'W'|'A',
//             measure: 'count' (how many) | 'any' (warned or not), from, to }
//   reports   NWS local storm reports, counted in the county where each was reported (its
//             location in the county outlines). Preliminary. { kinds: ['tornado','hail','wind'], from, to }
//   surveys   NWS damage surveys (Damage Assessment Toolkit): each county's highest rating among
//             the surveyed tornadoes whose path crossed it, with the paths. Preliminary.
//             { from, to }
//   outlook   An SPC convective outlook: each county's highest category over any part of it.
//             { day: 1..3, at: ISO time the issuance was in effect | null (the current one) }
//   (any)     q.extra: neighboring states' counties to include, where the data reaches across a line.
//   own       Your own values: you name the categories and colors, and set each county.
//             { classes: [{ label, color }], values: { 'OK109': classIndex | 'pending' } }
//
// Dates (from, to: 'YYYY-MM-DD', inclusive) are storm days, 12Z to 12Z, as SPC counts them.
//
// Row statuses: 'ok' (a value); 'zero' (the data loaded and has none here: a real zero);
// 'pending' (you marked it pending: hatched); 'unknown' (a survey without a rating: hatched);
// 'nodata' (nothing set or known: drawn plain).
//
// Pure: the fetching functions take the fetch to use (Node tests give fixtures).

const DAY = 86400e3;

export const COUNTY_SOURCES = {
  records: { label: 'Storm records (SPC)' },
  warnings: { label: 'NWS warnings' },
  reports: { label: 'Storm reports' },
  surveys: { label: 'Damage surveys' },
  outlook: { label: 'SPC outlook' },
  own: { label: 'Your own values' },
};
export const isCountySource = (q) => !!q && !!q.source && q.source !== 'records' && !!COUNTY_SOURCES[q.source];

// Warnings and watches by county that can be chosen. Colors: the NWS's map colors, as the
// radar's warnings (radar/providers/warnings.js) draw them.
export const PRODUCTS = {
  'TO.W': { label: 'Tornado warnings', one: 'tornado warning', color: '#FF0000' },
  'SV.W': { label: 'Severe thunderstorm warnings', one: 'severe thunderstorm warning', color: '#FFA500' },
  'FF.W': { label: 'Flash flood warnings', one: 'flash flood warning', color: '#00FF00' },
  'TO.A': { label: 'Tornado watches', one: 'tornado watch', color: '#FFFF00' },
  'SV.A': { label: 'Severe thunderstorm watches', one: 'severe thunderstorm watch', color: '#DB7093' },
};
export const REPORT_KINDS = { tornado: 'Tornado', hail: 'Hail', wind: 'Wind' };
const LSR_TYPES = { TORNADO: 'tornado', HAIL: 'hail', 'TSTM WND GST': 'wind', 'TSTM WND DMG': 'wind' };
export const LSR_CAP = 10000;
// SPC's categories and standard colors (broadcast/spc.js), lowest first.
export const OUTLOOK_CLASSES = [
  { id: 'TSTM', label: 'General thunderstorms', color: '#C1E9C1' },
  { id: 'MRGL', label: '1: Marginal', color: '#66A366' },
  { id: 'SLGT', label: '2: Slight', color: '#FFE066' },
  { id: 'ENH', label: '3: Enhanced', color: '#FFA366' },
  { id: 'MDT', label: '4: Moderate', color: '#E06666' },
  { id: 'HIGH', label: '5: High', color: '#EE99EE' },
];
export const OWN_DEFAULT_CLASSES = [
  { label: 'Category 1', color: '#fde68a' },
  { label: 'Category 2', color: '#f59e0b' },
  { label: 'Category 3', color: '#b45309' },
];
// The longest time frame one map asks for (the archives are read a year at a time per office).
export const MAX_DAYS = 366;

// ---------- dates
function parseDay(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || '');
  if (!m) return null;
  const t = Date.UTC(+m[1], +m[2] - 1, +m[3]);
  const d = new Date(t);
  return d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3] ? t : null;
}
// The storm days' times: from 12Z on `from` to 12Z the day after `to`. -> { start, end } (ms) or { error }
export function windowOf(q) {
  const a = parseDay(q.from);
  const b = parseDay(q.to || q.from);
  if (a == null) return { error: 'Choose the dates.' };
  if (b == null || b < a) return { error: 'The end date is before the start.' };
  if ((b - a) / DAY + 1 > MAX_DAYS) return { error: `Choose ${MAX_DAYS} days or fewer.` };
  return { start: a + 12 * 3600e3, end: b + DAY + 12 * 3600e3 };
}
const longDate = (t) => new Date(t).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' });
function whenWords(q) {
  const a = parseDay(q.from);
  const b = parseDay(q.to || q.from);
  if (a == null || b == null) return '';
  return a === b ? `${longDate(a)} (storm day, 12Z to 12Z)` : `${longDate(a)} to ${longDate(b)} (storm days, 12Z to 12Z)`;
}

// ---------- county outlines (stats geo-counties.json: rings packed [x0, y0, dx, dy, ...] in hundredths of a degree)
// -> [{ key: 'OK109', st: 'OK', name, rings: [[lon, lat], ...][], box: [w, s, e, n] }]
export function countyShapes(geo, states = null) {
  const want = states?.length ? new Set(states) : null;
  const out = [];
  for (const [key, packed] of Object.entries(geo?.counties || {})) {
    const st = key.slice(0, 2);
    if (want && !want.has(st)) continue;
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
    let [w, s, e, n] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const ring of rings)
      for (const [x, y] of ring) {
        if (x < w) w = x;
        if (x > e) e = x;
        if (y < s) s = y;
        if (y > n) n = y;
      }
    out.push({ key, st, name: geo.names?.[key] || key, rings, box: [w, s, e, n] });
  }
  return out;
}
function inRings(rings, lon, lat) {
  let hit = false;
  for (const ring of rings)
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i];
      const [xj, yj] = ring[j];
      if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) hit = !hit;
    }
  return hit;
}
const inBox = (b, lon, lat) => lon >= b[0] && lon <= b[2] && lat >= b[1] && lat <= b[3];
export function countyAt(shapes, lon, lat) {
  for (const c of shapes) if (inBox(c.box, lon, lat) && inRings(c.rings, lon, lat)) return c;
  return null;
}
const miles = (a, b) => Math.hypot((b[0] - a[0]) * 69.17 * Math.cos(((a[1] + b[1]) / 2) * (Math.PI / 180)), (b[1] - a[1]) * 69.17);
// The counties a path crosses, in order (a point every quarter mile, so a corner isn't missed).
export function countiesAlong(shapes, path) {
  const seen = [];
  let last = null;
  const visit = (p) => {
    if (last && inBox(last.box, p[0], p[1]) && inRings(last.rings, p[0], p[1])) return;
    const c = countyAt(shapes, p[0], p[1]);
    if (c) {
      last = c;
      if (!seen.includes(c.key)) seen.push(c.key);
    }
  };
  for (let i = 0; i < path.length; i++) {
    if (i) {
      const a = path[i - 1];
      const b = path[i];
      const n = Math.min(800, Math.ceil(miles(a, b) / 0.25));
      for (let k = 1; k < n; k++) visit([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
    }
    visit(path[i]);
  }
  return seen;
}
// Points spread through a county (a grid about every 0.05 degree, at least its middle), for "over any part of it".
function samplesOf(c) {
  const [w, s, e, n] = c.box;
  const step = Math.max(0.02, Math.min(0.05, (e - w) / 6, (n - s) / 6));
  const out = [];
  for (let y = s + step / 2; y < n; y += step) for (let x = w + step / 2; x < e; x += step) if (inRings(c.rings, x, y)) out.push([x, y]);
  if (!out.length) out.push([(w + e) / 2, (s + n) / 2]);
  return out;
}
function inGeom(geom, lon, lat) {
  const polys = geom?.type === 'Polygon' ? [geom.coordinates] : geom?.type === 'MultiPolygon' ? geom.coordinates : [];
  for (const rings of polys) if (inRings(rings, lon, lat)) return true;
  return false;
}

// ---------- the result (query.js's shape)
const stateWords = (states, names) => (states?.length === 1 ? names?.[states[0]] || states[0] : states?.length ? `${states.length} states` : '');
function resultOf(q, shapes, values, meta) {
  // values: Map key -> { value, text, status?, n? }; every county of the states gets a row.
  const rows = shapes.map((c) => {
    const v = values.get(c.key);
    const label = `${c.name}`;
    if (!v) return { key: c.key, label, st: c.st, value: null, unitValue: null, text: meta.zeroText, status: meta.blank };
    return { key: c.key, label, st: c.st, value: v.value, unitValue: v.value, text: v.text, status: v.status || 'ok', n: v.n ?? 1, parts: v.parts };
  });
  const order = (r) => (r.status === 'ok' ? 0 : r.status === 'pending' ? 1 : 2);
  rows.sort((a, b) => order(a) - order(b) || (b.unitValue ?? -1) - (a.unitValue ?? -1) || a.label.localeCompare(b.label));
  const shown = q.limit ? rows.filter((r) => r.status === 'ok').slice(0, q.limit) : rows;
  return {
    q: { ...q, group: 'county', hazard: meta.hazard || null, units: {} },
    rows: shown,
    allRows: rows,
    total: meta.total != null ? { value: meta.total, text: meta.total.toLocaleString('en-US') } : null,
    totalLabel: meta.totalLabel || null,
    measure: { id: meta.measureId, label: meta.measureLabel, about: meta.about, what: meta.what, unit: '' },
    group: 'county',
    tier: 'records',
    classes: meta.classes || null,
    paths: meta.paths || null,
    counts: meta.counts || null,
    source: q.source,
    provenance: {
      source: meta.source,
      url: meta.url,
      version: meta.version || '',
      updated: meta.updated,
      status: meta.status,
      what: meta.about,
      when: meta.when,
      where: stateWords(q.states, meta.stateNames),
      limitations: meta.limitations || [],
    },
    notes: [],
  };
}

// ---------- warnings and watches (IEM vtec_events_bywfo: one row per product per county or zone)
// events: [{ ugc, phenomena, significance, eventid, wfo, issue, expire }]
export function warningResult(q, events, shapes, { stateNames, updated } = {}) {
  const w = windowOf(q);
  if (w.error) return { error: w.error };
  const kind = `${q.phen || 'TO'}.${q.sig || 'W'}`;
  const P = PRODUCTS[kind];
  if (!P) return { error: 'Choose a warning or watch.' };
  const want = new Set(shapes.map((c) => c.key));
  const per = new Map(); // county -> Set of event ids
  const all = new Set();
  for (const e of events) {
    if (`${e.phenomena}.${e.significance}` !== kind) continue;
    const m = /^([A-Z]{2})C(\d{3})$/.exec(String(e.ugc || ''));
    if (!m) continue; // a zone, not a county
    const key = `${m[1]}${m[2]}`;
    if (!want.has(key)) continue;
    const t = Date.parse(e.issue);
    if (!(t >= w.start && t < w.end)) continue;
    const id = `${e.wfo}.${kind}.${e.eventid}.${new Date(t).getUTCFullYear()}`;
    if (!per.has(key)) per.set(key, new Set());
    per.get(key).add(id);
    all.add(id);
  }
  const any = q.measure === 'any';
  const values = new Map();
  for (const [key, ids] of per) values.set(key, any ? { value: 0, text: 'Warned', n: ids.size } : { value: ids.size, text: ids.size.toLocaleString('en-US'), n: ids.size });
  if (any) for (const v of values.values()) v.text = kind.endsWith('.A') ? 'In a watch' : 'Warned';
  return resultOf(q, shapes, values, {
    hazard: null,
    measureId: any ? 'any' : 'count',
    measureLabel: any ? (kind.endsWith('.A') ? 'In a watch' : 'Warned') : 'How many',
    about: any ? `Counties with a ${P.one}` : `${P.label}, by county`,
    what: any ? 'category' : 'count',
    classes: any ? [{ label: kind.endsWith('.A') ? 'In a watch' : 'Warned', color: P.color }] : null,
    zeroText: any ? 'None' : '0',
    blank: 'zero',
    total: all.size,
    counts: [{ key: 'n', label: all.size === 1 ? P.one : P.label.toLowerCase(), value: all.size }],
    totalLabel: P.label,
    source: 'NWS warnings and watches (VTEC) via Iowa Environmental Mesonet',
    url: 'https://mesonet.agron.iastate.edu/vtec/',
    updated: updated || 'now',
    status: 'final',
    when: whenWords(q),
    stateNames,
    limitations: [`A ${P.one} counts in each county its own county list named, by when it was issued.`],
  });
}
// The NWS offices to ask for the counties of these states (IEM ugcs: [{ ugc, wfo }]).
export const officesFor = (ugcs, states) => [...new Set(ugcs.filter((u) => /^[A-Z]{2}C\d{3}$/.test(u.ugc) && states.includes(u.ugc.slice(0, 2))).map((u) => u.wfo).filter(Boolean))].sort();
export async function fetchWarnings(q, fetchJson) {
  const w = windowOf(q);
  if (w.error) throw new Error(w.error);
  const [phen, sig] = [q.phen || 'TO', q.sig || 'W'];
  const states = [...new Set([...q.states, ...(q.extra || []).map((k) => k.slice(0, 2))])];
  const ugcLists = await Promise.all(states.map((st) => fetchJson(`https://mesonet.agron.iastate.edu/api/1/nws/ugcs.json?state=${st}`)));
  const offices = officesFor(ugcLists.flatMap((j) => j?.data || []), states);
  if (!offices.length) throw new Error("The list of NWS offices for this state couldn't be read.");
  const years = [];
  for (let y = new Date(w.start).getUTCFullYear(); y <= new Date(w.end).getUTCFullYear(); y++) years.push(y);
  const lists = await Promise.all(offices.flatMap((wfo) => years.map((y) => fetchJson(`https://mesonet.agron.iastate.edu/json/vtec_events_bywfo.py?wfo=${wfo}&year=${y}&phenomena=${phen}&significance=${sig}`))));
  return lists.flatMap((j) => j?.events || []);
}

// ---------- local storm reports (IEM lsr.geojson)
// reports: GeoJSON features' properties ({ typetext, lon, lat, valid, ... })
export function reportResult(q, reports, shapes, { stateNames, updated, truncated } = {}) {
  const w = windowOf(q);
  if (w.error) return { error: w.error };
  if (truncated) return { error: `The storm report service returned its limit of ${LSR_CAP.toLocaleString('en-US')} reports for these dates, so counts would be incomplete. Choose fewer days.` };
  const kinds = q.kinds?.length ? q.kinds : Object.keys(REPORT_KINDS);
  const values = new Map();
  let total = 0;
  let outside = 0;
  for (const r of reports) {
    const kind = LSR_TYPES[r.typetext];
    if (!kind || !kinds.includes(kind)) continue;
    const t = Date.parse(r.valid);
    if (!(t >= w.start && t < w.end) || !Number.isFinite(r.lon) || !Number.isFinite(r.lat)) continue;
    const c = countyAt(shapes, r.lon, r.lat);
    if (!c) {
      outside++;
      continue;
    }
    total++;
    const v = values.get(c.key) || { value: 0, parts: Object.fromEntries(kinds.map((k) => [k, 0])) };
    v.value++;
    v.parts[kind]++;
    values.set(c.key, v);
  }
  const byKind = Object.fromEntries(kinds.map((k) => [k, 0]));
  for (const v of values.values()) for (const k of kinds) byKind[k] += v.parts[k];
  for (const v of values.values()) {
    v.text = v.value.toLocaleString('en-US');
    v.n = v.value;
    v.parts = kinds.map((k) => ({ key: k, label: REPORT_KINDS[k], value: v.parts[k] }));
  }
  const what = kinds.length === 3 ? 'Tornado, hail and wind reports' : `${kinds.map((k) => REPORT_KINDS[k]).join(' and ')} reports`;
  const limitations = ['Reports, not storms: one storm can be reported more than once.', 'Placed in the county where each was reported (its location).'];
  if (outside) limitations.push(`${outside.toLocaleString('en-US')} report${outside === 1 ? '' : 's'} outside these counties left out.`);
  return resultOf(q, shapes, values, {
    measureId: 'count',
    measureLabel: 'Reports',
    about: `${what}, by county`,
    what: 'count',
    zeroText: '0',
    blank: 'zero',
    total,
    counts: kinds.map((k) => ({ key: k, label: `${REPORT_KINDS[k].toLowerCase()} report${byKind[k] === 1 ? '' : 's'}`, value: byKind[k] })).filter((x) => x.value),
    totalLabel: kinds.length === 1 ? `${REPORT_KINDS[kinds[0]]} reports` : 'Storm reports',
    source: 'NWS local storm reports via Iowa Environmental Mesonet',
    url: 'https://mesonet.agron.iastate.edu/lsr/',
    updated: updated || 'now',
    status: 'preliminary',
    when: whenWords(q),
    stateNames,
    limitations,
  });
}
export async function fetchReports(q, fetchJson) {
  const w = windowOf(q);
  if (w.error) throw new Error(w.error);
  const iso = (t) => new Date(t).toISOString().slice(0, 16) + 'Z';
  const j = await fetchJson(`https://mesonet.agron.iastate.edu/geojson/lsr.geojson?sts=${iso(w.start)}&ets=${iso(w.end)}&states=${[...new Set([...q.states, ...(q.extra || []).map((k) => k.slice(0, 2))])].join(',')}`);
  const features = j?.features || [];
  return { reports: features.map((f) => f.properties || {}), truncated: features.length >= LSR_CAP };
}

// ---------- damage surveys (prelim.js tornadoesOf: [{ utc, mag (0-5, -9 unknown), path }])
const RATING = (m) => `EF${m}`;
export function surveyResult(q, tornadoes, shapes, { stateNames, updated } = {}) {
  const w = windowOf(q);
  if (w.error) return { error: w.error };
  const values = new Map();
  const paths = [];
  const counts = new Map(); // rating -> tornadoes
  for (const t of tornadoes) {
    if (!(t.utc >= w.start && t.utc < w.end)) continue;
    const keys = countiesAlong(shapes, t.path);
    if (!keys.length) continue;
    paths.push({ mag: t.mag, path: t.path });
    counts.set(t.mag, (counts.get(t.mag) || 0) + 1);
    for (const key of keys) {
      const v = values.get(key);
      if (t.mag < 0) {
        if (!v) values.set(key, { value: null, text: 'EF-Unknown', status: 'unknown', n: 1 });
        else v.n++;
        continue;
      }
      if (!v || v.status === 'unknown' || t.mag > v.value) values.set(key, { value: t.mag, text: RATING(t.mag), n: (v?.n || 0) + 1 });
      else v.n++;
    }
  }
  const ordered = [...counts.entries()].sort((a, b) => b[0] - a[0]).map(([mag, n]) => ({ key: mag < 0 ? 'u' : `r${mag}`, label: mag < 0 ? 'EF-Unknown' : RATING(mag), value: n }));
  return resultOf({ ...q, scale: 'EF' }, shapes, values, {
    hazard: 'tornado',
    measureId: 'max',
    measureLabel: 'Highest rating',
    about: 'Highest surveyed tornado rating, by county',
    what: 'rating',
    zeroText: 'None surveyed',
    blank: 'zero',
    total: paths.length,
    paths,
    counts: ordered,
    totalLabel: 'Tornadoes surveyed',
    source: 'NWS Damage Assessment Toolkit damage surveys',
    url: 'https://apps.dat.noaa.gov/stormdamage/damageviewer/',
    updated: updated || 'now',
    status: 'preliminary',
    when: whenWords(q),
    stateNames,
    limitations: ['Preliminary and incomplete: not every tornado has been surveyed or entered.', "A county shows the highest rating of the surveyed tracks that crossed it (the track's rating, not the damage in that county)."],
  });
}
// Surveys in the time frame (the DAT service, as prelim.js reads a year, for these dates only).
export async function fetchSurveyFeatures(q, fetchJson) {
  const w = windowOf(q);
  if (w.error) throw new Error(w.error);
  const ts = (t) => `TIMESTAMP '${new Date(t).toISOString().slice(0, 19).replace('T', ' ')}'`;
  const where = `stormdate >= ${ts(w.start - DAY)} AND stormdate < ${ts(w.end + DAY)}`;
  const fields = 'objectid,stormdate,starttime,endtime,startlat,startlon,endlat,endlon,length,width,injuries,fatalities,efscale';
  const out = [];
  for (let offset = 0; offset < 20000; offset += 2000) {
    const j = await fetchJson(`https://services.dat.noaa.gov/arcgis/rest/services/nws_damageassessmenttoolkit/DamageViewer/FeatureServer/1/query?where=${encodeURIComponent(where)}&outFields=${fields}&orderByFields=objectid&resultOffset=${offset}&resultRecordCount=2000&returnGeometry=true&maxAllowableOffset=0.002&geometryPrecision=4&outSR=4326&f=json`);
    if (j?.error) throw new Error(j.error.message || 'The NWS damage survey service had an error.');
    out.push(...(j?.features || []));
    if (!j?.exceededTransferLimit && (j?.features || []).length < 2000) break;
  }
  return out;
}

// ---------- an SPC outlook (broadcast/spc.js fetchOutlook: { features (LABEL), issued, valid, expire, day })
export function outlookResult(q, outlook, shapes, { stateNames } = {}) {
  if (!outlook) return { error: "This SPC outlook couldn't be found." };
  const level = Object.fromEntries(OUTLOOK_CLASSES.map((c, i) => [c.id, i]));
  const feats = (outlook.features || []).filter((f) => level[f.properties?.LABEL] != null).sort((a, b) => level[b.properties.LABEL] - level[a.properties.LABEL]);
  const values = new Map();
  for (const c of shapes) {
    const pts = samplesOf(c);
    for (const f of feats) {
      if (pts.some(([x, y]) => inGeom(f.geometry, x, y))) {
        const i = level[f.properties.LABEL];
        values.set(c.key, { value: i, text: OUTLOOK_CLASSES[i].label.replace(/^\d: /, '') });
        break;
      }
    }
  }
  const fmt = (d) => (d ? `${new Date(d).toISOString().slice(0, 16).replace('T', ' ')}Z` : '');
  // The total: how many counties are in the highest category on this state's map.
  const top = Math.max(-1, ...[...values.values()].map((v) => v.value));
  const atTop = [...values.values()].filter((v) => v.value === top).length;
  return resultOf(q, shapes, values, {
    total: top >= 0 ? atTop : null,
    totalLabel: top < 0 ? null : top === 0 ? 'Counties with general thunderstorms' : `Counties in the ${OUTLOOK_CLASSES[top].label.replace(/^\d: /, '')} risk`,
    measureId: 'category',
    measureLabel: 'Highest category',
    about: `SPC Day ${outlook.day || q.day || 1} convective outlook: highest category over any part of each county`,
    what: 'category',
    classes: OUTLOOK_CLASSES.map((c) => ({ label: c.label, color: c.color })),
    zeroText: 'No category',
    blank: 'zero',
    source: `SPC Day ${outlook.day || q.day || 1} convective outlook`,
    url: 'https://www.spc.noaa.gov/products/outlook/',
    version: fmt(outlook.issued),
    updated: fmt(outlook.issued) || 'now',
    status: 'issued',
    when: outlook.valid ? `Valid ${fmt(outlook.valid)} to ${fmt(outlook.expire)}` : '',
    stateNames,
    limitations: ['Each county shows the highest category over any part of it (sampled every few miles).'],
  });
}

// ---------- your own values
export function ownResult(q, shapes, { stateNames } = {}) {
  const classes = q.classes?.length ? q.classes : OWN_DEFAULT_CLASSES;
  const values = new Map();
  for (const [key, v] of Object.entries(q.values || {})) {
    if (v === 'pending') values.set(key, { value: null, text: 'Pending', status: 'pending' });
    else if (Number.isInteger(v) && v >= 0 && v < classes.length) values.set(key, { value: v, text: classes[v].label });
  }
  const set = [...values.values()].filter((v) => v.status !== 'pending').length;
  return resultOf(q, shapes, values, {
    total: set,
    totalLabel: 'Counties set',
    measureId: 'category',
    measureLabel: 'Your values',
    about: q.title || 'Your own values, by county',
    what: 'category',
    classes,
    zeroText: 'Not set',
    blank: 'nodata',
    source: 'Your own values (not an official product)',
    url: '',
    updated: 'as you set them',
    status: 'yours',
    when: '',
    stateNames,
    limitations: ['Set by you: not from an official source.'],
  });
}

// The counts a banner tallies: [{ key, label, value }] most severe first (surveys: tornadoes by rating;
// warnings: how many; reports: by kind; categories: counties in each).
export function tallyOf(result) {
  if (!result) return [];
  if (result.counts) return result.counts;
  const ok = (result.allRows || result.rows).filter((r) => r.status === 'ok');
  if (result.classes) {
    const n = result.classes.map(() => 0);
    for (const r of ok) if (n[r.value] != null) n[r.value]++;
    return result.classes.map((c, i) => ({ key: `c${i}`, label: c.label, value: n[i], counties: true })).filter((x) => x.value).reverse();
  }
  return [];
}
// The banner's words: "Preliminary: 1 EF4 · 2 EF3 · 2 EF2" (prefix: your own words, else the data's status).
export function tallyWords(result, prefix = null) {
  const t = tallyOf(result);
  if (!t.length) return '';
  const lead = prefix ?? (result.provenance?.status === 'preliminary' ? 'Preliminary' : '');
  const body = t.map((x) => `${x.value.toLocaleString('en-US')} ${x.label}${x.counties ? ` (${x.value === 1 ? 'county' : 'counties'})` : ''}`).join(' · ');
  return lead ? `${lead}: ${body}` : body;
}

// The whole of one source's result from the network: loaders = { json(url) -> Promise<json>,
// outlook(day, at) -> Promise<fetchOutlook()>, tornadoesOf(features) }, geo = { counties }.
export async function countyQuery(q, geo, loaders, meta = {}) {
  if (!q.states?.length) return { error: 'Choose a state.' };
  // The state's counties, and any neighbors' you added (q.extra: ['TN103', ...]) where the data reaches across.
  const extra = (q.extra || []).filter((k) => /^[A-Z]{2}\d{3}$/.test(k) && !q.states.includes(k.slice(0, 2)));
  const shapes = [...countyShapes(geo, q.states), ...(extra.length ? countyShapes(geo, [...new Set(extra.map((k) => k.slice(0, 2)))]).filter((c) => extra.includes(c.key)) : [])];
  if (!shapes.length) return { error: "This state's counties aren't in the map's outlines." };
  try {
    if (q.source === 'warnings') return warningResult(q, await fetchWarnings(q, loaders.json), shapes, meta);
    if (q.source === 'reports') {
      const { reports, truncated } = await fetchReports(q, loaders.json);
      return reportResult(q, reports, shapes, { ...meta, truncated });
    }
    if (q.source === 'surveys') return surveyResult(q, loaders.tornadoesOf(await fetchSurveyFeatures(q, loaders.json)), shapes, meta);
    if (q.source === 'outlook') return outlookResult(q, await loaders.outlook(q.day || 1, q.at ? new Date(q.at) : null), shapes, meta);
    if (q.source === 'own') return ownResult(q, shapes, meta);
  } catch (e) {
    return { error: e?.message || String(e), failed: true };
  }
  return { error: 'Unknown data source.' };
}
