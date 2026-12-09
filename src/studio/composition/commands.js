// Every change to a composition is a command applied by applyCommand(doc,
// cmd) -> a new document. Untouched elements keep their objects (structural
// sharing), so undo stores only what changed and renderer caches stay valid.
// A command that changes nothing returns the same document.
//
// Commands: add, update, updateMany, remove, move, setBox, order, group,
// ungroup, duplicate, setCanvas, setVariantBox, setMeta, setIntegrity,
// setBinding, setAssets; motion: setAnim, setKey, removeKey (animate.js);
// scenes: copyScene. Protected elements (credit, validity, designation)
// can be moved and restyled but not removed or hidden: those throw.
//
// No DOM: tested in Node (scripts/test-composition.mjs).

import { newId, PROTECTED_TYPES } from './document.js';
// Times, legends and the designation are yours like any element (owner, 2026-12-08: "we don't
// need to babysit people"): hidden, faded, deleted or animated as you choose. (Remix's own
// designs still keep them whole: remix/validate.js.)
const NO_TYPES = new Set();
import { selectionBounds } from './geometry.js';
import { animatable, withKey, KEY_SNAP } from './animate.js';

export class CommandRefused extends Error {}

const byIdOf = (doc) => new Map(doc.elements.map((e) => [e.id, e]));
// An element and everything inside it (a group's children, at any depth).
export function withDescendants(doc, ids) {
  const out = new Set(ids);
  let grew = true;
  while (grew) {
    grew = false;
    for (const e of doc.elements) if (e.parent && out.has(e.parent) && !out.has(e.id)) {
      out.add(e.id);
      grew = true;
    }
  }
  return out;
}
// What a copy takes along: members of groups, and a statistics map's legend
// (a map's colors are read by its legend: the copy gets its own, bound to it).
export function withCompanions(doc, ids) {
  const out = withDescendants(doc, ids);
  for (const e of doc.elements) if (e.type === 'legend' && e.source?.stat && out.has(e.source.map)) out.add(e.id);
  return out;
}
const mapEls = (doc, fn) => {
  let changed = false;
  const elements = doc.elements.map((e) => {
    const n = fn(e);
    if (n !== e) changed = true;
    return n;
  });
  return changed ? { ...doc, elements } : doc;
};
const samePatch = (e, patch) => Object.entries(patch).every(([k, v]) => (k === 'style' || k === 'box' ? Object.entries(v || {}).every(([kk, vv]) => e[k]?.[kk] === vv) : e[k] === v));
function patched(e, patch) {
  if (samePatch(e, patch)) return e;
  const n = { ...e, ...patch };
  if (patch.style) n.style = { ...e.style, ...patch.style };
  if (patch.box) n.box = { ...e.box, ...patch.box };
  return n;
}
const moveBox = (b, dx, dy) => ({ ...b, x: b.x + dx, y: b.y + dy });

export function applyCommand(doc, cmd) {
  switch (cmd.type) {
    case 'add': {
      if (!cmd.elements?.length) return doc;
      const at = cmd.index ?? doc.elements.length;
      const elements = doc.elements.slice();
      elements.splice(at, 0, ...cmd.elements);
      return { ...doc, elements };
    }
    case 'update':
      return mapEls(doc, (e) => (e.id === cmd.id ? patched(e, cmd.patch) : e));
    case 'updateMany':
      return mapEls(doc, (e) => (cmd.patches[e.id] ? patched(e, cmd.patches[e.id]) : e));
    case 'remove': {
      const ids = withDescendants(doc, cmd.ids);
      // A map's own credit goes with the map (it has nothing left to credit).
      for (const e of doc.elements) if (PROTECTED_TYPES.has(e.type) && e.source?.map && ids.has(e.source.map)) ids.add(e.id);
      if (!doc.elements.some((e) => ids.has(e.id))) return doc;
      const variants = Object.fromEntries(Object.entries(doc.variants || {}).map(([f, v]) => [f, { ...v, boxes: Object.fromEntries(Object.entries(v.boxes || {}).filter(([id]) => !ids.has(id))) }]));
      return { ...doc, elements: doc.elements.filter((e) => !ids.has(e.id)), variants };
    }
    // One piece for another, in the same place in the drawing order (Undo brings the old one back).
    case 'replace': {
      const ids = withDescendants(doc, cmd.ids);
      const at = doc.elements.findIndex((e) => ids.has(e.id));
      if (at < 0 || !cmd.elements?.length) return doc;
      const variants = Object.fromEntries(Object.entries(doc.variants || {}).map(([f, v]) => [f, { ...v, boxes: Object.fromEntries(Object.entries(v.boxes || {}).filter(([id]) => !ids.has(id))) }]));
      const rest = doc.elements.filter((e) => !ids.has(e.id));
      const before = doc.elements.slice(0, at).filter((e) => !ids.has(e.id)).length;
      return { ...doc, elements: [...rest.slice(0, before), ...cmd.elements, ...rest.slice(before)], variants };
    }
    case 'move': {
      if (!cmd.dx && !cmd.dy) return doc;
      const ids = withDescendants(doc, cmd.ids);
      return mapEls(doc, (e) => (ids.has(e.id) && !e.locked ? { ...e, box: moveBox(e.box, cmd.dx, cmd.dy) } : e));
    }
    case 'setBox':
      return mapEls(doc, (e) => (e.id === cmd.id ? patched(e, { box: cmd.box, ...(cmd.rotation != null ? { rotation: cmd.rotation } : {}) }) : e));
    case 'order':
      return reorder(doc, cmd.ids, cmd.to);
    case 'group': {
      const byId = byIdOf(doc);
      const members = cmd.ids.map((id) => byId.get(id)).filter(Boolean);
      if (members.length < 2) return doc;
      const parent = members[0].parent;
      if (!members.every((m) => m.parent === parent)) throw new CommandRefused('Only elements at the same level can be grouped.');
      const gid = cmd.id || newId('g');
      const inGroup = withDescendants(doc, members.map((m) => m.id));
      const top = Math.max(...doc.elements.map((e, i) => (inGroup.has(e.id) ? i : -1)));
      const b = selectionBounds(members);
      const group = { id: gid, type: 'group', name: cmd.name || 'Group', box: b, rotation: 0, opacity: 1, locked: false, hidden: false, parent, ...(members[0].scene ? { scene: members[0].scene } : {}) };
      // The group takes the topmost member's place; its members follow it, in their order.
      const moving = doc.elements.filter((e) => inGroup.has(e.id)).map((e) => (members.some((m) => m.id === e.id) ? { ...e, parent: gid } : e));
      const rest = doc.elements.filter((e) => !inGroup.has(e.id));
      const before = doc.elements.slice(0, top + 1).filter((e) => !inGroup.has(e.id)).length;
      return { ...doc, elements: [...rest.slice(0, before), group, ...moving, ...rest.slice(before)] };
    }
    case 'ungroup': {
      const g = doc.elements.find((e) => e.id === cmd.id && e.type === 'group');
      if (!g) return doc;
      return { ...doc, elements: doc.elements.filter((e) => e.id !== g.id).map((e) => (e.parent === g.id ? { ...e, parent: g.parent } : e)) };
    }
    case 'duplicate': {
      const ids = withCompanions(doc, cmd.ids);
      const src = doc.elements.filter((e) => ids.has(e.id));
      if (!src.length) return doc;
      const copies = cloneElements(src, cmd.offset ?? 24);
      const top = Math.max(...doc.elements.map((e, i) => (ids.has(e.id) ? i : -1)));
      const elements = doc.elements.slice();
      elements.splice(top + 1, 0, ...copies);
      return { ...doc, elements };
    }
    case 'setCanvas':
      return { ...doc, canvas: { ...doc.canvas, ...cmd.patch, background: cmd.patch.background ? { ...doc.canvas.background, ...cmd.patch.background } : doc.canvas.background } };
    case 'setVariantBox': {
      const v = doc.variants?.[cmd.format] || { size: cmd.size || null, boxes: {} };
      return { ...doc, variants: { ...doc.variants, [cmd.format]: { ...v, boxes: { ...v.boxes, [cmd.id]: cmd.box } } } };
    }
    case 'setMeta':
      return { ...doc, ...pick(cmd.patch, ['name', 'kind']) };
    case 'setIntegrity':
      return { ...doc, integrity: { ...doc.integrity, ...cmd.patch } };
    case 'setBinding':
      return { ...doc, bindings: cmd.binding ? { ...doc.bindings, [cmd.id]: cmd.binding } : Object.fromEntries(Object.entries(doc.bindings).filter(([k]) => k !== cmd.id)) };
    case 'setAssets':
      return { ...doc, assets: cmd.assets };
    // A scene's elements copied into another scene (to): everything kept as it
    // is (required pieces stay required), with new ids; maps, callouts,
    // credits and each shape's own boxes and views follow the copies.
    case 'copyScene': {
      const src = doc.elements.filter((e) => e.scene === cmd.from);
      if (!src.length) return doc;
      const ids = new Map(src.map((e) => [e.id, newId(e.type === 'group' ? 'g' : 'e')]));
      const re = (id) => (id && ids.has(id) ? ids.get(id) : id);
      const copies = src.map((e) => ({
        ...e,
        id: ids.get(e.id),
        scene: cmd.to,
        parent: re(e.parent),
        ...(e.type === 'callout' ? { map: re(e.map) } : {}),
        ...(e.source?.map ? { source: { ...e.source, map: re(e.source.map) } } : {}),
      }));
      const variants = Object.fromEntries(
        Object.entries(doc.variants || {}).map(([f, v]) => {
          const boxes = { ...(v.boxes || {}) };
          const views = v.views ? { ...v.views } : undefined;
          for (const [a, b] of ids) {
            if (v.boxes?.[a]) boxes[b] = v.boxes[a];
            if (views && v.views[a]) views[b] = v.views[a];
          }
          return [f, { ...v, boxes, ...(views ? { views } : {}) }];
        })
      );
      return { ...doc, elements: [...doc.elements, ...copies], variants };
    }
    // A scene's elements gone with it.
    case 'removeScene': {
      if (!doc.elements.some((e) => e.scene === cmd.scene)) return doc;
      const gone = new Set(doc.elements.filter((e) => e.scene === cmd.scene).map((e) => e.id));
      const variants = Object.fromEntries(Object.entries(doc.variants || {}).map(([f, v]) => [f, { ...v, boxes: Object.fromEntries(Object.entries(v.boxes || {}).filter(([id]) => !gone.has(id))) }]));
      return { ...doc, elements: doc.elements.filter((e) => !gone.has(e.id)), variants };
    }
    // Motion (animate.js): entrance, exit and keyframes. Required information,
    // groups and templates stay still.
    case 'setAnim':
    case 'setKey':
    case 'removeKey':
      return mapEls(doc, (e) => {
        if (e.id !== cmd.id) return e;
        if (!animatable(e, NO_TYPES)) throw new CommandRefused("This can't be animated.");
        const anim = { ...(e.anim || {}) };
        if (cmd.type === 'setAnim') Object.assign(anim, cmd.patch);
        else if (cmd.type === 'setKey') anim.keys = withKey(e, cmd.t, cmd.patch);
        else anim.keys = (anim.keys || []).filter((k) => Math.abs(k.t - cmd.t) > KEY_SNAP);
        if (!anim.keys?.length) delete anim.keys;
        for (const k of ['in', 'out']) if (anim[k]?.kind === 'none') delete anim[k];
        return { ...e, anim: Object.keys(anim).length ? anim : undefined };
      });
    default:
      throw new Error(`Unknown command ${cmd.type}`);
  }
}
const pick = (o, keys) => Object.fromEntries(keys.filter((k) => k in (o || {})).map((k) => [k, o[k]]));

// Copies with new ids (group membership kept among the copies), moved by offset.
// Copies of protected elements become plain text, since the original stays.
export function cloneElements(els, offset = 0) {
  const ids = new Map(els.map((e) => [e.id, newId(e.type === 'group' ? 'g' : 'e')]));
  // A statistics map's legend copied with its map stays its legend (bound to the copy); other required pieces become plain text.
  const keeps = (e) => e.type === 'legend' && e.source?.stat && ids.has(e.source.map);
  return els.map((e) => ({
    ...e,
    id: ids.get(e.id),
    parent: e.parent && ids.has(e.parent) ? ids.get(e.parent) : e.parent,
    box: moveBox(e.box, offset, offset),
    style: e.style ? { ...e.style } : e.style,
    ...(keeps(e) ? { source: { ...e.source, map: ids.get(e.source.map) } } : PROTECTED_TYPES.has(e.type) ? { type: 'text', text: e.text || '', source: undefined } : {}),
  }));
}

// Layer order. to: front | back | forward | backward. Groups move with their members.
function reorder(doc, ids, to) {
  const moving = withDescendants(doc, ids);
  const block = doc.elements.filter((e) => moving.has(e.id));
  if (!block.length) return doc;
  const rest = doc.elements.filter((e) => !moving.has(e.id));
  const first = doc.elements.findIndex((e) => moving.has(e.id));
  const last = doc.elements.length - 1 - [...doc.elements].reverse().findIndex((e) => moving.has(e.id));
  let at;
  if (to === 'front') at = rest.length;
  else if (to === 'back') at = 0;
  else if (to === 'forward') {
    // Past the next sibling (with its members) above the block.
    const parent = block[0].parent;
    const next = doc.elements.slice(last + 1).find((e) => e.parent === parent);
    if (!next) return doc;
    const nextBlock = withDescendants(doc, [next.id]);
    const after = doc.elements.findLastIndex((e) => nextBlock.has(e.id));
    at = doc.elements.slice(0, after + 1).filter((e) => !moving.has(e.id)).length;
  } else {
    const parent = block[0].parent;
    const prev = doc.elements.slice(0, first).reverse().find((e) => e.parent === parent);
    if (!prev) return doc;
    // A previous sibling's place is where its group starts.
    let start = doc.elements.indexOf(prev);
    const byId = byIdOf(doc);
    let p = prev;
    while (p.parent && p.parent !== parent) {
      p = byId.get(p.parent);
      start = doc.elements.indexOf(p);
    }
    at = doc.elements.slice(0, start).filter((e) => !moving.has(e.id)).length;
  }
  const elements = [...rest.slice(0, at), ...block, ...rest.slice(at)];
  return elements.every((e, i) => e === doc.elements[i]) ? doc : { ...doc, elements };
}
