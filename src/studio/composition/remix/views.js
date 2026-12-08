// Where a map's framed weather lands, and keeping it clear of words.
//
// Studio's maps fit their view (a lon/lat box) whole inside the map's box, centered
// (projection.js camForBox).
//
// The weather a map shows (weatherExtent): its data's bounds (a forecast's areas and arrows),
// within what the map showed before; without data bounds, the view it was framed to.
// frameOn frames a map on it (owner-approved, 2026-12-08: docs/studio-art-direction.md §5):
// a new view, in the box's own proportions, that puts the weather in the room the words
// leave, as large as fits. The weather is never cropped: it stays whole in the visible map
// (validate.js checks this).
// clearView (the fallback: a map with callouts, a camera group) moves the map's box instead,
// leaving its view as it was:
//   - The box may run past the frame's edge, so the map still fills the frame.
//   - If that can't be done, the map fits the clear room itself.
// No DOM: tested in Node (scripts/test-remix.mjs).

import { camForBox, lonLatToWorld, worldToFrame, worldToLonLat, boxOfCam } from '../../projection.js';

// A map's view in a shape: that shape's own, else its camera group's, else its own.
export const viewIn = (doc, el, f) => doc.variants?.[f]?.views?.[el.id] || (el.map?.link && doc.maps?.[el.map.link]?.view) || el.map?.view || null;

const okView = (v) => v && v.e > v.w && v.n > v.s;
// The view's size in world units (Mercator degrees).
const worldSize = (v) => {
  const [x0, y0] = lonLatToWorld([v.w, v.s]);
  const [x1, y1] = lonLatToWorld([v.e, v.n]);
  return [x1 - x0, y1 - y0];
};

// The rectangle a view fills in a map box (before any clipping).
export function viewBox(v, box) {
  if (!okView(v)) return null;
  const cam = camForBox(v, box);
  const [x0, y0] = worldToFrame(lonLatToWorld([v.w, v.n]), cam, box);
  const [x1, y1] = worldToFrame(lonLatToWorld([v.e, v.s]), cam, box);
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

const area = (b) => Math.max(0, b.w) * Math.max(0, b.h);
// The share of rectangle r under any of the boxes (sampled on a 30 x 30 grid: overlaps count once).
export function coveredShare(r, boxes) {
  const over = boxes.filter((b) => b.x < r.x + r.w && r.x < b.x + b.w && b.y < r.y + r.h && r.y < b.y + b.h);
  if (!over.length || !area(r)) return 0;
  let hit = 0;
  for (let gy = 0; gy < 30; gy++)
    for (let gx = 0; gx < 30; gx++) {
      const px = r.x + ((gx + 0.5) / 30) * r.w;
      const py = r.y + ((gy + 0.5) / 30) * r.h;
      if (over.some((b) => px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h)) hit++;
    }
  return hit / 900;
}

// A map box for view v in slot S (the box the recipe gave the map) that keeps the view clear of
// the covering boxes; null when the slot as it is will do, or nothing better is found.
// limit: the share of the view words may cover.
// The room: the largest free rectangle among the covers (edges from the covers and the slot); the
// view is fitted in it, and the box runs on past it, along the side that doesn't limit the view's
// size, to the slot's edges (so the map still fills what it can).
export function clearView(v, S, covers, limit) {
  if (!okView(v)) return null;
  if (coveredShare(viewBox(v, S), covers) <= limit) return null;
  const [vw, vh] = worldSize(v);
  const inS = covers.filter((c) => c.x < S.x + S.w && S.x < c.x + c.w && c.y < S.y + S.h && S.y < c.y + c.h);
  const cut = (a, lo, hi) => Math.max(lo, Math.min(hi, a));
  const xs = [...new Set([S.x, S.x + S.w, ...inS.flatMap((c) => [cut(c.x, S.x, S.x + S.w), cut(c.x + c.w, S.x, S.x + S.w)])])].sort((a, b) => a - b);
  const ys = [...new Set([S.y, S.y + S.h, ...inS.flatMap((c) => [cut(c.y, S.y, S.y + S.h), cut(c.y + c.h, S.y, S.y + S.h)])])].sort((a, b) => a - b);
  const free = (R) => !inS.some((c) => c.x < R.x + R.w - 0.5 && R.x < c.x + c.w - 0.5 && c.y < R.y + R.h - 0.5 && R.y < c.y + c.h - 0.5);
  const k0 = Math.min(S.w / vw, S.h / vh);
  let best = null;
  for (let a = 0; a < xs.length; a++)
    for (let b = xs.length - 1; b > a; b--) {
      const w = xs[b] - xs[a];
      if (best && Math.min(w / vw, S.h / vh) <= best.k) break; // (no taller room can beat it)
      for (let c = 0; c < ys.length; c++)
        for (let d = ys.length - 1; d > c; d--) {
          const R = { x: xs[a], y: ys[c], w, h: ys[d] - ys[c] };
          const k = Math.min(R.w / vw, R.h / vh);
          if (best && k <= best.k) break;
          if (free(R)) {
            best = { R, k };
            break;
          }
        }
    }
  // Not shrunk to a stamp: at least 45% of the slot's scale.
  if (!best || best.k < k0 * 0.45) return null;
  const { R, k } = best;
  let box = R;
  if (R.w / vw <= R.h / vh) {
    // Its width sets the size: it runs on up and down, centered on the room.
    const cy = R.y + R.h / 2;
    const half = Math.max(cy - S.y, S.y + S.h - cy);
    box = { x: R.x, y: cy - half, w: R.w, h: half * 2 };
  } else {
    const cx = R.x + R.w / 2;
    const half = Math.max(cx - S.x, S.x + S.w - cx);
    box = { x: cx - half, y: R.y, w: half * 2, h: R.h };
  }
  void k;
  return coveredShare(viewBox(v, box), covers) <= limit ? box : null;
}

// ---- the weather's extent, and framing a map on it

// The lon/lat bounds of GeoJSON features (null: none).
export function geoBounds(features) {
  let w = Infinity, e = -Infinity, s = Infinity, n = -Infinity;
  const walk = (c) => {
    if (!Array.isArray(c)) return;
    if (typeof c[0] === 'number' && typeof c[1] === 'number') {
      if (Number.isFinite(c[0]) && Number.isFinite(c[1])) {
        w = Math.min(w, c[0]); e = Math.max(e, c[0]); s = Math.min(s, c[1]); n = Math.max(n, c[1]);
      }
      return;
    }
    for (const x of c) walk(x);
  };
  for (const f of features || []) {
    const g = f?.geometry;
    if (!g) continue;
    if (g.type === 'GeometryCollection') for (const x of g.geometries || []) walk(x.coordinates);
    else walk(g.coordinates);
  }
  return e >= w && n >= s ? { w, e, s, n } : null;
}

// What a map shows in its box: the view, widened to the box's proportions.
export function shownIn(v, box) {
  if (!okView(v) || !(box?.w > 0 && box?.h > 0)) return null;
  return boxOfCam(camForBox(v, box), box);
}

// The weather a map shows in shape f: data bounds (lon/lat, or null) within what it showed
// before (its box); without data bounds, its view (what was framed). (The piece before the remix.)
export function weatherExtent(view, box, data = null) {
  if (!okView(view)) return null;
  if (!data || !okView({ ...data, e: data.e + 1e-9, n: data.n + 1e-9 })) return view;
  const shown = shownIn(view, box);
  if (!shown) return view;
  const r = { w: Math.max(shown.w, data.w), e: Math.min(shown.e, data.e), s: Math.max(shown.s, data.s), n: Math.min(shown.n, data.n) };
  return r.e > r.w && r.n > r.s ? r : shown;
}

// Where a lon/lat rectangle lands in a map box drawn with view v.
export function rectIn(v, ext, box) {
  if (!okView(v) || !ext) return null;
  const cam = camForBox(v, box);
  const [x0, y0] = worldToFrame(lonLatToWorld([ext.w, ext.n]), cam, box);
  const [x1, y1] = worldToFrame(lonLatToWorld([ext.e, ext.s]), cam, box);
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

// The largest room in slot S (clipped to the frame W x H) clear of the covers, for something of
// proportions vw : vh: { R, k } (k: its scale there), or null.
export function bestRoom(S, covers, vw, vh, W = Infinity, H = Infinity) {
  const A = { x: Math.max(S.x, 0), y: Math.max(S.y, 0) };
  A.w = Math.min(S.x + S.w, W) - A.x;
  A.h = Math.min(S.y + S.h, H) - A.y;
  if (A.w <= 0 || A.h <= 0) return null;
  const inS = covers.filter((c) => c.x < A.x + A.w && A.x < c.x + c.w && c.y < A.y + A.h && A.y < c.y + c.h);
  const cut = (a, lo, hi) => Math.max(lo, Math.min(hi, a));
  const xs = [...new Set([A.x, A.x + A.w, ...inS.flatMap((c) => [cut(c.x, A.x, A.x + A.w), cut(c.x + c.w, A.x, A.x + A.w)])])].sort((a, b) => a - b);
  const ys = [...new Set([A.y, A.y + A.h, ...inS.flatMap((c) => [cut(c.y, A.y, A.y + A.h), cut(c.y + c.h, A.y, A.y + A.h)])])].sort((a, b) => a - b);
  const free = (R) => !inS.some((c) => c.x < R.x + R.w - 0.5 && R.x < c.x + c.w - 0.5 && c.y < R.y + R.h - 0.5 && R.y < c.y + c.h - 0.5);
  let best = null;
  for (let a = 0; a < xs.length; a++)
    for (let b = xs.length - 1; b > a; b--) {
      const w = xs[b] - xs[a];
      if (best && Math.min(w / vw, A.h / vh) <= best.k) break;
      for (let c = 0; c < ys.length; c++)
        for (let d = ys.length - 1; d > c; d--) {
          const R = { x: xs[a], y: ys[c], w, h: ys[d] - ys[c] };
          const k = Math.min(R.w / vw, R.h / vh);
          if (best && k <= best.k) break;
          if (free(R)) {
            best = { R, k };
            break;
          }
        }
    }
  return best;
}

const r3 = (v) => Math.round(v * 1000) / 1000;
// A view for map box `box` that puts the weather `ext` (lon/lat) whole in the room the covers
// leave, centered there, at `fill` of the room (the rest is margin). null: no room worth it
// (under 45% of the scale the whole box would give).
export function frameOn(ext, box, covers, { fill = 0.88, W = Infinity, H = Infinity } = {}) {
  if (!okView(ext) || !(box?.w > 0 && box?.h > 0)) return null;
  const [x0, y0] = lonLatToWorld([ext.w, ext.s]);
  const [x1, y1] = lonLatToWorld([ext.e, ext.n]);
  const ew = x1 - x0;
  const eh = y1 - y0;
  if (!(ew > 0 && eh > 0)) return null;
  const room = bestRoom(box, covers, ew, eh, W, H);
  const kAll = Math.min(Math.min(box.w, W) / ew, Math.min(box.h, H) / eh);
  if (!room || room.k < kAll * 0.45) return null;
  const k = room.k * fill;
  const rx = room.R.x + room.R.w / 2;
  const ry = room.R.y + room.R.h / 2;
  const cam = { cx: (x0 + x1) / 2 - (rx - box.x - box.w / 2) / k, cy: (y0 + y1) / 2 + (ry - box.y - box.h / 2) / k, k };
  const v = boxOfCam(cam, box);
  // (Rounded outward by a hair: the weather stays whole.)
  const out = { w: r3(v.w - 0.0005), e: r3(v.e + 0.0005), s: r3(v.s - 0.0005), n: r3(v.n + 0.0005) };
  void worldToLonLat;
  return okView(out) ? out : null;
}
