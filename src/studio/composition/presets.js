// Ready-made design pieces for the element library: each is ordinary,
// editable elements (grouped when there are several), sized for the canvas
// it's added to and colored with your accent. Words in them are yours to
// type; nothing here is weather data (data-bound pieces come with bindings).
//
// presetElements(id, { w, h, accent }) -> elements (a group first, then its members)
// No DOM: tested in Node (scripts/test-composition.mjs).

import { newElement, newId } from './document.js';
import { selectionBounds, scaleMembers } from './geometry.js';
import { REGIONS } from '../forecast/model.js';
import { STAT_PRESETS, statPresetElements } from '../stats/elements.js';

export const PRESETS = [
  { id: 'headline', group: 'Text', label: 'Headline', blurb: 'Big, bold title' },
  { id: 'subtitle', group: 'Text', label: 'Subtitle', blurb: 'A second line' },
  { id: 'body', group: 'Text', label: 'Body text', blurb: 'A paragraph that wraps' },
  { id: 'rect', group: 'Shapes', label: 'Box', blurb: 'Rectangle with an outline' },
  { id: 'panel', group: 'Shapes', label: 'Panel', blurb: 'Rounded, filled panel' },
  { id: 'ellipse', group: 'Shapes', label: 'Circle', blurb: 'Circle or ellipse' },
  { id: 'arrow', group: 'Shapes', label: 'Arrow', blurb: 'Line with an arrowhead' },
  { id: 'divider', group: 'Shapes', label: 'Divider', blurb: 'A thin line between sections' },
  { id: 'lowerThird', group: 'Broadcast', label: 'Lower third', blurb: 'Name or headline bar' },
  { id: 'breaking', group: 'Broadcast', label: 'Breaking weather banner', blurb: 'Red banner with a headline' },
  { id: 'location', group: 'Broadcast', label: 'Location label', blurb: 'A place name in a pill' },
  { id: 'callout', group: 'Broadcast', label: 'Callout box', blurb: 'Words with a pointer' },
  { id: 'badge', group: 'Cards', label: 'Number badge', blurb: 'A big number you type, with a label' },
  { id: 'card', group: 'Cards', label: 'Forecast card', blurb: 'Day, your high and low, words' },
  { id: 'header', group: 'Cards', label: 'Branded header', blurb: 'Accent bar with a title' },
  { id: 'dataWarnings', group: 'Weather data', label: 'Tornado warnings now', blurb: 'How many are in effect (NWS, live)' },
  { id: 'dataRisk', group: 'Weather data', label: "Today's severe risk", blurb: "SPC's highest category today" },
  { id: 'dataTornado', group: 'Weather data', label: 'Tornado chance today', blurb: "SPC's highest tornado probability" },
  { id: 'dataCityHigh', group: 'Weather data', label: "A city's high", blurb: "NWS forecast high for a city" },
  { id: 'dataHighs', group: 'Weather data', label: 'Highs table', blurb: 'Warmest NWS forecast highs, as a table' },
  { id: 'forecastMap', group: 'Maps', label: 'Your forecast on a map', blurb: 'Another view of your forecast, with its legend', needs: 'forecast' },
  { id: 'map', group: 'Maps', label: 'Map', blurb: 'A map of the lower 48 you can frame and fill' },
  { id: 'mapPair', group: 'Maps', label: 'Two maps side by side', blurb: 'Compare two regions or products' },
  { id: 'mapFour', group: 'Maps', label: 'Four maps', blurb: 'Four panels in a grid' },
  { id: 'mapInset', group: 'Maps', label: 'Region with a local inset', blurb: 'A big map and a close-up' },
  { id: 'mapRound', group: 'Maps', label: 'Round map', blurb: 'A map in a circle, its credit under it' },
  // Headlines: the same words, set five ways (Replace swaps one for another and keeps your words).
  { id: 'headlineKicker', group: 'Headlines', label: 'Kicker and headline', blurb: 'A small label over a big title' },
  { id: 'headlineBand', group: 'Headlines', label: 'Headline on a band', blurb: 'White words on your accent, edge to edge' },
  { id: 'headlineSerif', group: 'Headlines', label: 'Editorial headline', blurb: 'A serif title, a rule and a deck' },
  { id: 'headlineImpact', group: 'Headlines', label: 'Impact headline', blurb: 'Huge condensed capitals' },
  { id: 'headlineTwoTone', group: 'Headlines', label: 'Two-tone headline', blurb: 'Two lines, the second in your accent' },
  // Keys: another place for the map's own key (it reads the map: its colors are the data's).
  { id: 'keyCard', group: 'Keys', label: 'Key in a card', blurb: "The map's key on a dark card", needs: 'key' },
  { id: 'keyStrip', group: 'Keys', label: 'Key in a strip', blurb: "The map's key across the bottom", needs: 'key' },
  // Gradients: shades and washes (behind words; over a map they dim the weather, so mind where they sit).
  { id: 'scrimTop', group: 'Gradients', label: 'Shade from the top', blurb: 'Dark to clear, for words at the top' },
  { id: 'scrimBottom', group: 'Gradients', label: 'Shade from the bottom', blurb: 'Dark to clear, for words at the foot' },
  { id: 'scrimSide', group: 'Gradients', label: 'Shade from the side', blurb: 'Dark to clear, for a column of words' },
  { id: 'accentWash', group: 'Gradients', label: 'Accent wash', blurb: 'Your accent fading across a panel' },
  { id: 'gradientBar', group: 'Gradients', label: 'Gradient bar', blurb: 'A thin bar from your accent to clear' },
  // Annotations: pointing things out (place them yourself: they say what you type).
  { id: 'ringNote', group: 'Annotations', label: 'Circle and note', blurb: 'A ring around something, with words' },
  { id: 'numbered', group: 'Annotations', label: 'Numbered marker', blurb: 'A number in a dot, with a label' },
  { id: 'noteCard', group: 'Annotations', label: 'Note card', blurb: 'A short title and a few words' },
  { id: 'bentArrow', group: 'Annotations', label: 'Bent arrow', blurb: 'An arrow with a corner in it' },
  { id: 'dashedArrow', group: 'Annotations', label: 'Dashed arrow', blurb: 'A dashed line with an arrowhead' },
  { id: 'ticker', group: 'Broadcast', label: 'Ticker bar', blurb: 'A label and a line of words at the foot' },
  { id: 'cornerBug', group: 'Broadcast', label: 'Corner name', blurb: 'Your name or site in a corner' },
  // Statistics from the historical records (stats/elements.js): in the piece's design preset.
  ...STAT_PRESETS,
];
export const MAP_REGIONS = REGIONS;

// A map panel and its own source credit (required: it names what the map shows).
export function mapWithCredit(box, view, { accent = '#38bdf8', u = 1, name = 'Map' } = {}) {
  const map = newElement('map', { name, box, map: { view: { ...view }, basemap: 'plain', look: null, layers: [], link: null, labels: true, roads: false }, style: { radius: 16 * u, stroke: 'rgba(255,255,255,0.18)', strokeW: 2 * u } });
  const credit = newElement('credit', { name: `${name} credit`, source: { map: map.id }, box: { x: box.x, y: box.y + box.h - 44 * u, w: box.w, h: 40 * u }, style: { size: 20 * u, color: 'rgba(255,255,255,0.85)', fill: 'rgba(0,0,0,0.45)', align: 'left', padding: 12 * u, fit: 'shrink', weight: 500 } });
  return [map, credit];
}

const grouped = (name, members) => {
  if (members.length === 1) return members;
  const gid = newId('g');
  return [{ id: gid, type: 'group', name, box: selectionBounds(members), rotation: 0, opacity: 1, locked: false, hidden: false, parent: null }, ...members.map((m) => ({ ...m, parent: gid }))];
};

// view: a starting lon/lat box for maps that follow something (your forecast's own view).
// theme, year: a statistics piece's design preset and the year it starts on.
export function presetElements(id, { w = 1080, h = 1350, accent = '#38bdf8', view = null, theme = 'broadcast', year, map = null } = {}) {
  const u = w / 1080; // sizes follow the canvas width
  const cx = (bw) => Math.round(w / 2 - bw / 2);
  const cy = (bh) => Math.round(h / 2 - bh / 2);
  // (placeholder: the sample words it comes with, so saving can say when they're still there: advice.js.
  // A banner's own label and a rank number are kept on purpose, not samples.)
  const KEPT = new Set(['BREAKING WEATHER', '1']);
  const T = (text, box, style) => newElement('text', { text, box, ...(KEPT.has(text) ? {} : { placeholder: text }), style: { shadow: false, ...style } });
  switch (id) {
    case 'headline':
      return [T('Headline here', { x: cx(900 * u), y: cy(150 * u), w: 900 * u, h: 150 * u }, { size: 88 * u, weight: 900, fit: 'shrink', shadow: true })];
    case 'subtitle':
      return [T('Your subtitle', { x: cx(800 * u), y: cy(80 * u), w: 800 * u, h: 80 * u }, { size: 44 * u, weight: 600, color: '#cbd5e1' })];
    case 'body':
      return [T('Description here', { x: cx(760 * u), y: cy(240 * u), w: 760 * u, h: 240 * u }, { size: 34 * u, weight: 500, align: 'left', valign: 'top', lineHeight: 1.35 })];
    case 'rect':
      return [newElement('rect', { box: { x: cx(420 * u), y: cy(240 * u), w: 420 * u, h: 240 * u }, style: { fill: null, stroke: accent, strokeW: 6 * u, radius: 0, shadow: false } })];
    case 'panel':
      return [newElement('rect', { box: { x: cx(700 * u), y: cy(420 * u), w: 700 * u, h: 420 * u }, style: { fill: 'rgba(8,12,22,0.82)', stroke: 'rgba(255,255,255,0.12)', strokeW: 2 * u, radius: 28 * u, shadow: true } })];
    case 'ellipse':
      return [newElement('ellipse', { box: { x: cx(280 * u), y: cy(280 * u), w: 280 * u, h: 280 * u }, style: { fill: null, stroke: accent, strokeW: 10 * u, shadow: true } })];
    case 'arrow':
      return [newElement('line', { box: { x: cx(360 * u), y: cy(0), w: 360 * u, h: 0 }, points: [[0, 0], [1, 0]], style: { stroke: accent, strokeW: 14 * u, head: 'arrow', tail: 'none', shadow: true } })];
    case 'divider':
      return [newElement('line', { name: 'Divider', box: { x: cx(800 * u), y: cy(0), w: 800 * u, h: 0 }, points: [[0, 0], [1, 0]], style: { stroke: 'rgba(255,255,255,0.35)', strokeW: 3 * u, head: 'none', tail: 'none', shadow: false } })];
    case 'lowerThird': {
      const y = Math.round(h * 0.72);
      return grouped('Lower third', [
        newElement('rect', { name: 'Bar', box: { x: 40 * u, y, w: 860 * u, h: 150 * u }, style: { fill: null, gradient: { angle: 0, stops: [[0, 'rgba(8,12,22,0.95)'], [1, 'rgba(8,12,22,0.55)']] }, stroke: null, strokeW: 0, radius: 14 * u, shadow: true } }),
        newElement('rect', { name: 'Accent', box: { x: 40 * u, y, w: 12 * u, h: 150 * u }, style: { fill: accent, stroke: null, strokeW: 0, radius: 6 * u, shadow: false } }),
        T('Headline goes here', { x: 72 * u, y: y + 14 * u, w: 800 * u, h: 72 * u }, { size: 52 * u, weight: 800, align: 'left', fit: 'shrink', padding: 0 }),
        T('Second line', { x: 72 * u, y: y + 86 * u, w: 800 * u, h: 50 * u }, { size: 32 * u, weight: 600, align: 'left', color: '#cbd5e1', fit: 'shrink', padding: 0 }),
      ]);
    }
    case 'breaking': {
      const y = Math.round(h * 0.08);
      return grouped('Breaking banner', [
        newElement('rect', { name: 'Banner', box: { x: 0, y, w, h: 130 * u }, style: { fill: '#b91c1c', stroke: null, strokeW: 0, radius: 0, shadow: true } }),
        newElement('rect', { name: 'Label', box: { x: 30 * u, y: y + 25 * u, w: 300 * u, h: 80 * u }, style: { fill: '#ffffff', stroke: null, strokeW: 0, radius: 10 * u, shadow: false } }),
        T('BREAKING WEATHER', { x: 30 * u, y: y + 25 * u, w: 300 * u, h: 80 * u }, { size: 30 * u, weight: 900, color: '#b91c1c', fit: 'shrink', padding: 8 * u }),
        T('Your headline here', { x: 350 * u, y: y + 15 * u, w: w - 380 * u, h: 100 * u }, { size: 52 * u, weight: 800, align: 'left', fit: 'shrink', padding: 0 }),
      ]);
    }
    case 'location': {
      const bw = 360 * u;
      const bh = 64 * u;
      const x = cx(bw);
      const y = cy(bh);
      return grouped('Location label', [
        newElement('rect', { name: 'Pill', box: { x, y, w: bw, h: bh }, style: { fill: 'rgba(8,12,22,0.9)', stroke: accent, strokeW: 3 * u, radius: 32 * u, shadow: true } }),
        newElement('ellipse', { name: 'Dot', box: { x: x + 18 * u, y: y + 22 * u, w: 20 * u, h: 20 * u }, style: { fill: accent, stroke: null, strokeW: 0, shadow: false } }),
        T('Place name', { x: x + 48 * u, y, w: bw - 64 * u, h: bh }, { size: 32 * u, weight: 800, align: 'left', fit: 'shrink', padding: 0 }),
      ]);
    }
    case 'callout': {
      const x = cx(520 * u);
      const y = cy(180 * u) - 120 * u;
      return grouped('Callout', [
        newElement('rect', { name: 'Box', box: { x, y, w: 520 * u, h: 180 * u }, style: { fill: 'rgba(8,12,22,0.88)', stroke: accent, strokeW: 4 * u, radius: 18 * u, shadow: true } }),
        T('What to point out', { x, y, w: 520 * u, h: 180 * u }, { size: 40 * u, weight: 700, fit: 'shrink', padding: 24 * u }),
        newElement('line', { name: 'Pointer', box: { x: x + 260 * u, y: y + 180 * u, w: 120 * u, h: 160 * u }, points: [[0, 0], [1, 1]], style: { stroke: accent, strokeW: 8 * u, head: 'arrow', tail: 'none', shadow: true } }),
      ]);
    }
    case 'badge': {
      const s = 300 * u;
      const x = cx(s);
      const y = cy(s);
      return grouped('Number badge', [
        newElement('rect', { name: 'Badge', box: { x, y, w: s, h: s }, style: { fill: 'rgba(8,12,22,0.9)', stroke: accent, strokeW: 5 * u, radius: 36 * u, shadow: true } }),
        T('42', { x, y: y + 30 * u, w: s, h: 150 * u }, { size: 130 * u, weight: 900, color: accent, fit: 'shrink', padding: 10 * u }),
        T('Your label', { x, y: y + 185 * u, w: s, h: 80 * u }, { size: 32 * u, weight: 700, fit: 'shrink', padding: 14 * u }),
      ]);
    }
    case 'card': {
      const bw = 300 * u;
      const bh = 380 * u;
      const x = cx(bw);
      const y = cy(bh);
      return grouped('Forecast card', [
        newElement('rect', { name: 'Card', box: { x, y, w: bw, h: bh }, style: { fill: 'rgba(15,23,42,0.92)', stroke: 'rgba(255,255,255,0.14)', strokeW: 2 * u, radius: 24 * u, shadow: true } }),
        T('MONDAY', { x, y: y + 20 * u, w: bw, h: 60 * u }, { size: 30 * u, weight: 800, color: accent, letterSpacing: 2 * u, fit: 'shrink' }),
        T('High', { x, y: y + 100 * u, w: bw, h: 110 * u }, { size: 84 * u, weight: 900, fit: 'shrink' }),
        T('Low', { x, y: y + 205 * u, w: bw, h: 70 * u }, { size: 46 * u, weight: 700, color: '#94a3b8', fit: 'shrink' }),
        T('Your words', { x, y: y + 285 * u, w: bw, h: 80 * u }, { size: 28 * u, weight: 600, color: '#cbd5e1', fit: 'shrink' }),
      ]);
    }
    case 'header':
      return grouped('Branded header', [
        newElement('rect', { name: 'Header', box: { x: 0, y: 0, w, h: 190 * u }, style: { fill: '#0b1220', stroke: null, strokeW: 0, radius: 0, shadow: false } }),
        newElement('rect', { name: 'Accent bar', box: { x: 0, y: 182 * u, w, h: 8 * u }, style: { fill: accent, stroke: null, strokeW: 0, radius: 0, shadow: false } }),
        T('Your title', { x: 40 * u, y: 30 * u, w: w - 80 * u, h: 130 * u }, { size: 80 * u, weight: 900, fit: 'shrink' }),
      ]);
    case 'dataWarnings':
    case 'dataRisk':
    case 'dataTornado':
    case 'dataCityHigh': {
      const bind = {
        dataWarnings: { source: 'warnings', field: 'Tornado Warning' },
        dataRisk: { source: 'spc1', field: 'risk' },
        dataTornado: { source: 'spc1', field: 'tornado' },
        dataCityHigh: { source: 'temps', field: 'high', city: null, offset: 1 },
      }[id];
      const label = { dataWarnings: 'Tornado warnings in effect', dataRisk: 'Highest severe risk today', dataTornado: 'Chance of a tornado today', dataCityHigh: 'Forecast high' }[id];
      const bw = 420 * u;
      const x = cx(bw);
      const y = cy(240 * u);
      return grouped(label, [
        newElement('rect', { name: 'Card', box: { x, y, w: bw, h: 240 * u }, style: { fill: 'rgba(8,12,22,0.88)', stroke: accent, strokeW: 4 * u, radius: 24 * u, shadow: true } }),
        newElement('value', { name: label, bind: { ...bind, mode: 'live', pinned: null, format: { decimals: 0, prefix: '', suffix: '', units: true } }, box: { x, y: y + 20 * u, w: bw, h: 140 * u }, style: { size: (id === 'dataRisk' ? 64 : 120) * u, color: accent, padding: 16 * u } }),
        T(label, { x, y: y + 165 * u, w: bw, h: 60 * u }, { size: 30 * u, weight: 700, fit: 'shrink', padding: 12 * u }),
      ]);
    }
    case 'dataHighs':
      return [newElement('table', { name: 'Highs table', box: { x: cx(560 * u), y: cy(560 * u), w: 560 * u, h: 560 * u }, style: { size: 34 * u, accent, radius: 20 * u, padding: 20 * u } })];
    case 'forecastMap': {
      // A panel showing this project's forecast (a view of the same document:
      // drawing on either changes both), its credit and its own legend.
      // As big as fits with its legend under it.
      const top = Math.round(h * 0.12);
      const legendH = 120 * u;
      const mh = Math.round(Math.min(w * 0.46 * 0.8, h - top - legendH - 12 * u - 30 * u));
      const mw = Math.round(Math.min(w * 0.46, mh / 0.8));
      const box = { x: w - mw - 40 * u, y: top, w: mw, h: mh };
      const [map, credit] = mapWithCredit(box, view || REGIONS[0].box, { u, name: 'Forecast map' });
      map.map.layers = [{ forecast: true }];
      map.style = { ...map.style, stroke: '#ffffff', strokeW: 4 * u };
      const legend = newElement('legend', { name: 'Forecast legend', source: { map: map.id, forecast: true }, box: { x: box.x, y: box.y + mh + 12 * u, w: mw, h: 120 * u }, style: { size: 24, color: '#ffffff', fill: 'rgba(8,12,22,0.85)', radius: 14 * u, layout: 'horizontal', padding: 12 * u } });
      return [map, credit, legend];
    }
    case 'map': {
      const mw = w - 80 * u;
      const mh = Math.min(h - 160 * u, mw * 0.72);
      return mapWithCredit({ x: 40 * u, y: Math.round((h - mh) / 2), w: mw, h: mh }, REGIONS[0].box, { u });
    }
    case 'mapPair': {
      const gap = 24 * u;
      const landscape = w > h;
      const pw = landscape ? (w - 80 * u - gap) / 2 : w - 80 * u;
      const ph = landscape ? Math.min(h - 220 * u, pw) : (h - 260 * u - gap) / 2;
      const y0 = landscape ? Math.round((h - ph) / 2) : 160 * u;
      const boxes = [{ x: 40 * u, y: y0, w: pw, h: ph }, landscape ? { x: 40 * u + pw + gap, y: y0, w: pw, h: ph } : { x: 40 * u, y: y0 + ph + gap, w: pw, h: ph }];
      const views = [REGIONS.find((r) => r.id === 'sp').box, REGIONS.find((r) => r.id === 'ov').box];
      return [...mapWithCredit(boxes[0], views[0], { u, name: 'Map 1' }), ...mapWithCredit(boxes[1], views[1], { u, name: 'Map 2' })];
    }
    case 'mapFour': {
      const gap = 20 * u;
      const pw = (w - 80 * u - gap) / 2;
      const ph = Math.min((h - 200 * u - gap) / 2, pw * 1.1);
      const y0 = Math.round((h - (ph * 2 + gap)) / 2);
      const ids = ['sp', 'ov', 'se', 'ne'];
      return ids.flatMap((rid, i) => mapWithCredit({ x: 40 * u + (i % 2) * (pw + gap), y: y0 + Math.floor(i / 2) * (ph + gap), w: pw, h: ph }, REGIONS.find((r) => r.id === rid).box, { u, name: `Map ${i + 1}` }));
    }
    case 'mapInset': {
      const mw = w - 80 * u;
      const mh = Math.min(h - 160 * u, mw * 0.72);
      const y0 = Math.round((h - mh) / 2);
      const big = mapWithCredit({ x: 40 * u, y: y0, w: mw, h: mh }, REGIONS.find((r) => r.id === 'sp').box, { u, name: 'Region' });
      const iw = mw * 0.34;
      const inset = mapWithCredit({ x: 40 * u + mw - iw - 20 * u, y: y0 + 20 * u, w: iw, h: iw * 0.8 }, { w: -98.6, e: -96.4, s: 34.6, n: 36.2 }, { u, name: 'Close-up' });
      inset[0].style = { ...inset[0].style, stroke: '#ffffff', strokeW: 4 * u };
      return [...big, ...inset];
    }
    case 'mapRound': {
      const d = Math.round(Math.min(w, h) * 0.62);
      const box = { x: cx(d), y: cy(d) - 30 * u, w: d, h: d };
      const [map, credit] = mapWithCredit(box, REGIONS[0].box, { u, name: 'Round map' });
      map.style = { ...map.style, radius: 0, stroke: null, strokeW: 0, mask: 'circle' };
      credit.box = { x: box.x, y: box.y + d + 14 * u, w: d, h: 40 * u };
      credit.style = { ...credit.style, align: 'center', radius: 8 * u };
      return [map, credit];
    }
    case 'headlineKicker': {
      const x = cx(920 * u);
      const y = cy(220 * u);
      return grouped('Kicker and headline', [
        T('KICKER', { x, y, w: 920 * u, h: 48 * u }, { size: 28 * u, weight: 800, color: accent, align: 'left', letterSpacing: 4 * u, fit: 'shrink', padding: 0 }),
        T('Headline here', { x, y: y + 56 * u, w: 920 * u, h: 164 * u }, { size: 84 * u, weight: 900, align: 'left', valign: 'top', lineHeight: 1.02, fit: 'shrink', padding: 0 }),
      ]);
    }
    case 'headlineBand': {
      const y = cy(170 * u);
      return grouped('Headline on a band', [
        newElement('rect', { name: 'Band', box: { x: 0, y, w, h: 170 * u }, style: { fill: accent, stroke: null, strokeW: 0, radius: 0, shadow: false } }),
        T('Headline here', { x: 48 * u, y: y + 20 * u, w: w - 96 * u, h: 130 * u }, { size: 80 * u, weight: 900, color: '#ffffff', align: 'left', fit: 'shrink', padding: 0 }),
      ]);
    }
    case 'headlineSerif': {
      const x = cx(900 * u);
      const y = cy(300 * u);
      return grouped('Editorial headline', [
        T('Headline here', { x, y, w: 900 * u, h: 170 * u }, { font: 'playfair', size: 84 * u, weight: 800, align: 'left', valign: 'top', lineHeight: 1.04, fit: 'shrink', padding: 0 }),
        newElement('line', { name: 'Rule', box: { x, y: y + 190 * u, w: 120 * u, h: 0 }, points: [[0, 0], [1, 0]], style: { stroke: accent, strokeW: 4 * u, head: 'none', tail: 'none', shadow: false } }),
        T('Description here', { x, y: y + 214 * u, w: 900 * u, h: 86 * u }, { font: 'playfair', size: 32 * u, weight: 400, color: '#cbd5e1', align: 'left', valign: 'top', lineHeight: 1.35, fit: 'shrink', padding: 0 }),
      ]);
    }
    case 'headlineImpact':
      return [T('HEADLINE HERE', { x: cx(980 * u), y: cy(300 * u), w: 980 * u, h: 300 * u }, { font: 'anton', size: 150 * u, weight: 400, align: 'left', valign: 'top', lineHeight: 0.95, fit: 'shrink', padding: 0 })];
    case 'headlineTwoTone': {
      const x = cx(920 * u);
      const y = cy(220 * u);
      return grouped('Two-tone headline', [
        T('First line', { x, y, w: 920 * u, h: 110 * u }, { size: 88 * u, weight: 900, align: 'left', fit: 'shrink', padding: 0 }),
        T('second line', { x, y: y + 110 * u, w: 920 * u, h: 110 * u }, { size: 88 * u, weight: 900, color: accent, align: 'left', fit: 'shrink', padding: 0 }),
      ]);
    }
    case 'keyCard':
    case 'keyStrip': {
      // source: set where it's added (the piece's own key: Studio copies its binding); none here.
      // (The card is a shape of its own under the key: a template's key draws only its swatches.)
      const card = id === 'keyCard';
      const box = card ? { x: cx(680 * u), y: h - 200 * u, w: 680 * u, h: 120 * u } : { x: 0, y: h - 120 * u, w, h: 96 * u };
      const pad = 16 * u;
      return grouped(card ? 'Key in a card' : 'Key in a strip', [
        newElement('rect', { name: card ? 'Card' : 'Strip', box, style: { fill: card ? 'rgba(8,12,22,0.88)' : 'rgba(8,12,22,0.94)', stroke: null, strokeW: 0, radius: card ? 18 * u : 0, shadow: card } }),
        newElement('legend', { name: 'Key', source: null, box: { x: box.x + pad, y: box.y + pad / 2, w: box.w - 2 * pad, h: box.h - pad }, style: { size: 26, scale: u, color: '#ffffff', ownColor: true, fill: null, layout: 'horizontal' } }),
      ]);
    }
    case 'scrimTop':
    case 'scrimBottom':
    case 'scrimSide': {
      const dark = 'rgba(2,6,16,0.85)';
      const clear = 'rgba(2,6,16,0)';
      const box = id === 'scrimSide' ? { x: 0, y: 0, w: Math.round(w * 0.5), h } : { x: 0, y: id === 'scrimTop' ? 0 : Math.round(h * 0.6), w, h: Math.round(h * 0.4) };
      const angle = id === 'scrimSide' ? 0 : 90;
      const stops = id === 'scrimBottom' ? [[0, clear], [1, dark]] : [[0, dark], [1, clear]];
      const name = { scrimTop: 'Shade from the top', scrimBottom: 'Shade from the bottom', scrimSide: 'Shade from the side' }[id];
      return [newElement('rect', { name, box, style: { fill: null, gradient: { angle, stops }, stroke: null, strokeW: 0, radius: 0, shadow: false } })];
    }
    case 'accentWash':
      return [newElement('rect', { name: 'Accent wash', box: { x: cx(800 * u), y: cy(500 * u), w: 800 * u, h: 500 * u }, style: { fill: null, gradient: { angle: 45, stops: [[0, accent], [1, 'rgba(8,12,22,0)']] }, stroke: null, strokeW: 0, radius: 28 * u, shadow: false } })];
    case 'gradientBar':
      return [newElement('rect', { name: 'Gradient bar', box: { x: cx(800 * u), y: cy(12 * u), w: 800 * u, h: 12 * u }, style: { fill: null, gradient: { angle: 0, stops: [[0, accent], [1, 'rgba(255,255,255,0)']] }, stroke: null, strokeW: 0, radius: 6 * u, shadow: false } })];
    case 'ringNote': {
      const r = 220 * u;
      const x = cx(r) - 160 * u;
      const y = cy(r);
      return grouped('Circle and note', [
        newElement('ellipse', { name: 'Ring', box: { x, y, w: r, h: r }, style: { fill: null, stroke: accent, strokeW: 8 * u, shadow: true } }),
        newElement('line', { name: 'Leader', box: { x: x + r, y: y + r / 2, w: 90 * u, h: 0 }, points: [[0, 0], [1, 0]], style: { stroke: accent, strokeW: 5 * u, head: 'none', tail: 'none', shadow: true } }),
        T('What to look at', { x: x + r + 100 * u, y: y + r / 2 - 50 * u, w: 340 * u, h: 100 * u }, { size: 38 * u, weight: 800, align: 'left', fit: 'shrink', padding: 0, shadow: true }),
      ]);
    }
    case 'numbered': {
      const d = 96 * u;
      const x = cx(d + 380 * u);
      const y = cy(d);
      return grouped('Numbered marker', [
        newElement('ellipse', { name: 'Dot', box: { x, y, w: d, h: d }, style: { fill: accent, stroke: '#ffffff', strokeW: 4 * u, shadow: true } }),
        T('1', { x, y, w: d, h: d }, { size: 56 * u, weight: 900, color: '#ffffff', fit: 'shrink', padding: 8 * u }),
        T('Your label', { x: x + d + 20 * u, y, w: 360 * u, h: d }, { size: 40 * u, weight: 800, align: 'left', fit: 'shrink', padding: 0, shadow: true }),
      ]);
    }
    case 'noteCard': {
      const bw = 560 * u;
      const bh = 240 * u;
      const x = cx(bw);
      const y = cy(bh);
      return grouped('Note card', [
        newElement('rect', { name: 'Card', box: { x, y, w: bw, h: bh }, style: { fill: 'rgba(8,12,22,0.9)', stroke: 'rgba(255,255,255,0.12)', strokeW: 2 * u, radius: 18 * u, shadow: true } }),
        newElement('rect', { name: 'Rule', box: { x, y, w: 10 * u, h: bh }, style: { fill: accent, stroke: null, strokeW: 0, radius: 5 * u, shadow: false } }),
        T('Note', { x: x + 40 * u, y: y + 26 * u, w: bw - 70 * u, h: 56 * u }, { size: 40 * u, weight: 800, align: 'left', fit: 'shrink', padding: 0 }),
        T('A few words about it', { x: x + 40 * u, y: y + 92 * u, w: bw - 70 * u, h: 120 * u }, { size: 30 * u, weight: 500, color: '#cbd5e1', align: 'left', valign: 'top', lineHeight: 1.3, fit: 'shrink', padding: 0 }),
      ]);
    }
    case 'bentArrow':
      return [newElement('line', { name: 'Bent arrow', box: { x: cx(360 * u), y: cy(240 * u), w: 360 * u, h: 240 * u }, points: [[0, 0], [0, 1], [1, 1]], style: { stroke: accent, strokeW: 12 * u, head: 'arrow', tail: 'none', shadow: true } })];
    case 'dashedArrow':
      return [newElement('line', { name: 'Dashed arrow', box: { x: cx(420 * u), y: cy(0), w: 420 * u, h: 0 }, points: [[0, 0], [1, 0]], style: { stroke: accent, strokeW: 10 * u, head: 'arrow', tail: 'none', dash: [2, 1.6], shadow: true } })];
    case 'ticker': {
      const bh = 84 * u;
      const y = h - bh - 30 * u;
      return grouped('Ticker bar', [
        newElement('rect', { name: 'Bar', box: { x: 0, y, w, h: bh }, style: { fill: 'rgba(8,12,22,0.94)', stroke: null, strokeW: 0, radius: 0, shadow: true } }),
        newElement('rect', { name: 'Label box', box: { x: 0, y, w: 240 * u, h: bh }, style: { fill: accent, stroke: null, strokeW: 0, radius: 0, shadow: false } }),
        T('LABEL', { x: 0, y, w: 240 * u, h: bh }, { size: 34 * u, weight: 900, color: '#ffffff', letterSpacing: 2 * u, fit: 'shrink', padding: 12 * u }),
        T('Your line of words here', { x: 264 * u, y, w: w - 290 * u, h: bh }, { size: 36 * u, weight: 700, align: 'left', fit: 'shrink', padding: 0 }),
      ]);
    }
    case 'cornerBug':
      return [T('YOUR NAME', { x: w - 380 * u, y: 36 * u, w: 340 * u, h: 64 * u }, { size: 26 * u, weight: 800, letterSpacing: 3 * u, fill: 'rgba(8,12,22,0.8)', radius: 32 * u, padding: 16 * u, fit: 'shrink' })];
    default: {
      const stat = statPresetElements(id, { w, h, theme, ...(year ? { year } : {}), ...(map ? { map } : {}) });
      if (stat) return stat;
      throw new Error(`Unknown preset ${id}`);
    }
  }
}

// ---------- Replace: one piece swapped for another in its place, your words kept.
// What can be replaced, and with what: plain design pieces (words, shapes, lines, groups of them),
// never maps, keys, data, statistics, credits or times (they carry the weather or say where it's from).
const PLAIN = new Set(['text', 'rect', 'ellipse', 'line', 'group']);
const NOT_REPLACERS = new Set(['forecastMap', 'map', 'mapPair', 'mapFour', 'mapInset', 'mapRound', 'keyCard', 'keyStrip', 'dataWarnings', 'dataRisk', 'dataTornado', 'dataCityHigh', 'dataHighs']);
export const canReplaceWith = (id) => PRESETS.some((p) => p.id === id && p.group !== 'Statistics') && !NOT_REPLACERS.has(id);
// old: the selected piece, top first, then its members (in the shape shown, with their boxes).
export const canBeReplaced = (old) => old.length > 0 && !old[0].locked && old.every((e) => PLAIN.has(e.type) && !e.source && !e.bind && !e.startRole && !e.decor);

const readingOrder = (els) => els.slice().sort((a, b) => a.box.y - b.box.y || a.box.x - b.box.x);

// -> the new piece's elements, in the old one's place: a single text takes the old text's box; a
// piece takes the old one's width (between 0.35 and 2.5 times its own), centred on it, kept on the
// frame. The old words go into the new piece's words in reading order (top to bottom, left to right).
export function replacePlan(old, fresh, { w = 1080, h = 1350 } = {}) {
  // Words pair by prominence: the biggest words you had go into the new piece's biggest text, and so on
  // (ties in reading order), so a headline is never dropped for its kicker when the new piece has fewer lines.
  const byProminence = (list) => readingOrder(list).map((e, i) => [e, i]).sort((a, b) => (b[0].style?.size || 0) - (a[0].style?.size || 0) || a[1] - b[1]).map(([e]) => e);
  const oldTexts = byProminence(old.filter((e) => e.type === 'text' && String(e.text || '').trim()));
  const tops = fresh.filter((e) => !e.parent || !fresh.some((x) => x.id === e.parent));
  const parent = old[0].parent ?? null;
  const scene = old[0].scene;
  let out;
  if (old.length === 1 && old[0].type === 'text' && fresh.length === 1 && fresh[0].type === 'text') {
    out = [{ ...fresh[0], box: { ...old[0].box } }];
  } else {
    const B = old[0].type === 'group' ? old[0].box : selectionBounds(old);
    const parts = fresh.filter((e) => e.type !== 'group');
    const N = selectionBounds(parts);
    const k = Math.max(0.35, Math.min(2.5, N.w > 0 ? B.w / N.w : 1));
    let to = { x: B.x + B.w / 2 - (N.w * k) / 2, y: B.y + B.h / 2 - (N.h * k) / 2, w: N.w * k, h: N.h * k };
    to = { ...to, x: Math.max(0, Math.min(w - to.w, to.x)), y: Math.max(0, Math.min(h - to.h, to.y)) };
    const moved = scaleMembers(parts, N, to, true);
    out = fresh.map((e) => (moved[e.id] ? { ...e, box: moved[e.id].box, ...(moved[e.id].style ? { style: { ...e.style, ...moved[e.id].style } } : {}) } : e));
    const g = out.find((e) => e.type === 'group');
    if (g) g.box = selectionBounds(out.filter((e) => e.parent === g.id));
  }
  byProminence(out.filter((e) => e.type === 'text')).forEach((t, i) => {
    if (oldTexts[i]) t.text = oldTexts[i].text;
  });
  return out.map((e) => ({ ...e, ...(tops.some((t) => t.id === e.id) ? { parent } : {}), ...(scene ? { scene } : {}) }));
}

// The library's picture of a piece: the piece itself, except a key, which shows the map it reads
// once added: its picture is a stand-in (gray swatches; never colors that could pass for data).
export function previewElements(id, opts = {}) {
  const els = presetElements(id, opts);
  if (id !== 'keyCard' && id !== 'keyStrip') return els;
  const k = els.find((e) => e.type === 'legend');
  const b = k.box;
  const u = (opts.w || 1080) / 1080;
  const n = 5;
  const sw = b.w / n;
  const out = els.filter((e) => e.type === 'rect').map((e) => ({ ...e, parent: null }));
  for (let i = 0; i < n; i++) {
    const x = b.x + i * sw;
    const gray = Math.round(90 + i * 30);
    out.push(newElement('rect', { box: { x: x + 6 * u, y: b.y + b.h / 2 - 14 * u, w: 28 * u, h: 28 * u }, style: { fill: `rgb(${gray},${gray},${gray})`, stroke: null, strokeW: 0, radius: 4 * u, shadow: false } }));
    out.push(newElement('text', { text: 'Key', box: { x: x + 40 * u, y: b.y, w: sw - 46 * u, h: b.h }, style: { size: 22 * u, weight: 600, color: '#cbd5e1', align: 'left', fit: 'shrink', padding: 0, shadow: false } }));
  }
  return out;
}
