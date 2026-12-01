// Forecast categories: the classes a forecaster sorts areas into (snowfall
// amounts, threat levels, chances, arrival times). Every area assigned to a
// category takes its look from the category, so changing a category changes
// every area in it, and the legend is built from the categories in use.
//
// A category: { id, name, label, min, max, units, color, fillOpacity,
//   outline, outlineWidth, order }.
//   name: a short name (for lists); label: what the legend says.
//   min, max: the optional value or range (numbers; times are minutes after
//     midnight in the forecast's time zone). units: 'in', '%', '°F', 'time'...
//   order: drawing order; higher categories draw on top of lower ones, so
//     nested areas (6-12" inside 3-6") show the higher value where they overlap.
//
// The presets are starting points, all editable. Their names and colors are
// our own: none copies an agency's scale, so an independent forecast never
// looks like an official product.

let n = 0;
export const newCatId = () => `c${Date.now().toString(36)}${(n++).toString(36)}`;

const cat = (label, min, max, units, color, extra = {}) => ({ name: label, label, min, max, units, color, fillOpacity: 0.55, outline: color, outlineWidth: 3, ...extra });

export const PRESETS = {
  severe: [
    cat('Low threat', 1, null, 'level', '#7dd3a8'),
    cat('Elevated threat', 2, null, 'level', '#facc15'),
    cat('Significant threat', 3, null, 'level', '#fb923c'),
    cat('High threat', 4, null, 'level', '#ef4444'),
    cat('Extreme threat', 5, null, 'level', '#c026d3'),
  ],
  probability: [
    cat('2-5%', 2, 5, '%', '#a3e635'),
    cat('5-10%', 5, 10, '%', '#facc15'),
    cat('10-15%', 10, 15, '%', '#fb923c'),
    cat('15-30%', 15, 30, '%', '#ef4444'),
    cat('30% or more', 30, 100, '%', '#d946ef'),
  ],
  snow: [
    cat('A trace to 1"', 0, 1, 'in', '#bfdbfe', { name: 'Trace-1"' }),
    cat('1-3"', 1, 3, 'in', '#60a5fa'),
    cat('3-6"', 3, 6, 'in', '#2563eb'),
    cat('6-12"', 6, 12, 'in', '#7c3aed'),
    cat('12" or more', 12, null, 'in', '#db2777', { name: '12"+' }),
  ],
  ice: [
    cat('A glaze to 0.10"', 0, 0.1, 'in', '#f5d0fe', { name: 'Glaze-0.10"' }),
    cat('0.10-0.25"', 0.1, 0.25, 'in', '#e879f9'),
    cat('0.25-0.50"', 0.25, 0.5, 'in', '#c026d3'),
    cat('0.50" or more', 0.5, null, 'in', '#7e22ce', { name: '0.50"+' }),
  ],
  rain: [
    cat('0.5-1"', 0.5, 1, 'in', '#86efac'),
    cat('1-2"', 1, 2, 'in', '#22c55e'),
    cat('2-4"', 2, 4, 'in', '#eab308'),
    cat('4" or more', 4, null, 'in', '#dc2626', { name: '4"+' }),
  ],
  flood: [
    cat('Low risk', 1, null, 'level', '#86efac'),
    cat('Elevated risk', 2, null, 'level', '#facc15'),
    cat('High risk', 3, null, 'level', '#f97316'),
    cat('Very high risk', 4, null, 'level', '#dc2626'),
  ],
  temps: [
    cat('Below 20°', null, 20, '°F', '#7c3aed', { fillOpacity: 0.45 }),
    cat('20s', 20, 30, '°F', '#3b82f6', { fillOpacity: 0.45 }),
    cat('30s', 30, 40, '°F', '#22d3ee', { fillOpacity: 0.45 }),
    cat('40s', 40, 50, '°F', '#34d399', { fillOpacity: 0.45 }),
    cat('50s', 50, 60, '°F', '#a3e635', { fillOpacity: 0.45 }),
    cat('60s', 60, 70, '°F', '#facc15', { fillOpacity: 0.45 }),
    cat('70s', 70, 80, '°F', '#fb923c', { fillOpacity: 0.45 }),
    cat('80s and up', 80, null, '°F', '#ef4444', { fillOpacity: 0.45 }),
  ],
  timing: [
    cat('Noon-3 PM', 720, 900, 'time', '#a78bfa'),
    cat('3-6 PM', 900, 1080, 'time', '#f472b6'),
    cat('6-9 PM', 1080, 1260, 'time', '#fb923c'),
    cat('9 PM-midnight', 1260, 1440, 'time', '#facc15'),
  ],
  ptype: [
    cat('Rain', null, null, 'type', '#22c55e'),
    cat('Mix', null, null, 'type', '#f472b6'),
    cat('Sleet', null, null, 'type', '#fb923c'),
    cat('Freezing rain', null, null, 'type', '#e11d48'),
    cat('Snow', null, null, 'type', '#60a5fa'),
  ],
  none: [],
};

// A fresh copy of a preset with ids and draw order.
export const presetCategories = (key) => (PRESETS[key] || []).map((c, i) => ({ ...c, id: newCatId(), order: i }));

export const UNITS = [
  ['in', 'inches'],
  ['cm', 'centimeters'],
  ['mm', 'millimeters'],
  ['%', 'percent'],
  ['°F', '°F'],
  ['°C', '°C'],
  ['mph', 'mph'],
  ['kt', 'knots'],
  ['time', 'time of day'],
  ['level', 'level'],
  ['type', 'type (no value)'],
  ['', 'none'],
];

// "1-3 in", "30% or more", "3-6 PM"; '' when there's no value.
export function rangeText(c) {
  const has = (v) => v != null && v !== '' && Number.isFinite(Number(v));
  const u = c.units;
  if (u === 'type' || (!has(c.min) && !has(c.max))) return '';
  const f = (v) => (u === 'time' ? clock(Number(v)) : `${Number(v)}`);
  const unit = u === 'time' || u === 'level' ? '' : u === '%' || u.startsWith('°') ? u : ` ${u}`;
  if (u === 'level') return has(c.min) ? `Level ${c.min}` : '';
  if (has(c.min) && has(c.max)) return `${f(c.min)}-${f(c.max)}${unit}`.trim();
  if (has(c.min)) return `${f(c.min)}${unit} or more`.trim();
  return `Under ${f(c.max)}${unit}`.trim();
}
// Minutes after midnight -> "3 PM", "9:30 PM", "midnight".
export function clock(min) {
  const m = ((Math.round(min) % 1440) + 1440) % 1440;
  if (m === 0) return 'midnight';
  if (m === 720) return 'noon';
  const h = Math.floor(m / 60);
  const mm = m % 60;
  return `${((h + 11) % 12) + 1}${mm ? `:${String(mm).padStart(2, '0')}` : ''} ${h < 12 ? 'AM' : 'PM'}`;
}

const COLOR = /^#[0-9a-f]{6}$/i;
export const isColor = (c) => typeof c === 'string' && COLOR.test(c);

// Problems with the category list: { errors: [text], warnings: [text], byId: { id: [text] } }.
// Errors block saving a finished forecast; warnings are shown.
export function checkCategories(cats) {
  const errors = [];
  const warnings = [];
  const byId = {};
  const add = (c, list, text) => {
    list.push(`${c.label || c.name || 'A category'}: ${text}`);
    (byId[c.id] ||= []).push(text);
  };
  const num = (v) => (v == null || v === '' ? null : Number(v));
  for (const c of cats) {
    const min = num(c.min);
    const max = num(c.max);
    if (!String(c.label || '').trim()) add(c, errors, 'needs a label for the legend.');
    if (!isColor(c.color)) add(c, errors, 'needs a color.');
    if ((min != null && !Number.isFinite(min)) || (max != null && !Number.isFinite(max))) add(c, errors, 'its value has to be a number.');
    else if (c.units === 'time') {
      if ((min != null && (min < 0 || min > 1440)) || (max != null && (max < 0 || max > 2880))) add(c, errors, 'times must be within the day.');
    } else if (min != null && max != null && min >= max) add(c, errors, 'the low end must be less than the high end.');
    if (c.units === '%') {
      if ((min != null && (min < 0 || min > 100)) || (max != null && (max < 0 || max > 100))) add(c, errors, 'a chance must be between 0 and 100%.');
    }
    if (['in', 'cm', 'mm', 'mph', 'kt'].includes(c.units) && ((min != null && min < 0) || (max != null && max < 0))) add(c, errors, "an amount can't be negative.");
  }
  // Ranges that overlap (two categories claiming the same values).
  const ranged = cats.filter((c) => c.units !== 'type' && c.units !== 'level' && c.units !== 'time' && num(c.min) != null && num(c.max) != null);
  for (let i = 0; i < ranged.length; i++)
    for (let j = i + 1; j < ranged.length; j++) {
      const a = ranged[i];
      const b = ranged[j];
      if (a.units === b.units && num(a.min) < num(b.max) && num(b.min) < num(a.max)) add(a, warnings, `its range overlaps "${b.label}".`);
    }
  const labels = new Map();
  for (const c of cats) {
    const k = String(c.label || '').trim().toLowerCase();
    if (!k) continue;
    if (labels.has(k)) add(c, errors, 'another category has the same label, so the legend would be ambiguous.');
    labels.set(k, c.id);
  }
  return { errors, warnings, byId };
}

// The categories in drawing order (lowest first).
export const byOrder = (cats) => cats.slice().sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
// Re-numbers order after a move.
export const renumber = (cats) => cats.map((c, i) => ({ ...c, order: i }));
