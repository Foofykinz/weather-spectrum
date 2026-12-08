// Is a remixed piece still the same weather, and still readable? A candidate
// is offered only when every check passes:
//   - data: every element that shows data, words or media is still there with
//     the same binding, words, map (layers, labels on or off, roads), place on
//     the map, time window and scene; the piece's data settings are unchanged.
//     A map's view may change (framed on its weather, owner-approved
//     2026-12-08), but the weather it shows stays whole on the frame in every
//     shape ('crop'). A map's look (MAP_LOOK: basemap and colors, the areas'
//     fill opacity, which places are named and how, the marks' labels) is a
//     design's to set (library designs, 2026-12-08); its weather isn't;
//   - locks: locked elements, and locked kinds of things (branding, media,
//     maps, fonts, colors, motion), are exactly as they were;
//   - frame: required information passes the export checks (integrity.js
//     frameProblems) in every shape; nothing placed runs off the frame;
//   - room: the words and information placed don't sit on top of each other;
//   - cover: words and panels don't hide the weather a map shows (views.js
//     weatherExtent: its data's bounds, else its view; as Studio's maps fit it).
//
// validateRemix(before, after, { locks, extents }) -> [{ check, id?, shape?, message }]
// extents: { [map id]: lon/lat bounds of its weather } (as layoutPiece takes them).
// No DOM: tested in Node (scripts/test-remix.mjs).

import { boxIn, sizeIn } from '../document.js';
import { frameProblems, rgbaOf, over } from '../integrity.js';
import { roleOf } from './roles.js';
import { viewIn, viewBox, coveredShare, weatherExtent, rectIn } from './views.js';
import { COLOR_FIELDS, FONT_FIELDS } from './styles.js';

// What an element shows (never changed by a remix).
export const DATA_KEYS = ['type', 'source', 'bind', 'data', 'text', 'at', 'map', 'replay', 'asset', 'time', 'scene', 'replayRole', 'hidden', 'statRole', 'dataColor', 'trimIn', 'clipDur', 'sound', 'chart', 'smap', 'card', 'label', 'sub', 'note', 'title', 'parent'];
// The piece's own data (never changed by a remix).
export const DOC_DATA_KEYS = ['replay', 'statsTemplate', 'replayTemplate', 'integrity', 'maps', 'bindings', 'assets', 'scenes', 'timeline', 'captions', 'audio', 'kind'];
// What's placed by a recipe and has to keep clear of the others.
const ROOMY = new Set(['kicker', 'title', 'subtitle', 'fact', 'legend', 'card', 'chart', 'clock', 'count', 'countLabel', 'chartLabel', 'ticker', 'timeline', 'validity', 'designation', 'credit', 'brand']);

const J = (v) => JSON.stringify(v ?? null);
const pick = (o, keys) => Object.fromEntries(keys.filter((k) => o?.[k] !== undefined).map((k) => [k, o[k]]));
// What an element shows, less a map's view (checked as the weather staying whole instead).
// A map's look, not its data: a design may set these (the legend follows areaOpacity).
export const MAP_LOOK = ['view', 'basemap', 'look', 'areaOpacity', 'places', 'placeCount', 'contextCount', 'labelSize', 'contextSize', 'labelFont', 'marks', 'stateLabels', 'cityScale', 'cityThin', 'layering'];
const dataOf = (el) => {
  const d = pick(el, DATA_KEYS);
  if (d.map && el.type === 'map') d.map = Object.fromEntries(Object.entries(d.map).filter(([k]) => !MAP_LOOK.includes(k)));
  return d;
};
const area = (b) => Math.max(0, b.w) * Math.max(0, b.h);
const overlap = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
const shapesOf = (doc) => [doc.canvas.format, ...Object.keys(doc.variants || {}).filter((f) => f !== doc.canvas.format)];

// The color behind an element in a shape (for the contrast check): the topmost
// box drawn under it that holds its middle; over a map: unknown (null).
export function behindIn(doc, el, f) {
  const els = doc.elements;
  const i = els.findIndex((e) => e.id === el.id);
  const b = boxIn(doc, el, f);
  const cx = b.x + b.w / 2;
  const cy = b.y + b.h / 2;
  const bg = doc.canvas.background;
  let color = rgbaOf(bg?.type === 'solid' ? bg.color : bg?.stops?.[Math.floor((bg?.stops?.length || 1) / 2)]?.[1]) || [11, 18, 32, 1];
  let base = color.slice(0, 3);
  for (let j = 0; j < (i < 0 ? els.length : i); j++) {
    const e = els[j];
    if (e.hidden || e.type === 'template' || !['rect', 'map', 'statmap', 'ellipse'].includes(e.type)) continue;
    const eb = boxIn(doc, e, f);
    if (!(cx >= eb.x && cx <= eb.x + eb.w && cy >= eb.y && cy <= eb.y + eb.h)) continue;
    if (e.type === 'map') return null; // (imagery and data: unknown)
    const st = e.style || {};
    const g = st.gradient?.stops;
    // A gradient: the color where the middle of the element falls along it (roughly).
    const c = g ? rgbaOf(g[Math.min(g.length - 1, Math.round(((g[0][0] + g[g.length - 1][0]) / 2) * (g.length - 1)))][1]) : rgbaOf(st.fill);
    if (c) base = over(c, base);
  }
  return base;
}

// Where a map's weather lands in the frame (clipped to the map and the frame).
// ext: its weather (lon/lat); by default, its view (what was framed).
export function viewRect(doc, el, f, box = boxIn(doc, el, f), ext = null) {
  const v = viewIn(doc, el, f);
  const vb = ext ? rectIn(v, ext, box) : viewBox(v, box);
  if (!vb) return null;
  const [w, h] = sizeIn(doc, f);
  const l = Math.max(vb.x, box.x, 0), t = Math.max(vb.y, box.y, 0);
  const r = Math.min(vb.x + vb.w, box.x + box.w, w), b = Math.min(vb.y + vb.h, box.y + box.h, h);
  return r > l && b > t ? { x: l, y: t, w: r - l, h: b - t } : null;
}
// How much of a framed view words may cover (a margin's worth: views are framed with room around the weather).
export const COVER_MAX = 0.12;

// Frame and room problems of a piece on its own (what a remix may not add to).
// extentOf(el, f): a map's weather (lon/lat) in shape f; by default, its view.
export function layoutProblems(doc, { extentOf = () => null } = {}) {
  const out = [];
  for (const f of shapesOf(doc)) {
    const [w, h] = sizeIn(doc, f);
    const els = doc.elements.filter((e) => e.type !== 'template').map((e) => ({ ...e, box: boxIn(doc, e, f) }));
    for (const p of frameProblems({ doc, size: [w, h], format: f, elements: els, background: (el) => behindIn(doc, el, f) })) out.push({ check: 'frame', message: p.message, id: p.id, shape: f });
    const roomy = els.filter((e) => !e.hidden && ROOMY.has(roleOf(e, doc)));
    for (const e of roomy) {
      const b = e.box;
      if (b.x < -2 || b.y < -2 || b.x + b.w > w + 2 || b.y + b.h > h + 2) out.push({ check: 'frame', message: `${e.name || e.type} runs off the frame in ${f}.`, id: e.id, shape: f });
    }
    for (let i = 0; i < roomy.length; i++)
      for (let j = i + 1; j < roomy.length; j++) {
        const a = roomy[i].box;
        const b = roomy[j].box;
        if (overlap(a, b) > 0.08 * Math.min(area(a), area(b)) + 1) out.push({ check: 'room', message: `${roomy[i].name || roomy[i].type} and ${roomy[j].name || roomy[j].type} overlap in ${f}.`, id: roomy[j].id, pair: [roomy[i].id, roomy[j].id].sort().join('+'), shape: f });
      }
    // Cover: what's drawn over a map's framed view (words, and the panels behind them).
    for (const [i, m] of els.entries()) {
      if (m.type !== 'map' || m.hidden) continue;
      const ext = extentOf(m, f);
      const vr = viewRect(doc, m, f, m.box, ext);
      if (!vr) continue;
      // The weather stays whole: inside the map and the frame (a pixel or two's give). (A starting
      // point's closer view shows part of it by design, captioned as such: its overview shows it whole.)
      if (ext && !m.startInset) {
        const full = rectIn(viewIn(doc, m, f), ext, m.box);
        const tol = 2 + 0.004 * Math.max(w, h);
        if (full && (full.x < Math.max(m.box.x, 0) - tol || full.y < Math.max(m.box.y, 0) - tol || full.x + full.w > Math.min(m.box.x + m.box.w, w) + tol || full.y + full.h > Math.min(m.box.y + m.box.h, h) + tol)) out.push({ check: 'crop', message: `${m.name || 'The map'} crops its weather in ${f}.`, id: m.id, shape: f });
      }
      const over = els.slice(i + 1).filter((e) => {
        if (e.hidden) return false;
        const role = roleOf(e, doc);
        const panel = role === 'decor' && e.type === 'rect' && !e.style?.gradient && !!e.style?.fill && area(e.box) < 0.9 * w * h;
        return (ROOMY.has(role) || panel) && overlap(e.box, vr) > 0;
      });
      const share = coveredShare(vr, over.map((e) => e.box));
      if (share > COVER_MAX) out.push({ check: 'cover', message: `Words cover ${Math.round(share * 100)}% of ${m.name || 'the map'}'s weather in ${f}.`, id: m.id, shape: f });
    }
  }
  return out;
}
// A problem the piece already had (the same check, element or pair, and shape) isn't the remix's.
const sig = (p) => `${p.check}|${p.pair || p.id || ''}|${p.shape || ''}|${p.check === 'frame' ? p.message.replace(/[\d.]+/g, '#') : ''}`;

export function validateRemix(before, after, { locks = {}, baseline = null, extents = {} } = {}) {
  const out = [];
  const add = (check, message, extra = {}) => out.push({ check, message, ...extra });
  const afterById = new Map(after.elements.map((e) => [e.id, e]));
  // ---- data
  for (const k of DOC_DATA_KEYS) if (J(before[k]) !== J(after[k])) add('data', `The piece's ${k} changed.`);
  // (Views: the weather staying whole is checked with the frame, below.)
  const beforeById = new Map(before.elements.map((e) => [e.id, e]));
  const extentOf = (m, f) => {
    const b = beforeById.get(m.id);
    return b && b.type === 'map' ? weatherExtent(viewIn(before, b, f), boxIn(before, b, f), extents[m.id] || null) : null;
  };
  for (const el of before.elements) {
    const role = roleOf(el, before);
    const a = afterById.get(el.id);
    // (Decor, and a design's second part of the times: replaced on purpose; the times stay shown,
    // which the frame checks hold.)
    if ((role === 'decor' || el.libraryPart) && !el.locked) continue;
    if (!a) {
      add('data', `${el.name || el.type} is missing.`, { id: el.id });
      continue;
    }
    if (J(dataOf(el)) !== J(dataOf(a))) add('data', `${el.name || el.type}'s data changed.`, { id: el.id });
    if (locks.motion && J(el.anim) !== J(a.anim)) add('lock', `${el.name || el.type}'s motion changed (Motion is locked).`, { id: el.id });
    // An animation's timing (its exit, its keyframes) is never a remix's to change.
    if (J(el.anim?.out) !== J(a.anim?.out) && el.anim?.out) add('data', `${el.name || el.type}'s exit changed.`, { id: el.id });
    if (J(el.anim?.keys) !== J(a.anim?.keys)) add('data', `${el.name || el.type}'s keyframes changed.`, { id: el.id });
    // ---- locks
    const lockedWhole = (el.locked && role !== 'background') || (locks.branding && role === 'brand') || (locks.media && (el.type === 'image' || el.type === 'clip')) || (locks.maps && (el.type === 'map' || el.type === 'statmap' || role === 'callout'));
    if (lockedWhole) {
      const same = J(el) === J(a) && shapesOf(before).every((f) => f === before.canvas.format || J(before.variants?.[f]?.boxes?.[el.id]) === J(after.variants?.[f]?.boxes?.[el.id]));
      if (!same) add('lock', `${el.name || el.type} is locked but changed.`, { id: el.id });
    }
    if (locks.fonts && J(pick(el.style, FONT_FIELDS)) !== J(pick(a.style, FONT_FIELDS))) add('lock', `${el.name || el.type}'s type changed (Fonts are locked).`, { id: el.id });
    if (locks.colors && J(pick(el.style, COLOR_FIELDS)) !== J(pick(a.style, COLOR_FIELDS))) add('lock', `${el.name || el.type}'s colors changed (Colors are locked).`, { id: el.id });
  }
  if (locks.colors && J(before.canvas.background) !== J(after.canvas.background)) add('lock', 'The background changed (Colors are locked).');
  // ---- frame and room, in every shape: only what the remix adds
  const had = new Set((baseline || layoutProblems(before, { extentOf })).map(sig));
  for (const p of layoutProblems(after, { extentOf })) if (!had.has(sig(p))) out.push(p);
  return out;
}
