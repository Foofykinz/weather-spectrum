// Ten more starting points (owner's brief, 2026-12-08: docs/studio-sixteen-plan.md), each its own
// composition in every shape, not a colorway of the first six (wireframe distances checked: see
// docs/studio-sixteen-progress.md). The same contract as graphicStarts.js: per shape the map and
// the room its weather is framed in, the headline, description, brand and credit, abstract decor,
// `keyed` (the key's place when the graphic's key must show), `fc` (a custom forecast's designation
// and times) and `wf` (a time frame's number). Several use the map's layering
// (src/studio/mapLayering.js): a see-through ground over the page, a mask, an edge fade, the
// imagery's color taken out. The weather's own colors are never a design setting.
// Decor may also be:
//   { photo: true }  a picture slot under the map (yours to fill: an empty slot draws nothing in an
//                    export, and saving says so). A picture you put in it stays when you switch.
//   { inset: { zoom } }  a closer view: a second map of the same data, framed closer on the weather
//   { label: 'text' }  a small caption (text you can edit)
// Sizes are composition pixels at 1080 on the short side.

import { named, T, grad, words, rect, panel, line, plain } from './startKit.js';

const shapes4 = (o) => o; // (for readability: { '4x5', '1x1', '9x16', '16x9' })
const frameRules = (F, ink, inset = 30) => [
  rect('Outer rule', { x: inset, y: inset, w: F[0] - inset * 2, h: F[1] - inset * 2 }, { fill: null, stroke: ink, strokeW: 3 }),
  rect('Inner rule', { x: inset + 10, y: inset + 10, w: F[0] - inset * 2 - 20, h: F[1] - inset * 2 - 20 }, { fill: null, stroke: ink, strokeW: 1 }),
];
// A plate's measured edge: ticks along the map's top and left edges (abstract: no scale is implied).
const ticks = (box, color, n = 12) => {
  const out = [];
  for (let i = 1; i < n; i++) {
    const x = Math.round(box.x + (box.w * i) / n);
    out.push(rect(`Tick (top ${i})`, { x, y: box.y - 14, w: 1.5, h: i % 3 ? 8 : 14 }, { fill: color }));
  }
  const m = Math.round((n * box.h) / box.w);
  for (let i = 1; i < m; i++) {
    const y = Math.round(box.y + (box.h * i) / m);
    out.push(rect(`Tick (left ${i})`, { x: box.x - 14, y, w: i % 3 ? 8 : 14, h: 1.5 }, { fill: color }));
  }
  return out;
};

// ---------- 7. Editorial: a magazine page. An off-centre map column bleeding off the page, the
// land laid straight on the paper (no water, no frame); a serif headline across the top, a narrow
// deck column, a folio rule.
const E = { paper: '#f3efe6', ink: '#1c1915', muted: '#5b544a', hair: '#cdc3b2' };
const editorial = {
  ...named('editorial'),
  styles: {
    background: { fill: E.paper, gradient: null },
    map: {
      style: { radius: 0, stroke: null, strokeW: 0 },
      map: { ...plain('#e0d8c8', E.paper, '#8c8172', '#2b2620'), layering: { mode: 'transparent', land: { show: true }, states: { color: '#8c8172', width: 1.2 }, labels: { color: '#2b2620', outline: E.paper }, frame: false, shade: 0 } },
    },
    headline: words('playfair', 800, 84, E.ink, { lineHeight: 1.02, letterSpacing: -1 }),
    description: words('lora', 400, 24, E.muted, { lineHeight: 1.45 }),
    brand: words('inter', 700, 16, E.ink, { case: 'upper', letterSpacing: 3 }),
    credit: words('inter', 500, 16, E.muted, { lineHeight: 1.3 }),
    key: { size: 18, scale: 1, color: E.ink, ownColor: true, fill: null, align: 'center' },
    times: words('inter', 600, 18, E.ink, { case: 'upper', letterSpacing: 1, lineHeight: 1.35 }),
    badge: words('inter', 700, 16, E.ink, { align: 'right', case: 'upper', letterSpacing: 2, border: E.ink, borderW: 1.5, radius: 0, valign: 'middle', hug: 12 }),
    total: words('playfair', 800, 120, E.ink, { lineHeight: 1, valign: 'top' }),
    totalWords: words('inter', 700, 16, E.muted, { case: 'upper', letterSpacing: 2, lineHeight: 1.3 }),
  },
  shapes: shapes4({
    '4x5': {
      brand: T(60, 46, 560, 16), headline: T(60, 112, 960, 84, 2, 1.02), description: T(60, 330, 280, 24, 12, 1.45), credit: T(60, 1210, 290, 16, 5, 1.3),
      map: { box: { x: 380, y: 312, w: 700, h: 1038 }, room: { x: 400, y: 340, w: 640, h: 900 }, fill: 0.94 },
      decor: [line('Folio rule', { x: 60, y: 84, w: 960 }, E.ink, 2), rect('Column rule', { x: 362, y: 330, w: 1.5, h: 980 }, { fill: E.hair }, false)],
      keyed: { anchor: 'bottom', key: { x: 400, y: 1216, w: 640, h: 100 }, room: { x: 400, y: 340, w: 640, h: 850 }, decor: [panel('Key panel', { x: 384, y: 1206, w: 696, h: 118 }, { fill: 'rgba(243,239,230,0.95)' })] },
      fc: { badge: { x: 640, y: 40, w: 380, h: 30 }, times: T(60, 790, 290, 18, 5, 1.35) },
      wf: { total: { x: 60, y: 786, w: 290, h: 124 }, words: T(60, 914, 290, 16, 2, 1.3), times: T(60, 976, 290, 18, 4, 1.35) },
    },
    '1x1': {
      brand: T(60, 38, 560, 16), headline: T(60, 100, 960, 72, 2, 1.02), description: T(60, 290, 280, 22, 10, 1.45), credit: T(60, 960, 290, 16, 4, 1.3),
      map: { box: { x: 380, y: 270, w: 700, h: 810 }, room: { x: 400, y: 296, w: 640, h: 700 }, fill: 0.94 },
      decor: [line('Folio rule', { x: 60, y: 74, w: 960 }, E.ink, 2), rect('Column rule', { x: 362, y: 290, w: 1.5, h: 750 }, { fill: E.hair }, false)],
      keyed: { anchor: 'bottom', key: { x: 400, y: 966, w: 640, h: 96 }, room: { x: 400, y: 296, w: 640, h: 650 }, decor: [panel('Key panel', { x: 384, y: 956, w: 696, h: 114 }, { fill: 'rgba(243,239,230,0.95)' })] },
      fc: { badge: { x: 640, y: 32, w: 380, h: 30 }, times: T(60, 640, 290, 18, 4, 1.35) },
      wf: { total: { x: 60, y: 636, w: 290, h: 104 }, words: T(60, 744, 290, 16, 2, 1.3), times: T(60, 800, 290, 18, 4, 1.35) },
    },
    '9x16': {
      brand: T(60, 130, 560, 16), headline: T(60, 196, 960, 96, 3, 1.02), description: T(60, 520, 640, 26, 4, 1.45), credit: T(60, 684, 960, 16, 2, 1.3),
      map: { box: { x: 300, y: 750, w: 780, h: 1170 }, room: { x: 330, y: 780, w: 720, h: 970 }, fill: 0.94 },
      decor: [line('Folio rule', { x: 60, y: 168, w: 960 }, E.ink, 2), rect('Column rule', { x: 282, y: 750, w: 1.5, h: 1090 }, { fill: E.hair }, false)],
      keyed: { anchor: 'bottom', key: { x: 330, y: 1774, w: 720, h: 100 }, room: { x: 330, y: 780, w: 720, h: 960 }, decor: [panel('Key panel', { x: 310, y: 1764, w: 770, h: 120 }, { fill: 'rgba(243,239,230,0.95)' })] },
      fc: { badge: { x: 640, y: 124, w: 380, h: 30 }, times: T(60, 770, 210, 18, 8, 1.35) },
      wf: { total: { x: 60, y: 766, w: 210, h: 120 }, words: T(60, 890, 210, 16, 3, 1.3), times: T(60, 970, 210, 18, 8, 1.35) },
    },
    '16x9': {
      brand: T(80, 64, 520, 16), headline: T(80, 130, 520, 76, 4, 1.02), description: T(1460, 130, 380, 22, 24, 1.45), credit: T(1460, 960, 380, 16, 4, 1.3),
      map: { box: { x: 660, y: 130, w: 760, h: 900 }, room: { x: 680, y: 150, w: 720, h: 860 }, fill: 0.94 },
      decor: [line('Folio rule', { x: 80, y: 100, w: 1760 }, E.ink, 2), rect('Column rule', { x: 640, y: 130, w: 1.5, h: 900 }, { fill: E.hair }, false), rect('Column rule 2', { x: 1440, y: 130, w: 1.5, h: 900 }, { fill: E.hair }, false)],
      keyed: { anchor: 'bottom', map: { x: 660, y: 130, w: 760, h: 760 }, key: { x: 666, y: 910, w: 748, h: 100 }, room: { x: 680, y: 150, w: 720, h: 720 }, decor: [panel('Key panel', { x: 660, y: 900, w: 760, h: 120 }, { fill: 'rgba(243,239,230,0.95)' })] },
      fc: { badge: { x: 80, y: 470, w: 520, h: 30 }, times: T(80, 520, 520, 18, 4, 1.35) },
      wf: { total: { x: 80, y: 470, w: 520, h: 120 }, words: T(80, 592, 520, 16, 1), times: T(80, 626, 520, 18, 3, 1.35) },
    },
  }),
};

// ---------- 8. Technical: a scientific plate. The map as a measured figure (boundaries over a dark
// field, no ground), ticks along its edge; a spec column of ruled entries in monospace.
const Q = { field: '#0a0e13', panel: '#0f151c', ink: '#e6edf3', muted: '#93a1ae', rule: 'rgba(140,170,190,0.45)' };
const techPlate = { '4x5': { x: 60, y: 110, w: 700, h: 1130 }, '1x1': { x: 60, y: 96, w: 700, h: 740 }, '9x16': { x: 40, y: 180, w: 700, h: 1540 }, '16x9': { x: 60, y: 100, w: 1300, h: 840 } };
const keyFrame = (box) => rect('Key frame', box, { fill: Q.panel, stroke: Q.rule, strokeW: 1.5 }, false);
const technical = {
  ...named('technical'),
  styles: {
    background: { fill: Q.field, gradient: null },
    map: {
      style: { radius: 0, stroke: 'rgba(140,170,190,0.6)', strokeW: 1.5 },
      map: { ...plain('#131c26', Q.field, '#6f8aa0', '#c9d4de'), layering: { mode: 'transparent', states: { color: '#7d97ad', width: 1.2 }, counties: { show: true, color: '#7d97ad', width: 0.5, opacity: 0.5 }, labels: { color: '#c9d4de', outline: Q.field }, frame: false, shade: 0 } },
    },
    headline: words('plexmono', 600, 34, Q.ink, { case: 'upper', letterSpacing: 0.5, lineHeight: 1.15 }),
    description: words('plex', 400, 20, Q.muted, { lineHeight: 1.45 }),
    brand: words('plexmono', 500, 16, Q.muted, { case: 'upper', letterSpacing: 2 }),
    credit: words('plexmono', 400, 16, Q.muted, { lineHeight: 1.3 }),
    key: { size: 18, scale: 1, color: Q.ink, ownColor: true, fill: null, align: 'center' },
    times: words('plexmono', 500, 18, Q.ink, { lineHeight: 1.35 }),
    badge: words('plexmono', 600, 16, Q.ink, { align: 'right', case: 'upper', letterSpacing: 1, border: Q.rule, borderW: 1.5, radius: 0, valign: 'middle', hug: 12 }),
    total: words('plexmono', 600, 88, Q.ink, { lineHeight: 1, valign: 'top' }),
    totalWords: words('plexmono', 500, 16, Q.muted, { case: 'upper', letterSpacing: 1.5, lineHeight: 1.3 }),
  },
  shapes: shapes4({
    '4x5': {
      brand: T(60, 46, 600, 16), headline: T(800, 110, 220, 34, 5, 1.15), description: T(800, 350, 220, 20, 16, 1.45), credit: T(60, 1270, 960, 16, 3, 1.3),
      map: { box: techPlate['4x5'], room: { x: 80, y: 130, w: 660, h: 1090 }, fill: 0.94 },
      decor: [line('Head rule', { x: 60, y: 80, w: 960 }, Q.rule, 1.5), line('Spec rule 1', { x: 800, y: 330, w: 220 }, Q.rule, 1.5), line('Spec rule 2', { x: 800, y: 846, w: 220 }, Q.rule, 1.5), line('Foot rule', { x: 60, y: 1256, w: 960 }, Q.rule, 1.5), ...ticks(techPlate['4x5'], Q.rule)],
      keyed: { anchor: 'top', map: { x: 60, y: 110, w: 700, h: 960 }, key: { x: 76, y: 1096, w: 928, h: 100 }, room: { x: 80, y: 130, w: 660, h: 920 }, decor: [keyFrame({ x: 60, y: 1086, w: 960, h: 120 })] },
      fc: { badge: { x: 640, y: 40, w: 380, h: 30 }, description: T(800, 350, 220, 20, 11, 1.45), times: T(800, 686, 220, 18, 6, 1.35) },
      wf: { description: T(800, 350, 220, 20, 8, 1.45), total: { x: 800, y: 596, w: 220, h: 96 }, words: T(800, 694, 220, 16, 2, 1.3), times: T(800, 742, 220, 18, 3, 1.35) },
    },
    '1x1': {
      brand: T(60, 38, 600, 16), headline: T(800, 96, 220, 30, 5, 1.15), description: T(800, 306, 220, 20, 12, 1.45), credit: T(60, 1004, 960, 16, 3, 1.3),
      map: { box: techPlate['1x1'], room: { x: 80, y: 116, w: 660, h: 700 }, fill: 0.94 },
      decor: [line('Head rule', { x: 60, y: 70, w: 960 }, Q.rule, 1.5), line('Spec rule 1', { x: 800, y: 290, w: 220 }, Q.rule, 1.5), line('Spec rule 2', { x: 800, y: 676, w: 220 }, Q.rule, 1.5), line('Foot rule', { x: 60, y: 990, w: 960 }, Q.rule, 1.5), ...ticks(techPlate['1x1'], Q.rule)],
      keyed: { anchor: 'top', key: { x: 76, y: 866, w: 928, h: 96 }, room: { x: 80, y: 116, w: 660, h: 700 }, decor: [keyFrame({ x: 60, y: 856, w: 960, h: 116 })] },
      fc: { badge: { x: 640, y: 32, w: 380, h: 30 }, description: T(800, 306, 220, 20, 5, 1.45), times: T(800, 466, 220, 18, 8, 1.35) },
      wf: { description: T(800, 306, 220, 20, 5, 1.45), total: { x: 800, y: 466, w: 220, h: 84 }, words: T(800, 552, 220, 16, 1), times: T(800, 584, 220, 18, 3, 1.35) },
    },
    '9x16': {
      brand: T(40, 120, 600, 16), headline: T(780, 180, 260, 34, 6, 1.15), description: T(780, 460, 260, 20, 22, 1.45), credit: T(40, 1770, 1000, 16, 4, 1.3),
      map: { box: techPlate['9x16'], room: { x: 60, y: 200, w: 660, h: 1500 }, fill: 0.94 },
      decor: [line('Head rule', { x: 40, y: 152, w: 1000 }, Q.rule, 1.5), line('Spec rule 1', { x: 780, y: 440, w: 260 }, Q.rule, 1.5), line('Spec rule 2', { x: 780, y: 1120, w: 260 }, Q.rule, 1.5), line('Foot rule', { x: 40, y: 1748, w: 1000 }, Q.rule, 1.5), ...ticks(techPlate['9x16'], Q.rule)],
      keyed: { anchor: 'top', map: { x: 40, y: 180, w: 700, h: 1380 }, key: { x: 56, y: 1594, w: 968, h: 100 }, room: { x: 60, y: 200, w: 660, h: 1340 }, decor: [keyFrame({ x: 40, y: 1584, w: 1000, h: 120 })] },
      fc: { badge: { x: 780, y: 1140, w: 260, h: 30 }, description: T(780, 460, 260, 20, 14, 1.45), times: T(780, 900, 260, 18, 6, 1.35) },
      wf: { description: T(780, 460, 260, 20, 10, 1.45), total: { x: 780, y: 780, w: 260, h: 96 }, words: T(780, 878, 260, 16, 2, 1.3), times: T(780, 930, 260, 18, 6, 1.35) },
    },
    '16x9': {
      brand: T(60, 42, 600, 16), headline: T(1400, 100, 460, 40, 4, 1.15), description: T(1400, 324, 460, 22, 14, 1.45), credit: T(1400, 814, 460, 16, 6, 1.3),
      map: { box: techPlate['16x9'], room: { x: 80, y: 120, w: 1260, h: 800 }, fill: 0.94 },
      decor: [line('Head rule', { x: 60, y: 76, w: 1800 }, Q.rule, 1.5), line('Spec rule 1', { x: 1400, y: 306, w: 460 }, Q.rule, 1.5), line('Spec rule 2', { x: 1400, y: 796, w: 460 }, Q.rule, 1.5), ...ticks(techPlate['16x9'], Q.rule, 16)],
      keyed: { anchor: 'top', key: { x: 76, y: 962, w: 1268, h: 96 }, room: { x: 80, y: 120, w: 1260, h: 800 }, decor: [keyFrame({ x: 60, y: 954, w: 1300, h: 112 })] },
      fc: { badge: { x: 1480, y: 36, w: 380, h: 30 }, description: T(1400, 324, 460, 22, 10, 1.45), times: T(1400, 664, 460, 18, 4, 1.35) },
      wf: { description: T(1400, 324, 460, 22, 7, 1.45), total: { x: 1400, y: 632, w: 460, h: 96 }, words: T(1400, 730, 460, 16, 1), times: T(1400, 760, 460, 18, 1, 1.35) },
    },
  }),
};

// ---------- 9. Infographic: figure-led modules. A deep block carries the headline; the key is a
// module of its own beside a round map (land on the page, no water); the facts sit in a white module.
const N = { field: '#f4f4ef', block: '#1d2742', ink: '#141a2a', muted: '#4b5368', white: '#ffffff', tab: '#7c5cff' };
const mod = (name, box) => rect(name, box, { fill: N.white, radius: 18, stroke: 'rgba(29,39,66,0.08)', strokeW: 1.5 }, false);
// (A key's module shrinks with a one-row key, as a panel does.)
const keyMod = (box) => ({ ...mod('Key module', box), panel: true });
// The weather's room inside the round map: the circle clips everything, the weather included, so the
// room is a square well inside it (0.69 of the diameter; the inscribed square is 0.707).
const inCircle = (b) => {
  const s = Math.round(Math.min(b.w, b.h) * 0.69);
  return { x: Math.round(b.x + (b.w - s) / 2), y: Math.round(b.y + (b.h - s) / 2), w: s, h: s };
};
const infographic = {
  ...named('infographic'),
  styles: {
    background: { fill: N.field, gradient: null },
    map: {
      style: { radius: 0, stroke: null, strokeW: 0 },
      map: { ...plain('#dfe3ec', N.field, '#8d97ab', N.ink), layering: { mode: 'transparent', land: { show: true }, states: { color: '#8d97ab', width: 1.2 }, labels: { color: N.ink, outline: '#ffffff' }, mask: 'circle', frame: false, shade: 0 } },
    },
    headline: words('montserrat', 800, 76, N.white, { lineHeight: 1.02, letterSpacing: -1 }),
    description: words('poppins', 400, 22, N.muted, { lineHeight: 1.4 }),
    brand: words('montserrat', 700, 16, 'rgba(255,255,255,0.78)', { case: 'upper', letterSpacing: 3 }),
    credit: words('poppins', 400, 16, N.muted, { lineHeight: 1.3 }),
    key: { size: 22, scale: 1.1, color: N.ink, ownColor: true, fill: null, align: 'center' },
    times: words('montserrat', 700, 18, N.ink, { lineHeight: 1.35 }),
    badge: words('montserrat', 700, 16, N.white, { align: 'right', case: 'upper', letterSpacing: 1.5, border: 'rgba(255,255,255,0.6)', borderW: 1.5, radius: 16, valign: 'middle', hug: 14 }),
    total: words('montserrat', 800, 110, N.block, { lineHeight: 1, valign: 'top', letterSpacing: -2 }),
    totalWords: words('montserrat', 700, 16, N.tab, { case: 'upper', letterSpacing: 1.5, lineHeight: 1.3 }),
  },
  shapes: shapes4({
    '4x5': {
      brand: T(60, 48, 560, 16), headline: T(60, 96, 960, 76, 3, 1.02), description: T(70, 488, 300, 22, 20, 1.4), credit: T(60, 1250, 960, 16, 3, 1.3),
      map: { box: { x: 420, y: 480, w: 620, h: 620 }, room: inCircle({ x: 420, y: 480, w: 620, h: 620 }), fill: 0.94 },
      decor: [rect('Head block', { x: 0, y: 0, w: 1080, h: 400 }, { fill: N.block }, false), mod('Fact module', { x: 40, y: 430, w: 360, h: 780 }), rect('Module tab', { x: 70, y: 462, w: 48, h: 6 }, { fill: N.tab, radius: 3 })],
      // (With a key, the key and the map make one column on the left and the facts move right: a fact
      // column beside a map column under the key read as Editorial's page.)
      keyed: {
        anchor: 'top', map: { x: 60, y: 574, w: 580, h: 580 }, key: { x: 50, y: 436, w: 600, h: 104 }, room: inCircle({ x: 60, y: 574, w: 580, h: 580 }),
        decor: [keyMod({ x: 40, y: 426, w: 620, h: 124 }), mod('Fact module', { x: 680, y: 426, w: 360, h: 784 }), rect('Module tab', { x: 710, y: 458, w: 48, h: 6 }, { fill: N.tab, radius: 3 })],
        words: {
          description: T(710, 488, 300, 22, 20, 1.4),
          fc: { badge: { x: 600, y: 40, w: 420, h: 30 }, description: T(710, 488, 300, 22, 15, 1.4), times: T(710, 980, 300, 18, 6, 1.35) },
          wf: { total: { x: 710, y: 480, w: 300, h: 120 }, words: T(710, 604, 300, 16, 2, 1.3), description: T(710, 670, 300, 22, 10, 1.4), times: T(710, 1000, 300, 18, 5, 1.35) },
        },
      },
      fc: { badge: { x: 600, y: 40, w: 420, h: 30 }, description: T(70, 488, 300, 22, 15, 1.4), times: T(70, 980, 300, 18, 6, 1.35) },
      wf: { total: { x: 70, y: 480, w: 300, h: 120 }, words: T(70, 604, 300, 16, 2, 1.3), description: T(70, 670, 300, 22, 10, 1.4), times: T(70, 1000, 300, 18, 5, 1.35) },
    },
    '1x1': {
      brand: T(60, 38, 560, 16), headline: T(60, 80, 960, 64, 3, 1.02), description: T(720, 384, 290, 20, 16, 1.4), credit: T(720, 900, 290, 16, 6, 1.3),
      map: { box: { x: 40, y: 340, w: 620, h: 700 }, room: inCircle({ x: 40, y: 340, w: 620, h: 700 }), fill: 0.94 },
      decor: [rect('Head block', { x: 0, y: 0, w: 1080, h: 300 }, { fill: N.block }, false), mod('Fact module', { x: 690, y: 340, w: 350, h: 700 }), rect('Module tab', { x: 720, y: 360, w: 48, h: 6 }, { fill: N.tab, radius: 3 })],
      keyed: { anchor: 'bottom', map: { x: 40, y: 340, w: 620, h: 560 }, key: { x: 45, y: 924, w: 610, h: 100 }, room: inCircle({ x: 40, y: 340, w: 620, h: 560 }), decor: [keyMod({ x: 35, y: 914, w: 630, h: 126 })] },
      fc: { badge: { x: 600, y: 30, w: 420, h: 30 }, description: T(720, 384, 290, 20, 10, 1.4), times: T(720, 690, 290, 18, 5, 1.35) },
      wf: { total: { x: 720, y: 376, w: 290, h: 100 }, words: T(720, 478, 290, 16, 1), description: T(720, 514, 290, 20, 8, 1.4), times: T(720, 760, 290, 18, 5, 1.35) },
    },
    '9x16': {
      brand: T(60, 1800, 560, 16), headline: T(40, 170, 1000, 80, 2, 1.02), description: T(50, 470, 980, 24, 7, 1.4), credit: T(720, 1300, 290, 16, 8, 1.3),
      map: { box: { x: 40, y: 750, w: 630, h: 740 }, room: inCircle({ x: 40, y: 750, w: 630, h: 740 }), fill: 0.94 },
      decor: [rect('Head block', { x: 0, y: 0, w: 1080, h: 400 }, { fill: N.block }, false), mod('Fact module', { x: 30, y: 430, w: 1020, h: 300 }), rect('Module tab', { x: 50, y: 446, w: 48, h: 6 }, { fill: N.tab, radius: 3 }), mod('Side module', { x: 690, y: 750, w: 350, h: 740 }), rect('Side tab', { x: 720, y: 766, w: 48, h: 6 }, { fill: N.tab, radius: 3 })],
      keyed: { anchor: 'top', key: { x: 70, y: 1540, w: 940, h: 100 }, room: inCircle({ x: 40, y: 750, w: 630, h: 740 }), decor: [keyMod({ x: 40, y: 1520, w: 1000, h: 140 })] },
      fc: { badge: { x: 620, y: 110, w: 420, h: 30 }, description: T(50, 470, 980, 24, 5, 1.4), times: T(720, 790, 290, 18, 8, 1.35) },
      wf: { description: T(50, 470, 980, 24, 6, 1.4), total: { x: 720, y: 790, w: 290, h: 110 }, words: T(720, 902, 290, 16, 2, 1.3), times: T(720, 950, 290, 18, 6, 1.35) },
    },
    '16x9': {
      brand: T(60, 40, 600, 16), headline: T(60, 76, 1500, 80, 2, 1.02), description: T(1020, 320, 400, 22, 22, 1.4), credit: T(1480, 320, 380, 16, 10, 1.3),
      map: { box: { x: 60, y: 290, w: 900, h: 750 }, room: inCircle({ x: 60, y: 290, w: 900, h: 750 }), fill: 0.94 },
      decor: [rect('Head block', { x: 0, y: 0, w: 1920, h: 250 }, { fill: N.block }, false), mod('Map module', { x: 40, y: 270, w: 940, h: 790 }), mod('Fact module', { x: 1000, y: 270, w: 440, h: 790 }), rect('Module tab', { x: 1020, y: 290, w: 48, h: 6 }, { fill: N.tab, radius: 3 }), mod('Side module', { x: 1460, y: 270, w: 420, h: 790 })],
      keyed: { anchor: 'bottom', map: { x: 60, y: 290, w: 900, h: 620 }, key: { x: 66, y: 930, w: 888, h: 100 }, room: inCircle({ x: 60, y: 290, w: 900, h: 620 }), decor: [] },
      fc: { badge: { x: 1580, y: 36, w: 300, h: 30 }, description: T(1020, 320, 400, 22, 16, 1.4), times: T(1480, 560, 380, 18, 8, 1.35) },
      wf: { total: { x: 1480, y: 560, w: 380, h: 110 }, words: T(1480, 672, 380, 16, 2, 1.3), times: T(1480, 720, 380, 18, 6, 1.35) },
    },
  }),
};

// ---------- 10. Photographic: your photo, full frame; the weather drawn straight over it (no
// ground, only the boundaries and the names), its edges faded into the picture; the words low on
// a scrim. Until you add a photo, a dusk gradient (abstract: not a picture of weather).
const P = { ink: '#ffffff', muted: 'rgba(240,244,250,0.86)' };
const dusk = grad([[0, '#0b1a2e'], [0.55, '#283b58'], [1, '#6f5a63']], 90);
const scrim = (box, angle = 90) => rect('Scrim', box, { gradient: grad(angle === 90 ? [[0, 'rgba(5,8,14,0)'], [0.45, 'rgba(5,8,14,0.62)'], [1, 'rgba(5,8,14,0.9)']] : [[0, 'rgba(5,8,14,0.9)'], [0.55, 'rgba(5,8,14,0.62)'], [1, 'rgba(5,8,14,0)']], angle) }, false);
const skyScrim = (box) => rect('Scrim (sky)', box, { gradient: grad([[0, 'rgba(5,8,14,0.82)'], [0.55, 'rgba(5,8,14,0.5)'], [1, 'rgba(5,8,14,0)']], 90) }, false);
// The words' scrim, deepening down the frame: under the map (on your photo, never over the weather).
const deepScrim = (box) => rect('Scrim', box, { gradient: grad([[0, 'rgba(5,8,14,0)'], [0.2, 'rgba(5,8,14,0.66)'], [1, 'rgba(5,8,14,0.9)']], 90) }, false);
const photoSlot = (F) => ({ name: 'Your photo', photo: true, over: false, box: { x: 0, y: 0, w: F[0], h: F[1] } });
const glass = (box) => panel('Key glass', box, { fill: 'rgba(8,12,20,0.62)', radius: 16 });
const photographic = {
  ...named('photographic'),
  styles: {
    background: { fill: '#0b1a2e', gradient: dusk },
    map: {
      style: { radius: 0, stroke: null, strokeW: 0 },
      map: { ...plain('#1c2a3c', '#0b1a2e', '#ffffff', '#ffffff'), layering: { mode: 'transparent', states: { color: '#ffffff', opacity: 0.6, width: 1.4 }, labels: { color: '#ffffff', outline: 'none', shadow: true }, fade: { sides: 'round', size: 0.22 }, frame: false, shade: 0 } },
    },
    headline: words('poppins', 600, 72, P.ink, { lineHeight: 1.04, shadow: true }),
    description: words('inter', 500, 24, P.muted, { lineHeight: 1.4 }),
    brand: words('poppins', 600, 16, P.ink, { case: 'upper', letterSpacing: 3, shadow: true }),
    credit: words('inter', 500, 16, 'rgba(240,244,250,0.78)', { lineHeight: 1.3 }),
    key: { size: 20, scale: 1, color: P.ink, ownColor: true, fill: null, align: 'center' },
    times: words('inter', 600, 18, P.ink, { lineHeight: 1.3 }),
    badge: words('inter', 700, 16, P.ink, { case: 'upper', letterSpacing: 1.5, fill: 'rgba(8,12,20,0.62)', radius: 15, valign: 'middle', hug: 14 }),
    total: words('poppins', 600, 100, P.ink, { lineHeight: 1, valign: 'bottom', shadow: true }),
    totalWords: words('poppins', 600, 16, P.ink, { case: 'upper', letterSpacing: 2, shadow: true }),
  },
  shapes: shapes4({
    '4x5': {
      brand: T(60, 60, 500, 16), headline: T(60, 560, 900, 96, 2, 1.0), description: T(60, 800, 400, 24, 9, 1.4), credit: T(60, 1150, 360, 16, 6, 1.3),
      map: { box: { x: 500, y: 800, w: 540, h: 500 }, room: { x: 520, y: 830, w: 500, h: 440 }, fill: 0.92 },
      decor: [photoSlot([1080, 1350]), deepScrim({ x: 0, y: 420, w: 1080, h: 930 })],
      keyed: { anchor: 'bottom', map: { x: 500, y: 800, w: 540, h: 380 }, key: { x: 440, y: 1200, w: 600, h: 100 }, room: { x: 520, y: 830, w: 500, h: 330 }, decor: [glass({ x: 430, y: 1190, w: 620, h: 120 })] },
      fc: { badge: { x: 60, y: 510, w: 420, h: 30 }, description: T(60, 800, 400, 24, 5, 1.4), times: T(60, 990, 400, 18, 5, 1.3) },
      wf: { description: T(60, 800, 400, 24, 4, 1.4), total: { x: 60, y: 950, w: 400, h: 110 }, words: T(60, 1062, 400, 16, 1), times: T(60, 1086, 400, 18, 2, 1.3) },
    },
    '1x1': {
      brand: T(60, 1010, 440, 16), headline: T(60, 70, 900, 80, 2, 1.02), description: T(60, 520, 440, 22, 9, 1.4), credit: T(60, 900, 440, 16, 4, 1.3),
      map: { box: { x: 560, y: 500, w: 480, h: 540 }, room: { x: 580, y: 540, w: 440, h: 460 }, fill: 0.92 },
      decor: [photoSlot([1080, 1080]), skyScrim({ x: 0, y: 0, w: 1080, h: 460 }), scrim({ x: 0, y: 460, w: 600, h: 620 }, 0)],
      keyed: { anchor: 'top', key: { x: 440, y: 380, w: 600, h: 100 }, room: { x: 580, y: 540, w: 440, h: 460 }, decor: [glass({ x: 430, y: 370, w: 620, h: 120 })] },
      fc: { badge: { x: 60, y: 470, w: 360, h: 30 }, description: T(60, 520, 440, 22, 7, 1.4), times: T(60, 760, 440, 18, 4, 1.3) },
      wf: { description: T(60, 520, 440, 22, 5, 1.4), total: { x: 60, y: 690, w: 440, h: 100 }, words: T(60, 792, 440, 16, 1), times: T(60, 820, 440, 18, 3, 1.3) },
    },
    '9x16': {
      brand: T(60, 90, 500, 16), headline: T(60, 820, 900, 96, 3, 1.0), description: T(60, 1140, 400, 24, 10, 1.4), credit: T(60, 1740, 360, 16, 5, 1.3),
      map: { box: { x: 500, y: 1140, w: 540, h: 720 }, room: { x: 520, y: 1180, w: 500, h: 640 }, fill: 0.92 },
      decor: [photoSlot([1080, 1920]), deepScrim({ x: 0, y: 560, w: 1080, h: 1360 })],
      keyed: { anchor: 'bottom', map: { x: 500, y: 1140, w: 540, h: 600 }, key: { x: 440, y: 1760, w: 600, h: 100 }, room: { x: 520, y: 1180, w: 500, h: 540 }, decor: [glass({ x: 430, y: 1750, w: 620, h: 120 })] },
      fc: { badge: { x: 60, y: 770, w: 420, h: 30 }, description: T(60, 1140, 400, 24, 6, 1.4), times: T(60, 1370, 400, 18, 5, 1.3) },
      wf: { description: T(60, 1140, 400, 24, 5, 1.4), total: { x: 60, y: 1330, w: 400, h: 110 }, words: T(60, 1442, 400, 16, 2, 1.3), times: T(60, 1500, 400, 18, 4, 1.3) },
    },
    '16x9': {
      brand: T(80, 48, 560, 16), headline: T(80, 620, 1000, 96, 2, 1.0), description: T(80, 850, 1000, 24, 3, 1.4), credit: T(80, 990, 1000, 16, 3, 1.3),
      map: { box: { x: 1180, y: 80, w: 680, h: 600 }, room: { x: 1200, y: 120, w: 640, h: 520 }, fill: 0.92 },
      decor: [photoSlot([1920, 1080]), scrim({ x: 0, y: 440, w: 1920, h: 640 })],
      keyed: { anchor: 'bottom', key: { x: 1180, y: 700, w: 680, h: 100 }, room: { x: 1200, y: 120, w: 640, h: 520 }, decor: [glass({ x: 1170, y: 690, w: 700, h: 120 })] },
      fc: { badge: { x: 80, y: 570, w: 420, h: 30 }, description: T(80, 850, 1000, 24, 1, 1.4), times: T(80, 900, 1000, 18, 2, 1.3) },
      wf: { total: { x: 1180, y: 830, w: 680, h: 110 }, words: T(1180, 944, 680, 16, 1), description: T(80, 850, 1000, 24, 2, 1.4), times: T(80, 924, 1000, 18, 2, 1.3) },
    },
  }),
};

// ---------- 11. Retro: an almanac plate. Cream page in a double-ruled frame, everything on one
// centred axis: the brand and a slab headline, the map in its own ruled window (the ground in sepia,
// the weather in its own colors), a boxed key, the words beneath. With a key, in 9:16 the key heads
// the plate (headline over map with the key beneath read as Contemporary's frame there).
const O = { cream: '#efe4cc', ink: '#2b2118', muted: '#5e4c3a' };
const retroMap = { mode: 'muted', opacity: 0.9, wash: { from: '#c9a66b', to: '#8c5a3a', angle: 90, opacity: 0.16 }, gray: 1, states: { color: '#5a4a38', width: 1.3 }, labels: { color: O.ink, outline: O.cream }, shade: 0, frame: false };
const windowRule = (b) => rect('Window rule', { x: b.x - 10, y: b.y - 10, w: b.w + 20, h: b.h + 20 }, { fill: null, stroke: O.ink, strokeW: 1 });
const keyBox = (box) => rect('Key box', box, { fill: O.cream, stroke: O.ink, strokeW: 2 }, false);
const retro = {
  ...named('retro'),
  styles: {
    background: { fill: O.cream, gradient: null },
    map: { style: { radius: 0, stroke: O.ink, strokeW: 3 }, map: { ...plain('#e3d4b1', '#d5c6a4', '#6b5a45', O.ink), layering: retroMap } },
    headline: words('merriweather', 900, 60, O.ink, { align: 'center', lineHeight: 1.1, letterSpacing: 0 }),
    description: words('lora', 400, 22, O.muted, { align: 'center', lineHeight: 1.4 }),
    brand: words('merriweather', 700, 16, O.ink, { align: 'center', case: 'upper', letterSpacing: 5 }),
    credit: words('lora', 400, 16, O.muted, { align: 'center', lineHeight: 1.3 }),
    key: { size: 18, scale: 1, color: O.ink, ownColor: true, fill: null, align: 'center' },
    times: words('merriweather', 700, 16, O.ink, { align: 'center', case: 'upper', letterSpacing: 1.5, lineHeight: 1.4 }),
    badge: words('merriweather', 700, 16, O.cream, { align: 'center', case: 'upper', letterSpacing: 2, fill: O.ink, radius: 0, valign: 'middle', hug: 14 }),
    total: words('merriweather', 900, 96, O.ink, { align: 'right', lineHeight: 1, valign: 'top' }),
    totalWords: words('merriweather', 700, 16, O.muted, { align: 'right', case: 'upper', letterSpacing: 2 }),
  },
  shapes: shapes4({
    '4x5': {
      brand: T(90, 60, 900, 16), headline: T(90, 110, 900, 84, 3, 1.05), description: T(150, 410, 780, 22, 3, 1.4), credit: T(130, 1236, 820, 16, 3, 1.3),
      map: { box: { x: 110, y: 560, w: 860, h: 640 }, room: { x: 130, y: 580, w: 820, h: 600 }, fill: 0.94 },
      decor: [...frameRules([1080, 1350], O.ink), line('Brand rule', { x: 470, y: 90, w: 140 }, O.ink, 2), line('Deck rule', { x: 490, y: 545, w: 100 }, O.ink, 2), windowRule({ x: 110, y: 560, w: 860, h: 640 })],
      keyed: { anchor: 'top', map: { x: 110, y: 560, w: 860, h: 530 }, key: { x: 150, y: 1118, w: 780, h: 96 }, room: { x: 130, y: 580, w: 820, h: 490 }, decor: [{ ...keyBox({ x: 130, y: 1108, w: 820, h: 114 }), panel: true }, windowRule({ x: 110, y: 560, w: 860, h: 530 })] },
      fc: { description: T(150, 410, 780, 22, 1, 1.4), times: T(150, 450, 780, 16, 2, 1.4), badge: { x: 390, y: 504, w: 300, h: 26 } },
      wf: { headline: T(90, 110, 900, 84, 2, 1.05), description: T(150, 300, 520, 22, 4, 1.4), total: { x: 700, y: 300, w: 250, h: 100 }, words: T(700, 402, 250, 16, 1), times: T(150, 440, 520, 16, 3, 1.4) },
    },
    '1x1': {
      brand: T(90, 46, 900, 16), headline: T(90, 90, 900, 80, 3, 1.05), description: T(150, 366, 780, 22, 4, 1.4), credit: T(130, 966, 820, 16, 3, 1.3),
      map: { box: { x: 50, y: 560, w: 980, h: 380 }, room: { x: 70, y: 575, w: 940, h: 350 }, fill: 0.94 },
      decor: [...frameRules([1080, 1080], O.ink), line('Brand rule', { x: 470, y: 74, w: 140 }, O.ink, 2), line('Deck rule', { x: 490, y: 538, w: 100 }, O.ink, 2)],
      keyed: { anchor: 'top', map: { x: 50, y: 560, w: 980, h: 270 }, key: { x: 160, y: 842, w: 760, h: 100 }, room: { x: 70, y: 575, w: 940, h: 240 }, decor: [keyBox({ x: 140, y: 836, w: 800, h: 112 })] },
      fc: { description: T(150, 366, 780, 22, 2, 1.4), times: T(150, 438, 780, 16, 2, 1.4), badge: { x: 390, y: 496, w: 300, h: 26 } },
      wf: { headline: T(90, 90, 900, 80, 2, 1.05), description: T(150, 280, 520, 22, 4, 1.4), total: { x: 700, y: 272, w: 250, h: 90 }, words: T(700, 364, 250, 16, 1), times: T(150, 420, 520, 16, 3, 1.4) },
    },
    '9x16': {
      brand: T(90, 90, 900, 16), headline: T(90, 170, 900, 100, 3, 1.05), description: T(150, 540, 780, 24, 4, 1.4), credit: T(130, 1790, 820, 16, 3, 1.3),
      map: { box: { x: 110, y: 770, w: 860, h: 990 }, room: { x: 130, y: 790, w: 820, h: 950 }, fill: 0.94 },
      decor: [...frameRules([1080, 1920], O.ink), line('Brand rule', { x: 470, y: 140, w: 140 }, O.ink, 2), line('Deck rule', { x: 490, y: 728, w: 100 }, O.ink, 2), windowRule({ x: 110, y: 770, w: 860, h: 990 })],
      keyed: { anchor: 'top', map: { x: 110, y: 920, w: 860, h: 840 }, key: { x: 160, y: 776, w: 760, h: 100 }, room: { x: 130, y: 940, w: 820, h: 800 }, decor: [keyBox({ x: 140, y: 768, w: 800, h: 116 }), windowRule({ x: 110, y: 920, w: 860, h: 840 })] },
      fc: { description: T(150, 540, 780, 24, 2, 1.4), times: T(150, 616, 780, 16, 2, 1.4), badge: { x: 390, y: 676, w: 300, h: 28 } },
      wf: { headline: T(90, 170, 900, 100, 2, 1.05), description: T(150, 400, 520, 24, 5, 1.4), total: { x: 700, y: 400, w: 250, h: 110 }, words: T(700, 512, 250, 16, 1), times: T(150, 590, 520, 16, 3, 1.4) },
    },
    '16x9': {
      brand: T(90, 46, 1740, 16), headline: T(160, 90, 1600, 84, 2, 1.05), description: T(260, 290, 1400, 22, 3, 1.4), credit: T(260, 966, 1400, 16, 3, 1.3),
      map: { box: { x: 200, y: 440, w: 1520, h: 500 }, room: { x: 220, y: 460, w: 1480, h: 460 }, fill: 0.94 },
      decor: [...frameRules([1920, 1080], O.ink), line('Brand rule', { x: 890, y: 74, w: 140 }, O.ink, 2), line('Deck rule', { x: 910, y: 410, w: 100 }, O.ink, 2), windowRule({ x: 200, y: 440, w: 1520, h: 500 })],
      keyed: { anchor: 'top', map: { x: 200, y: 440, w: 1520, h: 390 }, key: { x: 300, y: 850, w: 1320, h: 96 }, room: { x: 220, y: 460, w: 1480, h: 350 }, decor: [keyBox({ x: 280, y: 844, w: 1360, h: 108 }), windowRule({ x: 200, y: 440, w: 1520, h: 390 })] },
      fc: { description: T(260, 290, 1400, 22, 1, 1.4), times: T(260, 330, 1400, 16, 1, 1.4), badge: { x: 810, y: 364, w: 300, h: 26 } },
      wf: { headline: T(160, 90, 1200, 84, 2, 1.05), total: { x: 1400, y: 90, w: 360, h: 100 }, words: T(1400, 192, 360, 16, 1), description: T(260, 290, 1400, 22, 1, 1.4), times: T(260, 330, 1400, 16, 1, 1.4) },
    },
  }),
};
// (Retro's 16:9 headline and number: centred in the left column.)

// ---------- 12. High Impact: type as the image. A white slab carries an oversized condensed
// headline in black; below it the weather glows on a deep field (no ground, thin boundaries).
const H = { deep: '#0d0b1a', ink: '#0b0b0d', white: '#ffffff', muted: '#3c3c44' };
const impactBg = grad([[0, '#0d0b1a'], [1, '#2b1c4f']], 90);
const slab = (box) => rect('Type slab', box, { fill: H.white }, false);
const highImpact = {
  ...named('highImpact'),
  styles: {
    background: { fill: H.deep, gradient: impactBg },
    map: {
      style: { radius: 0, stroke: null, strokeW: 0 },
      map: { ...plain('#1d1833', H.deep, '#ffffff', '#ffffff'), layering: { mode: 'transparent', states: { color: '#ffffff', opacity: 0.4, width: 1.2 }, labels: { color: '#ffffff', outline: 'none', shadow: true }, frame: false, shade: 0 } },
    },
    headline: words('anton', 400, 140, H.ink, { case: 'upper', lineHeight: 0.9 }),
    description: words('inter', 600, 24, H.muted, { lineHeight: 1.3 }),
    brand: words('inter', 800, 16, H.ink, { case: 'upper', letterSpacing: 3 }),
    credit: words('inter', 500, 16, H.muted, { align: 'right', lineHeight: 1.3 }),
    key: { size: 20, scale: 1, color: H.white, ownColor: true, fill: null, align: 'center' },
    times: words('inter', 800, 18, H.ink, { case: 'upper', letterSpacing: 1, lineHeight: 1.3 }),
    badge: words('inter', 800, 16, H.white, { case: 'upper', letterSpacing: 2, fill: H.ink, radius: 0, valign: 'middle', hug: 12 }),
    total: words('anton', 400, 150, H.ink, { align: 'right', lineHeight: 0.9, valign: 'top' }),
    totalWords: words('inter', 800, 16, H.ink, { align: 'right', case: 'upper', letterSpacing: 2 }),
  },
  shapes: shapes4({
    '4x5': {
      headline: T(50, 40, 980, 140, 3, 0.9), description: T(50, 440, 900, 24, 3, 1.3), brand: T(50, 580, 420, 16), credit: T(480, 566, 550, 16, 3, 1.3),
      map: { box: { x: 0, y: 650, w: 1080, h: 700 }, room: { x: 60, y: 690, w: 960, h: 620 }, fill: 0.94 },
      decor: [slab({ x: 0, y: 0, w: 1080, h: 650 })],
      keyed: { anchor: 'bottom', key: { x: 60, y: 1226, w: 960, h: 100 }, room: { x: 60, y: 690, w: 960, h: 520 }, decor: [panel('Key band', { x: 0, y: 1214, w: 1080, h: 136 }, { fill: 'rgba(13,11,26,0.72)' })] },
      fc: { description: T(50, 440, 900, 24, 2, 1.3), times: T(50, 512, 900, 18, 2, 1.3), badge: { x: 60, y: 676, w: 420, h: 30 } },
      wf: { headline: T(50, 40, 660, 140, 3, 0.9), total: { x: 720, y: 40, w: 310, h: 140 }, words: T(720, 184, 310, 16, 2, 1.3) },
    },
    '1x1': {
      headline: T(50, 36, 980, 120, 2, 0.9), description: T(50, 280, 900, 22, 3, 1.3), brand: T(50, 464, 420, 16), credit: T(480, 450, 550, 16, 3, 1.3),
      map: { box: { x: 0, y: 530, w: 1080, h: 550 }, room: { x: 60, y: 560, w: 960, h: 480 }, fill: 0.94 },
      decor: [slab({ x: 0, y: 0, w: 1080, h: 530 })],
      keyed: { anchor: 'bottom', key: { x: 60, y: 966, w: 960, h: 96 }, room: { x: 60, y: 560, w: 960, h: 390 }, decor: [panel('Key band', { x: 0, y: 956, w: 1080, h: 124 }, { fill: 'rgba(13,11,26,0.72)' })] },
      fc: { description: T(50, 280, 900, 22, 2, 1.3), times: T(50, 346, 900, 18, 2, 1.3), badge: { x: 60, y: 552, w: 420, h: 30 } },
      wf: { headline: T(50, 36, 680, 120, 2, 0.9), total: { x: 740, y: 36, w: 290, h: 130 }, words: T(740, 170, 290, 16, 2, 1.3) },
    },
    '9x16': {
      headline: T(50, 160, 980, 180, 3, 0.9), description: T(50, 760, 960, 30, 3, 1.3), brand: T(50, 1024, 420, 16), credit: T(480, 1000, 550, 16, 3, 1.3),
      map: { box: { x: 0, y: 1100, w: 1080, h: 820 }, room: { x: 60, y: 1140, w: 960, h: 720 }, fill: 0.94 },
      decor: [slab({ x: 0, y: 0, w: 1080, h: 1100 })],
      keyed: { anchor: 'bottom', key: { x: 60, y: 1790, w: 960, h: 100 }, room: { x: 60, y: 1140, w: 960, h: 620 }, decor: [panel('Key band', { x: 0, y: 1778, w: 1080, h: 142 }, { fill: 'rgba(13,11,26,0.72)' })] },
      fc: { description: T(50, 760, 960, 30, 2, 1.3), times: T(50, 850, 960, 20, 2, 1.3), badge: { x: 60, y: 1126, w: 420, h: 30 } },
      wf: { headline: T(50, 160, 660, 180, 3, 0.9), total: { x: 720, y: 160, w: 310, h: 180 }, words: T(720, 344, 310, 18, 2, 1.3) },
    },
    '16x9': {
      headline: T(60, 40, 1300, 150, 2, 0.9), description: T(60, 330, 1300, 26, 2, 1.3), brand: T(1420, 60, 440, 16), credit: T(1420, 320, 440, 16, 4, 1.3),
      map: { box: { x: 0, y: 430, w: 1920, h: 650 }, room: { x: 60, y: 460, w: 1800, h: 590 }, fill: 0.94 },
      decor: [slab({ x: 0, y: 0, w: 1920, h: 430 })],
      keyed: { anchor: 'bottom', key: { x: 60, y: 962, w: 1800, h: 96 }, room: { x: 60, y: 460, w: 1800, h: 470 }, decor: [panel('Key band', { x: 0, y: 950, w: 1920, h: 130 }, { fill: 'rgba(13,11,26,0.72)' })] },
      fc: { description: T(60, 330, 1300, 26, 1, 1.3), times: T(60, 370, 1300, 20, 1, 1.3), badge: { x: 60, y: 456, w: 420, h: 30 } },
      wf: { headline: T(60, 40, 1300, 150, 2, 0.9), total: { x: 1420, y: 100, w: 440, h: 150 }, words: T(1420, 254, 440, 18, 2, 1.3) },
    },
  }),
};

// ---------- 13. Geographic: the land itself, full frame (terrain imagery, its edge sinking into
// the dark); the words float in small cards at the edges, the weather framed in the open.
const G = { card: 'rgba(9,13,20,0.84)', ink: '#f3f5f7', muted: 'rgba(226,232,240,0.82)' };
const card2 = (name, box) => rect(name, box, { fill: G.card, radius: 16 });
const geographic = {
  ...named('geographic'),
  styles: {
    background: { fill: '#04070c', gradient: null },
    map: { style: { radius: 0, stroke: null, strokeW: 0 }, map: { basemap: 'terrain', look: null, layering: { mode: 'full', fade: { sides: 'all', size: 0.1 }, shade: 0.6, labels: { shadow: true }, frame: false } } },
    headline: words('rubik', 600, 52, G.ink, { lineHeight: 1.08 }),
    description: words('inter', 400, 20, G.muted, { lineHeight: 1.4 }),
    brand: words('rubik', 600, 16, G.ink, { case: 'upper', letterSpacing: 2, fill: G.card, padding: 14, radius: 12, valign: 'middle', hug: 14 }),
    credit: words('inter', 500, 16, G.muted, { lineHeight: 1.3 }),
    key: { size: 20, scale: 1, color: G.ink, ownColor: true, fill: null, align: 'center' },
    times: words('inter', 600, 18, G.ink, { lineHeight: 1.3 }),
    badge: words('rubik', 600, 16, G.ink, { case: 'upper', letterSpacing: 1.5, fill: G.card, radius: 14, valign: 'middle', hug: 14 }),
    total: words('rubik', 700, 92, G.ink, { align: 'center', lineHeight: 1, valign: 'middle', fill: G.card, radius: 16 }),
    totalWords: words('rubik', 600, 16, G.ink, { align: 'center', case: 'upper', letterSpacing: 2, shadow: true }),
  },
  shapes: shapes4({
    '4x5': {
      headline: T(744, 70, 290, 40, 5, 1.1), description: T(744, 320, 290, 20, 22, 1.4), brand: { x: 40, y: 1262, w: 360, h: 48 }, credit: T(64, 54, 612, 16, 3, 1.3),
      map: { box: { x: 0, y: 0, w: 1080, h: 1350 }, room: { x: 60, y: 160, w: 640, h: 1070 }, fill: 0.94 },
      decor: [card2('Sidebar card', { x: 720, y: 40, w: 340, h: 1270 }), card2('Credit card', { x: 40, y: 40, w: 660, h: 90 })],
      // (The credit's own card heads the open side; with a key, the key card does, the credit's under it.)
      keyed: { anchor: 'top', key: { x: 56, y: 48, w: 628, h: 100 }, room: { x: 60, y: 280, w: 640, h: 950 }, decor: [card2('Key card', { x: 40, y: 40, w: 660, h: 120 }), card2('Credit card', { x: 40, y: 170, w: 660, h: 90 })], words: { credit: T(64, 184, 612, 16, 3, 1.3) } },
      fc: { badge: { x: 744, y: 960, w: 290, h: 32 }, description: T(744, 320, 290, 20, 12, 1.4), times: T(744, 680, 290, 18, 8, 1.3) },
      wf: { description: T(744, 320, 290, 20, 8, 1.4), total: { x: 744, y: 560, w: 290, h: 100 }, words: T(744, 662, 290, 16, 2, 1.3), times: T(744, 710, 290, 18, 6, 1.3) },
    },
    '1x1': {
      headline: T(56, 466, 350, 44, 3, 1.08), description: T(56, 636, 350, 20, 10, 1.4), brand: { x: 680, y: 40, w: 360, h: 48 }, credit: T(56, 942, 350, 16, 4, 1.3),
      map: { box: { x: 0, y: 0, w: 1080, h: 1080 }, room: { x: 470, y: 120, w: 570, h: 900 }, fill: 0.94 },
      decor: [card2('Title card', { x: 30, y: 440, w: 400, h: 610 })],
      keyed: { anchor: 'top', key: { x: 453, y: 40, w: 600, h: 104 }, room: { x: 470, y: 190, w: 570, h: 780 }, decor: [card2('Key card', { x: 446, y: 30, w: 614, h: 124 })], words: { brand: { x: 680, y: 1002, w: 360, h: 48 } } },
      fc: { badge: { x: 56, y: 884, w: 350, h: 32 }, description: T(56, 636, 350, 20, 4, 1.4), times: T(56, 760, 350, 18, 4, 1.3) },
      wf: { description: T(56, 636, 350, 20, 4, 1.4), total: { x: 56, y: 756, w: 350, h: 90 }, words: T(56, 848, 350, 16, 1), times: T(56, 872, 350, 18, 2, 1.3) },
    },
    '9x16': {
      headline: T(470, 590, 540, 56, 3, 1.08), description: T(470, 800, 540, 22, 12, 1.4), brand: { x: 50, y: 60, w: 360, h: 48 }, credit: T(470, 1200, 540, 16, 4, 1.3),
      map: { box: { x: 0, y: 0, w: 1080, h: 1920 }, room: { x: 60, y: 1360, w: 960, h: 480 }, fill: 0.94 },
      decor: [card2('Title card', { x: 440, y: 560, w: 600, h: 750 })],
      keyed: { anchor: 'top', key: { x: 66, y: 148, w: 948, h: 100 }, room: { x: 60, y: 1360, w: 960, h: 480 }, decor: [card2('Key card', { x: 50, y: 140, w: 980, h: 120 })] },
      fc: { badge: { x: 470, y: 1120, w: 400, h: 32 }, description: T(470, 800, 540, 22, 6, 1.4), times: T(470, 1000, 540, 18, 4, 1.3) },
      wf: { description: T(470, 800, 540, 22, 4, 1.4), total: { x: 470, y: 940, w: 540, h: 110 }, words: T(470, 1052, 540, 16, 2, 1.3), times: T(470, 1110, 540, 18, 3, 1.3) },
    },
    '16x9': {
      headline: T(80, 80, 510, 52, 3, 1.08), description: T(80, 270, 510, 20, 8, 1.4), brand: { x: 1510, y: 990, w: 360, h: 48 }, credit: T(80, 580, 510, 16, 6, 1.3),
      map: { box: { x: 0, y: 0, w: 1920, h: 1080 }, room: { x: 680, y: 70, w: 1180, h: 880 }, fill: 0.94 },
      decor: [card2('Title card', { x: 50, y: 50, w: 570, h: 700 })],
      keyed: { anchor: 'bottom', key: { x: 60, y: 908, w: 600, h: 100 }, room: { x: 680, y: 70, w: 1180, h: 880 }, decor: [card2('Key card', { x: 50, y: 900, w: 620, h: 120 })] },
      fc: { badge: { x: 80, y: 474, w: 400, h: 32 }, description: T(80, 270, 510, 20, 4, 1.4), times: T(80, 390, 510, 18, 3, 1.3) },
      wf: { description: T(80, 270, 510, 20, 3, 1.4), total: { x: 80, y: 370, w: 510, h: 100 }, words: T(80, 472, 510, 16, 1), times: T(80, 500, 510, 18, 1, 1.3) },
    },
  }),
};

// ---------- 14. Modern Luxury: quiet and spacious. A warm gradient page, the map in an arch (the
// land alone, the sea the page), fine serif type on one centred axis, a hairline between.
const L = { ink: '#2a2622', muted: '#776c60', hair: '#b9ab98' };
const lux = grad([[0, '#f7f2eb'], [1, '#e6dacb']], 90);
const luxury = {
  ...named('luxury'),
  styles: {
    background: { fill: '#f1e9de', gradient: lux },
    map: {
      style: { radius: 0, stroke: null, strokeW: 0 },
      map: { ...plain('#e4d9c8', '#efe6da', '#a3937e', '#4a4239'), layering: { mode: 'transparent', land: { show: true }, states: { color: '#a3937e', width: 1 }, labels: { color: '#4a4239', outline: 'none' }, mask: 'arch', fade: { sides: 'bottom', size: 0.14 }, frame: false, shade: 0 } },
    },
    headline: words('cormorant', 600, 64, L.ink, { align: 'center', lineHeight: 1.08 }),
    description: words('inter', 400, 20, L.muted, { align: 'center', lineHeight: 1.55 }),
    brand: words('inter', 500, 16, L.ink, { align: 'center', case: 'upper', letterSpacing: 6 }),
    credit: words('inter', 400, 16, L.muted, { align: 'center', lineHeight: 1.3 }),
    key: { size: 17, scale: 1, color: L.ink, ownColor: true, fill: null, align: 'center' },
    times: words('inter', 500, 16, L.ink, { align: 'center', case: 'upper', letterSpacing: 2, lineHeight: 1.5 }),
    badge: words('inter', 500, 16, L.ink, { align: 'center', case: 'upper', letterSpacing: 3, border: L.hair, borderW: 1, radius: 15, valign: 'middle', hug: 16 }),
    total: words('cormorant', 600, 96, L.ink, { align: 'center', lineHeight: 1, valign: 'middle' }),
    totalWords: words('inter', 500, 16, L.muted, { align: 'center', case: 'upper', letterSpacing: 4 }),
  },
  shapes: shapes4({
    '4x5': {
      brand: T(90, 70, 900, 16), headline: T(90, 760, 900, 64, 2, 1.08), description: T(170, 960, 740, 20, 4, 1.55), credit: T(140, 1240, 800, 16, 3, 1.3),
      map: { box: { x: 330, y: 140, w: 420, h: 560 }, room: { x: 360, y: 300, w: 360, h: 360 }, fill: 0.94 },
      decor: [line('Hairline', { x: 490, y: 932, w: 100 }, L.hair, 1.5)],
      keyed: { anchor: 'bottom', map: { x: 350, y: 140, w: 380, h: 500 }, key: { x: 190, y: 650, w: 700, h: 100 }, room: { x: 375, y: 285, w: 330, h: 330 }, decor: [] },
      fc: { badge: { x: 330, y: 100, w: 420, h: 30 }, description: T(170, 960, 740, 20, 2, 1.55), times: T(140, 1040, 800, 16, 2, 1.5) },
      wf: { headline: T(90, 760, 900, 60, 1, 1.08), total: { x: 340, y: 840, w: 400, h: 96 }, words: T(240, 938, 600, 16, 1), times: T(140, 972, 800, 16, 1, 1.5), description: T(170, 1010, 740, 20, 2, 1.55) },
    },
    '1x1': {
      brand: T(90, 38, 900, 16), headline: T(90, 740, 900, 52, 2, 1.08), description: T(170, 886, 740, 20, 2, 1.55), credit: T(140, 990, 800, 16, 3, 1.3),
      map: { box: { x: 290, y: 100, w: 500, h: 600 }, room: { x: 330, y: 260, w: 420, h: 400 }, fill: 0.94 },
      decor: [line('Hairline', { x: 490, y: 870, w: 100 }, L.hair, 1.5)],
      keyed: { anchor: 'bottom', map: { x: 310, y: 100, w: 460, h: 510 }, key: { x: 190, y: 624, w: 700, h: 100 }, room: { x: 345, y: 245, w: 390, h: 360 }, decor: [] },
      fc: { badge: { x: 330, y: 66, w: 420, h: 28 }, description: T(170, 886, 740, 20, 1, 1.55), times: T(140, 924, 800, 16, 2, 1.5) },
      wf: { headline: T(90, 730, 900, 48, 1, 1.08), total: { x: 340, y: 790, w: 400, h: 76 }, words: T(240, 866, 600, 16, 1), times: T(140, 896, 800, 16, 1, 1.5), description: T(90, 926, 900, 20, 2, 1.45), credit: T(140, 994, 800, 16, 3, 1.3) },
    },
    '9x16': {
      brand: T(90, 140, 900, 16), headline: T(90, 1160, 900, 72, 2, 1.08), description: T(170, 1360, 740, 22, 4, 1.55), credit: T(140, 1780, 800, 16, 3, 1.3),
      map: { box: { x: 240, y: 260, w: 600, h: 820 }, room: { x: 290, y: 480, w: 500, h: 520 }, fill: 0.94 },
      decor: [line('Hairline', { x: 490, y: 1336, w: 100 }, L.hair, 1.5)],
      keyed: { anchor: 'bottom', key: { x: 140, y: 1620, w: 800, h: 100 }, room: { x: 290, y: 480, w: 500, h: 520 }, decor: [] },
      fc: { badge: { x: 330, y: 210, w: 420, h: 30 }, description: T(170, 1360, 740, 22, 2, 1.55), times: T(140, 1450, 800, 16, 2, 1.5) },
      wf: { headline: T(90, 1160, 900, 72, 1, 1.08), total: { x: 340, y: 1350, w: 400, h: 96 }, words: T(240, 1450, 600, 16, 1), times: T(140, 1480, 800, 16, 1, 1.5), description: T(170, 1514, 740, 22, 2, 1.55) },
    },
    '16x9': {
      brand: T(1000, 120, 760, 16), headline: T(1000, 330, 760, 64, 3, 1.08), description: T(1040, 600, 680, 20, 5, 1.55), credit: T(1000, 960, 760, 16, 3, 1.3),
      map: { box: { x: 180, y: 80, w: 700, h: 920 }, room: { x: 230, y: 300, w: 600, h: 640 }, fill: 0.94 },
      decor: [line('Hairline', { x: 1330, y: 574, w: 100 }, L.hair, 1.5)],
      keyed: { anchor: 'bottom', map: { x: 200, y: 80, w: 660, h: 830 }, key: { x: 160, y: 924, w: 740, h: 96 }, room: { x: 245, y: 285, w: 570, h: 580 }, decor: [] },
      fc: { badge: { x: 1170, y: 160, w: 420, h: 30 }, description: T(1040, 600, 680, 20, 3, 1.55), times: T(1000, 710, 760, 16, 2, 1.5) },
      wf: { description: T(1040, 760, 680, 20, 3, 1.55), total: { x: 1180, y: 600, w: 400, h: 110 }, words: T(1080, 714, 600, 16, 1), times: T(1000, 870, 760, 16, 2, 1.5) },
    },
  }),
};

// ---------- 15. Split Perspective: two views of the same weather. The overview, and beside or under
// it a closer view framed on the weather's heart (the same data, its own map); an information
// column carries the words.
const S2 = { bg: '#0e1116', panel: '#161b22', ink: '#f0f3f6', muted: '#9aa4b1', frame: '#c9d1d9' };
const inset = (box) => ({ name: 'Closer view', inset: { zoom: 2.6 }, over: false, box });
const tag = (name, text, box) => ({ name, label: text, box, style: words('plex', 600, 16, S2.ink, { case: 'upper', letterSpacing: 2, fill: 'rgba(14,17,22,0.84)', padding: 8, radius: 6, valign: 'middle', hug: 10 }) });
const split = {
  ...named('split'),
  styles: {
    background: { fill: S2.bg, gradient: null },
    map: { style: { radius: 14, stroke: null, strokeW: 0 }, map: plain('#1d2430', '#11151c', '#5f6b7c', '#dfe5ec') },
    headline: words('plex', 600, 46, S2.ink, { lineHeight: 1.1 }),
    description: words('plex', 400, 20, S2.muted, { lineHeight: 1.4 }),
    brand: words('plex', 600, 16, S2.ink, { case: 'upper', letterSpacing: 2 }),
    credit: words('plex', 400, 16, S2.muted, { lineHeight: 1.3 }),
    key: { size: 20, scale: 1, color: S2.ink, ownColor: true, fill: null, align: 'center' },
    times: words('plex', 500, 18, S2.ink, { lineHeight: 1.35 }),
    badge: words('plex', 600, 16, S2.ink, { case: 'upper', letterSpacing: 1.5, fill: 'rgba(14,17,22,0.84)', radius: 6, valign: 'middle', hug: 12 }),
    total: words('plex', 600, 96, S2.ink, { lineHeight: 1, valign: 'top' }),
    totalWords: words('plex', 500, 16, S2.muted, { case: 'upper', letterSpacing: 1.5 }),
  },
  shapes: shapes4({
    '4x5': {
      headline: T(40, 50, 1000, 60, 2, 1.1), description: T(690, 700, 350, 20, 13, 1.4), brand: T(690, 1262, 350, 16), credit: T(40, 1230, 620, 16, 4, 1.3),
      map: { box: { x: 40, y: 230, w: 620, h: 960 }, room: { x: 60, y: 290, w: 580, h: 880 }, fill: 0.92 },
      decor: [inset({ x: 690, y: 230, w: 350, h: 430 }), tag('Overview label', 'Overview', { x: 56, y: 246, w: 200, h: 38 }), tag('Closer view label', 'Closer view', { x: 706, y: 246, w: 240, h: 38 }), line('Column rule', { x: 690, y: 684, w: 80 }, S2.frame, 2)],
      keyed: { anchor: 'top', map: { x: 40, y: 230, w: 620, h: 840 }, key: { x: 56, y: 1092, w: 968, h: 96 }, room: { x: 60, y: 290, w: 580, h: 760 }, decor: [panel('Key panel', { x: 40, y: 1082, w: 1000, h: 114 }, { fill: S2.panel, radius: 14 }, false)] },
      fc: { badge: { x: 40, y: 190, w: 420, h: 30 }, description: T(690, 700, 350, 20, 9, 1.4), times: T(690, 966, 350, 18, 3, 1.35) },
      wf: { total: { x: 690, y: 690, w: 350, h: 100 }, words: T(690, 792, 350, 16, 1), description: T(690, 826, 350, 20, 6, 1.4), times: T(690, 1006, 350, 18, 2, 1.35) },
    },
    '1x1': {
      headline: T(40, 40, 1000, 48, 2, 1.1), description: T(660, 640, 380, 20, 7, 1.4), brand: T(660, 1012, 380, 16), credit: T(40, 990, 600, 16, 3, 1.3),
      map: { box: { x: 40, y: 180, w: 600, h: 780 }, room: { x: 60, y: 240, w: 560, h: 700 }, fill: 0.92 },
      decor: [inset({ x: 660, y: 180, w: 380, h: 380 }), tag('Overview label', 'Overview', { x: 56, y: 196, w: 200, h: 38 }), tag('Closer view label', 'Closer view', { x: 676, y: 196, w: 240, h: 38 }), line('Column rule', { x: 660, y: 600, w: 80 }, S2.frame, 2)],
      keyed: { anchor: 'top', map: { x: 40, y: 296, w: 600, h: 664 }, key: { x: 56, y: 172, w: 968, h: 96 }, room: { x: 60, y: 350, w: 560, h: 590 }, decor: [panel('Key panel', { x: 40, y: 162, w: 1000, h: 114 }, { fill: S2.panel, radius: 14 }, false), inset({ x: 660, y: 296, w: 380, h: 320 }), tag('Overview label', 'Overview', { x: 56, y: 312, w: 200, h: 38 }), tag('Closer view label', 'Closer view', { x: 676, y: 312, w: 240, h: 38 }), line('Column rule', { x: 660, y: 626, w: 80 }, S2.frame, 2)] },
      fc: { badge: { x: 660, y: 584, w: 380, h: 32 }, description: T(660, 640, 380, 20, 5, 1.4), times: T(660, 786, 380, 18, 2, 1.35) },
      wf: { headline: T(40, 40, 700, 48, 2, 1.1), total: { x: 760, y: 36, w: 280, h: 100 }, words: T(760, 140, 280, 16, 1), description: T(660, 584, 380, 20, 6, 1.4), times: T(660, 762, 380, 18, 3, 1.35) },
    },
    '9x16': {
      headline: T(40, 1010, 480, 48, 4, 1.1), description: T(40, 1240, 480, 22, 9, 1.4), brand: T(560, 1856, 480, 16), credit: T(40, 1760, 1000, 16, 3, 1.3),
      map: { box: { x: 40, y: 120, w: 1000, h: 860 }, room: { x: 60, y: 180, w: 960, h: 780 }, fill: 0.92 },
      decor: [inset({ x: 550, y: 1010, w: 490, h: 700 }), tag('Overview label', 'Overview', { x: 56, y: 136, w: 200, h: 38 }), tag('Closer view label', 'Closer view', { x: 566, y: 1026, w: 240, h: 38 })],
      keyed: { anchor: 'top', map: { x: 40, y: 120, w: 1000, h: 760 }, key: { x: 56, y: 900, w: 968, h: 96 }, room: { x: 60, y: 180, w: 960, h: 680 }, decor: [panel('Key panel', { x: 40, y: 890, w: 1000, h: 114 }, { fill: S2.panel, radius: 14 }, false)] },
      fc: { badge: { x: 620, y: 136, w: 404, h: 34 }, description: T(40, 1240, 480, 22, 6, 1.4), times: T(40, 1440, 480, 18, 4, 1.35) },
      wf: { total: { x: 40, y: 1236, w: 480, h: 100 }, words: T(40, 1340, 480, 16, 1), description: T(40, 1380, 480, 22, 6, 1.4), times: T(40, 1600, 480, 18, 3, 1.35) },
    },
    '16x9': {
      headline: T(1170, 500, 710, 48, 3, 1.1), description: T(1170, 680, 710, 20, 8, 1.4), brand: T(1170, 1012, 300, 16), credit: T(1480, 990, 400, 16, 3, 1.3),
      map: { box: { x: 40, y: 40, w: 1100, h: 1000 }, room: { x: 60, y: 100, w: 1060, h: 920 }, fill: 0.92 },
      decor: [inset({ x: 1170, y: 40, w: 710, h: 440 }), tag('Overview label', 'Overview', { x: 56, y: 56, w: 200, h: 38 }), tag('Closer view label', 'Closer view', { x: 1186, y: 56, w: 240, h: 38 })],
      keyed: { anchor: 'top', map: { x: 40, y: 40, w: 1100, h: 880 }, key: { x: 56, y: 940, w: 1068, h: 96 }, room: { x: 60, y: 100, w: 1060, h: 800 }, decor: [panel('Key panel', { x: 40, y: 930, w: 1100, h: 114 }, { fill: S2.panel, radius: 14 }, false)] },
      fc: { badge: { x: 1470, y: 440, w: 410, h: 34 }, description: T(1170, 680, 710, 20, 5, 1.4), times: T(1170, 836, 710, 18, 3, 1.35) },
      wf: { total: { x: 1170, y: 674, w: 710, h: 100 }, words: T(1170, 776, 710, 16, 1), description: T(1170, 812, 710, 20, 4, 1.4), times: T(1170, 940, 710, 18, 2, 1.35) },
    },
  }),
};

// ---------- 16. Documentary: restrained and atmospheric. Letterbox bars; between them the land
// with its color taken out, the weather the only color; a small block of words low on the left.
const Dc = { bar: '#050505', ink: '#ecebe7', muted: 'rgba(236,235,231,0.78)' };
const bars = (F, top, foot) => [rect('Letterbox (top)', { x: 0, y: 0, w: F[0], h: top }, { fill: Dc.bar }), rect('Letterbox (foot)', { x: 0, y: foot, w: F[0], h: F[1] - foot }, { fill: Dc.bar })];
const docScrim = (box) => rect('Scrim', box, { gradient: grad([[0, 'rgba(0,0,0,0)'], [1, 'rgba(0,0,0,0.78)']], 90) });
const documentary = {
  ...named('documentary'),
  styles: {
    background: { fill: Dc.bar, gradient: null },
    map: { style: { radius: 0, stroke: null, strokeW: 0 }, map: { basemap: 'terrain', look: null, layering: { mode: 'muted', opacity: 0.8, gray: 1, shade: 1, states: { color: '#e5e3dd', opacity: 0.55 }, labels: { color: Dc.ink, outline: 'none', shadow: true }, frame: false } } },
    headline: words('plex', 500, 40, Dc.ink, { lineHeight: 1.15 }),
    description: words('lora', 400, 20, Dc.muted, { lineHeight: 1.4 }),
    brand: words('plex', 500, 16, 'rgba(236,235,231,0.7)', { case: 'upper', letterSpacing: 4 }),
    credit: words('plex', 400, 16, 'rgba(236,235,231,0.66)', { lineHeight: 1.3 }),
    key: { size: 18, scale: 1, color: Dc.ink, ownColor: true, fill: null, align: 'center' },
    times: words('plex', 500, 18, Dc.ink, { lineHeight: 1.3 }),
    badge: words('plex', 500, 16, Dc.ink, { align: 'right', case: 'upper', letterSpacing: 2, border: 'rgba(236,235,231,0.5)', borderW: 1, radius: 0, valign: 'middle', hug: 12 }),
    total: words('plex', 500, 88, Dc.ink, { align: 'right', lineHeight: 1, valign: 'top' }),
    totalWords: words('plex', 500, 16, Dc.muted, { align: 'right', case: 'upper', letterSpacing: 2 }),
  },
  shapes: shapes4({
    '4x5': {
      brand: T(60, 60, 500, 16), headline: T(60, 960, 860, 40, 2, 1.15), description: T(60, 1066, 860, 20, 3, 1.4), credit: T(60, 1236, 960, 16, 3, 1.3),
      map: { box: { x: 0, y: 260, w: 1080, h: 640 }, room: { x: 60, y: 290, w: 960, h: 580 }, fill: 0.94 },
      decor: [...bars([1080, 1350], 260, 900), line('Rule', { x: 60, y: 936, w: 60 }, Dc.ink, 2)],
      keyed: { anchor: 'top', key: { x: 60, y: 140, w: 960, h: 100 }, room: { x: 60, y: 290, w: 960, h: 580 }, decor: [] },
      fc: { badge: { x: 600, y: 56, w: 420, h: 30 }, description: T(60, 1066, 860, 20, 2, 1.4), times: T(60, 1134, 860, 18, 2, 1.3) },
      wf: { headline: T(60, 960, 700, 40, 2, 1.15), total: { x: 780, y: 950, w: 240, h: 100 }, words: T(780, 1052, 240, 16, 1), description: T(60, 1066, 700, 20, 2, 1.4), times: T(60, 1134, 700, 18, 2, 1.3) },
    },
    '1x1': {
      brand: T(60, 30, 500, 16), headline: T(60, 64, 860, 40, 2, 1.15), description: T(60, 786, 960, 20, 3, 1.4), credit: T(60, 990, 960, 16, 3, 1.3),
      map: { box: { x: 0, y: 200, w: 1080, h: 560 }, room: { x: 60, y: 230, w: 960, h: 500 }, fill: 0.94 },
      decor: [...bars([1080, 1080], 200, 760), line('Rule', { x: 60, y: 176, w: 60 }, Dc.ink, 2)],
      keyed: { anchor: 'top', key: { x: 60, y: 876, w: 960, h: 100 }, room: { x: 60, y: 230, w: 960, h: 500 }, decor: [] },
      fc: { badge: { x: 600, y: 24, w: 420, h: 30 }, description: T(60, 786, 960, 20, 1, 1.4), times: T(60, 824, 960, 18, 2, 1.3) },
      wf: { headline: T(60, 64, 700, 40, 2, 1.15), total: { x: 800, y: 50, w: 220, h: 90 }, words: T(800, 142, 220, 16, 1), description: T(60, 772, 960, 20, 2, 1.4), times: T(60, 832, 960, 18, 1, 1.3) },
    },
    '9x16': {
      brand: T(60, 90, 500, 16), headline: T(60, 140, 900, 52, 3, 1.15), description: T(60, 1540, 960, 22, 4, 1.4), credit: T(60, 1790, 960, 16, 3, 1.3),
      map: { box: { x: 0, y: 380, w: 1080, h: 1100 }, room: { x: 60, y: 420, w: 960, h: 1020 }, fill: 0.94 },
      decor: [...bars([1080, 1920], 380, 1480), line('Rule', { x: 60, y: 350, w: 60 }, Dc.ink, 2)],
      keyed: { anchor: 'top', key: { x: 60, y: 1676, w: 960, h: 100 }, room: { x: 60, y: 420, w: 960, h: 1020 }, decor: [] },
      fc: { badge: { x: 600, y: 84, w: 420, h: 30 }, description: T(60, 1540, 960, 22, 2, 1.4), times: T(60, 1610, 960, 18, 2, 1.3) },
      wf: { headline: T(60, 140, 700, 52, 3, 1.15), total: { x: 800, y: 140, w: 220, h: 100 }, words: T(800, 242, 220, 16, 2, 1.3), description: T(60, 1540, 960, 22, 2, 1.4), times: T(60, 1610, 960, 18, 2, 1.3) },
    },
    '16x9': {
      brand: T(80, 36, 500, 16), headline: T(80, 90, 1500, 56, 2, 1.15), description: T(80, 850, 1060, 22, 3, 1.4), credit: T(80, 990, 1760, 16, 3, 1.3),
      map: { box: { x: 0, y: 260, w: 1920, h: 560 }, room: { x: 60, y: 280, w: 1800, h: 520 }, fill: 0.94 },
      decor: [...bars([1920, 1080], 260, 820), line('Rule', { x: 80, y: 236, w: 60 }, Dc.ink, 2)],
      keyed: { anchor: 'top', key: { x: 1200, y: 840, w: 680, h: 100 }, room: { x: 60, y: 280, w: 1800, h: 520 }, decor: [] },
      fc: { badge: { x: 1460, y: 30, w: 420, h: 30 }, description: T(80, 850, 1060, 22, 1, 1.4), times: T(80, 892, 1060, 18, 2, 1.3) },
      wf: { headline: T(80, 90, 1200, 56, 2, 1.15), total: { x: 1460, y: 90, w: 400, h: 100 }, words: T(1460, 194, 400, 16, 1), description: T(80, 850, 1060, 22, 2, 1.4), times: T(80, 916, 1060, 18, 2, 1.3) },
    },
  }),
};

export const MORE_STARTS = [editorial, technical, infographic, photographic, retro, highImpact, geographic, luxury, split, documentary];
