// The composition editor: selecting and changing elements on the canvas with
// a pointer and keys. No React and no DOM: the workspace passes pointer
// positions (canvas pixels of the shape being edited) and keys, and gives it
// a host:
//   host.getDoc(), host.setDoc(next, { live }) (live: during a drag; the whole
//     drag is one undo step), host.format() (the shape being edited),
//   host.pxPerScreen() (canvas pixels per screen pixel: handles keep their size
//     on screen), host.redraw(), host.changed() (selection or tool changed),
//   host.notify(text) (a refusal or hint to show), host.clipboard (get/set, optional).
//   Videos (optional): host.pose(el) -> el as it is on screen now (its motion
//   applied) or null when it isn't showing; host.keyTime(el) -> the moment on
//   el's own clock (animate.js) while the preview is on a moving element, else
//   null; host.shapeK() -> the shape's scale against the composition;
//   host.adopt(elements) -> pasted elements made part of what's on screen. A move,
//   resize or turn of an element with keyframes records a key at that moment.
//
// Every change goes through applyCommand (commands.js). In a shape other than
// the composition's own, moves and resizes are saved as that shape's own
// boxes (variants), so the other shapes are never disturbed.
//
// No DOM: tested in Node (scripts/test-composition.mjs).

import { applyCommand, cloneElements, CommandRefused, withDescendants, withCompanions } from './commands.js';
import { boxIn } from './document.js';
import { poseFor } from './animate.js';
import { corners, hitTest, inMarquee, resizeBox, rotationTo, selectionBounds, snapMove, toLocal, lockedUp, alignMoves, distributeMoves, scaleMembers, turnMembers, angleFrom } from './geometry.js';

// Does resizing keep the element's proportions? Its own "Keep proportions" setting, or by
// default for pictures (QA ST-E02).
export const keepsRatio = (el) => el.keepRatio ?? ['image', 'clip'].includes(el.type);

const HANDLE = 9; // screen pixels
const TAP = 4; // screen pixels a press may move and still be a click
const ROT_GAP = 34; // screen pixels from the box to the rotate handle

export const HANDLES = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
const HANDLE_AT = { nw: [0, 0], n: [0.5, 0], ne: [1, 0], e: [1, 0.5], se: [1, 1], s: [0.5, 1], sw: [0, 1], w: [0, 0.5] };

export function createCompositionEditor(host) {
  const st = { sel: [], gesture: null, guides: [], marquee: null, hover: null, mapMode: null };
  const fmt = () => host.format?.() || host.getDoc().canvas.format;
  // The elements as they are in the shape being edited (variant boxes applied).
  const view = (doc = host.getDoc()) =>
    doc.elements.flatMap((e) => {
      const b = boxIn(doc, e, fmt());
      const el = b === e.box ? e : { ...e, box: b };
      if (!host.pose) return [el];
      const p = host.pose(el, doc);
      return p ? [p] : [];
    });
  // The moment a keyframed element's change is recorded at (null: change its place itself).
  const keyAt = (el) => (el?.anim?.keys?.length ? host.keyTime?.(el) ?? null : null);
  const rotCmd = (doc, id, rotation) => {
    const el = doc.elements.find((e) => e.id === id);
    const t = keyAt(el);
    return t != null ? { type: 'setKey', id, t, patch: { rotation } } : { type: 'update', id, patch: { rotation } };
  };
  const s = () => host.pxPerScreen?.() || 1;
  const byId = (els, id) => els.find((e) => e.id === id);
  const run = (doc, cmd) => {
    try {
      return applyCommand(doc, cmd);
    } catch (err) {
      if (err instanceof CommandRefused) {
        host.notify?.(err.message);
        return doc;
      }
      throw err;
    }
  };
  // A new box for an element in the shape being edited.
  const boxCmd = (doc, id, box) => {
    const el = doc.elements.find((e) => e.id === id);
    const t = keyAt(el);
    if (t != null) return { type: 'setKey', id, t, patch: poseFor(boxIn(doc, el, fmt()), box, host.shapeK?.() || 1) };
    return boxCmdPlain(doc, id, box);
  };
  const boxCmdPlain = (doc, id, box) =>
    fmt() === doc.canvas.format || !doc.variants
      ? { type: 'setBox', id, box }
      : { type: 'setVariantBox', format: fmt(), id, box, size: doc.variants?.[fmt()]?.size };
  const setBoxes = (doc, boxes) => {
    let d = doc;
    for (const [id, box] of Object.entries(boxes)) d = run(d, boxCmd(d, id, box));
    return d;
  };
  // The selection, widened to whole groups: picking a member picks its group.
  const topOf = (els, el) => {
    let x = el;
    while (x.parent) {
      const p = byId(els, x.parent);
      if (!p) break;
      x = p;
    }
    return x;
  };
  const selected = (els = view()) => st.sel.map((id) => byId(els, id)).filter(Boolean);
  // The elements a selection moves (groups with their members), minus locked ones.
  const movers = (els) => {
    const doc = host.getDoc();
    const ids = withDescendants(doc, st.sel);
    return els.filter((e) => ids.has(e.id) && e.type !== 'group' && !lockedUp(els, e));
  };

  // A group as one thing (QA ST-E01): its members (at any depth), the box around them, and
  // whether it can be resized or turned (not while it or a member is locked; maps don't turn).
  const groupOf = (els, g) => {
    const ids = withDescendants(host.getDoc(), [g.id]);
    const members = els.filter((e) => ids.has(e.id) && e.type !== 'group');
    const box = members.length ? selectionBounds(members) : null;
    const locked = lockedUp(els, g) || members.some((m) => lockedUp(els, m));
    return { members, box, locked, turns: !members.some((m) => m.type === 'map'), own: fmt() === host.getDoc().canvas.format };
  };
  // Every member's new box (and style and turn) in one go.
  const applyMembers = (doc, changes) => {
    let d = doc;
    for (const [id, c] of Object.entries(changes)) {
      d = run(d, boxCmd(d, id, c.box));
      if (c.style) d = run(d, { type: 'update', id, patch: { style: c.style } });
      if (c.rotation != null) d = run(d, rotCmd(d, id, c.rotation));
    }
    return d;
  };

  // Handles of the selection (one element: its own rotated handles; a group: the box around its members).
  function handleAt(p) {
    const els = view();
    const sel = selected(els);
    if (sel.length !== 1) return null;
    const el = sel[0];
    if (el.type === 'group') {
      const g = groupOf(els, el);
      if (g.locked || !g.box || g.box.w < 1 || g.box.h < 1) return null;
      const r = HANDLE * s();
      const b = g.box;
      if (g.turns && Math.hypot(p[0] - (b.x + b.w / 2), p[1] - (b.y - ROT_GAP * s())) <= r * 1.4) return { kind: 'gturn', el };
      for (const h of HANDLES) {
        const [u, v] = HANDLE_AT[h];
        if (Math.abs(p[0] - (b.x + u * b.w)) <= r && Math.abs(p[1] - (b.y + v * b.h)) <= r) return { kind: 'gsize', handle: h, el };
      }
      return null;
    }
    if (lockedUp(els, el)) return null;
    const r = HANDLE * s();
    if (el.type === 'line') {
      const pts = (el.points || []).map(([u, v]) => [el.box.x + u * el.box.w, el.box.y + v * el.box.h]);
      const i = pts.findIndex(([x, y]) => Math.hypot(p[0] - x, p[1] - y) <= r * 1.4);
      return i >= 0 ? { kind: 'point', i, el } : null;
    }
    const [lx, ly] = toLocal(el, p);
    const b = el.box;
    if (el.type !== 'map' && Math.hypot(lx - (b.x + b.w / 2), ly - (b.y - ROT_GAP * s())) <= r * 1.4) return { kind: 'rotate', el };
    for (const h of HANDLES) {
      const [u, v] = HANDLE_AT[h];
      if (Math.abs(lx - (b.x + u * b.w)) <= r && Math.abs(ly - (b.y + v * b.h)) <= r) return { kind: 'resize', handle: h, el };
    }
    return null;
  }

  function down(p, e = {}) {
    const doc = host.getDoc();
    const els = view(doc);
    const h = handleAt(p);
    if (h) {
      st.gesture = { kind: h.kind, start: p, el: h.el, handle: h.handle, i: h.i, base: doc };
      return true;
    }
    const hit = hitTest(els, p, { tol: 6 * s() });
    if (hit) {
      // Deep select (Ctrl/Cmd): the element itself, not its group.
      const target = e.ctrlKey || e.metaKey ? hit : topOf(els, hit);
      if (e.shiftKey) {
        st.sel = st.sel.includes(target.id) ? st.sel.filter((x) => x !== target.id) : [...st.sel, target.id];
        host.changed?.();
        st.gesture = null;
        return true;
      }
      if (!st.sel.includes(target.id)) st.sel = [target.id];
      host.changed?.();
      st.gesture = { kind: 'move', start: p, base: doc, moved: false };
      return true;
    }
    if (!e.shiftKey) st.sel = [];
    st.gesture = { kind: 'marquee', start: p, add: !!e.shiftKey, before: st.sel.slice() };
    st.marquee = { x: p[0], y: p[1], w: 0, h: 0 };
    host.changed?.();
    return true;
  }

  function move(p, e = {}) {
    const g = st.gesture;
    if (!g) {
      st.hover = p;
      return false;
    }
    const dx = p[0] - g.start[0];
    const dy = p[1] - g.start[1];
    if (g.kind === 'marquee') {
      st.marquee = { x: g.start[0], y: g.start[1], w: dx, h: dy };
      const inside = inMarquee(view(), st.marquee).map((el) => topOf(view(), el).id);
      st.sel = [...new Set([...(g.add ? g.before : []), ...inside])];
      host.changed?.();
      host.redraw?.();
      return true;
    }
    if (!g.moved && Math.hypot(dx, dy) < TAP * s()) return true;
    g.moved = true;
    const base = g.base;
    const els = view(base);
    if (g.kind === 'move') {
      const ms = movers(els);
      if (!ms.length) return true;
      const b = selectionBounds(ms);
      const others = els.filter((x) => !ms.includes(x) && x.type !== 'group' && x.type !== 'template');
      const snap = e.altKey ? { dx: 0, dy: 0, guides: [] } : snapMove({ ...b, x: b.x + dx, y: b.y + dy }, others, { w: canvasW(base), h: canvasH(base) }, 7 * s());
      st.guides = snap.guides;
      const boxes = Object.fromEntries(ms.map((m) => [m.id, { ...m.box, x: m.box.x + dx + snap.dx, y: m.box.y + dy + snap.dy }]));
      host.setDoc(setBoxes(base, boxes), { live: true });
      return true;
    }
    if (g.kind === 'gsize' || g.kind === 'gturn') {
      const grp = groupOf(els, byId(els, g.el.id));
      if (!grp.box) return true;
      if (g.kind === 'gsize') {
        // Always in proportion: text, maps and rounded corners can't be stretched one way.
        const to = resizeBox({ box: grp.box, rotation: 0 }, g.handle, dx, dy, { keepRatio: true, min: 8 });
        host.setDoc(applyMembers(base, scaleMembers(grp.members, grp.box, to, grp.own)), { live: true });
      } else {
        const c = [grp.box.x + grp.box.w / 2, grp.box.y + grp.box.h / 2];
        let deg = angleFrom(c, p) - angleFrom(c, g.start);
        if (!e.shiftKey) deg = Math.round(deg / 15) * 15;
        st.turned = ((Math.round(deg) % 360) + 540) % 360 - 180;
        host.setDoc(applyMembers(base, turnMembers(grp.members, c, deg)), { live: true });
      }
      return true;
    }
    const el = byId(els, g.el.id);
    if (g.kind === 'resize') {
      // An element set to keep its proportions (pictures are, unless changed: keepsRatio) keeps them
      // unless Shift is held; everything else keeps them only with Shift.
      const keep = keepsRatio(el) ? !e.shiftKey : !!e.shiftKey;
      const box = resizeBox(el, g.handle, dx, dy, { keepRatio: keep, min: 8 });
      host.setDoc(setBoxes(base, { [el.id]: box }), { live: true });
      return true;
    }
    if (g.kind === 'rotate') {
      const rot = rotationTo(el, p, !e.shiftKey);
      host.setDoc(run(base, rotCmd(base, el.id, rot)), { live: true }); // rotation is the same in every shape
      return true;
    }
    if (g.kind === 'point') {
      // A line's end: the box is refitted around its points.
      const pts = el.points.map(([u, v]) => [el.box.x + u * el.box.w, el.box.y + v * el.box.h]);
      pts[g.i] = [pts[g.i][0] + dx, pts[g.i][1] + dy];
      const x0 = Math.min(...pts.map((q) => q[0]));
      const y0 = Math.min(...pts.map((q) => q[1]));
      const w = Math.max(...pts.map((q) => q[0])) - x0;
      const h = Math.max(...pts.map((q) => q[1])) - y0;
      const box = { x: x0, y: y0, w, h };
      const points = pts.map(([x, y]) => [w ? (x - x0) / w : 0, h ? (y - y0) / h : 0]);
      let d = setBoxes(base, { [el.id]: box });
      d = run(d, { type: 'update', id: el.id, patch: { points } });
      host.setDoc(d, { live: true });
      return true;
    }
    return true;
  }

  function up() {
    const g = st.gesture;
    st.gesture = null;
    st.guides = [];
    st.turned = null;
    if (g?.kind === 'marquee') st.marquee = null;
    if (g && g.kind !== 'marquee' && g.moved) host.setDoc(host.getDoc(), { live: false }); // the end of the drag: one step
    host.changed?.();
    host.redraw?.();
    return !!g;
  }
  // The pointer was taken away (a second finger, a lost capture): back to before the drag.
  function cancel() {
    const g = st.gesture;
    st.gesture = null;
    st.guides = [];
    st.marquee = null;
    if (g?.base && g.moved) host.setDoc(g.base, { live: false });
    if (g?.kind === 'marquee') st.sel = g.before;
    host.changed?.();
    host.redraw?.();
  }

  const canvasW = (doc) => doc.variants?.[fmt()]?.size?.[0] || doc.canvas.w;
  const canvasH = (doc) => doc.variants?.[fmt()]?.size?.[1] || doc.canvas.h;

  // ---------- actions (buttons, menus and keys)
  const apply = (fn) => {
    const doc = host.getDoc();
    const next = fn(doc);
    if (next !== doc) host.setDoc(next, { live: false });
    host.changed?.();
    host.redraw?.();
    return next;
  };
  // A locked element (or one in a locked group) keeps its place, size, words and
  // look: every edit refuses it, from the inspector, keys and menus as from the
  // canvas. Locking, showing or hiding, and renaming still work. (QA ST-011)
  const FREE = new Set(['locked', 'hidden', 'name']);
  const isLocked = (doc, id) => {
    const els = view(doc);
    const el = byId(els, id);
    return !!el && lockedUp(els, el);
  };
  const refuseLocked = (doc, ids, patch = null) => {
    if (patch && Object.keys(patch).every((k) => FREE.has(k))) return [];
    const locked = ids.filter((id) => isLocked(doc, id));
    if (locked.length) {
      const el = byId(view(doc), locked[0]);
      host.notify?.(`${el?.name || 'This element'} is locked. Unlock it to change it.`);
    }
    return locked;
  };
  const actions = {
    select: (ids) => {
      st.sel = ids.slice();
      host.changed?.();
      host.redraw?.();
    },
    selectAll: () => actions.select(view().filter((e) => !e.parent && e.type !== 'template' && !e.hidden && !e.locked).map((e) => e.id)),
    clear: () => actions.select([]),
    remove: () =>
      apply((doc) => {
        if (refuseLocked(doc, st.sel).length) return doc;
        const next = run(doc, { type: 'remove', ids: st.sel });
        if (next !== doc) st.sel = [];
        return next;
      }),
    nudge: (dx, dy) =>
      apply((doc) => {
        const ms = movers(view(doc));
        return setBoxes(doc, Object.fromEntries(ms.map((m) => [m.id, { ...m.box, x: m.box.x + dx, y: m.box.y + dy }])));
      }),
    duplicate: () =>
      apply((doc) => {
        const before = new Set(doc.elements.map((e) => e.id));
        const next = run(doc, { type: 'duplicate', ids: st.sel, offset: 24 });
        st.sel = next.elements.filter((e) => !before.has(e.id) && !(e.parent && !before.has(e.parent) && next.elements.find((x) => x.id === e.parent))).map((e) => e.id);
        return next;
      }),
    copy: () => {
      const doc = host.getDoc();
      const ids = withCompanions(doc, st.sel);
      const els = view(doc).filter((e) => ids.has(e.id));
      if (els.length) host.clipboard?.set(JSON.parse(JSON.stringify(els)));
      return els.length;
    },
    cut: () => {
      if (actions.copy()) actions.remove();
    },
    paste: () => {
      const items = host.clipboard?.get();
      if (!items?.length) return;
      apply((doc) => {
        // host.adopt: what's pasted joins the scene on screen (its times counted from there).
        const copies = host.adopt ? host.adopt(cloneElements(items, 24)) : cloneElements(items, 24);
        host.clipboard.set(copies.map((c) => ({ ...c }))); // pasting again steps further
        st.sel = copies.filter((c) => !c.parent || !copies.some((x) => x.id === c.parent)).map((c) => c.id);
        return run(doc, { type: 'add', elements: copies });
      });
    },
    group: () =>
      apply((doc) => {
        if (st.sel.length < 2) return doc;
        const next = run(doc, { type: 'group', ids: st.sel });
        if (next !== doc) st.sel = [next.elements.find((e) => e.type === 'group' && !doc.elements.some((x) => x.id === e.id)).id];
        return next;
      }),
    ungroup: () =>
      apply((doc) => {
        let d = doc;
        const out = [];
        for (const id of st.sel) {
          const g = doc.elements.find((e) => e.id === id && e.type === 'group');
          if (!g) {
            out.push(id);
            continue;
          }
          out.push(...doc.elements.filter((e) => e.parent === id).map((e) => e.id));
          d = run(d, { type: 'ungroup', id });
        }
        st.sel = out;
        return d;
      }),
    order: (to) => apply((doc) => run(doc, { type: 'order', ids: st.sel, to })),
    lock: (on) => apply((doc) => run(doc, { type: 'updateMany', patches: Object.fromEntries(st.sel.map((id) => [id, { locked: on }])) })),
    hide: (on) => apply((doc) => run(doc, { type: 'updateMany', patches: Object.fromEntries(st.sel.map((id) => [id, { hidden: on }])) })),
    align: (edge, toCanvas = false) =>
      apply((doc) => {
        const els = view(doc);
        const sel = movers(els).filter((e) => !e.parent || !st.sel.includes(e.parent));
        if (!sel.length || (sel.length < 2 && !toCanvas)) return doc;
        const moves = alignMoves(selected(els).length > 1 ? selected(els) : sel, edge, toCanvas ? { x: 0, y: 0, w: canvasW(doc), h: canvasH(doc) } : undefined);
        return moveBy(doc, els, moves);
      }),
    distribute: (axis) =>
      apply((doc) => {
        const els = view(doc);
        const sel = selected(els);
        if (sel.length < 3) return doc;
        return moveBy(doc, els, distributeMoves(sel, axis));
      }),
    // Typed numbers in the inspector (shape being edited).
    setBox: (id, box, rotation) =>
      apply((doc) => {
        if (refuseLocked(doc, [id]).length) return doc;
        host.boundary?.(); // each typed value: its own undo step
        const shown = byId(view(doc), id) || { box: boxIn(doc, doc.elements.find((e) => e.id === id), fmt()) };
        // "Keep proportions": a typed width brings the height with it, and the other way round.
        const b0 = shown.box;
        if (box && keepsRatio(shown) && b0.w > 0 && b0.h > 0 && shown.type !== 'line') {
          if (box.w != null && box.h == null) box = { ...box, h: Math.round(((box.w * b0.h) / b0.w) * 100) / 100 };
          else if (box.h != null && box.w == null) box = { ...box, w: Math.round(((box.h * b0.w) / b0.h) * 100) / 100 };
        }
        let d = box ? run(doc, boxCmd(doc, id, { ...b0, ...box })) : doc;
        if (rotation != null) d = run(d, rotCmd(d, id, rotation));
        return d;
      }),
    // A group's box typed in (x, y move it; w or h resize it in proportion from its top left
    // corner), or turned by deg about its middle.
    setGroup: (id, box) =>
      apply((doc) => {
        const els = view(doc);
        const g = byId(els, id) && groupOf(els, byId(els, id));
        if (!g?.box) return doc;
        if (g.locked) return refuseLocked(doc, [id, ...g.members.map((m) => m.id)]), doc;
        host.boundary?.();
        const b = g.box;
        const k = box.w != null && b.w > 0 ? box.w / b.w : box.h != null && b.h > 0 ? box.h / b.h : 1;
        const to = { x: box.x ?? b.x, y: box.y ?? b.y, w: b.w * k, h: b.h * k };
        return applyMembers(doc, scaleMembers(g.members, b, to, k !== 1 && g.own));
      }),
    turnGroup: (id, deg) =>
      apply((doc) => {
        const els = view(doc);
        const g = byId(els, id) && groupOf(els, byId(els, id));
        if (!g?.box || !deg) return doc;
        if (g.locked) return refuseLocked(doc, [id, ...g.members.map((m) => m.id)]), doc;
        if (!g.turns) return host.notify?.("A group with a map in it can't be turned: maps always face north."), doc;
        host.boundary?.();
        return applyMembers(doc, turnMembers(g.members, [g.box.x + g.box.w / 2, g.box.y + g.box.h / 2], deg));
      }),
    groupInfo: (id) => {
      const els = view();
      const el = byId(els, id);
      return el?.type === 'group' ? groupOf(els, el) : null;
    },
    update: (id, patch) => apply((doc) => (refuseLocked(doc, [id], patch).length ? doc : run(doc, { type: 'update', id, patch }))),
    // Motion (videos): entrance and exit, keyframes at a moment on the element's clock.
    setAnim: (id, patch) => apply((doc) => (refuseLocked(doc, [id]).length ? doc : run(doc, { type: 'setAnim', id, patch }))),
    setKey: (id, t, patch) => apply((doc) => (refuseLocked(doc, [id]).length ? doc : run(doc, { type: 'setKey', id, t, patch }))),
    removeKey: (id, t) => apply((doc) => (refuseLocked(doc, [id]).length ? doc : run(doc, { type: 'removeKey', id, t }))),
    updateSelected: (patch) =>
      apply((doc) => {
        const locked = new Set(refuseLocked(doc, st.sel, patch));
        const ids = st.sel.filter((id) => !locked.has(id));
        return ids.length ? run(doc, { type: 'updateMany', patches: Object.fromEntries(ids.map((id) => [id, patch])) }) : doc;
      }),
    // One piece for another (presets.js replacePlan made the new one); the new piece comes selected.
    replace: (ids, els) =>
      apply((doc) => {
        if (refuseLocked(doc, ids).length) return doc;
        const next = run(doc, { type: 'replace', ids, elements: els });
        if (next !== doc) st.sel = els.filter((e) => !els.some((x) => x.id === e.parent)).map((e) => e.id);
        return next;
      }),
    add: (els, select = true) =>
      apply((doc) => {
        const next = run(doc, { type: 'add', elements: els });
        if (select) st.sel = els.filter((e) => !e.parent).map((e) => e.id);
        return next;
      }),
  };
  // Moves (each top-level item with its members) by { id, dx, dy }.
  function moveBy(doc, els, moves) {
    const boxes = {};
    for (const { id, dx, dy } of moves) {
      if (!dx && !dy) continue;
      for (const mid of withDescendants(doc, [id])) {
        const m = byId(els, mid);
        if (m && m.type !== 'group' && !lockedUp(els, m)) boxes[mid] = { ...m.box, x: m.box.x + dx, y: m.box.y + dy };
      }
    }
    return setBoxes(doc, boxes);
  }

  // Keys -> handled? (the workspace skips this while typing in a field).
  function key(e) {
    const k = e.key;
    const mod = e.ctrlKey || e.metaKey;
    if (k === 'Escape') {
      if (st.gesture) cancel();
      else actions.clear();
      return true;
    }
    if (!st.sel.length && !(mod && (k === 'v' || k === 'a'))) return false;
    if (k === 'Delete' || k === 'Backspace') return actions.remove(), true;
    const step = e.shiftKey ? 10 : 1;
    if (k === 'ArrowLeft') return actions.nudge(-step, 0), true;
    if (k === 'ArrowRight') return actions.nudge(step, 0), true;
    if (k === 'ArrowUp') return actions.nudge(0, -step), true;
    if (k === 'ArrowDown') return actions.nudge(0, step), true;
    if (!mod) return false;
    const lk = k.toLowerCase();
    if (lk === 'd') return actions.duplicate(), true;
    if (lk === 'c') return actions.copy(), true;
    if (lk === 'x') return actions.cut(), true;
    if (lk === 'v') return actions.paste(), true;
    if (lk === 'a') return actions.selectAll(), true;
    if (lk === 'g') return (e.shiftKey ? actions.ungroup() : actions.group()), true;
    if (k === ']') return actions.order(e.shiftKey ? 'front' : 'forward'), true;
    if (k === '[') return actions.order(e.shiftKey ? 'back' : 'backward'), true;
    return false;
  }

  // What the workspace draws over the canvas (never in an export): the
  // selection's outline and handles, snap guides and the marquee.
  function overlay() {
    const els = view();
    const sel = selected(els);
    return {
      boxes: sel.map((el) => ({ id: el.id, corners: el.type === 'group' ? cornersOfGroup(els, el) : corners(el.box, el.rotation), locked: lockedUp(els, el), type: el.type })),
      handles: sel.length === 1 ? (sel[0].type === 'group' ? groupHandles(els, sel[0]) : !lockedUp(els, sel[0]) ? handlesOf(sel[0]) : null) : null,
      turned: st.turned ?? null,
      guides: st.guides,
      marquee: st.marquee,
    };
  }
  const cornersOfGroup = (els, g) => {
    const doc = host.getDoc();
    const ids = withDescendants(doc, [g.id]);
    const b = selectionBounds(els.filter((e) => ids.has(e.id) && e.type !== 'group'));
    return b ? corners(b, 0) : corners(g.box, 0);
  };
  const groupHandles = (els, g) => {
    const x = groupOf(els, g);
    return x.locked || !x.box ? null : handlesOf({ type: x.turns ? 'group' : 'map', box: x.box, rotation: 0 });
  };
  function handlesOf(el) {
    if (el.type === 'line') return { points: el.points.map(([u, v]) => [el.box.x + u * el.box.w, el.box.y + v * el.box.h]) };
    const c = corners(el.box, el.rotation);
    const mid = (a, b2) => [(a[0] + b2[0]) / 2, (a[1] + b2[1]) / 2];
    const at = { nw: c[0], ne: c[1], se: c[2], sw: c[3], n: mid(c[0], c[1]), e: mid(c[1], c[2]), s: mid(c[2], c[3]), w: mid(c[3], c[0]) };
    const a = ((el.rotation || 0) * Math.PI) / 180;
    const rot = el.type === 'map' ? null : [at.n[0] + Math.sin(a) * ROT_GAP * s(), at.n[1] - Math.cos(a) * ROT_GAP * s()];
    return { at, rotate: rot, size: HANDLE * s() };
  }

  return { state: st, down, move, up, cancel, key, actions, overlay, view, selected: () => selected(), handleAt };
}
