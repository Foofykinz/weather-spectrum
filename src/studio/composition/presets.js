// Ready-made design pieces for the element library: each is ordinary,
// editable elements (grouped when there are several), sized for the canvas
// it's added to and colored with your accent. Words in them are yours to
// type; nothing here is weather data (data-bound pieces come with bindings).
//
// presetElements(id, { w, h, accent }) -> elements (a group first, then its members)
// No DOM: tested in Node (scripts/test-composition.mjs).

import { newElement, newId } from './document.js';
import { selectionBounds } from './geometry.js';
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
export function presetElements(id, { w = 1080, h = 1350, accent = '#38bdf8', view = null, theme = 'broadcast', year } = {}) {
  const u = w / 1080; // sizes follow the canvas width
  const cx = (bw) => Math.round(w / 2 - bw / 2);
  const cy = (bh) => Math.round(h / 2 - bh / 2);
  const T = (text, box, style) => newElement('text', { text, box, style: { shadow: false, ...style } });
  switch (id) {
    case 'headline':
      return [T('Your headline', { x: cx(900 * u), y: cy(150 * u), w: 900 * u, h: 150 * u }, { size: 88 * u, weight: 900, fit: 'shrink', shadow: true })];
    case 'subtitle':
      return [T('Your subtitle', { x: cx(800 * u), y: cy(80 * u), w: 800 * u, h: 80 * u }, { size: 44 * u, weight: 600, color: '#cbd5e1' })];
    case 'body':
      return [T('Type a few sentences here. They wrap to the width of the box, and anything that runs past it is flagged, never cut off.', { x: cx(760 * u), y: cy(240 * u), w: 760 * u, h: 240 * u }, { size: 34 * u, weight: 500, align: 'left', valign: 'top', lineHeight: 1.35 })];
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
    default: {
      const stat = statPresetElements(id, { w, h, theme, ...(year ? { year } : {}) });
      if (stat) return stat;
      throw new Error(`Unknown preset ${id}`);
    }
  }
}
