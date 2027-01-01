// Draws a post: the map, then circles, arrows, and the words in their boxes. The preview and the
// saved picture use this one function, at the same size.

import { layoutPost, cameraOf, sourceLine, unitOf, PITCH, YELLOW, SHAPES } from './model.js';
import { MAP_FONT } from './map.js';

// Alex's letters: a heavy geometric face, condensed. League Spartan Black (Google Fonts, SIL Open
// Font License) at 80% width is the closest free match to them.
export const LETTERS = '"League Spartan"';
export const SQUEEZE = 0.8;
const face = (px) => `900 ${px.toFixed(1)}px ${LETTERS}, "Arial Black", sans-serif`;
const CSS = 'https://fonts.googleapis.com/css2?family=Barlow:wght@500;800&family=League+Spartan:wght@900&display=swap';

// -> true once the letters are here; false when they couldn't load (the picture then uses a plain heavy font).
let fontsP = null;
export function loadLetters() {
  fontsP ||= (async () => {
    if (!document.getElementById('ws-onion-fonts')) {
      const link = document.createElement('link');
      link.id = 'ws-onion-fonts';
      link.rel = 'stylesheet';
      link.href = CSS;
      const ready = new Promise((res, rej) => {
        link.onload = res;
        link.onerror = () => rej(new Error('fonts'));
        setTimeout(() => rej(new Error('fonts')), 15000);
      });
      document.head.appendChild(link);
      await ready;
    }
    await Promise.all([document.fonts.load(`900 40px ${LETTERS}`), document.fonts.load(`500 30px ${MAP_FONT}`), document.fonts.load(`800 30px ${MAP_FONT}`)]);
    return document.fonts.check(`900 40px ${LETTERS}`);
  })().catch(() => {
    document.getElementById('ws-onion-fonts')?.remove();
    fontsP = null; // tried again next time
    return false;
  });
  return fontsP;
}
export const measurer = (ctx) => (line, px) => {
  ctx.font = face(px);
  return ctx.measureText(line).width * SQUEEZE;
};

// The yellow box: solid, its edges melting away over a few pixels, and running off the picture
// where it touches an edge. Only the blur is drawn (the rectangle that casts it is off the canvas),
// so there's no hard line inside the soft one. (A shadow, because Safari has no canvas blur filter.)
const AWAY = 20000;
function yellowBox(ctx, r0, color, u, size) {
  const near = 10 * u;
  const out = 60 * u;
  const x0 = r0.x < near ? -out : r0.x;
  const y0 = r0.y < near ? -out : r0.y;
  const x1 = r0.x + r0.w > size.w - near ? size.w + out : r0.x + r0.w;
  const y1 = r0.y + r0.h > size.h - near ? size.h + out : r0.y + r0.h;
  ctx.save();
  ctx.fillStyle = '#000';
  ctx.shadowColor = color || YELLOW;
  ctx.shadowBlur = 20 * u;
  ctx.shadowOffsetX = AWAY;
  ctx.beginPath();
  ctx.roundRect(x0 - AWAY, y0, x1 - x0, y1 - y0, 4 * u);
  ctx.fill();
  ctx.restore();
}

// Dark letters get a light edge, light ones a dark edge.
const isDark = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return r * 0.299 + g * 0.587 + b * 0.114 < 90;
};
function words(ctx, t, u) {
  const { px, lines, textH } = t.block;
  const r = t.rect;
  ctx.save();
  ctx.font = face(px);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.lineJoin = 'round';
  // Letters are about 0.68 of their size tall; the block of lines is centered in its box.
  const top = r.y + (r.h - textH) / 2 + px * 0.68;
  lines.forEach((line, i) => {
    ctx.save();
    ctx.translate(r.x + r.w / 2, top + i * px * PITCH);
    ctx.scale(SQUEEZE, 1);
    if (t.box) {
      // White (or the color he picked) with a soft edge.
      const ink = t.ink || '#ffffff';
      const dark = isDark(ink);
      ctx.shadowColor = dark ? 'rgba(255,255,255,0.7)' : 'rgba(40,40,30,0.9)';
      ctx.shadowBlur = px * 0.12;
      ctx.strokeStyle = dark ? 'rgba(255,255,255,0.35)' : 'rgba(70,70,60,0.55)';
      ctx.lineWidth = px * 0.05;
      ctx.strokeText(line, 0, 0);
      ctx.fillStyle = ink;
      ctx.fillText(line, 0, 0);
    } else {
      // Plain letters in the weather's color, on a dark glow so they read over any map.
      ctx.shadowColor = 'rgba(0,0,0,0.95)';
      ctx.shadowBlur = px * 0.28;
      ctx.strokeStyle = 'rgba(0,0,0,0.7)';
      ctx.lineWidth = px * 0.09;
      ctx.strokeText(line, 0, 0);
      ctx.fillStyle = t.color || '#ffffff';
      ctx.fillText(line, 0, 0);
    }
    ctx.shadowColor = 'transparent';
    ctx.fillText(line, 0, 0);
    ctx.restore();
  });
  ctx.restore();
}

// Alex's arrow: a long red wedge from a point to a barbed head, edged in black.
export function arrowShape([x0, y0], [x1, y1], u, thick = 1) {
  const len = Math.hypot(x1 - x0, y1 - y0);
  const a = Math.atan2(y1 - y0, x1 - x0);
  const head = Math.min(95 * u * thick, len * (thick > 1 ? 0.6 : 0.42));
  const half = head * 0.46;
  const neck = head * 0.16;
  const at = (d, s) => [x0 + Math.cos(a) * d - Math.sin(a) * s, y0 + Math.sin(a) * d + Math.cos(a) * s];
  return [at(0, 0), at(len - head * 0.78, -neck), at(len - head, -half), at(len, 0), at(len - head, half), at(len - head * 0.78, neck)];
}
function arrow(ctx, a, u) {
  ctx.save();
  ctx.beginPath();
  arrowShape(a.from, a.to, u, a.thick || 1).forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
  ctx.lineJoin = 'miter';
  ctx.miterLimit = 3;
  ctx.strokeStyle = '#000000';
  ctx.lineWidth = 7 * u;
  ctx.stroke();
  ctx.fillStyle = a.color || '#ff0000';
  ctx.fill();
  ctx.restore();
}

// -> the layout drawn ({ texts, arrows, circles, cam, size }), for dragging things about.
// picture(id): one of his own pictures to draw (pictures.js), or nothing yet.
export function drawPost(ctx, map, post, scene, sceneKey, picture = () => null) {
  const size = SHAPES[post.shape];
  const u = unitOf(size);
  const cam = cameraOf(post, scene, size);
  const L = layoutPost(post, scene, size, cam, measurer(ctx));
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  // (Names keep out from under the boxes and the arrows.)
  const under = L.texts.map((t) => t.rect);
  for (const a of L.arrows)
    for (let f = 0.25; f <= 1; f += 0.125) {
      const half = (f > 0.6 ? 34 : 12) * u * (a.thick || 1);
      under.push({ x: a.from[0] + (a.to[0] - a.from[0]) * f - half, y: a.from[1] + (a.to[1] - a.from[1]) * f - half, w: half * 2, h: half * 2 });
    }
  map.draw(ctx, post, scene, sceneKey, size, cam, under);
  // His photos and logos: over the map, under everything else.
  for (const m of L.images) {
    const img = picture(m.pic);
    if (!img || typeof img === 'string') continue;
    ctx.globalAlpha = m.alpha;
    ctx.drawImage(img, m.rect.x, m.rect.y, m.rect.w, m.rect.h);
    ctx.globalAlpha = 1;
  }
  for (const c of L.circles) {
    ctx.beginPath();
    ctx.ellipse(c.x, c.y, c.px, c.py, (c.tilt * Math.PI) / 180, 0, Math.PI * 2);
    ctx.strokeStyle = c.color;
    ctx.lineWidth = 7 * u;
    ctx.stroke();
  }
  for (const a of L.arrows) arrow(ctx, a, u);
  // Labels under boxes, the headline last.
  const rank = (t) => (t.role === 'headline' ? 2 : t.box ? 1 : 0);
  for (const t of [...L.texts].sort((a, b) => rank(a) - rank(b))) {
    if (t.box) yellowBox(ctx, t.rect, t.color, u, size);
    words(ctx, t, u);
  }
  if (post.source) {
    const line = sourceLine(post, scene);
    ctx.save();
    ctx.font = `500 ${Math.round(17 * u)}px ${MAP_FONT}, system-ui, sans-serif`;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'alphabetic';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(0,0,0,0.8)';
    ctx.lineWidth = 4 * u;
    ctx.strokeText(line, size.w - 12 * u, size.h - 11 * u, size.w - 24 * u);
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.fillText(line, size.w - 12 * u, size.h - 11 * u, size.w - 24 * u);
    ctx.restore();
  }
  return { ...L, cam, size };
}
