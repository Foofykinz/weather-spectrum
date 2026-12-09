// The county sources' light parts (plan L5a): what Studio needs before any county data is read
// (which sources there are, their names and colors, the storm days' window, a banner's words).
// The rest (reading the services, building results) is county.js, loaded when a county source is
// first read (stats/store.js), so it isn't in Studio's main chunk. county.js re-exports these.

export const DAY = 86400e3;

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
export function parseDay(s) {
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
