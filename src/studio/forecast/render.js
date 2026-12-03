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
  W, MAP, HEAD_H, BELOW_Y, BELOW_H, S, createMapRenderer, worldStates, drawBackground, absolute, inColumn,
  preloadBackdrop, loadCities, wrapText, BACKDROPS,
} from '../canvas';
import { lonLatToWorld, worldToFrame, camForBox } from '../projection.js';
import { geodesicCircle, spline, openRing } from './geo.js';
import { rangeText, byOrder } from './categories.js';
import { issuedText, validText, wallToDate, zoneAbbr } from './times.js';
import { designation, disclaimer } from './integrity.js';
import { drawFront, drawArrow, drawPoint, drawLine, haloText, frontSwatch, FRONT_STYLE, pill } from './symbols.js';
import { FRONT_NAMES } from './model.js';
import { roadsWanted } from '../roads';
import { satelliteBackdrop } from './references.js';

// ---------- geometry in world coordinates (cached per feature object: edits make new ones)

const worldCache = new WeakMap();
const ringW = (ring, smooth) => {
  const w = openRing(ring).map(lonLatToWorld);
  return smooth && w.length >= 3 ? spline(w, true, 8) : [...w, w[0]];
};
// -> { polys: [[ring]] } | { lines: [pts] } | { point }
export function worldGeom(f) {
  let g = worldCache.get(f);
  if (g) return g;
  const p = f.properties || {};
  const geo = f.geometry || {};
  if (p.role === 'circle' && geo.type === 'Point') g = { polys: [[geodesicCircle(geo.coordinates, Math.max(0, p.radius || 0), 96).map(lonLatToWorld)]] };
  else if (geo.type === 'Polygon') g = { polys: [geo.coordinates.map((r) => ringW(r, p.smooth))] };
  else if (geo.type === 'MultiPolygon') g = { polys: geo.coordinates.map((rings) => rings.map((r) => ringW(r, p.smooth))) };
  else if (geo.type === 'LineString') {
    const w = geo.coordinates.map(lonLatToWorld);
    g = { lines: [p.smooth && w.length >= 3 ? spline(w, false, 8) : w] };
  } else if (geo.type === 'MultiLineString') g = { lines: geo.coordinates.map((l) => l.map(lonLatToWorld)) };
  else if (geo.type === 'Point') g = { point: lonLatToWorld(geo.coordinates) };
  else g = {};
  worldCache.set(f, g);
  return g;
}
export const isArea = (f) => f.properties?.role === 'zone' || f.properties?.role === 'circle';

// A number for an object, the same while it's the same object (cache keys).
const serials = new WeakMap();
let serial = 0;
const idOf = (o) => {
  if (!o || typeof o !== 'object') return 0;
  if (!serials.has(o)) serials.set(o, ++serial);
  return serials.get(o);
};

// ---------- styles

export const catMap = (doc) => new Map((doc.categories || []).map((c) => [c.id, c]));
// An area's look: its category's when it has one (so changing the category
// changes every area in it), its own otherwise.
export function areaStyle(f, cats) {
  const p = f.properties;
  const c = p.category && cats.get(p.category);
  if (c) return { fill: c.color, fillOpacity: c.fillOpacity ?? 0.55, stroke: c.outline || c.color, strokeWidth: c.outlineWidth ?? 3, dash: p.dash || 'solid', cat: c };
  return { fill: p.fill || '#38bdf8', fillOpacity: p.fillOpacity ?? 0.4, stroke: p.stroke || p.fill || '#38bdf8', strokeWidth: p.strokeWidth ?? 3, dash: p.dash || 'solid', cat: null };
}
// Areas in drawing order: by category order (no category first), then list order.
export function areasInOrder(doc) {
  const cats = catMap(doc);
  return (doc.features || [])
    .map((f, i) => ({ f, i }))
    .filter(({ f }) => isArea(f) && !f.properties.hidden)
    .sort((a, b) => (cats.get(a.f.properties.category)?.order ?? -1) - (cats.get(b.f.properties.category)?.order ?? -1) || a.i - b.i)
    .map((x) => x.f);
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
function drawMarks(ctx, doc, cam, M = MAP) {
  const cats = catMap(doc);
  const fp = (w) => worldToFrame(w, cam, M);
  const font = S.body;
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
            pill(ctx, mid[0], mid[1], String(p.label), { size: 24, font });
          }
        }
      }
    else if (p.role === 'arrow') for (const l of g.lines || []) drawArrow(ctx, l.map(fp), { color: p.stroke || (p.kind === 'motion' ? '#f472b6' : '#ffffff'), width: p.strokeWidth ?? 10, label: p.label || '', font });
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
export const drawForecastMarks = (ctx, doc, cam, box) => drawMarks(ctx, doc, cam, box);
export function drawForecastLegend(ctx, doc, box, { vertical = false, align = 'center' } = {}) {
  const L = layoutLegend(ctx, doc, box, vertical);
  if (!L) return false;
  L.draw(align === 'center' ? box.x + (box.w - L.w) / 2 : box.x, box.y + Math.max(0, (box.h - L.h) / 2), align);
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
  for (const t of Object.keys(FRONT_STYLE)) if (fronts.includes(t)) items.push({ kind: 'front', id: t, label: FRONT_NAMES[t] });
  return items;
}
// "Storms arrive (CST)": time categories get the forecast's zone.
function legendHeading(doc) {
  const h = String(doc.legend?.heading || '').trim();
  const timed = (doc.categories || []).some((c) => c.units === 'time');
  const d = wallToDate(doc.times?.validFrom, doc.times?.tz) || new Date();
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
      .map((r) => ({ pref: r, data: refs.find((d) => d.id === r.id && (d.items || d.radar || d.satellite)) }))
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
      ctx.setTransform(1, 0, 0, 1, 0, 0);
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
