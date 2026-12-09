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
// A warning's graphic keeps the alert's own name as its headline (still bound to the alert); a
// custom forecast keeps the title you gave it, and its designation and times go in each design's
// places for them (graphicStarts.js fc), the weather framed clear of them.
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

import { startsFor as namesFor } from './startList.js';
import { GRAPHIC_STARTS } from './graphicStarts.js';
export { startOf, startProfile } from './startList.js';
// The designs themselves (Studio's list, startList.js, has their names).
export const startsFor = (template) => (namesFor(template).length ? GRAPHIC_STARTS : []);
export const startDesign = (template, id) => startsFor(template).find((d) => d.id === id) || null;

export const PLACEHOLDER = { headline: 'Headline here', description: 'Description here' };
const round = (b) => ({ x: Math.round(b.x * 10) / 10, y: Math.round(b.y * 10) / 10, w: Math.round(b.w * 10) / 10, h: Math.round(b.h * 10) / 10 });
const shapesOf = (doc) => [doc.canvas.format, ...Object.keys(doc.variants || {}).filter((f) => f !== doc.canvas.format)];
// (A graphic's map shows its template's data; a custom forecast's, your drawing.)
// (A design's closer view, a second map of the same data, is never the piece's own map: startInset.)
const templateMap = (e) => e.type === 'map' && !e.parent && !e.startInset && ((e.map?.layers || []).some((l) => l.template || l.forecast) || !!e.map?.replay);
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

// A room made clear of boxes over it (a forecast's designation and times): cut from the side
// that keeps the most of it.
function clearOf(room, covers) {
  let r = room;
  const g = 12;
  for (const c of covers) {
    if (!c || c.x >= r.x + r.w || c.x + c.w <= r.x || c.y >= r.y + r.h || c.y + c.h <= r.y) continue;
    const opts = [
      { ...r, y: c.y + c.h + g, h: r.y + r.h - (c.y + c.h + g) },
      { ...r, h: c.y - g - r.y },
      { ...r, x: c.x + c.w + g, w: r.x + r.w - (c.x + c.w + g) },
      { ...r, w: c.x - g - r.x },
    ].filter((o) => o.w > 0 && o.h > 0);
    if (opts.length) r = opts.reduce((a, b) => (b.w * b.h > a.w * a.h ? b : a));
  }
  return r;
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

export function applyStart(doc, picked, { weather = null, locks = {}, template = null, ids = {} } = {}) {
  // (Studio passes the name it listed; the design is the one of that id.)
  const design = picked?.shapes ? picked : GRAPHIC_STARTS.find((d) => d.id === picked?.id);
  if (!design) return { doc: null, problems: [{ check: 'fit', message: 'That starting point isn’t available.' }] };
  const main = doc.canvas.format;
  const shapes = shapesOf(doc);
  const missing = shapes.find((f) => !design.shapes[f]);
  if (missing) return { doc: null, problems: [{ check: 'fit', message: `${design.name} has no ${missing} layout.` }] };
  const maps0 = doc.elements.filter(templateMap);
  if (!maps0.length) return { doc: null, problems: [{ check: 'fit', message: 'A starting point needs the template’s map.' }] };
  const profile = startProfile(template);
  const briefing = kindOf(doc) === 'briefing';
  const forecast = !!profile.forecast;
  const frame = !!profile.timeFrame;
  // (A time frame's parts are the ones its template made: doc.replayTemplate.ids.)
  const made = new Set(doc.replayTemplate?.ids || []);
  // A forecast's designation and times go in each design's own places for them (every shape).
  if (forecast) {
    const none = shapes.find((f) => !design.shapes[f].fc?.times || !design.shapes[f].fc?.badge);
    if (none) return { doc: null, problems: [{ check: 'fit', message: `${design.name} has no place for a forecast's times in ${none}.` }] };
  }
  const first = !startOf(doc);
  const S = design.styles;
  const styled = (patch) => lockStyle(patch || {}, { colors: !!locks.colors, fonts: !!locks.fonts });
  const els = doc.elements.map((e) => ({ ...e }));
  const find = (ok) => els.find(ok) || null;
  const bg = find((e) => e.role === 'background');
  const legend = find((e) => !e.parent && ((e.type === 'legend' && (e.source?.template || (forecast && e.source?.forecast))) || (frame && e.type === 'replay' && e.replay?.kind === 'legend')));
  const credit = find((e) => !e.parent && e.type === 'credit' && (e.source?.template === 'credit' || e.source?.forecast === 'credit' || (frame && e.source?.replay)));
  // A time frame's number and its words.
  const total = frame ? find((e) => !e.parent && e.type === 'text' && e.source?.replay === 'total') : null;
  const totalWords = frame ? find((e) => !e.parent && e.type === 'text' && e.source?.replay === 'totalWords') : null;
  // (An approved forecast design may show the times as two parts: here they're one again, issued and valid.)
  // A template's map graphic: its second line is its time (radar at 7:12 AM, the rain's valid period,
  // the storm day). It stays, as the times, in the design's place for them (L7: a piece always says
  // when; the headline and description take the template's other words' places).
  const timeLine = !forecast && !frame && !profile.ownTime && shapes.every((f) => design.shapes[f].fc?.badge) ? find((e) => !e.parent && e.type === 'text' && e.source?.template === 'subtitle' && !e.locked) : null;
  const times = forecast ? find((e) => !e.parent && e.type === 'validity' && e.source?.forecast && !e.libraryPart) : frame ? find((e) => !e.parent && e.type === 'text' && e.source?.replay === 'frameLine') : timeLine;
  const badge = forecast ? find((e) => !e.parent && e.type === 'designation' && e.source?.forecast) : null;
  const brand = find((e) => !e.parent && ((e.type === 'text' && e.source?.brand) || (e.type === 'image' && e.asset === 'brand:logo')));
  const maps = maps0.map((m) => els.find((e) => e.id === m.id));
  const mapEl = maps[0];
  const callouts = els.filter((e) => e.type === 'callout' && maps.some((m) => m.id === e.map));
  let headline = find((e) => e.startRole === 'headline');
  let description = find((e) => e.startRole === 'description');
  // A time frame: its date (the title its template wrote) is the headline, and its note, how to
  // read the map (bound), the description.
  if (frame && !headline) {
    const t = find((e) => made.has(e.id) && e.type === 'text' && !e.source && e.name === 'Title' && !e.locked);
    if (t) Object.assign((headline = t), { startRole: 'headline', hidden: false, startHidden: false });
  }
  if (frame && !description) {
    const n = find((e) => e.type === 'text' && e.source?.replay === 'note' && !e.locked);
    if (n) Object.assign((description = n), { startRole: 'description', hidden: false, startHidden: false });
  }
  // A warning's own name is its headline (bound to the alert: startList.js PROFILES headline); a
  // forecast's title is the one you gave it (bound to the forecast).
  if (!headline && profile.headline === 'template') {
    const t = find((e) => e.type === 'text' && (e.source?.template === 'title' || (forecast && e.source?.forecast === 'title')) && !e.locked);
    if (t) Object.assign((headline = t), { startRole: 'headline', hidden: false, startHidden: false });
  }
  // (Words of a starting point a library design put away come back.)
  for (const e of [headline, description]) if (e?.libHidden) Object.assign(e, { hidden: false, libHidden: false });
  if (timeLine && (timeLine.startHidden || timeLine.libHidden)) Object.assign(timeLine, { hidden: false, startHidden: false, libHidden: false });
  const added = [];
  if (!headline) added.push((headline = newElement('text', { ...(ids.headline ? { id: ids.headline } : {}), name: 'Headline', startRole: 'headline', text: PLACEHOLDER.headline, placeholder: PLACEHOLDER.headline, box: { x: 0, y: 0, w: 100, h: 100 }, style: {} })));
  if (!description) added.push((description = newElement('text', { ...(ids.description ? { id: ids.description } : {}), name: 'Description', startRole: 'description', text: PLACEHOLDER.description, placeholder: PLACEHOLDER.description, box: { x: 0, y: 0, w: 100, h: 100 }, style: {} })));
  // The template's own words and title band: hidden the first time (still bound, in Layers). A time
  // frame's other parts (the kicker, the other counts, the busiest hour, the chart, the states) too.
  const kept = new Set([legend, credit, brand, total, totalWords, times, ...maps0].filter(Boolean).map((e) => e.id));
  if (first)
    for (const e of els) {
      if (frame && made.has(e.id) && e.type !== 'template' && !kept.has(e.id) && !e.hidden && !e.locked && e !== headline && e !== description) Object.assign(e, { hidden: true, startHidden: true });
      const words = e.type === 'text' && (TEMPLATE_WORDS.includes(e.source?.template) || (forecast && e.source?.forecast === 'subtitle'));
      const band = e.type === 'rect' && !e.decor && !e.locked && TEMPLATE_BANDS.includes(e.name);
      if ((words || band) && !e.hidden && e !== headline && e !== timeLine) Object.assign(e, { hidden: true, startHidden: true });
    }
  // The legend: shown and placed where the design has a place for it (or the graphic's key must
  // show: its keyed place); hidden where it hasn't, when a starting point put it there (or the
  // template did): a legend you showed yourself stays.
  const mustKey = profile.key === 'always';
  const legendIn = !!(legend && !legend.locked && (S.legend || mustKey));
  // The design's keyed place: when it has no legend place, or the key carries a briefing's facts
  // or a forecast's heading and categories (more than a row of swatches).
  const keyedIn = legendIn && (!S.legend || briefing || forecast || frame);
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
      // (A design's own layering replaces the last one's; a design without one draws the map as always.)
      if (!locks.colors && profile.basemap !== 'keep') {
        const { layering: _was, ...rest } = m.map; // eslint-disable-line no-unused-vars
        m.map = { ...rest, ...S.map.map };
      }
    }
  for (const [el, key] of [[headline, 'headline'], [description, 'description'], [credit, 'credit']]) if (el && !el.locked) el.style = { ...el.style, ...styled(S[key]) };
  // (A forecast's key across its place: its own heading and categories in a row, whatever layout
  // a design gave it before.)
  // (A time frame's key: centred in its place, the way the designs' other keys are.)
  if (legendIn) legend.style = { ...legend.style, ...styled(keyStyle), ...(forecast ? { layout: 'horizontal', padding: 0, fill: null } : {}), ...(frame ? { center: true } : {}) };
  // A forecast's designation and times: the design's look (no earlier border, fill or pill unless it has one).
  // (A template's time line wears the tag's look: it sits in the tag's place.)
  if (timeLine && !timeLine.locked) timeLine.style = { ...timeLine.style, ...styled({ fill: null, border: null, borderW: 0, hug: 0, padding: 0, radius: 0, shadow: false, ...S.badge }) };
  for (const [el, key] of [[timeLine ? null : times, 'times'], [badge, 'badge'], [total, 'total'], [totalWords, 'totalWords']]) if (el && !el.locked) el.style = { ...el.style, ...styled({ fill: null, border: null, borderW: 0, hug: 0, padding: 0, radius: 0, shadow: false, ...S[key] }), ...(forecast && key === 'times' ? { part: 'both' } : {}) };
  if (!keepBrand && brand.type === 'text') brand.style = { ...brand.style, ...styled(S.brand) };

  // Places, in every shape; the map framed on the weather in the design's room for it.
  const layoutIn = (f) => {
    const L = design.shapes[f];
    if (!keyedIn || !L.keyed) return { L, decor: L.decor || [] };
    const K = keyedFor(L.keyed, keyStyle || {}, !briefing && !forecast && !frame);
    const decor = [...(L.decor || []).filter((d) => !K.decor.some((x) => x.name === d.name)), ...K.decor];
    // (words: a keyed arrangement may place the words too: headline, description, brand, credit, fc, wf.)
    return { L: { ...L, ...(K.words || {}), map: { ...L.map, box: K.map || L.map.box, room: K.room || L.map.room }, legend: K.key }, decor };
  };
  const variants = structuredClone(doc.variants || {});
  const [W0, H0] = sizeIn(doc, main);
  const names = [];
  for (const f of shapes) for (const d of layoutIn(f).decor) if (!names.some((n) => n.name === d.name)) names.push(d);
  // A design's picture slot and closer view are the same elements from one design to the next (your
  // picture stays in it; a closer view keeps its id, so new data frames it afresh: reframeStart).
  const zero = { x: 0, y: 0, w: 0, h: 0 };
  const reuse = { photo: els.find((e) => e.startPhoto && !e.locked) || null, inset: els.find((e) => e.startInset && !e.locked) || null };
  const decorEl = (d) => {
    if (d.photo) return reuse.photo ? Object.assign(reuse.photo, { hidden: false, startHidden: false }) : newElement('image', { name: d.name, decor: true, startPhoto: true, box: zero });
    if (d.inset) {
      const map = { ...mapEl.map, link: null };
      // (A real map, not decor: yours to edit, listed in Layers; it goes with a design that has none.)
      return reuse.inset ? Object.assign(reuse.inset, { map, style: { ...mapEl.style }, hidden: false }) : newElement('map', { name: d.name, startInset: true, box: zero, map, style: { ...mapEl.style } });
    }
    if (d.label) return newElement('text', { name: d.name, decor: true, text: d.label, box: zero, style: { ...d.style } });
    if (d.line) return newElement('line', { name: d.name, decor: true, box: zero, points: [[0, 0], [1, 0]], style: { stroke: '#ffffff', strokeW: 2, head: 'none', tail: 'none', shadow: false, dash: null, ...d.style } });
    return newElement('rect', { name: d.name, decor: true, box: zero, style: { fill: null, gradient: null, stroke: null, strokeW: 0, radius: 0, shadow: false, ...d.style } });
  };
  const decor = names.map((d) => ({ d, el: decorEl(d) }));
  const reused = new Set(decor.map((x) => x.el.id));
  // Your picture, in a design without a slot for it: put away (in Layers), back with the next that has one.
  if (reuse.photo?.asset && !reused.has(reuse.photo.id)) Object.assign(reuse.photo, { hidden: true, startHidden: true });
  // The weather's heart, for a closer view: the callout's place when there is one, else the middle.
  const insetExtent = (ext, zoom) => {
    if (!ext) return null;
    const at = callouts.find((c) => Array.isArray(c.at))?.at;
    const inside = at && at[0] > ext.w && at[0] < ext.e && at[1] > ext.s && at[1] < ext.n;
    const hw = (ext.e - ext.w) / 2 / zoom;
    const hh = (ext.n - ext.s) / 2 / zoom;
    const cx = clamp(inside ? at[0] : (ext.w + ext.e) / 2, ext.w + hw, ext.e - hw);
    const cy = clamp(inside ? at[1] : (ext.s + ext.n) / 2, ext.s + hh, ext.n - hh);
    return { w: cx - hw, e: cx + hw, s: cy - hh, n: cy + hh };
  };
  for (const f of shapes) {
    const { L, decor: dec } = layoutIn(f);
    const F = ((forecast || frame) && L.fc) || {};
    const X = (frame && L.wf) || {};
    // (A template's time line: in the tag's place, which a template's graphic leaves empty.)
    const timesBox = X.times || F.times || (timeLine && L.fc.badge);
    // The weather's room, clear of the forecast's designation and times (a time frame's number).
    const roomOf = (r) => clearOf(r, forecast ? [F.badge, F.times] : frame ? [timesBox, X.total, X.words] : timeLine && profile.frame !== 'fill' ? [timesBox] : []); // (a picture that fills its room, Satellite's, keeps all of it: the tag sits on it)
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
        const room = roomOf(maps.length === 1 ? L.map.room || box : box);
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
        const room = roomOf(maps.length === 1 ? L.map.room || nb : nb);
        // Sized from a fixed reference: its size beside its map before any design placed it, or
        // yours once you resize it; never the last design's (trying designs one after another
        // shrank it a little each time, until its words overflowed).
        const last = c.startSize?.[f];
        const mine = last && (Math.abs(cb.w - last.setW) > 1 || Math.abs(cb.h - last.setH) > 1);
        const ref = last && !mine ? last : { w: cb.w, h: cb.h, a: old.w * old.h };
        const k = clamp(Math.sqrt((nb.w * nb.h) / Math.max(1, ref.a)), 0.6, 1.3);
        const w = Math.min(ref.w * k, room.w * 0.9);
        const h = Math.min(ref.h * k, room.h * 0.4);
        set(c, calloutNear(c.at, view, nb, room, w, h) || { x: room.x + (room.w - w) / 2, y: room.y, w, h });
        c.startSize = { ...(c.startSize || {}), [f]: { w: ref.w, h: ref.h, a: ref.a, setW: Math.round(w), setH: Math.round(h) } };
      }
    }
    set(headline, X.headline || L.headline);
    set(description, X.description || F.description || L.description);
    set(times, timesBox);
    set(badge, F.badge);
    set(total, X.total);
    set(totalWords, X.words);
    if (legendIn) set(legend, L.legend);
    if (!keepBrand) set(brand, L.brand);
    set(credit, X.credit || L.credit);
    for (const { d, el } of decor) set(el, dec.find((x) => x.name === d.name)?.box || { x: 0, y: 0, w: 0, h: 0 });
    // A closer view: framed on the weather's heart in its own box (the same data as the overview).
    for (const { d, el } of decor) {
      const b = d.inset && dec.find((x) => x.name === d.name)?.box;
      const ext = b && !keepMap ? insetExtent(extentOf(mapEl), d.inset.zoom || 2.5) : null;
      if (!ext) continue;
      const pad = Math.min(b.w, b.h) * 0.06;
      const view = roomView(ext, b, { x: b.x + pad, y: b.y + pad, w: b.w - pad * 2, h: b.h - pad * 2 }, 0.96);
      if (f === main) el.map = { ...el.map, view };
      else variants[f].views[el.id] = view;
    }
  }
  if (legendIn) Object.assign(legend, { startPlaced: true });
  // Drawing order: background, cards, the maps and their callouts, shades over them, rules, the
  // design's words, then the rest of yours as it was (earlier decor that isn't locked goes: this
  // design's replaces it).
  // (An approved design's second part of the times goes too, unless the times are locked whole.)
  // (Your picture is never decor to clear away; a slot or closer view this design reuses stays.)
  const gone = new Set(els.filter((e) => !e.locked && !reused.has(e.id) && !(e.startPhoto && e.asset) && (e.decor || e.startInset || (e.libraryPart && times && !times.locked))).map((e) => e.id));
  const kind = (d) => (d.inset ? 'inset' : d.label ? 'label' : d.line ? 'line' : d.over ? 'over' : 'under');
  const of = (k) => decor.filter(({ d }) => kind(d) === k).map((x) => x.el);
  const head = [bg, ...of('under'), ...maps, ...of('inset'), ...of('over'), ...callouts, ...of('line'), ...of('label'), legendIn ? legend : null, headline, description, times, badge, total, totalWords, keepBrand ? null : brand, credit].filter(Boolean);
  const used = new Set(head.map((e) => e.id));
  const rest = [...els, ...added].filter((e) => !used.has(e.id) && !gone.has(e.id));
  for (const f of Object.keys(variants)) if (variants[f]?.boxes) for (const id of gone) delete variants[f].boxes[id];
  // (A time frame has no background element: its page is the canvas's.)
  const page = S.background.gradient ? { type: 'gradient', ...S.background.gradient } : { type: 'solid', color: S.background.fill };
  const canvas = (bg || frame) && !locks.colors ? { ...doc.canvas, background: page } : doc.canvas;
  const next = { ...doc, canvas, elements: [...head, ...rest], variants, remix: { ...(doc.remix || {}), library: `start:${design.id}`, recipe: null, family: null, params: {}, treatments: {} } };
  return { doc: next, problems: [] };
}

// New data for a piece in a starting point (another day or time frame): only its maps are framed
// afresh, on the new weather, as the starting point frames them; everything else (your words,
// styles, moves) stays as it is. -> the piece, or null (not in a starting point, or it won't fit).
export function reframeStart(doc, { weather = null, template = null } = {}) {
  const id = startOf(doc);
  if (!id) return null;
  const { doc: out } = applyStart(doc, { id }, { weather, template });
  if (!out) return null;
  const maps = new Map(out.elements.filter((e) => e.type === 'map').map((e) => [e.id, e]));
  const elements = doc.elements.map((e) => {
    const m = maps.get(e.id);
    return m && !e.locked ? { ...e, map: { ...e.map, view: m.map.view }, startExtent: m.startExtent, startView: m.startView } : e;
  });
  const variants = structuredClone(doc.variants || {});
  for (const [f, v] of Object.entries(out.variants || {})) for (const [mid, view] of Object.entries(v.views || {})) if (maps.has(mid) && variants[f]) variants[f].views = { ...(variants[f].views || {}), [mid]: view };
  return { ...doc, elements, variants };
}
