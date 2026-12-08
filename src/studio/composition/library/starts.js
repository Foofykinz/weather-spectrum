// Starting points: a graphic type's approved, sparse designs (docs/studio-starting-points-plan.md).
// A starting point places a piece's own parts (the template's map, legend, callouts, credit; your
// brand) and a headline and a description that are yours: "Headline here" and "Description here"
// until you type, or insert official text. Switching between starting points keeps your words,
// brand and anything you added; the weather is never changed.
//
// startsFor(template) -> the starting points of a template (Studio's template id), or []
// applyStart(doc, design, { weather, locks, template }) -> { doc, problems }
//   weather: the lon/lat box of the weather the template shows (posts.js parts.extent), or null:
//   the map's own view is framed instead (as it was the first time, kept on the map as
//   startExtent, so switching back and forth never drifts). locks: Remix's (colors, fonts,
//   branding, maps). template: what the graphic's data asks of every design (startList.js PROFILES).
//   ids: { headline, description } -- the placeholders' ids when they're added (Remix's alternatives
//   share them, so your piece's parts are the same parts in every one).
// A warning's graphic keeps the alert's own name as its headline (still bound to the alert).
// The first time, the template's own title, second line, facts and header band are hidden, not
// deleted: they stay in Layers, bound to the data, for you to show again. A legend a design doesn't
// show is hidden the same way, and comes back with a design that shows it.
// No DOM: tested in Node (scripts/test-library.mjs).

import { newElement, sizeIn, boxIn } from '../document.js';
import { lockStyle } from '../remix/styles.js';
import { viewIn, rectIn } from '../remix/views.js';
import { kindOf } from '../remix/roles.js';
import { paneRects } from '../../layouts.js';
import { lonLatToWorld, worldToLonLat } from '../../projection.js';
import { roomView } from './index.js';
import { startOf, startProfile } from './startList.js';

export { startsFor, startDesign, startOf, startProfile } from './startList.js';

export const PLACEHOLDER = { headline: 'Headline here', description: 'Description here' };
const round = (b) => ({ x: Math.round(b.x * 10) / 10, y: Math.round(b.y * 10) / 10, w: Math.round(b.w * 10) / 10, h: Math.round(b.h * 10) / 10 });
const shapesOf = (doc) => [doc.canvas.format, ...Object.keys(doc.variants || {}).filter((f) => f !== doc.canvas.format)];
const templateMap = (e) => e.type === 'map' && !e.parent && (e.map?.layers || []).some((l) => l.template);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const TEMPLATE_WORDS = ['title', 'subtitle', 'fact'];
const TEMPLATE_BANDS = ['Header band', 'Accent bar']; // a briefing's title band (briefingParts)

// A key that is one row of swatches (a post's legend) is as tall as that row; its panel shrinks
// with it, toward the side it sits on (the drawing: posts.js drawPostLegend, 44 a row at 28 px).
function keyedFor(keyed, style, oneRow) {
  if (!oneRow) return keyed;
  const h = Math.ceil((52 * (style.size || 20)) / 28) + 6;
  const d = Math.max(0, keyed.key.h - h);
  const top = keyed.anchor === 'top';
  const key = { ...keyed.key, y: top ? keyed.key.y : keyed.key.y + d, h: keyed.key.h - d };
  const decor = (keyed.decor || []).map((x) => (x.panel ? { ...x, box: { ...x.box, y: top ? x.box.y : x.box.y + d, h: x.box.h - d } } : x));
  return { ...keyed, key, decor };
}

// A lon/lat box cropped about its middle to a rectangle's proportions (Web Mercator).
function cropTo(ext, r) {
  const [x0, y0] = lonLatToWorld([ext.w, ext.s]);
  const [x1, y1] = lonLatToWorld([ext.e, ext.n]);
  const w = x1 - x0;
  const h = y1 - y0;
  const want = r.w / Math.max(1, r.h);
  const [cw, ch] = w / h > want ? [h * want, h] : [w, w / want];
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  const [W, S] = worldToLonLat([cx - cw / 2, cy - ch / 2]);
  const [E, N] = worldToLonLat([cx + cw / 2, cy + ch / 2]);
  return { w: W, e: E, s: S, n: N };
}

// A callout's box beside its place [lon, lat] on a map (view in box), inside room; or null.
function calloutNear(at, view, box, room, w, h) {
  if (!Array.isArray(at)) return null;
  const p = rectIn(view, { w: at[0], e: at[0], s: at[1], n: at[1] }, box);
  if (!p) return null;
  const g = 28;
  const tries = [
    [p.x + g, p.y - h - g],
    [p.x - g - w, p.y - h - g],
    [p.x + g, p.y + g],
    [p.x - g - w, p.y + g],
  ];
  const inRoom = ([x, y]) => x >= room.x && y >= room.y && x + w <= room.x + room.w && y + h <= room.y + room.h;
  const [x, y] = tries.find(inRoom) || [clamp(tries[0][0], room.x, room.x + room.w - w), clamp(tries[0][1], room.y, room.y + room.h - h)];
  return { x, y, w, h };
}

export function applyStart(doc, design, { weather = null, locks = {}, template = null, ids = {} } = {}) {
  const main = doc.canvas.format;
  const shapes = shapesOf(doc);
  const missing = shapes.find((f) => !design.shapes[f]);
  if (missing) return { doc: null, problems: [{ check: 'fit', message: `${design.name} has no ${missing} layout.` }] };
  const maps0 = doc.elements.filter(templateMap);
  if (!maps0.length) return { doc: null, problems: [{ check: 'fit', message: 'A starting point needs the template’s map.' }] };
  const profile = startProfile(template);
  const briefing = kindOf(doc) === 'briefing';
  const first = !startOf(doc);
  const S = design.styles;
  const styled = (patch) => lockStyle(patch || {}, { colors: !!locks.colors, fonts: !!locks.fonts });
  const els = doc.elements.map((e) => ({ ...e }));
  const find = (ok) => els.find(ok) || null;
  const bg = find((e) => e.role === 'background');
  const legend = find((e) => e.type === 'legend' && e.source?.template);
  const credit = find((e) => e.type === 'credit' && e.source?.template === 'credit');
  const brand = find((e) => !e.parent && ((e.type === 'text' && e.source?.brand) || (e.type === 'image' && e.asset === 'brand:logo')));
  const maps = maps0.map((m) => els.find((e) => e.id === m.id));
  const mapEl = maps[0];
  const callouts = els.filter((e) => e.type === 'callout' && maps.some((m) => m.id === e.map));
  let headline = find((e) => e.startRole === 'headline');
  let description = find((e) => e.startRole === 'description');
  // A warning's own name is its headline (bound to the alert: startList.js PROFILES headline).
  if (!headline && profile.headline === 'template') {
    const t = find((e) => e.type === 'text' && e.source?.template === 'title' && !e.locked);
    if (t) Object.assign((headline = t), { startRole: 'headline', hidden: false, startHidden: false });
  }
  const added = [];
  if (!headline) added.push((headline = newElement('text', { ...(ids.headline ? { id: ids.headline } : {}), name: 'Headline', startRole: 'headline', text: PLACEHOLDER.headline, box: { x: 0, y: 0, w: 100, h: 100 }, style: {} })));
  if (!description) added.push((description = newElement('text', { ...(ids.description ? { id: ids.description } : {}), name: 'Description', startRole: 'description', text: PLACEHOLDER.description, box: { x: 0, y: 0, w: 100, h: 100 }, style: {} })));
  // The template's own words and title band: hidden the first time (still bound, in Layers).
  if (first)
    for (const e of els) {
      const words = e.type === 'text' && TEMPLATE_WORDS.includes(e.source?.template);
      const band = e.type === 'rect' && !e.decor && !e.locked && TEMPLATE_BANDS.includes(e.name);
      if ((words || band) && !e.hidden && e !== headline) Object.assign(e, { hidden: true, startHidden: true });
    }
  // The legend: shown and placed where the design has a place for it (or the graphic's key must
  // show: its keyed place); hidden where it hasn't, when a starting point put it there (or the
  // template did): a legend you showed yourself stays.
  const mustKey = profile.key === 'always';
  const legendIn = !!(legend && !legend.locked && (S.legend || mustKey));
  // The design's keyed place: when it has no legend place, or the key carries a briefing's facts.
  const keyedIn = legendIn && (!S.legend || briefing);
  if (legend && !legend.locked) {
    if (legendIn && legend.startHidden) Object.assign(legend, { hidden: false, startHidden: false });
    else if (!legendIn && !legend.hidden && (first || legend.startPlaced)) Object.assign(legend, { hidden: true, startHidden: true, startPlaced: false });
  }
  const keyStyle = keyedIn ? S.key || S.legend : S.legend;
  const keepBrand = !brand || brand.locked || locks.branding;
  const keepMap = mapEl.locked || locks.maps;
  // The weather each map frames: the template's (its features), else the map's own view the
  // first time a starting point framed it.
  // (A view moved since, by you or by the data, is framed afresh: startView is the one set here.)
  const same = (a, b) => !!a && !!b && ['w', 'e', 's', 'n'].every((k) => a[k] === b[k]);
  const extentOf = (m) => (maps.length === 1 && weather) || (same(m.startView, m.map?.view) ? m.startExtent : null) || viewIn(doc, m, main);
  if (!keepMap) for (const m of maps) m.startExtent = extentOf(m);

  // Looks (a Colors or Fonts lock keeps those).
  // (The template's background comes locked: it's the page, and a design restyles it, as Remix
  // always has; a Colors lock keeps it.)
  if (bg && !locks.colors) bg.style = { ...bg.style, ...S.background };
  if (!keepMap)
    for (const m of maps) {
      m.style = { ...m.style, ...styled(S.map.style) };
      if (!locks.colors && profile.basemap !== 'keep') m.map = { ...m.map, ...S.map.map };
    }
  for (const [el, key] of [[headline, 'headline'], [description, 'description'], [credit, 'credit']]) if (el && !el.locked) el.style = { ...el.style, ...styled(S[key]) };
  if (legendIn) legend.style = { ...legend.style, ...styled(keyStyle) };
  if (!keepBrand && brand.type === 'text') brand.style = { ...brand.style, ...styled(S.brand) };

  // Places, in every shape; the map framed on the weather in the design's room for it.
  const layoutIn = (f) => {
    const L = design.shapes[f];
    if (!keyedIn || !L.keyed) return { L, decor: L.decor || [] };
    const K = keyedFor(L.keyed, keyStyle || {}, !briefing);
    const decor = [...(L.decor || []).filter((d) => !K.decor.some((x) => x.name === d.name)), ...K.decor];
    return { L: { ...L, map: { ...L.map, box: K.map || L.map.box, room: K.room || L.map.room }, legend: K.key }, decor };
  };
  const variants = structuredClone(doc.variants || {});
  const [W0, H0] = sizeIn(doc, main);
  const names = [];
  for (const f of shapes) for (const d of layoutIn(f).decor) if (!names.some((n) => n.name === d.name)) names.push(d);
  const decor = names.map((d) => ({
    d,
    el: d.line
      ? newElement('line', { name: d.name, decor: true, box: { x: 0, y: 0, w: 0, h: 0 }, points: [[0, 0], [1, 0]], style: { stroke: '#ffffff', strokeW: 2, head: 'none', tail: 'none', shadow: false, dash: null, ...d.style } })
      : newElement('rect', { name: d.name, decor: true, box: { x: 0, y: 0, w: 0, h: 0 }, style: { fill: null, gradient: null, stroke: null, strokeW: 0, radius: 0, shadow: false, ...d.style } }),
  }));
  for (const f of shapes) {
    const { L, decor: dec } = layoutIn(f);
    const [W, H] = sizeIn(doc, f);
    if (f !== main) variants[f] = { ...(variants[f] || {}), size: [W, H], k: Math.min(W, H) / Math.min(W0, H0), boxes: { ...(variants[f]?.boxes || {}) }, views: { ...(variants[f]?.views || {}) } };
    const set = (el, b, page = false) => {
      if (!el || !b || (el.locked && !page)) return;
      if (f === main) el.box = round(b);
      else variants[f].boxes[el.id] = round(b);
    };
    set(bg, { x: 0, y: 0, w: W, h: H }, true);
    if (!keepMap) {
      // Callouts keep their spot on their map (measured before it moves).
      const was = new Map(maps.map((m) => [m.id, boxIn(doc, maps0.find((x) => x.id === m.id), f)]));
      const panes = maps.length === 1 ? [L.map.box] : paneRects(L.map.box, maps.length);
      maps.forEach((m, i) => {
        const box = panes[i];
        const room = maps.length === 1 ? L.map.room || box : box;
        set(m, box);
        const ext0 = extentOf(m);
        // An image that is the map (Satellite) fills its room: cropped to it, never framed with
        // the dark beyond the image's edge around it.
        const ext = ext0 && profile.frame === 'fill' ? cropTo(ext0, room) : ext0;
        const fill = profile.frame === 'fill' ? 1 : maps.length === 1 ? L.map.fill ?? 0.9 : 1;
        const view = ext ? roomView(ext, box, room, fill) : viewIn(doc, m, f);
        if (f === main) Object.assign(m, { map: { ...m.map, view }, startView: view });
        else variants[f].views[m.id] = view;
      });
      // Callouts sit beside their place, in the room the weather is framed in (clear of the
      // design's words, key and panels): the first corner around the place that fits.
      for (const c of callouts) {
        if (c.locked) continue;
        const i = maps.findIndex((m) => m.id === c.map);
        const nb = panes[i];
        const old = was.get(c.map);
        const cb = boxIn(doc, doc.elements.find((e) => e.id === c.id), f);
        const view = f === main ? maps[i].map.view : variants[f].views[maps[i].id];
        if (!old || !nb || !cb || !view) continue;
        const room = maps.length === 1 ? L.map.room || nb : nb;
        const k = clamp(Math.sqrt((nb.w * nb.h) / Math.max(1, old.w * old.h)), 0.6, 1.3);
        const w = Math.min(cb.w * k, room.w * 0.9);
        const h = Math.min(cb.h * k, room.h * 0.4);
        set(c, calloutNear(c.at, view, nb, room, w, h) || { x: room.x + (room.w - w) / 2, y: room.y, w, h });
      }
    }
    set(headline, L.headline);
    set(description, L.description);
    if (legendIn) set(legend, L.legend);
    if (!keepBrand) set(brand, L.brand);
    set(credit, L.credit);
    for (const { d, el } of decor) set(el, dec.find((x) => x.name === d.name)?.box || { x: 0, y: 0, w: 0, h: 0 });
  }
  if (legendIn) Object.assign(legend, { startPlaced: true });
  // Drawing order: background, cards, the maps and their callouts, shades over them, rules, the
  // design's words, then the rest of yours as it was (earlier decor that isn't locked goes: this
  // design's replaces it).
  const gone = new Set(els.filter((e) => e.decor && !e.locked).map((e) => e.id));
  const under = decor.filter(({ d }) => !d.over && !d.line).map((x) => x.el);
  const over = decor.filter(({ d }) => d.over && !d.line).map((x) => x.el);
  const lines = decor.filter(({ d }) => d.line).map((x) => x.el);
  const head = [bg, ...under, ...maps, ...over, ...callouts, ...lines, legendIn ? legend : null, headline, description, keepBrand ? null : brand, credit].filter(Boolean);
  const used = new Set(head.map((e) => e.id));
  const rest = [...els, ...added].filter((e) => !used.has(e.id) && !gone.has(e.id));
  for (const f of Object.keys(variants)) if (variants[f]?.boxes) for (const id of gone) delete variants[f].boxes[id];
  const canvas = bg && !locks.colors ? { ...doc.canvas, background: { type: 'solid', color: S.background.fill } } : doc.canvas;
  const next = { ...doc, canvas, elements: [...head, ...rest], variants, remix: { ...(doc.remix || {}), library: `start:${design.id}`, recipe: null, family: null, params: {}, treatments: {} } };
  return { doc: next, problems: [] };
}
