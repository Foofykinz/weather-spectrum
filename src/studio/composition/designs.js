// Your own designs and components: a layout (every element, each shape's
// boxes) or one piece (an element or group) kept to reuse. They hold the
// design only: never data, times or kept values. A pinned weather value
// goes back to live; a forecast's words, legend, designation and times stay
// bound, so they're filled from whatever forecast you apply the design to;
// nothing old can show as current.
//
// designFrom(doc, { name, kind: 'layout' | 'component', ids }) -> a design record (no id yet)
// applyDesign(design, doc) -> { elements, variants, canvas } fresh copies with new ids
// No DOM: tested in Node (scripts/test-composition.mjs).

import { newId } from './document.js';
import { withDescendants } from './commands.js';

const strip = (e) => {
  const out = { ...e, style: e.style ? { ...e.style } : e.style };
  if (out.bind) out.bind = { ...out.bind, mode: 'live', pinned: null }; // values come fresh from the source
  delete out.legacy;
  return out;
};

// where: what it was made in: { studio: 'graphics' | 'forecast' | 'video', parts: the template's parts kind ('post', 'briefing', 'stats') }
export function designFrom(doc, { name, kind = 'layout', ids = null, where = null }) {
  let els;
  if (kind === 'component') {
    const keep = withDescendants(doc, ids || []);
    els = doc.elements.filter((e) => keep.has(e.id) && e.type !== 'template');
    // A component's members whose parent didn't come along become top-level.
    els = els.map((e) => (e.parent && !keep.has(e.parent) ? { ...e, parent: null } : e));
  } else els = doc.elements.filter((e) => e.type !== 'template');
  const keepIds = new Set(els.map((e) => e.id));
  const variants = Object.fromEntries(
    Object.entries(doc.variants || {}).map(([f, v]) => [f, { ...v, boxes: Object.fromEntries(Object.entries(v.boxes || {}).filter(([id]) => keepIds.has(id))) }])
  );
  return {
    name: String(name || '').trim() || (kind === 'component' ? 'My component' : 'My design'),
    kind,
    saved: Date.now(),
    // Over a template's graphic (it stays the template's), or a whole layout of its own.
    overTemplate: kind === 'layout' && doc.elements.some((e) => e.type === 'template' && !e.hidden),
    templateKind: doc.kind,
    studio: where?.studio || null,
    // Elements that follow a template's own data (its title, map, facts) need that kind of template.
    partsKind: els.some((e) => e.source?.template) ? where?.parts || null : null,
    canvas: { w: doc.canvas.w, h: doc.canvas.h, format: doc.canvas.format, background: doc.canvas.background },
    elements: els.map(strip),
    variants,
    assets: [...new Set(els.map((e) => e.asset).filter((a) => a && !String(a).startsWith('brand:')))],
  };
}

// Fresh copies: new ids everywhere (groups, maps' credits and legends, linked
// maps), so a design applied twice never shares anything with itself.
export function applyDesign(design, { offset = 0 } = {}) {
  const ids = new Map(design.elements.map((e) => [e.id, newId(e.type === 'group' ? 'g' : e.type === 'map' ? 'm' : 'e')]));
  const links = new Map();
  const link = (k) => {
    if (!k) return k;
    if (!links.has(k)) links.set(k, `k${newId('')}`);
    return links.get(k);
  };
  const elements = design.elements.map((e) => {
    const out = strip(e);
    out.id = ids.get(e.id);
    if (e.parent) out.parent = ids.get(e.parent) || null;
    if (e.source?.map) out.source = { ...e.source, map: ids.get(e.source.map) || e.source.map };
    if (e.type === 'callout' && e.map) out.map = ids.get(e.map) || e.map; // a callout points through its own map's copy
    if (e.map?.link) out.map = { ...e.map, link: link(e.map.link) };
    if (offset) out.box = { ...e.box, x: e.box.x + offset, y: e.box.y + offset };
    return out;
  });
  const remap = (o) => Object.fromEntries(Object.entries(o || {}).map(([id, x]) => [ids.get(id), x]).filter(([id]) => id));
  const variants = Object.fromEntries(Object.entries(design.variants || {}).map(([f, v]) => [f, { ...v, boxes: remap(v.boxes), ...(v.views ? { views: remap(v.views) } : {}) }]));
  return { elements, variants, canvas: design.canvas };
}

// Can a design go on what's open now? here: { studio, parts, templateShown, forecast (a forecast is open) }
// -> { ok, why } (why: what to open instead). Records saved before `studio`
// and `partsKind` were kept are judged from their elements. (QA ST-009)
export function designFits(d, here) {
  if (d.kind === 'component') return { ok: true, why: '' };
  if (d.overTemplate) return here.templateShown ? { ok: true, why: '' } : { ok: false, why: 'Made over a template: open a template to use it.' };
  if (d.templateKind === 'forecast') return here.studio === 'forecast' && here.forecast ? { ok: true, why: '' } : { ok: false, why: 'Made from a custom forecast: open Custom forecasts to use it.' };
  const studio = d.studio || 'graphics';
  const bound = d.partsKind || (d.elements || []).find((e) => e.source?.template)?.source.template;
  const parts = d.partsKind || (bound ? ((d.elements || []).some((e) => e.source?.template === 'callout') ? 'briefing' : 'post') : null);
  if (parts) {
    const name = parts === 'briefing' ? 'a warnings or alerts graphic (like Warnings & advisories)' : parts === 'stats' ? 'a statistics graphic' : 'a forecast graphic (like Severe risk or Highs and lows)';
    return here.studio === 'graphics' && here.parts === parts ? { ok: true, why: '' } : { ok: false, why: `Its words and map follow a template's data: open ${name} in Graphics to use it.` };
  }
  if (here.studio !== studio) return { ok: false, why: `Made in ${studio === 'video' ? 'Video' : 'Graphics'}: open ${studio === 'video' ? 'Video' : 'Graphics'} to use it.` };
  return { ok: true, why: '' };
}
