// Tornado replay's starting compositions (docs/tornado-replay-plan.md): four presets, each laid out
// for every shape (16:9, 9:16, 1:1, 4:5) as that shape's own layout, the same pieces in each. Every
// piece is an ordinary Studio element: the map(s) drawing the event's radar (map.replay.product),
// text (some bound to the replay: the clock, the scan, the NWS's words), the facts as plain text
// (the event page's own, editable), the legend, the credit and your brand.
//
// tornadoDocument(preset, format, info) -> a composition document with doc.replayTemplate
// info: { date (the event's slug), place, dateText, rating, box: [w, s, e, n], facts: [[label, value]],
//         switchAt (ms: when the NWS first said a tornado was observed, or null), dualPol, playback }
// No DOM: tested in Node (scripts/test-tornado.mjs).

import { newElement, newComposition, SIZES } from '../composition/document.js';
import { DEFAULT_PLAYBACK } from '../outbreak/clock.js';
import { viewFor } from '../outbreak/document.js';

export const TORNADO_PRESETS = [
  { id: 'cinematic', label: 'Cinematic', blurb: 'The radar full frame, the NWS’s words as they came, the facts at the end' },
  { id: 'split', label: 'Reflectivity and velocity', blurb: 'The hook and the couplet side by side (stacked in tall shapes)' },
  { id: 'debris', label: 'Debris signature', blurb: 'Reflectivity, then correlation coefficient from when the NWS said a tornado was observed', needs: 'dualPol' },
  { id: 'facts', label: 'Facts alongside', blurb: 'The loop with the event’s facts beside it all along' },
];
export const TORNADO_SHAPES = ['16x9', '9x16', '1x1', '4x5'];
export const presetsFor = (info) => TORNADO_PRESETS.filter((p) => p.needs !== 'dualPol' || (info.dualPol && info.switchAt != null));
// The video's length: a little slower than Outbreak Replay (one storm, every scan), a longer close
// (facts to read).
export const TORNADO_PLAYBACK = { ...DEFAULT_PLAYBACK, open: 3, replay: 30, close: 8 };
export const MAX_FACTS = 6;

const FONT = 'inter';
const WHITE = '#f8fafc';
const SOFT = 'rgba(226,232,240,0.78)';
const FAINT = 'rgba(226,232,240,0.62)';
const ACCENT = '#ff3b3b';
const PRODUCT_LABEL = { ref: 'Reflectivity', vel: 'Velocity', cc: 'Correlation coefficient' };

// "EF5 TORNADO", or "TORNADO · NOT YET RATED" (the event page's own rating, never guessed).
export const kickerOf = (rating) => (/^EF\d/.test(rating || '') ? `${rating.split(' ')[0]} TORNADO` : `TORNADO · ${String(rating || 'not yet rated').toUpperCase()}`);

// A map's view that frames the box in the part of the map left clear of type: the free height
// between `top` and `bottom` pixels (the latitude span grows by the same degrees per pixel).
export function viewIn(box, [w, h], top = 0, bottom = 0, pad = 0.08) {
  const free = Math.max(h * 0.35, h - top - bottom);
  const v = viewFor(box, [w, free], pad);
  const dpp = (v.n - v.s) / free;
  return { ...v, n: +(v.n + (h - free === top + bottom ? top : ((h - free) * top) / Math.max(1, top + bottom)) * dpp).toFixed(4), s: +(v.s - (h - free === top + bottom ? bottom : ((h - free) * bottom) / Math.max(1, top + bottom)) * dpp).toFixed(4) };
}

// One preset in one shape: { elements, background }.
export function tornadoComposition(preset, [W, H], info) {
  const u = Math.min(W, H) / 1080;
  const landscape = W / H > 1.25;
  const tall = H / W > 1.5;
  const pad = (landscape ? 64 : 56) * u;
  const pb = { ...TORNADO_PLAYBACK, ...(info.playback || {}) };
  const tOpen = pb.open;
  const tClose = pb.open + pb.replay;
  const facts = (info.facts || []).slice(0, MAX_FACTS);
  const els = [];
  const add = (type, props) => {
    const e = newElement(type, props);
    els.push(e);
    return e;
  };
  const text = (name, box, words, style = {}, extra = {}) =>
    add('text', { name, box, text: words, ...extra, style: { font: FONT, size: 40 * u, weight: 700, color: WHITE, align: 'left', valign: 'middle', lineHeight: 1.1, letterSpacing: 0, case: 'none', fill: null, padding: 0, radius: 0, stroke: null, strokeW: 0, shadow: true, fit: 'shrink', ...style } });
  const bound = (name, kind, box, style = {}, extra = {}) => text(name, box, '', style, { source: { replay: kind }, ...extra });
  const scrim = (name, box, stops) => add('rect', { name, box, style: { fill: null, stroke: null, strokeW: 0, radius: 0, shadow: false, gradient: { angle: 90, stops } } });
  const fadeOut = (until) => ({ replayRole: 'open', time: { from: 0, to: until }, anim: { in: { kind: 'none', dur: 0 }, out: { kind: 'fade', dur: 0.6 } } });
  const fadeIn = (from) => ({ replayRole: 'close', time: { from, to: null }, anim: { in: { kind: 'fade', dur: 0.8 }, out: { kind: 'none', dur: 0 } } });
  const during = pb.close > 0 ? { replayRole: 'replay', time: { from: 0, to: tClose }, anim: { in: { kind: 'none', dur: 0 }, out: { kind: 'fade', dur: 0.5 } } } : {};

  // ---------- Where everything goes (worked out first: each map frames the event in what its
  // type leaves clear).
  const split = preset === 'split';
  const side = preset === 'facts';
  const boxy = !tall && !landscape; // 1:1 and 4:5: the clock goes top right, the title beside it
  const lh = 128 * u; // a legend's height (two rows of warnings, the color bar, its values and units)
  const footY = H - (tall ? 190 : landscape ? 48 : 92) * u;
  // Split: a band for the title, clock and words; the two maps under it (side by side, stacked in
  // 9:16), down to the credit, which sits on the dark below them.
  const bandH = (landscape ? 260 : tall ? 650 : 300) * u;
  const mapsEnd = footY - 14 * u;
  let boxes;
  if (split) {
    const mh = mapsEnd - bandH;
    boxes = !tall
      ? [{ x: 0, y: bandH, w: W / 2, h: mh }, { x: W / 2, y: bandH, w: W / 2, h: mh }]
      : [{ x: 0, y: bandH, w: W, h: Math.round(mh / 2) }, { x: 0, y: bandH + Math.round(mh / 2), w: W, h: mh - Math.round(mh / 2) }];
  } else if (side) boxes = [landscape ? { x: 0, y: 0, w: Math.round(W * 0.62), h: H } : { x: 0, y: 0, w: W, h: Math.round(H * (tall ? 0.6 : 0.56)) }];
  else boxes = [{ x: 0, y: 0, w: W, h: H }];
  const products = split ? ['ref', 'vel'] : ['ref'];
  const mapArea = side ? boxes[0] : { x: 0, y: 0, w: W, h: H };

  // The legends: on each map, bottom left (16:9 single map: bottom right, clear of the words).
  const legendBoxes = boxes.map((b) => {
    const lw = Math.min(520 * u, b.w - pad * 2);
    if (split) return { x: b.x + pad * 0.6, y: b.y + b.h - lh - 22 * u, w: lw, h: lh };
    if (landscape && !side) return { x: b.x + b.w - pad - lw, y: b.h - 150 * u - lh, w: lw, h: lh };
    return { x: pad, y: b.h - (side ? (landscape ? 110 : 40) : tall ? 330 : 150) * u - lh, w: lw, h: lh };
  });
  // The NWS's words: in the band (split), else just above the legend (16:9: beside it).
  const capBox = split
    ? landscape
      ? { x: W * 0.45, y: 196 * u, w: W * 0.55 - pad, h: 46 * u }
      : tall
        ? { x: pad, y: bandH - 116 * u, w: W - pad * 2, h: 96 * u }
        : { x: pad, y: bandH - 62 * u, w: W - pad * 2, h: 48 * u }
    : landscape && !side
      ? { x: pad, y: mapArea.h - 210 * u, w: W * 0.62 - pad * 2, h: 50 * u }
      : tall
        ? { x: pad, y: legendBoxes[0].y - 116 * u, w: W - pad * 2, h: 96 * u }
        : { x: pad, y: legendBoxes[0].y - 62 * u, w: (side ? mapArea.w : W) - pad * 2, h: 50 * u };
  // What each map keeps clear, top and bottom, in pixels. Split: both maps show the same ground
  // (to compare the two products), the label at the top, the legend over a corner.
  const reserve = boxes.map((b, i) =>
    split
      ? [64 * u, lh * 0.5]
      : [(side ? (landscape ? 300 : 230) : tall ? 560 : landscape ? 230 : 240) * u, b.h - Math.min(capBox.y, legendBoxes[i].y) + 16 * u].map((r) => (side && !landscape ? r * 0.6 : r)),
  );
  // (Facts alongside, 9:16 and 4:5: a shorter map, so the type may lie over the event's margin.)
  const views = boxes.map((b, i) => viewIn(info.box, [b.w, b.h], reserve[i][0], reserve[i][1]));
  if (split) views[1] = views[0];

  // ---------- The map(s).
  const maps = boxes.map((box, i) =>
    add('map', {
      name: split ? `Map: ${PRODUCT_LABEL[products[i]]}` : 'Radar map',
      box,
      map: {
        view: views[i],
        basemap: 'night', look: null, layers: [], link: null, labels: true, stateLabels: false, roads: true,
        replay: { layers: {}, camera: { mode: 'fixed' }, dim: 0.15, product: products[i], ...(preset === 'debris' && info.switchAt != null ? { switch: { to: 'cc', at: info.switchAt } } : {}) },
        cityScale: 0.8,
        cityThin: 1.2,
      },
      style: { radius: 0, stroke: split && i === 1 ? 'rgba(255,255,255,0.35)' : null, strokeW: split && i === 1 ? 2 * u : 0 },
    }),
  );

  // Shade under the type (split: the band itself, and the foot under the maps).
  const topH = (tall ? 660 : landscape ? (side ? 400 : 260) : 320) * u;
  const botH = (tall ? 760 : landscape ? 300 : 380) * u;
  if (split) {
    add('rect', { name: 'Shade, top', box: { x: 0, y: 0, w: W, h: bandH }, style: { fill: '#05080f', stroke: null, strokeW: 0, radius: 0, shadow: false, gradient: null } });
    add('rect', { name: 'Shade, bottom', box: { x: 0, y: mapsEnd, w: W, h: H - mapsEnd }, style: { fill: '#05080f', stroke: null, strokeW: 0, radius: 0, shadow: false, gradient: null } });
  } else {
    // (Held dark under the type, then off: radar is busy and bright.)
    scrim('Shade, top', { x: 0, y: 0, w: mapArea.w, h: topH }, [[0, 'rgba(3,6,12,0.9)'], [0.6, 'rgba(3,6,12,0.72)'], [1, 'rgba(3,6,12,0)']]);
    scrim('Shade, bottom', { x: 0, y: mapArea.h - botH, w: mapArea.w, h: botH }, [[0, 'rgba(3,6,12,0)'], [0.4, 'rgba(3,6,12,0.7)'], [1, 'rgba(3,6,12,0.88)']]);
  }

  // ---------- Title: the rating, the place, the date.
  const titleSize = (tall ? 80 : landscape ? 60 : 56) * u;
  const top = tall ? 150 * u : pad;
  const colW = side && landscape ? mapArea.w - pad * 2 : landscape ? W * 0.55 : boxy ? W * 0.6 - pad : W - pad * 2;
  text('Kicker', { x: pad, y: top, w: colW, h: 32 * u }, kickerOf(info.rating), { size: 24 * u, weight: 800, color: ACCENT, letterSpacing: 3 * u, shadow: false });
  text('Title', { x: pad, y: top + 40 * u, w: colW, h: titleSize * 1.2 }, info.place, { size: titleSize, weight: 800 });
  text('Second line', { x: pad, y: top + 48 * u + titleSize * 1.2, w: colW, h: 38 * u }, info.dateText, { size: 30 * u, weight: 600, color: SOFT });

  // ---------- The clock, and the scan shown (its radar, product and own time).
  const clockSize = (tall ? 84 : boxy ? 52 : 64) * u;
  const clockRight = (landscape && !side) || boxy;
  const clockW = boxy ? W * 0.4 - pad : 560 * u;
  const clockBox = clockRight
    ? { x: W - pad - clockW, y: top + 4 * u, w: clockW, h: clockSize * 1.2 }
    : { x: pad, y: top + 60 * u + titleSize * 1.2 + 44 * u, w: colW, h: clockSize * 1.2 };
  bound('Clock', 'clock', clockBox, { size: clockSize, weight: 800, align: clockRight ? 'right' : 'left' });
  bound('Radar time', 'scan', { x: clockBox.x, y: clockBox.y + clockBox.h + 4 * u, w: clockBox.w, h: 30 * u }, { size: 22 * u, weight: 600, color: FAINT, align: clockRight ? 'right' : 'left', shadow: false });
  // Split: what each map shows, on the map.
  if (split)
    maps.forEach((m, i) => {
      const b = m.box;
      text(`Label: ${PRODUCT_LABEL[products[i]]}`, { x: b.x + pad * 0.6, y: b.y + 16 * u, w: b.w - pad * 1.2, h: 40 * u }, PRODUCT_LABEL[products[i]], { size: 28 * u, weight: 800, case: 'upper', letterSpacing: 2 * u });
    });

  // ---------- The NWS's words as they came: each warning's issuance and each "tornado observed",
  // PDS or emergency, for a few seconds.
  bound('Caption', 'callout', capBox, { size: (tall ? 36 : 30) * u, weight: 800, color: '#ffe4e4', fit: tall ? 'wrap' : 'shrink', lineHeight: 1.2, align: split && landscape ? 'right' : 'left' });

  // ---------- Legend: the warnings, and the color bar of the map's product (follows a switch), on a
  // dark card so the map's places never run through it.
  maps.forEach((m, i) => {
    const lb = legendBoxes[i];
    const which = split ? `: ${PRODUCT_LABEL[products[i]]}` : '';
    add('rect', { name: `Legend card${which}`, box: { x: lb.x - 14 * u, y: lb.y - 10 * u, w: lb.w + 28 * u, h: lb.h + 14 * u }, style: { fill: 'rgba(3,6,12,0.78)', stroke: null, strokeW: 0, radius: 12 * u, shadow: false, gradient: null } });
    add('replay', { name: `Legend${which}`, box: lb, replay: { kind: 'legend', radar: true, map: m.id }, style: { color: SOFT, size: (lb.w < 480 * u ? 17 : 19) * u } });
  });

  // ---------- The facts (the event page's, as plain text: edit or delete any of them).
  // (Facts alongside: the panel's rows go with the replay, the closing card has its own.)
  const rowsIn = (area, rowH, labelW, delay, withRoles, name = 'Fact') => {
    facts.forEach(([label, value], i) => {
      const y = area.y + i * rowH;
      const role = withRoles ? fadeIn(delay + 0.15 * i) : during;
      // (labelW 0: the label above its value, for a narrow column.)
      const over = labelW === 0;
      const lab = 28 * u;
      text(`${name} ${i + 1}: label`, { x: area.x, y, w: over ? area.w : labelW, h: over ? lab : rowH - 10 * u }, label, { size: 20 * u, weight: 700, color: SOFT, case: 'upper', letterSpacing: 1.5 * u, valign: 'top', shadow: false }, role);
      // (Two lines fit the row: a long value never runs into the next.)
      const vh = rowH - 10 * u - (over ? lab : 0);
      const vs = Math.min((tall ? 30 : 26) * u, (vh - 2 * u) / 2.5);
      text(`${name} ${i + 1}`, over ? { x: area.x, y: y + lab, w: area.w, h: vh } : { x: area.x + labelW + 16 * u, y, w: area.w - labelW - 16 * u, h: vh }, value, { size: vs, weight: 700, valign: 'top', fit: 'wrap', lineHeight: 1.2 }, role);
    });
  };
  if (side) {
    const p = landscape ? { x: mapArea.w + pad * 0.75, y: pad, w: W - mapArea.w - pad * 1.5, h: H - pad * 2 - 60 * u } : { x: pad, y: mapArea.h + 36 * u, w: W - pad * 2, h: H - mapArea.h - (tall ? 260 : 150) * u };
    add('rect', { name: 'Facts panel', box: landscape ? { x: mapArea.w, y: 0, w: W - mapArea.w, h: H } : { x: 0, y: mapArea.h, w: W, h: H - mapArea.h }, style: { fill: '#0a1020', stroke: null, strokeW: 0, radius: 0, shadow: false, gradient: null } });
    text('Facts title', { x: p.x, y: p.y, w: p.w, h: 40 * u }, 'Fast facts', { size: 24 * u, weight: 800, color: ACCENT, case: 'upper', letterSpacing: 2.5 * u, shadow: false }, during);
    const rowH = Math.min((tall ? 118 : landscape ? 140 : 96) * u, (p.h - 60 * u) / Math.max(1, facts.length));
    rowsIn({ x: p.x, y: p.y + 60 * u, w: p.w }, rowH, landscape ? 0 : p.w * 0.32, 0, false);
  }

  // ---------- Credit and your name, at the foot.
  const footW = (side && landscape ? mapArea.w : W) - pad * 2;
  add('credit', { name: 'Data sources', source: { map: maps[0].id, replay: true }, box: { x: pad, y: footY, w: footW - (landscape && !side ? 360 * u : 0), h: 32 * u }, style: { size: 16 * u, weight: 500, color: FAINT, fill: null, align: 'left', padding: 0, fit: 'shrink', radius: 0, font: FONT } });
  text('Your name', landscape ? (side ? { x: W - pad - 340 * u, y: footY, w: 340 * u, h: 32 * u } : { x: W - pad - 340 * u, y: footY, w: 340 * u, h: 32 * u }) : { x: pad, y: footY + 36 * u, w: W - pad * 2, h: 30 * u }, '', { size: 20 * u, weight: 800, color: SOFT, align: landscape ? 'right' : 'left', shadow: false }, { source: { brand: 'name' } });

  // ---------- Opening: the place, the date and the rating, over the radar already running.
  if (tOpen > 0) {
    // (Tall: room for the place on two lines.)
    const ob = tall ? { x: pad, y: H / 2 - 170 * u, w: W - pad * 2, h: 240 * u } : { x: pad, y: H / 2 - 130 * u, w: W - pad * 2, h: 150 * u };
    add('rect', { name: 'Opening shade', box: { x: 0, y: 0, w: W, h: H }, ...fadeOut(tOpen), style: { fill: 'rgba(3,6,12,0.55)', stroke: null, strokeW: 0, radius: 0, shadow: false, gradient: null } });
    text('Opening kicker', { x: pad, y: ob.y - 56 * u, w: W - pad * 2, h: 44 * u }, kickerOf(info.rating), { size: 30 * u, weight: 800, color: ACCENT, align: 'center', letterSpacing: 3 * u }, fadeOut(tOpen));
    text('Opening title', ob, info.place, { size: (tall ? 96 : 88) * u, weight: 800, align: 'center', fit: tall ? 'wrap' : 'shrink' }, fadeOut(tOpen));
    text('Opening line', { x: pad, y: ob.y + ob.h + 12 * u, w: W - pad * 2, h: 48 * u }, info.dateText, { size: 36 * u, weight: 600, color: SOFT, align: 'center' }, fadeOut(tOpen));
  }
  // ---------- Closing: the facts card (Facts alongside: its own, the panel's go with the replay).
  if (pb.close > 0) {
    add('rect', { name: 'Closing shade', box: { x: 0, y: 0, w: W, h: H }, ...fadeIn(tClose), style: { fill: 'rgba(3,6,12,0.86)', stroke: null, strokeW: 0, radius: 0, shadow: false, gradient: null } });
    const cw = landscape ? Math.min(W - pad * 2, 1200 * u) : W - pad * 2;
    const cx = (W - cw) / 2;
    const rowH = (tall ? 120 : landscape ? 74 : 92) * u;
    const blockH = 70 * u + 70 * u + facts.length * rowH;
    const cy = Math.max(top, (H - blockH) / 2 - (tall ? 60 : 20) * u);
    text('Closing title', { x: cx, y: cy, w: cw, h: 70 * u }, info.place, { size: (tall ? 64 : 56) * u, weight: 800 }, fadeIn(tClose));
    text('Closing kicker', { x: cx, y: cy + 74 * u, w: cw, h: 40 * u }, `${kickerOf(info.rating)} · ${String(info.dateText || '').toUpperCase()}`, { size: 24 * u, weight: 800, color: ACCENT, letterSpacing: 2.5 * u, shadow: false }, fadeIn(tClose + 0.1));
    rowsIn({ x: cx, y: cy + 140 * u, w: cw }, rowH, landscape ? 300 * u : cw * 0.34, tClose + 0.3, true, side ? 'Closing fact' : 'Fact');
    bound('Closing note', 'note', { x: cx, y: Math.min(H - (tall ? 300 : 170) * u, cy + 150 * u + facts.length * rowH), w: cw, h: 70 * u }, { size: 22 * u, weight: 500, color: SOFT, align: 'left', fit: 'wrap', lineHeight: 1.3, shadow: false }, fadeIn(tClose + 0.6));
  }
  // The replay's own type comes in as the opening goes, and steps aside for the closing; the words
  // and legends show through the replay.
  const body = tOpen > 0 || pb.close > 0 ? { replayRole: 'body', time: { from: tOpen > 0 ? Math.max(0, tOpen - 0.4) : 0, to: pb.close > 0 ? tClose : null }, anim: { in: { kind: tOpen > 0 ? 'fade' : 'none', dur: 0.6 }, out: { kind: pb.close > 0 ? 'fade' : 'none', dur: 0.5 } } } : null;
  for (const e of els) {
    if (body && (['Kicker', 'Title', 'Second line', 'Clock', 'Radar time'].includes(e.name) || e.name.startsWith('Label: '))) Object.assign(e, body);
    else if (during.time && (e.name === 'Caption' || e.name.startsWith('Legend'))) Object.assign(e, during);
  }
  return { elements: els, background: { type: 'solid', color: '#05080f' } };
}

// The whole composition: made in `format`, with every other shape's own layout as a variant.
export function tornadoDocument(preset, format, info) {
  const [w, h] = SIZES[format] || SIZES['16x9'];
  const main = tornadoComposition(preset, [w, h], info);
  const doc = newComposition({ format, kind: 'video' });
  const tpl = newElement('template', { id: 'template', name: 'Template', locked: true, hidden: true, box: { x: 0, y: 0, w, h } });
  const variants = {};
  for (const f of TORNADO_SHAPES) {
    if (f === format) continue;
    const [fw, fh] = SIZES[f];
    const other = tornadoComposition(preset, [fw, fh], info);
    if (other.elements.length !== main.elements.length || other.elements.some((e, i) => e.type !== main.elements[i].type || e.name !== main.elements[i].name)) continue;
    variants[f] = {
      size: [fw, fh],
      k: Math.min(fw, fh) / Math.min(w, h),
      boxes: Object.fromEntries(main.elements.map((e, i) => [e.id, other.elements[i].box])),
      // Each shape frames the event for itself (every map).
      views: Object.fromEntries(main.elements.map((e, i) => [e, other.elements[i]]).filter(([e]) => e.type === 'map').map(([e, o]) => [e.id, o.map.view])),
    };
  }
  const playback = { ...TORNADO_PLAYBACK, ...(info.playback || {}) };
  return {
    ...doc,
    name: `${info.place}, ${info.dateText}`,
    canvas: { ...doc.canvas, background: main.background },
    variants,
    replay: { date: info.date, tornado: true, preset, playback, look: {}, layers: {} },
    replayTemplate: { preset, date: info.date, tornado: true, ids: main.elements.map((e) => e.id) },
    elements: [tpl, ...main.elements],
  };
}
