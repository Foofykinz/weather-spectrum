// Laying a piece out by a recipe, in every shape it has: each role's items go
// in the recipe's regions, sized for their slot; the recipe's decor replaces
// the old decor; a style family (or the piece's own look) colors them. Only
// boxes, styles, decor and the canvas background change: every binding,
// word, map view and layer, time window and value stays as it was.
//
// layoutPiece(doc, { recipe, family, params, locks, restyle }) -> a new document
// No DOM: tested in Node (scripts/test-remix.mjs).

import { newElement, sizeIn, boxIn } from '../document.js';
import { contentModel } from './roles.js';
import { specFor } from './recipes.js';
import { familyStyle, lockStyle, fade, bgColor } from './styles.js';
import { luminance, rgbaOf } from '../integrity.js';
import { viewIn, clearView, weatherExtent, frameOn } from './views.js';
import { COVER_MAX } from './validate.js';

// Roles a recipe never moves.
const FIXED = new Set(['background', 'decor', 'template', 'overlay', 'user', 'callout']);
// How much room each role takes in a region (stacked, side by side).
const WEIGHT_V = { map: 4, photo: 4, kicker: 0.5, title: 2.1, subtitle: 0.85, legend: 1.4, fact: 0.75, card: 2.4, chart: 3.5, clock: 1.15, count: 1.6, ticker: 0.75, timeline: 0.55, validity: 0.7, brand: 0.75, credit: 0.75, designation: 1 };
const WEIGHT_H = { map: 2.6, photo: 2.6, kicker: 0.8, title: 2, subtitle: 1, legend: 1.7, fact: 1, card: 1, chart: 1.4, clock: 1, count: 1, ticker: 1.5, timeline: 1.6, validity: 1.4, brand: 1.1, credit: 1.7, designation: 1 };
// Several of these share one slot as a grid (cards and counts) or a list (facts).
const GRID = { card: 1.5, count: 1.7, fact: 7 };
// Words: [share of the slot's height, largest px at 1080, smallest px at 1080].
const TYPE = { chartLabel: [0.62, 22, 12], kicker: [0.62, 28, 15], subtitle: [0.6, 38, 16], fact: [0.55, 40, 16], credit: [0.5, 22, 16], brand: [0.55, 32, 15], validity: [0.55, 30, 18], designation: [0.55, 26, 18], clock: [0.78, 84, 18], ticker: [0.55, 34, 16] };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const round = (b) => ({ x: Math.round(b.x * 10) / 10, y: Math.round(b.y * 10) / 10, w: Math.round(b.w * 10) / 10, h: Math.round(b.h * 10) / 10 });
const abs = ([x, y, w, h], W, H) => ({ x: x * W, y: y * H, w: w * W, h: h * H });
const meets = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const inset = (b, p) => ({ x: b.x + p, y: b.y + p, w: Math.max(1, b.w - p * 2), h: Math.max(1, b.h - p * 2) });

// Pieces sharing a box: n of them, in rows and columns near a proportion.
function grid(b, n, aspect, gap) {
  const cols = clamp(Math.round(Math.sqrt((n * (b.w / b.h)) / aspect)), 1, n);
  const rows = Math.ceil(n / cols);
  const cw = (b.w - gap * (cols - 1)) / cols;
  const ch = (b.h - gap * (rows - 1)) / rows;
  return Array.from({ length: n }, (_, i) => ({ x: b.x + (i % cols) * (cw + gap), y: b.y + Math.floor(i / cols) * (ch + gap), w: cw, h: ch }));
}
// Maps in the hero region: one fills it; two side by side or stacked; more in a grid.
function heroBoxes(b, n, gap, square) {
  if (n <= 0) return [];
  if (n === 1) {
    if (!square) return [b];
    const s = Math.min(b.w, b.h);
    return [{ x: b.x + (b.w - s) / 2, y: b.y + (b.h - s) / 2, w: s, h: s }];
  }
  if (n === 2) {
    const across = b.w >= b.h;
    return across
      ? [{ ...b, w: (b.w - gap) / 2 }, { ...b, x: b.x + (b.w + gap) / 2, w: (b.w - gap) / 2 }]
      : [{ ...b, h: (b.h - gap) / 2 }, { ...b, y: b.y + (b.h + gap) / 2, h: (b.h - gap) / 2 }];
  }
  return grid(b, n, b.w / b.h >= 1 ? 1.3 : 0.9, gap);
}

// Slots for a region's items: stacked or side by side by weight; cards, counts and facts grouped.
function slots(b, items, flow, gap) {
  // Side by side, several counts with sentences beside them (a legend, a fact) cramp both: the
  // counts take a row of their own, below the rest.
  const counts = items.filter((it) => it.role === 'count');
  const rest = items.filter((it) => it.role !== 'count');
  const wordy = rest.filter((it) => ['fact', 'legend', 'subtitle', 'ticker', 'card'].includes(it.role));
  if (flow === 'h' && counts.length >= 2 && wordy.length && b.h > 60) {
    const top = { ...b, h: (b.h - gap) * 0.42 };
    const low = { ...b, y: b.y + top.h + gap, h: b.h - top.h - gap };
    return [...slots(top, rest, 'h', gap), ...slots(low, counts, 'h', gap)];
  }
  // Side by side, a piece's times ("Issued … · Valid … to …", the longest line it has) get a third of
  // the width and wrap to four lines: in a wide row they take a row of their own, the rest below.
  const times = rest.filter((it) => it.role === 'validity');
  if (flow === 'h' && times.length === 1 && rest.length >= 2 && !counts.length && b.w > 2.4 * b.h) {
    const top = { ...b, h: (b.h - gap * 0.5) * 0.5 };
    const low = { ...b, y: b.y + top.h + gap * 0.5, h: b.h - top.h - gap * 0.5 };
    return [[times[0], top], ...slots(low, rest.filter((it) => it !== times[0]), 'h', gap)];
  }
  const groups = [];
  for (const it of items) {
    const last = groups[groups.length - 1];
    if (flow === 'v' && GRID[it.role] && last?.role === it.role) last.items.push(it);
    else groups.push({ role: it.role, items: [it], empty: !!it.empty });
  }
  const W = flow === 'v' ? WEIGHT_V : WEIGHT_H;
  const along = flow === 'v' ? b.h : b.w;
  const room = along - gap * (groups.length - 1);
  // A group's weight: rows of a grid, or each fact a line.
  const weight = (g) => {
    if (g.items.length < 2) return (W[g.role] ?? 1) * (g.empty ? 0.12 : 1);
    if (g.role === 'fact') return W.fact * g.items.length;
    const cols = clamp(Math.round(Math.sqrt((g.items.length * (b.w / Math.max(1, b.h * 0.6))) / GRID[g.role])), 1, g.items.length);
    return (W[g.role] ?? 1) * Math.ceil(g.items.length / cols);
  };
  const total = groups.reduce((s, g) => s + weight(g), 0) || 1;
  const out = [];
  let at = flow === 'v' ? b.y : b.x;
  for (const g of groups) {
    const len = (room * weight(g)) / total;
    const gb = flow === 'v' ? { x: b.x, y: at, w: b.w, h: len } : { x: at, y: b.y, w: len, h: b.h };
    at += len + gap;
    if (g.items.length === 1) out.push([g.items[0], gb]);
    else if (g.role === 'fact') grid(gb, g.items.length, 99, gap * 0.4).forEach((s, i) => out.push([g.items[i], s]));
    else grid(gb, g.items.length, GRID[g.role], gap).forEach((s, i) => out.push([g.items[i], s]));
  }
  return out;
}

// Where each item goes in one shape. -> { place: Map(id -> { box, role, align, slot, ink, onMap }), decor: [{ key, kind, box, color, dir, over }], heroMaps }
// keep: ids that stay where they are (locked); obstacles: their boxes (and small elements of yours), which regions keep clear of.
export function arrange(model, recipe, W, H, params = {}, { keep = new Set(), obstacles = [] } = {}) {
  const spec = specFor(recipe, W, H);
  const u = Math.min(W, H) / 1080;
  const gap = 16 * u * (params.gap ?? 1);
  const regions = Object.fromEntries(Object.entries(spec.regions).map(([k, rg]) => [k, { ...rg, box: abs(rg.at, W, H) }]));
  // The focal point (the hero region): the first of the recipe's lead roles the piece has. Most lead
  // with the maps (else the charts, else the cards); a numbers-led design with the counts, a
  // photo-led one with your photo. What doesn't lead goes to the region that names it.
  const items = Object.fromEntries(Object.entries(model.items).map(([k, v]) => [k, v.filter((it) => !it.ids.every((id) => keep.has(id)))]));
  const lead = recipe.lead || ['map', 'chart', 'card'];
  const heroRole = lead.find((role) => items[role]?.length) || null;
  let heroItems = heroRole ? items[heroRole] : [];
  if (heroRole) items[heroRole] = [];
  const names = (role) => Object.values(regions).some((rg) => rg.roles.includes(role));
  // A photo no region names shares the hero with a leading map (else the map's region).
  if (items.photo?.length && !names('photo') && (heroRole === 'map' || !names('map'))) {
    heroItems = [...heroItems, ...items.photo];
    items.photo = [];
  } else if (items.photo?.length && !names('photo')) for (const rg of Object.values(regions)) if (rg.roles.includes('map')) rg.roles = [...rg.roles, 'photo']; // (the copies, not the recipe)
  const place = new Map();
  const hero = regions.hero;
  const heroIsMap = heroRole === 'map' || heroRole === 'photo';
  const set = (it, box, extra) => it.ids.forEach((id) => place.set(id, { box: round(box), role: it.role, ...extra }));
  // Every other role to the region that names it (first one), else info, else foot.
  const named = new Map();
  for (const [k, rg] of Object.entries(regions)) for (const role of rg.roles) if (!named.has(role)) named.set(role, k);
  const byRegion = {};
  for (const [role, list] of Object.entries(items)) {
    if (FIXED.has(role) || !list.length) continue;
    const k = named.get(role) || (regions.info ? 'info' : 'foot');
    (byRegion[k] ||= []).push(...list);
  }
  // The focal point takes the room of regions this piece leaves empty beside it (in its row or
  // column, past nothing that's filled): a chart-only piece doesn't leave half its frame blank.
  let heroBox = hero?.box;
  if (hero && heroItems.length) {
    const busy = Object.keys(byRegion).map((k) => regions[k].box);
    const empty = Object.entries(regions).filter(([k]) => k !== 'hero' && !byRegion[k]).map(([, rg]) => rg.box);
    // Empty regions side by side in one row (or one column) count as one.
    for (let i = 0; i < empty.length; i++)
      for (let j = empty.length - 1; j > i; j--) {
        const a = empty[i], c = empty[j];
        const row = Math.abs(a.y - c.y) < 0.02 * H && Math.abs(a.h - c.h) < 0.02 * H;
        const col = Math.abs(a.x - c.x) < 0.02 * W && Math.abs(a.w - c.w) < 0.02 * W;
        if (!row && !col) continue;
        const x0 = Math.min(a.x, c.x), y0 = Math.min(a.y, c.y);
        empty[i] = { x: x0, y: y0, w: Math.max(a.x + a.w, c.x + c.w) - x0, h: Math.max(a.y + a.h, c.y + c.h) - y0 };
        empty.splice(j, 1);
      }
    const span = (a0, a1, b0, b1) => Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));
    for (let grew = true; grew; ) {
      grew = false;
      for (const e of empty) {
        const b = heroBox;
        let next = null;
        if (span(b.x, b.x + b.w, e.x, e.x + e.w) >= 0.7 * b.w && Math.max(e.y - (b.y + b.h), b.y - (e.y + e.h)) <= 0.06 * H) {
          const y0 = Math.min(b.y, e.y), y1 = Math.max(b.y + b.h, e.y + e.h);
          next = { ...b, y: y0, h: y1 - y0 };
        } else if (span(b.y, b.y + b.h, e.y, e.y + e.h) >= 0.7 * b.h && Math.max(e.x - (b.x + b.w), b.x - (e.x + e.w)) <= 0.06 * W) {
          const x0 = Math.min(b.x, e.x), x1 = Math.max(b.x + b.w, e.x + e.w);
          next = { ...b, x: x0, w: x1 - x0 };
        }
        if (!next || (next.w * next.h) <= b.w * b.h + 1 || busy.some((o) => meets(next, o))) continue;
        heroBox = next;
        grew = true;
      }
    }
  }
  const grownFrom = hero?.box;
  // A hero that isn't a map (a chart, cards) can't sit under words: it keeps to the room they leave.

  if (hero && !heroIsMap) {
    for (const k of Object.keys(byRegion)) {
      const o = regions[k].box;
      if (!meets(heroBox, o)) continue;
      const b = heroBox;
      const cuts = [
        { ...b, h: o.y - b.y },
        { ...b, y: o.y + o.h, h: b.y + b.h - (o.y + o.h) },
        { ...b, w: o.x - b.x },
        { ...b, x: o.x + o.w, w: b.x + b.w - (o.x + o.w) },
      ].filter((c) => c.w > 0 && c.h > 0);
      heroBox = cuts.sort((p, q) => q.w * q.h - p.w * p.h)[0] || b;
    }
    heroBox = inset(heroBox, gap / 2);
  }
  if (hero) {
    const hb = heroBoxes(heroBox, heroItems.length, gap, hero.square);
    heroItems.forEach((it, i) => set(it, hb[i], { slot: hb[i], hero: true, bleed: heroIsMap && (hero.at[0] <= 0.001 || hero.at[1] <= 0.001) }));
  }
  // A region keeps clear of what stays where it is: the largest part of it that's free, when that's
  // nearly all of it; else, whole, moved just past it (beside it, else below or above) when that
  // stays on the frame and off the other regions and the focal point (a badge squeezed beside your note shrinks its
  // words to a few pixels); else the largest free part, if that's most of it.
  const filled = (k) => Object.entries(regions).filter(([j]) => j !== k && j !== 'hero' && byRegion[j]).map(([, rg]) => rg.box);
  const onFrame = (c) => c.x >= -0.5 && c.y >= -0.5 && c.x + c.w <= W + 0.5 && c.y + c.h <= H + 0.5;
  const clear = (b, k) => {
    let out = b;
    for (const o of obstacles) {
      if (!meets(out, o)) continue;
      const cuts = [
        { ...out, h: o.y - out.y },
        { ...out, y: o.y + o.h, h: out.y + out.h - (o.y + o.h) },
        { ...out, w: o.x - out.x },
        { ...out, x: o.x + o.w, w: out.x + out.w - (o.x + o.w) },
      ].filter((c) => c.w > 0 && c.h > 0);
      const best = cuts.sort((p, q) => q.w * q.h - p.w * p.h)[0];
      if (best && best.w * best.h >= 0.85 * out.w * out.h) {
        out = best;
        continue;
      }
      const moves = [
        { ...out, x: o.x + o.w + gap },
        { ...out, x: o.x - gap - out.w },
        { ...out, y: o.y + o.h + gap },
        { ...out, y: o.y - gap - out.h },
      ].filter((c) => onFrame(c) && !obstacles.some((x) => meets(c, x)) && !filled(k).some((x) => meets(c, x)) && (!regions.hero || meets(b, regions.hero.box) || !meets(c, regions.hero.box)));
      if (moves.length) out = moves[0];
      else if (best && best.w * best.h >= 0.3 * b.w * b.h) out = best;
    }
    return out;
  };
  for (const [k, list] of Object.entries(byRegion)) {
    const rg = { ...regions[k], box: clear(regions[k].box, k) };
    // In the region's own order of roles.
    const order = (role) => {
      const i = rg.roles.indexOf(role);
      return i < 0 ? 99 : i;
    };
    list.sort((a, b) => order(a.role) - order(b.role));
    const align = params.align && k !== 'badge' && rg.align !== 'right' ? params.align : rg.align || 'left';
    const onMap = heroIsMap && hero && meets(rg.box, hero.box);
    for (const [it, b] of slots(rg.box, list, rg.flow || 'v', gap)) {
      const box = rg.tiles ? inset(b, 14 * u) : b;
      set(it, box, { slot: b, align, ink: rg.ink || null, onMap, region: k, tile: !!rg.tiles });
    }
  }
  // Decor: the recipe's shapes, in boxes of this frame.
  const decor = [];
  for (const d of spec.decor || []) {
    if (d.optional && params.lite) continue;
    let box = typeof d.at === 'string' ? regions[d.at]?.box : abs(d.at, W, H);
    if (!box) continue;
    // A divider the focal point grew across goes (it parted the hero from a region left empty).
    if (typeof d.at !== 'string' && (d.kind === 'rule' || d.kind === 'bar') && heroBox !== grownFrom && meets(box, heroBox) && !meets(box, grownFrom)) continue;
    if (d.at === 'hero') {
      const hb = heroBoxes(heroBox, Math.max(1, heroItems.length), gap, hero.square);
      box = hb.reduce((a, c) => ({ x: Math.min(a.x, c.x), y: Math.min(a.y, c.y), w: Math.max(a.x + a.w, c.x + c.w) - Math.min(a.x, c.x), h: Math.max(a.y + a.h, c.y + c.h) - Math.min(a.y, c.y) }));
    }
    if (d.pad) {
      const p = d.pad * Math.min(W, H);
      box = { x: box.x - p, y: box.y - p, w: box.w + p * 2, h: box.h + p * 2 };
    }
    decor.push({ ...d, box: round(box) });
  }
  // A tile behind each piece of a tiled region.
  for (const [id, p] of place) if (p.tile && place.get(id) && !decor.some((d) => d.key === `tile:${p.slot.x}:${p.slot.y}`)) decor.push({ key: `tile:${p.slot.x}:${p.slot.y}`, kind: 'panel', box: round(p.slot), color: 'surface', tile: true });
  return { place, decor, heroRole };
}

// The piece's own look, as a family (when only the layout changes, or its colors are locked).
export function familyFromDoc(doc) {
  const els = doc.elements || [];
  const title = els.find((e) => e.source?.template === 'title' || e.source?.forecast === 'title' || e.statRole === 'title' || (doc.replayTemplate && e.name === 'Title'));
  const sub = els.find((e) => e.source?.template === 'subtitle' || e.source?.forecast === 'subtitle' || e.statRole === 'sub' || (doc.replayTemplate && e.name === 'Second line'));
  const bgEl = els.find((e) => e.role === 'background');
  const bgC = bgEl?.style?.gradient?.stops?.[0]?.[1] || bgEl?.style?.fill || (doc.canvas.background?.type === 'solid' ? doc.canvas.background.color : doc.canvas.background?.stops?.[0]?.[1]) || '#0b1220';
  const rgb = rgbaOf(bgC) || [11, 18, 32, 1];
  const mode = luminance(rgb) > 0.35 ? 'light' : 'dark';
  const accent = els.find((e) => e.dataColor)?.dataColor || els.find((e) => e.name === 'Accent bar')?.style?.fill || els.find((e) => e.statRole === 'kicker')?.style?.color || '#38bdf8';
  const text = title?.style?.color || (mode === 'light' ? '#111111' : '#ffffff');
  return {
    label: 'This piece',
    mode,
    display: title?.style?.font || 'inter', body: sub?.style?.font || title?.style?.font || 'inter', displayWeight: title?.style?.weight || 800, displayCase: title?.style?.case || 'none', tracking: title?.style?.letterSpacing || 0,
    bg: bgEl?.style?.gradient ? { type: 'gradient', angle: bgEl.style.gradient.angle ?? 90, stops: bgEl.style.gradient.stops } : doc.canvas.background?.type === 'gradient' ? doc.canvas.background : { type: 'solid', color: bgC },
    surface: mode === 'light' ? 'rgba(255,255,255,0.94)' : 'rgba(8,12,22,0.86)', surface2: mode === 'light' ? 'rgba(0,0,0,0.04)' : 'rgba(255,255,255,0.06)', line: mode === 'light' ? 'rgba(0,0,0,0.25)' : 'rgba(255,255,255,0.22)',
    text: /^#[0-9a-f]{6}$/i.test(text) ? text : mode === 'light' ? '#111111' : '#ffffff', sub: sub?.style?.color || (mode === 'light' ? '#444444' : '#cbd5e1'), faint: mode === 'light' ? '#666666' : '#94a3b8',
    accent: /^#[0-9a-f]{6}$/i.test(accent) ? accent : '#38bdf8', accent2: '#fbbf24',
    radius: 14, shadow: mode === 'dark', mapRadius: 12, mapLine: null, mapLineW: 0, stat: 'broadcast',
  };
}

// Readable words on a color: dark on light, white on dark.
export const inkOn = (c) => (luminance(rgbaOf(c) || [0, 0, 0]) > 0.4 ? '#111111' : '#ffffff');
const decorColor = (f, c, dataColor) => {
  if (c === 'signal') return dataColor || f.accent;
  if (c === 'accent') return f.accent;
  if (c === 'line') return f.line;
  if (c === 'deep') return f.mode === 'light' ? fade(bgColor(f), 0.96) : 'rgba(4,7,13,0.86)';
  if (c === 'mat') return f.mode === 'light' ? '#ffffff' : 'rgba(255,255,255,0.07)';
  return f.surface;
};
// A decor element (its look: from the family; its place: set per shape afterwards).
function decorElement(d, f, dataColor, recipeId, u) {
  const color = decorColor(f, d.color, dataColor);
  const base = { name: { panel: 'Panel', scrim: 'Shade', block: 'Color block', bar: 'Accent bar', rule: 'Rule', ring: 'Ring', frame: 'Mat' }[d.kind] || 'Shape', decor: `${recipeId}:${d.key}`, box: d.box };
  if (d.color === 'signal' && dataColor) base.dataColor = dataColor; // the data's own color, kept with it
  if (d.kind === 'rule') return newElement('line', { ...base, points: [[0, 0], [1, 1]], style: { stroke: color, strokeW: 2.5 * u, head: 'none', tail: 'none', shadow: false, dash: null } });
  if (d.kind === 'ring') return newElement('ellipse', { ...base, style: { fill: null, stroke: color, strokeW: 7 * u, shadow: false, gradient: null } });
  if (d.kind === 'scrim') {
    const deep = f.mode === 'light' ? fade(bgColor(f), 0.94) : 'rgba(3,6,12,0.84)';
    const clear = f.mode === 'light' ? fade(bgColor(f), 0) : 'rgba(3,6,12,0)';
    const angle = d.dir === 'right' ? 0 : 90;
    const stops = d.dir === 'up' ? [[0, clear], [0.55, deep], [1, deep]] : [[0, deep], [0.45, deep], [1, clear]];
    return newElement('rect', { ...base, style: { fill: null, gradient: { angle, stops }, stroke: null, strokeW: 0, radius: 0, shadow: false } });
  }
  const panel = d.kind === 'panel' || d.kind === 'frame';
  return newElement('rect', {
    ...base,
    style: {
      fill: color, gradient: null,
      stroke: panel && f.mode === 'light' ? f.line : d.kind === 'frame' ? f.line : null, strokeW: panel ? 1.5 * u : 0,
      radius: d.kind === 'panel' ? (f.radius || 0) * 1.3 * u : d.kind === 'frame' ? 2 * u : 0,
      shadow: d.kind === 'frame' || (d.kind === 'panel' && f.shadow),
    },
  });
}

// The words' size for a slot (in the composition's own units).
function textSize(role, slot, u, titleMax) {
  if (role === 'title') return clamp(slot.h * 0.8, 20 * u, titleMax * u);
  const t = TYPE[role];
  if (!t) return null;
  return clamp(slot.h * t[0], t[2] * u, t[1] * u);
}
// Sizes inside statistics and replay pieces follow their box's area (within limits).
const SIZE_FIELDS = ['valueSize', 'subSize', 'eyebrowSize', 'titleSize', 'padding', 'size'];
function scaledSizes(st, from, to, min = 0) {
  const f = clamp(Math.sqrt((to.w * to.h) / Math.max(1, from.w * from.h)), 0.55, 1.5);
  const out = {};
  for (const k of SIZE_FIELDS) if (typeof st[k] === 'number') out[k] = Math.max(k === 'size' ? min : 0, Math.round(st[k] * f * 10) / 10);
  return out;
}

// An element's box within its item's slot: a count over its label (66/34), a chart under its heading.
function partBox(model, p, id, u) {
  const s = p.box;
  if (p.role === 'count') {
    const pair = model.items.count.find((it) => it.ids.includes(id));
    return round(pair.ids[1] === id ? { x: s.x, y: s.y + s.h * 0.66, w: s.w, h: s.h * 0.34 } : { x: s.x, y: s.y, w: s.w, h: s.h * 0.66 });
  }
  if (p.role === 'chart') {
    const pair = model.items.chart?.find((it) => it.ids.includes(id));
    if (pair?.ids.length === 2) {
      const hh = Math.min(s.h * 0.22, 34 * u);
      return round(pair.ids[1] === id ? { x: s.x, y: s.y, w: s.w, h: hh } : { x: s.x, y: s.y + hh + 4 * u, w: s.w, h: s.h - hh - 4 * u });
    }
  }
  return s;
}

const MOTION_ROLES = new Set(['title', 'subtitle', 'kicker', 'clock', 'count', 'ticker', 'card', 'brand']);

// doc: the piece; recipe; family: a style family (null: keep each element's look);
// locks: { branding, fonts, colors, media, text, maps, motion }; restyle: apply the family's look.
// extents: { [map id]: lon/lat bounds of the weather it shows } (a forecast's areas: Studio knows
// them; the document doesn't). A map is framed on its weather (views.js frameOn).
export function layoutPiece(doc, { recipe, family, params = {}, locks = {}, restyle = true, recipeTitle = null, empty = [], extents = {} }) {
  const model = contentModel(doc, { empty });
  const own = familyFromDoc(doc);
  const fam = family && !locks.colors ? family : own;
  const typeFam = family && !locks.fonts ? family : own;
  const [W0, H0] = [doc.canvas.w, doc.canvas.h];
  const u0 = Math.min(W0, H0) / 1080;
  const main = doc.canvas.format;
  const skip = (el) => {
    if (!el) return true;
    if (el.locked && model.roleById.get(el.id) !== 'background') return true;
    const role = model.roleById.get(el.id);
    if (locks.branding && role === 'brand') return true;
    if (locks.media && (el.type === 'image' || el.type === 'clip')) return true;
    if (locks.maps && (el.type === 'map' || el.type === 'statmap' || role === 'callout')) return true;
    return false;
  };
  const shapes = model.shapes;
  const byIdAll = new Map(doc.elements.map((e) => [e.id, e]));
  const calloutMaps = new Set(doc.elements.filter((e) => e.type === 'callout').map((e) => e.map));
  const reframes = (el) => !el.map?.link && !calloutMaps.has(el.id) && (!el.map?.replay?.camera?.mode || el.map.replay.camera.mode === 'fixed');
  const keep = new Set(doc.elements.filter((e) => skip(e)).map((e) => e.id));
  const layouts = Object.fromEntries(shapes.map((f) => {
    const [W, H] = sizeIn(doc, f);
    // What stays where it is (locked, or one of your own small pieces) is kept clear of.
    const obstacles = doc.elements
      .filter((e) => !e.hidden && e.type !== 'template' && e.type !== 'group' && !['map', 'statmap'].includes(e.type) && model.roleById.get(e.id) !== 'background' && model.roleById.get(e.id) !== 'overlay' && (keep.has(e.id) || (model.roleById.get(e.id) === 'user' && !e.parent)))
      .map((e) => boxIn(doc, e, f))
      .filter((b) => b.w * b.h < 0.25 * W * H);
    const L = arrange(model, recipe, W, H, params, { keep, obstacles });
    // Maps: framed on their weather, in the room the words leave (a new view); a map that can't
    // be (callouts sit on it, a camera group, a moving camera) is moved clear instead (view unchanged).
    const covers = [
      ...[...L.place.values()].filter((p) => !['map', 'callout'].includes(p.role)).map((p) => p.box),
      // (Only decor drawn over the maps: a mat or panel under one doesn't hide it.)
      ...L.decor.filter((d) => (d.kind === 'panel' || d.kind === 'block') && d.over).map((d) => d.box).filter((b) => b.w * b.h < 0.9 * W * H),
      ...obstacles,
    ];
    const views = new Map();
    for (const [id, p] of L.place) {
      const el = byIdAll.get(id);
      if (p.role !== 'map' || el?.type !== 'map') continue;
      if (reframes(el)) {
        const v = frameOn(weatherExtent(viewIn(doc, el, f), boxIn(doc, el, f), extents[id] || null), p.box, covers, { fill: extents[id] ? 0.88 : 1, W, H });
        if (v) {
          views.set(id, v);
          continue;
        }
      }
      const nb = clearView(viewIn(doc, el, f), p.box, covers, COVER_MAX * 0.8);
      if (nb) L.place.set(id, { ...p, box: round(nb), moved: true });
    }
    return [f, { W, H, ...L, views }];
  }));
  const L0 = layouts[main];
  const titleMax = (recipeTitle || recipe.title || 72) * (params.titleScale ?? 1);
  const dataColor = model.dataColor;
  // ---- the elements, placed and styled in the composition's own shape
  const byId = new Map(doc.elements.map((e) => [e.id, e]));
  const next = new Map();
  for (const el of doc.elements) {
    const role = model.roleById.get(el.id);
    const p = L0.place.get(el.id);
    if (!p || skip(el)) continue;
    const st = el.style || {};
    let style = {};
    // Words sized for the slot.
    if (p.role === 'count') {
      const pair = model.items.count.find((it) => it.ids.includes(el.id));
      const label = pair.ids[1] === el.id;
      const s = p.box;
      next.set(el.id, { ...el, box: partBox(model, p, el.id, u0) });
      // (Words that fit their box: shrunk, never spilling into what's below or broken mid-word.)
      style = label
        ? { size: Math.round(clamp(s.h * 0.2, 14 * u0, 24 * u0) * 10) / 10, align: p.align, fit: 'shrink', noBreak: true, lineHeight: 1.1, valign: 'top' }
        : { size: Math.round(clamp(s.h * 0.58, 30 * u0, (p.hero ? 230 : 96) * u0) * 10) / 10, align: p.align, fit: 'shrink', noBreak: true };
    } else {
      next.set(el.id, { ...el, box: partBox(model, p, el.id, u0) });
      // (Words that lead the design, a numbers-led design's facts, run larger.)
      const ts = textSize(role, partBox(model, p, el.id, u0), u0, titleMax) * (p.hero && role !== 'title' ? 1.9 : 1) || null;
      if (ts && (el.type === 'text' || ['credit', 'validity', 'designation'].includes(el.type))) {
        style.size = Math.round(ts * 10) / 10;
        style.fit = 'shrink';
        style.noBreak = true;
        if (role === 'title') style.lineHeight = 1.04;
        if (el.type !== 'designation') style.align = p.align;
        style.valign = 'middle';
        if (st.padding && !st.fill) style.padding = 0;
      }
      if (role === 'designation') style = { ...style, radius: Math.round(p.box.h / 2), padding: 8 * u0, align: 'center' };
      const prev = boxIn(doc, el, main);
      if (role === 'legend') {
        style = { ...style, ...scaledSizes(st, prev, p.box, 18) };
        if (el.source?.forecast) {
          style.layout = p.box.w / p.box.h > 2.6 ? 'horizontal' : 'vertical';
          style.align = p.align === 'center' ? 'center' : 'left';
          style.padding = st.fill || p.onMap ? 14 * u0 : 0;
        }
        if (el.source?.stat) style.layout = p.box.w / p.box.h > 2.2 ? 'horizontal' : 'vertical';
        // A post's chips and lines, laid out in a narrow box, keep to the region's side.
        if (el.source?.template) style.align = p.align;
      }
      if (['card', 'chart', 'timeline'].includes(role) && el.type !== 'value') style = { ...style, ...scaledSizes(st, prev, p.box, role === 'timeline' ? 16 * u0 : 0) };
      if (el.type === 'value') style.size = Math.round(clamp(p.box.h * 0.6, 24 * u0, 140 * u0) * 10) / 10;
      if (role === 'map' && el.type === 'map') {
        style.mask = p.hero && recipe.heroMask ? recipe.heroMask : null;
        if (p.bleed && !recipe.heroMask) Object.assign(style, { radius: 0, stroke: null, strokeW: 0 });
      }
    }
    // The look: the family's (whole) or, keeping the piece's look, only what keeps words readable.
    const onMap = p.onMap && !['map', 'callout'].includes(role);
    if (restyle) {
      const look = familyStyle(fam, role, el, { onMap });
      const typeLook = familyStyle(typeFam, role, el, { onMap });
      const merged = { ...look };
      for (const k of ['font', 'titleFont', 'weight', 'titleWeight', 'case', 'titleCase', 'letterSpacing', 'tracking']) if (k in typeLook) merged[k] = typeLook[k];
      style = { ...style, ...lockStyle(merged, { colors: locks.colors, fonts: locks.fonts }) };
      if (role === 'map' && p.bleed && !recipe.heroMask) Object.assign(style, { radius: 0, stroke: null, strokeW: 0 });
      if (role === 'map' && el.type === 'map' && style.radius != null) style.radius = style.radius * u0;
      if (role === 'map' && el.type === 'map' && style.strokeW) style.strokeW = style.strokeW * u0;
    } else if (onMap && ['credit', 'validity', 'legend', 'ticker'].includes(role) && !st.fill && !locks.colors) style.fill = own.surface;
    // On the data's color: words in ink that reads on it.
    if (p.ink === 'signal' && !locks.colors && !['map', 'chart', 'card'].includes(role)) {
      const ink = inkOn(dataColor || fam.accent);
      style.color = role === 'title' || role === 'brand' || role === 'validity' ? ink : fade(ink, 0.82);
      if (role === 'kicker') style.color = ink;
      if (role === 'designation') Object.assign(style, { color: ink === '#ffffff' ? '#111111' : '#ffffff', fill: ink, border: ink });
    }
    // A video's entrances (not its timing): the recipe's motion, unless Motion is locked.
    let anim = el.anim;
    if (doc.kind === 'video' && params.motion && !locks.motion && MOTION_ROLES.has(role) && el.type === 'text' && !el.replayRole?.match(/open|close/)) {
      anim = { ...(el.anim || {}), in: params.motion === 'none' ? { kind: 'none', dur: 0 } : { kind: params.motion, dur: 0.6 }, by: 'remix' };
      if (!anim.out) anim.out = { kind: 'none', dur: 0 };
    }
    const cur = next.get(el.id);
    next.set(el.id, { ...cur, style: { ...st, ...style }, ...(anim !== el.anim ? { anim } : {}) });
    // A map framed on its weather: its new view (the composition's own shape).
    const v = L0.views.get(el.id);
    if (v) next.set(el.id, { ...next.get(el.id), map: { ...el.map, view: v } });
  }
  // Callouts follow their map: the same spot on it, in every shape.
  const calloutBox = (el, f) => {
    const map = byId.get(el.map);
    const Lf = layouts[f];
    const p = map && Lf.place.get(map.id);
    if (!p) return null;
    const old = boxIn(doc, map, f);
    const cb = boxIn(doc, el, f);
    const k = clamp(Math.sqrt((p.box.w * p.box.h) / Math.max(1, old.w * old.h)), 0.6, 1.3);
    const w = Math.min(cb.w * k, p.box.w * 0.9);
    const h = Math.min(cb.h * k, p.box.h * 0.4);
    const rx = clamp((cb.x - old.x) / old.w, 0, 1);
    const ry = clamp((cb.y - old.y) / old.h, 0, 1);
    return round({ x: clamp(p.box.x + rx * p.box.w, p.box.x, p.box.x + p.box.w - w), y: clamp(p.box.y + ry * p.box.h, p.box.y, p.box.y + p.box.h - h), w, h });
  };
  for (const el of model.roles.callout || []) {
    if (skip(el)) continue;
    const b = calloutBox(el, main);
    if (!b) continue;
    const k = Math.sqrt((b.w * b.h) / Math.max(1, el.box.w * el.box.h));
    const look = restyle ? lockStyle(familyStyle(fam, 'callout', el), { colors: locks.colors, fonts: locks.fonts }) : {};
    next.set(el.id, { ...el, box: b, style: { ...el.style, ...look, size: Math.round((el.style?.size || 34) * clamp(k, 0.7, 1.2) * 10) / 10 } });
  }
  // Untouched elements keep everything; the background takes the family's look.
  const elements = [];
  for (const el of doc.elements) {
    const role = model.roleById.get(el.id);
    if (role === 'decor' && !el.locked) continue; // replaced by the recipe's
    if (role === 'background' && restyle && !locks.colors) {
      elements.push({ ...el, style: { ...el.style, ...familyStyle(fam, 'background', el) } });
      continue;
    }
    elements.push(next.get(el.id) || el);
  }
  // Decor: made in the main shape, placed in every shape by its key.
  const keys = [];
  for (const f of shapes) for (const d of layouts[f].decor) if (!keys.some((x) => x.key === d.key)) keys.push(d);
  const decorEls = keys.map((d) => {
    const d0 = L0.decor.find((x) => x.key === d.key) || { ...d, box: { x: 0, y: 0, w: 0, h: 0 } };
    return { el: decorElement(d0, fam, dataColor, recipe.id, u0), d };
  });
  // Drawing order: the template and background; decor under the maps (panels, blocks, mats);
  // the maps; decor over them (shades, bars on the map); then everything else in its own order
  // (the words a recipe moved onto the map, your elements, the video's opening and closing).
  const under = decorEls.filter((x) => !x.d.over).map((x) => x.el);
  const over = decorEls.filter((x) => x.d.over).map((x) => x.el);
  const isBase = (e) => e.type === 'template' || model.roleById.get(e.id) === 'background';
  const isMap = (e) => (e.type === 'map' || e.type === 'statmap') && !e.parent;
  const ordered = [...elements.filter(isBase), ...under, ...elements.filter((e) => !isBase(e) && isMap(e)), ...over, ...elements.filter((e) => !isBase(e) && !isMap(e))];
  // ---- every other shape: its own boxes, its own type scale
  const variants = { ...(doc.variants || {}) };
  for (const f of shapes) {
    if (f === main) continue;
    const Lf = layouts[f];
    const boxes = { ...(variants[f]?.boxes || {}) };
    for (const el of doc.elements) {
      if (skip(el)) continue;
      const p = Lf.place.get(el.id);
      if (!p) continue;
      boxes[el.id] = partBox(model, p, el.id, u0 * Math.min(Lf.W, Lf.H) / Math.min(W0, H0));
    }
    for (const el of model.roles.callout || []) {
      if (skip(el)) continue;
      const b = calloutBox(el, f);
      if (b) boxes[el.id] = b;
    }
    for (const { el, d } of decorEls) {
      const df = Lf.decor.find((x) => x.key === d.key);
      boxes[el.id] = df ? df.box : { x: 0, y: 0, w: 0, h: 0 };
    }
    // Old decor's boxes go with it.
    for (const id of Object.keys(boxes)) if (!ordered.some((e) => e.id === id)) delete boxes[id];
    // Each shape's own view: framed here, or as it was (when the main shape's view changed).
    const views = { ...(variants[f]?.views || {}) };
    for (const el of doc.elements) {
      if (el.type !== 'map' || skip(el)) continue;
      const v = Lf.views.get(el.id) || (L0.views.has(el.id) ? viewIn(doc, el, f) : null);
      if (v) views[el.id] = v;
    }
    variants[f] = { ...(variants[f] || {}), size: [Lf.W, Lf.H], k: Math.min(Lf.W, Lf.H) / Math.min(W0, H0), boxes, ...(Object.keys(views).length ? { views } : {}) };
  }
  const canvas = restyle && !locks.colors ? { ...doc.canvas, background: fam.bg.type === 'solid' ? { type: 'solid', color: fam.bg.color } : { type: 'gradient', angle: fam.bg.angle, stops: fam.bg.stops.map((s) => [...s]) } } : doc.canvas;
  return { ...doc, canvas, elements: ordered, variants, remix: { recipe: recipe.id, family: family && restyle ? family.id || null : doc.remix?.family || null, params: { ...params } } };
}
