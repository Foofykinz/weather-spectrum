// Starting points for Studio's graphics: drawn first as prototypes for the Severe risk graphic (SPC's
// risk levels: posts.js buildSeverePost) and approved by the owner (2026-12-08), then given to the
// other graphics (docs/studio-starting-points-plan.md). A graphic whose key carries the reading (a
// rainfall scale, a warning's legend and facts: startList.js PROFILES) shows it in every design:
// `keyed` is each shape's designed place for it (the key's box, the room the weather is framed in
// beside it, and the panel or shade behind it), used instead of the design's own legend place when
// that place is missing or too small (a briefing's key carries facts: up to ~110 px).
//   keyed: { key, room, map?, anchor: 'top' | 'bottom', decor: [...] }  decor replaces the design's
//   own by name; a `panel` shrinks with the key when the key is one row of swatches, toward anchor.
// Each gives, for every shape, where each part goes (the map and the room its weather is framed
// in, the headline, the description, the legend when the design shows one, the brand, the credit),
// one look for all shapes (variants carry boxes, not styles), and abstract decor (shades, rules,
// cards, panels). Nothing here is weather data: the map, its colors, the legend and the credit
// stay the template's own. Sizes are composition pixels at 1080 on the short side.


import { START_NAMES } from './startNames.js';

const named = (id) => START_NAMES.find((d) => d.id === id);
// A text box of `lines` lines at `size` (top at y).
const T = (x, y, w, size, lines = 1, lh = 1.15) => ({ x, y, w, h: Math.ceil(size * lh * lines) + 4 });
const grad = (stops, angle = 90) => ({ angle, stops });
const words = (font, weight, size, color, extra = {}) => ({ font, weight, size, color, align: 'left', valign: 'top', padding: 0, fill: null, shadow: false, letterSpacing: 0, case: 'none', lineHeight: 1.15, fit: 'shrink', radius: 0, stroke: null, strokeW: 0, ...extra });
const rect = (name, box, style, over = true) => ({ name, over, box, style });
const panel = (name, box, style, over = true) => ({ ...rect(name, box, style, over), panel: true });
const line = (name, box, stroke, strokeW = 2) => ({ name, line: true, box: { ...box, h: 0 }, style: { stroke, strokeW } });
const plain = (land, water, boundary, labelColor) => ({ basemap: 'plain', look: { land, water, boundary, labelColor, states: true, counties: false, towns: false, interstates: false, highways: false } });

// ---------- 1. Clean: light and sharp; the map leads in a framed card, the words beneath.
const C = { bg: '#f4f6f9', ink: '#0b1424', muted: '#4a5668', hair: '#d3d9e2' };
const clean = {
  ...named('clean'),
  styles: {
    background: { fill: C.bg, gradient: null },
    map: { style: { radius: 20, stroke: '#cdd4de', strokeW: 2 }, map: plain('#e6eaf0', '#c6d3df', '#7d8a9c', '#18212e') },
    headline: words('inter', 800, 68, C.ink, { letterSpacing: -1, lineHeight: 1.05 }),
    description: words('inter', 500, 30, C.muted, { lineHeight: 1.3 }),
    brand: words('inter', 700, 24, C.ink),
    credit: words('inter', 500, 16, C.muted, { align: 'right', lineHeight: 1.3 }),
    key: { size: 20, scale: 1, color: C.ink, ownColor: true, fill: null, align: 'center' },
  },
  shapes: {
    '4x5': { map: { box: { x: 60, y: 60, w: 960, h: 760 }, room: { x: 100, y: 100, w: 880, h: 680 }, fill: 0.95 }, headline: T(60, 856, 960, 68, 2, 1.05), description: T(60, 1016, 960, 26, 6, 1.3), brand: T(60, 1262, 400, 24), credit: T(470, 1252, 550, 16, 3, 1.3), decor: [line('Rule', { x: 60, y: 1236, w: 960 }, C.hair)], keyed: { anchor: 'bottom', key: { x: 92, y: 698, w: 896, h: 100 }, room: { x: 100, y: 100, w: 880, h: 570 }, decor: [panel('Key panel', { x: 76, y: 692, w: 928, h: 112 }, { fill: 'rgba(244,246,249,0.94)', radius: 14 })] } },
    '1x1': { map: { box: { x: 60, y: 60, w: 960, h: 560 }, room: { x: 90, y: 90, w: 900, h: 500 }, fill: 0.95 }, headline: T(60, 648, 960, 60, 2, 1.05), description: T(60, 782, 960, 24, 6, 1.3), brand: T(60, 1008, 400, 24), credit: T(470, 1002, 550, 16, 2, 1.3), decor: [line('Rule', { x: 60, y: 988, w: 960 }, C.hair)], keyed: { anchor: 'bottom', key: { x: 92, y: 506, w: 896, h: 96 }, room: { x: 90, y: 86, w: 900, h: 400 }, decor: [panel('Key panel', { x: 76, y: 500, w: 928, h: 106 }, { fill: 'rgba(244,246,249,0.94)', radius: 14 })] } },
    '9x16': { map: { box: { x: 60, y: 160, w: 960, h: 1100 }, room: { x: 100, y: 200, w: 880, h: 1020 }, fill: 0.95 }, headline: T(60, 1320, 960, 80, 2, 1.05), description: T(60, 1514, 900, 34, 3, 1.3), brand: T(60, 1780, 400, 24), credit: T(470, 1770, 550, 16, 3, 1.3), decor: [line('Rule', { x: 60, y: 1740, w: 960 }, C.hair)], keyed: { anchor: 'bottom', key: { x: 92, y: 1138, w: 896, h: 100 }, room: { x: 100, y: 200, w: 880, h: 910 }, decor: [panel('Key panel', { x: 76, y: 1132, w: 928, h: 112 }, { fill: 'rgba(244,246,249,0.94)', radius: 14 })] } },
    '16x9': { map: { box: { x: 60, y: 60, w: 1800, h: 660 }, room: { x: 100, y: 90, w: 1720, h: 600 }, fill: 0.95 }, headline: T(60, 756, 1000, 64, 2, 1.05), description: T(1140, 762, 720, 24, 7, 1.3), brand: T(60, 1022, 400, 24), credit: T(1100, 1012, 760, 16, 2, 1.3), decor: [line('Rule', { x: 60, y: 1000, w: 1800 }, C.hair)], keyed: { anchor: 'bottom', key: { x: 460, y: 598, w: 1000, h: 100 }, room: { x: 100, y: 86, w: 1720, h: 490 }, decor: [panel('Key panel', { x: 444, y: 592, w: 1032, h: 112 }, { fill: 'rgba(244,246,249,0.94)', radius: 14 })] } },
  },
};

// ---------- 2. Dark cinematic: the night map is the whole frame; the words fade up out of it, centred.
const D = { bg: '#02040a', ink: '#eef2f8', muted: 'rgba(214,224,238,0.74)' };
const cineShades = (F, top, foot) => [
  rect('Shade (top)', { x: 0, y: 0, w: F[0], h: top }, { gradient: grad([[0, 'rgba(2,4,10,0.94)'], [0.62, 'rgba(2,4,10,0.78)'], [1, 'rgba(2,4,10,0)']]) }),
  rect('Shade (foot)', { x: 0, y: foot, w: F[0], h: F[1] - foot }, { gradient: grad([[0, 'rgba(2,4,10,0)'], [0.55, 'rgba(2,4,10,0.86)'], [1, 'rgba(2,4,10,0.94)']]) }),
];
const cinematic = {
  ...named('cinematic'),
  styles: {
    background: { fill: D.bg, gradient: null },
    map: { style: { radius: 0, stroke: null, strokeW: 0 }, map: { basemap: 'night', look: null } },
    headline: words('raleway', 700, 56, D.ink, { align: 'center', case: 'upper', letterSpacing: 6, lineHeight: 1.12 }),
    description: words('raleway', 500, 22, D.muted, { align: 'center', lineHeight: 1.4 }),
    brand: words('raleway', 700, 18, D.muted, { align: 'center', case: 'upper', letterSpacing: 8 }),
    credit: words('inter', 500, 16, 'rgba(214,224,238,0.6)', { align: 'center', lineHeight: 1.25 }),
    key: { size: 20, scale: 1, color: D.ink, ownColor: true, fill: null, align: 'center' },
  },
  shapes: {
    '4x5': { map: { box: { x: 0, y: 0, w: 1080, h: 1350 }, room: { x: 60, y: 470, w: 960, h: 700 }, fill: 0.96 }, headline: T(90, 110, 900, 56, 2, 1.12), description: T(120, 292, 840, 22, 5, 1.4), brand: T(90, 1240, 900, 18), credit: T(90, 1280, 900, 16, 2, 1.25), decor: [...cineShades([1080, 1350], 580, 1140), line('Rule', { x: 500, y: 268, w: 80 }, 'rgba(214,224,238,0.5)', 1.5)], keyed: { anchor: 'bottom', key: { x: 140, y: 1112, w: 800, h: 108 }, room: { x: 60, y: 470, w: 960, h: 600 }, decor: [cineShades([1080, 1350], 580, 990)[1]] } },
    '1x1': { map: { box: { x: 0, y: 0, w: 1080, h: 1080 }, room: { x: 60, y: 380, w: 960, h: 540 }, fill: 0.96 }, headline: T(90, 80, 900, 52, 2, 1.12), description: T(120, 246, 840, 22, 4, 1.4), brand: T(90, 980, 900, 18), credit: T(90, 1018, 900, 16, 2, 1.25), decor: [...cineShades([1080, 1080], 470, 900), line('Rule', { x: 500, y: 224, w: 80 }, 'rgba(214,224,238,0.5)', 1.5)], keyed: { anchor: 'bottom', key: { x: 140, y: 860, w: 800, h: 108 }, room: { x: 60, y: 380, w: 960, h: 440 }, decor: [cineShades([1080, 1080], 470, 760)[1]] } },
    '9x16': { map: { box: { x: 0, y: 0, w: 1080, h: 1920 }, room: { x: 60, y: 760, w: 960, h: 880 }, fill: 0.96 }, headline: T(90, 220, 900, 66, 3, 1.12), description: T(100, 470, 880, 26, 7, 1.4), brand: T(90, 1700, 900, 20), credit: T(90, 1740, 900, 16, 2, 1.25), decor: [...cineShades([1080, 1920], 820, 1560), line('Rule', { x: 500, y: 452, w: 80 }, 'rgba(214,224,238,0.5)', 1.5)], keyed: { anchor: 'bottom', key: { x: 140, y: 1572, w: 800, h: 108 }, room: { x: 60, y: 760, w: 960, h: 760 }, decor: [cineShades([1080, 1920], 820, 1420)[1]] } },
    '16x9': { map: { box: { x: 0, y: 0, w: 1920, h: 1080 }, room: { x: 200, y: 350, w: 1520, h: 620 }, fill: 0.96 }, headline: T(260, 60, 1400, 56, 2, 1.12), description: T(260, 226, 1400, 22, 3, 1.4), brand: T(260, 982, 1400, 18), credit: T(260, 1018, 1400, 16, 2, 1.25), decor: [...cineShades([1920, 1080], 440, 940), line('Rule', { x: 920, y: 204, w: 80 }, 'rgba(214,224,238,0.5)', 1.5)], keyed: { anchor: 'bottom', key: { x: 460, y: 856, w: 1000, h: 108 }, room: { x: 200, y: 350, w: 1520, h: 460 }, decor: [cineShades([1920, 1080], 440, 760)[1]] } },
  },
};

// ---------- 3. Contemporary: muted and modular; the map, the key, the words and the credit in even cards.
const K = { bg: '#1b1f26', card: '#252a33', ink: '#ece7df', muted: '#aaa59c', accent: '#9fb4a4' };
const card = (name, box) => rect(name, box, { fill: K.card, radius: 18 }, false);
const contemporary = {
  ...named('contemporary'),
  styles: {
    background: { fill: K.bg, gradient: null },
    map: { style: { radius: 18, stroke: null, strokeW: 0 }, map: plain('#2c323c', '#171b21', '#5d6573', '#ece7df') },
    headline: words('poppins', 600, 56, K.ink, { lineHeight: 1.1 }),
    description: words('plex', 400, 26, K.muted, { lineHeight: 1.35 }),
    legend: { size: 20, scale: 1, color: K.ink, ownColor: true, fill: null },
    key: { size: 20, scale: 1, color: K.ink, ownColor: true, fill: null, align: 'center' },
    brand: words('poppins', 600, 22, K.ink),
    credit: words('plex', 400, 16, K.muted, { lineHeight: 1.3 }),
  },
  shapes: {
    '4x5': { headline: T(60, 80, 960, 56, 2, 1.1), description: T(60, 256, 960, 26, 3, 1.35), map: { box: { x: 60, y: 400, w: 960, h: 620 }, room: { x: 90, y: 430, w: 900, h: 560 }, fill: 0.95 }, legend: { x: 60, y: 1077, w: 960, h: 40 }, brand: T(92, 1180, 320, 22), credit: T(430, 1176, 560, 16, 4, 1.3), decor: [rect('Accent', { x: 60, y: 230, w: 64, h: 6 }, { fill: K.accent, radius: 3 }), card('Card (key)', { x: 60, y: 1044, w: 960, h: 86 }), card('Card (credit)', { x: 60, y: 1150, w: 960, h: 140 })], keyed: { anchor: 'top', map: { x: 60, y: 400, w: 960, h: 580 }, key: { x: 76, y: 1010, w: 928, h: 110 }, room: { x: 90, y: 430, w: 900, h: 520 }, decor: [card('Card (key)', { x: 60, y: 1000, w: 960, h: 130 })] } },
    '1x1': { headline: T(60, 56, 960, 48, 2, 1.1), description: T(60, 208, 960, 24, 2, 1.35), map: { box: { x: 60, y: 310, w: 960, h: 520 }, room: { x: 90, y: 330, w: 900, h: 480 }, fill: 0.95 }, legend: { x: 60, y: 876, w: 960, h: 40 }, brand: T(92, 968, 320, 22), credit: T(430, 960, 560, 16, 3, 1.3), decor: [rect('Accent', { x: 60, y: 184, w: 64, h: 6 }, { fill: K.accent, radius: 3 }), card('Card (key)', { x: 60, y: 846, w: 960, h: 80 }), card('Card (credit)', { x: 60, y: 942, w: 960, h: 104 })], keyed: { anchor: 'top', map: { x: 60, y: 310, w: 960, h: 480 }, key: { x: 76, y: 812, w: 928, h: 108 }, room: { x: 90, y: 330, w: 900, h: 440 }, decor: [card('Card (key)', { x: 60, y: 806, w: 960, h: 120 })] } },
    '9x16': { headline: T(60, 200, 960, 64, 2, 1.1), description: T(60, 400, 960, 30, 3, 1.35), map: { box: { x: 60, y: 580, w: 960, h: 900 }, room: { x: 90, y: 610, w: 900, h: 840 }, fill: 0.95 }, legend: { x: 60, y: 1539, w: 960, h: 40 }, brand: T(92, 1640, 400, 24), credit: T(92, 1690, 896, 16, 4, 1.3), decor: [rect('Accent', { x: 60, y: 370, w: 64, h: 6 }, { fill: K.accent, radius: 3 }), card('Card (key)', { x: 60, y: 1504, w: 960, h: 90 }), card('Card (credit)', { x: 60, y: 1614, w: 960, h: 180 })], keyed: { anchor: 'top', map: { x: 60, y: 580, w: 960, h: 860 }, key: { x: 76, y: 1472, w: 928, h: 110 }, room: { x: 90, y: 610, w: 900, h: 800 }, decor: [card('Card (key)', { x: 60, y: 1460, w: 960, h: 134 })] } },
    '16x9': { headline: T(60, 80, 520, 52, 3, 1.1), description: T(60, 310, 520, 26, 6, 1.35), brand: T(92, 866, 456, 22), credit: T(92, 910, 456, 16, 5, 1.3), map: { box: { x: 620, y: 60, w: 1240, h: 860 }, room: { x: 650, y: 90, w: 1180, h: 800 }, fill: 0.95 }, legend: { x: 620, y: 970, w: 1240, h: 40 }, decor: [rect('Accent', { x: 60, y: 280, w: 64, h: 6 }, { fill: K.accent, radius: 3 }), card('Card (credit)', { x: 60, y: 840, w: 520, h: 180 }), card('Card (key)', { x: 620, y: 940, w: 1240, h: 80 })], keyed: { anchor: 'top', map: { x: 620, y: 60, w: 1240, h: 820 }, key: { x: 636, y: 906, w: 1208, h: 108 }, room: { x: 650, y: 90, w: 1180, h: 760 }, decor: [card('Card (key)', { x: 620, y: 900, w: 1240, h: 120 })] } },
  },
};

// ---------- 4. Dramatic: black, huge condensed type that runs into the map below it.
const R = { bg: '#000000', ink: '#ffffff' };
const dramaFade = (F, y, h) => rect('Fade (foot of map)', { x: 0, y, w: F, h }, { gradient: grad([[0, 'rgba(0,0,0,0)'], [1, '#000000']]) });
const dramatic = {
  ...named('dramatic'),
  styles: {
    background: { fill: R.bg, gradient: null },
    map: { style: { radius: 0, stroke: null, strokeW: 0 }, map: { basemap: 'terrain', look: null } },
    headline: words('anton', 400, 170, R.ink, { case: 'upper', lineHeight: 0.92, letterSpacing: 0 }),
    description: words('inter', 600, 26, R.ink, { lineHeight: 1.3 }),
    brand: words('inter', 800, 20, R.ink, { case: 'upper', letterSpacing: 4 }),
    credit: words('inter', 500, 16, 'rgba(255,255,255,0.66)', { lineHeight: 1.25 }),
    key: { size: 20, scale: 1, color: R.ink, ownColor: true, fill: null, align: 'center' },
  },
  shapes: {
    '4x5': { map: { box: { x: 0, y: 0, w: 1080, h: 860 }, room: { x: 40, y: 50, w: 1000, h: 620 }, fill: 0.96 }, headline: T(52, 700, 980, 170, 2, 0.92), description: T(60, 1086, 960, 26, 3, 1.3), brand: T(60, 1234, 600, 20), credit: T(60, 1272, 960, 16, 2, 1.25), decor: [dramaFade(1080, 600, 260), rect('Bar', { x: 60, y: 1058, w: 120, h: 8 }, { fill: R.ink })], keyed: { anchor: 'top', key: { x: 90, y: 24, w: 900, h: 108 }, room: { x: 40, y: 180, w: 1000, h: 490 }, decor: [panel('Shade (key)', { x: 0, y: 0, w: 1080, h: 190 }, { gradient: grad([[0, 'rgba(0,0,0,0.9)'], [0.7, 'rgba(0,0,0,0.75)'], [1, 'rgba(0,0,0,0)']]) })] } },
    '1x1': { map: { box: { x: 0, y: 0, w: 1080, h: 600 }, room: { x: 40, y: 40, w: 1000, h: 400 }, fill: 0.96 }, headline: { x: 52, y: 480, w: 980, h: 300 }, description: T(60, 836, 960, 22, 3, 1.3), brand: T(60, 948, 600, 20), credit: T(60, 988, 960, 16, 2, 1.25), decor: [dramaFade(1080, 380, 220), rect('Bar', { x: 60, y: 810, w: 120, h: 8 }, { fill: R.ink })], keyed: { anchor: 'top', key: { x: 90, y: 20, w: 900, h: 108 }, room: { x: 40, y: 170, w: 1000, h: 280 }, decor: [panel('Shade (key)', { x: 0, y: 0, w: 1080, h: 180 }, { gradient: grad([[0, 'rgba(0,0,0,0.9)'], [0.7, 'rgba(0,0,0,0.75)'], [1, 'rgba(0,0,0,0)']]) })] } },
    '9x16': { map: { box: { x: 0, y: 0, w: 1080, h: 1180 }, room: { x: 40, y: 160, w: 1000, h: 780 }, fill: 0.96 }, headline: T(52, 1020, 980, 200, 2, 0.92), description: T(60, 1470, 960, 30, 3, 1.3), brand: T(60, 1690, 600, 22), credit: T(60, 1730, 960, 16, 2, 1.25), decor: [dramaFade(1080, 880, 300), rect('Bar', { x: 60, y: 1440, w: 120, h: 8 }, { fill: R.ink })], keyed: { anchor: 'top', key: { x: 90, y: 140, w: 900, h: 108 }, room: { x: 40, y: 300, w: 1000, h: 640 }, decor: [panel('Shade (key)', { x: 0, y: 0, w: 1080, h: 300 }, { gradient: grad([[0, 'rgba(0,0,0,0.9)'], [0.7, 'rgba(0,0,0,0.75)'], [1, 'rgba(0,0,0,0)']]) })] } },
    '16x9': { map: { box: { x: 0, y: 0, w: 1920, h: 640 }, room: { x: 200, y: 30, w: 1520, h: 520 }, fill: 0.96 }, headline: T(58, 560, 1800, 170, 1, 0.92), description: T(64, 800, 1100, 26, 3, 1.3), brand: T(64, 958, 600, 20), credit: T(64, 996, 1500, 16, 2, 1.25), decor: [dramaFade(1920, 440, 200), rect('Bar', { x: 64, y: 770, w: 120, h: 8 }, { fill: R.ink })], keyed: { anchor: 'top', key: { x: 460, y: 20, w: 1000, h: 104 }, room: { x: 200, y: 150, w: 1520, h: 400 }, decor: [panel('Shade (key)', { x: 0, y: 0, w: 1920, h: 160 }, { gradient: grad([[0, 'rgba(0,0,0,0.9)'], [0.7, 'rgba(0,0,0,0.75)'], [1, 'rgba(0,0,0,0)']]) })] } },
  },
};

// ---------- 5. Minimalist: restrained; the map a square block off one edge, open space, small type.
const M = { bg: '#0d0e10', ink: '#e9e9e6', muted: '#8d8e89' };
const minimalist = {
  ...named('minimalist'),
  styles: {
    background: { fill: M.bg, gradient: null },
    map: { style: { radius: 0, stroke: null, strokeW: 0 }, map: plain('#1b1d21', '#0d0e10', '#4b4f57', '#d6d6d2') },
    headline: words('inter', 600, 44, M.ink, { lineHeight: 1.15, letterSpacing: -0.5 }),
    description: words('inter', 400, 20, M.muted, { lineHeight: 1.45 }),
    brand: words('inter', 600, 16, M.muted, { case: 'upper', letterSpacing: 3 }),
    credit: words('inter', 400, 16, 'rgba(141,142,137,0.85)', { align: 'right', lineHeight: 1.3 }),
    key: { size: 17, scale: 1, color: M.ink, ownColor: true, fill: null, align: 'center' },
  },
  shapes: {
    '4x5': { headline: T(80, 120, 560, 44, 2), map: { box: { x: 360, y: 290, w: 720, h: 720 }, room: { x: 380, y: 310, w: 680, h: 680 }, fill: 0.94 }, description: T(80, 1072, 880, 20, 5, 1.45), brand: T(80, 1276, 400, 16), credit: T(560, 1262, 440, 16, 2, 1.3), decor: [line('Rule', { x: 80, y: 1048, w: 40 }, M.ink, 2)], keyed: { anchor: 'bottom', key: { x: 376, y: 910, w: 688, h: 94 }, room: { x: 380, y: 310, w: 680, h: 580 }, decor: [panel('Key band', { x: 360, y: 904, w: 720, h: 106 }, { fill: 'rgba(13,14,16,0.9)' })] } },
    '1x1': { headline: T(80, 80, 520, 40, 2), map: { box: { x: 440, y: 150, w: 640, h: 640 }, room: { x: 460, y: 170, w: 600, h: 600 }, fill: 0.94 }, description: T(80, 846, 900, 20, 4, 1.45), brand: T(80, 1016, 400, 16), credit: T(560, 1004, 440, 16, 2, 1.3), decor: [line('Rule', { x: 80, y: 822, w: 40 }, M.ink, 2)], keyed: { anchor: 'bottom', key: { x: 452, y: 692, w: 616, h: 92 }, room: { x: 460, y: 170, w: 600, h: 506 }, decor: [panel('Key band', { x: 440, y: 686, w: 640, h: 104 }, { fill: 'rgba(13,14,16,0.9)' })] } },
    '9x16': { brand: T(80, 150, 400, 16), headline: T(80, 240, 700, 50, 2), description: T(80, 424, 880, 24, 6, 1.45), credit: T(200, 940, 640, 16, 2, 1.3), map: { box: { x: 0, y: 1000, w: 840, h: 920 }, room: { x: 40, y: 1040, w: 760, h: 720 }, fill: 0.94 }, decor: [line('Rule', { x: 80, y: 398, w: 40 }, M.ink, 2)], keyed: { anchor: 'top', key: { x: 20, y: 1006, w: 800, h: 100 }, room: { x: 40, y: 1130, w: 760, h: 630 }, decor: [panel('Key band', { x: 0, y: 1000, w: 840, h: 112 }, { fill: 'rgba(13,14,16,0.9)' })] } },
    '16x9': { brand: T(100, 80, 400, 16), headline: T(100, 160, 620, 48, 2), map: { box: { x: 840, y: 0, w: 1080, h: 1080 }, room: { x: 880, y: 60, w: 1000, h: 960 }, fill: 0.94 }, description: T(100, 624, 640, 22, 9, 1.45), credit: T(100, 990, 640, 16, 2, 1.3), decor: [line('Rule', { x: 100, y: 600, w: 40 }, M.ink, 2)], keyed: { anchor: 'bottom', key: { x: 860, y: 976, w: 1040, h: 98 }, room: { x: 880, y: 60, w: 1000, h: 890 }, decor: [panel('Key band', { x: 840, y: 970, w: 1080, h: 110 }, { fill: 'rgba(13,14,16,0.9)' })] } },
  },
};

// ---------- 6. Broadcast: the terrain map full frame; a bug, the key strip and a lower third stacked at the foot.
const B = { navy: 'rgba(9,22,44,0.94)', deep: 'rgba(4,10,22,0.92)', accent: '#38bdf8', ink: '#ffffff', muted: 'rgba(226,232,240,0.8)' };
const ltStack = (F, key, lt, desc, cred) => [
  rect('Key strip', { x: 0, y: key, w: F[0], h: lt - key }, { fill: 'rgba(4,10,22,0.78)' }),
  rect('Lower third', { x: 0, y: lt, w: F[0], h: desc - lt }, { fill: B.navy }),
  rect('Lower third tab', { x: 0, y: lt, w: 14, h: desc - lt }, { fill: B.accent }),
  rect('Description strip', { x: 0, y: desc, w: F[0], h: cred - desc }, { fill: B.deep }),
  rect('Credit strip', { x: 0, y: cred, w: F[0], h: F[1] - cred }, { fill: 'rgba(2,6,14,0.95)' }),
];
const bug = (x, y) => rect('Bug tab', { x, y, w: 8, h: 56 }, { fill: B.accent });
const broadcast = {
  ...named('broadcast'),
  styles: {
    background: { fill: '#050b16', gradient: null },
    map: { style: { radius: 0, stroke: null, strokeW: 0 }, map: { basemap: 'terrain', look: null } },
    headline: words('barlow', 700, 64, B.ink, { case: 'upper', lineHeight: 1.0, letterSpacing: 0.5, valign: 'middle' }),
    description: words('plex', 500, 24, B.muted, { lineHeight: 1.25, valign: 'middle' }),
    legend: { size: 22, scale: 1, color: B.ink, ownColor: true, fill: null },
    key: { size: 22, scale: 1, color: B.ink, ownColor: true, fill: null, align: 'center' },
    brand: words('barlow', 700, 22, B.ink, { case: 'upper', letterSpacing: 2, fill: B.navy, padding: 16, valign: 'middle' }),
    credit: words('plex', 400, 16, 'rgba(203,213,225,0.75)', { lineHeight: 1.25, valign: 'middle' }),
  },
  shapes: {
    '4x5': { map: { box: { x: 0, y: 0, w: 1080, h: 1350 }, room: { x: 0, y: 140, w: 1080, h: 780 }, fill: 0.96 }, brand: { x: 50, y: 50, w: 330, h: 56 }, legend: { x: 0, y: 964, w: 1080, h: 43 }, headline: { x: 50, y: 1022, w: 990, h: 168 }, description: { x: 50, y: 1204, w: 990, h: 72 }, credit: { x: 50, y: 1284, w: 990, h: 62 }, decor: [...ltStack([1080, 1350], 940, 1010, 1200, 1280), bug(50, 50)], keyed: { anchor: 'bottom', key: { x: 40, y: 890, w: 1000, h: 112 }, room: { x: 0, y: 140, w: 1080, h: 720 }, decor: [panel('Key strip', { x: 0, y: 880, w: 1080, h: 130 }, { fill: 'rgba(4,10,22,0.78)' })] } },
    '1x1': { map: { box: { x: 0, y: 0, w: 1080, h: 1080 }, room: { x: 0, y: 120, w: 1080, h: 560 }, fill: 0.96 }, brand: { x: 50, y: 44, w: 330, h: 56 }, legend: { x: 0, y: 721, w: 1080, h: 43 }, headline: { x: 50, y: 772, w: 990, h: 136 }, description: { x: 50, y: 920, w: 990, h: 84 }, credit: { x: 50, y: 1014, w: 990, h: 62 }, decor: [...ltStack([1080, 1080], 700, 764, 914, 1010), bug(50, 44)], keyed: { anchor: 'bottom', key: { x: 40, y: 648, w: 1000, h: 110 }, room: { x: 0, y: 120, w: 1080, h: 500 }, decor: [panel('Key strip', { x: 0, y: 640, w: 1080, h: 124 }, { fill: 'rgba(4,10,22,0.78)' })] } },
    '9x16': { map: { box: { x: 0, y: 0, w: 1080, h: 1920 }, room: { x: 0, y: 260, w: 1080, h: 940 }, fill: 0.96 }, brand: { x: 50, y: 150, w: 330, h: 56 }, legend: { x: 0, y: 1279, w: 1080, h: 43 }, headline: { x: 50, y: 1342, w: 990, h: 196 }, description: { x: 50, y: 1558, w: 990, h: 84 }, credit: { x: 50, y: 1658, w: 990, h: 76 }, decor: [...ltStack([1080, 1920], 1250, 1330, 1550, 1650), bug(50, 150)], keyed: { anchor: 'bottom', key: { x: 40, y: 1208, w: 1000, h: 114 }, room: { x: 0, y: 260, w: 1080, h: 900 }, decor: [panel('Key strip', { x: 0, y: 1196, w: 1080, h: 134 }, { fill: 'rgba(4,10,22,0.78)' })] } },
    '16x9': { map: { box: { x: 0, y: 0, w: 1920, h: 1080 }, room: { x: 0, y: 130, w: 1920, h: 640 }, fill: 0.96 }, brand: { x: 60, y: 44, w: 330, h: 56 }, legend: { x: 1220, y: 65, w: 660, h: 43 }, headline: { x: 90, y: 830, w: 1780, h: 130 }, description: { x: 90, y: 972, w: 1780, h: 50 }, credit: { x: 90, y: 1032, w: 1780, h: 44 }, decor: [rect('Key panel', { x: 1220, y: 40, w: 660, h: 72 }, { fill: 'rgba(4,10,22,0.85)' }), rect('Lower third', { x: 0, y: 820, w: 1920, h: 150 }, { fill: B.navy }), rect('Lower third tab', { x: 0, y: 820, w: 14, h: 150 }, { fill: B.accent }), rect('Description strip', { x: 0, y: 970, w: 1920, h: 60 }, { fill: B.deep }), rect('Credit strip', { x: 0, y: 1030, w: 1920, h: 50 }, { fill: 'rgba(2,6,14,0.95)' }), bug(60, 44)], keyed: { anchor: 'top', key: { x: 1196, y: 52, w: 668, h: 120 }, room: { x: 0, y: 190, w: 1920, h: 580 }, decor: [panel('Key panel', { x: 1180, y: 40, w: 700, h: 144 }, { fill: 'rgba(4,10,22,0.85)' })] } },
  },
};

// ---------- Custom forecasts (your own drawing: startList.js PROFILES forecast). Every forecast
// says what it is and when it's for: the "Independent forecast" designation (with your name when
// you set one, so its length varies: `hug` keeps its pill snug) and the forecast's issue and valid
// times. Each design gives them a place in every shape (fc.badge, fc.times) and a look
// (styles.badge, styles.times), and may shorten the description to make room (fc.description).
// The weather's room is kept clear of them (library/starts.js).
const fc = (d, styles, shapes) => {
  Object.assign(d.styles, styles);
  for (const [f, v] of Object.entries(shapes)) d.shapes[f].fc = v;
};
fc(
  clean,
  { times: words('inter', 600, 22, C.ink, { lineHeight: 1.25 }), badge: words('inter', 700, 16, '#ffffff', { fill: C.ink, radius: 17, case: 'upper', letterSpacing: 1.5, valign: 'middle', hug: 16 }) },
  {
    '4x5': { badge: { x: 84, y: 84, w: 420, h: 34 }, description: T(60, 1016, 960, 26, 4, 1.3), times: T(60, 1166, 960, 22, 2, 1.25) },
    '1x1': { badge: { x: 84, y: 84, w: 420, h: 34 }, description: T(60, 782, 960, 24, 3, 1.3), times: T(60, 892, 960, 20, 2, 1.25) },
    '9x16': { badge: { x: 84, y: 184, w: 420, h: 34 }, times: T(60, 1664, 960, 22, 2, 1.25) },
    '16x9': { badge: { x: 84, y: 84, w: 420, h: 34 }, times: T(60, 906, 1000, 20, 2, 1.25) },
  }
);
fc(
  cinematic,
  { times: words('raleway', 600, 18, D.muted, { align: 'center', case: 'upper', letterSpacing: 2, lineHeight: 1.3 }), badge: words('raleway', 700, 16, D.ink, { align: 'center', case: 'upper', letterSpacing: 4, border: 'rgba(238,242,248,0.55)', borderW: 1.5, radius: 15, valign: 'middle', hug: 18 }) },
  {
    '4x5': { badge: { x: 330, y: 40, w: 420, h: 30 }, description: T(120, 292, 840, 22, 4, 1.4), times: T(120, 424, 840, 18, 2, 1.3) },
    '1x1': { badge: { x: 330, y: 28, w: 420, h: 30 }, description: T(120, 246, 840, 22, 3, 1.4), times: T(120, 348, 840, 18, 2, 1.3) },
    '9x16': { badge: { x: 330, y: 150, w: 420, h: 32 }, description: T(100, 470, 880, 26, 6, 1.4), times: T(100, 700, 880, 20, 2, 1.3) },
    '16x9': { badge: { x: 750, y: 14, w: 420, h: 30 }, description: T(260, 226, 1400, 22, 2, 1.4), times: T(260, 298, 1400, 18, 1, 1.3) },
  }
);
fc(
  contemporary,
  { times: words('plex', 500, 18, K.accent, { lineHeight: 1.3 }), badge: words('plex', 600, 16, K.accent, { align: 'right', case: 'upper', letterSpacing: 1.5, border: K.accent, borderW: 1.5, radius: 16, valign: 'middle', hug: 14 }) },
  {
    '4x5': { badge: { x: 600, y: 30, w: 420, h: 32 }, description: T(60, 256, 960, 26, 2, 1.35), times: T(60, 344, 960, 18, 2, 1.3) },
    '1x1': { badge: { x: 600, y: 12, w: 420, h: 30 }, description: T(60, 206, 960, 24, 2, 1.3), times: T(60, 280, 960, 18, 1, 1.3) },
    '9x16': { badge: { x: 600, y: 130, w: 420, h: 34 }, description: T(60, 400, 960, 30, 2, 1.35), times: T(60, 500, 960, 20, 2, 1.3) },
    '16x9': { badge: { x: 60, y: 30, w: 520, h: 32 }, times: T(60, 556, 520, 20, 3, 1.3) },
  }
);
// (Dramatic: the times beside the bar, the designation boxed at the foot opposite the brand.)
const dramaBadge = words('inter', 800, 16, R.ink, { align: 'right', case: 'upper', letterSpacing: 3, border: R.ink, borderW: 1.5, radius: 0, valign: 'middle', hug: 12 });
fc(
  dramatic,
  { times: words('inter', 700, 18, R.ink, { case: 'upper', letterSpacing: 1, lineHeight: 1.25 }), badge: dramaBadge },
  {
    '4x5': { badge: { x: 680, y: 1230, w: 340, h: 30 }, times: T(200, 1050, 820, 18, 2, 1.25), description: T(60, 1110, 960, 26, 2, 1.3) },
    '1x1': { badge: { x: 680, y: 944, w: 340, h: 30 }, times: T(200, 802, 820, 18, 2, 1.25), description: T(60, 860, 960, 22, 2, 1.3) },
    '9x16': { badge: { x: 680, y: 1688, w: 340, h: 30 }, times: T(200, 1432, 820, 20, 2, 1.25), description: T(60, 1500, 960, 30, 3, 1.3) },
    '16x9': { badge: { x: 1440, y: 954, w: 420, h: 30 }, times: T(204, 762, 1000, 18, 2, 1.25), description: T(64, 822, 1100, 26, 3, 1.3) },
  }
);
fc(
  minimalist,
  { times: words('inter', 400, 18, M.muted, { lineHeight: 1.4 }), badge: words('inter', 600, 16, M.ink, { case: 'upper', letterSpacing: 1.5, lineHeight: 1.3 }) },
  {
    '4x5': { badge: { x: 80, y: 300, w: 260, h: 46 }, times: T(80, 362, 260, 18, 5, 1.4) },
    '1x1': { badge: { x: 80, y: 220, w: 340, h: 46 }, times: T(80, 282, 340, 18, 4, 1.4) },
    '9x16': { badge: { x: 80, y: 690, w: 880, h: 24 }, times: T(80, 736, 880, 18, 2, 1.4) },
    '16x9': { badge: { x: 100, y: 320, w: 640, h: 24 }, times: T(100, 366, 640, 20, 3, 1.4) },
  }
);
// (Broadcast: the times as a bug opposite the brand's, the designation a tag under the brand.)
fc(
  broadcast,
  { times: words('barlow', 700, 22, B.ink, { align: 'right', case: 'upper', letterSpacing: 1, fill: B.navy, valign: 'middle', lineHeight: 1.1, hug: 16 }), badge: words('barlow', 700, 18, '#04101f', { fill: B.accent, radius: 4, case: 'upper', letterSpacing: 1.5, valign: 'middle', hug: 12 }) },
  {
    '4x5': { times: { x: 600, y: 50, w: 430, h: 56 }, badge: { x: 50, y: 116, w: 420, h: 32 } },
    '1x1': { times: { x: 600, y: 44, w: 430, h: 56 }, badge: { x: 50, y: 108, w: 420, h: 32 } },
    '9x16': { times: { x: 600, y: 150, w: 430, h: 56 }, badge: { x: 50, y: 214, w: 420, h: 32 } },
    '16x9': { times: { x: 410, y: 44, w: 760, h: 56 }, badge: { x: 60, y: 108, w: 420, h: 32 } },
  }
);

// ---------- Tornado warnings in a time frame (startList.js PROFILES warnFrame). The frame's date is
// the headline and its note (how to read the map) the description; its total is the piece's number,
// with its words ("tornado warnings") under it, and the time frame goes where a forecast's times go.
// Each design gives the number a place in every shape (wf.total, wf.words) and a look
// (styles.total, styles.totalWords), and may move the headline, the description and the time frame
// to make room (wf.headline, wf.description, wf.times; wf.credit for the frame's longer credit). The weather's room is kept clear of them.
const wf = (d, styles, shapes) => {
  Object.assign(d.styles, styles);
  for (const [f, v] of Object.entries(shapes)) d.shapes[f].wf = v;
};
wf(
  clean,
  { total: words('inter', 800, 120, C.ink, { align: 'right', lineHeight: 1, letterSpacing: -2, valign: 'bottom' }), totalWords: words('inter', 700, 18, C.muted, { align: 'right', case: 'upper', letterSpacing: 1.5 }) },
  {
    '4x5': { headline: T(60, 856, 600, 68, 2, 1.05), total: { x: 700, y: 846, w: 320, h: 124 }, words: T(700, 972, 320, 18, 1) },
    '1x1': { headline: T(60, 648, 620, 60, 2, 1.05), total: { x: 700, y: 640, w: 320, h: 104 }, words: T(700, 748, 320, 18, 1) },
    '9x16': { headline: T(60, 1320, 600, 80, 2, 1.05), total: { x: 660, y: 1310, w: 360, h: 150 }, words: T(660, 1462, 360, 18, 1) },
    '16x9': { headline: T(60, 756, 1000, 64, 1, 1.05), description: T(60, 842, 1000, 24, 2, 1.3), times: T(60, 920, 1000, 20, 2, 1.25), total: { x: 1300, y: 744, w: 560, h: 150 }, words: T(1300, 900, 560, 18, 1) },
  }
);
// (Cinematic: the number centred under the times, at the top of the room; a soft shadow over the night map.)
wf(
  cinematic,
  { total: words('raleway', 700, 96, D.ink, { align: 'center', lineHeight: 1, shadow: true, valign: 'middle' }), totalWords: words('raleway', 600, 16, D.ink, { align: 'center', case: 'upper', letterSpacing: 4, shadow: true }) },
  {
    '4x5': { description: T(120, 292, 840, 22, 3, 1.4), times: T(120, 396, 840, 18, 2, 1.3), total: { x: 340, y: 452, w: 400, h: 90 }, words: T(240, 544, 600, 16, 1) },
    '1x1': { description: T(120, 246, 840, 22, 2, 1.4), times: T(120, 318, 840, 18, 2, 1.3), total: { x: 340, y: 374, w: 400, h: 78 }, words: T(240, 454, 600, 16, 1) },
    '9x16': { description: T(100, 470, 880, 26, 4, 1.4), times: T(100, 628, 880, 20, 2, 1.3), total: { x: 290, y: 684, w: 500, h: 120 }, words: T(240, 806, 600, 20, 1) },
    '16x9': { total: { x: 760, y: 330, w: 400, h: 90 }, words: T(660, 420, 600, 16, 1) },
  }
);
// (Contemporary: the number at the head's right, the title beside it.)
wf(
  contemporary,
  { total: words('poppins', 600, 110, K.accent, { align: 'right', lineHeight: 1, valign: 'bottom' }), totalWords: words('plex', 500, 16, K.muted, { align: 'right', case: 'upper', letterSpacing: 1.5 }) },
  {
    '4x5': { headline: T(60, 80, 640, 56, 2, 1.1), total: { x: 720, y: 70, w: 300, h: 124 }, words: T(720, 196, 300, 16, 1) },
    '1x1': { headline: T(60, 56, 640, 48, 2, 1.1), total: { x: 720, y: 46, w: 300, h: 104 }, words: T(720, 152, 300, 16, 1) },
    '9x16': { headline: T(60, 200, 640, 64, 2, 1.1), total: { x: 720, y: 190, w: 300, h: 132 }, words: T(720, 324, 300, 18, 1) },
    '16x9': { total: { x: 60, y: 650, w: 520, h: 120 }, words: T(60, 772, 520, 16, 1) },
  }
);
// (Dramatic: the number as big as the title, opposite the times.)
wf(
  dramatic,
  { total: words('anton', 400, 150, R.ink, { align: 'right', lineHeight: 0.92, valign: 'top' }), totalWords: words('inter', 800, 16, R.ink, { align: 'right', case: 'upper', letterSpacing: 3 }) },
  {
    '4x5': { times: T(200, 1050, 540, 18, 2, 1.25), description: T(60, 1110, 680, 26, 2, 1.3), total: { x: 780, y: 1046, w: 240, h: 140 }, words: T(780, 1188, 240, 16, 1) },
    '1x1': { times: T(200, 802, 560, 18, 2, 1.25), description: T(60, 860, 700, 22, 2, 1.3), total: { x: 780, y: 800, w: 240, h: 118 }, words: T(780, 920, 240, 16, 1) },
    '9x16': { times: T(200, 1432, 540, 20, 2, 1.25), description: T(60, 1500, 680, 30, 3, 1.3), total: { x: 760, y: 1430, w: 260, h: 168 }, words: T(760, 1600, 260, 18, 1) },
    '16x9': { total: { x: 1440, y: 740, w: 420, h: 168 }, words: T(1440, 910, 420, 20, 1) },
  }
);
// (Minimalist: the number at the top of the open column, the time frame under it.)
wf(
  minimalist,
  { total: words('inter', 600, 88, M.ink, { lineHeight: 1, letterSpacing: -2, valign: 'top' }), totalWords: words('inter', 600, 16, M.muted, { case: 'upper', letterSpacing: 1.5 }) },
  {
    '4x5': { total: { x: 80, y: 296, w: 260, h: 90 }, words: T(80, 388, 260, 16, 1), times: T(80, 430, 260, 18, 5, 1.4), credit: T(500, 1236, 500, 16, 4, 1.3) },
    '1x1': { total: { x: 80, y: 210, w: 340, h: 84 }, words: T(80, 298, 340, 16, 1), times: T(80, 340, 340, 18, 4, 1.4), credit: T(480, 994, 520, 16, 3, 1.3) },
    '9x16': { total: { x: 80, y: 660, w: 400, h: 92 }, words: T(80, 756, 400, 16, 1), times: T(80, 800, 880, 18, 2, 1.4) },
    '16x9': { total: { x: 100, y: 300, w: 400, h: 92 }, words: T(100, 396, 400, 16, 1), times: T(100, 440, 640, 20, 3, 1.4) },
  }
);
// (Broadcast: the number in the lower third's right end, the title beside it.)
wf(
  broadcast,
  { total: words('barlow', 700, 110, B.ink, { align: 'right', lineHeight: 0.95, valign: 'middle' }), totalWords: words('barlow', 700, 18, B.accent, { align: 'right', case: 'upper', letterSpacing: 1.5 }) },
  {
    '4x5': { headline: { x: 50, y: 1022, w: 690, h: 168 }, total: { x: 760, y: 1022, w: 280, h: 116 }, words: T(760, 1140, 280, 18, 1) },
    '1x1': { headline: { x: 50, y: 772, w: 690, h: 136 }, total: { x: 760, y: 770, w: 280, h: 104 }, words: T(760, 876, 280, 16, 1) },
    '9x16': { headline: { x: 50, y: 1342, w: 690, h: 196 }, total: { x: 760, y: 1342, w: 280, h: 150 }, words: T(760, 1500, 280, 20, 1) },
    '16x9': { headline: { x: 90, y: 830, w: 1300, h: 130 }, total: { x: 1440, y: 826, w: 430, h: 108 }, words: T(1440, 938, 430, 18, 1) },
  }
);

export const GRAPHIC_STARTS = [clean, cinematic, contemporary, dramatic, minimalist, broadcast];
