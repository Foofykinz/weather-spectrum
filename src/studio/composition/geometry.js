// Geometry for composition elements: rotation-aware corners, bounds and hit
// testing, alignment, distribution and snapping. Canvas pixels throughout.
// No DOM: tested in Node (scripts/test-composition.mjs).

const RAD = Math.PI / 180;

// An element's corners (rotated about the box's center), clockwise from top left.
export function corners(box, rotation = 0) {
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  const a = (rotation || 0) * RAD;
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [
    [-box.w / 2, -box.h / 2],
    [box.w / 2, -box.h / 2],
    [box.w / 2, box.h / 2],
    [-box.w / 2, box.h / 2],
  ].map(([x, y]) => [cx + x * c - y * s, cy + x * s + y * c]);
}

// The axis-aligned box around points.
export function boundsOf(points) {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const [x, y] of points) {
    if (x < x0) x0 = x;
    if (y < y0) y0 = y;
    if (x > x1) x1 = x;
    if (y > y1) y1 = y;
  }
  return Number.isFinite(x0) ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
}

// The axis-aligned box an element covers (rotation included).
export const elementBounds = (el) => boundsOf(corners(el.box, el.rotation));

// A canvas point in the element's own unrotated box coordinates.
export function toLocal(el, [px, py]) {
  const cx = el.box.x + el.box.w / 2;
  const cy = el.box.y + el.box.h / 2;
  const a = -(el.rotation || 0) * RAD;
  const dx = px - cx;
  const dy = py - cy;
  return [cx + dx * Math.cos(a) - dy * Math.sin(a), cy + dx * Math.sin(a) + dy * Math.cos(a)];
}

// Distance from p to segment a-b.
const segDist = ([px, py], [ax, ay], [bx, by]) => {
  const dx = bx - ax;
  const dy = by - ay;
  const l2 = dx * dx + dy * dy;
  const u = l2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0;
  return Math.hypot(px - ax - u * dx, py - ay - u * dy);
};

// Is the point on the element? tol: extra pixels around thin things (lines).
export function hitElement(el, p, tol = 8) {
  if (el.type === 'group') return false; // a group is hit through its children
  const [lx, ly] = toLocal(el, p);
  const b = el.box;
  if (el.type === 'line') {
    const pts = (el.points || [[0, 0], [1, 0]]).map(([u, v]) => [b.x + u * b.w, b.y + v * b.h]);
    const w = (el.style?.strokeW || 8) / 2 + tol;
    for (let i = 1; i < pts.length; i++) if (segDist([lx, ly], pts[i - 1], pts[i]) <= w) return true;
    return false;
  }
  if (el.type === 'ellipse') {
    const rx = b.w / 2 + tol;
    const ry = b.h / 2 + tol;
    const dx = lx - (b.x + b.w / 2);
    const dy = ly - (b.y + b.h / 2);
    return rx > 0 && ry > 0 && (dx * dx) / (rx * rx) + (dy * dy) / (ry * ry) <= 1;
  }
  return lx >= b.x - tol && lx <= b.x + b.w + tol && ly >= b.y - tol && ly <= b.y + b.h + tol;
}

// The topmost element under the point (last drawn wins), skipping hidden and,
// unless asked, locked ones. elements: in drawing order.
export function hitTest(elements, p, { tol = 8, locked = false } = {}) {
  const hidden = hiddenSet(elements);
  for (let i = elements.length - 1; i >= 0; i--) {
    const el = elements[i];
    if (hidden.has(el.id) || (!locked && lockedUp(elements, el))) continue;
    if (hitElement(el, p, tol)) return el;
  }
  return null;
}
// Elements hidden themselves or through a hidden group.
export function hiddenSet(elements) {
  const byId = new Map(elements.map((e) => [e.id, e]));
  const out = new Set();
  for (const e of elements) {
    let x = e;
    while (x) {
      if (x.hidden) {
        out.add(e.id);
        break;
      }
      x = x.parent ? byId.get(x.parent) : null;
    }
  }
  return out;
}
export function lockedUp(elements, el) {
  const byId = new Map(elements.map((e) => [e.id, e]));
  for (let x = el; x; x = x.parent ? byId.get(x.parent) : null) if (x.locked) return true;
  return false;
}

// Elements whose bounds fall wholly inside a marquee box.
export function inMarquee(elements, m) {
  const r = { x: Math.min(m.x, m.x + m.w), y: Math.min(m.y, m.y + m.h), w: Math.abs(m.w), h: Math.abs(m.h) };
  const hidden = hiddenSet(elements);
  return elements.filter((el) => {
    if (el.type === 'group' || hidden.has(el.id) || lockedUp(elements, el)) return false;
    const b = elementBounds(el);
    return b.x >= r.x && b.y >= r.y && b.x + b.w <= r.x + r.w && b.y + b.h <= r.y + r.h;
  });
}

// The box around several elements (a selection or a group's children).
export const selectionBounds = (els) => boundsOf(els.flatMap((e) => corners(e.box, e.rotation)));

// Alignment: how far each element moves (dx, dy) so its bounds line up.
// edge: left | hcenter | right | top | vmiddle | bottom; to: the box to align to
// (the selection's bounds, or the canvas).
export function alignMoves(els, edge, to = selectionBounds(els)) {
  return els.map((el) => {
    const b = elementBounds(el);
    let dx = 0;
    let dy = 0;
    if (edge === 'left') dx = to.x - b.x;
    if (edge === 'hcenter') dx = to.x + to.w / 2 - (b.x + b.w / 2);
    if (edge === 'right') dx = to.x + to.w - (b.x + b.w);
    if (edge === 'top') dy = to.y - b.y;
    if (edge === 'vmiddle') dy = to.y + to.h / 2 - (b.y + b.h / 2);
    if (edge === 'bottom') dy = to.y + to.h - (b.y + b.h);
    return { id: el.id, dx, dy };
  });
}

// Distribution: equal gaps between elements across or down (three or more).
export function distributeMoves(els, axis = 'x') {
  if (els.length < 3) return els.map((e) => ({ id: e.id, dx: 0, dy: 0 }));
  const B = els.map((e) => ({ id: e.id, b: elementBounds(e) })).sort((a, b) => (axis === 'x' ? a.b.x - b.b.x : a.b.y - b.b.y));
  const pos = (b) => (axis === 'x' ? b.x : b.y);
  const len = (b) => (axis === 'x' ? b.w : b.h);
  const first = B[0].b;
  const last = B[B.length - 1].b;
  const total = B.reduce((n, x) => n + len(x.b), 0);
  const gap = (pos(last) + len(last) - pos(first) - total) / (B.length - 1);
  let at = pos(first);
  return B.map(({ id, b }) => {
    const d = at - pos(b);
    at += len(b) + gap;
    return axis === 'x' ? { id, dx: d, dy: 0 } : { id, dx: 0, dy: d };
  });
}

// Snapping a moving box to the canvas's edges and middle and to other
// elements' edges and middles, within tol pixels. -> { dx, dy, guides }.
export function snapMove(box, others, canvas, tol = 8) {
  const xs = [0, canvas.w / 2, canvas.w];
  const ys = [0, canvas.h / 2, canvas.h];
  for (const o of others) {
    const b = elementBounds(o);
    xs.push(b.x, b.x + b.w / 2, b.x + b.w);
    ys.push(b.y, b.y + b.h / 2, b.y + b.h);
  }
  const best = (vals, edges) => {
    let out = null;
    for (const e of edges) for (const v of vals) if (Math.abs(v - e) <= tol && (!out || Math.abs(v - e) < Math.abs(out.d))) out = { d: v - e, at: v };
    return out;
  };
  const sx = best(xs, [box.x, box.x + box.w / 2, box.x + box.w]);
  const sy = best(ys, [box.y, box.y + box.h / 2, box.y + box.h]);
  return { dx: sx ? sx.d : 0, dy: sy ? sy.d : 0, guides: [...(sx ? [{ x: sx.at }] : []), ...(sy ? [{ y: sy.at }] : [])] };
}

// Resizing a box by a handle (n, s, e, w, ne, nw, se, sw) by (dx, dy) in the
// element's own rotated frame; keepRatio keeps its proportions. The opposite
// side or corner stays where it is on the canvas.
export function resizeBox(el, handle, dx, dy, { keepRatio = false, min = 4 } = {}) {
  const a = (el.rotation || 0) * RAD;
  // The pointer movement in the element's own axes.
  const lx = dx * Math.cos(-a) - dy * Math.sin(-a);
  const ly = dx * Math.sin(-a) + dy * Math.cos(-a);
  const b = el.box;
  let { w, h } = b;
  let ox = 0; // how far the box's center moves, in its own axes
  let oy = 0;
  if (handle.includes('e')) w = b.w + lx;
  if (handle.includes('w')) w = b.w - lx;
  if (handle.includes('s')) h = b.h + ly;
  if (handle.includes('n')) h = b.h - ly;
  if (keepRatio && b.w > 0 && b.h > 0) {
    const r = b.w / b.h;
    if (handle.length === 2) {
      if (Math.abs(w / b.w) > Math.abs(h / b.h)) h = w / r;
      else w = h * r;
    } else if (handle === 'e' || handle === 'w') h = w / r;
    else w = h * r;
  }
  w = Math.max(min, w);
  h = Math.max(min, h);
  if (handle.includes('e')) ox = (w - b.w) / 2;
  if (handle.includes('w')) ox = -(w - b.w) / 2;
  if (handle.includes('s')) oy = (h - b.h) / 2;
  if (handle.includes('n')) oy = -(h - b.h) / 2;
  if (keepRatio && (handle === 'e' || handle === 'w')) oy = 0;
  if (keepRatio && (handle === 'n' || handle === 's')) ox = 0;
  const cx = b.x + b.w / 2 + ox * Math.cos(a) - oy * Math.sin(a);
  const cy = b.y + b.h / 2 + ox * Math.sin(a) + oy * Math.cos(a);
  return { x: cx - w / 2, y: cy - h / 2, w, h };
}

// The rotation (degrees) for a rotate handle dragged to p; snaps to 15° steps when snap.
export function rotationTo(el, p, snap = false) {
  const cx = el.box.x + el.box.w / 2;
  const cy = el.box.y + el.box.h / 2;
  let deg = Math.atan2(p[1] - cy, p[0] - cx) / RAD + 90;
  deg = ((deg % 360) + 360) % 360;
  if (snap) deg = (Math.round(deg / 15) * 15) % 360;
  return Math.round(deg * 100) / 100;
}

// ---------- A group's members changed together (QA ST-E01). A group has no box of its own
// that's drawn: its handles sit on the box around its members, and resizing or turning it
// changes each member.

// Sizes in a style that grow and shrink with a group (text and its spacing, lines, corners),
// with the size the renderer uses when one isn't set.
export const SCALED_STYLE = ['size', 'valueSize', 'labelSize', 'eyebrowSize', 'subSize', 'titleSize', 'noteSize', 'legendSize', 'axisSize', 'mapLabelSize', 'padding', 'strokeW', 'borderW', 'lineW', 'stateW', 'radius', 'letterSpacing'];
const SIZE_DEFAULT = { callout: 34, text: 48, value: 48, credit: 48, validity: 48, designation: 48, legend: 48 };

// Resized: every member keeps its place inside the group's box, which goes from `from` to
// `to` (the same proportions: k = to.w / from.w). -> { id: { box, style? } }. Styles only
// when withStyle (in another shape than the composition's own, text sizes are shared with
// every shape, so only the boxes change there).
export function scaleMembers(members, from, to, withStyle = true) {
  const k = from.w > 0 ? to.w / from.w : from.h > 0 ? to.h / from.h : 1;
  const out = {};
  for (const m of members) {
    const b = m.box;
    const r = { box: { x: to.x + (b.x - from.x) * k, y: to.y + (b.y - from.y) * k, w: b.w * k, h: b.h * k } };
    if (withStyle && m.style) {
      const st = {};
      for (const key of SCALED_STYLE) {
        const v = m.style[key] ?? (key === 'size' ? SIZE_DEFAULT[m.type] : undefined);
        if (typeof v === 'number' && v !== 0) st[key] = Math.round(v * k * 100) / 100;
      }
      if (Object.keys(st).length) r.style = st;
    }
    out[m.id] = r;
  }
  return out;
}

// Turned by deg about a point: each member's middle goes round it and the member turns
// with it. -> { id: { box, rotation } }.
export function turnMembers(members, [cx, cy], deg) {
  const a = deg * RAD;
  const c = Math.cos(a);
  const s = Math.sin(a);
  const out = {};
  for (const m of members) {
    const b = m.box;
    const mx = b.x + b.w / 2 - cx;
    const my = b.y + b.h / 2 - cy;
    const nx = cx + mx * c - my * s;
    const ny = cy + mx * s + my * c;
    const rot = ((((m.rotation || 0) + deg) % 360) + 360) % 360;
    out[m.id] = { box: { ...b, x: nx - b.w / 2, y: ny - b.h / 2 }, rotation: Math.round(rot * 100) / 100 };
  }
  return out;
}

// The angle (degrees, clockwise from straight up) of p seen from a center.
export const angleFrom = ([cx, cy], [px, py]) => Math.atan2(py - cy, px - cx) / RAD + 90;
