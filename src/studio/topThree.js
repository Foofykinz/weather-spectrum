import { STATES, periodRange, periodLabel } from '../warnings/history';

// "Top 3 tornado-warned states" short: a 1080 x 1920 countdown video drawn on
// a canvas, and the voiceover script that goes with it. Every number comes
// from the warning list given (the same NWS warnings as /tornado-warnings).
// A warning that covered parts of two states counts for both, as on that page.

export const W = 1080;
export const H = 1920;
const FONT = 'Inter, system-ui, -apple-system, "Segoe UI", sans-serif';
const MAP = { x: 40, y: 560, w: 1000, h: 760 }; // where the map is drawn
const LOWER_48 = { w: -125, e: -66.9, s: 24.4, n: 49.4 };

// Segments, in seconds.
const SEG = { hook: [0, 3.5], s3: [3.5, 9], s2: [9, 14.5], s1: [14.5, 21.5], recap: [21.5, 26], end: [26, 29] };
export const DURATION = SEG.end[1];

const clamp01 = (x) => Math.max(0, Math.min(1, x));
const ease = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const fmt = (n) => Math.round(n).toLocaleString('en-US');
const mercY = (lat) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
const toWorld = ([lon, lat]) => [lon, (mercY(lat) * 180) / Math.PI];

// Camera that fits a lon/lat box in the map area.
function cameraFor(box) {
  const [x0, y0] = toWorld([box.w, box.s]);
  const [x1, y1] = toWorld([box.e, box.n]);
  const k = Math.min(MAP.w / (x1 - x0), MAP.h / (y1 - y0)) * 0.92;
  return { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, k };
}
const mixCam = (a, b, s) => {
  // Zoom eases in log space so moving in and out feels even.
  const k = Math.exp(Math.log(a.k) + (Math.log(b.k) - Math.log(a.k)) * s);
  return { cx: a.cx + (b.cx - a.cx) * s, cy: a.cy + (b.cy - a.cy) * s, k };
};

function boxOf(rings) {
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
  // Small states: keep some of the neighbors in view.
  const padX = Math.max(1.5, (8 - (e - w)) / 2);
  const padY = Math.max(1.2, (6 - (n - s)) / 2);
  return { w: w - padX, e: e + padX, s: s - padY, n: n + padY };
}

const ringsOf = (geometry) => (geometry.type === 'Polygon' ? geometry.coordinates : geometry.type === 'MultiPolygon' ? geometry.coordinates.flat() : []);

function wrapText(ctx, text, maxW) {
  const words = text.split(' ');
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

// periodPhrase: "in 2026 so far", "in May 2024"
export function phraseFor(period, now = new Date()) {
  const [, end] = periodRange(period);
  const label = periodLabel(period);
  return end > now ? `in ${label} so far` : `in ${label}`;
}

// list: tornado warnings ({ states, geometry }); states: { code: rings } from
// /data/states.json. opts: { hook, accent, footer, logo (Image) }.
export function buildTopThree(list, period, states, opts = {}, now = new Date()) {
  const counts = new Map();
  for (const w of list) for (const s of w.states) if (states[s]) counts.set(s, (counts.get(s) || 0) + 1);
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([code, n]) => ({ code, name: STATES[code] || code, n }));
  if (top.length < 3) throw new Error('Fewer than 3 states had tornado warnings in this period.');
  const total = list.length;
  const phrase = phraseFor(period, now);
  const accent = opts.accent || '#38bdf8';
  const hook = opts.hook || `The 3 states with the most tornado warnings ${phrase}`;

  // Pre-projected shapes (world coordinates), so each frame only scales them.
  const stateShapes = Object.fromEntries(Object.entries(states).map(([code, rings]) => [code, rings.map((r) => r.map(toWorld))]));
  const warnShapes = list.map((w) => ({ states: w.states, rings: ringsOf(w.geometry).map((r) => r.map(toWorld)) }));
  const us = cameraFor(LOWER_48);
  const ranked = [top[2], top[1], top[0]]; // #3, #2, #1
  const camOf = (st) => cameraFor(boxOf(states[st.code]));

  const script = [
    { at: SEG.hook, text: `These are the 3 states with the most tornado warnings ${phrase}.` },
    { at: SEG.s3, text: `Number 3: ${top[2].name}, with ${fmt(top[2].n)} tornado warnings.` },
    { at: SEG.s2, text: `Number 2: ${top[1].name}, with ${fmt(top[1].n)}.` },
    { at: SEG.s1, text: `And number 1: ${top[0].name}, with ${fmt(top[0].n)} tornado warnings.` },
    { at: SEG.recap, text: `Nationwide, the National Weather Service issued ${fmt(total)} tornado warnings ${phrase}.` },
    { at: SEG.end, text: 'See every one of them on a map at The Weather Spectrum dot com.' },
  ];

  const segment = (t) => (t < SEG.s3[0] ? 'hook' : t < SEG.s2[0] ? 's3' : t < SEG.s1[0] ? 's2' : t < SEG.recap[0] ? 's1' : t < SEG.end[0] ? 'recap' : 'end');
  const focusOf = { s3: ranked[0], s2: ranked[1], s1: ranked[2] };
  const order = ['hook', 's3', 's2', 's1', 'recap', 'end'];
  const camTarget = (seg) => (focusOf[seg] ? camOf(focusOf[seg]) : us);

  function camera(t) {
    const seg = segment(t);
    const i = order.indexOf(seg);
    const prev = i > 0 ? camTarget(order[i - 1]) : us;
    const s = ease(clamp01((t - SEG[seg][0]) / 1.1));
    return mixCam(prev, camTarget(seg), s);
  }

  // The map is drawn in three cached layers (state fills, warnings, state
  // lines) the size of the map area, and only redrawn when the camera or the
  // focused state changes. While the camera holds still, a frame is three
  // image copies; during the hook, each frame adds only the warnings that just
  // appeared. Keeps the recording smooth.
  const layer = () => {
    const c = document.createElement('canvas');
    c.width = MAP.w;
    c.height = MAP.h;
    return { c, ctx: c.getContext('2d') };
  };
  const cache = { base: layer(), warn: layer(), lines: layer(), key: null, shown: 0 };
  const tracePath = (c, rings, px) => {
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
  const warnFill = (w, focus) => {
    const hot = focus && w.states.includes(focus.code);
    return hot ? 'rgba(239,68,68,0.55)' : focus ? 'rgba(239,68,68,0.10)' : 'rgba(239,68,68,0.32)';
  };

  function drawMap(ctx, t) {
    const cam = camera(t);
    const seg = segment(t);
    const focus = focusOf[seg];
    const shown = seg === 'hook' ? Math.floor(warnShapes.length * ease(clamp01((t - 0.3) / 2.6))) : warnShapes.length;
    const px = (p) => [MAP.w / 2 + (p[0] - cam.cx) * cam.k, MAP.h / 2 - (p[1] - cam.cy) * cam.k];
    const key = `${cam.cx.toFixed(4)}|${cam.cy.toFixed(4)}|${cam.k.toFixed(3)}|${focus?.code || ''}`;
    if (key !== cache.key) {
      // Camera or focus changed: redraw every layer.
      const b = cache.base.ctx;
      b.clearRect(0, 0, MAP.w, MAP.h);
      b.fillStyle = '#0d1526';
      b.fillRect(0, 0, MAP.w, MAP.h);
      for (const [code, rings] of Object.entries(stateShapes)) {
        tracePath(b, rings, px);
        b.fillStyle = focus && code === focus.code ? 'rgba(56,189,248,0.16)' : '#162238';
        b.fill('evenodd');
      }
      const l = cache.lines.ctx;
      l.clearRect(0, 0, MAP.w, MAP.h);
      l.lineJoin = 'round';
      for (const [code, rings] of Object.entries(stateShapes)) {
        tracePath(l, rings, px);
        const on = focus && code === focus.code;
        l.strokeStyle = on ? accent : 'rgba(148,163,184,0.45)';
        l.lineWidth = on ? 5 : 1.6;
        l.stroke();
      }
      cache.warn.ctx.clearRect(0, 0, MAP.w, MAP.h);
      cache.shown = 0;
      cache.key = key;
    }
    if (shown < cache.shown) {
      cache.warn.ctx.clearRect(0, 0, MAP.w, MAP.h);
      cache.shown = 0;
    }
    // Warnings not drawn yet (all of them after a redraw, the new ones during the hook).
    const wc = cache.warn.ctx;
    for (let i = cache.shown; i < shown; i++) {
      const w = warnShapes[i];
      tracePath(wc, w.rings, px);
      wc.fillStyle = warnFill(w, focus);
      wc.fill();
    }
    cache.shown = shown;

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(MAP.x, MAP.y, MAP.w, MAP.h, 28);
    ctx.clip();
    ctx.drawImage(cache.base.c, MAP.x, MAP.y);
    ctx.drawImage(cache.warn.c, MAP.x, MAP.y);
    ctx.drawImage(cache.lines.c, MAP.x, MAP.y);
    ctx.restore();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.beginPath();
    ctx.roundRect(MAP.x, MAP.y, MAP.w, MAP.h, 28);
    ctx.stroke();
  }

  function draw(ctx, t) {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#0b1220');
    g.addColorStop(1, '#111a2e');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    const seg = segment(t);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';

    // Header: the hook through the countdown, then the recap title.
    const headIn = clamp01(t / 0.5);
    ctx.globalAlpha = headIn;
    ctx.fillStyle = '#ffffff';
    ctx.font = `800 70px ${FONT}`;
    const head = seg === 'recap' || seg === 'end' ? `Most tornado warnings ${phrase}` : hook;
    wrapText(ctx, head, 960).slice(0, 4).forEach((line, i, arr) => ctx.fillText(line, W / 2, 250 + i * 84 - (arr.length - 1) * 30));
    ctx.globalAlpha = 1;

    drawMap(ctx, t);

    // Bottom card.
    const cardY = 1400;
    if (seg === 'hook') {
      const n = total * ease(clamp01((t - 0.3) / 2.6));
      ctx.fillStyle = accent;
      ctx.font = `800 150px ${FONT}`;
      ctx.fillText(fmt(n), W / 2, cardY + 150);
      ctx.fillStyle = '#cbd5e1';
      ctx.font = `600 52px ${FONT}`;
      ctx.fillText(`tornado warnings ${phrase}`, W / 2, cardY + 240);
    } else if (focusOf[seg]) {
      const st = focusOf[seg];
      const rank = seg === 's3' ? 3 : seg === 's2' ? 2 : 1;
      const local = t - SEG[seg][0];
      const pop = ease(clamp01(local / 0.5));
      ctx.globalAlpha = pop;
      ctx.fillStyle = accent;
      ctx.font = `900 ${Math.round(130 + 30 * (1 - pop))}px ${FONT}`;
      ctx.fillText(`#${rank}`, W / 2, cardY + 110);
      ctx.fillStyle = '#ffffff';
      ctx.font = `800 96px ${FONT}`;
      ctx.fillText(st.name, W / 2, cardY + 220);
      ctx.fillStyle = '#cbd5e1';
      ctx.font = `600 58px ${FONT}`;
      ctx.fillText(`${fmt(st.n * ease(clamp01((local - 0.4) / 1.4)))} tornado warnings`, W / 2, cardY + 310);
      ctx.globalAlpha = 1;
    } else if (seg === 'recap') {
      const local = t - SEG.recap[0];
      top.forEach((st, i) => {
        const a = ease(clamp01((local - i * 0.25) / 0.6));
        const y = cardY - 40 + i * 108; // clear of the footer
        ctx.globalAlpha = a;
        ctx.textAlign = 'left';
        ctx.fillStyle = accent;
        ctx.font = `800 56px ${FONT}`;
        ctx.fillText(`#${i + 1}`, 80, y + 70);
        ctx.fillStyle = '#ffffff';
        ctx.font = `700 52px ${FONT}`;
        ctx.fillText(st.name, 180, y + 70);
        const barW = 560 * (st.n / top[0].n) * a;
        ctx.fillStyle = 'rgba(239,68,68,0.85)';
        ctx.beginPath();
        ctx.roundRect(180, y + 88, Math.max(8, barW), 14, 7);
        ctx.fill();
        ctx.textAlign = 'right';
        ctx.fillStyle = '#cbd5e1';
        ctx.font = `700 52px ${FONT}`;
        ctx.fillText(fmt(st.n), 1000, y + 70);
        ctx.globalAlpha = 1;
        ctx.textAlign = 'center';
      });
    } else {
      const a = ease(clamp01((t - SEG.end[0]) / 0.6));
      ctx.globalAlpha = a;
      ctx.fillStyle = '#ffffff';
      ctx.font = `800 64px ${FONT}`;
      ctx.fillText('See every tornado warning', W / 2, cardY + 110);
      ctx.fillStyle = accent;
      ctx.font = `800 64px ${FONT}`;
      ctx.fillText('theweatherspectrum.com', W / 2, cardY + 200);
      ctx.globalAlpha = 1;
    }

    // Footer: logo or name, and the data credit.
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
    ctx.fillText('Data: NWS tornado warnings via Iowa Environmental Mesonet', W / 2, 1870);
  }

  return { top, total, phrase, script, duration: DURATION, draw };
}

// "0:03.5" style stamps for the script.
export const stamp = (s) => `${Math.floor(s / 60)}:${(s % 60).toFixed(s % 1 ? 1 : 0).padStart(s % 1 ? 4 : 2, '0')}`;
