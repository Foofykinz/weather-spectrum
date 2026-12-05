// Starting compositions for statistics graphics: ten templates, each an
// ordinary composition (statistics elements, words in a preset's roles, the
// Data sources credit, your brand) laid out for the shape it's made in. Every
// piece stays editable; the template only places them.
//
// statsComposition(id, { w, h, theme, year, state, from, to, logo }) -> { elements, background }
// Template settings (the preset, the year, a state, an event's dates) are kept
// with the composition (doc.statsTemplate) so a change rebuilds it.
//
// No DOM: tested in Node (scripts/test-stats.mjs).

import { newElement, newComposition, SIZES } from '../composition/document.js';
import { THEMES, themeStyle, themeText } from './themes.js';
import { statDefaults, FINAL_YEAR } from './defaults.js';
import { statLegend } from './elements.js';
import { STATE_NAMES } from './catalog.js';
import { madeOf } from './relayout.js';

export const STAT_TEMPLATES = [
  { id: 'sStrongest', label: 'Strongest tornado in each state', blurb: 'A map of the highest rating in every state', needs: ['year'] },
  { id: 'sHail', label: 'Largest hail in each state', blurb: 'A map of the biggest hailstone in every state', needs: ['year'] },
  { id: 'sMonths', label: 'Tornadoes by month', blurb: 'Each month of a year, by rating', needs: ['year'] },
  { id: 'sYoy', label: 'This year vs last year', blurb: 'Month by month, with the change', needs: ['year'] },
  { id: 'sStates', label: 'Most active states', blurb: 'The top 10 states in a year', needs: ['year'] },
  { id: 'sAnnual', label: 'Annual summary', blurb: 'The year in six numbers', needs: ['year'] },
  { id: 'sIntensity', label: 'How strong were they?', blurb: 'Tornadoes by rating, as shares', needs: ['year'] },
  { id: 'sState', label: 'State profile', blurb: "One state's tornadoes: when, where, how many", needs: ['state'] },
  { id: 'sEvent', label: 'Event recap', blurb: 'An outbreak or storm day, by the numbers', needs: ['dates'] },
  { id: 'sBlank', label: 'Blank statistics graphic', blurb: 'Your own charts, maps and cards from the records', needs: [] },
];
export const isStatTemplate = (id) => STAT_TEMPLATES.some((t) => t.id === id);
// The templates that can show a preliminary year (tornadoes only, nothing compared with final years).
export const PRELIM_TEMPLATES = ['sStrongest', 'sMonths', 'sStates', 'sIntensity'];
// An event to start from: the April 2011 outbreak (its records are final).
export const DEFAULT_EVENT = { from: '2011-04-25', to: '2011-04-28', name: 'The April 2011 outbreak' };
export const DEFAULT_STATE = 'OK';

const dateWords = (from, to) => {
  const f = new Date(`${from}T12:00:00Z`);
  const t = new Date(`${to}T12:00:00Z`);
  const md = (d, y) => d.toLocaleDateString('en-US', { timeZone: 'UTC', month: 'long', day: 'numeric', ...(y ? { year: 'numeric' } : {}) });
  if (from === to) return md(f, true);
  if (f.getUTCFullYear() === t.getUTCFullYear() && f.getUTCMonth() === t.getUTCMonth()) return `${md(f)}-${t.getUTCDate()}, ${t.getUTCFullYear()}`;
  return `${md(f, f.getUTCFullYear() !== t.getUTCFullYear())} to ${md(t, true)}`;
};

export function statsComposition(id, { w = 1080, h = 1350, theme = 'broadcast', year = FINAL_YEAR, state = DEFAULT_STATE, from = DEFAULT_EVENT.from, to = DEFAULT_EVENT.to, logo = false } = {}) {
  const t = THEMES[theme] || THEMES.broadcast;
  // Sizes follow the shorter side (a wide shape has the height of a square one).
  const u = Math.min(w, h) / 1080;
  const landscape = w / h > 1.25;
  const tall = h / w > 1.5;
  const pad = 56 * u;
  const els = [];
  const T = (text, box, role, style = {}) => {
    const s = themeText(theme, role);
    const e = newElement('text', { name: { kicker: 'Kicker', title: 'Title', sub: 'Second line' }[role] || 'Text', statRole: role, text, box, style: { font: s.font, weight: s.weight, color: s.color, case: s.case, letterSpacing: s.letterSpacing * u, shadow: s.shadow, align: 'left', valign: 'top', padding: 0, fit: 'shrink', lineHeight: 1.08, fill: null, ...style } });
    els.push(e);
    return e;
  };
  const S = (type, props) => {
    const d = statDefaults(type, theme);
    const e = newElement(type, { ...d, ...props, data: { ...d.data, ...(props.data || {}) }, style: { ...themeStyle(theme, type), ...(props.style || {}) } });
    els.push(e);
    return e;
  };
  const live = (q, qy = null) => ({ q, qy, mode: 'live', pinned: null });
  const Y = { from: `${year}-01-01`, to: `${year}-12-31` };
  // A year after the final records: preliminary (NWS damage surveys so far), and said so at the top.
  const yr = year > FINAL_YEAR ? `${year} so far (preliminary)` : `${year}`;

  // ---- the header: kicker, title, second line
  const header = (kicker, title, sub) => {
    let y = pad;
    if (kicker) {
      T(kicker, { x: pad, y, w: w - pad * 2, h: 34 * u }, 'kicker', { size: 26 * u });
      y += 46 * u;
    }
    const titlePx = (tall ? 84 : landscape ? 76 : 72) * u;
    T(title, { x: pad, y, w: w - pad * 2, h: titlePx * 1.15 }, 'title', { size: titlePx });
    y += titlePx * 1.2;
    if (sub) {
      T(sub, { x: pad, y: y + 4 * u, w: w - pad * 2, h: 40 * u }, 'sub', { size: 30 * u });
      y += 52 * u;
    }
    return y + 22 * u;
  };
  // ---- the footer: your brand and the required Data sources credit
  const footH = 112 * u;
  const footer = () => {
    const y = h - footH;
    if (logo) els.push(newElement('image', { name: 'Your logo', asset: 'brand:logo', box: { x: pad, y: y + 6 * u, w: 220 * u, h: 52 * u }, style: { fit: 'contain', focus: [0, 0.5], radius: 0, stroke: null, strokeW: 0, shadow: false } }));
    else T('', { x: pad, y: y + 10 * u, w: 520 * u, h: 40 * u }, 'brand', { size: 28 * u, weight: 800, color: t.text });
    if (!logo) Object.assign(els[els.length - 1], { name: 'Your name', source: { brand: 'name' }, text: '' });
    els.push(
      newElement('credit', {
        name: 'Data sources',
        statRole: 'credit',
        source: { data: true },
        box: { x: pad, y: y + 62 * u, w: w - pad * 2, h: 36 * u },
        style: { size: 19 * u, weight: 500, color: t.faint, fill: null, align: 'left', padding: 0, fit: 'shrink', radius: 0, font: t.body },
      })
    );
  };
  // The area between header and footer.
  const area = (top) => ({ x: pad * 0.6, y: top, w: w - pad * 1.2, h: h - footH - top - 12 * u });
  const split = (a, n, gap = 24 * u, across = landscape) =>
    Array.from({ length: n }, (_, i) =>
      across ? { x: a.x + i * ((a.w - gap * (n - 1)) / n + gap), y: a.y, w: (a.w - gap * (n - 1)) / n, h: a.h } : { x: a.x, y: a.y + i * ((a.h - gap * (n - 1)) / n + gap), w: a.w, h: (a.h - gap * (n - 1)) / n }
    );
  // A map with its legend under it (and room for cards beside or below, when asked).
  const mapWithLegend = (a, q, smap = {}, name = 'Map') => {
    const legendH = 104 * u;
    const map = S('statmap', { name, box: { x: a.x, y: a.y, w: a.w, h: a.h - legendH - 8 * u }, data: live(q), smap: { level: q.group === 'county' ? 'county' : 'state', labels: q.group === 'county' ? 'none' : 'both', classes: { method: 'auto', n: 5 }, insets: !q.states, ...smap }, style: { padding: 0 } });
    els.push(statLegend(map, { x: a.x + 16 * u, y: a.y + a.h - legendH, w: a.w - 32 * u, h: legendH }, theme));
    return map;
  };
  const card = (box, q, kind, label, extra = {}) => S('stat', { name: label, box, data: live(q), card: { kind, ...(extra.card || {}) }, label, sub: extra.sub ?? 'auto', note: 'off', style: { padding: 28 * u, valueSize: (extra.valueSize || 96) * u, subSize: 22 * u, eyebrowSize: 20 * u, ...(extra.style || {}) } });

  switch (id) {
    case 'sStrongest':
    case 'sHail': {
      const hail = id === 'sHail';
      const top = header(`${hail ? year : yr} · By state`, hail ? 'Largest hail in every state' : 'Strongest tornado in every state', hail ? 'The biggest hailstone reported in each state' : 'The highest rating of any tornado that touched each state');
      const a = area(top);
      // The same pieces in every shape: two cards beside the map (wide) or under it.
      const cardsH = landscape ? 0 : (h >= w * 1.2 ? 190 : 160) * u;
      const sideW = landscape ? Math.min(560 * u, a.w * 0.32) : 0;
      const mapA = { x: a.x, y: a.y, w: a.w - (sideW ? sideW + 24 * u : 0), h: a.h - (cardsH ? cardsH + 20 * u : 0) };
      mapWithLegend(mapA, hail ? { hazard: 'hail', measure: 'max', group: 'state', ...Y } : { hazard: 'tornado', measure: 'max', group: 'state', ...Y }, {}, hail ? 'Hail map' : 'Tornado map');
      const cards = sideW ? split({ x: a.x + a.w - sideW, y: a.y, w: sideW, h: a.h }, 2, 24 * u, false) : cardsH ? split({ x: a.x, y: a.y + a.h - cardsH, w: a.w, h: cardsH }, 2, 24 * u, true) : [];
      if (cards.length) {
        if (hail) {
          card(cards[0], { hazard: 'hail', measure: 'max', ...Y }, 'record', `Largest hailstone, ${year}`, { valueSize: 72, sub: 'off' });
          card(cards[1], { hazard: 'hail', min: 2, ...Y }, 'number', '2 inches or larger', { valueSize: 72, sub: 'off' });
        } else {
          card(cards[0], { hazard: 'tornado', ...Y }, 'number', `Tornadoes in ${year}`, { valueSize: 72, sub: 'off' });
          card(cards[1], { hazard: 'tornado', min: 3, ...Y }, 'number', 'EF3 or stronger', { valueSize: 72, sub: 'off' });
        }
      }
      break;
    }
    case 'sMonths': {
      const top = header(`${yr} · United States`, 'Tornadoes by month', 'Each month, by rating');
      S('chart', { name: 'Tornadoes by month', box: area(top), chart: { kind: 'stacked' }, data: live({ hazard: 'tornado', group: 'month', split: 'class', ...Y }), style: { padding: 28 * u } });
      break;
    }
    case 'sYoy': {
      const top = header('Tornadoes · United States', `${year} vs ${year - 1}`, 'Month by month');
      const a = area(top);
      const cardH = landscape ? 0 : 240 * u;
      const sideW = landscape ? Math.min(520 * u, a.w * 0.3) : 0;
      S('chart', { name: 'Year over year', box: { x: a.x, y: a.y, w: a.w - (sideW ? sideW + 24 * u : 0), h: a.h - (cardH ? cardH + 20 * u : 0) }, chart: { kind: 'yoy' }, data: live({ hazard: 'tornado', group: 'month', ...Y, compare: { kind: 'prev' } }), style: { padding: 28 * u } });
      card(sideW ? { x: a.x + a.w - sideW, y: a.y, w: sideW, h: Math.min(a.h, 360 * u) } : { x: a.x, y: a.y + a.h - cardH, w: a.w, h: cardH }, { hazard: 'tornado', ...Y, compare: { kind: 'prev' } }, 'compare', `Tornadoes, ${year} and ${year - 1}`, { valueSize: 84 });
      break;
    }
    case 'sStates': {
      const top = header(`${yr} · United States`, 'Most tornado-active states', 'Tornadoes in each state (a tornado counts in every state it touched)');
      S('chart', { name: 'Top 10 states', box: area(top), chart: { kind: 'bar' }, data: live({ hazard: 'tornado', group: 'state', ...Y, limit: 10 }), style: { padding: 28 * u } });
      break;
    }
    case 'sAnnual': {
      const top = header('United States', `${year} in numbers`, 'Severe weather from the storm records');
      const a = area(top);
      const cols = landscape ? 3 : 2;
      const rows = 3 * 2 / cols;
      const gap = 22 * u;
      const cw = (a.w - gap * (cols - 1)) / cols;
      const ch = (a.h - gap * (rows - 1)) / rows;
      const at = (i) => ({ x: a.x + (i % cols) * (cw + gap), y: a.y + Math.floor(i / cols) * (ch + gap), w: cw, h: ch });
      const v = Math.min(140, (ch / u) * 0.42);
      card(at(0), { hazard: 'tornado', ...Y, compare: { kind: 'avg', from: year - 30, to: year - 1 } }, 'number', 'Tornadoes', { valueSize: v, sub: 'off' });
      card(at(1), { hazard: 'tornado', min: 3, ...Y, compare: { kind: 'avg', from: year - 30, to: year - 1 } }, 'number', 'EF3 or stronger', { valueSize: v, sub: 'off' });
      card(at(2), { hazard: 'tornado', measure: 'maxLen', ...Y }, 'record', 'Longest tornado track', { valueSize: v * 0.8, sub: 'off' });
      card(at(3), { hazard: 'hail', measure: 'max', ...Y }, 'record', 'Largest hailstone', { valueSize: v * 0.8, sub: 'off' });
      card(at(4), { hazard: 'wind', measure: 'max', ...Y }, 'record', 'Highest measured gust', { valueSize: v * 0.8, sub: 'off' });
      card(at(5), { hazard: 'tornado', measure: 'fat', ...Y, compare: { kind: 'avg', from: year - 30, to: year - 1 } }, 'number', 'Tornado deaths', { valueSize: v, sub: 'off' });
      break;
    }
    case 'sIntensity': {
      const top = header(`${yr} · United States`, `How strong were ${year}'s tornadoes?`, 'Share of tornadoes by Enhanced Fujita rating');
      const a = area(top);
      const cardH = landscape ? 0 : 190 * u;
      const sideW = landscape ? Math.min(520 * u, a.w * 0.3) : 0;
      S('chart', { name: 'By rating', box: { x: a.x, y: a.y, w: a.w - (sideW ? sideW + 24 * u : 0), h: a.h - (cardH ? cardH + 20 * u : 0) }, chart: { kind: 'donut' }, data: live({ hazard: 'tornado', group: 'class', ...Y }), style: { padding: 28 * u } });
      card(sideW ? { x: a.x + a.w - sideW, y: a.y, w: sideW, h: Math.min(a.h, 300 * u) } : { x: a.x, y: a.y + a.h - cardH, w: a.w, h: cardH }, { hazard: 'tornado', min: 3, ...Y, compare: { kind: 'avg', from: year - 30, to: year - 1 } }, 'number', 'EF3 or stronger', { valueSize: 80, sub: 'off' });
      break;
    }
    case 'sState': {
      const name = STATE_NAMES[state] || state;
      const span = { from: `${year - 29}-01-01`, to: `${year}-12-31` };
      const top = header(`${year - 29}-${year}`, `${name} tornadoes`, 'Thirty years of the storm records');
      const a = area(top);
      const gap = 22 * u;
      const cardsH = 230 * u;
      const cards = split({ x: a.x, y: a.y, w: a.w, h: cardsH }, 3, gap, true);
      card(cards[0], { hazard: 'tornado', measure: 'perYear', states: [state], ...span }, 'number', 'A year, on average', { valueSize: 72, sub: 'off' });
      card(cards[1], { hazard: 'tornado', states: [state], ...Y, compare: { kind: 'avg', from: year - 30, to: year - 1 } }, 'number', `In ${year}`, { valueSize: 72, sub: 'off' });
      card(cards[2], { hazard: 'tornado', measure: 'max', states: [state], ...span }, 'record', 'Strongest', { valueSize: 72, sub: 'off' });
      const rest = { x: a.x, y: a.y + cardsH + gap, w: a.w, h: a.h - cardsH - gap };
      // The map gets the larger share (its legend sits inside its part).
      const across = landscape || w / h > 0.95;
      const mapShare = across ? 0.55 : w / h > 0.7 ? 0.52 : 0.6;
      const m = across ? { ...rest, w: (rest.w - gap) * mapShare } : { ...rest, h: (rest.h - gap) * mapShare };
      const c = across ? { ...rest, x: rest.x + m.w + gap, w: rest.w - m.w - gap } : { ...rest, y: rest.y + m.h + gap, h: rest.h - m.h - gap };
      mapWithLegend(m, { hazard: 'tornado', group: 'county', states: [state], ...span }, { labels: 'none' }, 'Counties');
      S('chart', { name: 'By month', box: c, title: 'Average a month', chart: { kind: 'column' }, data: live({ hazard: 'tornado', measure: 'perYear', group: 'month', states: [state], ...span, sort: 'key' }), style: { padding: 24 * u, titleSize: 30 * u } });
      break;
    }
    case 'sEvent': {
      const span = { from, to };
      const top = header(dateWords(from, to), 'Outbreak by the numbers', 'Tornadoes by state, from the storm records');
      const a = area(top);
      const gap = 22 * u;
      const sideW = landscape ? Math.min(560 * u, a.w * 0.32) : 0;
      const cardsH = landscape ? 0 : 200 * u;
      mapWithLegend({ x: a.x, y: a.y, w: a.w - (sideW ? sideW + gap : 0), h: a.h - (cardsH ? cardsH + gap : 0) }, { hazard: 'tornado', group: 'state', ...span }, {}, 'Tornadoes by state');
      const boxes = sideW ? split({ x: a.x + a.w - sideW, y: a.y, w: sideW, h: a.h }, 3, gap, false) : split({ x: a.x, y: a.y + a.h - cardsH, w: a.w, h: cardsH }, 3, gap, true);
      card(boxes[0], { hazard: 'tornado', ...span }, 'number', 'Tornadoes', { valueSize: 72, sub: 'off' });
      card(boxes[1], { hazard: 'tornado', min: 4, ...span }, 'number', 'EF4 or EF5', { valueSize: 72, sub: 'off' });
      card(boxes[2], { hazard: 'tornado', measure: 'fat', ...span }, 'number', 'Deaths', { valueSize: 72, sub: 'off' });
      break;
    }
    case 'sBlank':
    default:
      header('Your kicker', 'Your headline', 'A second line');
  }
  footer();
  return { elements: els, background: JSON.parse(JSON.stringify(t.bg)) };
}

// A whole statistics composition: laid out in the shape it's made in, and in
// each other shape as that shape's own layout (the same pieces, placed for
// it), so switching shapes never just scales a layout.
// -> a composition document (with its template element hidden: the composition is the piece)
export const STAT_SHAPES = ['4x5', '1x1', '9x16', '16x9'];
export function statsDocument(id, params = {}, format = '4x5') {
  const [w, h] = SIZES[format] || SIZES['4x5'];
  const main = statsComposition(id, { ...params, w, h });
  const doc = newComposition({ format, kind: 'graphic' });
  const tpl = newElement('template', { id: 'template', name: 'Template', locked: true, hidden: true, box: { x: 0, y: 0, w, h } });
  const variants = {};
  for (const f of STAT_SHAPES) {
    if (f === format) continue;
    const [fw, fh] = SIZES[f];
    const other = statsComposition(id, { ...params, w: fw, h: fh });
    if (other.elements.length !== main.elements.length || other.elements.some((e, i) => e.type !== main.elements[i].type)) continue; // (a shape that can't hold the same pieces: mapped instead)
    // Sizes in styles follow the shorter side in every shape (k: 1 against this one's).
    variants[f] = { size: [fw, fh], k: Math.min(fw, fh) / Math.min(w, h), boxes: Object.fromEntries(main.elements.map((e, i) => [e.id, other.elements[i].box])) };
  }
  // ids: the layout's own elements (they go when the template is left); made and
  // background: as laid out, so laying it out again keeps what you changed (relayout.js).
  const out = { ...doc, canvas: { ...doc.canvas, background: main.background }, variants, statsTemplate: { id, ...params, ids: main.elements.map((e) => e.id) }, elements: [tpl, ...main.elements] };
  out.statsTemplate.made = madeOf(out);
  out.statsTemplate.background = main.background;
  return out;
}
