// The statistics engine: a query (what, where, when, how grouped) in, rows of
// values with their wording, statuses and provenance out. Pure: the records
// come from a source object (store.js in the browser, files in Node tests).
//
// Query (all optional but hazard; normalizeQuery fills the rest):
//   { hazard: 'tornado' | 'hail' | 'wind', measure: MEASURES id, group: GROUPS id,
//     from: 'YYYY-MM-DD', to: 'YYYY-MM-DD' (inclusive), months: [1..12] | null (a season),
//     states: ['OK', ...] | null (all), counties: ['OK109', ...] | null,
//     min, max: magnitude limits (tornado rating, hail inches, wind knots) | null,
//     scale: 'both' | 'F' | 'EF' (tornado ratings), estimated: true (SPC-estimated ratings kept),
//     windTypes: wind measurement types counted, any of 'MG' measured gust, 'EG' estimated gust,
//       'MS' measured sustained, 'ES' estimated sustained, 'U' not recorded (all when empty; the
//       highest speed defaults to measured gusts). Older saved queries have windType 'measured'
//       (measured gusts) or 'any' (every type), which apply to the highest speed only.
//     compare: null | { kind: 'prev' } | { kind: 'avg', from: year, to: year } (years the
//       compared dates start in),
//     sort: 'value' | 'key', order: 'desc' | 'asc', limit: n | null, units: { speed, size, length, width } }
//
// Source: { index, cube(hazard) -> Promise<cube>, year(hazard, y) -> Promise<rows> }
//
// Result: { rows: [{ key, label, value, text, status, n, refs, compare? }], total, measure,
//   group, provenance, coverage, notes, tier: 'summary' | 'records' } or { error }
// status: 'ok'; 'zero' (no records: a real zero); 'unknown' (records, but none with a
//   known rating, size or speed); 'nodata' (outside the records' years or map).

import { emptyAgg, addTornado, addHail, addWind, mergeAgg, decodeAgg, topMerge, HAIL_EDGES, WIND_EDGES, WIND_TYPES, windTypeOf, isEF, scaleOf } from './agg.js';
import { HAZARDS, MEASURES, STATE_NAMES, MAP_STATES, MONTH_NAMES, HAIL_CLASSES, WIND_CLASSES, ratingLabel, combinedLabel, formatValue, unitValue, unitLabel, DEFAULT_UNITS } from './catalog.js';

const pad2 = (n) => String(n).padStart(2, '0');
const ymd = (y, m, d) => `${y}-${pad2(m)}-${pad2(d)}`;
const daysIn = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const leap = (y) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
const dayKey = (d) => d.y * 10000 + d.mo * 100 + d.d;
const dayCount = (a, b) => Math.round((Date.UTC(b.y, b.mo - 1, b.d) - Date.UTC(a.y, a.mo - 1, a.d)) / 864e5) + 1;
const ymdOf = (d) => ymd(d.y, d.mo, d.d);
// A month and day in another year. February 29 has no equal in a common year: a period
// starting on it starts March 1 there, one ending on it ends February 28.
const sameDay = (y, mo, d, edge) => (mo === 2 && d === 29 && !leap(y) ? (edge === 'start' ? { y, mo: 3, d: 1 } : { y, mo: 2, d: 28 }) : { y, mo, d });
const parseDate = (s) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || '');
  if (!m) return null;
  const [y, mo, d] = [+m[1], +m[2], +m[3]];
  if (mo < 1 || mo > 12 || d < 1 || d > daysIn(y, mo)) return null;
  return { y, mo, d, key: y * 10000 + mo * 100 + d };
};

// Wind measurement types a query counts (every type when empty).
function windTypesOf(q, hazard, measure) {
  if (hazard !== 'wind') return null;
  if (Array.isArray(q.windTypes)) {
    const t = WIND_TYPES.filter((x) => q.windTypes.includes(x));
    return t.length ? t : WIND_TYPES.slice();
  }
  // Saved before December 2026: windType applied to the highest speed only; 'measured' was
  // worded as measured gusts (it also took in measured sustained winds: corrected).
  return measure === 'max' && q.windType !== 'any' ? ['MG'] : WIND_TYPES.slice();
}

export function normalizeQuery(q = {}) {
  const hazard = HAZARDS[q.hazard] ? q.hazard : 'tornado';
  const measure = MEASURES[q.measure]?.hazards.includes(hazard) ? q.measure : 'count';
  return {
    hazard,
    measure,
    group: q.group || 'none',
    from: q.from || null,
    to: q.to || null,
    months: Array.isArray(q.months) && q.months.length && q.months.length < 12 ? [...new Set(q.months)].filter((m) => m >= 1 && m <= 12).sort((a, b) => a - b) : null,
    states: Array.isArray(q.states) && q.states.length ? [...new Set(q.states)] : null,
    counties: Array.isArray(q.counties) && q.counties.length ? [...new Set(q.counties)] : null,
    min: Number.isFinite(q.min) ? q.min : null,
    max: Number.isFinite(q.max) ? q.max : null,
    scale: ['F', 'EF'].includes(q.scale) ? q.scale : 'both',
    estimated: q.estimated !== false,
    windTypes: windTypesOf(q, hazard, measure),
    compare: q.compare?.kind === 'prev' || q.compare?.kind === 'avg' ? { ...q.compare } : null,
    split: q.split === 'class' ? 'class' : null,
    sort: q.sort === 'key' ? 'key' : 'value',
    order: q.order === 'asc' ? 'asc' : 'desc',
    limit: Number.isFinite(q.limit) && q.limit > 0 ? Math.floor(q.limit) : null,
    units: { ...DEFAULT_UNITS, ...(q.units || {}) },
    // Internal (comparisons): the exact date windows to add up, [[from, to, startYear], ...].
    ...(Array.isArray(q._windows) ? { _windows: q._windows } : {}),
  };
}

const allTypes = (q) => !q.windTypes || q.windTypes.length === WIND_TYPES.length;
// Words for a set of wind measurement types: the highest value's name and what's said when there's none.
const TYPE_WORDS = {
  MG: ['Highest measured gust', 'No measured gusts', 'measured gusts'],
  EG: ['Highest estimated gust', 'No estimated gusts', 'estimated gusts'],
  MS: ['Highest measured sustained wind', 'No measured sustained winds', 'measured sustained winds'],
  ES: ['Highest estimated sustained wind', 'No estimated sustained winds', 'estimated sustained winds'],
  U: ['Highest wind speed of unknown type', 'No speeds of unknown type', 'reports with no measurement type'],
  'MG,EG': ['Highest gust (measured or estimated)', 'No gusts with a speed', 'gusts (measured or estimated)'],
  'MS,ES': ['Highest sustained wind (measured or estimated)', 'No sustained winds with a speed', 'sustained winds (measured or estimated)'],
  'MG,MS': ['Highest measured wind (gust or sustained)', 'No measured winds', 'measured winds (gusts or sustained)'],
  'EG,ES': ['Highest estimated wind (gust or sustained)', 'No estimated winds', 'estimated winds (gusts or sustained)'],
};
export function windTypeWords(types) {
  if (!types || types.length === WIND_TYPES.length) return { about: 'Highest reported wind speed', none: 'Speed not given', which: 'every measurement type' };
  const w = TYPE_WORDS[types.join(',')];
  if (w) return { about: w[0], none: w[1], which: w[2] };
  const which = types.map((t) => TYPE_WORDS[t][2]).join(', ');
  return { about: `Highest wind speed (${which})`, none: 'None of these types with a speed', which };
}
// What a value with status 'unknown' says (records, but none with a known rating, size or speed).
export function unknownText(q) {
  if (q.hazard === 'tornado') return q.measure === 'max' ? 'Unrated only' : 'Not recorded';
  if (q.measure !== 'max') return 'Not recorded';
  // Kept (pinned) results saved before December 2026 carry windType instead of windTypes.
  return q.hazard === 'hail' ? 'Size not given' : windTypeWords(q.windTypes || windTypesOf(q, 'wind', 'max')).none;
}

// The unit kind of a measure's values.
export function whatOf(q) {
  if (q.measure === 'max') return q.hazard === 'tornado' ? 'rating' : q.hazard === 'hail' ? 'size' : 'speed';
  if (q.measure === 'maxLen' || q.measure === 'len') return 'length';
  if (q.measure === 'maxWid') return 'width';
  if (q.measure === 'perYear') return 'avg';
  return 'count';
}

// Can a magnitude limit be answered from the summary's classes? (ratings always; hail and wind on class edges)
const aligned = (h, v) => v == null || h === 'tornado' || (h === 'hail' ? HAIL_EDGES : WIND_EDGES).includes(v);

// ---- what a group's aggregate shows: { value, status, n, refs }
function valueOf(a, q, years) {
  const h = q.hazard;
  if (!a || a.n === 0) return { value: q.measure === 'max' || q.measure.startsWith('max') ? null : 0, status: 'zero', n: 0 };
  // Counts within a magnitude class (from the summary's classes).
  const counted = () => {
    if (q.min == null && q.max == null) return h === 'wind' && !allTypes(q) ? q.windTypes.reduce((s, t) => s + a[t === 'U' ? 'none' : t], 0) : a.n;
    if (h === 'tornado') {
      const sc = q.scale === 'both' ? ['F', 'EF'] : [q.scale];
      let n = 0;
      for (const s of sc) a[s].forEach((c, i) => i > 0 && i - 1 >= (q.min ?? -1) && i - 1 <= (q.max ?? 9) && (n += c));
      return n;
    }
    const edges = h === 'hail' ? HAIL_EDGES : WIND_EDGES;
    const lo = q.min == null ? 0 : edges.indexOf(q.min) + 1;
    return a.bins.slice(lo).reduce((s, c) => s + c, 0);
  };
  const scaleCount = (s) => a[s].reduce((x, c) => x + c, 0);
  switch (q.measure) {
    case 'count':
      return { value: counted(), status: 'ok', n: a.n };
    case 'perYear':
      return { value: counted() / Math.max(1, years), status: 'ok', n: a.n };
    case 'fat':
    case 'inj':
    case 'len':
      return { value: a[q.measure], status: 'ok', n: a.n };
    case 'maxLen':
    case 'maxWid': {
      const t = a[q.measure];
      return t ? { value: t.v, status: 'ok', n: a.n, ties: t.n, refs: t.refs } : { value: null, status: 'unknown', n: a.n };
    }
    case 'max': {
      // A maximum from the summary is of every record; under a minimum, one below it means none qualify.
      const below = (v) => q.min != null && v < q.min;
      if (h === 'tornado') {
        const tops = q.scale === 'both' ? [a.maxF, a.maxEF] : [q.scale === 'F' ? a.maxF : a.maxEF];
        const known = tops.filter(Boolean);
        if (q.scale !== 'both' && !scaleCount(q.scale)) return { value: null, status: 'zero', n: 0 };
        if (!known.length) return { value: null, status: 'unknown', n: a.n };
        const v = Math.max(...known.map((t) => t.v));
        if (below(v)) return { value: null, status: 'zero', n: 0 };
        const at = known.filter((t) => t.v === v);
        const both = at.length > 1;
        return { value: v, status: 'ok', n: a.n, ties: at.reduce((s, t) => s + t.n, 0), refs: at.flatMap((t) => t.refs), scale: both ? '(E)F' : at[0] === a.maxEF ? 'EF' : 'F' };
      }
      const t = h === 'hail' ? a.max : q.windTypes.reduce((m, x) => topMerge(m, a[`max${x}`]), null);
      if (!t) return { value: null, status: 'unknown', n: a.n };
      if (below(t.v)) return { value: null, status: 'zero', n: 0 };
      return { value: t.v, status: 'ok', n: a.n, ties: t.n, refs: t.refs };
    }
    default:
      return { value: null, status: 'unknown', n: a.n };
  }
}

function textOf(r, q) {
  const what = whatOf(q);
  if (r.status === 'zero') return q.measure === 'max' || q.measure.startsWith('max') ? 'None' : formatValue(0, what === 'avg' ? 'avg' : 'count', q.units);
  if (r.status === 'unknown') return unknownText(q);
  if (r.status === 'nodata') return 'No data';
  if (what === 'rating') return r.scale === '(E)F' ? combinedLabel(r.value) : ratingLabel(r.scale, r.value);
  return formatValue(r.value, what, q.units);
}

// ---- the periods a query covers
// -> { months: [[y, mo, dayFrom, dayTo]], whole: every month whole, years, from, to, notes, windowYears }
// A query covers one stretch of dates (clipped to the records, and said so), or, for a
// comparison, several windows of the same dates in different years (q._windows); a window
// not wholly inside the records is left out, never counted as zero. A season (months) and
// an F-only or EF-only choice (by date: EF from February 1, 2007) keep only their dates.
// years: the years (or windows) with at least one day left: what a yearly average divides by.
function periodOf(q, cov) {
  const notes = [];
  let windows;
  let outside = 0;
  if (q._windows) {
    windows = q._windows.map(([f, t, y0]) => [parseDate(f), parseDate(t), y0]).filter(([f, t]) => f && t && f.key <= t.key);
    const n = windows.length;
    windows = windows.filter(([f, t]) => f.y >= cov.first && t.y <= cov.last);
    outside = n - windows.length;
    if (!windows.length) return { error: `None of these dates are within the records (${cov.first} to ${cov.last}).`, outside };
  } else {
    // A date given must be a real date (never quietly replaced); none given means the whole record.
    const f = q.from ? parseDate(q.from) : parseDate(`${cov.first}-01-01`);
    const t = q.to ? parseDate(q.to) : parseDate(`${cov.last}-12-31`);
    if (!f || !t) return { error: `${!f ? 'The start date' : 'The end date'} is not a valid date.` };
    if (f.key > t.key) return { error: 'The start date is after the end date.' };
    let a = f;
    let b = t;
    if (a.y < cov.first) {
      a = parseDate(`${cov.first}-01-01`);
      notes.push(`${HAZARDS[q.hazard].label} records start in ${cov.first}; earlier years are left out.`);
    }
    if (b.y > cov.last) {
      b = parseDate(`${cov.last}-12-31`);
      notes.push(cov.prelim ? `The preliminary surveys run through ${cov.last}; later dates are left out.` : cov.prelimNext ? `The final records end with ${cov.last}; later dates are left out (${cov.prelimNext} is preliminary: choose it on its own).` : `The final records end with ${cov.last}; later dates are left out.`);
    }
    if (a.key > b.key) return { error: `No ${HAZARDS[q.hazard].many} on record for these dates: the records cover ${cov.first} to ${cov.last}.` };
    windows = [[a, b, a.y]];
  }
  const scaleCut = q.hazard === 'tornado' && q.scale !== 'both';
  const months = [];
  const used = new Set();
  let whole = true;
  let cut = false;
  windows.forEach(([a, b, y0], w) => {
    for (let y = a.y; y <= b.y; y++)
      for (let mo = y === a.y ? a.mo : 1; mo <= (y === b.y ? b.mo : 12); mo++) {
        if (q.months && !q.months.includes(mo)) continue;
        if (scaleCut && scaleOf(y, mo) !== q.scale) {
          cut = true;
          continue;
        }
        const d0 = y === a.y && mo === a.mo ? a.d : 1;
        const d1 = y === b.y && mo === b.mo ? b.d : daysIn(y, mo);
        if (d0 !== 1 || d1 !== daysIn(y, mo)) whole = false;
        months.push([y, mo, d0, d1]);
        used.add(q._windows ? `w${w}` : y);
      }
  });
  const scaleName = q.scale === 'EF' ? 'Enhanced Fujita (EF)' : 'Fujita (F)';
  if (!months.length) {
    if (cut) return { error: q.scale === 'EF' ? 'No dates in this period were rated on the EF scale (used from February 1, 2007).' : 'No dates in this period were rated on the F scale (used until January 31, 2007).' };
    return { error: 'No months left in the period with this season.' };
  }
  if (cut) notes.push(`Only dates rated on the ${scaleName} scale are counted (the EF scale replaced the F scale on February 1, 2007).`);
  const from = windows[0][0];
  const to = windows.at(-1)[1];
  const windowYears = q._windows ? windows.filter((_, w) => used.has(`w${w}`)).map((x) => x[2]) : null;
  return { months, whole, from, to, years: used.size, notes, outside, windowYears };
}

// ---- aggregation over the summary (cube) or the records
async function collect(q, src, per, opts = {}) {
  const h = q.hazard;
  const groups = new Map();
  const at = (k) => {
    let g = groups.get(k);
    if (!g) groups.set(k, (g = emptyAgg(h)));
    return g;
  };
  const keyOf = (y, mo) => (q.group === 'month' ? mo : q.group === 'year' ? y : 'all');
  const multi = q.states && q.states.length > 1;
  // Wind limited to some measurement types: the summary keeps counts and maxima per type, not classes or deaths per type.
  const typed = h === 'wind' && !allTypes(q);
  const typedOk = !typed || (q.max == null && q.group !== 'class' && !q.split && ((['count', 'perYear'].includes(q.measure) && q.min == null) || q.measure === 'max'));
  const needRecords =
    per.prelim ||
    opts.forceRecords ||
    !typedOk ||
    q.group === 'county' || q.counties || !per.whole || q.max != null || !aligned(h, q.min) || (h === 'tornado' && (!q.estimated || (multi && q.group !== 'state'))) ||
    (q.min != null && !['count', 'perYear', 'max'].includes(q.measure)) || (q.min != null && q.measure === 'max' && h === 'tornado' && q.scale === 'both');
  let records = 0;
  if (!needRecords) {
    const cube = await src.cube(h);
    for (const [y, mo] of per.months) {
      const cell = cube.cells[y];
      if (!cell) continue;
      if (q.group === 'state') {
        for (const st of Object.keys(cell)) {
          if (st === 'US' || (q.states && !q.states.includes(st)) || !cell[st][mo]) continue;
          groups.set(st, mergeAgg(at(st), decodeAgg(h, cell[st][mo], y)));
        }
      } else {
        const list = q.states || ['US'];
        for (const st of list) {
          const e = cell[st]?.[mo];
          if (!e) continue;
          const k = keyOf(y, mo);
          groups.set(k, mergeAgg(at(k), decodeAgg(h, e, y)));
        }
      }
      if (cell.US?.[mo]) records += cell.US[mo][0];
    }
    return { groups, tier: 'summary', records };
  }
  // From the records, year by year (one year's file in memory at a time).
  const months = new Map();
  for (const [y, mo, d0, d1] of per.months) {
    const k = y * 100 + mo;
    if (!months.has(k)) months.set(k, []);
    months.get(k).push([d0, d1]); // a month can hold two windows' days (a window ending and the next starting)
  }
  const years = [...new Set(per.months.map((m) => m[0]))];
  const inState = (st) => !q.states || q.states.includes(st);
  const countyKey = (st, c) => `${st}${String(c).padStart(3, '0')}`;
  const inCounty = (k) => !q.counties || q.counties.includes(k);
  const limited = q.min != null || q.max != null;
  // A value meets the limits only if it's known (unrated tornadoes, sizes or speeds not given never do).
  const known = (v) => (h === 'tornado' ? v >= 0 : v > 0);
  const magOk = (v) => known(v) && (q.min == null || v >= q.min) && (q.max == null || v <= q.max);
  const national = !q.states && !q.counties;
  for (const y of years) {
    const rows = await src.year(h, y);
    rows.forEach((r, i) => {
      const spans = months.get(y * 100 + r[0]);
      if (!spans || !spans.some(([d0, d1]) => r[1] >= d0 && r[1] <= d1)) return;
      const k = keyOf(y, r[0]);
      if (h === 'tornado') {
        if (!q.estimated && r[5] === 1) return;
        // Its segments in the place asked about (all of them nationally).
        const place = r[14].filter((s) => inState(s[0]) && (!q.counties || s[6].some((c) => inCounty(countyKey(s[0], c)))));
        if (!place.length) return;
        if (q.group === 'state' || q.group === 'county') {
          // Each state on its own (SPC's state rule): the tornado's rating there is its segment's.
          const segs = limited ? place.filter((s) => magOk(s[1])) : place;
          if (!segs.length) return;
          records++;
          if (q.group === 'state') for (const s of segs) addTornado(at(s[0]), r, y, i, [s]);
          else for (const s of segs) for (const c of s[6]) if (inCounty(countyKey(s[0], c))) addTornado(at(countyKey(s[0], c)), r, y, i, [s]);
        } else if (national) {
          // The nation: each tornado once, with its whole-track rating, length, deaths and injuries.
          if (limited && !magOk(r[4])) return;
          records++;
          addTornado(at(k), r, y, i, r[14], true);
        } else {
          // A state or an area of several: each tornado once, rated by its highest segment there.
          if (limited && !magOk(Math.max(...place.map((s) => s[1])))) return;
          records++;
          addTornado(at(k), r, y, i, place);
        }
      } else {
        const mag = r[4];
        if (!inState(r[2]) || (limited && !magOk(mag))) return;
        if (typed && !q.windTypes.includes(windTypeOf(r[5]))) return;
        const ck = r[3] ? countyKey(r[2], r[3]) : null;
        if (q.counties && !(ck && inCounty(ck))) return;
        records++;
        const add = h === 'hail' ? addHail : addWind;
        const g = q.group === 'state' ? r[2] : q.group === 'county' ? ck || `${r[2]}?` : k;
        add(at(g), r, y, i);
      }
    });
  }
  return { groups, tier: 'records', records };
}

const keysFor = (q, per, cov, groups) => {
  if (q.group === 'state') return [...new Set([...(q.states || MAP_STATES.filter((s) => cov.states.includes(s) || s !== 'PR')), ...groups.keys()])];
  if (q.group === 'month') return [...new Set(per.months.map((m) => m[1]))].sort((a, b) => a - b);
  if (q.group === 'year') return [...new Set(per.months.map((m) => m[0]))];
  if (q.group === 'county') return [...groups.keys()];
  return ['all'];
};
const labelOf = (q, key, countyNames) =>
  q.group === 'state' ? STATE_NAMES[key] || key : q.group === 'month' ? MONTH_NAMES[key - 1] : q.group === 'year' ? String(key) : q.group === 'county' ? (countyNames?.[key] ? `${countyNames[key]}, ${key.slice(0, 2)}` : key.endsWith('?') ? `County not recorded, ${key.slice(0, 2)}` : key) : 'Total';

// Rows of a distribution (By intensity or size): one per class, from one aggregate.
function classRows(a, q) {
  const h = q.hazard;
  if (h === 'tornado') {
    const rows = [];
    const scales = q.scale === 'both' ? ['F', 'EF'] : [q.scale];
    for (const s of scales)
      for (let i = 0; i < 7; i++) {
        const mag = i - 1;
        if (q.min != null && (mag < q.min || mag < 0)) continue;
        rows.push({ key: `${s}${mag < 0 ? 'U' : mag}`, label: ratingLabel(s, mag), value: a ? a[s][i] : 0, scale: s, mag, unknown: mag < 0 });
      }
    // A scale with no tornadoes in the period isn't shown (an F-scale row in 2010 would be a false zero).
    return rows.filter((r) => scales.length === 1 || (a && a[r.scale].some((c) => c > 0)));
  }
  const classes = h === 'hail' ? HAIL_CLASSES : WIND_CLASSES;
  const rows = classes.map((c, i) => ({ key: `c${i}`, label: h === 'wind' ? windClassLabel(c, q.units) : hailClassLabel(c, q.units), value: a ? a.bins[i] : 0, lo: c.lo }));
  rows.push({ key: 'unk', label: h === 'hail' ? 'Size not given' : 'Speed not given', value: a ? a.unk : 0, unknown: true });
  return rows.filter((r) => q.min == null || r.unknown || r.lo >= q.min);
}
const hailClassLabel = (c, u) => (u.size === 'cm' ? c.label.replace(/([\d.]+) in\./g, (m, v) => `${(v * 2.54).toFixed(1)} cm`).replace(/ in\./g, ' cm') : c.label);
const windClassLabel = (c, u) => c.label.replace(/(\d+)( to (\d+))? kt/, (m, a, b, bb) => {
  const f = (k) => Math.round(unitValue(+k, 'speed', u));
  return `${f(a)}${bb ? ` to ${f(bb)}` : ''} ${unitLabel('speed', u)}`;
});

export function describeQuery(q, per) {
  const hz = HAZARDS[q.hazard];
  const when = per ? (per.from.y === per.to.y && per.from.mo === 1 && per.from.d === 1 && per.to.mo === 12 && per.to.d === 31 ? String(per.from.y) : `${fmtDate(per.from)} to ${fmtDate(per.to)}`) : '';
  const season = q.months ? `, ${q.months.map((m) => MONTH_NAMES[m - 1].slice(0, 3)).join(', ')} only` : '';
  const where = q.counties ? `${q.counties.length} ${q.counties.length === 1 ? 'county' : 'counties'}` : q.states ? (q.states.length <= 3 ? q.states.map((s) => STATE_NAMES[s] || s).join(', ') : `${q.states.length} states`) : 'United States';
  const filter = [
    q.min != null || q.max != null ? magText(q) : q.hazard === 'tornado' && q.scale !== 'both' ? `${q.scale} ratings only` : '',
    q.hazard === 'wind' && !allTypes(q) && q.measure !== 'max' ? windTypeWords(q.windTypes).which : '',
  ].filter(Boolean);
  const what = q.hazard === 'wind' && q.measure === 'max' ? windTypeWords(q.windTypes).about : MEASURES[q.measure].about(q.hazard);
  return { what, when: `${when}${season}`, where, filter: filter.join(', '), hazard: hz.label };
}
const fmtDate = (d) => new Date(Date.UTC(d.y, d.mo - 1, d.d)).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' });
function magText(q) {
  if (q.hazard === 'tornado') {
    const s = q.scale === 'both' ? '(E)F' : q.scale;
    return q.max == null ? `${s}${q.min}+` : q.min == null ? `${s}${q.max} or weaker` : `${s}${q.min} to ${s}${q.max}`;
  }
  const what = q.hazard === 'hail' ? 'size' : 'speed';
  const f = (v) => formatValue(v, what, q.units);
  return q.max == null ? `${f(q.min)} or more` : q.min == null ? `up to ${f(q.max)}` : `${f(q.min)} to ${f(q.max)}`;
}

// The wording that travels with every value made from a query.
function provenanceOf(q, per, src, tier, notes) {
  const ix = src.index;
  const d = describeQuery(q, per);
  const lim = [...notes];
  const h = q.hazard;
  if (h === 'tornado') {
    if (per.from.y < 2007 || (per.from.y === 2007 && per.from.mo < 2)) {
      if (q.scale === 'both' && (per.to.y > 2007 || (per.to.y === 2007 && per.to.mo >= 2))) lim.push('Ratings are on the Fujita scale before February 2007 and the Enhanced Fujita scale after; the two scales are not equivalent.');
      if (per.from.y <= 1982 && q.estimated) lim.push('Some 1953-1982 ratings were estimated by SPC from damage and path length (originally unknown).');
    }
    if (q.group === 'state' || (q.states && q.states.length === 1)) lim.push('A tornado that crossed state lines counts in each state it touched (state totals add up to more than the national total).');
    if (q.states && q.states.length > 1 && q.group !== 'state') lim.push('A tornado that crossed between states in this area counts once.');
    if (q.group === 'county') lim.push('A tornado counts in each county it touched; values per county are for the state segment (ratings), not the county.');
    if (q.min != null || q.max != null) {
      if (q.group === 'state' || q.group === 'county' || (q.states && q.states.length === 1 && !q.counties)) lim.push("Rating limits use each tornado's rating in the state (its state segment), which can be lower than its overall rating.");
      else if (q.states || q.counties) lim.push("Rating limits use each tornado's highest rating within the chosen area.");
      else lim.push("Rating limits use each tornado's overall (whole-track) rating.");
    }
  } else {
    lim.push('Counts are storm reports, not storms: one storm can produce many reports, and reporting depends on where people are.');
    if (h === 'hail' && per.from.y < 2010) lim.push('Hail of 3/4 inch was severe before 2010 (1 inch since), so earlier years include more small-hail reports.');
    if (h === 'wind') {
      lim.push('Wind speeds are recorded in knots; many reports give no speed (damage only).');
      const typed = !allTypes(q);
      if (typed) lim.push(`Only ${windTypeWords(q.windTypes).which} are counted.`);
      else if (q.measure === 'max') lim.push('Highest reported wind speed: every measurement type (measured or estimated, gust or sustained).');
      if (typed && per.from.y < 2006 && !q.windTypes.includes('U')) lim.push('SPC records whether a speed was measured or estimated, and gust or sustained, only from 2006; earlier reports have no type and are left out.');
    }
  }
  if (q.measure === 'perYear' && !q._windows && per.years > 1 && (per.from.mo !== 1 || per.from.d !== 1 || per.to.mo !== 12 || per.to.d !== 31))
    lim.push('The period starts or ends part way through a year; each year it touches counts as a whole year in the average.');
  lim.push('Records are what was reported and surveyed, not every event that happened; reporting has grown over the decades.');
  if (per.prelim) {
    const p = src.prelim.tornado;
    const asOf = p.asOf?.(per.from.y);
    const when = asOf ? new Date(asOf).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : 'today';
    const yrs = per.from.y === per.to.y ? per.from.y : `${per.from.y}-${per.to.y}`;
    return {
      source: p.source.name,
      url: p.source.url,
      version: `prelim-${asOf || ''}`,
      updated: when,
      status: 'preliminary',
      what: d.what,
      when: d.when,
      where: d.where,
      filter: d.filter,
      method: 'Computed from the NWS damage surveys entered so far',
      limitations: [
        'Preliminary: the NWS damage surveys entered so far. Not every tornado has been surveyed or entered yet, and ratings can change; the final record (SPC) comes the following year.',
        'The states a tornado touched are worked out from its surveyed path; its rating in each is its overall rating.',
        'A tornado surveyed by two NWS offices is joined into one when one track ends where and when the other starts.',
        ...lim.filter((x) => !/^Records are what/.test(x)),
      ],
      credit: `Data: ${p.source.name}, ${yrs} (preliminary, as of ${when}; incomplete).`,
    };
  }
  return {
    source: ix.source.name,
    url: ix.source.url,
    version: ix.version,
    updated: ix.source.updated,
    status: 'final',
    what: d.what,
    when: d.when,
    where: d.where,
    filter: d.filter,
    method: tier === 'summary' ? 'From the precomputed monthly summary of the records' : 'Computed from the individual records',
    limitations: [...new Set(lim)],
    credit: `Data: ${ix.source.name}, ${per.from.y === per.to.y ? per.from.y : `${per.from.y}-${per.to.y}`} (final, updated ${ix.source.updated}).`,
  };
}

export async function runQuery(q0, src, opts = {}) {
  let q = normalizeQuery(q0);
  const final = src.index.coverage[q.hazard];
  if (!final) return { error: `No ${q.hazard} records.` };
  // The year(s) after the final records, preliminary (tornadoes only: NWS damage surveys, prelim.js).
  // A period starting in them reads them alone; final and preliminary are never mixed or compared.
  const pre = q.hazard === 'tornado' ? src.prelim?.tornado : null;
  const startYear = q._windows ? null : Number(String(q.from || '').slice(0, 4)) || null;
  const usePre = !!(pre && startYear && startYear > final.last && startYear <= pre.last);
  const cov = usePre ? { ...final, first: pre.first, last: pre.last, prelim: true } : pre ? { ...final, prelimNext: pre.first } : final;
  const preNotes = [];
  if (usePre && q.compare) {
    preNotes.push('Comparisons use the final records only: preliminary surveys are incomplete, so the comparison is left out.');
    q = { ...q, compare: null };
  }
  if (q.group === 'county' && q.hazard === 'tornado' && !['count', 'perYear', 'max'].includes(q.measure)) return { error: `${MEASURES[q.measure].label} isn't recorded by county (only by state segment).` };
  if (q.measure === 'perYear' && q.group === 'year') return { error: 'A yearly average by year is just the yearly total: choose Total.' };
  if (q.measure === 'max' && q.hazard === 'tornado' && q.group === 'class') return { error: 'Choose Total to count tornadoes by rating.' };
  const per = periodOf(q, cov);
  if (per.error) return { error: per.error };
  per.prelim = usePre;
  per.notes.push(...preNotes);
  const { groups, tier, records } = await collect(q, src, per, opts);
  const what = whatOf(q);
  let rows;
  if (q.group === 'class') {
    const a = groups.get('all') || null;
    rows = classRows(a, q).map((r) => ({ ...r, status: r.value ? 'ok' : 'zero', text: formatValue(r.value, 'count', q.units), n: r.value }));
  } else {
    const names = q.group === 'county' ? await src.countyNames?.() : null;
    rows = keysFor(q, per, cov, groups).map((key) => {
      const v = valueOf(groups.get(key), q, per.years);
      const row = { key, label: labelOf(q, key, names), ...v };
      row.text = textOf(row, q);
      row.unitValue = row.value == null ? null : what === 'rating' ? row.value : unitValue(row.value, what, q.units);
      return row;
    });
  }
  // Each group split by intensity or size class (stacked bars): the same classes, in order, for every row.
  if (q.split === 'class' && q.group !== 'class' && q.group !== 'none') {
    // The classes in use anywhere (in a fixed order: by scale, weakest or smallest first, unknown last).
    let all = emptyAgg(q.hazard);
    for (const a of groups.values()) all = mergeAgg(all, a);
    const order = classRows(all, q).filter((c) => c.value);
    order.sort((a, b) => (a.unknown ? 1 : 0) - (b.unknown ? 1 : 0));
    for (const r of rows) {
      const mine = new Map(classRows(groups.get(r.key) || null, { ...q, scale: 'both' }).concat(q.hazard === 'tornado' ? classRows(groups.get(r.key) || null, { ...q, scale: 'F' }) : []).map((c) => [c.key, c.value || 0]));
      r.parts = q.measure === 'count' ? order.map((c) => ({ key: c.key, label: c.label, value: mine.get(c.key) || 0, unknown: !!c.unknown })) : undefined;
    }
  }
  // Comparison with the period before, or with an average of earlier years.
  if (q.compare) await compareRows(q, src, per, rows, opts);
  sortRows(rows, q);
  const total = await totalOf(q, groups, per, rows, src, opts);
  const shown = q.limit ? rows.filter((r) => r.status === 'ok').slice(0, q.limit) : rows;
  return {
    q,
    rows: shown,
    allRows: rows,
    total,
    measure: { id: q.measure, label: MEASURES[q.measure].label, about: aboutOf(q, per), what, unit: what === 'rating' ? '' : unitLabel(what, q.units) },
    group: q.group,
    tier,
    records,
    coverage: { first: cov.first, last: cov.last },
    period: { years: per.years, from: per.from, to: per.to, windowYears: per.windowYears, outside: per.outside },
    provenance: provenanceOf(q, per, src, tier, per.notes),
  };
}

// The measure in words; a tornado rating says which scale the period used (F, EF, or both as (E)F).
function aboutOf(q, per) {
  const about = MEASURES[q.measure].about(q.hazard);
  if (q.hazard === 'wind' && q.measure === 'max') return windTypeWords(q.windTypes).about;
  if (q.hazard !== 'tornado' || q.measure !== 'max') return about;
  const scale = q.scale !== 'both' ? q.scale : isEF(per.from.y, per.from.mo) ? 'EF' : !isEF(per.to.y, per.to.mo) ? 'F' : '(E)F';
  return about.replace('(E)F', scale);
}

function sortRows(rows, q) {
  if (q.group === 'class' || q.group === 'month' || q.group === 'year') return; // their own order
  const dir = q.order === 'asc' ? 1 : -1;
  if (q.sort === 'key') rows.sort((a, b) => String(a.label).localeCompare(String(b.label)));
  else
    rows.sort((a, b) => {
      const av = a.value ?? -Infinity;
      const bv = b.value ?? -Infinity;
      if (av !== bv) return (av - bv) * dir;
      // Ties: more records first, then by name (a stable, stated order).
      return (b.n || 0) - (a.n || 0) || String(a.label).localeCompare(String(b.label));
    });
}

async function totalOf(q, groups, per, rows, src, opts) {
  if (q.group === 'none') return rows[0] ? { value: rows[0].value, text: rows[0].text } : null;
  if (q.group === 'class') {
    const v = rows.reduce((s, r) => s + r.value, 0);
    return { value: v, text: formatValue(v, 'count', q.units) };
  }
  // State and county groups can't be summed for tornadoes (a tornado counts in each state); ask for the one total.
  if ((q.group === 'state' || q.group === 'county') && q.hazard === 'tornado') {
    const one = await runQuery({ ...q, group: 'none', limit: null, compare: null }, src, opts);
    return one.error ? null : { value: one.rows[0]?.value ?? null, text: one.rows[0]?.text ?? '—', note: 'Each tornado once' };
  }
  const kind = MEASURES[q.measure].kind;
  if (kind === 'max') {
    const best = rows.filter((r) => r.status === 'ok').reduce((b, r) => (!b || r.value > b.value ? r : b), null);
    return best ? { value: best.value, text: best.text, key: best.key } : null;
  }
  const v = rows.reduce((s, r) => s + (r.value || 0), 0);
  return { value: v, text: formatValue(v, whatOf(q) === 'avg' ? 'avg' : whatOf(q), q.units) };
}

// Adds row.compare = { value, text, change, pct, label, years, note } to each row.
// Previous period: the same dates, as many years earlier as the period spans. Average: the
// same dates in each year from c.from to c.to (the years the dates start in), added up and
// divided by the number of years actually used; for "strongest or largest", the record over
// those dates instead. Years outside the records are left out and said, never counted as zero.
async function compareRows(q, src, per, rows, opts) {
  const kind = MEASURES[q.measure].kind;
  const c = q.compare;
  const cov = src.index.coverage[q.hazard];
  const unavailable = (why) => void rows.forEach((r) => (r.compare = { unavailable: why }));
  const F = per.from;
  const T = per.to;
  const whole = F.mo === 1 && F.d === 1 && T.mo === 12 && T.d === 31;
  let windows;
  let label;
  let asked = 1;
  let shiftNote = null;
  if (c.kind === 'prev') {
    const span = T.y - F.y + 1;
    const f = { y: F.y - span, mo: F.mo, d: Math.min(F.d, daysIn(F.y - span, F.mo)) };
    const t = { y: T.y - span, mo: T.mo, d: Math.min(T.d, daysIn(T.y - span, T.mo)) };
    if (f.y < cov.first) return unavailable(`The period before (from ${f.y}) is before the records begin (${cov.first}).`);
    if (dayCount(f, t) !== dayCount(F, T)) shiftNote = `February 29 has no equal in ${f.y === t.y ? f.y : `${f.y}-${t.y}`}: the period before is a day ${dayCount(f, t) < dayCount(F, T) ? 'shorter' : 'longer'}.`;
    windows = [[ymdOf(f), ymdOf(t), f.y]];
    label = span === 1 ? String(F.y - 1) : `${F.y - span}-${T.y - span}`;
  } else {
    if (q.group === 'year') return unavailable('Each year against an average: choose One total, or a chart by year.');
    const a = Number(c.from);
    const b = Number(c.to);
    if (!(Number.isInteger(a) && Number.isInteger(b) && a <= b)) return unavailable('The average years are not valid.');
    // The same dates must fit in a year (a period may cross one new year).
    const cross = T.y - F.y;
    if (cross > 1 || (cross === 1 && T.mo * 100 + T.d >= F.mo * 100 + F.d)) return unavailable('An average of the same dates needs a period shorter than a year.');
    windows = [];
    let leapDiff = false;
    for (let y = a; y <= b; y++) {
      const f = sameDay(y, F.mo, F.d, 'start');
      const t = sameDay(y + cross, T.mo, T.d, 'end');
      if (dayKey(f) > dayKey(t)) {
        leapDiff = true; // February 29 alone: no such day this year
        continue;
      }
      if (dayCount(f, t) !== dayCount(F, T)) leapDiff = true;
      windows.push([ymdOf(f), ymdOf(t), y]);
    }
    asked = b - a + 1;
    if (leapDiff) shiftNote = 'February 29 is counted only in leap years, so in other years the same dates are a day shorter (or, for February 29 alone, not there at all).';
    if (!windows.length) return unavailable('These dates have no equal in the years asked for.');
  }
  const baseQ = { ...q, _windows: windows, compare: null, limit: null };
  if (kind !== 'max') baseQ.measure = q.measure === 'count' || q.measure === 'perYear' ? 'perYear' : q.measure;
  const base = await runQuery(baseQ, src, opts);
  if (base.error) return unavailable(base.error);
  const n = base.period.years;
  if (kind !== 'max' && baseQ.measure !== 'perYear') for (const r of base.allRows) r.value = r.value == null ? null : r.value / n;
  if (c.kind === 'avg') {
    const ys = base.period.windowYears;
    const y0 = Math.min(...ys);
    const y1 = Math.max(...ys);
    const cross = T.y !== F.y;
    const yy = (y) => (cross ? `${y}/${String(y + 1).slice(2)}` : String(y));
    label = `the ${y0 === y1 ? yy(y0) : `${yy(y0)}-${yy(y1)}`} ${kind === 'max' ? 'record' : 'average'}`;
    if (!whole) label += ' for the same dates';
  }
  const notes = [];
  if (c.kind === 'avg' && n < asked) notes.push(`Uses ${n} of the ${asked} years asked for (${Number(c.from)}-${Number(c.to)}): ${base.period.outside ? `the records cover ${cov.first} to ${cov.last}` : 'the others have none of these dates'}.`);
  if (shiftNote) per.notes.push(shiftNote);
  per.notes.push(...notes); // also in Source and method (the card shows only the value)
  // An average or record reaching across February 2007 mixes F and EF ratings: say so.
  if (q.hazard === 'tornado' && q.scale === 'both' && (q.min != null || q.max != null || q.measure === 'max')) {
    const spans = (p) => scaleOf(p.from.y, p.from.mo) !== scaleOf(p.to.y, p.to.mo);
    if (!spans(per) && spans(base.period)) per.notes.push('The comparison years include both Fujita (F) and Enhanced Fujita (EF) ratings; the two scales are not equivalent.');
    else if (!spans(per) && scaleOf(base.period.from.y, base.period.from.mo) !== scaleOf(per.from.y, per.from.mo)) per.notes.push(`The comparison years are rated on the ${scaleOf(base.period.from.y, base.period.from.mo)} scale and this period on the ${scaleOf(per.from.y, per.from.mo)} scale; the two are not equivalent.`);
  }
  const by = new Map(base.allRows.map((r) => [String(r.key), r]));
  for (const r of rows) {
    const b0 = by.get(String(r.key));
    const bv = b0?.value ?? (kind === 'max' ? null : 0);
    const note = notes.join(' ') || null;
    if (r.value == null || bv == null) {
      r.compare = { value: bv, text: b0?.text ?? '—', label, years: n, change: null, pct: null, note: [note, 'Not comparable: no value in one of the periods.'].filter(Boolean).join(' ') };
      continue;
    }
    const change = r.value - bv;
    const pct = bv ? (change / bv) * 100 : null;
    r.compare = {
      value: bv,
      text: kind === 'max' && b0 ? b0.text : formatValue(bv, whatOf(q) === 'count' && c.kind === 'avg' ? 'avg' : whatOf(q), q.units),
      label,
      years: n,
      change,
      pct,
      note: [note, bv ? null : `None in ${label}: a percent change can't be given.`].filter(Boolean).join(' ') || null,
    };
  }
}
