// Statistics in a composition: the three element types (chart, statmap,
// stat), the pieces the element library adds, design presets applied to a
// whole piece, kept ("pinned") values, the statistics part of the Data
// sources credit, what keeps a piece from being saved, and a record's where
// and when.
//
// An element's statistic is its query (query.js), in el.data:
//   data: { q, qy (scatter: the second measure, merged over q), mode: 'live' | 'pinned',
//           pinned: { version, at, result, second } (the values kept, with the data version) }
// Live values follow the records the site has now; a pinned element shows
// exactly what it showed when kept, with its data version in the credit.
//
// No DOM: tested in Node (scripts/test-stats.mjs).

import { newElement } from '../composition/document.js';
import { FINAL_YEAR, statDefaults } from './defaults.js';
import { THEMES, themeStyle, themeText } from './themes.js';
import { STATE_NAMES, MONTH_NAMES } from './catalog.js';

export const STAT_TYPES = new Set(['chart', 'statmap', 'stat']);
export const isStat = (el) => !!el && STAT_TYPES.has(el.type);
export const isStatLegend = (el) => el?.type === 'legend' && !!el.source?.stat;
export { FINAL_YEAR, statDefaults } from './defaults.js';
const yearQ = (y) => ({ from: `${y}-01-01`, to: `${y}-12-31` });

// A statistics map's legend: required (it's how the colors are read), bound to its map.
export const statLegend = (map, box, theme = 'broadcast') => newElement('legend', { name: `${map.name || 'Map'} legend`, source: { map: map.id, stat: true }, box, style: themeStyle(theme, 'legend') });

// ---- the element library's statistics pieces
export const STAT_PRESETS = [
  { id: 'statMap', label: 'Map by state', blurb: 'Strongest tornado in each state, with its legend' },
  { id: 'statCountyMap', label: 'Map by county', blurb: 'Hail reports per county over ten years' },
  { id: 'statOneState', label: 'A state, county by county', blurb: 'Pick the state and the data: warnings, reports, surveys, an outlook or your own' },
  { id: 'statCountyTable', label: "A map's county table", blurb: 'Its counties ranked, from the same data', needs: 'statmap' },
  { id: 'statCountyBanner', label: "A map's count banner", blurb: 'One line: "Preliminary: 2 EF2 · 4 EF1"', needs: 'statmap' },
  { id: 'statCountyCard', label: "A map's findings card", blurb: 'Its total, with where and when', needs: 'statmap' },
  { id: 'statColumns', label: 'Column chart', blurb: 'Tornadoes each month, by rating' },
  { id: 'statLine', label: 'Line chart', blurb: 'Tornadoes each year since 1950' },
  { id: 'statBars', label: 'Bar chart', blurb: 'Most active states, yearly average' },
  { id: 'statYoy', label: 'Year over year', blurb: 'This year and last, month by month' },
  { id: 'statDonut', label: 'Donut', blurb: 'Share of tornadoes by rating' },
  { id: 'statHistogram', label: 'Histogram', blurb: 'Hail reports by size' },
  { id: 'statNumber', label: 'Big number', blurb: 'A total, against the long-term average' },
  { id: 'statCompare', label: 'Comparison', blurb: 'This year against last year' },
  { id: 'statRecord', label: 'Record', blurb: 'The largest hailstone, with where and when' },
  { id: 'statRanking', label: 'Top 10', blurb: 'States ranked, with bars' },
  { id: 'statTable', label: 'Table', blurb: 'A ranked table of values' },
  { id: 'statBreakdown', label: 'Intensity breakdown', blurb: 'Tornadoes by rating, as shares' },
].map((p) => ({ ...p, group: 'Statistics' }));

// presetElements for the statistics pieces: sized for the canvas, in a preset's look.
// map: for a map's parts (statCountyTable, statCountyBanner, statCountyCard), the statistics map they
// show the data of (data.from); without one (the library's picture) they show a county statistic of their own.
export function statPresetElements(id, { w = 1080, h = 1350, theme = 'broadcast', year = FINAL_YEAR, map: host = null } = {}) {
  const u = w / 1080;
  const S = (type, props) => {
    const d = statDefaults(type, theme);
    return newElement(type, { ...d, ...props, data: { ...d.data, ...(props.data || {}) }, style: { ...d.style, ...(props.style || {}) } });
  };
  // Centered, and never past the canvas (a wide shape is short: the piece shrinks evenly to fit).
  const centered = (bw0, bh0) => {
    const f = Math.min(1, (w - 48 * u) / bw0, (h - 96 * u) / bh0);
    const bw = Math.round(bw0 * f);
    const bh = Math.round(bh0 * f);
    return { x: Math.round(w / 2 - bw / 2), y: Math.round(h / 2 - bh / 2), w: bw, h: bh };
  };
  const full = (aspect) => {
    const bw = w - 48 * u;
    const bh = Math.min(h - 160 * u, bw * aspect);
    return centered(bw, bh);
  };
  const Y = yearQ(year);
  const live = (q, qy = null) => ({ q, qy, mode: 'live', pinned: null });
  switch (id) {
    case 'statMap':
    case 'statCountyMap': {
      const county = id === 'statCountyMap';
      const legendH = 110 * u;
      const mb = full(0.74);
      mb.h = Math.min(mb.h, h - 160 * u - legendH);
      mb.y = Math.round((h - mb.h - legendH - 16 * u) / 2);
      const map = S('statmap', {
        name: county ? 'County map' : 'State map',
        box: mb,
        data: live(county ? { hazard: 'hail', group: 'county', from: `${year - 9}-01-01`, to: `${year}-12-31` } : { hazard: 'tornado', measure: 'max', group: 'state', ...Y }),
        smap: { level: county ? 'county' : 'state', labels: county ? 'none' : 'both', classes: { method: 'auto', n: 5 }, insets: true },
      });
      return [map, statLegend(map, { x: mb.x + 24 * u, y: mb.y + mb.h + 16 * u, w: mb.w - 48 * u, h: legendH }, theme)];
    }
    case 'statOneState': {
      // Oklahoma's counties by default (any state can be picked): tornadoes over ten years from the
      // records, until you choose other data on the map.
      const legendH = 110 * u;
      const mb = full(0.6);
      mb.h = Math.min(mb.h, h - 160 * u - legendH);
      mb.y = Math.round((h - mb.h - legendH - 16 * u) / 2);
      const map = S('statmap', {
        name: 'State map',
        box: mb,
        data: live({ hazard: 'tornado', group: 'county', states: ['OK'], from: `${year - 9}-01-01`, to: `${year}-12-31` }),
        smap: { level: 'county', labels: 'none', classes: { method: 'auto', n: 5 }, insets: false },
      });
      return [map, statLegend(map, { x: mb.x + 24 * u, y: mb.y + mb.h + 16 * u, w: mb.w - 48 * u, h: legendH }, theme)];
    }
    case 'statCountyTable':
    case 'statCountyBanner':
    case 'statCountyCard': {
      const data = host ? { from: host.id } : live({ hazard: 'tornado', group: 'county', states: ['OK'], from: `${year - 9}-01-01`, to: `${year}-12-31`, limit: 8 });
      if (id === 'statCountyTable') return [S('stat', { name: 'County table', box: centered(640 * u, 620 * u), label: 'By county', card: { kind: 'table', rank: 8 }, data })];
      if (id === 'statCountyBanner') return [S('stat', { name: 'Count banner', box: centered(960 * u, 96 * u), label: '', card: { kind: 'tally' }, data, style: { padding: 24 } })];
      return [S('stat', { name: 'Findings card', box: centered(520 * u, 300 * u), card: { kind: 'number' }, data })];
    }
    case 'statColumns':
      return [S('chart', { name: 'Column chart', box: full(0.95), title: `Tornadoes by month, ${year}`, subtitle: 'United States, by rating', chart: { kind: 'stacked' }, data: live({ hazard: 'tornado', group: 'month', split: 'class', ...Y }) })];
    case 'statLine':
      return [S('chart', { name: 'Line chart', box: full(0.95), title: 'Tornadoes each year', subtitle: `United States, 1950-${year}`, chart: { kind: 'area' }, data: live({ hazard: 'tornado', group: 'year', from: '1950-01-01', to: `${year}-12-31` }) })];
    case 'statBars':
      return [S('chart', { name: 'Bar chart', box: full(0.95), title: 'Most tornado-active states', subtitle: `Average a year, ${year - 29}-${year}`, chart: { kind: 'bar' }, data: live({ hazard: 'tornado', measure: 'perYear', group: 'state', from: `${year - 29}-01-01`, to: `${year}-12-31`, limit: 10 }) })];
    case 'statYoy':
      return [S('chart', { name: 'Year over year', box: full(0.95), title: `${year} vs ${year - 1}`, subtitle: 'Tornadoes each month, United States', chart: { kind: 'yoy' }, data: live({ hazard: 'tornado', group: 'month', ...Y, compare: { kind: 'prev' } }) })];
    case 'statDonut':
      return [S('chart', { name: 'Donut', box: full(1.0), title: `How strong were ${year}'s tornadoes?`, subtitle: 'Share by rating, United States', chart: { kind: 'donut' }, data: live({ hazard: 'tornado', group: 'class', ...Y }) })];
    case 'statHistogram':
      return [S('chart', { name: 'Histogram', box: full(0.95), title: `Hail sizes reported in ${year}`, subtitle: 'Reports by size, United States', chart: { kind: 'histogram' }, data: live({ hazard: 'hail', group: 'class', ...Y }) })];
    case 'statNumber':
      return [S('stat', { name: 'Big number', box: centered(480 * u, 300 * u), label: `Tornadoes in ${year}`, card: { kind: 'number' }, data: live({ hazard: 'tornado', ...Y, compare: { kind: 'avg', from: year - 30, to: year - 1 } }) })];
    case 'statCompare':
      return [S('stat', { name: 'Comparison', box: centered(900 * u, 320 * u), label: `Tornadoes: ${year} and ${year - 1}`, card: { kind: 'compare' }, data: live({ hazard: 'tornado', ...Y, compare: { kind: 'prev' } }) })];
    case 'statRecord':
      return [S('stat', { name: 'Record', box: centered(560 * u, 380 * u), label: `Largest hailstone, ${year}`, card: { kind: 'record' }, data: live({ hazard: 'hail', measure: 'max', ...Y }) })];
    case 'statRanking':
      return [S('stat', { name: 'Top 10', box: centered(900 * u, 860 * u), label: `Most tornadoes, ${year}`, card: { kind: 'ranking', rank: 10 }, data: live({ hazard: 'tornado', group: 'state', ...Y, limit: 10 }) })];
    case 'statTable':
      return [S('stat', { name: 'Table', box: centered(900 * u, 760 * u), label: `Largest hail by state, ${year}`, card: { kind: 'table', rank: 10 }, data: live({ hazard: 'hail', measure: 'max', group: 'state', ...Y, limit: 10 }) })];
    case 'statBreakdown':
      return [S('stat', { name: 'Intensity breakdown', box: centered(960 * u, 240 * u), label: 'By rating', card: { kind: 'breakdown' }, data: live({ hazard: 'tornado', group: 'class', ...Y }) })];
    default:
      return null;
  }
}

// ---- a design preset over a whole piece: the statistics elements, their
// legends, text made in a preset's roles, and (asked for) the background.
// -> { patches: [[id, patch]], background }
export function themePatches(doc, themeId, { background = true } = {}) {
  const t = THEMES[themeId];
  if (!t) return { patches: [], background: null };
  const patches = [];
  // Sizes, padding and the like stay as they are: only colors and type change.
  const keep = (st, next) => {
    const out = { ...next };
    for (const k of ['padding', 'titleSize', 'subSize', 'valueSize', 'labelSize', 'axisSize', 'legendSize', 'noteSize', 'eyebrowSize', 'mapLabelSize', 'size', 'layout', 'align']) if (st?.[k] != null) out[k] = st[k];
    return out;
  };
  for (const el of doc.elements) {
    if (isStat(el)) patches.push([el.id, { style: keep(el.style, themeStyle(themeId, el.type)) }]);
    else if (isStatLegend(el)) patches.push([el.id, { style: keep(el.style, themeStyle(themeId, 'legend')) }]);
    else if (el.type === 'text' && el.statRole) {
      const s = themeText(themeId, el.statRole);
      patches.push([el.id, { style: { font: s.font, weight: s.weight, color: s.color, case: s.case, letterSpacing: s.letterSpacing, shadow: s.shadow } }]);
    } else if (el.type === 'credit' && el.source?.data && el.statRole) {
      const s = themeText(themeId, 'credit');
      patches.push([el.id, { style: { font: s.font, color: s.color, fill: null } }]);
    } else if (el.type === 'credit' && el.source?.data) patches.push([el.id, { style: { color: t.mode === 'light' ? t.sub : '#ffffff', fill: t.mode === 'light' ? 'rgba(255,255,255,0.0)' : 'rgba(0,0,0,0.45)' } }]);
  }
  return { patches, background: background ? JSON.parse(JSON.stringify(t.bg)) : null };
}
// The preset the piece's statistics wear now (the first one's), or null.
export const pieceTheme = (doc) => doc.elements.find((e) => isStat(e) && e.style?.theme)?.style.theme || null;

// ---- kept values: what a result holds that drawing and the credit need (no
// references to loaded records; the rows carry their record references).
export function slimResult(r) {
  if (!r) return null;
  const { q, rows, allRows, total, measure, group, tier, records, coverage, provenance, notes, source, classes, paths, counts, totalLabel } = r;
  // (A county source's own parts, county.js: its classes, survey paths and tally, kept too.)
  return JSON.parse(JSON.stringify({ q, rows, allRows: allRows && allRows !== rows ? allRows : undefined, total, measure, group, tier, records, coverage, provenance, notes, source, classes, paths, counts, totalLabel }));
}
export function pinData(data, state, version, at = Date.now()) {
  if (state?.status !== 'ready') return null;
  return { ...data, mode: 'pinned', pinned: { version, at, result: slimResult(state.result), second: slimResult(state.second) } };
}
export const liveData = (data) => ({ ...data, mode: 'live', pinned: null });

// ---- the statistics part of the Data sources credit: each source once, with
// its data version; kept values say so. states: [{ el, state }] of the
// elements shown.
export function statCredit(items) {
  const out = [];
  const seen = new Set();
  for (const { el, state } of items) {
    if (state?.status !== 'ready') continue;
    const p = state.result.provenance;
    // (A part bound to a map is kept or live as its map is: the state says which.)
    const pin = state.pinned || (el.data?.mode === 'pinned' && el.data.pinned);
    const said = p.status === 'preliminary' ? `preliminary and incomplete, as of ${p.updated}` : p.status === 'issued' ? `issued ${p.updated}` : p.status === 'yours' ? 'set by you' : p.status === 'final' && state.result.source ? `read ${p.updated}` : `${p.status}, updated ${p.updated}`;
    const line = p.status === 'yours' ? `Values set by you, not an official product${pin ? ` (kept ${new Date(pin.at).toISOString().slice(0, 10)})` : ''}` : `${p.source} (${said}${pin ? `; values kept ${new Date(pin.at).toISOString().slice(0, 10)}, data version ${pin.version}` : ''})`;
    if (!seen.has(line)) {
      seen.add(line);
      out.push(line);
    }
  }
  return out;
}

// ---- what keeps a piece from being saved. problem(el, state) adds a
// drawing's own refusal (a pie of a maximum, say: chartProblem).
export function statIssues(elements, stateOf, problem = () => null) {
  const out = [];
  for (const e of elements) {
    if (!isStat(e) || e.hidden) continue;
    const s = stateOf(e);
    const name = e.name || (e.type === 'chart' ? 'A chart' : e.type === 'statmap' ? 'A statistics map' : 'A data card');
    if (s.status === 'loading') out.push({ id: e.id, message: `${name} is still loading its records.`, loading: true });
    else if (s.status === 'unavailable') out.push({ id: e.id, message: `${name} can't be shown: ${s.why} Change its statistic or remove it.` });
    else {
      const why = problem(e, s);
      if (why) out.push({ id: e.id, message: `${name}: ${why}` });
    }
  }
  return out;
}

// ---- a record's where and when (for record cards): from its year's records.
const SUFFIX = { LA: ' Parish', AK: '' };
export function countyName(st, fips, names) {
  const n = names?.[`${st}${String(fips).padStart(3, '0')}`];
  if (!n) return null;
  return /(city|City|Borough|Parish|County|Municipio)$/.test(n) ? n : `${n}${SUFFIX[st] ?? ' County'}`;
}
const dateText = (y, mo, dy) => `${MONTH_NAMES[mo - 1]} ${dy}, ${y}`;
// row: the record (agg.js formats); -> { place, date }
export function recordDetails(hazard, year, row, names) {
  if (!row) return null;
  if (hazard === 'tornado') {
    const segs = row[14] || [];
    const states = [...new Set(segs.map((s) => s[0]))];
    let place;
    if (states.length > 1) place = states.length === 2 ? `${STATE_NAMES[states[0]]} and ${STATE_NAMES[states[1]]}` : `${STATE_NAMES[states[0]]} and ${states.length - 1} more states`;
    else {
      const st = states[0];
      const fips = segs.flatMap((s) => s[6] || []).filter((f) => f > 0);
      const first = fips.length ? countyName(st, fips[0], names) : null;
      place = first ? `${first}${fips.length > 1 ? ` and ${fips.length - 1} more` : ''}, ${STATE_NAMES[st] || st}` : STATE_NAMES[st] || st;
    }
    return { place, date: dateText(year, row[0], row[1]) };
  }
  const st = row[2];
  const c = countyName(st, row[3], names);
  return { place: c ? `${c}, ${STATE_NAMES[st] || st}` : STATE_NAMES[st] || st, date: dateText(year, row[0], row[1]) };
}
