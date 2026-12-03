// Mergeable aggregates of storm records: what every statistic is computed
// from. The same code builds the precomputed summary (scripts/build-stats.mjs,
// the "cube": year x state x month) and runs in the browser over a year's
// records, so the two always agree (tested in scripts/test-stats.mjs).
//
// Records as stored in public/data/stats/ev/<hazard>/<year>.json (rows):
//   tornado: [mo, dy, min, tz, mag, fc, inj, fat, slat, slon, elat, elon, len, wid, segs]
//            segs: [[st, mag, len, inj, fat, wid, [county FIPS, ...]], ...] one per state
//            mag -9 = unknown; fc 1 = rating estimated by SPC (1953-1982 records
//            first entered as unknown); elat/elon 0 = no end point; len miles; wid yards.
//   hail:    [mo, dy, st, cty, size, lat, lon, inj?, fat?]   size inches (0 = not given)
//   wind:    [mo, dy, st, cty, kt, mt, lat, lon, inj?, fat?] kt knots (0 = not given);
//            mt: MG measured gust, EG estimated gust, MS measured sustained,
//            ES estimated sustained, '' not recorded (SPC records it from 2006 on)
// min (tornadoes): minutes after midnight, Central Standard Time (as SPC records them); -1 unknown.
// Dates are SPC's (Central Standard Time). cty: county FIPS within the state (0: not recorded).
// inj, fat: left off a report's row when zero.
//
// No DOM: runs in Node and in the browser.

export const HAZARD_IDS = ['tornado', 'hail', 'wind'];

// Hail size classes (inches): edges between bins.
export const HAIL_EDGES = [0.75, 1, 1.5, 1.75, 2, 2.5, 2.75, 3, 4, 5];
// Wind speed classes (knots): 50 kt = 58 mph (severe), 65 kt = 75 mph (significant), 87 kt = 100 mph.
export const WIND_EDGES = [50, 57, 65, 74, 87];
// Wind measurement types (SPC's mt): U = not recorded. Kept apart in every aggregate,
// so a "measured gust" is never a sustained wind or an estimate.
export const WIND_TYPES = ['MG', 'EG', 'MS', 'ES', 'U'];
export const windTypeOf = (mt) => (mt === 'MG' || mt === 'EG' || mt === 'MS' || mt === 'ES' ? mt : 'U');
// Aggregate format: 2 since December 2026 (wind maxima kept per measurement type).
export const AGG_FORMAT = 2;
export const binOf = (v, edges) => {
  let i = 0;
  while (i < edges.length && v >= edges[i]) i++;
  return i;
};

// F-scale before February 1, 2007; EF-scale from then on.
export const isEF = (y, mo) => y > 2007 || (y === 2007 && mo >= 2);
export const scaleOf = (y, mo) => (isEF(y, mo) ? 'EF' : 'F');

const TOP_REFS = 8;
// The largest value and which records have it: { v, n, refs: [[year, index], ...] } (earliest first, at most 8).
function topAdd(t, v, y, i) {
  if (!(v > -Infinity)) return t;
  if (!t || v > t.v) return { v, n: 1, refs: [[y, i]] };
  if (v === t.v) {
    t.n += 1;
    if (t.refs.length < TOP_REFS) t.refs.push([y, i]);
  }
  return t;
}
const refCmp = (a, b) => a[0] - b[0] || a[1] - b[1];
export function topMerge(a, b) {
  if (!a) return b ? { v: b.v, n: b.n, refs: b.refs.slice() } : null;
  if (!b) return a;
  if (b.v > a.v) return { v: b.v, n: b.n, refs: b.refs.slice() };
  if (b.v < a.v) return a;
  const seen = new Set(a.refs.map((r) => r.join(':')));
  const refs = [...a.refs, ...b.refs.filter((r) => !seen.has(r.join(':')))].sort(refCmp).slice(0, TOP_REFS);
  return { v: a.v, n: a.n + b.n, refs };
}

export function emptyAgg(hazard) {
  if (hazard === 'tornado') return { h: 'tornado', n: 0, F: [0, 0, 0, 0, 0, 0, 0], EF: [0, 0, 0, 0, 0, 0, 0], est: 0, fat: 0, inj: 0, len: 0, maxF: null, maxEF: null, maxLen: null, maxWid: null, maxFat: null };
  if (hazard === 'hail') return { h: 'hail', n: 0, unk: 0, bins: Array(HAIL_EDGES.length + 1).fill(0), fat: 0, inj: 0, max: null };
  if (hazard === 'wind') return { h: 'wind', n: 0, unk: 0, MG: 0, EG: 0, MS: 0, ES: 0, none: 0, bins: Array(WIND_EDGES.length + 1).fill(0), fat: 0, inj: 0, maxMG: null, maxEG: null, maxMS: null, maxES: null, maxU: null };
  throw new Error(`Unknown hazard ${hazard}`);
}

// One tornado into an aggregate. segs: the per-state segments that count here
// (all of them for a whole track, or those inside a region); whole: use the
// record's own whole-track values (the national total) rather than summing segments.
export function addTornado(a, row, y, i, segs = row[14], whole = false) {
  const [mo, , , , mag0, fc, inj0, fat0, , , , , len0, wid0] = row;
  let mag = mag0;
  let inj = inj0;
  let fat = fat0;
  let len = len0;
  let wid = wid0;
  if (!whole) {
    if (!segs.length) return a;
    mag = -9;
    inj = 0;
    fat = 0;
    len = 0;
    wid = 0;
    for (const s of segs) {
      if (s[1] > mag) mag = s[1];
      len += s[2];
      inj += s[3];
      fat += s[4];
      if (s[5] > wid) wid = s[5];
    }
  }
  const sc = scaleOf(y, mo);
  a.n += 1;
  a[sc][mag < 0 ? 0 : mag + 1] += 1;
  if (fc === 1) a.est += 1;
  a.inj += inj;
  a.fat += fat;
  a.len += len;
  if (mag >= 0) a[sc === 'EF' ? 'maxEF' : 'maxF'] = topAdd(a[sc === 'EF' ? 'maxEF' : 'maxF'], mag, y, i);
  if (len > 0) a.maxLen = topAdd(a.maxLen, Math.round(len * 100) / 100, y, i);
  if (wid > 0) a.maxWid = topAdd(a.maxWid, wid, y, i);
  if (fat > 0) a.maxFat = topAdd(a.maxFat, fat, y, i);
  return a;
}

export function addHail(a, row, y, i) {
  const size = row[4];
  a.n += 1;
  if (!(size > 0)) a.unk += 1;
  else {
    a.bins[binOf(size, HAIL_EDGES)] += 1;
    a.max = topAdd(a.max, size, y, i);
  }
  a.inj += row[7] || 0;
  a.fat += row[8] || 0;
  return a;
}

export function addWind(a, row, y, i) {
  const kt = row[4];
  const mt = row[5];
  a.n += 1;
  const t = windTypeOf(mt);
  a[t === 'U' ? 'none' : t] += 1;
  if (!(kt > 0)) a.unk += 1;
  else {
    a.bins[binOf(kt, WIND_EDGES)] += 1;
    a[`max${t}`] = topAdd(a[`max${t}`], kt, y, i);
  }
  a.inj += row[8] || 0;
  a.fat += row[9] || 0;
  return a;
}

export function mergeAgg(a, b) {
  if (!b) return a;
  const out = { ...a };
  for (const k of Object.keys(a)) {
    const x = a[k];
    const y = b[k];
    if (k === 'h') continue;
    if (typeof x === 'number') out[k] = x + (y || 0);
    else if (Array.isArray(x)) out[k] = x.map((v, j) => v + (y?.[j] || 0));
    else if (k.startsWith('max')) out[k] = topMerge(x, y);
  }
  if (out.len != null) out.len = Math.round(out.len * 100) / 100;
  return out;
}

// ---- compact encoding for the cube (refs keep only the record index: the year is the cell's)
const encTop = (t) => (t ? [t.v, t.n, ...t.refs.map((r) => r[1])] : 0);
const decTop = (e, y) => (e ? { v: e[0], n: e[1], refs: e.slice(2).map((i) => [y, i]) } : null);
const FIELDS = {
  tornado: ['n', 'F', 'EF', 'est', 'fat', 'inj', 'len', 'maxF', 'maxEF', 'maxLen', 'maxWid', 'maxFat'],
  hail: ['n', 'unk', 'bins', 'fat', 'inj', 'max'],
  wind: ['n', 'unk', 'MG', 'EG', 'MS', 'ES', 'none', 'bins', 'fat', 'inj', 'maxMG', 'maxEG', 'maxMS', 'maxES', 'maxU'],
};
export function encodeAgg(a) {
  return FIELDS[a.h].map((k) => (k.startsWith('max') ? encTop(a[k]) : k === 'len' ? Math.round(a.len * 100) / 100 : a[k]));
}
export function decodeAgg(hazard, e, y) {
  const a = emptyAgg(hazard);
  FIELDS[hazard].forEach((k, j) => {
    a[k] = k.startsWith('max') ? decTop(e[j], y) : Array.isArray(a[k]) ? e[j].slice() : e[j];
  });
  return a;
}
