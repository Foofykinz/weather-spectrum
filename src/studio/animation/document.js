// Animation Corner compositions: each template laid out for 16:9, 9:16, 4:5
// and 1:1 as that shape's own layout (same elements, placed for the shape;
// never a stretched or cropped landscape). Every piece is an ordinary Studio
// element — text bound to the animation (source.replay = word kind), the map
// (map.replay = {}), shades, the credit, your name — plus the animation's own
// drawn elements (type 'replay', replay.kind 'anim-histogram' / 'anim-legend'
// / 'anim-categories'). Users can move, restyle, hide or delete any of them.
//
// animDocument(templateId, format, info, spec) -> composition with doc.anim
// info: { box: {w,e,s,n} (the area to frame), title, kind: 'density'|'reveal'|'reports' }
// No DOM: tested in Node.

import { newElement, newComposition, SIZES } from '../composition/document.js';
import { lonLatToWorld, worldToLonLat } from '../projection.js';
import { PRESETS, presetStyle } from './presets.js';

export const ANIM_SHAPES = ['16x9', '9x16', '4x5', '1x1'];

// The full-frame map view that shows `box` inside the band [bandTop, bandTop+bandH]
// of a W x H frame (the rest of the frame is map too, under the type).
export function viewForBand(box, W, H, bandTop, bandH, pad = 0.06) {
  const [x0, y0] = lonLatToWorld([box.w, box.s]);
  const [x1, y1] = lonLatToWorld([box.e, box.n]);
  const bw = (x1 - x0) * (1 + pad * 2), bh = (y1 - y0) * (1 + pad * 2);
  const k = Math.min(W / bw, bandH / bh); // px per world degree
  const cx = (x0 + x1) / 2;
  const bandMid = bandTop + bandH / 2; // the box centre sits at the band's middle
  const cy = (y0 + y1) / 2 + (bandMid - H / 2) / k; // world y at frame centre
  const [w, n] = worldToLonLat([cx - W / 2 / k, cy + H / 2 / k]);
  const [e, s] = worldToLonLat([cx + W / 2 / k, cy - H / 2 / k]);
  const r = (v) => +v.toFixed(4);
  return { w: r(w), e: r(e), s: r(s), n: r(n) };
}

export function animComposition(info, [W, H], presetId = 'cinematic') {
  const P = presetStyle(presetId);
  const u = Math.min(W, H) / 1080;
  const landscape = W / H > 1.25;
  const tall = H / W > 1.5;
  const square = !landscape && !tall && H / W < 1.1;
  const pad = (landscape ? 72 : 60) * u;
  const els = [];
  const add = (type, props) => {
    const e = newElement(type, props);
    els.push(e);
    return e;
  };
  const text = (name, box, words, style = {}, extra = {}) =>
    add('text', { name, box, text: words, ...extra, style: { font: P.font, size: 40 * u, weight: 700, color: P.text, align: 'left', valign: 'middle', lineHeight: 1.1, letterSpacing: 0, case: 'none', fill: null, padding: 0, radius: 0, stroke: null, strokeW: 0, shadow: P.shadow, fit: 'shrink', ...style } });
  const bound = (name, kind, box, style = {}, extra = {}) => text(name, box, '', style, { source: { replay: kind }, ...extra });
  // angle: 90 = top to bottom, 0 = left to right (composition/render.js).
  // hold: the share of the box kept at `from` before it fades.
  const scrim = (name, box, from, to, angle = 90, hold = 0) => add('rect', { name, box, style: { fill: null, stroke: null, strokeW: 0, radius: 0, shadow: false, gradient: { angle, stops: hold ? [[0, from], [hold, from], [1, to]] : [[0, from], [1, to]] } } });
  const pb = info.playback;
  // The closing starts where the product's timeline says (a reveal is not intro + run + hold).
  const closeAt = info.closeAt ?? pb.intro + pb.run + pb.hold;
  const reveal = info.kind === 'reveal';
  const during = (o) => (o.outro > 0 ? { animRole: 'run', time: { from: 0, to: o.closeAt }, anim: { in: { kind: 'none', dur: 0 }, out: { kind: 'fade', dur: 0.5 } } } : {});
  const intro = (until) => ({ animRole: 'intro', time: { from: 0, to: until }, anim: { in: { kind: 'none', dur: 0 }, out: { kind: 'fade', dur: 0.6 } } });
  // closeBase: the closing's start these times were set from (retimeAnim keeps each element's offset).
  const outro = (from) => ({ animRole: 'outro', time: { from, to: null, closeBase: closeAt }, anim: { in: { kind: 'fade', dur: 0.8 }, out: { kind: 'none', dur: 0 } } });

  // ---- Vertical rhythm per shape: title block, map band, stats block.
  const top = tall ? 150 * u : pad * 0.9; // 9:16: below the app's top bar
  const titleSize = (tall ? 68 : landscape ? 54 : 58) * u;
  const titleBlock = top + 28 * u + titleSize * 1.15 + 40 * u;
  // 4:5 and 1:1 (compact) put the numbers and the chart side by side under the map.
  const compact = !landscape && !tall;
  const statsBlock = tall ? 640 * u : landscape ? 0 : reveal ? 400 * u : 268 * u;
  const footH = (tall ? 230 : landscape ? 70 : 76) * u;
  const bandTop = landscape ? 0 : titleBlock;
  const bandH = landscape ? H : H - titleBlock - statsBlock - footH * 0.4;

  // ---- The map: always the whole frame (the type sits over shades).
  const map = add('map', {
    name: 'Animation map',
    box: { x: 0, y: 0, w: W, h: H },
    map: {
      view: landscape ? viewForBand(info.box, W * 0.98, H, H * 0.04, H * 0.92, 0.05) : viewForBand(info.box, W, H, bandTop, bandH, 0.04),
      basemap: P.basemap,
      look: P.mapLook,
      layers: [],
      link: null,
      labels: P.cityLabels,
      stateLabels: false,
      roads: false,
      replay: { anim: true },
      cityScale: 0.66,
      cityThin: 3,
    },
    style: { radius: 0, stroke: null, strokeW: 0 },
  });
  // Landscape: the map is shifted right to leave a reading column on the left.
  if (landscape) {
    const v = viewForBand(info.box, W - 560 * u, H, H * 0.06, H * 0.88, 0.04);
    const kx = (v.e - v.w) / (W - 560 * u);
    map.map.view = { ...v, w: +(v.w - 560 * u * kx).toFixed(4) };
  }

  // ---- Shades for reading (not decoration).
  // Every shape has the same elements (Studio's shape variants need that): the left shade is
  // the reading column in landscape, and sits behind the numbers at the lower left elsewhere.
  const shadeH = landscape ? 460 * u : statsBlock + footH + 140 * u;
  // Elsewhere it fades in from the top across the full width, so no edge of it crosses the map.
  if (landscape) scrim('Shade, left', { x: 0, y: 0, w: 900 * u, h: H }, P.shadeA, 'rgba(0,0,0,0)', 0, 0.5);
  else add('rect', { name: 'Shade, left', box: { x: 0, y: H - shadeH, w: W, h: shadeH }, style: { fill: null, stroke: null, strokeW: 0, radius: 0, shadow: false, gradient: { angle: 90, stops: [[0, 'rgba(0,0,0,0)'], [0.45, P.shadeA], [1, P.shadeA]] } } });
  scrim('Shade, top', { x: 0, y: 0, w: W, h: landscape ? 260 * u : titleBlock + 80 * u }, P.shadeA, 'rgba(0,0,0,0)');
  scrim('Shade, bottom', { x: 0, y: H - shadeH, w: W, h: shadeH }, 'rgba(0,0,0,0)', P.shadeB);

  // ---- Title.
  const colW = landscape ? 760 * u : W - pad * 2;
  text('Kicker', { x: pad, y: top, w: colW, h: 28 * u }, '', { size: 20 * u, weight: 800, color: P.accent, letterSpacing: 2.5 * u, shadow: false, case: 'upper' }, { source: { replay: 'kicker' } });
  bound('Title', 'title', { x: pad, y: top + 32 * u, w: landscape ? colW : W - pad * 2 - (tall ? 0 : 200 * u), h: titleSize * 1.15 }, { size: titleSize, weight: 800 });
  bound('Second line', 'subtitle', { x: pad, y: top + 38 * u + titleSize * 1.15, w: colW, h: 34 * u }, { size: 24 * u, weight: 500, color: P.sub, shadow: false });

  // ---- Highlight (milestones.js): one short line when the animation reaches the busiest day,
  // the largest report, a round count. Landscape: in the reading column's open space under the
  // title; other shapes: just under the second line. A reveal has none (the reveal is the story).
  if (!reveal)
    bound('Highlight', 'milestone', landscape
      ? { x: pad, y: top + 38 * u + titleSize * 1.15 + 34 * u + 64 * u, w: colW, h: 74 * u }
      : { x: pad, y: top + 38 * u + titleSize * 1.15 + 40 * u, w: W - pad * 2, h: 34 * u },
    { size: (landscape ? 26 : 24) * u, weight: 600, color: P.accent, shadow: P.shadow, fit: landscape ? 'wrap' : 'shrink', lineHeight: 1.3 });

  // ---- The moment: date (and time), the running count.
  const dateSize = (tall ? 76 : landscape ? 64 : 62) * u;
  const countSize = (tall ? 92 : landscape ? 84 : 76) * u;
  const momentH = dateSize * 1.15 + countSize * 1.12 + 32 * u;
  let sy;
  // A reveal's moment (the rating, its count) sits under the title in the reading column; its
  // rating bars need the room the chart below would otherwise take.
  if (landscape) sy = reveal ? top + 32 * u + titleSize * 1.15 + 120 * u : H - 590 * u;
  // Compact reveal: numbers and rating bars, then the full-width chart, ending above your name.
  else if (compact && reveal) sy = H - footH + 10 * u - 88 * u - 70 * u - 22 * u - momentH;
  else sy = H - footH - statsBlock + (tall ? 20 : 4) * u;
  const momentW = (reveal || compact) && !landscape ? colW * 0.5 : colW;
  bound('Date', 'date', { x: pad, y: sy, w: momentW, h: dateSize * 1.15 }, { size: dateSize, weight: 400, color: P.text, shadow: P.shadow });
  // The time of day (lightning) sits just above the date, in the same column.
  bound('Time', 'time', { x: pad, y: sy - 38 * u, w: momentW, h: 34 * u }, { size: 26 * u, weight: 600, color: P.sub, align: 'left', shadow: false, letterSpacing: 1 * u });
  bound('Count', 'count', { x: pad, y: sy + dateSize * 1.15, w: momentW, h: countSize * 1.12 }, { size: countSize, weight: 800, color: P.number, shadow: P.shadow }, during({ outro: pb.outro, closeAt }));
  bound('Count words', 'countWords', { x: pad, y: sy + dateSize * 1.15 + countSize * 1.12, w: momentW, h: 32 * u }, { size: 24 * u, weight: 600, color: P.sub, shadow: false, fit: 'shrink' }, during({ outro: pb.outro, closeAt }));

  // ---- Legend and histogram (drawn by the animation).
  const right = { x: pad + colW * 0.54, w: colW * 0.46 }; // compact shapes: the right column
  const lgY = compact ? sy - 34 * u : sy + dateSize * 1.15 + countSize * 1.12 + (tall ? 70 : 56) * u;
  const lgW = landscape ? 520 * u : compact ? right.w : Math.min(W - pad * 2, 560 * u);
  const lgX = compact ? right.x : pad;
  // Rating bars: one row per rating (7 with "unknown"), each tall enough to read.
  const catBox = landscape
    ? { x: pad, y: sy + momentH + 40 * u, w: 500 * u, h: 7 * 36 * u }
    : { x: right.x, y: sy + 8 * u, w: right.w, h: compact ? momentH : Math.max(momentH, 7 * 30 * u) };
  add('replay', { name: 'Legend', box: reveal ? catBox : { x: lgX, y: lgY, w: lgW, h: 58 * u }, replay: { kind: info.kind === 'reveal' ? 'anim-categories' : 'anim-legend' }, style: { color: P.text, sub: P.sub, family: P.family } });
  // Compact reveal: the chart runs the full width under the numbers and the rating bars.
  const hY = landscape ? H - 250 * u : compact ? (reveal ? sy + momentH + 22 * u : lgY + 84 * u) : reveal ? sy + Math.max(momentH, catBox.h) + (tall ? 60 : 40) * u : lgY + (tall ? 110 : 84) * u;
  const hX = compact && !reveal ? right.x : pad;
  const hW = landscape ? 760 * u : compact && !reveal ? right.w : W - pad * 2;
  const hH = (tall ? 170 : landscape ? 150 : compact ? (reveal ? 70 : 118) : 130) * u;
  add('replay', { name: 'Activity chart', box: { x: hX, y: hY, w: hW, h: hH }, replay: { kind: 'anim-histogram', peak: true }, style: { color: P.text, sub: P.sub, barColor: P.bar, accent: P.number, family: P.family } }, );
  bound('Data note', 'coverage', { x: hX, y: hY + hH + 8 * u, w: hW, h: 26 * u }, { size: 17 * u, weight: 500, color: P.warn, shadow: false, fit: 'shrink' });

  // ---- Credit and your name.
  const footY = H - footH + (tall ? 40 : 10) * u;
  add('credit', { name: 'Data sources', source: { map: map.id, replay: true }, box: { x: pad, y: footY, w: W - pad * 2 - (landscape ? 380 * u : 0), h: (tall ? 52 : 30) * u }, style: { size: 15 * u, weight: 500, color: P.faint, fill: null, align: 'left', padding: 0, fit: tall ? 'wrap' : 'shrink', radius: 0, font: P.font, lineHeight: 1.25 } });
  text('Your name', landscape ? { x: W - pad - 360 * u, y: footY, w: 360 * u, h: 30 * u } : { x: pad, y: footY - 40 * u, w: W - pad * 2, h: 30 * u }, '', { size: 20 * u, weight: 800, color: P.sub, align: landscape ? 'right' : 'left', shadow: false }, { source: { brand: 'name' } });

  // ---- Opening and closing (optional: delete them, or change their times).
  if (pb.intro > 0) {
    add('rect', { name: 'Opening shade', box: { x: 0, y: 0, w: W, h: H }, ...intro(pb.intro), style: { fill: P.introShade, stroke: null, strokeW: 0, radius: 0, shadow: false, gradient: null } });
    bound('Opening title', 'place', { x: pad, y: H / 2 - 130 * u, w: W - pad * 2, h: 130 * u }, { size: (tall ? 104 : 96) * u, weight: 800, align: 'center' }, intro(pb.intro));
    bound('Opening line', 'range', { x: pad, y: H / 2 + 10 * u, w: W - pad * 2, h: 50 * u }, { size: 36 * u, weight: 500, color: P.sub, align: 'center' }, intro(pb.intro));
  }
  if (pb.outro > 0) {
    // The closing sits over the map (landscape: right of the reading column; other shapes: the
    // map band), so the column's final numbers stay readable under it.
    const area = landscape ? { x: 900 * u, y: 0, w: W - 900 * u, h: H } : { x: 0, y: bandTop, w: W, h: bandH };
    // The shade fades in from the reading column (no seam), and in other shapes over the map band's edges.
    const shadeBox = landscape ? { x: 640 * u, y: 0, w: W - 640 * u, h: H } : { x: 0, y: Math.max(0, bandTop - 60 * u), w: W, h: bandH + 120 * u };
    const shadeGrad = landscape ? { angle: 0, stops: [[0, 'rgba(0,0,0,0)'], [0.2, P.outroShade], [1, P.outroShade]] } : { angle: 90, stops: [[0, 'rgba(0,0,0,0)'], [0.15, P.outroShade], [0.85, P.outroShade], [1, 'rgba(0,0,0,0)']] };
    const bigN = Math.min((tall ? 200 : 170) * u, area.h * 0.34);
    const cw = area.w - pad * 2;
    const blockH = bigN + 80 * u + 70 * u + (tall ? 120 : 80) * u;
    const cy = area.y + Math.max(20 * u, (area.h - blockH) / 2);
    add('rect', { name: 'Closing shade', box: shadeBox, ...outro(closeAt), style: { fill: null, stroke: null, strokeW: 0, radius: 0, shadow: false, gradient: shadeGrad } });
    bound('Closing count', 'total', { x: area.x + pad, y: cy, w: cw, h: bigN }, { size: bigN, weight: 800, align: 'center', color: P.number }, outro(closeAt));
    bound('Closing count words', 'totalWords', { x: area.x + pad, y: cy + bigN, w: cw, h: 56 * u }, { size: 40 * u, weight: 700, align: 'center', case: 'upper', letterSpacing: 3 * u }, outro(closeAt + 0.2));
    bound('Closing line', 'busiest', { x: area.x + pad, y: cy + bigN + 74 * u, w: cw, h: 46 * u }, { size: 30 * u, weight: 600, align: 'center', color: P.text }, outro(closeAt + 0.4));
    bound('Closing note', 'note', { x: area.x + pad + (landscape ? 40 * u : 0), y: cy + bigN + 140 * u, w: cw - (landscape ? 80 * u : 0), h: (tall ? 120 : 84) * u }, { size: 21 * u, weight: 500, color: P.sub, align: 'center', fit: 'wrap', lineHeight: 1.35, shadow: false }, outro(closeAt + 0.6));
  }
  return { elements: els, background: { type: 'solid', color: P.bg } };
}

// Elements marked animRole follow the playback when its timing changes.
// phases: { introEnd, closeAt } from the controller (anim.phases(spec)).
export function retimeAnim(elements, pb, phases = null) {
  const out = {};
  const closeAt = phases?.closeAt ?? pb.intro + pb.run + pb.hold;
  for (const e of elements) {
    if (e.animRole === 'intro' && e.time) out[e.id] = { time: { ...e.time, to: pb.intro || 0 }, hidden: !(pb.intro > 0) };
    if (e.animRole === 'run' && e.time) out[e.id] = { time: { ...e.time, to: pb.outro > 0 ? closeAt : null } };
    if (e.animRole === 'outro' && e.time) out[e.id] = { time: { ...e.time, from: +(closeAt + (e.time.from - (e.time.closeBase ?? e.time.from))).toFixed(3), closeBase: closeAt }, hidden: !(pb.outro > 0) };
  }
  return out;
}

export function animDocument(templateId, format, info, spec) {
  const [w, h] = SIZES[format] || SIZES['16x9'];
  const preset = spec.preset || 'cinematic';
  const main = animComposition(info, [w, h], preset);
  const doc = newComposition({ format, kind: 'video' });
  const tpl = newElement('template', { id: 'template', name: 'Template', locked: true, hidden: true, box: { x: 0, y: 0, w, h } });
  const variants = {};
  const mapI = main.elements.findIndex((e) => e.type === 'map');
  for (const f of ANIM_SHAPES) {
    if (f === format) continue;
    const [fw, fh] = SIZES[f];
    const other = animComposition(info, [fw, fh], preset);
    // (Same elements in every shape, by construction; tests/test-animation checks it.)
    if (other.elements.length !== main.elements.length || other.elements.some((e, i) => e.type !== main.elements[i].type || e.name !== main.elements[i].name)) continue;
    variants[f] = {
      size: [fw, fh],
      k: Math.min(fw, fh) / Math.min(w, h),
      boxes: Object.fromEntries(main.elements.map((e, i) => [e.id, other.elements[i].box])),
      views: { [main.elements[mapI].id]: other.elements[mapI].map.view },
    };
  }
  return {
    ...doc,
    name: info.title,
    canvas: { ...doc.canvas, background: main.background },
    variants,
    anim: { ...spec, template: templateId },
    animTemplate: { template: templateId, preset, ids: main.elements.map((e) => e.id), made: Date.now() },
    elements: [tpl, ...main.elements],
  };
}

export { PRESETS };
