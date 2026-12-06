// "Tornado warnings in a time frame": a still graphic of every tornado warning issued in a day or a
// time frame (up to a week), from the same archive and the same reading of the warnings as Outbreak
// Replay (archive.js loadFrame, replay.js in its still mode). Three presets, each laid out for every
// shape (4:5, 1:1, 9:16, 16:9) as that shape's own layout. Every piece is an ordinary Studio element:
// the map, text (some bound to the data: the counts, the time frame, the busiest hour), the chart of
// warnings by hour (or day), the states, the legend, the credit and your brand. The template only
// places them; nothing in it is typed in.
//
// frameDocument(preset, format, info) -> a composition document (doc.replay holds the frame's key
// and look, doc.replayTemplate the layout's ids).
// info: { date (the frame's key), title, box: [w, s, e, n], core, counts: { observed, pds, emergencies },
//         per ('hour' | 'day'), states (how many), colorBy ('kind' | 'time') }
// No DOM: tested in Node (scripts/test-outbreak.mjs).

import { newElement, newComposition, SIZES } from '../composition/document.js';
import { viewFor } from './document.js';

export const FRAME_PRESETS = [
  { id: 'clean', label: 'Map and total', blurb: 'The warned areas and one big number' },
  { id: 'numbers', label: 'Map and numbers', blurb: 'The counts that matter, and the busiest hour' },
  { id: 'breakdown', label: 'Full breakdown', blurb: 'Map, counts, warnings by hour and by state' },
];
export const FRAME_SHAPES = ['4x5', '1x1', '9x16', '16x9'];

const FONT = 'inter';
const WHITE = '#f8fafc';
const SOFT = 'rgba(226,232,240,0.8)';
const FAINT = 'rgba(226,232,240,0.62)';
const ACCENT = '#ff3b3b';
const BG = '#070b14';

export function frameComposition(preset, [W, H], info) {
  const u = Math.min(W, H) / 1080;
  const landscape = W / H > 1.25;
  const tall = H / W > 1.5;
  const square = !landscape && !tall && H / W < 1.1;
  const pad = (landscape ? 64 : 56) * u;
  const els = [];
  const add = (type, props) => {
    const e = newElement(type, props);
    els.push(e);
    return e;
  };
  const text = (name, box, words, style = {}, extra = {}) =>
    add('text', { name, box, text: words, ...extra, style: { font: FONT, size: 40 * u, weight: 700, color: WHITE, align: 'left', valign: 'middle', lineHeight: 1.1, letterSpacing: 0, case: 'none', fill: null, padding: 0, radius: 0, stroke: null, strokeW: 0, shadow: false, fit: 'shrink', ...style } });
  const bound = (name, kind, box, style = {}, extra = {}) => text(name, box, '', style, { source: { replay: kind }, ...extra });
  const has = info.counts || {};
  const want = {
    clean: [],
    numbers: ['peak', 'observed', 'pds', 'emergencies'],
    breakdown: ['peak', 'observed', 'pds', 'emergencies'],
  }[preset];
  // A count of something the frame never had is left out (Full breakdown keeps PDS and observed, at 0).
  const metrics = want.filter((m) => m === 'peak' || has[m] > 0 || (preset === 'breakdown' && m !== 'emergencies'));
  const LABEL = { peak: 'Most in effect at once', observed: 'Warnings with a tornado observed', pds: 'PDS warnings', emergencies: 'Tornado emergencies' };
  const colorBy = info.colorBy || (preset === 'breakdown' ? 'time' : 'kind');

  // ---------- Areas: the side panel (landscape) or header, map, and the panel under it.
  const sideW = landscape ? { clean: 600, numbers: 660, breakdown: 740 }[preset] * u : W;
  const mapBox = landscape ? { x: sideW, y: 0, w: W - sideW, h: H } : null;
  const colX = pad;
  const colW = (landscape ? sideW : W) - pad * 2;
  let y = tall ? 150 * u : pad;
  const titleSize = (tall ? 80 : landscape ? 64 : 66) * u;
  text('Kicker', { x: colX, y, w: colW, h: 32 * u }, info.kicker || 'TORNADO WARNINGS', { size: 24 * u, weight: 800, color: ACCENT, letterSpacing: 3 * u });
  y += 40 * u;
  text('Title', { x: colX, y, w: colW, h: titleSize * 1.2 }, info.title, { size: titleSize, weight: 800 });
  y += titleSize * 1.2 + 6 * u;
  bound('Time frame', 'frameLine', { x: colX, y, w: colW, h: (landscape ? 64 : 36) * u }, { size: 26 * u, weight: 600, color: SOFT, fit: landscape ? 'wrap' : 'shrink', lineHeight: 1.25, valign: 'top' });
  y += (landscape ? 64 : 36) * u + (landscape ? 40 : 22) * u;
  const headerBottom = y;

  // The foot: the credit and your name.
  const footY = H - (tall ? 190 : landscape ? 92 : 96) * u;
  const credit = (mapId) => {
    add('credit', { name: 'Data sources', source: { map: mapId, replay: true }, box: { x: colX, y: footY, w: colW, h: 32 * u }, style: { size: 17 * u, weight: 500, color: FAINT, fill: null, align: 'left', padding: 0, fit: 'shrink', radius: 0, font: FONT } });
    text('Your name', { x: colX, y: footY + 36 * u, w: colW, h: 30 * u }, '', { size: 20 * u, weight: 800, color: SOFT }, { source: { brand: 'name' } });
  };

  // What goes in the panel, top to bottom (heights in px), then placed: in the side column
  // (landscape) from the header down, or under the map from the foot up.
  const blocks = [];
  const totalSize = (preset === 'clean' ? (tall ? 170 : 150) : tall ? 120 : 104) * u;
  const numSize = (tall ? 64 : 54) * u;
  const metricRowH = numSize * 1.1 + 76 * u;
  const metric = (m, x, y0, cw) => {
    bound(`Count: ${LABEL[m]}`, m, { x, y: y0, w: cw - 14 * u, h: numSize * 1.1 }, { size: numSize, weight: 800, color: m === 'pds' ? '#ff7ae6' : WHITE });
    text(`Label: ${LABEL[m]}`, { x, y: y0 + numSize * 1.1, w: cw - 14 * u, h: 64 * u }, LABEL[m], { size: 18 * u, weight: 700, color: SOFT, case: 'upper', letterSpacing: 1 * u, fit: 'wrap', lineHeight: 1.15, valign: 'top' });
  };
  if (landscape || !metrics.length) {
    // The total on its own, then the counts two to a row (landscape) or in one row.
    blocks.push({ h: totalSize * 1.02 + 40 * u, put: (yy) => {
      bound('Total', 'total', { x: colX, y: yy, w: colW, h: totalSize * 1.02 }, { size: totalSize, weight: 800, lineHeight: 1 });
      bound('Total words', 'totalWords', { x: colX, y: yy + totalSize * 1.02, w: colW, h: 34 * u }, { size: 26 * u, weight: 800, color: SOFT, case: 'upper', letterSpacing: 2 * u, valign: 'top' });
    } });
    if (metrics.length) {
      const perRow = 2;
      const rows = Math.ceil(metrics.length / perRow);
      blocks.push({ h: rows * metricRowH, put: (yy) => metrics.forEach((m, i) => metric(m, colX + (i % perRow) * (colW / perRow), yy + Math.floor(i / perRow) * metricRowH, colW / perRow)) });
    }
  } else {
    // Under a map: the total first in one row with the counts (it leads, a little larger).
    const n = Math.min(3, metrics.length);
    const shown = metrics.slice(0, n);
    const totalW = colW * (n >= 3 ? 0.3 : 0.36);
    const cw = (colW - totalW) / n;
    const tSize = numSize * 1.35;
    blocks.push({ h: Math.max(tSize * 1.05 + 70 * u, metricRowH), put: (yy) => {
      bound('Total', 'total', { x: colX, y: yy, w: totalW - 14 * u, h: tSize * 1.05 }, { size: tSize, weight: 800, lineHeight: 1 });
      bound('Total words', 'totalWords', { x: colX, y: yy + tSize * 1.05, w: totalW - 14 * u, h: 64 * u }, { size: 18 * u, weight: 800, color: SOFT, case: 'upper', letterSpacing: 1 * u, fit: 'wrap', lineHeight: 1.15, valign: 'top' });
      shown.forEach((m, i) => metric(m, colX + totalW + i * cw, yy + (tSize * 1.05 - numSize * 1.1), cw));
    } });
  }
  if (preset !== 'clean') blocks.push({ h: 44 * u, put: (yy) => bound('Busiest hour', 'busiest', { x: colX, y: yy, w: colW, h: 36 * u }, { size: 26 * u, weight: 700, color: WHITE }) });
  // A square or 4:5 breakdown: the states and the chart in a column beside the map (side, set below).
  // Landscape: in a strip under the map, side by side.
  const beside = preset === 'breakdown' && !tall;
  const side = {};
  if (beside) blocks.push({ h: 0, put: () => {
    const { x, y: y0, w, h } = side;
    const rowH = 20 * u * 1.75;
    const title = (name, words, box) => text(name, box, words, { size: 19 * u, weight: 800, color: SOFT, case: 'upper', letterSpacing: 1.5 * u });
    const words = info.per === 'day' ? 'Issued each day' : 'Issued each hour';
    if (landscape) {
      const cw = w * 0.6;
      title('Chart title', words, { x, y: y0, w: cw, h: 30 * u });
      add('replay', { name: 'Warnings by hour', box: { x, y: y0 + 34 * u, w: cw, h: h - 34 * u }, replay: { kind: 'bars', per: 'auto' }, style: { color: SOFT, accent: ACCENT, size: 18 * u } });
      const sx = x + cw + 40 * u;
      title('States title', 'By state', { x: sx, y: y0, w: x + w - sx, h: 30 * u });
      add('replay', { name: 'Warnings by state', box: { x: sx, y: y0 + 34 * u, w: x + w - sx, h: h - 34 * u }, replay: { kind: 'states' }, style: { color: WHITE, accent: ACCENT, size: 20 * u } });
      return;
    }
    const statesH = Math.min(info.states || 1, 5) * rowH;
    title('Chart title', words, { x, y: y0, w, h: 30 * u });
    const chartH = Math.max(90 * u, h - 34 * u - 22 * u - 34 * u - statesH);
    add('replay', { name: 'Warnings by hour', box: { x, y: y0 + 34 * u, w, h: chartH }, replay: { kind: 'bars', per: 'auto' }, style: { color: SOFT, accent: ACCENT, size: 18 * u } });
    const sy = y0 + 34 * u + chartH + 22 * u;
    title('States title', 'By state', { x, y: sy, w, h: 30 * u });
    add('replay', { name: 'Warnings by state', box: { x, y: sy + 34 * u, w, h: Math.min(statesH, y0 + h - sy - 34 * u) }, replay: { kind: 'states' }, style: { color: WHITE, accent: ACCENT, size: 20 * u } });
  } });
  if (preset === 'breakdown' && !beside) {
    const chartH = (tall ? 250 : landscape ? 200 : square ? 104 : 170) * u;
    const sideBySide = !landscape;
    const statesRows = Math.min(info.states || 1, landscape ? 6 : tall ? 6 : square ? 4 : 5);
    const statesH = statesRows * 22 * u * 1.75;
    blocks.push({ h: 34 * u + (sideBySide ? Math.max(chartH, statesH) : chartH + 34 * u + 14 * u + statesH) + 10 * u, put: (yy) => {
      const cw = sideBySide ? colW * 0.6 : colW;
      text('Chart title', { x: colX, y: yy, w: cw, h: 30 * u }, info.per === 'day' ? 'Warnings issued each day' : 'Warnings issued each hour', { size: 20 * u, weight: 800, color: SOFT, case: 'upper', letterSpacing: 1.5 * u });
      add('replay', { name: 'Warnings by hour', box: { x: colX, y: yy + 34 * u, w: cw, h: chartH }, replay: { kind: 'bars', per: 'auto' }, style: { color: SOFT, accent: ACCENT, size: 20 * u } });
      const sx = sideBySide ? colX + cw + 36 * u : colX;
      const sy = sideBySide ? yy : yy + 34 * u + chartH + 14 * u;
      const sw = sideBySide ? colW - cw - 36 * u : colW;
      text('States title', { x: sx, y: sy, w: sw, h: 30 * u }, 'By state', { size: 20 * u, weight: 800, color: SOFT, case: 'upper', letterSpacing: 1.5 * u });
      add('replay', { name: 'Warnings by state', box: { x: sx, y: sy + 34 * u, w: sw, h: statesH }, replay: { kind: 'states' }, style: { color: WHITE, accent: ACCENT, size: 22 * u } });
    } });
  }
  const legendH = (colorBy === 'time' ? 76 : 70) * u;
  const legend = (box) => add('replay', { name: 'Legend', box, replay: { kind: 'legend' }, style: { color: SOFT, size: 19 * u } });
  const note = (box) => bound('Note', 'note', box, { size: 17 * u, weight: 500, color: FAINT, fit: 'wrap', lineHeight: 1.3, valign: 'top' });
  if (square && preset !== 'clean') {
    // A square: the legend and the note side by side (the room goes to the map).
    const lw = colW * 0.5;
    blocks.push({ h: Math.max(legendH, 92 * u), put: (yy) => {
      legend({ x: colX, y: yy, w: lw - 20 * u, h: legendH - 10 * u });
      note({ x: colX + lw, y: yy, w: colW - lw, h: 88 * u });
    } });
  } else {
    blocks.push({ h: legendH, put: (yy) => legend({ x: colX, y: yy, w: colW, h: legendH - 10 * u }) });
    if (preset !== 'clean') blocks.push({ h: 64 * u, put: (yy) => note({ x: colX, y: yy, w: colW, h: 56 * u }) });
  }

  const gap = (landscape ? 26 : square ? 12 : 16) * u;
  const need = blocks.reduce((a, b) => a + b.h, 0) + gap * (blocks.filter((b) => b.h > 0).length - 1);
  let map;
  const makeMap = (box) =>
    add('map', {
      name: 'Warnings map',
      box,
      map: {
        // (Every warning counted is in view: the whole frame's box, in every shape.)
        view: viewFor(info.box || [-104, 29, -88, 38], [box.w, box.h], 0.08),
        basemap: preset === 'clean' ? 'terrain' : 'plain',
        look: null, layers: [], link: null, labels: true, stateLabels: preset !== 'clean', roads: false,
        replay: { layers: {}, camera: { mode: 'fixed' } },
        cityScale: 0.78,
        cityThin: preset === 'breakdown' ? 1.6 : 2,
      },
      style: { radius: 0, stroke: null, strokeW: 0 },
    });
  if (landscape) {
    // The map first (under everything), then the column from the header down.
    const stripH = beside ? 300 * u : 0;
    if (beside) Object.assign(side, { x: sideW + 48 * u, y: H - stripH + 28 * u, w: W - sideW - 48 * u - pad, h: stripH - 28 * u - 56 * u });
    map = makeMap({ ...mapBox, h: H - stripH });
    els.unshift(els.pop());
    let yy = headerBottom;
    for (const b of blocks) {
      b.put(yy);
      if (b.h > 0) yy += b.h + gap;
    }
  } else {
    // The map between the header and the panel; the panel ends above the foot.
    const panelTop = footY - 24 * u - need;
    const box = { x: 0, y: headerBottom, w: beside ? Math.round(W * 0.6) : W, h: Math.max(200 * u, panelTop - 24 * u - headerBottom) };
    if (beside) Object.assign(side, { x: box.w + 30 * u, y: box.y + 8 * u, w: W - pad - box.w - 30 * u, h: box.h - 8 * u });
    map = makeMap(box);
    els.unshift(els.pop());
    let yy = panelTop;
    for (const b of blocks) {
      b.put(yy);
      if (b.h > 0) yy += b.h + gap;
    }
  }
  credit(map.id);
  return { elements: els, background: { type: 'solid', color: BG }, colorBy };
}

// The whole composition: made in `format`, with every other shape's own layout as a variant.
export function frameDocument(preset, format, info) {
  const f = SIZES[format] ? format : '4x5';
  const [w, h] = SIZES[f];
  const main = frameComposition(preset, [w, h], info);
  const doc = newComposition({ format: f, kind: 'graphic' });
  const tpl = newElement('template', { id: 'template', name: 'Template', locked: true, hidden: true, box: { x: 0, y: 0, w, h } });
  const variants = {};
  for (const g of FRAME_SHAPES) {
    if (g === f) continue;
    const [fw, fh] = SIZES[g];
    const other = frameComposition(preset, [fw, fh], info);
    if (other.elements.length !== main.elements.length || other.elements.some((e, i) => e.type !== main.elements[i].type)) continue;
    const mapI = main.elements.findIndex((e) => e.type === 'map');
    variants[g] = {
      size: [fw, fh],
      k: Math.min(fw, fh) / Math.min(w, h),
      boxes: Object.fromEntries(main.elements.map((e, i) => [e.id, other.elements[i].box])),
      views: { [main.elements[mapI].id]: other.elements[mapI].map.view },
    };
  }
  return {
    ...doc,
    name: `Tornado warnings, ${info.title}`,
    canvas: { ...doc.canvas, background: main.background },
    variants,
    replay: { date: info.date, preset, frame: true, look: { warnings: { colorBy: main.colorBy } }, layers: { radar: false, reports: false } },
    replayTemplate: { preset, date: info.date, ids: main.elements.map((e) => e.id) },
    elements: [tpl, ...main.elements],
  };
}
