// Drawing a custom forecast as a Studio graphic. It plugs into Studio like
// any graphic template ({ still, draw, cam, preload, fileBase }), so shapes,
// brand kits, your layers, saving and exporting all work the same way.
//
// Order, bottom to top: the map (imagery, counties, roads), official
// reference layers (when shown), your areas, state lines and place names,
// then your lines, fronts, arrows, points and labels; the legend; your
// layers (Studio); and last the designation, times and credit (overlay), so
// nothing can cover them.
//
// Areas: each paints over what's under it, so where areas overlap the
// higher category shows, exactly in its legend color (no muddy mixes).
//
// Every feature is stored in lon/lat and placed through the same camera as
// the map (projection.js), computed from the forecast's own framing (a
// lon/lat box) for whatever shape is being drawn.

import { hatchFor } from '../hatch';
import {
  W, MAP, HEAD_H, BELOW_Y, BELOW_H, S, createMapRenderer, worldStates, drawBackground, absolute, inColumn, toFrame,
  preloadBackdrop, loadCities, wrapText, BACKDROPS,
} from '../canvas';
import { lonLatToWorld, worldToFrame, camForBox } from '../projection.js';
import { worldGeom, isArea, catMap, areasInOrder } from './shapes.js';
import { rangeText, byOrder } from './categories.js';
import { issuedText, validText, timeOf, zoneAbbr } from './times.js';
import { designation, disclaimer } from './integrity.js';
import { drawFront, drawArrow, drawPoint, drawLine, haloText, frontSwatch, FRONT_STYLE, pill, arrowLabelSpot } from './symbols.js';
import { FRONT_NAMES } from './model.js';
import { roadsWanted } from '../roads';
import { satelliteBackdrop } from './references.js';

// Areas' geometry (world coordinates), drawing order and categories: shapes.js (no DOM).
export { worldGeom, isArea, catMap, areasInOrder };

// A number for an object, the same while it's the same object (cache keys).
const serials = new WeakMap();
let serial = 0;
const idOf = (o) => {
  if (!o || typeof o !== 'object') return 0;
  if (!serials.has(o)) serials.set(o, ++serial);
  return serials.get(o);
};

// ---------- styles

// An area's look: its category's when it has one (so changing the category
// changes every area in it), its own otherwise.
export function areaStyle(f, cats) {
  const p = f.properties;
  const c = p.category && cats.get(p.category);
  if (c) return { fill: c.color, fillOpacity: c.fillOpacity ?? 0.55, stroke: c.outline || c.color, strokeWidth: c.outlineWidth ?? 3, dash: p.dash || 'solid', cat: c };
  return { fill: p.fill || '#38bdf8', fillOpacity: p.fillOpacity ?? 0.4, stroke: p.stroke || p.fill || '#38bdf8', strokeWidth: p.strokeWidth ?? 3, dash: p.dash || 'solid', cat: null };
}

const DASH = { solid: [], dashed: [22, 14], dotted: [3, 12] };
function paintAreas(c, px, doc) {
  const cats = catMap(doc);
  const list = areasInOrder(doc);
  const trace = (f) => {
    c.beginPath();
    for (const rings of worldGeom(f).polys || [])
      for (const ring of rings) {
        ring.forEach((p, j) => {
          const [x, y] = px(p);
          if (j) c.lineTo(x, y);
          else c.moveTo(x, y);
        });
        c.closePath();
      }
  };
  // Fills: each area first clears what's under it, so the top one shows alone.
  for (const f of list) {
    const st = areaStyle(f, cats);
    trace(f);
    c.globalCompositeOperation = 'destination-out';
    c.globalAlpha = 1;
    c.fill('nonzero');
    c.globalCompositeOperation = 'source-over';
    c.globalAlpha = Math.max(0, Math.min(1, st.fillOpacity));
    c.fillStyle = st.fill;
    c.fill('nonzero');
  }
  c.globalAlpha = 1;
  // Outlines on top of every fill.
  c.lineJoin = 'round';
  for (const f of list) {
    const st = areaStyle(f, cats);
    if (!(st.strokeWidth > 0)) continue;
    trace(f);
    c.setLineDash((DASH[st.dash] || []).map((d) => d * Math.max(1, st.strokeWidth / 4)));
    c.strokeStyle = st.stroke;
    c.lineWidth = st.strokeWidth;
    c.stroke();
  }
  c.setLineDash([]);
}

// Lines, fronts, arrows, points and labels (frame pixels), over the map.
// look (a design's, on a composition's map): { font, label: { size, bg, color, border, borderW, weight, radius } }
// for the labels on arrows and lines. None: as always.
function drawMarks(ctx, doc, cam, M = MAP, look = null) {
  const cats = catMap(doc);
  const fp = (w) => worldToFrame(w, cam, M);
  const font = look?.font || S.body;
  const ls = look?.label?.side === 'away' ? { ...look.label, away: areasCenter(doc, fp) } : look?.label || null;
  for (const f of doc.features || []) {
    const p = f.properties;
    if (p.hidden || isArea(f)) continue;
    const g = worldGeom(f);
    if (p.role === 'line')
      for (const l of g.lines || []) {
        const pts = l.map(fp);
        if (p.front) drawFront(ctx, pts, p.front, { flip: !!p.flip, label: p.front === 'isobar' ? String(p.label ?? p.value ?? '') : '', color: p.front === 'isobar' ? p.stroke || null : null });
        else {
          const c = p.category && cats.get(p.category);
          drawLine(ctx, pts, { color: c ? c.color : p.stroke || '#ffffff', width: p.strokeWidth ?? 4, dash: p.dash || 'solid' });
          if (p.label) {
            const mid = pts[Math.floor(pts.length / 2)];
            pill(ctx, mid[0], mid[1], String(p.label), { size: ls?.size ? ls.size * (24 / 26) : 24, font, ...(ls?.bg ? { bg: ls.bg } : {}), ...(ls?.color ? { color: ls.color } : {}), border: ls?.border || null, borderW: ls?.borderW || 0, radius: ls?.radius || null });
          }
        }
      }
    else if (p.role === 'arrow') for (const l of g.lines || []) drawArrow(ctx, l.map(fp), { color: p.stroke || (p.kind === 'motion' ? '#f472b6' : '#ffffff'), width: p.strokeWidth ?? 10, label: p.label || '', font, labelStyle: ls });
    else if (p.role === 'point' && g.point) {
      const [x, y] = fp(g.point);
      const c = p.category && cats.get(p.category);
      drawPoint(ctx, x, y, p, { font, color: c ? c.color : null });
    } else if (p.role === 'text' && g.point) {
      const [x, y] = fp(g.point);
      const size = p.size || 40;
      if (p.bg) {
        ctx.save();
        ctx.font = `${p.weight || 800} ${size}px ${font}`;
        const lines = String(p.text || '').split('\n');
        const w = Math.max(...lines.map((l) => ctx.measureText(l).width)) + size * 0.9;
        const h = lines.length * size * 1.15 + size * 0.5;
        ctx.fillStyle = p.bg;
        ctx.beginPath();
        ctx.roundRect(x - w / 2, y - h / 2, w, h, 10);
        ctx.fill();
        ctx.restore();
      }
      haloText(ctx, x, y, p.text || '', { size, color: p.color || '#ffffff', weight: p.weight || 800, font, halo: p.halo !== false && !p.bg });
    }
  }
}

// ---------- for map panels in a composition (composition/render.js)
// A forecast's areas into a panel's cached layer, its lines, points and labels
// on top (box: the panel in canvas pixels), and its legend into any box.
export const paintForecastAreas = (c, px, doc) => paintAreas(c, px, doc);
export const drawForecastMarks = (ctx, doc, cam, box, look = null) => drawMarks(ctx, doc, cam, box, look);
// The middle of a forecast's areas (their bounds), in frame pixels; null with none.
function areasCenter(doc, fp) {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const f of areasInOrder(doc))
    for (const rings of worldGeom(f).polys || [])
      for (const [x, y] of rings[0] || []) {
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y);
      }
  return Number.isFinite(x0) ? fp([(x0 + x1) / 2, (y0 + y1) / 2]) : null;
}
// The canvas boxes ({ x, y, w, h }) a forecast's own marks take on a map (its arrows, their labels,
// lines' labels and points): place names drawn under them keep out. Same look as drawMarks.
export function marksKeepOut(ctx, doc, cam, M, look = null) {
  const fp = (w) => worldToFrame(w, cam, M);
  const font = look?.font || S.body;
  const size = look?.label?.size || 26;
  const out = [];
  const along = (pts, r) => {
    for (let i = 1; i < pts.length; i++) {
      const [x0, y0] = pts[i - 1];
      const [x1, y1] = pts[i];
      const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / r));
      for (let j = 0; j <= n; j++) {
        const x = x0 + ((x1 - x0) * j) / n;
        const y = y0 + ((y1 - y0) * j) / n;
        out.push({ x: x - r, y: y - r, w: r * 2, h: r * 2 });
      }
    }
  };
  for (const f of doc.features || []) {
    const p = f.properties;
    if (p.hidden || isArea(f)) continue;
    const g = worldGeom(f);
    if (p.role === 'arrow')
      for (const l of g.lines || []) {
        const pts = l.map(fp);
        const width = p.strokeWidth ?? 10;
        along(pts, Math.max(14, width * 1.4));
        const s = arrowLabelSpot(ctx, pts, p.label || '', { width, font, size, weight: look?.label?.weight || 800, away: look?.label?.side === 'away' ? areasCenter(doc, fp) : null });
        if (s) out.push({ x: s.x - s.w / 2, y: s.y - s.h / 2, w: s.w, h: s.h });
      }
    else if ((p.role === 'point' || p.role === 'text') && g.point) {
      const [x, y] = fp(g.point);
      out.push({ x: x - 30, y: y - 30, w: 60, h: 60 });
    }
  }
  return out;
}
// A design's own choices for this legend (none: as the forecast sets them; the forecast is
// never changed): order 'desc' (most severe first), heading (its own words; '' none), swatch.
// layout 'columns': one column a category, side by side, see drawLegendColumns.
export function legendFor(doc, { order = null, heading, swatch } = {}) {
  const L = { ...(doc.legend || {}) };
  if (heading !== undefined && heading !== null) L.heading = heading;
  if (swatch) L.swatch = swatch;
  return { ...doc, legend: L, legendDesc: order === 'desc' };
}
export function drawForecastLegend(ctx, doc0, box, { vertical = false, align = 'center', valign = 'middle', order = null, heading, swatch } = {}) {
  const doc = legendFor(doc0, { order, heading, swatch });
  const L = layoutLegend(ctx, doc, box, vertical);
  if (!L) return false;
  // (valign top: a design lines the key's heading up with what's beside it; middle as before.)
  L.draw(align === 'center' ? box.x + (box.w - L.w) / 2 : box.x, valign === 'top' ? box.y : box.y + Math.max(0, (box.h - L.h) / 2), align);
  return true;
}
export const hasLegend = (doc) => doc?.legend?.show !== false && legendItems(doc).length > 0;

// ---------- legend

// What the legend lists: the categories on the map (and, if asked, the
// unused ones), then the fronts and other analysis lines drawn.
export function legendItems(doc) {
  const shown = (doc.features || []).filter((f) => !f.properties.hidden);
  const used = new Set(shown.map((f) => f.properties.category).filter(Boolean));
  const hidden = new Set(doc.legend?.hidden || []);
  const items = byOrder(doc.categories || [])
    .filter((c) => used.has(c.id) || (doc.legend?.showUnused && !hidden.has(c.id)))
    .filter((c) => used.has(c.id) || !hidden.has(c.id))
    .map((c) => ({ kind: 'cat', id: c.id, label: c.label, sub: doc.legend?.showRanges ? rangeText(c) : '', color: c.color, fillOpacity: c.fillOpacity ?? 0.55, outline: c.outline || c.color, line: shown.some((f) => f.properties.category === c.id && f.properties.role === 'line') && !shown.some((f) => f.properties.category === c.id && isArea(f)) }));
  const fronts = [...new Set(shown.filter((f) => f.properties.role === 'line' && f.properties.front).map((f) => f.properties.front))];
  if (doc.legendDesc) items.reverse();
  for (const t of Object.keys(FRONT_STYLE)) if (fronts.includes(t)) items.push({ kind: 'front', id: t, label: FRONT_NAMES[t] });
  return items;
}

// The legend as columns: each category a column of equal width, side by side across the box, in
// the order given; on top its bar (the category's color as its areas show it: the same opacity
// over the same base as the swatches), then its name, then (places: Map(categoryId -> [words]))
// the places in its areas, one a line. Fronts get their own symbol in place of a bar. Sizes are
// canvas pixels: { label, place, head } (head: the heading's, when there is one), gap between
// columns, bar: 'graded' (taller for higher categories) | 'even' | 'none', barH (the tallest).
// Colors from the drawing style (S.text, S.muted) unless given ({ text, muted, place }).
// -> { ok, overflow } (overflow: something didn't fit its column or the box; it's still drawn).
export function drawLegendColumns(ctx, doc0, box, { order = 'desc', heading, places = null, sizes = {}, gap = 24, bar = 'graded', barH = 14, colors = {}, font = null, align = 'left', opacityOf = null } = {}) {
  const doc = legendFor(doc0, { order, heading });
  const items = legendItems(doc);
  if (doc.legend?.show === false || !items.length) return { ok: false, overflow: false };
  const family = font || (doc.legend?.font === 'head' ? S.head : S.body);
  const fs = sizes.label || 24;
  const ps = sizes.place || Math.round(fs * 0.88);
  const hs = sizes.head || Math.round(fs * 0.66);
  const text = colors.text || S.text;
  const muted = colors.muted || S.muted;
  const place = colors.place || text;
  const head = legendHeading(doc);
  let overflow = false;
  ctx.save();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  let y = box.y;
  if (head) {
    ctx.font = `700 ${hs}px ${family}`;
    if ('letterSpacing' in ctx) ctx.letterSpacing = `${(hs * 0.2).toFixed(1)}px`;
    ctx.fillStyle = muted;
    ctx.fillText(head.toUpperCase(), box.x, y + hs);
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
    y += Math.round(hs * 2.1);
  }
  const n = items.length;
  const colW = (box.w - gap * (n - 1)) / n;
  const cats = items.filter((it) => it.kind === 'cat');
  const rank = new Map(byOrder(cats.map((c) => doc.categories.find((x) => x.id === c.id)).filter(Boolean)).map((c, i) => [c.id, i]));
  let bottom = y;
  items.forEach((it, i) => {
    const x = box.x + i * (colW + gap);
    let cy = y;
    if (bar !== 'none') {
      const h = it.kind === 'front' ? barH : bar === 'graded' && cats.length > 1 ? Math.round(barH * (0.4 + (0.6 * (rank.get(it.id) ?? 0)) / (cats.length - 1))) : barH;
      if (it.kind === 'front') frontSwatch(ctx, x, cy + barH / 2, Math.min(colW, barH * 4), it.id);
      else {
        // Bars sit on one baseline, so the step up reads as rising severity.
        ctx.fillStyle = '#3a4352';
        ctx.fillRect(x, cy + barH - h, colW, h);
        ctx.globalAlpha = Math.max(0.35, Math.min(1, opacityOf ? opacityOf(it) : it.fillOpacity));
        ctx.fillStyle = it.color;
        ctx.fillRect(x, cy + barH - h, colW, h);
        ctx.globalAlpha = 1;
      }
      cy += barH + Math.round(fs * 0.85);
    }
    // The name: up to two lines in the column (a word longer than the column is drawn and counted as overflow).
    ctx.font = `700 ${fs}px ${family}`;
    ctx.fillStyle = text;
    const lines = wrapIn(ctx, it.label, colW);
    if (lines.length > 2) overflow = true;
    for (const l of lines.slice(0, 2)) {
      if (ctx.measureText(l).width > colW + 0.5) overflow = true;
      cy += fs;
      ctx.fillText(l, align === 'center' ? x + (colW - ctx.measureText(l).width) / 2 : x, cy);
      cy += Math.round(fs * 0.2);
    }
    const list = (it.kind === 'cat' && places?.get(it.id)) || [];
    if (list.length) {
      cy += Math.round(ps * 0.45);
      ctx.font = `500 ${ps}px ${family}`;
      ctx.fillStyle = place;
      for (const p of list) {
        cy += ps;
        const w = ctx.measureText(p).width;
        if (w > colW + 0.5) overflow = true;
        ctx.fillText(p, align === 'center' ? x + (colW - w) / 2 : x, cy);
        cy += Math.round(ps * 0.42);
      }
    }
    bottom = Math.max(bottom, cy);
  });
  ctx.restore();
  if (bottom > box.y + box.h + 1) overflow = true;
  return { ok: true, overflow, h: bottom - box.y };
}
// The legend as rows: each category a row (most severe first by default): a color mark (tick:
// 'bar', longer for higher categories, or 'tick', a short bar), the name, and the places in its
// areas, beside the name (inline, from nameW) or under it. Hairlines between rows (rule: a color,
// or none). Sizes in canvas pixels; rowH each row's height. -> { ok, overflow, h }
export function drawLegendRows(ctx, doc0, box, { order = 'desc', heading, places = null, sizes = {}, rowH = 76, inline = true, nameW = 260, tick = 'bar', rule = 'rgba(148,170,205,0.18)', colors = {}, font = null, sep = '  ·  ' } = {}) {
  const doc = legendFor(doc0, { order, heading });
  const items = legendItems(doc);
  if (doc.legend?.show === false || !items.length) return { ok: false, overflow: false };
  const family = font || (doc.legend?.font === 'head' ? S.head : S.body);
  const fs = sizes.label || 24;
  const ps = sizes.place || Math.round(fs * 0.84);
  const hs = sizes.head || Math.round(fs * 0.64);
  const text = colors.text || S.text;
  const muted = colors.muted || S.muted;
  const place = colors.place || text;
  const head = legendHeading(doc);
  const cats = items.filter((it) => it.kind === 'cat');
  const rank = new Map(byOrder(cats.map((c) => doc.categories.find((x) => x.id === c.id)).filter(Boolean)).map((c, i) => [c.id, i]));
  let overflow = false;
  ctx.save();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  let y = box.y;
  if (head) {
    ctx.font = `600 ${hs}px ${family}`;
    if ('letterSpacing' in ctx) ctx.letterSpacing = `${(hs * 0.27).toFixed(1)}px`;
    ctx.fillStyle = muted;
    ctx.fillText(head.toUpperCase(), box.x, y + hs * 0.6);
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
    y += Math.round(hs * 2.2);
  }
  const markW = tick === 'bar' ? Math.max(24, fs * 2.6) : Math.max(4, fs * 0.22);
  const tx = box.x + (tick === 'bar' ? markW + fs * 0.9 : fs * 0.9);
  items.forEach((it, i) => {
    const ry = y + i * rowH;
    if (rule) {
      ctx.fillStyle = rule;
      ctx.fillRect(box.x, ry, box.w, 1);
    }
    const lineY = inline ? ry + rowH / 2 : ry + rowH * 0.36;
    if (it.kind === 'front') frontSwatch(ctx, box.x, lineY, Math.min(markW, fs * 2.4), it.id);
    else {
      const len = tick === 'bar' && cats.length > 1 ? Math.round(markW * (0.35 + (0.65 * (rank.get(it.id) ?? 0)) / (cats.length - 1))) : markW;
      const th = tick === 'bar' ? Math.max(6, fs * 0.42) : fs * 0.95;
      ctx.fillStyle = '#3a4352';
      ctx.fillRect(box.x, lineY - th / 2, len, th);
      ctx.globalAlpha = Math.max(0.35, Math.min(1, it.fillOpacity));
      ctx.fillStyle = it.color;
      ctx.fillRect(box.x, lineY - th / 2, len, th);
      ctx.globalAlpha = 1;
    }
    ctx.font = `700 ${fs}px ${family}`;
    ctx.fillStyle = text;
    ctx.fillText(it.label, tx, lineY + 1);
    const nw = ctx.measureText(it.label).width;
    const list = (it.kind === 'cat' && places?.get(it.id)) || [];
    if (inline && tx + nw > box.x + nameW - fs * 0.6) overflow = true;
    if (list.length) {
      ctx.font = `500 ${ps}px ${family}`;
      ctx.fillStyle = place;
      const words = list.join(sep);
      const px = inline ? box.x + nameW : tx;
      const py = inline ? lineY + 1 : ry + rowH * 0.36 + fs * 0.62 + ps * 0.62;
      if (px + ctx.measureText(words).width > box.x + box.w + 0.5) overflow = true;
      ctx.fillText(words, px, py);
    }
  });
  if (rule) {
    ctx.fillStyle = rule;
    ctx.fillRect(box.x, y + items.length * rowH, box.w, 1);
  }
  ctx.restore();
  const h = y + items.length * rowH - box.y;
  if (h > box.h + 1) overflow = true;
  return { ok: true, overflow, h };
}
function wrapIn(ctx, words, w) {
  const out = [];
  let line = '';
  for (const word of String(words).split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(next).width > w) {
      out.push(line);
      line = word;
    } else line = next;
  }
  if (line) out.push(line);
  return out;
}
// "Storms arrive (CST)": time categories get the forecast's zone.
function legendHeading(doc) {
  const h = String(doc.legend?.heading || '').trim();
  const timed = (doc.categories || []).some((c) => c.units === 'time');
  const d = timeOf(doc.times, 'validFrom') || new Date();
  return timed && doc.times?.tz ? `${h}${h ? ' ' : ''}(${zoneAbbr(d, doc.times.tz)})` : h;
}

// Lays the legend out in box { x, y, w, h } at a scale that fits. -> { draw(), w, h } or null.
function layoutLegend(ctx, doc, box, vertical) {
  const items = legendItems(doc);
  const L = doc.legend || {};
  if (L.show === false || !items.length) return null;
  const heading = legendHeading(doc);
  const family = L.font === 'head' ? S.head : S.body;
  for (let s = (L.size || 1) * S.textScale; s > 0.45; s *= 0.92) {
    const fs = Math.round(26 * s);
    const hs = Math.round(21 * s);
    const sw = Math.round(30 * s);
    const rowH = Math.round(fs * 1.55);
    ctx.font = `700 ${fs}px ${family}`;
    const widths = items.map((it) => {
      ctx.font = `700 ${fs}px ${family}`;
      let w = sw + 12 + ctx.measureText(it.label).width;
      if (it.sub) {
        ctx.font = `500 ${Math.round(fs * 0.8)}px ${family}`;
        w += 10 + ctx.measureText(it.sub).width;
      }
      return Math.ceil(w);
    });
    const headH = heading ? Math.round(hs * 1.7) : 0;
    const gap = Math.round(30 * s);
    let rows;
    if (vertical) {
      const per = Math.max(1, Math.floor((box.h - headH) / rowH));
      const cols = [];
      for (let i = 0; i < items.length; i += per) cols.push(items.slice(i, i + per).map((it, j) => i + j));
      const colW = cols.map((c) => Math.max(...c.map((i) => widths[i])));
      const tw = colW.reduce((a, b) => a + b, 0) + gap * (cols.length - 1);
      if (tw > box.w && s > 0.5) continue;
      rows = { cols, colW, w: tw, h: headH + Math.min(items.length, per) * rowH };
    } else {
      const lines = [[]];
      let x = 0;
      items.forEach((it, i) => {
        if (x && x + widths[i] > box.w) {
          lines.push([]);
          x = 0;
        }
        lines[lines.length - 1].push(i);
        x += widths[i] + gap;
      });
      const h = headH + lines.length * rowH;
      if (h > box.h && s > 0.5) continue;
      rows = { lines, w: Math.max(...lines.map((l) => l.reduce((a, i) => a + widths[i] + gap, -gap))), h };
    }
    const drawItem = (it, x, y) => {
      const cy = y + rowH / 2;
      if (it.kind === 'front') frontSwatch(ctx, x, cy, sw * 1.6, it.id);
      else if (it.line || L.swatch === 'line') {
        ctx.strokeStyle = 'rgba(0,0,0,0.6)';
        ctx.lineWidth = Math.max(4, 8 * s);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(x + 2, cy);
        ctx.lineTo(x + sw - 2, cy);
        ctx.stroke();
        ctx.strokeStyle = it.color;
        ctx.lineWidth = Math.max(3, 5 * s);
        ctx.stroke();
      } else {
        ctx.beginPath();
        if (L.swatch === 'round') ctx.arc(x + sw / 2, cy, sw / 2, 0, Math.PI * 2);
        else ctx.roundRect(x, cy - sw / 2, sw, sw, Math.round(6 * s));
        ctx.fillStyle = '#3a4352'; // a map-like base, so the swatch looks as the area does
        ctx.fill();
        ctx.globalAlpha = Math.max(0.35, Math.min(1, it.fillOpacity));
        ctx.fillStyle = it.color;
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.strokeStyle = it.outline;
        ctx.lineWidth = 2.5;
        ctx.stroke();
      }
      const tx = x + (it.kind === 'front' ? sw * 1.6 : sw) + 12;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = S.text;
      ctx.font = `700 ${fs}px ${family}`;
      ctx.fillText(it.label, tx, cy + 1);
      if (it.sub) {
        const lw = ctx.measureText(it.label).width;
        ctx.fillStyle = S.muted;
        ctx.font = `500 ${Math.round(fs * 0.8)}px ${family}`;
        ctx.fillText(it.sub, tx + lw + 10, cy + 1);
      }
    };
    return {
      w: rows.w,
      h: rows.h,
      draw(x0, y0, align = 'center') {
        ctx.save();
        if (heading) {
          ctx.font = `800 ${hs}px ${family}`;
          ctx.fillStyle = S.muted;
          ctx.textAlign = align === 'center' ? 'center' : 'left';
          ctx.textBaseline = 'middle';
          if ('letterSpacing' in ctx) ctx.letterSpacing = '1.5px';
          ctx.fillText(heading.toUpperCase(), align === 'center' ? x0 + rows.w / 2 : x0, y0 + headH / 2, box.w);
          if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
        }
        if (vertical) {
          let x = x0;
          rows.cols.forEach((c, k) => {
            c.forEach((i, j) => drawItem(items[i], x, y0 + headH + j * rowH));
            x += rows.colW[k] + gap;
          });
        } else
          rows.lines.forEach((line, r) => {
            const lw = line.reduce((a, i) => a + widths[i] + gap, -gap);
            let x = align === 'center' ? x0 + (rows.w - lw) / 2 : x0;
            for (const i of line) {
              drawItem(items[i], x, y0 + headH + r * rowH);
              x += widths[i] + gap;
            }
          });
        ctx.restore();
      },
    };
  }
  return null;
}

// ---------- the graphic

const slug = (s) => String(s || 'forecast').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'forecast';

// getDoc: () => the forecast document (read at every draw, so editing never
// rebuilds the map). refs: loaded official reference layers (references.js).
// opts: { accent, backdrop, logo, footer, branded, brandName, states }.
export function buildForecastGraphic({ getDoc, refs = [], opts, look }) {
  // One map renderer per background (the satellite reference replaces the imagery while it shows).
  const stateShapes = worldStates(opts.states);
  const renderers = new Map();
  const rendererFor = (bd) => {
    if (!renderers.has(bd)) renderers.set(bd, createMapRenderer(stateShapes, opts.accent || '#38bdf8', bd, look));
    return renderers.get(bd);
  };
  const backdropOf = (shown) => {
    const sat = shown.find((r) => r.data.satellite);
    return sat ? satelliteBackdrop(sat.data.satellite, sat.pref.opacity ?? 1) : opts.backdrop;
  };
  const camNow = () => camForBox(getDoc().view, MAP, 1);
  const refsShown = (doc, mode) =>
    (doc.refs || [])
      .filter((r) => r.on && (mode !== 'export' || r.inExport !== false))
      .map((r) => ({ pref: r, data: refs.find((d) => d.id === r.id && !d.empty && (d.items?.length || d.radar || d.satellite)) }))
      .filter((x) => x.data);
  const g = {
    still: true,
    forecast: true,
    frame: 'forecast',
    duration: 0,
    mode: 'preview', // Studio sets 'export' while making the file
    get fileBase() {
      const d = getDoc();
      return `${slug(d.title)}${d.times?.validFrom ? `-${d.times.validFrom.slice(0, 10)}` : ''}`;
    },
    camNow,
    get cam() {
      return camNow();
    },
    draw(ctx) {
      const doc = getDoc();
      const cam = camNow();
      drawBackground(ctx);
      header(ctx, doc);
      const shownRefs = refsShown(doc, g.mode);
      const layers = shownRefs.filter((r) => r.data.items).map(({ pref, data }) => ({
        id: `ref-${pref.id}`,
        key: `${pref.id}|${idOf(data)}`,
        items: data.items,
        fill: (it) => (it.hatch ? hatchFor(it.hatch) : it.fill),
        stroke: (it) => it.stroke || 'rgba(255,255,255,0.7)',
        lineWidth: 2,
        alpha: Math.max(0.05, Math.min(1, pref.opacity ?? 0.6)),
      }));
      layers.push({ id: 'fc-areas', key: `${idOf(doc.features)}|${idOf(doc.categories)}`, paint: (c, px) => paintAreas(c, px, doc) });
      const radarRef = shownRefs.find((r) => r.data.radar);
      rendererFor(backdropOf(shownRefs))(ctx, cam, {
        layers,
        cityLabels: look?.cities !== false,
        stateLabels: look?.stateLabels !== false,
        radar: radarRef ? { details: radarRef.data.radar.details, alpha: Math.max(0.05, Math.min(1, radarRef.pref.opacity ?? 0.85)) } : null,
      });
      absolute(ctx, () => {
        ctx.save();
        ctx.beginPath();
        ctx.rect(MAP.x, MAP.y, MAP.w, MAP.h);
        ctx.clip();
        drawMarks(ctx, doc, cam);
        if (shownRefs.length) refTag(ctx, shownRefs);
        ctx.restore();
      });
      legend(ctx, doc);
    },
    // After your layers: the designation, times and credit, which nothing can cover.
    overlay(ctx) {
      const doc = getDoc();
      const cam = camNow();
      inColumn(ctx);
      badge(ctx, doc, opts);
      timesLine(ctx, doc);
      const shown = refsShown(doc, g.mode);
      footer(ctx, doc, opts, credit(doc, shown, shown.some((r) => r.data.satellite) ? null : opts.backdrop, cam));
      toFrame(ctx);
      if (doc.sample) sampleBand(ctx);
    },
    // The imagery the saved image will use (the satellite reference's, when it's in the image).
    preload: () => Promise.all([preloadBackdrop(backdropOf(refsShown(getDoc(), 'export')), [camNow()]), loadCities()]),
  };
  return g;
}

function header(ctx, doc) {
  ctx.fillStyle = S.accent;
  ctx.fillRect(0, HEAD_H - 8, W, 8);
  const title = String(doc.title || '').trim() || 'Forecast';
  const sub = String(doc.subtitle || '').trim();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = S.title;
  let k = S.titleScale;
  let lines;
  const fontAt = (kk) => `${S.headWeight || 900} ${Math.round(68 * kk)}px ${S.head}`;
  for (;;) {
    ctx.font = fontAt(k);
    lines = wrapText(ctx, title, 1000);
    if (lines.length === 1 || k < 0.6) break;
    k *= 0.93;
  }
  if (lines.length === 1) ctx.fillText(lines[0], W / 2, sub ? 146 : 160, 1020);
  else {
    // A long title: two lines, smaller; past what two lines can hold, the
    // words are narrowed to fit. Every word is always drawn.
    // Two lines between the designation badge (its bottom near y 76) and the
    // accent bar: the last baseline, and the largest size whose first line
    // still clears the badge (a line is about 0.74 of the size above its
    // baseline; lines are 1.08 apart).
    const last = sub ? 150 : 194;
    k = Math.min(S.titleScale * 0.86, (last - 82) / 1.82 / 68);
    for (;;) {
      ctx.font = fontAt(k);
      lines = wrapText(ctx, title, 1000);
      if (lines.length <= 2 || k < 0.45) break;
      k *= 0.93;
    }
    if (lines.length > 2) {
      const words = title.split(/\s+/);
      const half = Math.ceil(words.length / 2);
      lines = [words.slice(0, half).join(' '), words.slice(half).join(' ')];
    }
    const lh = Math.round(68 * k * 1.08);
    lines.forEach((line, i) => ctx.fillText(line, W / 2, last - (lines.length - 1 - i) * lh, 1020));
  }
  if (sub) {
    ctx.font = `700 ${Math.round(32 * S.textScale)}px ${S.body}`;
    ctx.fillStyle = S.accent;
    if ('letterSpacing' in ctx) ctx.letterSpacing = '1.5px';
    ctx.fillText(sub.toUpperCase(), W / 2, 200, 1000);
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
  }
}

// "INDEPENDENT FORECAST · BY NAME" at the top: always drawn.
function badge(ctx, doc, opts) {
  const d = designation(doc, opts.brandName);
  const text = d.sub ? `${d.main} · ${d.sub}` : d.main;
  ctx.save();
  ctx.font = `800 24px ${S.body}`;
  if ('letterSpacing' in ctx) ctx.letterSpacing = '2px';
  const label = text.toUpperCase();
  const w = Math.min(1020, ctx.measureText(label).width + 44);
  const x = W / 2 - w / 2;
  ctx.fillStyle = 'rgba(8,12,22,0.92)';
  ctx.beginPath();
  ctx.roundRect(x, 24, w, 46, 23);
  ctx.fill();
  ctx.strokeStyle = S.accent;
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, W / 2, 48, w - 30);
  if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
  ctx.restore();
}

function legend(ctx, doc) {
  const L = doc.legend || {};
  if (L.show === false) return;
  if (!L.position || L.position === 'below') {
    const box = { x: 40, y: BELOW_Y + 16, w: 1000, h: BELOW_H - 170 };
    const lay = layoutLegend(ctx, doc, box, L.layout === 'vertical');
    if (lay) lay.draw(W / 2 - lay.w / 2, box.y + Math.max(0, (box.h - lay.h) / 2), 'center');
    return;
  }
  // On the map, in a corner, on a panel.
  absolute(ctx, () => {
    const pad = 20;
    const box = { x: 0, y: 0, w: MAP.w * 0.5 - pad * 2, h: MAP.h * 0.62 - pad * 2 };
    const lay = layoutLegend(ctx, doc, box, L.layout !== 'horizontal');
    if (!lay) return;
    const bw = lay.w + pad * 2;
    const bh = lay.h + pad * 2;
    const m = 22;
    const x = L.position.includes('l') ? MAP.x + m : MAP.x + MAP.w - bw - m;
    const y = L.position.startsWith('t') ? MAP.y + m : MAP.y + MAP.h - bh - m - 10;
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, L.opacity ?? 0.85));
    ctx.fillStyle = L.background || '#0b1220';
    ctx.beginPath();
    ctx.roundRect(x, y, bw, bh, 14);
    ctx.fill();
    ctx.restore();
    lay.draw(x + pad, y + pad, 'left');
  });
}

function timesLine(ctx, doc) {
  const t = doc.times || {};
  if (doc.sample) {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `700 26px ${S.body}`;
    ctx.fillStyle = S.text;
    ctx.fillText('Sample: your issue and valid times, with the time zone, go here', W / 2, BELOW_Y + BELOW_H - 128, 1020);
    return;
  }
  const a = issuedText(t);
  const b = validText(t);
  const y = BELOW_Y + BELOW_H - 128;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (!a || !b) {
    ctx.font = `700 26px ${S.body}`;
    ctx.fillStyle = '#fbbf24';
    ctx.fillText('Set the issue and valid times before saving', W / 2, y);
    return;
  }
  ctx.fillStyle = S.text;
  ctx.font = `700 ${Math.round(26 * S.textScale)}px ${S.body}`;
  const one = `${a}  ·  ${b}`;
  if (ctx.measureText(one).width <= 1010) ctx.fillText(one, W / 2, y);
  else {
    ctx.font = `700 ${Math.round(23 * S.textScale)}px ${S.body}`;
    ctx.fillText(a, W / 2, y - 15, 1020);
    ctx.fillText(b, W / 2, y + 15, 1020);
  }
}

// The credit: what this is, and the sources of anything official in it.
function credit(doc, shownRefs, backdrop, cam) {
  const parts = [disclaimer(doc)];
  if (shownRefs.length) parts.push(`Official products shown for reference: ${shownRefs.map(({ data }) => data.cite || data.credit).join('; ')}.`);
  const bd = BACKDROPS[backdrop];
  if (bd?.credit) parts.push(`Imagery: ${bd.credit}.`);
  if (doc.map?.counties && !bd?.counties) parts.push('County lines: US Census.');
  if ((doc.map?.interstates || doc.map?.highways || doc.map?.towns) && roadsWanted([cam])) parts.push('Roads and places: US Census.');
  return parts.join(' ');
}

// The credit's fixed parts for a forecast laid out as a composition: what it
// is (independent, not NWS), the map imagery and county lines. Products on its
// map add their own credits (Studio's boundText).
export function forecastCredit(doc, backdrop, brandName = '') {
  const parts = [disclaimer(doc, brandName)];
  const bd = BACKDROPS[backdrop];
  if (bd?.credit) parts.push(`Imagery: ${bd.credit}.`);
  if (doc.map?.counties && !bd?.counties) parts.push('County lines: US Census.');
  return parts.join(' ');
}

function footer(ctx, doc, opts, text) {
  const y = BELOW_Y + BELOW_H - 54;
  let x = 40;
  const logo = opts.logo;
  if (logo) {
    const h = 56;
    const w = Math.min(260, (logo.naturalWidth / logo.naturalHeight) * h);
    ctx.drawImage(logo, x, y - h / 2, w, (w / ((logo.naturalWidth / logo.naturalHeight) * h)) * h);
    x += w + 28;
  } else {
    const name = opts.footer || (opts.branded ? '' : 'theweatherspectrum.com');
    if (name) {
      ctx.font = `800 28px ${S.body}`;
      ctx.fillStyle = S.text;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      const w = Math.min(360, ctx.measureText(name).width);
      ctx.fillText(name, x, y, 360);
      x += w + 28;
    }
  }
  // The credit fills the rest: all of it, always (attribution is never cut),
  // in smaller type when it's long, in the band between the times and the bottom edge.
  const maxW = 1040 - x;
  const bandTop = BELOW_Y + BELOW_H - 128 + 32;
  const bandBottom = BELOW_Y + BELOW_H - 8;
  let size = 20;
  let lines;
  for (;;) {
    ctx.font = `500 ${size}px ${S.body}`;
    lines = wrapText(ctx, text, maxW);
    if (lines.length * size * 1.22 <= bandBottom - bandTop || size <= 11) break;
    size--;
  }
  ctx.fillStyle = S.muted;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  const lh = size * 1.22;
  const h = lines.length * lh;
  // Centered on the footer's middle when there's room, kept inside the band.
  const top = Math.max(bandTop, Math.min(y - h / 2, bandBottom - h)) + lh / 2;
  lines.forEach((l, i) => ctx.fillText(l, x, top + i * lh, maxW));
}

// Names the official layers shown, on the map, so they aren't taken for yours.
function refTag(ctx, shownRefs) {
  const text = `Official, for reference: ${shownRefs.map((r) => r.data.short || r.data.label).join(', ')}`;
  ctx.save();
  ctx.font = `700 20px ${S.body}`;
  const w = Math.min(MAP.w - 40, ctx.measureText(text).width + 28);
  ctx.fillStyle = 'rgba(8,12,22,0.82)';
  ctx.beginPath();
  ctx.roundRect(MAP.x + 20, MAP.y + MAP.h - 54, w, 36, 10);
  ctx.fill();
  ctx.fillStyle = '#e2e8f0';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, MAP.x + 34, MAP.y + MAP.h - 35, w - 28);
  ctx.restore();
}

// Example images (for showing what the tool makes): a strip across the top
// of the map that says it's a sample, never a forecast.
function sampleBand(ctx) {
  ctx.save();
  ctx.fillStyle = 'rgba(190,24,48,0.9)';
  ctx.fillRect(MAP.x, MAP.y, MAP.w, 58);
  ctx.fillStyle = '#ffffff';
  ctx.font = `900 30px ${S.body}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if ('letterSpacing' in ctx) ctx.letterSpacing = '3px';
  ctx.fillText('SAMPLE DRAWING · NOT A FORECAST', MAP.x + MAP.w / 2, MAP.y + 30, MAP.w - 40);
  ctx.restore();
}
