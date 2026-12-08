// Starting points for the Severe risk graphic (SPC's risk levels: posts.js buildSeverePost), drawn
// first as prototypes and approved by the owner (2026-12-08; docs/studio-starting-points-plan.md).
// Each gives, for every shape, where each part goes (the map and the room its weather is framed
// in, the headline, the description, the legend when the design shows one, the brand, the credit),
// one look for all shapes (variants carry boxes, not styles), and abstract decor (shades, rules,
// cards, panels). Nothing here is weather data: the map, its colors, the legend and the credit
// stay the template's own. Sizes are composition pixels at 1080 on the short side.


// A text box of `lines` lines at `size` (top at y).
const T = (x, y, w, size, lines = 1, lh = 1.15) => ({ x, y, w, h: Math.ceil(size * lh * lines) + 4 });
const grad = (stops, angle = 90) => ({ angle, stops });
const words = (font, weight, size, color, extra = {}) => ({ font, weight, size, color, align: 'left', valign: 'top', padding: 0, fill: null, shadow: false, letterSpacing: 0, case: 'none', lineHeight: 1.15, fit: 'shrink', radius: 0, stroke: null, strokeW: 0, ...extra });
const rect = (name, box, style, over = true) => ({ name, over, box, style });
const line = (name, box, stroke, strokeW = 2) => ({ name, line: true, box: { ...box, h: 0 }, style: { stroke, strokeW } });
const plain = (land, water, boundary, labelColor) => ({ basemap: 'plain', look: { land, water, boundary, labelColor, states: true, counties: false, towns: false, interstates: false, highways: false } });

// ---------- 1. Clean: light and sharp; the map leads in a framed card, the words beneath.
const C = { bg: '#f4f6f9', ink: '#0b1424', muted: '#4a5668', hair: '#d3d9e2' };
const clean = {
  id: 'clean',
  blurb: 'Light and sharp: the map leads in a framed card, the words beneath.',
  name: 'Clean',
  styles: {
    background: { fill: C.bg, gradient: null },
    map: { style: { radius: 20, stroke: '#cdd4de', strokeW: 2 }, map: plain('#e6eaf0', '#c6d3df', '#7d8a9c', '#18212e') },
    headline: words('inter', 800, 68, C.ink, { letterSpacing: -1, lineHeight: 1.05 }),
    description: words('inter', 500, 30, C.muted, { lineHeight: 1.3 }),
    brand: words('inter', 700, 24, C.ink),
    credit: words('inter', 500, 16, C.muted, { align: 'right', lineHeight: 1.3 }),
  },
  shapes: {
    '4x5': { map: { box: { x: 60, y: 60, w: 960, h: 760 }, room: { x: 100, y: 100, w: 880, h: 680 }, fill: 0.95 }, headline: T(60, 856, 960, 68, 2, 1.05), description: T(60, 1016, 960, 26, 6, 1.3), brand: T(60, 1262, 400, 24), credit: T(470, 1252, 550, 16, 3, 1.3), decor: [line('Rule', { x: 60, y: 1236, w: 960 }, C.hair)] },
    '1x1': { map: { box: { x: 60, y: 60, w: 960, h: 560 }, room: { x: 90, y: 90, w: 900, h: 500 }, fill: 0.95 }, headline: T(60, 648, 960, 60, 2, 1.05), description: T(60, 782, 960, 24, 6, 1.3), brand: T(60, 1008, 400, 24), credit: T(470, 1002, 550, 16, 2, 1.3), decor: [line('Rule', { x: 60, y: 988, w: 960 }, C.hair)] },
    '9x16': { map: { box: { x: 60, y: 160, w: 960, h: 1100 }, room: { x: 100, y: 200, w: 880, h: 1020 }, fill: 0.95 }, headline: T(60, 1320, 960, 80, 2, 1.05), description: T(60, 1514, 900, 34, 3, 1.3), brand: T(60, 1780, 400, 24), credit: T(470, 1770, 550, 16, 3, 1.3), decor: [line('Rule', { x: 60, y: 1740, w: 960 }, C.hair)] },
    '16x9': { map: { box: { x: 60, y: 60, w: 1800, h: 660 }, room: { x: 100, y: 90, w: 1720, h: 600 }, fill: 0.95 }, headline: T(60, 756, 1000, 64, 2, 1.05), description: T(1140, 762, 720, 24, 7, 1.3), brand: T(60, 1022, 400, 24), credit: T(1100, 1012, 760, 16, 2, 1.3), decor: [line('Rule', { x: 60, y: 1000, w: 1800 }, C.hair)] },
  },
};

// ---------- 2. Dark cinematic: the night map is the whole frame; the words fade up out of it, centred.
const D = { bg: '#02040a', ink: '#eef2f8', muted: 'rgba(214,224,238,0.74)' };
const cineShades = (F, top, foot) => [
  rect('Shade (top)', { x: 0, y: 0, w: F[0], h: top }, { gradient: grad([[0, 'rgba(2,4,10,0.94)'], [0.62, 'rgba(2,4,10,0.78)'], [1, 'rgba(2,4,10,0)']]) }),
  rect('Shade (foot)', { x: 0, y: foot, w: F[0], h: F[1] - foot }, { gradient: grad([[0, 'rgba(2,4,10,0)'], [0.55, 'rgba(2,4,10,0.86)'], [1, 'rgba(2,4,10,0.94)']]) }),
];
const cinematic = {
  id: 'cinematic',
  blurb: 'A title over a full-frame night map, the words fading out of the dark.',
  name: 'Dark Cinematic',
  styles: {
    background: { fill: D.bg, gradient: null },
    map: { style: { radius: 0, stroke: null, strokeW: 0 }, map: { basemap: 'night', look: null } },
    headline: words('raleway', 700, 56, D.ink, { align: 'center', case: 'upper', letterSpacing: 6, lineHeight: 1.12 }),
    description: words('raleway', 500, 22, D.muted, { align: 'center', lineHeight: 1.4 }),
    brand: words('raleway', 700, 18, D.muted, { align: 'center', case: 'upper', letterSpacing: 8 }),
    credit: words('inter', 500, 16, 'rgba(214,224,238,0.6)', { align: 'center', lineHeight: 1.25 }),
  },
  shapes: {
    '4x5': { map: { box: { x: 0, y: 0, w: 1080, h: 1350 }, room: { x: 60, y: 470, w: 960, h: 700 }, fill: 0.96 }, headline: T(90, 110, 900, 56, 2, 1.12), description: T(120, 292, 840, 22, 5, 1.4), brand: T(90, 1240, 900, 18), credit: T(90, 1280, 900, 16, 2, 1.25), decor: [...cineShades([1080, 1350], 580, 1140), line('Rule', { x: 500, y: 268, w: 80 }, 'rgba(214,224,238,0.5)', 1.5)] },
    '1x1': { map: { box: { x: 0, y: 0, w: 1080, h: 1080 }, room: { x: 60, y: 380, w: 960, h: 540 }, fill: 0.96 }, headline: T(90, 80, 900, 52, 2, 1.12), description: T(120, 246, 840, 22, 4, 1.4), brand: T(90, 980, 900, 18), credit: T(90, 1018, 900, 16, 2, 1.25), decor: [...cineShades([1080, 1080], 470, 900), line('Rule', { x: 500, y: 224, w: 80 }, 'rgba(214,224,238,0.5)', 1.5)] },
    '9x16': { map: { box: { x: 0, y: 0, w: 1080, h: 1920 }, room: { x: 60, y: 760, w: 960, h: 880 }, fill: 0.96 }, headline: T(90, 220, 900, 66, 3, 1.12), description: T(100, 470, 880, 26, 7, 1.4), brand: T(90, 1700, 900, 20), credit: T(90, 1740, 900, 16, 2, 1.25), decor: [...cineShades([1080, 1920], 820, 1560), line('Rule', { x: 500, y: 452, w: 80 }, 'rgba(214,224,238,0.5)', 1.5)] },
    '16x9': { map: { box: { x: 0, y: 0, w: 1920, h: 1080 }, room: { x: 200, y: 350, w: 1520, h: 620 }, fill: 0.96 }, headline: T(260, 60, 1400, 56, 2, 1.12), description: T(260, 226, 1400, 22, 3, 1.4), brand: T(260, 982, 1400, 18), credit: T(260, 1018, 1400, 16, 2, 1.25), decor: [...cineShades([1920, 1080], 440, 940), line('Rule', { x: 920, y: 204, w: 80 }, 'rgba(214,224,238,0.5)', 1.5)] },
  },
};

// ---------- 3. Contemporary: muted and modular; the map, the key, the words and the credit in even cards.
const K = { bg: '#1b1f26', card: '#252a33', ink: '#ece7df', muted: '#aaa59c', accent: '#9fb4a4' };
const card = (name, box) => rect(name, box, { fill: K.card, radius: 18 }, false);
const contemporary = {
  id: 'contemporary',
  blurb: 'Muted and modular: the words, the map, the key and the credit in even cards.',
  name: 'Contemporary',
  styles: {
    background: { fill: K.bg, gradient: null },
    map: { style: { radius: 18, stroke: null, strokeW: 0 }, map: plain('#2c323c', '#171b21', '#5d6573', '#ece7df') },
    headline: words('poppins', 600, 56, K.ink, { lineHeight: 1.1 }),
    description: words('plex', 400, 26, K.muted, { lineHeight: 1.35 }),
    legend: { size: 20, color: K.ink, ownColor: true, fill: null },
    brand: words('poppins', 600, 22, K.ink),
    credit: words('plex', 400, 16, K.muted, { lineHeight: 1.3 }),
  },
  shapes: {
    '4x5': { headline: T(60, 80, 960, 56, 2, 1.1), description: T(60, 256, 960, 26, 3, 1.35), map: { box: { x: 60, y: 400, w: 960, h: 620 }, room: { x: 90, y: 430, w: 900, h: 560 }, fill: 0.95 }, legend: { x: 60, y: 1077, w: 960, h: 40 }, brand: T(92, 1180, 320, 22), credit: T(430, 1176, 560, 16, 4, 1.3), decor: [rect('Accent', { x: 60, y: 230, w: 64, h: 6 }, { fill: K.accent, radius: 3 }), card('Card (key)', { x: 60, y: 1044, w: 960, h: 86 }), card('Card (credit)', { x: 60, y: 1150, w: 960, h: 140 })] },
    '1x1': { headline: T(60, 56, 960, 48, 2, 1.1), description: T(60, 208, 960, 24, 2, 1.35), map: { box: { x: 60, y: 310, w: 960, h: 520 }, room: { x: 90, y: 330, w: 900, h: 480 }, fill: 0.95 }, legend: { x: 60, y: 876, w: 960, h: 40 }, brand: T(92, 968, 320, 22), credit: T(430, 960, 560, 16, 3, 1.3), decor: [rect('Accent', { x: 60, y: 184, w: 64, h: 6 }, { fill: K.accent, radius: 3 }), card('Card (key)', { x: 60, y: 846, w: 960, h: 80 }), card('Card (credit)', { x: 60, y: 942, w: 960, h: 104 })] },
    '9x16': { headline: T(60, 200, 960, 64, 2, 1.1), description: T(60, 400, 960, 30, 3, 1.35), map: { box: { x: 60, y: 580, w: 960, h: 900 }, room: { x: 90, y: 610, w: 900, h: 840 }, fill: 0.95 }, legend: { x: 60, y: 1539, w: 960, h: 40 }, brand: T(92, 1640, 400, 24), credit: T(92, 1690, 896, 16, 4, 1.3), decor: [rect('Accent', { x: 60, y: 370, w: 64, h: 6 }, { fill: K.accent, radius: 3 }), card('Card (key)', { x: 60, y: 1504, w: 960, h: 90 }), card('Card (credit)', { x: 60, y: 1614, w: 960, h: 180 })] },
    '16x9': { headline: T(60, 80, 520, 52, 3, 1.1), description: T(60, 310, 520, 26, 6, 1.35), brand: T(92, 866, 456, 22), credit: T(92, 910, 456, 16, 5, 1.3), map: { box: { x: 620, y: 60, w: 1240, h: 860 }, room: { x: 650, y: 90, w: 1180, h: 800 }, fill: 0.95 }, legend: { x: 620, y: 970, w: 1240, h: 40 }, decor: [rect('Accent', { x: 60, y: 280, w: 64, h: 6 }, { fill: K.accent, radius: 3 }), card('Card (credit)', { x: 60, y: 840, w: 520, h: 180 }), card('Card (key)', { x: 620, y: 940, w: 1240, h: 80 })] },
  },
};

// ---------- 4. Dramatic: black, huge condensed type that runs into the map below it.
const R = { bg: '#000000', ink: '#ffffff' };
const dramaFade = (F, y, h) => rect('Fade (foot of map)', { x: 0, y, w: F, h }, { gradient: grad([[0, 'rgba(0,0,0,0)'], [1, '#000000']]) });
const dramatic = {
  id: 'dramatic',
  blurb: 'Huge condensed type running up into the map.',
  name: 'Dramatic',
  styles: {
    background: { fill: R.bg, gradient: null },
    map: { style: { radius: 0, stroke: null, strokeW: 0 }, map: { basemap: 'terrain', look: null } },
    headline: words('anton', 400, 170, R.ink, { case: 'upper', lineHeight: 0.92, letterSpacing: 0 }),
    description: words('inter', 600, 26, R.ink, { lineHeight: 1.3 }),
    brand: words('inter', 800, 20, R.ink, { case: 'upper', letterSpacing: 4 }),
    credit: words('inter', 500, 16, 'rgba(255,255,255,0.66)', { lineHeight: 1.25 }),
  },
  shapes: {
    '4x5': { map: { box: { x: 0, y: 0, w: 1080, h: 860 }, room: { x: 40, y: 50, w: 1000, h: 620 }, fill: 0.96 }, headline: T(52, 700, 980, 170, 2, 0.92), description: T(60, 1086, 960, 26, 3, 1.3), brand: T(60, 1234, 600, 20), credit: T(60, 1272, 960, 16, 2, 1.25), decor: [dramaFade(1080, 600, 260), rect('Bar', { x: 60, y: 1058, w: 120, h: 8 }, { fill: R.ink })] },
    '1x1': { map: { box: { x: 0, y: 0, w: 1080, h: 600 }, room: { x: 40, y: 40, w: 1000, h: 400 }, fill: 0.96 }, headline: { x: 52, y: 480, w: 980, h: 300 }, description: T(60, 836, 960, 22, 3, 1.3), brand: T(60, 948, 600, 20), credit: T(60, 988, 960, 16, 2, 1.25), decor: [dramaFade(1080, 380, 220), rect('Bar', { x: 60, y: 810, w: 120, h: 8 }, { fill: R.ink })] },
    '9x16': { map: { box: { x: 0, y: 0, w: 1080, h: 1180 }, room: { x: 40, y: 160, w: 1000, h: 780 }, fill: 0.96 }, headline: T(52, 1020, 980, 200, 2, 0.92), description: T(60, 1470, 960, 30, 3, 1.3), brand: T(60, 1690, 600, 22), credit: T(60, 1730, 960, 16, 2, 1.25), decor: [dramaFade(1080, 880, 300), rect('Bar', { x: 60, y: 1440, w: 120, h: 8 }, { fill: R.ink })] },
    '16x9': { map: { box: { x: 0, y: 0, w: 1920, h: 640 }, room: { x: 200, y: 30, w: 1520, h: 520 }, fill: 0.96 }, headline: T(58, 560, 1800, 170, 1, 0.92), description: T(64, 800, 1100, 26, 3, 1.3), brand: T(64, 958, 600, 20), credit: T(64, 996, 1500, 16, 2, 1.25), decor: [dramaFade(1920, 440, 200), rect('Bar', { x: 64, y: 770, w: 120, h: 8 }, { fill: R.ink })] },
  },
};

// ---------- 5. Minimalist: restrained; the map a square block off one edge, open space, small type.
const M = { bg: '#0d0e10', ink: '#e9e9e6', muted: '#8d8e89' };
const minimalist = {
  id: 'minimalist',
  blurb: 'Restrained: the map as a block off one edge, open space, small type.',
  name: 'Minimalist',
  styles: {
    background: { fill: M.bg, gradient: null },
    map: { style: { radius: 0, stroke: null, strokeW: 0 }, map: plain('#1b1d21', '#0d0e10', '#4b4f57', '#d6d6d2') },
    headline: words('inter', 600, 44, M.ink, { lineHeight: 1.15, letterSpacing: -0.5 }),
    description: words('inter', 400, 20, M.muted, { lineHeight: 1.45 }),
    brand: words('inter', 600, 16, M.muted, { case: 'upper', letterSpacing: 3 }),
    credit: words('inter', 400, 16, 'rgba(141,142,137,0.85)', { align: 'right', lineHeight: 1.3 }),
  },
  shapes: {
    '4x5': { headline: T(80, 120, 560, 44, 2), map: { box: { x: 360, y: 290, w: 720, h: 720 }, room: { x: 380, y: 310, w: 680, h: 680 }, fill: 0.94 }, description: T(80, 1072, 880, 20, 5, 1.45), brand: T(80, 1276, 400, 16), credit: T(560, 1262, 440, 16, 2, 1.3), decor: [line('Rule', { x: 80, y: 1048, w: 40 }, M.ink, 2)] },
    '1x1': { headline: T(80, 80, 520, 40, 2), map: { box: { x: 440, y: 150, w: 640, h: 640 }, room: { x: 460, y: 170, w: 600, h: 600 }, fill: 0.94 }, description: T(80, 846, 900, 20, 4, 1.45), brand: T(80, 1016, 400, 16), credit: T(560, 1004, 440, 16, 2, 1.3), decor: [line('Rule', { x: 80, y: 822, w: 40 }, M.ink, 2)] },
    '9x16': { brand: T(80, 150, 400, 16), headline: T(80, 240, 700, 50, 2), description: T(80, 424, 880, 24, 6, 1.45), credit: T(200, 940, 640, 16, 2, 1.3), map: { box: { x: 0, y: 1000, w: 840, h: 920 }, room: { x: 40, y: 1040, w: 760, h: 720 }, fill: 0.94 }, decor: [line('Rule', { x: 80, y: 398, w: 40 }, M.ink, 2)] },
    '16x9': { brand: T(100, 80, 400, 16), headline: T(100, 160, 620, 48, 2), map: { box: { x: 840, y: 0, w: 1080, h: 1080 }, room: { x: 880, y: 60, w: 1000, h: 960 }, fill: 0.94 }, description: T(100, 624, 640, 22, 9, 1.45), credit: T(100, 990, 640, 16, 2, 1.3), decor: [line('Rule', { x: 100, y: 600, w: 40 }, M.ink, 2)] },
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
  id: 'broadcast',
  blurb: 'TV style: the map full frame, a key strip and a lower third.',
  name: 'Broadcast',
  styles: {
    background: { fill: '#050b16', gradient: null },
    map: { style: { radius: 0, stroke: null, strokeW: 0 }, map: { basemap: 'terrain', look: null } },
    headline: words('barlow', 700, 64, B.ink, { case: 'upper', lineHeight: 1.0, letterSpacing: 0.5, valign: 'middle' }),
    description: words('plex', 500, 24, B.muted, { lineHeight: 1.25, valign: 'middle' }),
    legend: { size: 22, color: B.ink, ownColor: true, fill: null },
    brand: words('barlow', 700, 22, B.ink, { case: 'upper', letterSpacing: 2, fill: B.navy, padding: 16, valign: 'middle' }),
    credit: words('plex', 400, 16, 'rgba(203,213,225,0.75)', { lineHeight: 1.25, valign: 'middle' }),
  },
  shapes: {
    '4x5': { map: { box: { x: 0, y: 0, w: 1080, h: 1350 }, room: { x: 0, y: 140, w: 1080, h: 780 }, fill: 0.96 }, brand: { x: 50, y: 50, w: 330, h: 56 }, legend: { x: 0, y: 964, w: 1080, h: 43 }, headline: { x: 50, y: 1022, w: 990, h: 168 }, description: { x: 50, y: 1204, w: 990, h: 72 }, credit: { x: 50, y: 1284, w: 990, h: 62 }, decor: [...ltStack([1080, 1350], 940, 1010, 1200, 1280), bug(50, 50)] },
    '1x1': { map: { box: { x: 0, y: 0, w: 1080, h: 1080 }, room: { x: 0, y: 120, w: 1080, h: 560 }, fill: 0.96 }, brand: { x: 50, y: 44, w: 330, h: 56 }, legend: { x: 0, y: 721, w: 1080, h: 43 }, headline: { x: 50, y: 772, w: 990, h: 136 }, description: { x: 50, y: 920, w: 990, h: 84 }, credit: { x: 50, y: 1014, w: 990, h: 62 }, decor: [...ltStack([1080, 1080], 700, 764, 914, 1010), bug(50, 44)] },
    '9x16': { map: { box: { x: 0, y: 0, w: 1080, h: 1920 }, room: { x: 0, y: 260, w: 1080, h: 940 }, fill: 0.96 }, brand: { x: 50, y: 150, w: 330, h: 56 }, legend: { x: 0, y: 1279, w: 1080, h: 43 }, headline: { x: 50, y: 1342, w: 990, h: 196 }, description: { x: 50, y: 1558, w: 990, h: 84 }, credit: { x: 50, y: 1658, w: 990, h: 76 }, decor: [...ltStack([1080, 1920], 1250, 1330, 1550, 1650), bug(50, 150)] },
    '16x9': { map: { box: { x: 0, y: 0, w: 1920, h: 1080 }, room: { x: 0, y: 130, w: 1920, h: 640 }, fill: 0.96 }, brand: { x: 60, y: 44, w: 330, h: 56 }, legend: { x: 1220, y: 65, w: 660, h: 43 }, headline: { x: 90, y: 830, w: 1780, h: 130 }, description: { x: 90, y: 972, w: 1780, h: 50 }, credit: { x: 90, y: 1032, w: 1780, h: 44 }, decor: [rect('Key panel', { x: 1220, y: 40, w: 660, h: 72 }, { fill: 'rgba(4,10,22,0.85)' }), rect('Lower third', { x: 0, y: 820, w: 1920, h: 150 }, { fill: B.navy }), rect('Lower third tab', { x: 0, y: 820, w: 14, h: 150 }, { fill: B.accent }), rect('Description strip', { x: 0, y: 970, w: 1920, h: 60 }, { fill: B.deep }), rect('Credit strip', { x: 0, y: 1030, w: 1920, h: 50 }, { fill: 'rgba(2,6,14,0.95)' }), bug(60, 44)] },
  },
};

export const SEVERE_STARTS = [clean, cinematic, contemporary, dramatic, minimalist, broadcast];
