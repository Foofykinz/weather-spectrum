// A statistics template laid out again (another year, state or dates) keeps
// your work (ST-115). The new layout brings the new data; on top of it:
// - every element you added (text, images, shapes, groups) stays as it was,
//   in the same place in the stacking order, with its boxes in other shapes;
// - every change you made to the layout's own pieces stays: a piece you moved,
//   resized, recolored, retyped, renamed, hid or locked keeps that change, and
//   a statistic you pinned keeps its pinned numbers. What you didn't change
//   follows the new layout (a card's year, a title's dates).
// "Changed" is measured against the piece as the layout made it (madeOf,
// recorded at layout time in statsTemplate.made), property by property, so a
// recolored card still takes the new year's label. A project saved before
// that record existed keeps your added elements and the colors you gave maps
// and charts (the old rule), since what else you changed can't be told.
// Pieces are paired by type, in order (the third card with the third card):
// a layout's structure doesn't depend on its year, state or dates.

const SKIP = new Set(['id', 'type', 'parent', 'data']);
const WHOLE = new Set(['box']); // a box you changed is yours as a whole (not your x with its y)
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const plain = (v) => v && typeof v === 'object' && !Array.isArray(v);
const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));

// What the layout made, for telling later what you changed.
export function madeOf(doc) {
  const ids = new Set(doc.statsTemplate?.ids || []);
  const made = {};
  for (const e of doc.elements) {
    if (!ids.has(e.id)) continue;
    const m = {};
    for (const [k, v] of Object.entries(e)) if (k !== 'id' && k !== 'parent') m[k] = clone(v);
    const vb = {};
    for (const [f, v] of Object.entries(doc.variants || {})) if (v.boxes?.[e.id]) vb[f] = v.boxes[e.id];
    m.vboxes = vb;
    made[e.id] = m;
  }
  return made;
}

// Your changes to an object (style, card...): only the properties you changed.
function changedProps(old = {}, made = {}) {
  const out = {};
  for (const k of new Set([...Object.keys(old), ...Object.keys(made)])) if (!same(old[k], made[k])) out[k] = old[k];
  return out;
}

// The fresh piece with your changes to the old one.
function withYourChanges(fresh, old, made) {
  const next = { ...fresh };
  for (const k of new Set([...Object.keys(old), ...Object.keys(made)])) {
    if (SKIP.has(k) || k === 'vboxes' || same(old[k], made[k])) continue;
    next[k] = !WHOLE.has(k) && plain(old[k]) && plain(made[k]) && plain(fresh[k]) ? { ...fresh[k], ...changedProps(old[k], made[k]) } : old[k];
  }
  // A statistic: pinned (or set live) by you keeps that; a query you changed keeps those settings.
  if (old.data || made.data) {
    const od = old.data || {};
    const md = made.data || {};
    if (od.mode !== md.mode || !same(od.pinned, md.pinned)) next.data = od;
    else if (fresh.data && (!same(od.q, md.q) || !same(od.qy, md.qy))) {
      next.data = { ...fresh.data };
      for (const q of ['q', 'qy']) if (!same(od[q], md[q])) next.data[q] = plain(od[q]) && plain(md[q]) && plain(fresh.data[q]) ? { ...fresh.data[q], ...changedProps(od[q], md[q]) } : od[q];
    }
  }
  return next;
}

// The layout's pieces paired, old id -> new id, by type in order.
function pairs(prevEls, nextEls) {
  const pool = new Map();
  for (const e of nextEls) {
    if (!pool.has(e.type)) pool.set(e.type, []);
    pool.get(e.type).push(e.id);
  }
  const out = new Map();
  for (const e of prevEls) {
    const q = pool.get(e.type);
    if (q?.length) out.set(e.id, q.shift());
  }
  return out;
}

// prev: the composition before; next: statsDocument's fresh layout.
// -> the composition to show (next's statsTemplate, so what it made is recorded afresh).
export function relayout(prev, next) {
  const layoutIds = new Set(prev.statsTemplate?.ids || []);
  const isLayout = (e) => layoutIds.has(e.id) || e.type === 'template';
  const prevLayout = prev.elements.filter((e) => layoutIds.has(e.id));
  const nextLayout = next.elements.filter((e) => e.type !== 'template');
  const map = pairs(prevLayout, nextLayout); // old layout id -> new layout id
  const made = prev.statsTemplate?.made || null;
  const byId = new Map(prev.elements.map((e) => [e.id, e]));
  const variants = Object.fromEntries(Object.entries(next.variants || {}).map(([f, v]) => [f, { ...v, boxes: { ...v.boxes } }]));

  // The layout's pieces with your changes to them.
  const nextById = new Map(next.elements.map((e) => [e.id, e]));
  for (const [oldId, newId] of map) {
    const old = byId.get(oldId);
    const fresh = nextById.get(newId);
    let patched = fresh;
    if (made?.[oldId]) {
      patched = withYourChanges(fresh, old, made[oldId]);
      for (const [f, v] of Object.entries(prev.variants || {})) {
        const ob = v.boxes?.[oldId];
        if (ob && !same(ob, made[oldId].vboxes?.[f]) && variants[f]) variants[f].boxes[newId] = ob;
      }
    } else if (old.style?.classColors || old.style?.ramp) {
      patched = { ...fresh, style: { ...fresh.style, classColors: old.style.classColors || null, ramp: old.style.ramp } };
    }
    // A piece you put in one of your groups stays in it.
    if (old.parent && !layoutIds.has(old.parent) && byId.has(old.parent)) patched = { ...patched, parent: old.parent };
    nextById.set(newId, patched);
  }

  // Your own elements, each placed just above the layout piece it sat above.
  const ownAfter = new Map(); // new layout id (or '' for the very bottom) -> [your elements]
  let anchor = '';
  for (const e of prev.elements) {
    if (isLayout(e)) {
      if (e.type === 'template') anchor = next.elements.find((x) => x.type === 'template')?.id || anchor;
      else if (map.has(e.id)) anchor = map.get(e.id);
      continue;
    }
    // A child of a layout group: kept, in that group's new self (or out of it, if it's gone).
    const own = e.parent && layoutIds.has(e.parent) ? { ...e, parent: map.get(e.parent) || null } : e;
    if (!ownAfter.has(anchor)) ownAfter.set(anchor, []);
    ownAfter.get(anchor).push(own);
    for (const [f, v] of Object.entries(prev.variants || {})) if (v.boxes?.[e.id] && variants[f]) variants[f].boxes[e.id] = v.boxes[e.id];
  }
  const elements = [...(ownAfter.get('') || [])];
  for (const e of next.elements) {
    elements.push(nextById.get(e.id));
    elements.push(...(ownAfter.get(e.id) || []));
  }
  // The background: yours if you changed it.
  const bgMade = prev.statsTemplate?.background;
  const background = made && bgMade !== undefined && !same(prev.canvas.background, bgMade) ? prev.canvas.background : next.canvas.background;
  return { ...next, variants, elements, canvas: { ...next.canvas, background } };
}
