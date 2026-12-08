// Drawing hand-analyzed weather symbols in frame pixels: fronts, drylines,
// troughs, isobars, arrows, pressure centers, temperature markers and point
// marks. Shapes follow the line as drawn, spaced evenly along it, on the
// side you choose (flip). These are the forecaster's own analysis, drawn in
// the conventional way; nothing here marks them as observations.

import { alongLine } from './geo.js';

export const FRONT_STYLE = {
  cold: { color: '#2563eb', width: 5 },
  warm: { color: '#dc2626', width: 5 },
  stationary: { color: '#dc2626', alt: '#2563eb', width: 5 },
  occluded: { color: '#9333ea', width: 5 },
  dryline: { color: '#b45309', width: 4 },
  trough: { color: '#d97706', width: 4, dash: [18, 12] },
  isobar: { color: '#e2e8f0', width: 2.5 },
};
export const FRONT_TYPES = Object.keys(FRONT_STYLE);
export const POINT_SYMBOLS = [
  ['dot', 'Dot'],
  ['x', 'Cross'],
  ['star', 'Star'],
  ['triangle', 'Triangle'],
  ['H', 'High pressure (H)'],
  ['L', 'Low pressure (L)'],
  ['temp', 'Temperature'],
];
export const DASHES = { solid: [], dashed: [22, 14], dotted: [3, 12] };

const SPACING = 78; // pixels between front symbols
const casing = (ctx, path, width) => {
  ctx.strokeStyle = 'rgba(0,0,0,0.55)';
  ctx.lineWidth = width + 4;
  ctx.stroke(path);
};
const pathOf = (pts) => {
  const p = new Path2D();
  pts.forEach(([x, y], i) => (i ? p.lineTo(x, y) : p.moveTo(x, y)));
  return p;
};

// A plain line (contours, your own lines): pts in frame pixels.
export function drawLine(ctx, pts, { color = '#ffffff', width = 4, dash = 'solid', halo = true } = {}) {
  if (pts.length < 2) return;
  const path = pathOf(pts);
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = dash === 'dotted' ? 'round' : 'butt';
  ctx.setLineDash((DASHES[dash] || []).map((d) => d * Math.max(1, width / 4)));
  if (halo) casing(ctx, path, width);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke(path);
  ctx.restore();
}

function triangle(ctx, p, a, side, size) {
  const n = a + side * (Math.PI / 2);
  const b = size * 0.62;
  ctx.beginPath();
  ctx.moveTo(p[0] - Math.cos(a) * b, p[1] - Math.sin(a) * b);
  ctx.lineTo(p[0] + Math.cos(a) * b, p[1] + Math.sin(a) * b);
  ctx.lineTo(p[0] + Math.cos(n) * size, p[1] + Math.sin(n) * size);
  ctx.closePath();
}
function semicircle(ctx, p, a, side, r) {
  ctx.beginPath();
  ctx.arc(p[0], p[1], r, a, a + Math.PI, side < 0);
  ctx.closePath();
}
// A front, dryline, trough or isobar along pts (frame pixels).
// flip: the symbols on the other side. label: an isobar's value.
export function drawFront(ctx, pts, type, { flip = false, label = '', scale = 1, color = null } = {}) {
  const st = FRONT_STYLE[type];
  if (!st || pts.length < 2) return;
  const side = flip ? 1 : -1; // -1: left of the direction drawn
  const w = st.width * scale;
  const size = 20 * scale;
  const path = pathOf(pts);
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const main = color || st.color;
  if (type === 'stationary') {
    // Alternating red and blue lengths, cold triangles on one side and warm half-circles on the other.
    casing(ctx, path, w);
    const marks = alongLine(pts, SPACING * scale, 0);
    const segs = alongLine(pts, (SPACING * scale) / 2, 0);
    ctx.lineWidth = w;
    for (let i = 0; i < segs.length; i++) {
      const a = segs[i].p;
      const b = segs[i + 1]?.p || pts[pts.length - 1];
      ctx.strokeStyle = i % 2 ? st.alt : st.color;
      ctx.beginPath();
      ctx.moveTo(a[0], a[1]);
      // Follow the line between marks (it may bend).
      ctx.lineTo(b[0], b[1]);
      ctx.stroke();
    }
    marks.forEach((m, i) => {
      if (i % 2) {
        ctx.fillStyle = st.alt;
        triangle(ctx, m.p, m.angle, side, size);
      } else {
        ctx.fillStyle = st.color;
        semicircle(ctx, m.p, m.angle, -side, size * 0.62);
      }
      ctx.fill();
    });
  } else {
    if (st.dash) ctx.setLineDash(st.dash.map((d) => d * scale));
    casing(ctx, path, w);
    ctx.strokeStyle = main;
    ctx.lineWidth = w;
    ctx.stroke(path);
    ctx.setLineDash([]);
    const marks = type === 'isobar' || type === 'trough' ? [] : alongLine(pts, SPACING * scale, (SPACING * scale) / 2);
    marks.forEach((m, i) => {
      if (type === 'cold' || (type === 'occluded' && i % 2 === 0)) {
        ctx.fillStyle = main;
        triangle(ctx, m.p, m.angle, side, size);
        ctx.fill();
      } else if (type === 'warm' || type === 'occluded') {
        ctx.fillStyle = main;
        semicircle(ctx, m.p, m.angle, side, size * 0.72);
        ctx.fill();
      } else if (type === 'dryline') {
        // Open half-circles.
        ctx.strokeStyle = main;
        ctx.lineWidth = 3 * scale;
        ctx.beginPath();
        ctx.arc(m.p[0], m.p[1], size * 0.55, m.angle, m.angle + Math.PI, side < 0);
        ctx.stroke();
      }
    });
  }
  if (label) labelAlong(ctx, pts, label, scale, main);
  ctx.restore();
}
// A value written on a line at its middle (isobars: "1012").
function labelAlong(ctx, pts, text, scale, color) {
  const [mid] = alongLine(pts, 1e9, lengthOf(pts) / 2);
  if (!mid) return;
  pill(ctx, mid.p[0], mid.p[1], text, { size: 24 * scale, color: '#0b1220', bg: color, weight: 800 });
}
const lengthOf = (pts) => pts.reduce((s, p, i) => (i ? s + Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : 0), 0);

// Text in a rounded box, centered on x, y.
// (border, borderW: a design's outline; radius: 'round' for a full pill.)
export function pill(ctx, x, y, text, { size = 26, color = '#ffffff', bg = 'rgba(8,12,22,0.82)', weight = 800, font = 'Inter, system-ui, sans-serif', border = null, borderW = 0, radius = null } = {}) {
  ctx.save();
  ctx.font = `${weight} ${Math.round(size)}px ${font}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const w = ctx.measureText(text).width + size * 0.9;
  const h = size * 1.5;
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.roundRect(x - w / 2, y - h / 2, w, h, radius === 'round' ? h / 2 : h / 2.6);
  ctx.fill();
  if (border && borderW > 0) {
    ctx.strokeStyle = border;
    ctx.lineWidth = borderW;
    ctx.stroke();
  }
  ctx.fillStyle = color;
  ctx.fillText(text, x, y + 1);
  ctx.restore();
  return { w, h };
}
// Text with a dark halo (labels on the map).
export function haloText(ctx, x, y, text, { size = 34, color = '#ffffff', weight = 800, font = 'Inter, system-ui, sans-serif', align = 'center', halo = true } = {}) {
  ctx.save();
  ctx.font = `${weight} ${Math.round(size)}px ${font}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  const lines = String(text).split('\n');
  const lh = size * 1.15;
  lines.forEach((line, i) => {
    const yy = y + (i - (lines.length - 1) / 2) * lh;
    if (halo) {
      ctx.lineWidth = Math.max(4, size * 0.22);
      ctx.strokeStyle = 'rgba(0,0,0,0.78)';
      ctx.strokeText(line, x, yy);
    }
    ctx.fillStyle = color;
    ctx.fillText(line, x, yy);
  });
  ctx.restore();
}

// Where an arrow's label goes: beside the middle of the arrow, on its upper side, far enough out
// to clear the line and its head. -> { x, y (center), w, h } | null. size: the label's type size.
// away ([x, y], a design's choice): on the side away from that point (the forecast's areas), not
// the upper side.
export function arrowLabelSpot(ctx, pts, label, { width = 10, font, size = 26, weight = 800, away = null } = {}) {
  if (!label || pts.length < 2) return null;
  const [mid] = alongLine(pts, 1e9, lengthOf(pts) / 2);
  if (!mid) return null;
  ctx.save();
  ctx.font = `${weight} ${Math.round(size)}px ${font || 'Inter, system-ui, sans-serif'}`;
  const pw = ctx.measureText(label).width + (size * 12) / 13; // (24 at the usual 26: as always)
  ctx.restore();
  const ph = size * 1.5;
  let nx = -Math.sin(mid.angle);
  let ny = Math.cos(mid.angle);
  if (away ? (mid.p[0] + nx - away[0]) ** 2 + (mid.p[1] + ny - away[1]) ** 2 < (mid.p[0] - nx - away[0]) ** 2 + (mid.p[1] - ny - away[1]) ** 2 : ny > 0) {
    nx = -nx;
    ny = -ny;
  }
  const d = Math.abs(nx) * (pw / 2) + Math.abs(ny) * (ph / 2) + width / 2 + 10;
  return { x: mid.p[0] + nx * d, y: mid.p[1] + ny * d, w: pw, h: ph };
}

// An arrow along pts (frame pixels): your arrows, storm motion and wind.
// labelStyle: a design's look for its label ({ size, bg, color, border, borderW, weight, radius }).
export function drawArrow(ctx, pts, { color = '#ffffff', width = 10, label = '', font, labelStyle = null } = {}) {
  if (pts.length < 2) return;
  const [x2, y2] = pts[pts.length - 1];
  // The head points along the last stretch (at least a few pixels back).
  let k = pts.length - 2;
  while (k > 0 && Math.hypot(x2 - pts[k][0], y2 - pts[k][1]) < width * 2) k--;
  const a = Math.atan2(y2 - pts[k][1], x2 - pts[k][0]);
  const head = Math.max(22, width * 2.8);
  const body = pts.slice(0, -1).concat([[x2 - Math.cos(a) * head * 0.8, y2 - Math.sin(a) * head * 0.8]]);
  const path = pathOf(body);
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  casing(ctx, path, width);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke(path);
  const tri = () => {
    ctx.beginPath();
    ctx.moveTo(x2, y2);
    ctx.lineTo(x2 - Math.cos(a - 0.42) * head, y2 - Math.sin(a - 0.42) * head);
    ctx.lineTo(x2 - Math.cos(a + 0.42) * head, y2 - Math.sin(a + 0.42) * head);
    ctx.closePath();
  };
  tri();
  ctx.strokeStyle = 'rgba(0,0,0,0.55)';
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.fill();
  if (label) {
    const ls = labelStyle || {};
    const size = ls.size || 26;
    const spot = arrowLabelSpot(ctx, pts, label, { width, font, size, weight: ls.weight || 800, away: ls.away || null });
    if (spot) pill(ctx, spot.x, spot.y, label, { size, font, ...(ls.bg ? { bg: ls.bg } : {}), ...(ls.color ? { color: ls.color } : {}), weight: ls.weight || 800, border: ls.border || null, borderW: ls.borderW || 0, radius: ls.radius || null });
  }
  ctx.restore();
}

// A point mark at x, y. p: the feature's properties.
export function drawPoint(ctx, x, y, p, { font, color: catColor } = {}) {
  const size = (p.size || 1) * 1;
  const color = catColor || p.color || '#ffffff';
  ctx.save();
  if (p.symbol === 'H' || p.symbol === 'L') {
    const c = p.color || (p.symbol === 'H' ? '#2563eb' : '#dc2626');
    haloText(ctx, x, y, p.symbol, { size: 92 * size, color: c, weight: 900, font });
    if (p.value !== '' && p.value != null) haloText(ctx, x, y + 64 * size, String(p.value), { size: 30 * size, color: '#ffffff', weight: 800, font });
  } else if (p.symbol === 'temp') {
    const text = p.value === '' || p.value == null ? '--' : `${p.value}°`;
    pill(ctx, x, y, text, { size: 40 * size, color: '#0b1220', bg: color, weight: 900, font });
    if (p.label) haloText(ctx, x, y + 46 * size, p.label, { size: 24 * size, font, weight: 700 });
  } else {
    const r = 11 * size;
    ctx.fillStyle = color;
    ctx.strokeStyle = 'rgba(0,0,0,0.8)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    if (p.symbol === 'x') {
      ctx.lineCap = 'round';
      for (const pass of [0, 1]) {
        ctx.strokeStyle = pass ? color : 'rgba(0,0,0,0.8)';
        ctx.lineWidth = pass ? 5 * size : 9 * size;
        ctx.beginPath();
        ctx.moveTo(x - r, y - r);
        ctx.lineTo(x + r, y + r);
        ctx.moveTo(x + r, y - r);
        ctx.lineTo(x - r, y + r);
        ctx.stroke();
      }
    } else {
      if (p.symbol === 'star') {
        for (let i = 0; i < 10; i++) {
          const rr = i % 2 ? r * 0.5 : r * 1.35;
          const a = -Math.PI / 2 + (i * Math.PI) / 5;
          ctx[i ? 'lineTo' : 'moveTo'](x + Math.cos(a) * rr, y + Math.sin(a) * rr);
        }
        ctx.closePath();
      } else if (p.symbol === 'triangle') {
        ctx.moveTo(x, y - r * 1.3);
        ctx.lineTo(x + r * 1.2, y + r * 0.9);
        ctx.lineTo(x - r * 1.2, y + r * 0.9);
        ctx.closePath();
      } else ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    if (p.label) haloText(ctx, x + r + 10, y, p.label, { size: 28 * size, font, weight: 700, align: 'left' });
  }
  ctx.restore();
}

// A small picture of a front for the legend: a short line across w at x, y.
export function frontSwatch(ctx, x, y, w, type) {
  drawFront(ctx, [[x, y], [x + w, y]], type, { scale: 0.62 });
}
