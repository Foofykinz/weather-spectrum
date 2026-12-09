// Remix: professionally designed alternatives of a piece, from rules. The same
// weather information every time: Remix only chooses a layout recipe, a style
// family, a few parameters (type scale, spacing, alignment, accents, motion)
// or, for one element, a treatment, and checks the result (validate.js)
// before offering it. Deterministic: a seed gives the same alternative every
// time; no outside service, no randomness without a seed.
//
//   level: 'everything' (recipe and style) | 'layout' (recipe; the look kept) | 'element' (the selection's treatment)
//   intensity: 'refine' (same recipe, its parameters) | 'explore' (a neighbouring recipe or look) | 'transform' (anything compatible)
//   locks: { branding, fonts, colors, media, text, maps, motion } (and every element's own lock)
//
// remixBatch(doc, opts, n) -> { candidates: [{ doc, key, label, recipe, family, treatment, library }], dropped: [{ key, problems }], source, why }
//   opts.source: 'auto' (a piece with approved designs in the library gets those; any other, the
//   recipes) | 'recipes' (the automatic layouts, for any piece)
// No DOM: tested in Node (scripts/test-remix.mjs).

import { RECIPES, recipeOf, recipeFits } from './recipes.js';
import { FAMILIES, FAMILY_IDS, fade, lockStyle } from './styles.js';
import { contentModel, needsOf, roleOf } from './roles.js';
import { layoutPiece, familyFromDoc, inkOn } from './layout.js';
import { wireframe, wireDistance, DISTINCT } from './wireframe.js';
import { validateRemix } from './validate.js';
import { libraryFor, libraryDesign, applyLibraryDesign } from '../library/index.js';
import { startsFor, startDesign, startOf, startProfile, applyStart } from '../library/starts.js';
import { newId } from '../document.js';

export const LEVELS = [
  ['everything', 'Remix everything', 'A new layout and a new look'],
  ['layout', 'Remix layout', 'Rearranged, keeping its look'],
  ['element', 'Remix element', 'Only the selected piece'],
];
export const INTENSITIES = [
  ['refine', 'Refine', 'Small changes to what it is'],
  ['explore', 'Explore', 'A related layout or look'],
  ['transform', 'Transform', 'Something entirely different'],
];
export const LOCKS = [
  ['branding', 'Branding'],
  ['fonts', 'Fonts'],
  ['colors', 'Colors'],
  ['media', 'Media'],
  ['text', 'Text'],
  ['maps', 'Maps'],
  ['motion', 'Motion'],
];
export const MOTIONS = ['rise', 'left', 'fade', 'pop', 'drop', 'right'];

// Looks that sit near each other (Explore moves between neighbours).
const NEIGHBORS = {
  broadcast: ['social', 'analytical', 'cinematic'],
  cinematic: ['documentary', 'photographic', 'broadcast'],
  editorial: ['vintage', 'minimal', 'scientific'],
  minimal: ['scientific', 'editorial', 'analytical'],
  scientific: ['minimal', 'analytical', 'editorial'],
  social: ['broadcast', 'photographic', 'cinematic'],
  documentary: ['cinematic', 'vintage', 'editorial'],
  photographic: ['cinematic', 'social', 'documentary'],
  vintage: ['editorial', 'documentary', 'minimal'],
  analytical: ['scientific', 'broadcast', 'minimal'],
};
export const familyById = (id) => (FAMILIES[id] ? { id, ...FAMILIES[id] } : null);

// A small seeded generator (mulberry32) and a string hash (FNV-1a).
export function hash(s) {
  let h = 2166136261;
  for (const ch of String(s)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
}
export function rng(seed) {
  let a = hash(seed) || 1;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const pickOf = (r, list) => list[Math.floor(r() * list.length) % list.length];

// The recipes that fit this piece.
export function fittingRecipes(doc) {
  const needs = needsOf(contentModel(doc));
  return RECIPES.filter((x) => recipeFits(x, needs).ok);
}

function params(r, intensity, video) {
  const p = {
    titleScale: pickOf(r, intensity === 'refine' ? [0.92, 1, 1.08] : [0.9, 1, 1.12]),
    gap: pickOf(r, [0.75, 1, 1.35]),
    lite: r() < 0.3,
  };
  if (r() < 0.25) p.align = pickOf(r, ['left', 'center']);
  if (video) p.motion = pickOf(r, MOTIONS);
  return p;
}

// One candidate's choices for a draw of the generator. -> { recipe, family, params } | null
function choose(doc, { level, intensity }, r) {
  const fits = fittingRecipes(doc);
  const cur = doc.remix || {};
  const curRecipe = recipeOf(cur.recipe);
  const video = doc.kind === 'video';
  let recipe;
  if (intensity === 'refine') recipe = curRecipe && fits.includes(curRecipe) ? curRecipe : pickOf(r, fits);
  else if (intensity === 'explore') {
    const same = fits.filter((x) => x !== curRecipe && (!curRecipe || x.group === curRecipe.group));
    recipe = pickOf(r, same.length ? same : fits.filter((x) => x !== curRecipe));
  } else {
    const other = fits.filter((x) => x !== curRecipe && (!curRecipe || x.group !== curRecipe.group));
    recipe = pickOf(r, other.length ? other : fits.filter((x) => x !== curRecipe));
  }
  if (!recipe) return null;
  let family = null;
  if (level === 'everything') {
    const curF = cur.family && FAMILIES[cur.family] ? cur.family : null;
    const fid = intensity === 'refine' ? curF || pickOf(r, FAMILY_IDS) : intensity === 'explore' ? pickOf(r, curF ? NEIGHBORS[curF] : FAMILY_IDS) : pickOf(r, FAMILY_IDS.filter((x) => x !== curF && !(NEIGHBORS[curF] || []).includes(x)));
    family = familyById(fid);
  }
  return { recipe, family, params: params(r, intensity, video) };
}
const keyOf = (c) => `${c.recipe.id}|${c.family?.id || '-'}|${JSON.stringify(c.params)}`;
const designKey = (c) => `${c.recipe.id}|${c.family?.id || '-'}`;

// Several different alternatives: no two with the same recipe and look, and (Explore, Transform)
// a different arrangement in each while there are arrangements left to try.
// empty: ids of bound words that read nothing now (they get almost no room).
// template, weather: the piece's template (Studio's id) and the lon/lat box of its weather: a
// template with starting points (library/starts.js) is offered those.
export function remixBatch(doc, { level = 'everything', intensity = 'explore', locks = {}, seed = 1, selection = [], empty = [], extents = {}, source = 'auto', template = null, weather = null } = {}, n = 6) {
  if (level === 'element') return elementBatch(doc, { intensity, locks, seed, selection }, n);
  if (source !== 'recipes' && hasStarts(doc, template)) {
    const a = startBatch(doc, { level, intensity, locks, template, weather, seed });
    // A custom forecast's approved designs (library/forecast.js) come along after its starting points.
    if (!libraryFor(doc).some((x) => x.ok)) return a;
    const b = libraryBatch(doc, { level, intensity, locks, extents });
    const candidates = [...a.candidates, ...b.candidates];
    return { candidates, dropped: [...a.dropped, ...b.dropped], source: 'library', why: candidates.length ? null : a.why || b.why };
  }
  if (source !== 'recipes' && hasLibrary(doc)) return libraryBatch(doc, { level, intensity, locks, extents });
  const candidates = [];
  const dropped = [];
  const seen = new Set();
  const designs = new Set();
  const recipesUsed = new Set();
  const frames = []; // the wireframes offered so far (Explore, Transform: each a different composition)
  for (let i = 0; i < n * 8 && candidates.length < n; i++) {
    const r = rng(`${seed}:${level}:${intensity}:${i}`);
    const c = choose(doc, { level, intensity }, r);
    if (!c) break;
    const k = keyOf(c);
    if (seen.has(k)) continue;
    // Refine varies one design; the others offer a different design in each.
    if (intensity !== 'refine' && designs.has(designKey(c)) && i < n * 4) continue;
    if (intensity !== 'refine' && recipesUsed.has(c.recipe.id) && i < n * 5) continue;
    seen.add(k);
    const next = layoutPiece(doc, { recipe: c.recipe, family: c.family, params: c.params, locks, restyle: level === 'everything', empty, extents });
    const problems = validateRemix(doc, next, { locks, extents });
    if (problems.length) {
      dropped.push({ key: k, problems });
      continue;
    }
    if (intensity !== 'refine' && level !== 'element') {
      const wf = wireframe(next);
      if (frames.some((x) => wireDistance(x, wf) < DISTINCT)) {
        dropped.push({ key: k, problems: [{ check: 'same', message: 'The same composition as another offered.' }] });
        continue;
      }
      frames.push(wf);
    }
    designs.add(designKey(c));
    recipesUsed.add(c.recipe.id);
    candidates.push({ doc: next, key: k, recipe: c.recipe.id, family: c.family?.id || null, params: c.params, label: `${c.recipe.label}${c.family ? ` · ${c.family.label}` : ''}`, blurb: c.recipe.blurb });
  }
  return { candidates, dropped, source: 'recipes' };
}

// ---------- The library: approved designs, made as designs first (library/), not arranged by rule.
// (A custom forecast's starting points need its forecast map; a time frame's, its warnings map; a
// graphic's, the template's map.)
export const hasStarts = (doc, template) => {
  if (!template || !startsFor(template).length) return false;
  const p = startProfile(template);
  const fits = (e) => (p.timeFrame ? !!e.map?.replay : (e.map?.layers || []).some((l) => (p.forecast ? l.forecast : l.template)));
  return (doc?.elements || []).some((e) => e.type === 'map' && fits(e));
};
// opts.template: the piece's template, for its starting points.
export const hasLibrary = (doc, { template = null } = {}) => hasStarts(doc, template) || libraryFor(doc).some((x) => x.ok);
// A piece's layout, the ids of decor and an issue time set aside (to tell "as designed" from edited).
const layoutKey = (doc) => JSON.stringify([doc.elements.filter((e) => !e.decor && !e.libraryPart).map((e) => [e.id, e.box, e.style, e.map?.view]), Object.fromEntries(Object.entries(doc.variants || {}).map(([f, v]) => [f, { k: v.k, views: v.views }]))]);
// level 'layout' keeps the piece's look (its colors and fonts); 'everything' takes the design's.
// Refine: the piece's own design as approved (when it has been edited since); Explore, Transform:
// the other approved designs that fit it. Each passes Remix's checks or is held back.
export function libraryBatch(doc, { level = 'everything', intensity = 'explore', locks = {}, extents = {} } = {}) {
  const lk = level === 'layout' ? { ...locks, colors: true, fonts: true } : locks;
  const cur = doc.remix?.library || null;
  const fits = libraryFor(doc).filter((x) => x.ok).map((x) => x.design);
  const list = intensity === 'refine' ? fits.filter((d) => d.id === cur) : fits.filter((d) => d.id !== cur);
  const candidates = [];
  const dropped = [];
  for (const d of list) {
    const { doc: next, problems } = applyLibraryDesign(doc, d, { locks: lk, extents });
    const key = `lib:${d.id}:${level}`;
    if (!next || problems.length) {
      dropped.push({ key, problems });
      continue;
    }
    if (intensity === 'refine' && layoutKey(next) === layoutKey(doc)) continue;
    candidates.push({ doc: next, key, recipe: null, family: null, library: d.id, params: {}, label: intensity === 'refine' ? `${d.name}, as designed` : d.name, blurb: d.blurb });
  }
  let why = null;
  if (!candidates.length) {
    const name = libraryDesign(cur)?.name;
    if (intensity === 'refine' && !cur) why = 'Refine works on one of the approved designs: pick one with Explore or Transform first.';
    else if (intensity === 'refine') why = `This piece is the ${name} design as approved. Explore or Transform shows the other designs; Automatic layouts makes new arrangements.`;
    else if (dropped.length) why = `No approved design passed the checks with these locks (${dropped.length} tried). Unlock something, or try Automatic layouts.`;
  }
  return { candidates, dropped, source: 'library', why };
}

// A template's starting points: Explore and Transform show the others; Refine, the one the piece is
// in, as designed (only when you've moved things since). Your words, brand and additions are kept.
// seed: Remix again shows the next ones, in their order (a batch of `page`; past the last, from the
// first again): every starting point is reached, never a random rearrangement.
export const START_PAGE = 6;
export function startBatch(doc, { level = 'everything', intensity = 'explore', locks = {}, template, weather = null, seed = 1, page = START_PAGE } = {}) {
  const lk = level === 'layout' ? { ...locks, colors: true, fonts: true } : locks;
  const cur = startOf(doc);
  const all = startsFor(template);
  const others = intensity === 'refine' ? all.filter((d) => d.id === cur) : all.filter((d) => d.id !== cur);
  const at = others.length > page ? (((Math.max(1, Math.floor(seed)) - 1) * page) % others.length) : 0;
  const list = [...others.slice(at), ...others.slice(0, at)];
  const candidates = [];
  const dropped = [];
  // The placeholders a starting point adds are the same elements in every alternative.
  const ids = { headline: newId('t'), description: newId('t') };
  for (const d of list) {
    const { doc: next, problems } = applyStart(doc, d, { weather, locks: lk, template, ids });
    const key = `start:${d.id}:${level}`;
    if (!next || problems.length) {
      dropped.push({ key, problems });
      continue;
    }
    if (intensity === 'refine' && layoutKey(next) === layoutKey(doc)) continue;
    candidates.push({ doc: next, key, recipe: null, family: null, library: `start:${d.id}`, params: {}, label: intensity === 'refine' ? `${d.name}, as designed` : d.name, blurb: d.blurb });
  }
  let why = null;
  if (!candidates.length) {
    if (intensity === 'refine' && !cur) why = 'Refine works on a starting point: pick one with Explore or Transform first.';
    else if (intensity === 'refine') why = `This piece is the ${startDesign(template, cur)?.name} starting point as designed. Explore or Transform shows the others; Automatic layouts makes new arrangements.`;
    else if (dropped.length) why = `No starting point fits with these locks (${dropped.length} tried). Unlock something, or try Automatic layouts.`;
  }
  return { candidates, dropped, source: 'library', why };
}

// A layout by a named recipe and look (the design browser, the starting designs).
export function designWith(doc, recipeId, familyId = null, { locks = {}, params: p = {}, empty = [], extents = {} } = {}) {
  const recipe = recipeOf(recipeId);
  if (!recipe) throw new Error(`Unknown recipe ${recipeId}`);
  const family = familyId ? familyById(familyId) : null;
  const next = layoutPiece(doc, { recipe, family, params: p, locks, restyle: !!family, empty, extents });
  return { doc: next, problems: validateRemix(doc, next, { locks, extents }) };
}

// ---------- One element: treatments (its own box and look; its data untouched).
const WORDS = new Set(['text', 'credit', 'validity', 'designation', 'value']);
function treatmentsFor(el, role) {
  if (el.type === 'map') return ['square', 'rounded', 'framed', 'circle', 'outlined'];
  if (el.type === 'legend' && !el.source?.stat) return el.source?.forecast ? ['plain', 'card', 'pill', 'turned'] : ['plain', 'card', 'pill'];
  if (el.type === 'legend') return ['plain', 'card', 'turned'];
  if (el.type === 'stat') return ['filled', 'outlined', 'bare', 'barred', 'ruled'];
  if (el.type === 'chart') return ['solid', 'gradient', 'glow', 'card'];
  if (el.type === 'image') return ['square', 'rounded', 'circle', 'framed'];
  if (el.type === 'rect' || el.type === 'ellipse') return ['filled', 'outlined', 'glass', 'shadowed'];
  if (WORDS.has(el.type)) return role === 'title' ? ['plain', 'band', 'boxed', 'outlined', 'caps', 'chip'] : ['plain', 'chip', 'boxed', 'band', 'caps'];
  if (el.type === 'callout') return ['dark', 'light', 'accent'];
  return [];
}
// The treatment's style patch. f: the look to take colors from; k: refine's nudge (sizes).
function treat(el, t, f, k = 1, dataColor = null) {
  const st = el.style || {};
  const size = st.size || 32;
  const acc = dataColor || f.accent;
  const nudge = k !== 1 && st.size ? { size: Math.round(st.size * k * 10) / 10 } : {};
  switch (t) {
    case 'square': return el.type === 'image' ? { radius: 0, stroke: null, strokeW: 0, mask: null } : { radius: 0, stroke: null, strokeW: 0, mask: null };
    case 'rounded': return { radius: 32, mask: null, stroke: null, strokeW: 0 };
    case 'framed': return { radius: 6, stroke: f.mode === 'light' ? '#111111' : '#ffffff', strokeW: 8, mask: null };
    case 'circle': return { mask: 'circle' };
    case 'outlined': return el.type === 'map' ? { radius: 14, stroke: acc, strokeW: 4, mask: null } : { fill: null, border: acc, borderW: 3, padding: size * 0.3, radius: size * 0.4, ...nudge };
    case 'plain': return { fill: null, border: null, borderW: 0, padding: 0, radius: 0, ...nudge };
    case 'card': return el.type === 'chart' ? { fill: f.surface, stroke: f.line, strokeW: 1.5, radius: 18, shadow: f.shadow } : { fill: f.surface, padding: 16, radius: 14, ...nudge };
    case 'pill': return { fill: f.surface, padding: 14, radius: 999, ...nudge };
    case 'turned': return { layout: st.layout === 'vertical' ? 'horizontal' : 'vertical' };
    case 'filled': return el.type === 'stat' ? { fill: f.surface, stroke: f.line, strokeW: 1.5, accentBar: false, rule: false } : { fill: f.surface, stroke: null, strokeW: 0, gradient: null };
    case 'bare': return { fill: null, stroke: null, strokeW: 0, accentBar: false, rule: false, shadow: false };
    case 'barred': return { fill: f.surface, accentBar: true, rule: false, accent: acc };
    case 'ruled': return { fill: null, stroke: null, strokeW: 0, accentBar: false, rule: true };
    case 'solid': return { barFill: 'solid', glow: 0 };
    case 'gradient': return { barFill: 'gradient', glow: 0.2 };
    case 'glow': return { barFill: 'gradient', glow: 0.6 };
    case 'glass': return { fill: null, gradient: { angle: 135, stops: [[0, fade('#ffffff', 0.18)], [1, fade('#ffffff', 0.04)]] }, stroke: fade('#ffffff', 0.35), strokeW: 2 };
    case 'shadowed': return { shadow: true, fill: f.surface, stroke: null, strokeW: 0 };
    case 'band': return { fill: acc, color: inkOn(acc), padding: size * 0.3, radius: 0, border: null, borderW: 0, ...nudge };
    case 'boxed': return { fill: f.surface, color: f.text, padding: size * 0.32, radius: (f.radius || 8) * 1.2, border: null, borderW: 0, ...nudge };
    case 'caps': return { case: 'upper', letterSpacing: Math.round(size * 0.08 * 10) / 10, ...nudge };
    case 'chip': return { fill: f.surface, padding: size * 0.25, radius: size, border: acc, borderW: 2, ...nudge };
    case 'dark': return { fill: 'rgba(8,12,22,0.9)', color: '#ffffff' };
    case 'light': return { fill: 'rgba(255,255,255,0.94)', color: '#111111' };
    case 'accent': return { fill: f.surface, color: f.text };
    default: return {};
  }
}

function elementBatch(doc, { intensity, locks, seed, selection }, n) {
  const model = contentModel(doc);
  const els = doc.elements.filter((e) => selection.includes(e.id) && !e.locked && e.type !== 'group' && e.type !== 'template');
  if (!els.length) return { candidates: [], dropped: [], why: 'Select an element to remix it (locked elements stay as they are).' };
  const cur = doc.remix?.treatments || {};
  const candidates = [];
  const dropped = [];
  const seen = new Set();
  const own = familyFromDoc(doc);
  for (let i = 0; i < n * 6 && candidates.length < n; i++) {
    const r = rng(`${seed}:element:${intensity}:${i}`);
    const f = intensity === 'transform' && !locks.colors ? familyById(pickOf(r, FAMILY_IDS)) : own;
    const plan = els.map((el) => {
      const list = treatmentsFor(el, model.roleById.get(el.id));
      const now = cur[el.id];
      const t = intensity === 'refine' ? now || list[0] : pickOf(r, list.filter((x) => x !== now));
      return { el, t, k: intensity === 'refine' ? pickOf(r, [0.9, 1.1, 1.2, 0.85]) : 1 };
    });
    if (plan.some((p) => !p.t)) break;
    const key = plan.map((p) => `${p.el.id}:${p.t}:${p.k}`).join('|') + (f === own ? '' : `|${f.id}`);
    if (seen.has(key)) continue;
    seen.add(key);
    const patches = new Map(plan.map(({ el, t, k }) => {
      let patch = lockStyle(treat(el, t, f, k, model.dataColor), { colors: locks.colors, fonts: locks.fonts });
      // The map's corners and lines follow the shape's scale like any style size.
      return [el.id, patch];
    }));
    const next = { ...doc, elements: doc.elements.map((e) => (patches.has(e.id) ? { ...e, style: { ...e.style, ...patches.get(e.id) } } : e)), remix: { ...(doc.remix || {}), treatments: { ...cur, ...Object.fromEntries(plan.map((p) => [p.el.id, p.t])) } } };
    const problems = validateRemix(doc, next, { locks });
    if (problems.length) {
      dropped.push({ key, problems });
      continue;
    }
    candidates.push({ doc: next, key, treatment: plan.map((p) => p.t).join(', '), label: plan.map((p) => `${p.el.name || p.el.type}: ${p.t}`).join(' · ') });
  }
  return { candidates, dropped };
}

export { roleOf };
