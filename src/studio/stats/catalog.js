// What Studio's statistics can show: hazards, measures, groupings, classes,
// units and their wording. Only what the records support is offered
// (docs/studio-stats.md says why each is computed as it is).
//
// No DOM: runs in Node and in the browser.

import { HAIL_EDGES, WIND_EDGES } from './agg.js';

export const STATE_NAMES = {
  AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California', CO: 'Colorado', CT: 'Connecticut', DE: 'Delaware',
  DC: 'District of Columbia', FL: 'Florida', GA: 'Georgia', HI: 'Hawaii', ID: 'Idaho', IL: 'Illinois', IN: 'Indiana', IA: 'Iowa',
  KS: 'Kansas', KY: 'Kentucky', LA: 'Louisiana', ME: 'Maine', MD: 'Maryland', MA: 'Massachusetts', MI: 'Michigan', MN: 'Minnesota',
  MS: 'Mississippi', MO: 'Missouri', MT: 'Montana', NE: 'Nebraska', NV: 'Nevada', NH: 'New Hampshire', NJ: 'New Jersey',
  NM: 'New Mexico', NY: 'New York', NC: 'North Carolina', ND: 'North Dakota', OH: 'Ohio', OK: 'Oklahoma', OR: 'Oregon',
  PA: 'Pennsylvania', RI: 'Rhode Island', SC: 'South Carolina', SD: 'South Dakota', TN: 'Tennessee', TX: 'Texas', UT: 'Utah',
  VT: 'Vermont', VA: 'Virginia', WA: 'Washington', WV: 'West Virginia', WI: 'Wisconsin', WY: 'Wyoming', PR: 'Puerto Rico', VI: 'U.S. Virgin Islands',
};
// The states (and DC and Puerto Rico) a nationwide map shows; others in the records are listed, not mapped.
export const MAP_STATES = Object.keys(STATE_NAMES).filter((s) => s !== 'VI');
export const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const MONTH_SHORT = MONTH_NAMES.map((m) => m.slice(0, 3));

// Regions offered as filters (groups of states). Census regions, and the plains and southeast as commonly used.
export const REGIONS = {
  plains: { label: 'Great Plains', states: ['TX', 'OK', 'KS', 'NE', 'SD', 'ND'] },
  southeast: { label: 'Southeast', states: ['AL', 'MS', 'GA', 'TN', 'LA', 'AR', 'FL', 'SC', 'NC', 'KY'] },
  midwest: { label: 'Midwest (Census)', states: ['IL', 'IN', 'IA', 'KS', 'MI', 'MN', 'MO', 'NE', 'ND', 'OH', 'SD', 'WI'] },
  northeast: { label: 'Northeast (Census)', states: ['CT', 'ME', 'MA', 'NH', 'RI', 'VT', 'NJ', 'NY', 'PA'] },
  south: { label: 'South (Census)', states: ['DE', 'DC', 'FL', 'GA', 'MD', 'NC', 'SC', 'VA', 'WV', 'AL', 'KY', 'MS', 'TN', 'AR', 'LA', 'OK', 'TX'] },
  west: { label: 'West (Census)', states: ['AZ', 'CO', 'ID', 'MT', 'NV', 'NM', 'UT', 'WY', 'AK', 'CA', 'HI', 'OR', 'WA'] },
};

export const HAZARDS = {
  tornado: { label: 'Tornadoes', one: 'tornado', many: 'tornadoes', first: 1950, unit: 'tornado' },
  hail: { label: 'Hail reports', one: 'hail report', many: 'hail reports', first: 1955, unit: 'report' },
  wind: { label: 'Damaging wind reports', one: 'damaging wind report', many: 'damaging wind reports', first: 1955, unit: 'report' },
};

// Measures: id -> { label, hazards, kind: 'count' | 'max' | 'sum', unit, about }
// kind count and sum add up over groups; max takes the largest (with ties).
export const MEASURES = {
  count: { label: 'Total', hazards: ['tornado', 'hail', 'wind'], kind: 'count', about: (h) => `Number of ${HAZARDS[h].many}` },
  perYear: { label: 'Yearly average', hazards: ['tornado', 'hail', 'wind'], kind: 'avg', about: (h) => `Average number of ${HAZARDS[h].many} a year` },
  max: { label: 'Strongest or largest', hazards: ['tornado', 'hail', 'wind'], kind: 'max', about: (h) => (h === 'tornado' ? 'Highest (E)F rating' : h === 'hail' ? 'Largest reported hailstone' : 'Highest reported gust') },
  maxLen: { label: 'Longest track', hazards: ['tornado'], kind: 'max', about: () => 'Longest tornado track' },
  maxWid: { label: 'Widest', hazards: ['tornado'], kind: 'max', about: () => 'Widest tornado' },
  len: { label: 'Total path length', hazards: ['tornado'], kind: 'sum', about: () => 'Total length of tornado tracks' },
  fat: { label: 'Deaths', hazards: ['tornado', 'hail', 'wind'], kind: 'sum', about: (h) => `Deaths recorded with ${HAZARDS[h].many}` },
  inj: { label: 'Injuries', hazards: ['tornado', 'hail', 'wind'], kind: 'sum', about: (h) => `Injuries recorded with ${HAZARDS[h].many}` },
  warnings: { label: 'Tornado warnings issued', hazards: ['warning'], kind: 'count', about: () => 'Tornado warnings issued by the NWS' },
};
export const measuresFor = (h) => Object.entries(MEASURES).filter(([, m]) => m.hazards.includes(h)).map(([id, m]) => ({ id, ...m }));

export const GROUPS = {
  none: 'One total',
  state: 'By state',
  county: 'By county',
  month: 'By month',
  year: 'By year',
  class: 'By intensity or size',
};

// ---- intensity and size classes
// Tornado ratings: index 0 unknown, 1..6 = 0..5, kept per scale (F before February 2007, EF after).
export const ratingLabel = (scale, mag) => (mag < 0 || mag == null ? `${scale}U` : `${scale}${mag}`);
export const combinedLabel = (mag) => (mag < 0 ? '(E)FU' : `(E)F${mag}`);
export const HAIL_CLASSES = (() => {
  const e = [0, ...HAIL_EDGES];
  return e.map((lo, i) => ({ lo, hi: e[i + 1] ?? null, label: i === 0 ? `Under ${HAIL_EDGES[0].toFixed(2)} in.` : e[i + 1] == null ? `${lo.toFixed(2)} in. or larger` : `${lo.toFixed(2)} to ${(e[i + 1] - 0.01).toFixed(2)} in.` }));
})();
export const WIND_CLASSES = (() => {
  const e = [0, ...WIND_EDGES];
  return e.map((lo, i) => ({ lo, hi: e[i + 1] ?? null, label: i === 0 ? `Under ${WIND_EDGES[0]} kt` : e[i + 1] == null ? `${lo} kt or more` : `${lo} to ${e[i + 1] - 1} kt` }));
})();

// ---- units
export const KT_MPH = 1.15078;
export const UNITS = {
  speed: { mph: { label: 'mph', from: (kt) => kt * KT_MPH }, kt: { label: 'kt', from: (kt) => kt }, kmh: { label: 'km/h', from: (kt) => kt * 1.852 } },
  size: { in: { label: 'in.', from: (x) => x, digits: 2 }, cm: { label: 'cm', from: (x) => x * 2.54, digits: 1 } },
  length: { mi: { label: 'mi', from: (x) => x, digits: 1 }, km: { label: 'km', from: (x) => x * 1.609344, digits: 1 } },
  width: { yd: { label: 'yd', from: (x) => x }, m: { label: 'm', from: (x) => x * 0.9144 } },
};
export const DEFAULT_UNITS = { speed: 'mph', size: 'in', length: 'mi', width: 'yd' };

const num = (v, d = 0) => Number(v).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
// A value as words with its unit. what: the measure's unit kind.
export function formatValue(v, what, units = DEFAULT_UNITS, opts = {}) {
  if (v == null || Number.isNaN(v)) return '—';
  if (what === 'speed') {
    const u = UNITS.speed[units.speed || 'mph'];
    return `${num(Math.round(u.from(v)))} ${u.label}`;
  }
  if (what === 'size') {
    const u = UNITS.size[units.size || 'in'];
    return `${num(u.from(v), u.digits)} ${u.label}`;
  }
  if (what === 'length') {
    const u = UNITS.length[units.length || 'mi'];
    return `${num(u.from(v), opts.digits ?? u.digits)} ${u.label}`;
  }
  if (what === 'width') {
    const u = UNITS.width[units.width || 'yd'];
    return `${num(Math.round(u.from(v)))} ${u.label}`;
  }
  if (what === 'avg') return num(v, v >= 1000 ? 0 : 1);
  return num(v, opts.digits ?? 0);
}
// The plain number in the chosen unit (axes, sorting).
export function unitValue(v, what, units = DEFAULT_UNITS) {
  if (v == null) return null;
  if (what === 'speed') return UNITS.speed[units.speed || 'mph'].from(v);
  if (what === 'size') return UNITS.size[units.size || 'in'].from(v);
  if (what === 'length') return UNITS.length[units.length || 'mi'].from(v);
  if (what === 'width') return UNITS.width[units.width || 'yd'].from(v);
  return v;
}
export function unitLabel(what, units = DEFAULT_UNITS) {
  if (what === 'speed') return UNITS.speed[units.speed || 'mph'].label;
  if (what === 'size') return UNITS.size[units.size || 'in'].label;
  if (what === 'length') return UNITS.length[units.length || 'mi'].label;
  if (what === 'width') return UNITS.width[units.width || 'yd'].label;
  return '';
}
