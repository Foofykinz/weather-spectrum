// Starting points: a graphic type's approved, sparse designs (docs/studio-starting-points-plan.md).
// A starting point places a piece's own parts (the template's map, legend, credit; your brand) and
// a headline and a description that are yours: "Headline here" and "Description here" until you
// type, or insert official text. Switching between starting points keeps your words, brand and
// anything you added; the weather is never changed.
//
// startsFor(template) -> the starting points of a template (Studio's template id), or []
// applyStart(doc, design, { weather, locks }) -> { doc, problems }
//   weather: the lon/lat box of the weather the template shows (posts.js parts.extent), or null
//   (the map then keeps its own view). locks: Remix's (colors, fonts, branding, maps).
// The first time, the template's own title, second line and facts are hidden, not deleted: they
// stay in Layers, bound to the data, for you to show again. A legend a design doesn't show is
// hidden the same way, and comes back with a design that shows it.
// No DOM: tested in Node (scripts/test-library.mjs).

import { newElement, sizeIn } from '../document.js';
import { lockStyle } from '../remix/styles.js';
import { viewIn } from '../remix/views.js';
import { roomView } from './index.js';
import { startOf } from './startList.js';

export { startsFor, startDesign, startOf } from './startList.js';

export const PLACEHOLDER = { headline: 'Headline here', description: 'Description here' };
const round = (b) => ({ x: Math.round(b.x * 10) / 10, y: Math.round(b.y * 10) / 10, w: Math.round(b.w * 10) / 10, h: Math.round(b.h * 10) / 10 });
const shapesOf = (doc) => [doc.canvas.format, ...Object.keys(doc.variants || {}).filter((f) => f !== doc.canvas.format)];
const templateMap = (e) => e.type === 'map' && (e.map?.layers || []).some((l) => l.template);

export function applyStart(doc, design, { weather = null, locks = {} } = {}) {
  const main = doc.canvas.format;
  const shapes = shapesOf(doc);
  const missing = shapes.find((f) => !design.shapes[f]);
  if (missing) return { doc: null, problems: [{ check: 'fit', message: `${design.name} has no ${missing} layout.` }] };
  const map = doc.elements.find(templateMap);
  if (!map) return { doc: null, problems: [{ check: 'fit', message: 'A starting point needs the template’s map.' }] };
  const first = !startOf(doc);
  const S = design.styles;
  const styled = (patch) => lockStyle(patch || {}, { colors: !!locks.colors, fonts: !!locks.fonts });
  const els = doc.elements.map((e) => ({ ...e }));
  const find = (ok) => els.find(ok) || null;
  const bg = find((e) => e.role === 'background');
  const legend = find((e) => e.type === 'legend' && e.source?.template);
  const credit = find((e) => e.type === 'credit' && e.source?.template === 'credit');
  const brand = find((e) => !e.parent && ((e.type === 'text' && e.source?.brand) || (e.type === 'image' && e.asset === 'brand:logo')));
  const mapEl = find((e) => e.id === map.id);
  let headline = find((e) => e.startRole === 'headline');
  let description = find((e) => e.startRole === 'description');
  const added = [];
  if (!headline) added.push((headline = newElement('text', { name: 'Headline', startRole: 'headline', text: PLACEHOLDER.headline, box: { x: 0, y: 0, w: 100, h: 100 }, style: {} })));
  if (!description) added.push((description = newElement('text', { name: 'Description', startRole: 'description', text: PLACEHOLDER.description, box: { x: 0, y: 0, w: 100, h: 100 }, style: {} })));
  // The template's own words: hidden the first time (still bound, in Layers).
  if (first) for (const e of els) if (e.type === 'text' && ['title', 'subtitle', 'fact'].includes(e.source?.template) && !e.hidden) Object.assign(e, { hidden: true, startHidden: true });
  // The legend: shown and placed where the design has a place for it; hidden where it hasn't, when
  // a starting point put it there (or the template did): a legend you showed yourself stays.
  const legendIn = !!(legend && S.legend && !legend.locked);
  if (legend && !legend.locked) {
    if (legendIn && legend.startHidden) Object.assign(legend, { hidden: false, startHidden: false });
    else if (!S.legend && !legend.hidden && (first || legend.startPlaced)) Object.assign(legend, { hidden: true, startHidden: true, startPlaced: false });
  }
  const keepBrand = !brand || brand.locked || locks.branding;
  const keepMap = mapEl.locked || locks.maps;

  // Looks (a Colors or Fonts lock keeps those).
  // (The template's background comes locked: it's the page, and a design restyles it, as Remix
  // always has; a Colors lock keeps it.)
  if (bg && !locks.colors) bg.style = { ...bg.style, ...S.background };
  if (!keepMap) {
    mapEl.style = { ...mapEl.style, ...styled(S.map.style) };
    if (!locks.colors) mapEl.map = { ...mapEl.map, ...S.map.map };
  }
  for (const [el, key] of [[headline, 'headline'], [description, 'description'], [credit, 'credit']]) if (el && !el.locked) el.style = { ...el.style, ...styled(S[key]) };
  if (legendIn) legend.style = { ...legend.style, ...styled(S.legend) };
  if (!keepBrand && brand.type === 'text') brand.style = { ...brand.style, ...styled(S.brand) };

  // Places, in every shape; the map framed on the weather where its box is known.
  const variants = structuredClone(doc.variants || {});
  const [W0, H0] = sizeIn(doc, main);
  const names = [];
  for (const f of shapes) for (const d of design.shapes[f].decor || []) if (!names.some((n) => n.name === d.name)) names.push(d);
  const decor = names.map((d) => ({
    d,
    el: d.line
      ? newElement('line', { name: d.name, decor: true, box: { x: 0, y: 0, w: 0, h: 0 }, points: [[0, 0], [1, 0]], style: { stroke: '#ffffff', strokeW: 2, head: 'none', tail: 'none', shadow: false, dash: null, ...d.style } })
      : newElement('rect', { name: d.name, decor: true, box: { x: 0, y: 0, w: 0, h: 0 }, style: { fill: null, gradient: null, stroke: null, strokeW: 0, radius: 0, shadow: false, ...d.style } }),
  }));
  for (const f of shapes) {
    const L = design.shapes[f];
    const [W, H] = sizeIn(doc, f);
    if (f !== main) variants[f] = { ...(variants[f] || {}), size: [W, H], k: Math.min(W, H) / Math.min(W0, H0), boxes: { ...(variants[f]?.boxes || {}) }, views: { ...(variants[f]?.views || {}) } };
    const set = (el, b, page = false) => {
      if (!el || !b || (el.locked && !page)) return;
      if (f === main) el.box = round(b);
      else variants[f].boxes[el.id] = round(b);
    };
    set(bg, { x: 0, y: 0, w: W, h: H }, true);
    if (!keepMap) {
      set(mapEl, L.map.box);
      const view = weather ? roomView(weather, L.map.box, L.map.room || L.map.box, L.map.fill ?? 0.9) : viewIn(doc, map, f);
      if (f === main) mapEl.map = { ...mapEl.map, view };
      else variants[f].views[mapEl.id] = view;
    }
    set(headline, L.headline);
    set(description, L.description);
    if (legendIn) set(legend, L.legend);
    if (!keepBrand) set(brand, L.brand);
    set(credit, L.credit);
    for (const { d, el } of decor) set(el, (L.decor || []).find((x) => x.name === d.name)?.box || { x: 0, y: 0, w: 0, h: 0 });
  }
  if (legendIn) Object.assign(legend, { startPlaced: true });
  // Drawing order: background, cards, the map, shades over it, rules, the design's words, then the
  // rest of yours as it was (earlier decor that isn't locked goes: this design's replaces it).
  const gone = new Set(els.filter((e) => e.decor && !e.locked).map((e) => e.id));
  const under = decor.filter(({ d }) => !d.over && !d.line).map((x) => x.el);
  const over = decor.filter(({ d }) => d.over && !d.line).map((x) => x.el);
  const lines = decor.filter(({ d }) => d.line).map((x) => x.el);
  const head = [bg, ...under, mapEl, ...over, ...lines, legendIn ? legend : null, headline, description, keepBrand ? null : brand, credit].filter(Boolean);
  const used = new Set(head.map((e) => e.id));
  const rest = [...els, ...added].filter((e) => !used.has(e.id) && !gone.has(e.id));
  for (const f of Object.keys(variants)) if (variants[f]?.boxes) for (const id of gone) delete variants[f].boxes[id];
  const canvas = bg && !locks.colors ? { ...doc.canvas, background: { type: 'solid', color: S.background.fill } } : doc.canvas;
  const next = { ...doc, canvas, elements: [...head, ...rest], variants, remix: { ...(doc.remix || {}), library: `start:${design.id}`, recipe: null, family: null, params: {}, treatments: {} } };
  return { doc: next, problems: [] };
}
