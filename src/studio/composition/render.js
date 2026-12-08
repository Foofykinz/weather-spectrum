// Draws a composition. One pipeline for the editor's preview and for every
// exported file: the editor draws its selection, guides and safe zones
// separately, on top, and never into an export.
//
// Everything a draw needs comes in the render context; nothing is read from
// or written to shared module state, so several compositions (or several map
// panels in one) can be drawn one after another or side by side.
//
//   rc = createRenderContext({ ctx, mode, time, format, resources })
//   renderComposition(rc, doc) -> { overflow: [{ id, lines }], missing: [{ id, what }] }
//
// resources (owned by the editor or the exporter; never part of the document):
//   images(assetId) -> a loaded Image or null; videos(assetId) -> a <video> or null
//   maps: createMapPanels(...) (below); template(ctx, el, rc): draws a template element (compatibility)
//   text(el) -> the words of a bound element (credit, validity, legend), or null while loading
//   fontFamily(id) -> a CSS font family for a font id
//   Statistics (src/studio/stats): stat(el) -> { status, result, second, why } of a chart,
//   statmap or stat element; statGeo(el) -> { states, counties } outlines loaded so far;
//   statDetails(ref, q) -> { place, date } of a record, or null while loading
//   Videos (animate.js): duration (seconds); scene(uid) -> { start, len } of a
//   scene in the scene list; onlyScene: draw only that scene's elements (a
//   scene draws its own, inside the scene list's transitions). Without it,
//   only elements that belong to no scene are drawn.

import { createMapRenderer, FONT, loadCities } from '../canvas.js';
import { resolveLayering, needsOffscreen, maskPath, fadeEdges } from '../mapLayering.js';
import { camForBox, lonLatToFrame } from '../projection.js';
import { boxIn, sizeIn, PROTECTED_TYPES } from './document.js';
import { hiddenSet } from './geometry.js';
import { overBudget, MAP_PANEL_BUDGET } from '../budget.js';
import { windowAt, poseAt, posedBox } from './animate.js';
import { drawStatElement, drawStatLegend } from '../stats/draw.js';
import { veils, veilBox } from './veils.js';

export function createRenderContext({ ctx, mode = 'preview', time = null, format = null, resources = {} }) {
  return { ctx, mode, time, format, resources, width: ctx.canvas.width, height: ctx.canvas.height };
}

const RAD = Math.PI / 180;
// Elements a mask can apply to (pictures, maps, charts, boxes).
const MASKABLE = new Set(['map', 'statmap', 'image', 'clip', 'chart', 'rect']);

// Draws doc into rc.ctx, scaled from the composition's canvas to the context's size.
export function renderComposition(rc, doc) {
  const { ctx } = rc;
  const format = rc.format || doc.canvas.format;
  const size = sizeIn(doc, format);
  const report = { overflow: [], missing: [], clipped: [], drawn: [] };
  // Sizes in styles (text size, line widths, corners) follow the shape's width
  // against the composition's own, as the whole layout does; shadows follow
  // the frame's width against 1080 (as Studio's layers always have).
  // (A shape's own layout can set its own scale: a customized template's, say.)
  rc.k = doc.variants?.[format]?.k ?? size[0] / doc.canvas.w;
  rc.doc = doc;
  rc.format = format;
  rc.frameK = size[0] / 1080;
  ctx.save();
  ctx.setTransform(rc.width / size[0], 0, 0, rc.height / size[1], 0, 0);
  const bg = doc.canvas.background;
  if (rc.resources.transparent === true) ctx.clearRect(0, 0, size[0], size[1]);
  else if (bg?.type === 'solid') {
    ctx.fillStyle = bg.color || '#0b1220';
    ctx.fillRect(0, 0, size[0], size[1]);
  } else if (bg?.type === 'gradient') {
    ctx.fillStyle = gradientOf(ctx, { x: 0, y: 0, w: size[0], h: size[1] }, bg);
    ctx.fillRect(0, 0, size[0], size[1]);
  }
  const hidden = hiddenSet(doc.elements);
  const byId = new Map(doc.elements.map((e) => [e.id, e]));
  const boxOf = (el) => boxIn(doc, el, format);
  // Protected information goes last, over everything else.
  const order = [...doc.elements.filter((e) => !PROTECTED_TYPES.has(e.type)), ...doc.elements.filter((e) => PROTECTED_TYPES.has(e.type))];
  // What's on screen now and how it looks (its motion): before drawing, so a
  // callout can follow its map's camera wherever the map is in the order.
  const R = rc.resources;
  const scope = R.onlyScene || null;
  const posed = new Map();
  for (const el of doc.elements) {
    if ((el.scene || null) !== scope) continue;
    const w = windowAt(el, rc.time, { scene: R.scene, duration: R.duration });
    if (!w) continue;
    const p = poseAt(el, w);
    posed.set(el.id, { p, box: posedBox(boxOf(el), p, rc.k), view: p.view });
  }
  rc.posed = posed;
  const used = new Set();
  const firstProtected = order.findIndex((e) => PROTECTED_TYPES.has(e.type));
  for (const [i, el] of order.entries()) {
    // What's behind the required information, before it's drawn (the contrast checks look here).
    if (i === firstProtected) rc.resources.beforeProtected?.(ctx, order.slice(i).filter((e) => posed.has(e.id)).map((e) => ({ el: e, box: posed.get(e.id).box })));
    const pose = posed.get(el.id);
    if (el.type === 'group' || hidden.has(el.id) || !pose) continue;
    ctx.save();
    // Groups' rotation and opacity apply to their members.
    const chain = [];
    for (let p = el.parent ? byId.get(el.parent) : null; p; p = p.parent ? byId.get(p.parent) : null) chain.unshift(p);
    let alpha = 1;
    for (const g of chain) {
      alpha *= g.opacity ?? 1;
      if (g.rotation) rotateAbout(ctx, boxOf(g), g.rotation);
    }
    const box = pose.box;
    if (pose.p.rotation && el.type !== 'map') rotateAbout(ctx, box, pose.p.rotation);
    ctx.globalAlpha = alpha * (el.opacity ?? 1) * pose.p.opacity;
    // A mask (style.mask): the element seen through a circle (an ellipse in a box that isn't square).
    if (el.style?.mask === 'circle' && MASKABLE.has(el.type)) {
      ctx.beginPath();
      ctx.ellipse(box.x + box.w / 2, box.y + box.h / 2, Math.abs(box.w / 2), Math.abs(box.h / 2), 0, 0, Math.PI * 2);
      ctx.clip();
    }
    try {
      drawElement(rc, pose.view ? { ...el, map: { ...el.map, view: pose.view }, keyedView: true } : el, box, report, used);
    } finally {
      ctx.restore();
    }
  }
  ctx.restore();
  rc.resources.maps?.sweep(used, new Set(doc.elements.filter((e) => e.type === 'map').map((e) => e.id)));
  return report;
}

function rotateAbout(ctx, b, deg) {
  const cx = b.x + b.w / 2;
  const cy = b.y + b.h / 2;
  ctx.translate(cx, cy);
  ctx.rotate(deg * RAD);
  ctx.translate(-cx, -cy);
}

function shadowOn(ctx, on, k = 1) {
  if (!on) return;
  ctx.shadowColor = 'rgba(0,0,0,0.55)';
  ctx.shadowBlur = 16 * k;
  ctx.shadowOffsetY = 4 * k;
}

// { type: 'gradient', angle (degrees, 0 = left to right), stops: [[0, '#000'], [1, '#fff']] }
function gradientOf(ctx, b, g) {
  const a = (g.angle || 0) * RAD;
  const cx = b.x + b.w / 2;
  const cy = b.y + b.h / 2;
  const r = (Math.abs(Math.cos(a)) * b.w + Math.abs(Math.sin(a)) * b.h) / 2;
  const lg = ctx.createLinearGradient(cx - Math.cos(a) * r, cy - Math.sin(a) * r, cx + Math.cos(a) * r, cy + Math.sin(a) * r);
  for (const [at, color] of g.stops || [[0, '#0b1220'], [1, '#1e293b']]) lg.addColorStop(Math.max(0, Math.min(1, at)), color);
  return lg;
}

// The boxes (drawing units) of the words, panels and shades drawn over a map: visible elements after
// it in the drawing order whose boxes meet it. A map's city and state names aren't drawn under them.
const WORD_TYPES = new Set(['text', 'credit', 'validity', 'designation', 'legend', 'value', 'table']);
function wordsOver(rc, mapEl, b) {
  const els = rc.doc?.elements || [];
  const i = els.findIndex((e) => e.id === mapEl.id);
  if (i < 0 || !rc.posed) return [];
  const out = [];
  for (const e of els.slice(i + 1)) {
    if (e.hidden || (e.opacity ?? 1) < 0.35 || !(WORD_TYPES.has(e.type) || veils(e))) continue;
    const o = rc.posed.get(e.id)?.box;
    if (!o || !(o.x < b.x + b.w && b.x < o.x + o.w && o.y < b.y + b.h && b.y < o.y + o.h)) continue;
    if (veils(e) && o.w * o.h >= 0.85 * b.w * b.h) continue; // (a tint over the whole map)
    const v = veils(e) && !WORD_TYPES.has(e.type) ? veilBox(e, o) : o;
    if (v) out.push(v);
  }
  return out;
}

function drawElement(rc, el, b, report, used) {
  const { ctx, resources: R } = rc;
  const st = el.style || {};
  const k = rc.k || 1;
  const sk = rc.frameK || 1;
  switch (el.type) {
    case 'template':
      R.template?.(ctx, el, rc);
      return;
    case 'rect': {
      const r = Math.max(0, Math.min((st.radius || 0) * k, Math.abs(b.w) / 2, Math.abs(b.h) / 2));
      ctx.save();
      shadowOn(ctx, st.shadow, sk);
      ctx.beginPath();
      ctx.roundRect(b.x, b.y, b.w, b.h, r);
      if (st.gradient || st.fill) {
        ctx.fillStyle = st.gradient ? gradientOf(ctx, b, st.gradient) : st.fill;
        ctx.fill();
      }
      ctx.restore();
      if (st.stroke && st.strokeW) {
        ctx.beginPath();
        ctx.roundRect(b.x, b.y, b.w, b.h, r);
        ctx.strokeStyle = st.stroke;
        ctx.lineWidth = st.strokeW * k;
        ctx.stroke();
      }
      return;
    }
    case 'ellipse': {
      ctx.save();
      shadowOn(ctx, st.shadow, sk); // on the fill and the outline
      ctx.beginPath();
      ctx.ellipse(b.x + b.w / 2, b.y + b.h / 2, Math.abs(b.w / 2), Math.abs(b.h / 2), 0, 0, Math.PI * 2);
      if (st.gradient || st.fill) {
        ctx.fillStyle = st.gradient ? gradientOf(ctx, b, st.gradient) : st.fill;
        ctx.fill();
      }
      if (st.stroke && st.strokeW) {
        ctx.strokeStyle = st.stroke;
        ctx.lineWidth = st.strokeW * k;
        ctx.stroke();
      }
      ctx.restore();
      return;
    }
    case 'line': {
      const pts = (el.points || [[0, 0], [1, 0]]).map(([u, v]) => [b.x + u * b.w, b.y + v * b.h]);
      ctx.save();
      shadowOn(ctx, st.shadow, sk);
      drawLine(ctx, pts, { ...st, strokeW: (st.strokeW || 8) * k });
      ctx.restore();
      return;
    }
    case 'image': {
      const img = R.images?.(el.asset);
      if (!img) {
        report.missing.push({ id: el.id, what: 'image' });
        if (rc.mode === 'preview') placeholder(ctx, b);
        return;
      }
      drawPicture(ctx, img, img.naturalWidth || img.width, img.naturalHeight || img.height, b, { ...st, radius: (st.radius || 0) * k, strokeW: (st.strokeW || 0) * k }, sk);
      return;
    }
    case 'clip': {
      const v = R.videos?.(el.asset);
      const r = (st.radius ?? 18) * k;
      ctx.save();
      shadowOn(ctx, st.shadow, sk);
      ctx.beginPath();
      ctx.roundRect(b.x, b.y, b.w, b.h, r);
      ctx.fillStyle = '#000';
      ctx.fill();
      ctx.restore();
      if (v && v.readyState >= 2 && v.videoWidth) drawPicture(ctx, v, v.videoWidth, v.videoHeight, b, { ...st, radius: r, stroke: null, shadow: false });
      else report.missing.push({ id: el.id, what: 'video' });
      if (st.stroke && st.strokeW) {
        ctx.beginPath();
        ctx.roundRect(b.x, b.y, b.w, b.h, r);
        ctx.strokeStyle = st.stroke;
        ctx.lineWidth = st.strokeW * k;
        ctx.stroke();
      }
      return;
    }
    case 'callout': {
      // The pointer: to its place, through its map's view in this shape (only while that place is on the map).
      const mapEl = rc.doc?.elements.find((e) => e.id === el.map && e.type === 'map');
      if (mapEl) {
        const pm = rc.posed?.get(mapEl.id);
        const mb = pm?.box || boxIn(rc.doc, mapEl, rc.format);
        const view = pm?.view || rc.doc.variants?.[rc.format]?.views?.[mapEl.id] || mapEl.map.view;
        const [tx, ty] = lonLatToFrame(el.at, camForBox(view, mb, 1), mb);
        if (tx >= mb.x && tx <= mb.x + mb.w && ty >= mb.y && ty <= mb.y + mb.h) {
          const ex = Math.max(b.x, Math.min(tx, b.x + b.w));
          const ey = Math.max(b.y, Math.min(ty, b.y + b.h));
          if (Math.hypot(tx - ex, ty - ey) > 24 * k) {
            ctx.save();
            ctx.lineCap = 'round';
            ctx.strokeStyle = 'rgba(0,0,0,0.55)';
            ctx.lineWidth = 8 * k;
            ctx.beginPath();
            ctx.moveTo(ex, ey);
            ctx.lineTo(tx, ty);
            ctx.stroke();
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 4 * k;
            ctx.stroke();
            ctx.beginPath();
            ctx.arc(tx, ty, 11 * k, 0, Math.PI * 2);
            ctx.fillStyle = st.accent || '#ffffff';
            ctx.fill();
            ctx.lineWidth = 4 * k;
            ctx.strokeStyle = '#ffffff';
            ctx.stroke();
            ctx.restore();
          }
        }
      }
      ctx.save();
      shadowOn(ctx, st.shadow, sk);
      ctx.beginPath();
      ctx.roundRect(b.x, b.y, b.w, b.h, (st.radius ?? 12) * k);
      ctx.fillStyle = st.fill || 'rgba(8,12,22,0.9)';
      ctx.fill();
      ctx.restore();
      ctx.beginPath();
      ctx.roundRect(b.x, b.y, 10 * k, b.h, [(st.radius ?? 12) * k, 0, 0, (st.radius ?? 12) * k]);
      ctx.fillStyle = st.accent || '#38bdf8';
      ctx.fill();
      const out = drawText(ctx, String(el.text || ''), { x: b.x + 22 * k, y: b.y, w: b.w - 22 * k, h: b.h }, { size: st.size || 34, weight: st.weight || 800, color: st.color || '#ffffff', align: 'left', valign: 'middle', lineHeight: 1.24, padding: 10, fit: 'shrink', font: st.font }, R.fontFamily, k, sk);
      if (out.overflow) report.overflow.push({ id: el.id, lines: out.lines });
      if (out.cut) report.clipped.push({ id: el.id });
      // The size the words were drawn at (after shrinking to fit), in the composition's units:
      // what a reader sees, for checks that a style's size alone can't answer.
      report.drawn.push({ id: el.id, size: out.size / (k || 1), lines: out.lines.length, text: out.lines, widths: (out.widths || []).map((w) => w / (k || 1)), box: { w: b.w / (k || 1), h: b.h / (k || 1) } });
      return;
    }
    case 'map': {
      used.add(el.id);
      // A shape can have its own view of a map (a customized layout's: the template frames each shape).
      const v = !el.keyedView && rc.doc?.variants?.[rc.format]?.views?.[el.id];
      // Words laid over this map (drawn after it): its place names keep out from under them.
      rc.keepOut = wordsOver(rc, el, b);
      R.maps?.draw(ctx, v ? { ...el, map: { ...el.map, view: v } } : el, b, rc);
      rc.keepOut = null;
      return;
    }
    case 'table': {
      const t = R.table?.(el);
      drawTable(ctx, el, b, t, st, R.fontFamily, k, sk, rc.mode);
      return;
    }
    case 'replay':
      // An Outbreak Replay's timeline or legend (drawn by the replay; nothing without one).
      if (!R.replay?.(ctx, el, b, rc)) report.missing.push({ id: el.id, what: 'replay' });
      return;
    case 'chart':
    case 'statmap':
    case 'stat': {
      const s = R.stat?.(el) || { status: 'unavailable', why: 'No statistics here.' };
      if (s.status !== 'ready') report.missing.push({ id: el.id, what: 'statistic' });
      drawStatElement(ctx, el, b, s, statEnv(rc, el));
      return;
    }
    case 'legend':
      // A statistics map's legend: its classes and statuses, from its map's values.
      if (el.source?.stat) {
        const mapEl = rc.doc?.elements.find((e) => e.id === el.source.map && e.type === 'statmap');
        drawStatLegend(ctx, el, b, mapEl, (mapEl && R.stat?.(mapEl)) || { status: 'loading' }, statEnv(rc, el));
        return;
      }
      // A legend bound to data draws itself (a forecast's categories and fronts); otherwise as text.
      // (It may say what didn't fit or hasn't loaded: { overflow, missing }.)
      {
        const lg = R.legend?.(ctx, el, b, rc);
        if (lg) {
          if (lg.overflow) report.overflow.push({ id: el.id, lines: [] });
          if (lg.missing) report.missing.push({ id: el.id, what: lg.missing });
          return;
        }
      }
    // falls through
    case 'value':
    case 'text':
    case 'credit':
    case 'validity':
    case 'designation':
    case 'legend': {
      // Text bound to a source (a forecast's own title, say) shows the source's words.
      const words = el.type === 'text' && !el.source ? el.text : R.text?.(el) ?? el.text ?? '';
      if (words == null || words === '') return;
      // (Forecast times run "Issued … · Valid …": when they wrap, they break at the dot first.)
      // A clock time stays whole ("4:45 AM CST"): no-break spaces inside it.
      const said = el.type === 'validity' ? String(words).replace(/(\d) (AM|PM)\b/g, '$1\u00a0$2').replace(/\b(AM|PM) ([A-Z]{2,5})\b/g, '$1\u00a0$2').replace(/\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun), ([A-Z][a-z]{2}) (\d{1,2})\b/g, '$1,\u00a0$2\u00a0$3') : String(words);
      const out = drawText(ctx, said, b, el.type === 'validity' ? { breakAt: ' · ', ...st } : st, R.fontFamily, k, sk);
      if (out.overflow) report.overflow.push({ id: el.id, lines: out.lines });
      if (out.cut) report.clipped.push({ id: el.id });
      // The size the words were drawn at (after shrinking to fit), in the composition's units:
      // what a reader sees, for checks that a style's size alone can't answer.
      report.drawn.push({ id: el.id, size: out.size / (k || 1), lines: out.lines.length, text: out.lines, widths: (out.widths || []).map((w) => w / (k || 1)), box: { w: b.w / (k || 1), h: b.h / (k || 1) } });
      return;
    }
    default:
  }
}

// What the statistics drawing needs from this draw.
function statEnv(rc, el) {
  const R = rc.resources;
  return { k: rc.k || 1, sk: rc.frameK || 1, mode: rc.mode, fontFamily: R.fontFamily, reveal: rc.posed?.get(el.id)?.p.reveal ?? 1, geo: R.statGeo?.(el) || null, details: R.statDetails || null };
}

function placeholder(ctx, b) {
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.4)';
  ctx.setLineDash([10, 8]);
  ctx.lineWidth = 2;
  ctx.strokeRect(b.x, b.y, b.w, b.h);
  ctx.restore();
}

// A picture (image or video frame) in a box. fit: cover (crop to fill, around
// focus), contain (whole, letterboxed), fill (stretched to the box).
function drawPicture(ctx, src, sw, sh, b, st, sk = 1) {
  if (!sw || !sh) return;
  if ((st.fit || 'cover') === 'fill' && !st.radius) {
    // Stretched to its box with square corners: the picture casts its own shadow.
    ctx.save();
    shadowOn(ctx, st.shadow, sk);
    ctx.drawImage(src, b.x, b.y, b.w, b.h);
    ctx.restore();
    if (st.stroke && st.strokeW) {
      ctx.strokeStyle = st.stroke;
      ctx.lineWidth = st.strokeW;
      ctx.strokeRect(b.x, b.y, b.w, b.h);
    }
    return;
  }
  ctx.save();
  shadowOn(ctx, st.shadow, sk);
  ctx.beginPath();
  ctx.roundRect(b.x, b.y, b.w, b.h, st.radius || 0);
  if (st.shadow) {
    ctx.fillStyle = 'rgba(0,0,0,0.01)';
    ctx.fill(); // the shadow's shape
  }
  ctx.restore();
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(b.x, b.y, b.w, b.h, st.radius || 0);
  ctx.clip();
  const fit = st.fit || 'cover';
  if (fit === 'fill') ctx.drawImage(src, b.x, b.y, b.w, b.h);
  else {
    const s = fit === 'contain' ? Math.min(b.w / sw, b.h / sh) : Math.max(b.w / sw, b.h / sh);
    const [fx, fy] = st.focus || [0.5, 0.5];
    const dw = sw * s;
    const dh = sh * s;
    const dx = fit === 'contain' ? b.x + (b.w - dw) / 2 : b.x + (b.w - dw) * fx;
    const dy = fit === 'contain' ? b.y + (b.h - dh) / 2 : b.y + (b.h - dh) * fy;
    ctx.drawImage(src, dx, dy, dw, dh);
  }
  ctx.restore();
  if (st.stroke && st.strokeW) {
    ctx.beginPath();
    ctx.roundRect(b.x, b.y, b.w, b.h, st.radius || 0);
    ctx.strokeStyle = st.stroke;
    ctx.lineWidth = st.strokeW;
    ctx.stroke();
  }
}

function drawLine(ctx, pts, st) {
  const lw = st.strokeW || 8;
  ctx.strokeStyle = st.stroke || '#ffffff';
  ctx.fillStyle = st.stroke || '#ffffff';
  ctx.lineWidth = lw;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (st.dash) ctx.setLineDash(st.dash.map((d) => d * lw));
  const head = Math.max(18, lw * 2.6);
  const ends = { head: st.head === 'arrow', tail: st.tail === 'arrow' };
  // The line stops short of an arrowhead so the point stays sharp.
  const trimmed = pts.map((p) => p.slice());
  const pull = (i, j) => {
    const [x1, y1] = pts[j];
    const [x2, y2] = pts[i];
    const a = Math.atan2(y2 - y1, x2 - x1);
    trimmed[i] = [x2 - Math.cos(a) * head * 0.85, y2 - Math.sin(a) * head * 0.85];
  };
  if (ends.head && pts.length > 1) pull(pts.length - 1, pts.length - 2);
  if (ends.tail && pts.length > 1) pull(0, 1);
  ctx.beginPath();
  trimmed.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.stroke();
  ctx.setLineDash([]);
  const arrow = (i, j) => {
    const [x1, y1] = pts[j];
    const [x2, y2] = pts[i];
    const a = Math.atan2(y2 - y1, x2 - x1);
    ctx.beginPath();
    ctx.moveTo(x2, y2);
    ctx.lineTo(x2 - Math.cos(a - 0.45) * head, y2 - Math.sin(a - 0.45) * head);
    ctx.lineTo(x2 - Math.cos(a + 0.45) * head, y2 - Math.sin(a + 0.45) * head);
    ctx.closePath();
    ctx.fill();
  };
  if (ends.head && pts.length > 1) arrow(pts.length - 1, pts.length - 2);
  if (ends.tail && pts.length > 1) arrow(0, 1);
}

const casing = (t, c) => (c === 'upper' ? t.toUpperCase() : c === 'lower' ? t.toLowerCase() : c === 'title' ? t.replace(/\b\p{L}/gu, (m) => m.toUpperCase()) : t);

// Lines of text that fit width maxW (words kept whole; a word longer than the line is broken).
export function wrapLines(ctx, text, maxW) {
  const out = [];
  for (const para of String(text).split('\n')) {
    let line = '';
    for (const word of para.split(/[^\S\u00a0]+/).filter(Boolean)) { // (a no-break space joins)
      const next = line ? `${line} ${word}` : word;
      if (ctx.measureText(next).width <= maxW || !line) {
        if (!line && ctx.measureText(word).width > maxW) {
          // A single word wider than the box: broken where it must be.
          let part = '';
          for (const ch of word) {
            if (ctx.measureText(part + ch).width > maxW && part) {
              out.push(part);
              part = ch;
            } else part += ch;
          }
          line = part;
        } else line = next;
      } else {
        out.push(line);
        line = word;
      }
    }
    out.push(line);
  }
  return out;
}

// Text in its box. fit: wrap (lines wrap; text that runs past the box is
// still drawn and reported), shrink (the size comes down until it fits, to
// half at most, then as wrap), none (one line per paragraph, reported if wider).
// Nothing is ever dropped from the box; letters past the edge of the image
// are, though (the canvas ends there): `cut` says so, measured from the
// letters' own ink through the canvas's transform (rotation, groups, the
// shape's scale). -> { lines, size, overflow, cut }
// k: this shape's scale against the composition's own (sizes follow it);
// sk: the frame's width against 1080 (shadows, and the inset of text from
// older projects' layers, follow it).
// Lines for words in a width; with breakAt (a separator such as " · "), words too long for one line
// break at the separator first, so a phrase like "4:45 AM" isn't split across lines.
function wrapAt(ctx, words, maxW, breakAt) {
  if (!breakAt || !words.includes(breakAt) || ctx.measureText(words).width <= maxW) return wrapLines(ctx, words, maxW);
  const parts = words.split(breakAt);
  return parts.flatMap((p) => wrapLines(ctx, p, maxW)); // (the line break stands for the dot)
}

export function drawText(ctx, text, b, st0, fontFamily, k = 1, sk = 1) {
  const st = k === 1 ? st0 : { ...st0, size: (st0.size || 48) * k, padding: (st0.padding ?? 0) * k, radius: (st0.radius || 0) * k, strokeW: (st0.strokeW || 0) * k, letterSpacing: (st0.letterSpacing || 0) * k, hug: (st0.hug || 0) * k };
  const family = fontFamily?.(st.font) || FONT;
  if (st.legacyText) return drawLegacyText(ctx, text, b, st, family, sk);
  const pad = st.padding ?? 0;
  // hug: a badge's fill and border fit its words (this much room either side), not the whole box:
  // words whose length varies (a designation with your name) keep a snug pill.
  const hug = st.hug > 0 && (st.fill || (st.border && st.borderW)) ? st.hug : 0;
  const maxW = Math.max(1, b.w - pad * 2 - hug * 2);
  const maxH = Math.max(1, b.h - pad * 2);
  const words = casing(text, st.case);
  let size = st.size || 48;
  const lh = st.lineHeight || 1.15;
  const setFont = (px) => {
    ctx.font = `${st.weight || 700} ${Math.round(px)}px ${family}`;
    if ('letterSpacing' in ctx) ctx.letterSpacing = `${st.letterSpacing || 0}px`;
  };
  let lines;
  for (;;) {
    setFont(size);
    lines = st.fit === 'none' ? words.split('\n') : wrapAt(ctx, words, maxW, st.breakAt);
    const tall = lines.length * size * lh;
    const wide = Math.max(...lines.map((l) => ctx.measureText(l).width));
    // noBreak (set by Remix): a word wider than the box shrinks rather than breaking mid-word (to a third).
    const broke = st.noBreak && words.split(/\s+/).some((w) => ctx.measureText(w).width > maxW);
    if (st.fit !== 'shrink' || (tall <= maxH && wide <= maxW && !broke) || size <= (st.size || 48) / (st.noBreak ? 3 : 2)) break;
    size *= 0.94;
  }
  const tall = lines.length * size * lh;
  const wide = Math.max(...lines.map((l) => ctx.measureText(l).width));
  const overflow = tall > maxH + 0.5 || wide > maxW + 0.5;
  const hw = Math.min(b.w, wide + pad * 2 + hug * 2);
  const pill = hug ? { x: st.align === 'left' ? b.x : st.align === 'right' ? b.x + b.w - hw : b.x + (b.w - hw) / 2, y: b.y, w: hw, h: b.h } : b;
  if (st.fill) {
    ctx.save();
    shadowOn(ctx, st.shadow, sk);
    ctx.beginPath();
    ctx.roundRect(pill.x, pill.y, pill.w, pill.h, st.radius || 0);
    ctx.fillStyle = st.fill;
    ctx.fill();
    ctx.restore();
  }
  // A border around the text's box (a badge or a pill).
  if (st.border && st.borderW) {
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(pill.x, pill.y, pill.w, pill.h, st.radius || 0);
    ctx.strokeStyle = st.border;
    ctx.lineWidth = st.borderW * k;
    ctx.stroke();
    ctx.restore();
  }
  ctx.save();
  if (!st.fill) shadowOn(ctx, st.shadow, sk);
  ctx.textAlign = st.align === 'left' ? 'left' : st.align === 'right' ? 'right' : 'center';
  ctx.textBaseline = 'middle';
  const x = st.align === 'left' ? b.x + pad + hug : st.align === 'right' ? b.x + b.w - pad - hug : b.x + b.w / 2;
  const top = st.valign === 'top' ? b.y + pad : st.valign === 'bottom' ? b.y + b.h - pad - tall : b.y + b.h / 2 - tall / 2;
  const m = ctx.getTransform();
  const W = ctx.canvas.width;
  const H = ctx.canvas.height;
  let cut = false;
  const widths = [];
  lines.forEach((line, i) => {
    const y = top + (i + 0.5) * size * lh;
    widths.push(ctx.measureText(line).width);
    if (!cut && line.trim()) {
      const t = ctx.measureText(line);
      const sw = st.stroke && st.strokeW ? st.strokeW : 0;
      const [l, r, u, d] = [x - t.actualBoundingBoxLeft - sw, x + t.actualBoundingBoxRight + sw, y - t.actualBoundingBoxAscent - sw, y + t.actualBoundingBoxDescent + sw];
      for (const [px, py] of [[l, u], [r, u], [l, d], [r, d]]) {
        const X = m.a * px + m.c * py + m.e;
        const Y = m.b * px + m.d * py + m.f;
        if (X < -1 || Y < -1 || X > W + 1 || Y > H + 1) cut = true;
      }
    }
    if (st.stroke && st.strokeW) {
      ctx.lineJoin = 'round';
      ctx.strokeStyle = st.stroke;
      ctx.lineWidth = st.strokeW * 2;
      ctx.strokeText(line, x, y);
    }
    ctx.fillStyle = st.color || '#ffffff';
    ctx.fillText(line, x, y);
  });
  if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
  ctx.restore();
  return { lines, size, overflow, cut, widths };
}

// A table of rows from a product: a header line, then one row per item
// (name on the left, value on the right). t: { rows, label } | { unavailable }.
function drawTable(ctx, el, b, t, st0, fontFamily, k, sk, mode) {
  const st = { ...st0, size: (st0.size || 34) * k, padding: (st0.padding ?? 18) * k, radius: (st0.radius || 0) * k };
  const family = fontFamily?.(st.font) || FONT;
  ctx.save();
  if (st.fill) {
    shadowOn(ctx, st.shadow, sk);
    ctx.beginPath();
    ctx.roundRect(b.x, b.y, b.w, b.h, st.radius);
    ctx.fillStyle = st.fill;
    ctx.fill();
    ctx.shadowColor = 'transparent';
  }
  ctx.textBaseline = 'middle';
  if (!t?.rows) {
    // Loading or unavailable: said in the preview (an export can't happen in this state).
    if (mode === 'preview') {
      ctx.fillStyle = 'rgba(251,191,36,0.95)';
      ctx.font = `600 ${Math.round(st.size * 0.7)}px ${family}`;
      ctx.textAlign = 'center';
      ctx.fillText(t?.unavailable === 'Loading' ? 'Loading...' : `Unavailable: ${t?.unavailable || ''}`, b.x + b.w / 2, b.y + b.h / 2, b.w - 2 * st.padding);
    }
    ctx.restore();
    return;
  }
  const head = st.header !== false;
  const n = t.rows.length + (head ? 1 : 0);
  const rowH = (b.h - st.padding * 2) / n;
  const size = Math.min(st.size, rowH * 0.62);
  let y = b.y + st.padding;
  if (head) {
    ctx.font = `800 ${Math.round(size * 0.8)}px ${family}`;
    ctx.fillStyle = st.accent || '#38bdf8';
    ctx.textAlign = 'left';
    ctx.fillText(String(t.label || '').toUpperCase(), b.x + st.padding, y + rowH / 2, b.w - st.padding * 2);
    y += rowH;
  }
  t.rows.forEach((r, i) => {
    if (st.stripe && i % 2 === 0) {
      ctx.fillStyle = st.stripe;
      ctx.fillRect(b.x + st.padding / 2, y, b.w - st.padding, rowH);
    }
    ctx.font = `${st.weight || 700} ${Math.round(size)}px ${family}`;
    ctx.fillStyle = st.color || '#ffffff';
    ctx.textAlign = 'left';
    ctx.fillText(r.name, b.x + st.padding, y + rowH / 2, b.w * 0.68);
    ctx.font = `900 ${Math.round(size)}px ${family}`;
    ctx.fillStyle = st.accent || '#38bdf8';
    ctx.textAlign = 'right';
    ctx.fillText(r.text, b.x + b.w - st.padding, y + rowH / 2, b.w * 0.3);
    y += rowH;
  });
  ctx.restore();
}

// Text from an older project's layer, drawn exactly as layers were: one line
// per typed line (no wrapping), narrowed to fit the box's width, 18 px in from
// the side for left and right alignment (at 1080 wide), shadow on the box and
// the words. -> { lines, size, overflow: false } (nothing runs past: it's narrowed).
function drawLegacyText(ctx, text, b, st, family, sk) {
  const size = st.size || 64;
  const lines = String(text || '').split('\n');
  ctx.save();
  shadowOn(ctx, st.shadow, sk);
  if (st.fill) {
    ctx.beginPath();
    ctx.roundRect(b.x, b.y, b.w, b.h, st.radius || 0);
    ctx.fillStyle = st.fill;
    ctx.fill();
  }
  ctx.fillStyle = st.color || '#ffffff';
  ctx.font = `${st.weight || 800} ${Math.round(size)}px ${family}`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = st.align || 'center';
  const lh = size * 1.15;
  const tx = st.align === 'left' ? b.x + 18 * sk : st.align === 'right' ? b.x + b.w - 18 * sk : b.x + b.w / 2;
  lines.forEach((line, i) => ctx.fillText(line, tx, b.y + b.h / 2 + (i - (lines.length - 1) / 2) * lh, Math.max(20, b.w - 24 * sk)));
  ctx.restore();
  return { lines, size, overflow: false };
}

// Map panels: one isolated map renderer per panel (its own cached canvases),
// created when first drawn and let go when the panel goes, or when panels
// not drawn lately exceed the memory budget.
//
// createMapPanels({ states: () => world state outlines, data: (el) => { layers, radar, outlines, points, tags } | null,
//   accent, budget }) -> { ready(), draw(ctx, el, box, rc), sweep(usedIds, presentIds), bytes(), count(), dispose() }
// ready(): what labels need (city names); wait for it before an export.
export function createMapPanels({ states, data = () => null, accent = '#38bdf8', budget = MAP_PANEL_BUDGET }) {
  const panels = new Map(); // element id -> { key, draw, bytes }
  // backdrop: the panel's basemap, or what its data puts under it (a satellite picture).
  const keyOf = (el, backdrop) => `${backdrop}|${JSON.stringify(el.map.look || null)}|${el.map.labels !== false}|${!!el.map.roads}|${el.map.cityScale ?? 1}|${el.map.cityThin ?? 1}`;
  function rendererFor(el, box, backdrop, rc = null) {
    const key = keyOf(el, backdrop);
    let p = panels.get(el.id);
    if (p && p.key !== key) {
      drop(p);
      p = null;
    }
    if (!p) {
      const area = { ...box };
      const draw = createMapRenderer(states(), accent, backdrop, el.map.look || null, {
        area: () => area,
        layering: () => area.layering || null,
        keepOut: () => area.keepOut || [],
        labels: el.map.labels !== false,
        stateLabels: el.map.stateLabels !== false,
        roads: !!el.map.roads,
        // City names: their size and how sparse (1 and 1: as always).
        cityScale: el.map.cityScale ?? 1,
        cityThin: el.map.cityThin ?? 1,
      });
      p = { key, draw, area };
      panels.set(el.id, p);
    }
    panels.delete(el.id); // most recently used last
    panels.set(el.id, p);
    Object.assign(p.area, box);
    p.area.keepOut = rc?.keepOut || [];
    p.bytes = Math.trunc(box.w) * Math.trunc(box.h) * 4 * 3 + (p.off ? p.off.width * p.off.height * 4 : 0); // base, lines and imagery canvases (+ a fade's)
    return p;
  }
  const drop = (p) => {
    p.draw.dispose();
    if (p.off) p.off.width = p.off.height = 0;
  };
  return {
    ready: () => loadCities(),
    draw(ctx, el, box, rc) {
      const d = data(el, rc, box) || {};
      const p = rendererFor(el, box, d.backdrop || el.map.basemap || 'plain', rc);
      const cam = camForBox(d.view || el.map.view, box, 1); // (a replay's automatic camera gives its own view)
      // Layering (mapLayering.js): null for a map without it, drawn exactly as always.
      const R = resolveLayering(el.map.layering);
      p.area.layering = R;
      const radius = el.style?.radius || 0;
      const paint = (c) => {
        c.save();
        maskPath(c, box, R?.mask || 'rect', radius);
        c.clip();
        p.draw(c, cam, { layers: d.layers || [], radar: d.radar || null, dim: d.dim || 0, outlines: d.outlines || [], points: d.points || [], tags: d.tags || [], paths: d.paths || [], picks: d.picks || null });
        // What's drawn over the map itself (a forecast's lines, points and labels), clipped to the
        // panel (at the weather's layering opacity: never a color change).
        if (d.after && (!R || R.weather.show)) {
          if (R && R.weather.alpha < 1) c.globalAlpha = R.weather.alpha;
          d.after(c, cam, box);
        }
        c.restore();
      };
      if (needsOffscreen(R)) {
        // A fade cuts into the map itself, so the map is drawn off to the side (at the same pixel
        // size it would have here), faded there, then laid on the canvas: what's under it shows.
        const T = ctx.getTransform();
        const sx = Math.hypot(T.a, T.b) || 1;
        const sy = Math.hypot(T.c, T.d) || 1;
        const w = Math.max(1, Math.ceil(box.w * sx));
        const h = Math.max(1, Math.ceil(box.h * sy));
        p.off ||= document.createElement('canvas');
        if (p.off.width !== w || p.off.height !== h) {
          p.off.width = w;
          p.off.height = h;
        }
        const o = p.off.getContext('2d');
        o.setTransform(1, 0, 0, 1, 0, 0);
        o.clearRect(0, 0, w, h);
        o.setTransform(w / box.w, 0, 0, h / box.h, (-box.x * w) / box.w, (-box.y * h) / box.h);
        paint(o);
        fadeEdges(o, box, R.fade);
        ctx.drawImage(p.off, box.x, box.y, box.w, box.h);
      } else paint(ctx);
      if (el.style?.stroke && el.style?.strokeW) {
        maskPath(ctx, box, R?.mask || 'rect', radius);
        ctx.strokeStyle = el.style.stroke;
        ctx.lineWidth = el.style.strokeW;
        ctx.stroke();
      }
    },
    // After a frame: panels no longer in the document go now; panels not
    // drawn this frame (hidden, or not on at this moment) stay within the budget.
    // One createMapPanels per composition being drawn (the editor's, an export's).
    sweep(used, present = used) {
      for (const [id, p] of panels)
        if (!present.has(id)) {
          drop(p);
          panels.delete(id);
        }
      for (const id of overBudget([...panels], { keep: used, budget, sizeOf: (p) => p.bytes })) {
        drop(panels.get(id));
        panels.delete(id);
      }
    },
    bytes: () => [...panels.values()].reduce((n, p) => n + p.bytes, 0),
    count: () => panels.size,
    dispose() {
      for (const p of panels.values()) drop(p);
      panels.clear();
    },
  };
}
