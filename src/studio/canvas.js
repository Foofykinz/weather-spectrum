import { periodRange, periodLabel } from '../warnings/history';

// Shared drawing for the studio's vertical shorts (1080 x 1920): the US map
// with state outlines, a camera that glides between areas, cached map layers
// (so recording stays smooth), and the header and footer every template uses.

export const W = 1080;
export const H = 1920;
export const FONT = 'Inter, system-ui, -apple-system, "Segoe UI", sans-serif';
export const MAP = { x: 40, y: 560, w: 1000, h: 760 };
export const LOWER_48 = { w: -125, e: -66.9, s: 24.4, n: 49.4 };
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export const clamp01 = (x) => Math.max(0, Math.min(1, x));
export const ease = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
export const fmt = (n) => Math.round(n).toLocaleString('en-US');
export const fmt1 = (n) => (n >= 100 ? fmt(n) : String(Math.round(n * 10) / 10));
const mercY = (lat) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
export const toWorld = ([lon, lat]) => [lon, (mercY(lat) * 180) / Math.PI];
export const ringsOf = (geometry) => (geometry.type === 'Polygon' ? geometry.coordinates : geometry.type === 'MultiPolygon' ? geometry.coordinates.flat() : []);

// "0:03.5" style stamps for scripts.
export const stamp = (s) => `${Math.floor(s / 60)}:${(s % 60).toFixed(s % 1 ? 1 : 0).padStart(s % 1 ? 4 : 2, '0')}`;

// "in 2026 so far", "in May 2024"
export function phraseFor(period, now = new Date()) {
  const [, end] = periodRange(period);
  const label = periodLabel(period);
  return end > now ? `in ${label} so far` : `in ${label}`;
}

// Camera that fits a lon/lat box ({ w, e, s, n }) in the map area.
export function cameraFor(box) {
  const [x0, y0] = toWorld([box.w, box.s]);
  const [x1, y1] = toWorld([box.e, box.n]);
  const k = Math.min(MAP.w / (x1 - x0), MAP.h / (y1 - y0)) * 0.92;
  return { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, k };
}
export const US_CAMERA = cameraFor(LOWER_48);
export function mixCam(a, b, s) {
  // Zoom eases in log space so moving in and out feels even.
  const k = Math.exp(Math.log(a.k) + (Math.log(b.k) - Math.log(a.k)) * s);
  return { cx: a.cx + (b.cx - a.cx) * s, cy: a.cy + (b.cy - a.cy) * s, k };
}

// Box around lon/lat rings, padded so small areas keep their neighbors in view.
export function boxOf(rings, minW = 8, minH = 6) {
  let w = 180;
  let e = -180;
  let s = 90;
  let n = -90;
  for (const ring of rings) for (const [x, y] of ring) {
    if (x < w) w = x;
    if (x > e) e = x;
    if (y < s) s = y;
    if (y > n) n = y;
  }
  const padX = Math.max(1.5, (minW - (e - w)) / 2);
  const padY = Math.max(1.2, (minH - (n - s)) / 2);
  return { w: w - padX, e: e + padX, s: s - padY, n: n + padY };
}

export function wrapText(ctx, text, maxW) {
  const words = String(text).split(' ');
  const lines = [];
  let line = '';
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    if (ctx.measureText(next).width > maxW && line) {
      lines.push(line);
      line = w;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

// State outlines ({ code: lon/lat rings }) in world coordinates.
export const worldStates = (states) => Object.fromEntries(Object.entries(states).map(([code, rings]) => [code, rings.map((r) => r.map(toWorld))]));

// The map: state fills, any number of shape layers, state lines on top. Each
// is a cached image the size of the map area, redrawn only when the camera,
// the highlighted state or the layer itself changes; a layer can also grow
// (only its new shapes are drawn) and fade (alpha is applied when copying).
//
// drawMap(ctx, cam, { focus: 'OK' | null, layers: [{ id, key, items, fill(item), shown, alpha }] })
// items: [{ rings (world) , ... }]; key: changes when the layer's look changes.
export function createMapRenderer(stateShapes, accent) {
  const canvasOf = () => {
    const c = document.createElement('canvas');
    c.width = MAP.w;
    c.height = MAP.h;
    return { c, ctx: c.getContext('2d') };
  };
  const base = canvasOf();
  const lines = canvasOf();
  const layerCache = new Map(); // id -> { c, ctx, key, shown }
  let baseKey = null;
  const trace = (c, rings, px) => {
    c.beginPath();
    for (const ring of rings) {
      ring.forEach((p, j) => {
        const [x, y] = px(p);
        if (j) c.lineTo(x, y);
        else c.moveTo(x, y);
      });
      c.closePath();
    }
  };

  return function drawMap(ctx, cam, { focus = null, layers = [] } = {}) {
    const px = (p) => [MAP.w / 2 + (p[0] - cam.cx) * cam.k, MAP.h / 2 - (p[1] - cam.cy) * cam.k];
    const camKey = `${cam.cx.toFixed(4)}|${cam.cy.toFixed(4)}|${cam.k.toFixed(3)}`;
    const key = `${camKey}|${focus || ''}`;
    if (key !== baseKey) {
      const b = base.ctx;
      b.clearRect(0, 0, MAP.w, MAP.h);
      b.fillStyle = '#0d1526';
      b.fillRect(0, 0, MAP.w, MAP.h);
      for (const [code, rings] of Object.entries(stateShapes)) {
        trace(b, rings, px);
        b.fillStyle = focus === code ? 'rgba(56,189,248,0.16)' : '#162238';
        b.fill('evenodd');
      }
      const l = lines.ctx;
      l.clearRect(0, 0, MAP.w, MAP.h);
      l.lineJoin = 'round';
      for (const [code, rings] of Object.entries(stateShapes)) {
        trace(l, rings, px);
        l.strokeStyle = focus === code ? accent : 'rgba(148,163,184,0.45)';
        l.lineWidth = focus === code ? 5 : 1.6;
        l.stroke();
      }
      baseKey = key;
    }
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(MAP.x, MAP.y, MAP.w, MAP.h, 28);
    ctx.clip();
    ctx.drawImage(base.c, MAP.x, MAP.y);
    for (const layer of layers) {
      let c = layerCache.get(layer.id);
      if (!c) {
        c = { ...canvasOf(), key: null, shown: 0 };
        layerCache.set(layer.id, c);
      }
      const lk = `${key}|${layer.key || ''}`;
      const shown = layer.shown ?? layer.items.length;
      if (lk !== c.key || shown < c.shown) {
        c.ctx.clearRect(0, 0, MAP.w, MAP.h);
        c.shown = 0;
        c.key = lk;
      }
      for (let i = c.shown; i < shown; i++) {
        const item = layer.items[i];
        trace(c.ctx, item.rings, px);
        c.ctx.fillStyle = layer.fill(item);
        c.ctx.fill(layer.evenodd ? 'evenodd' : 'nonzero');
      }
      c.shown = shown;
      if ((layer.alpha ?? 1) > 0.001) {
        ctx.globalAlpha = layer.alpha ?? 1;
        ctx.drawImage(c.c, MAP.x, MAP.y);
        ctx.globalAlpha = 1;
      }
    }
    ctx.drawImage(lines.c, MAP.x, MAP.y);
    ctx.restore();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.beginPath();
    ctx.roundRect(MAP.x, MAP.y, MAP.w, MAP.h, 28);
    ctx.stroke();
  };
}

export function drawBackground(ctx) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#0b1220');
  g.addColorStop(1, '#111a2e');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
}

// Big header text, up to 4 lines, centered around y.
export function drawHeader(ctx, text, alpha = 1, y = 250) {
  ctx.globalAlpha = alpha;
  ctx.fillStyle = '#ffffff';
  ctx.font = `800 70px ${FONT}`;
  ctx.textAlign = 'center';
  wrapText(ctx, text, 960)
    .slice(0, 4)
    .forEach((line, i, arr) => ctx.fillText(line, W / 2, y + i * 84 - (arr.length - 1) * 30));
  ctx.globalAlpha = 1;
}

// Footer: the logo (or name) and the data credit. opts: { logo, footer }.
export function drawFooter(ctx, opts, credit) {
  ctx.textAlign = 'center';
  if (opts.logo) {
    const lh = 90;
    const lw = (opts.logo.naturalWidth / opts.logo.naturalHeight) * lh;
    ctx.drawImage(opts.logo, W / 2 - lw / 2, 1735, lw, lh);
  } else {
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.font = `700 40px ${FONT}`;
    ctx.fillText(opts.footer || 'theweatherspectrum.com', W / 2, 1790);
  }
  ctx.fillStyle = 'rgba(148,163,184,0.8)';
  ctx.font = `500 26px ${FONT}`;
  ctx.fillText(credit, W / 2, 1870);
}

// End card: a line and the site address, fading in.
export function drawEndCard(ctx, line, accent, alpha, y = 1400) {
  ctx.globalAlpha = alpha;
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = `800 64px ${FONT}`;
  ctx.fillText(line, W / 2, y + 110);
  ctx.fillStyle = accent;
  ctx.fillText('theweatherspectrum.com', W / 2, y + 200);
  ctx.globalAlpha = 1;
}

// Segment helpers: segs = { name: [start, end] } in order.
export function segmenter(segs) {
  const order = Object.keys(segs);
  const at = (t) => order.find((k) => t < segs[k][1]) || order[order.length - 1];
  const local = (t, name) => t - segs[name][0];
  return { order, at, local };
}
