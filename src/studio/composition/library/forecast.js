// The design library's independent-forecast designs (art-directed: drawn first as free prototypes,
// then written here as engine data; docs/studio-design-library-plan.md). Each design gives, for
// every shape, where each role goes and how it looks, the decor it adds (abstract only: shades,
// rules, cards) and the room in the map its weather is framed into. Words are the piece's own,
// bound to the forecast; nothing here is weather data.
//
// Sizes are composition pixels at 1080 on the short side (every standard shape: scale 1). Text
// boxes are computed from the baseline the design sets (base()), so the drawn type lands where the
// prototype put it.

// The distance from the middle of the line (Studio draws text on its middle) to the alphabetic
// baseline, as a share of the size (measured in Chrome: Exo 2 0.3325, IBM Plex Sans 0.2884).
const DROP = { exo2: 0.3325, plex: 0.2884 };
// A one-or-more-line text box whose first baseline is at y.
export const base = (x, y, w, size, { font = 'plex', lh = 1.15, lines = 1 } = {}) => ({ x, y: Math.round((y - DROP[font] * size - 0.5 * size * lh) * 10) / 10, w, h: Math.ceil(size * lh * lines) + 2 });

const INK = '#f4f7fb';
const MUTED = '#93a4bd';
const CYAN = '#22d3ee';
const VIOLET = '#a78bfa';
const CREDIT = 'rgba(203,213,225,0.78)';
const grad = (stops, angle = 90) => ({ angle, stops });

// The parts every design styles the same way, with its own colors.
const pillStyle = (line, fg, bg) => ({ font: 'plex', weight: 700, size: 16, letterSpacing: 1.5, case: 'upper', color: fg, fill: bg, border: line, borderW: 1.5, radius: 19, padding: 0, align: 'center', valign: 'middle', shadow: false });
const words = (font, weight, size, color, extra = {}) => ({ font, weight, size, color, align: 'left', valign: 'top', padding: 0, fill: null, shadow: false, letterSpacing: 0, case: 'none', lineHeight: 1.15, fit: 'shrink', ...extra });
const markLabel = (border) => ({ font: 'plex', label: { size: 20, weight: 700, bg: 'rgba(6,10,19,0.88)', color: '#ffffff', border, borderW: 1.5, radius: 'round', side: 'away' } });
const mapLook = (land, water, boundary) => ({ basemap: 'plain', look: { land, water, boundary, labelColor: '#ffffff', towns: false, interstates: false, highways: false }, stateLabels: false, areaOpacity: 0.78, places: 'forecast', labelFont: 'plex' });

// ---------- 1. Ladder: the headline, the outlook as a band, the threat levels as a ladder of places.
const LADDER_BG = '#060a13';
const ladderStyles = {
  background: { fill: LADDER_BG, gradient: null },
  map: { style: { radius: 0, stroke: null, strokeW: 0 }, map: { ...mapLook('#0e1626', '#050810', '#33425a'), placeCount: 1, contextCount: 4, labelSize: 22, marks: markLabel('rgba(244,114,182,0.75)') } },
  designation: pillStyle(CYAN, '#cffafe', 'rgba(8,22,34,0.9)'),
  subtitle: words('plex', 600, 19, '#67e8f9', { letterSpacing: 6, case: 'upper' }),
  title: words('exo2', 800, 104, INK, { letterSpacing: -1, lineHeight: 98 / 104 }),
  legend: { layout: 'columns', size: 22, placeSize: 19, places: 3, barH: 14, gap: 24, font: 'plex', color: INK, ownColor: true, placeColor: '#c9d4e4', heading: '', padding: 0, fill: null, order: 'desc', align: 'left' },
  valid: words('plex', 600, 22, INK, { fit: 'shrink' }),
  issued: words('plex', 500, 18, MUTED, { align: 'right' }),
  brand: words('exo2', 700, 27, '#ffffff'),
  credit: words('plex', 400, 16, CREDIT, { align: 'right', lineHeight: 1.3 }),
};
const ladderDecor = (m, top, foot, rule) => [
  { name: 'Fade (top)', over: true, box: { x: m.x, y: m.y, w: m.w, h: top }, style: { gradient: grad([[0, LADDER_BG], [1, 'rgba(6,10,19,0)']]) } },
  { name: 'Fade (foot)', over: true, box: { x: m.x, y: m.y + m.h - foot, w: m.w, h: foot }, style: { gradient: grad([[0, 'rgba(6,10,19,0)'], [1, LADDER_BG]]) } },
  { name: 'Rule', line: true, box: { ...rule, h: 0 }, style: { stroke: 'rgba(148,170,205,0.22)', strokeW: 1.5 } },
];
const ladder = {
  id: 'ladder',
  name: 'Ladder',
  blurb: 'A bold headline, the outlook as a band, and each threat level with the places in it.',
  styles: ladderStyles,
  shapes: {
    '4x5': {
      map: { box: { x: 0, y: 392, w: 1080, h: 640 }, room: { x: 0, y: 448, w: 1080, h: 512 }, fill: 0.97 },
      designation: { x: 60, y: 56, w: 258, h: 38 },
      subtitle: base(60, 150, 900, 19),
      title: base(54, 254, 980, 104, { font: 'exo2', lh: 98 / 104, lines: 2 }),
      legend: { x: 60, y: 1036, w: 960, h: 170 },
      valid: base(60, 1256, 620, 22),
      issued: base(700, 1256, 320, 18),
      brand: base(60, 1310, 420, 27, { font: 'exo2' }),
      credit: base(520, 1300, 500, 16, { lh: 1.3, lines: 2 }),
      decor: ladderDecor({ x: 0, y: 392, w: 1080, h: 640 }, 56, 72, { x: 60, y: 1214, w: 960 }),
    },
    '1x1': {
      map: { box: { x: 0, y: 352, w: 1080, h: 450 }, room: { x: 0, y: 392, w: 1080, h: 358 }, fill: 0.97 },
      designation: { x: 60, y: 44, w: 258, h: 38 },
      subtitle: base(60, 124, 900, 19),
      title: base(54, 224, 980, 104, { font: 'exo2', lh: 98 / 104, lines: 2 }),
      legend: { x: 60, y: 812, w: 960, h: 150 },
      valid: base(60, 1000, 620, 22),
      issued: base(700, 1000, 320, 18),
      brand: base(60, 1044, 420, 27, { font: 'exo2' }),
      credit: base(520, 1034, 500, 16, { lh: 1.3, lines: 2 }),
      decor: ladderDecor({ x: 0, y: 352, w: 1080, h: 450 }, 40, 52, { x: 60, y: 966, w: 960 }),
    },
    '9x16': {
      map: { box: { x: 0, y: 560, w: 1080, h: 900 }, room: { x: 0, y: 620, w: 1080, h: 760 }, fill: 0.97 },
      designation: { x: 60, y: 200, w: 258, h: 38 },
      subtitle: base(60, 292, 900, 19),
      title: base(54, 410, 980, 104, { font: 'exo2', lh: 98 / 104, lines: 2 }),
      legend: { x: 60, y: 1470, w: 960, h: 160 },
      valid: base(60, 1694, 620, 22),
      issued: base(700, 1694, 320, 18),
      brand: base(60, 1752, 420, 27, { font: 'exo2' }),
      credit: base(520, 1742, 500, 16, { lh: 1.3, lines: 2 }),
      decor: ladderDecor({ x: 0, y: 560, w: 1080, h: 900 }, 60, 80, { x: 60, y: 1650, w: 960 }),
    },
    '16x9': {
      map: { box: { x: 0, y: 270, w: 1920, h: 560 }, room: { x: 0, y: 310, w: 1920, h: 470 }, fill: 0.97 },
      designation: { x: 80, y: 56, w: 258, h: 38 },
      subtitle: base(80, 140, 1000, 19),
      title: base(74, 238, 1300, 104, { font: 'exo2', lh: 98 / 104 }),
      brand: base(1508, 92, 340, 27, { font: 'exo2' }),
      credit: base(1340, 130, 500, 16, { lh: 1.3, lines: 2 }),
      legend: { x: 80, y: 842, w: 1760, h: 150 },
      valid: base(80, 1044, 900, 22),
      issued: base(1240, 1044, 600, 18),
      decor: ladderDecor({ x: 0, y: 270, w: 1920, h: 560 }, 40, 50, { x: 80, y: 1004, w: 1760 }),
    },
  },
};

// ---------- 2. Full bleed: the map is the frame; the levels in a glass card where the weather
// isn't; the headline at the foot over a shade.
const FB_BG = '#04070e';
const fbDecor = (F, top, foot, card, rule) => [
  { name: 'Shade (top)', over: true, box: { x: 0, y: 0, w: F.w, h: top }, style: { gradient: grad([[0, 'rgba(4,7,14,0.85)'], [1, 'rgba(4,7,14,0)']]) } },
  { name: 'Shade (foot)', over: true, box: { x: 0, y: foot.y, w: F.w, h: F.h - foot.y }, style: { gradient: grad([[0, 'rgba(4,7,14,0)'], [foot.solid, 'rgba(4,7,14,0.94)'], [1, 'rgba(4,7,14,0.94)']]) } },
  { name: 'Card', over: true, box: card, style: { fill: 'rgba(9,14,28,0.80)', stroke: 'rgba(167,139,250,0.38)', strokeW: 1.5, radius: 22 } },
  { name: 'Rule', line: true, box: { ...rule, h: 0 }, style: { stroke: 'rgba(196,181,253,0.22)', strokeW: 1.5 } },
];
const fullbleed = {
  id: 'fullbleed',
  name: 'Full bleed',
  blurb: 'The map fills the frame; the threat levels sit in a glass card and the headline at the foot.',
  styles: {
    background: { fill: FB_BG, gradient: null },
    map: { style: { radius: 0, stroke: null, strokeW: 0 }, map: { ...mapLook('#0c1322', '#04070e', '#2d3a50'), placeCount: 1, contextCount: 3, labelSize: 21, marks: markLabel('rgba(167,139,250,0.8)') } },
    designation: pillStyle(VIOLET, '#ede9fe', 'rgba(9,14,28,0.8)'),
    subtitle: words('plex', 600, 19, '#c4b5fd', { letterSpacing: 6, case: 'upper' }),
    title: words('exo2', 800, 92, INK, { letterSpacing: -1, lineHeight: 86 / 92 }),
    legend: { layout: 'rows', size: 22, placeSize: 16, headSize: 15, places: 3, rowH: 88, placesInline: false, tick: 'tick', rule: 'rgba(196,181,253,0.16)', sep: ' · ', font: 'plex', color: INK, ownColor: true, sub: '#c4b5fd', placeColor: '#c9d4e4', heading: 'Threat levels', padding: 0, fill: null, order: 'desc' },
    valid: words('plex', 600, 21, INK),
    issued: words('plex', 500, 18, MUTED),
    brand: words('exo2', 700, 25, '#ffffff'),
    credit: words('plex', 400, 16, CREDIT, { align: 'right', lineHeight: 1.3 }),
  },
  shapes: {
    '4x5': {
      map: { box: { x: 0, y: 0, w: 1080, h: 1350 }, room: { x: 20, y: 130, w: 616, h: 780 }, fill: 0.97 },
      designation: { x: 60, y: 56, w: 258, h: 38 },
      legend: { x: 680, y: 93, w: 322, h: 395 },
      subtitle: base(60, 990, 900, 19),
      title: base(54, 1084, 980, 92, { font: 'exo2', lh: 86 / 92, lines: 2 }),
      valid: base(60, 1226, 960, 21),
      issued: base(60, 1256, 960, 18),
      brand: base(60, 1318, 420, 25, { font: 'exo2' }),
      credit: base(520, 1306, 500, 16, { lh: 1.3, lines: 2 }),
      decor: fbDecor({ w: 1080, h: 1350 }, 150, { y: 880, solid: 0.42 }, { x: 656, y: 56, w: 364, h: 452 }, { x: 60, y: 1278, w: 960 }),
    },
    '1x1': {
      map: { box: { x: 0, y: 0, w: 1080, h: 1080 }, room: { x: 20, y: 110, w: 640, h: 540 }, fill: 0.97 },
      designation: { x: 60, y: 44, w: 258, h: 38 },
      legend: { x: 706, y: 81, w: 310, h: 395 },
      credit: base(684, 544, 352, 16, { lh: 1.3, lines: 3 }),
      subtitle: base(60, 724, 900, 19),
      title: base(54, 812, 980, 92, { font: 'exo2', lh: 86 / 92, lines: 2 }),
      valid: base(60, 946, 960, 21),
      issued: base(60, 976, 960, 18),
      brand: base(60, 1038, 420, 25, { font: 'exo2' }),
      decor: fbDecor({ w: 1080, h: 1080 }, 140, { y: 640, solid: 0.4 }, { x: 684, y: 44, w: 352, h: 452 }, { x: 60, y: 998, w: 960 }),
    },
    '9x16': {
      map: { box: { x: 0, y: 0, w: 1080, h: 1920 }, room: { x: 30, y: 250, w: 1020, h: 680 }, fill: 0.97 },
      designation: { x: 60, y: 180, w: 258, h: 38 },
      legend: { x: 88, y: 1017, w: 504, h: 395 },
      subtitle: base(60, 1506, 900, 19),
      title: base(54, 1592, 980, 92, { font: 'exo2', lh: 86 / 92, lines: 2 }),
      valid: base(60, 1724, 960, 21),
      issued: base(60, 1754, 960, 18),
      brand: base(60, 1816, 420, 25, { font: 'exo2' }),
      credit: base(520, 1806, 500, 16, { lh: 1.3, lines: 2 }),
      decor: fbDecor({ w: 1080, h: 1920 }, 240, { y: 1400, solid: 0.18 }, { x: 60, y: 980, w: 560, h: 452 }, { x: 60, y: 1778, w: 960 }),
    },
    '16x9': {
      map: { box: { x: 0, y: 0, w: 1920, h: 1080 }, room: { x: 40, y: 70, w: 1360, h: 560 }, fill: 0.97 },
      designation: { x: 80, y: 56, w: 258, h: 38 },
      legend: { x: 1468, y: 97, w: 364, h: 395 },
      subtitle: base(80, 782, 1200, 19),
      title: base(74, 870, 1300, 92, { font: 'exo2', lh: 86 / 92 }),
      valid: base(80, 930, 1200, 21),
      issued: base(80, 960, 1200, 18),
      brand: base(80, 1034, 420, 25, { font: 'exo2' }),
      credit: base(1340, 1024, 500, 16, { lh: 1.3, lines: 2 }),
      decor: fbDecor({ w: 1920, h: 1080 }, 140, { y: 640, solid: 0.3 }, { x: 1440, y: 60, w: 420, h: 452 }, { x: 80, y: 990, w: 1760 }),
    },
  },
};

// ---------- 3. Briefing: the facts first (what, when, each level and its places), then the map
// as the evidence, in a framed card.
const BR_BG = '#0a0e16';
const brDecor = (accent, rule) => [
  { name: 'Accent', box: { ...accent, w: 44, h: 4 }, style: { fill: CYAN } },
  { name: 'Rule', line: true, box: { ...rule, h: 0 }, style: { stroke: 'rgba(148,170,205,0.22)', strokeW: 1.5 } },
];
const briefing = {
  id: 'briefing',
  name: 'Briefing',
  blurb: 'The facts first: the headline, the times and a table of threat levels, with the map below.',
  styles: {
    background: { fill: BR_BG, gradient: null },
    map: { style: { radius: 18, stroke: 'rgba(148,170,205,0.28)', strokeW: 1.5 }, map: { ...mapLook('#121a2a', '#070b13', '#34435c'), placeCount: 1, contextCount: 4, labelSize: 21, marks: markLabel('rgba(34,211,238,0.7)') } },
    designation: { ...pillStyle(CYAN, '#cffafe', 'rgba(8,22,34,0.9)'), radius: 18 },
    subtitle: words('plex', 600, 17, '#a5f3fc', { letterSpacing: 5, case: 'upper' }),
    title: words('plex', 700, 72, INK, { letterSpacing: -1.5, lineHeight: 1.08 }),
    legend: { layout: 'rows', size: 24, placeSize: 20, places: 3, rowH: 76, nameW: 330, placesInline: true, tick: 'bar', rule: 'rgba(148,170,205,0.18)', font: 'plex', color: INK, ownColor: true, placeColor: '#c9d4e4', heading: '', padding: 0, fill: null, order: 'desc' },
    valid: words('plex', 600, 22, INK),
    issued: words('plex', 500, 19, '#cbd5e1', { align: 'right' }),
    brand: words('plex', 700, 24, '#ffffff'),
    credit: words('plex', 400, 16, CREDIT, { align: 'right', lineHeight: 1.3 }),
  },
  shapes: {
    '4x5': {
      map: { box: { x: 60, y: 648, w: 960, h: 584 }, room: { x: 60, y: 648, w: 960, h: 584 }, fill: 0.9 },
      designation: { x: 762, y: 42, w: 258, h: 36 },
      subtitle: base(120, 66, 600, 17),
      title: base(58, 172, 960, 72, { lh: 1.08 }),
      valid: base(60, 264, 640, 22),
      issued: base(700, 264, 320, 19),
      legend: { x: 60, y: 322, w: 960, h: 306 },
      brand: base(60, 1294, 420, 24),
      credit: base(520, 1284, 500, 16, { lh: 1.3, lines: 2 }),
      decor: brDecor({ x: 60, y: 56 }, { x: 60, y: 214, w: 960 }),
    },
    '1x1': {
      map: { box: { x: 60, y: 590, w: 960, h: 416 }, room: { x: 60, y: 590, w: 960, h: 416 }, fill: 0.9 },
      designation: { x: 762, y: 34, w: 258, h: 36 },
      subtitle: base(120, 58, 600, 17),
      title: base(58, 150, 960, 72, { lh: 1.08 }),
      valid: base(60, 228, 640, 22),
      issued: base(700, 228, 320, 19),
      legend: { x: 60, y: 266, w: 960, h: 306 },
      brand: base(60, 1046, 420, 24),
      credit: base(520, 1036, 500, 16, { lh: 1.3, lines: 2 }),
      decor: brDecor({ x: 60, y: 48 }, { x: 60, y: 186, w: 960 }),
    },
    '9x16': {
      map: { box: { x: 60, y: 800, w: 960, h: 860 }, room: { x: 60, y: 800, w: 960, h: 860 }, fill: 0.9 },
      designation: { x: 762, y: 186, w: 258, h: 36 },
      subtitle: base(120, 210, 600, 17),
      title: base(58, 320, 960, 72, { lh: 1.08 }),
      valid: base(60, 412, 640, 22),
      issued: base(700, 412, 320, 19),
      legend: { x: 60, y: 460, w: 960, h: 306 },
      brand: base(60, 1736, 420, 24),
      credit: base(520, 1726, 500, 16, { lh: 1.3, lines: 2 }),
      decor: brDecor({ x: 60, y: 200 }, { x: 60, y: 362, w: 960 }),
    },
    '16x9': {
      map: { box: { x: 960, y: 60, w: 900, h: 960 }, room: { x: 960, y: 60, w: 900, h: 960 }, fill: 0.9 },
      // The words' block is centred on the map card's height, brand at its foot.
      designation: { x: 642, y: 220, w: 258, h: 36 },
      subtitle: base(140, 244, 480, 17),
      title: base(78, 348, 822, 72, { lh: 1.08 }),
      valid: base(80, 440, 560, 22),
      issued: base(640, 440, 260, 19),
      legend: { x: 80, y: 488, w: 820, h: 306 },
      brand: base(80, 1004, 420, 24),
      credit: base(960, 1054, 900, 16, { lh: 1.3 }),
      decor: brDecor({ x: 80, y: 234 }, { x: 80, y: 392, w: 820 }),
    },
  },
};

export const FORECAST_DESIGNS = [ladder, fullbleed, briefing];
