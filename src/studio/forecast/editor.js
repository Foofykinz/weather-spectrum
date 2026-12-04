// The forecast editor: tools, drawing, selecting and reshaping features on
// the preview. No React here: Studio's hook (useForecast) passes it the
// pointer and keys and gives it a host:
//   host.getDoc(), host.setDoc(next) (each change is one undo step per gesture),
//   host.view() -> { cam, M } (the camera and map area, frame pixels),
//   host.pxPerCss() (frame pixels per screen pixel: handles keep their size on screen),
//   host.redraw() (draw the preview again), host.changed() (refresh the panels),
//   host.settings() -> { category, smoothing, detail, accent },
//   host.notify(text), host.placed(feature) (a label or value to type).
// Points come in frame pixels; features are stored in lon/lat.

import { frameToWorld, worldToFrame, worldToLonLat, lonLatToWorld } from '../projection.js';
import {
  toSegment, inPolygon, smoothPoints, restoreArea, simplifyRingKeepArea, simplifyLine, planarArea, selfCrossings, splitCrossings,
  orientRing, roundLonLat, distance, checkGeometry, dedupe, openRing,
} from './geo.js';
import { newFeature, newFeatureId } from './model.js';
import { worldGeom, isArea, areasInOrder } from './render.js';

// The toolbar. kind: how the tool draws.
export const TOOLS = [
  { id: 'select', label: 'Select and edit', key: 'v', kind: 'select', tip: 'Click a shape to select it. Drag it to move it, drag its points to reshape it, drag a small middle dot to add a point. Alt-click or Delete removes a point.' },
  { id: 'pan', label: 'Move the map', key: 'h', kind: 'pan', tip: 'Drag to move the map; scroll or pinch to zoom.' },
  { id: 'polygon', label: 'Area', key: 'p', kind: 'clicks', closed: true, tip: 'Click to add points. Click the first point, double-click or press Enter to close the area. Hold and drag to trace part of it.' },
  { id: 'freehand', label: 'Freehand area', key: 'f', kind: 'stroke', closed: true, tip: 'Hold and draw around the area; let go to close it.' },
  { id: 'contour', label: 'Smooth contour', key: 'c', kind: 'stroke', smooth: true, tip: 'Hold and draw a smooth curve. End near where you started to make an area; otherwise it is a line.' },
  { id: 'line', label: 'Line', key: 'l', kind: 'clicks', tip: 'Click to add points; double-click or press Enter to finish.' },
  { id: 'freeline', label: 'Freehand line', key: 'd', kind: 'stroke', tip: 'Hold and draw; let go to finish.' },
  { id: 'arrow', label: 'Arrow', key: 'a', kind: 'drag', tip: 'Drag from the tail to the tip.' },
  { id: 'circle', label: 'Circle', key: 'o', kind: 'drag', tip: 'Drag from the center outward. The radius is a real distance on the ground.' },
  { id: 'point', label: 'Point', key: 'm', kind: 'place', tip: 'Click to place a marker.' },
  { id: 'text', label: 'Label', key: 't', kind: 'place', tip: 'Click to place a label, then type its words.' },
  // Analysis.
  { id: 'cold', label: 'Cold front', kind: 'clicks', front: 'cold', group: 'analysis', tip: 'Click points along the front (or hold and draw). Flip it in its settings to put the triangles on the other side.' },
  { id: 'warm', label: 'Warm front', kind: 'clicks', front: 'warm', group: 'analysis' },
  { id: 'stationary', label: 'Stationary front', kind: 'clicks', front: 'stationary', group: 'analysis' },
  { id: 'occluded', label: 'Occluded front', kind: 'clicks', front: 'occluded', group: 'analysis' },
  { id: 'dryline', label: 'Dryline', kind: 'clicks', front: 'dryline', group: 'analysis' },
  { id: 'trough', label: 'Trough', kind: 'clicks', front: 'trough', group: 'analysis' },
  { id: 'isobar', label: 'Isobar', kind: 'clicks', front: 'isobar', smooth: true, group: 'analysis', tip: 'Click points along the isobar; it is drawn smooth. Type its pressure in its settings.' },
  { id: 'high', label: 'High (H)', kind: 'place', symbol: 'H', group: 'analysis' },
  { id: 'low', label: 'Low (L)', kind: 'place', symbol: 'L', group: 'analysis' },
  { id: 'temp', label: 'Temperature', kind: 'place', symbol: 'temp', group: 'analysis', tip: 'Click to place a temperature, then type the value.' },
  { id: 'motion', label: 'Storm motion', kind: 'drag', arrow: 'motion', group: 'analysis', tip: 'Drag in the direction storms will move. Add the speed in its settings.' },
  { id: 'wind', label: 'Wind', kind: 'drag', arrow: 'wind', group: 'analysis', tip: 'Drag in the direction the wind blows. Add the speed in its settings.' },
];
export const toolOf = (id) => TOOLS.find((t) => t.id === id) || TOOLS[0];

const HANDLE = 8; // screen pixels
const TAP = 6; // a press that moves less than this is a click
const DOUBLE_MS = 380;

// ---------- the editable points of a feature
// -> [{ path, pts (lon/lat, rings open), closed }]; path addresses them in the geometry.
export function partsOf(f) {
  const g = f.geometry;
  if (!g) return [];
  if (f.properties.role === 'circle') return [];
  if (g.type === 'Polygon') return g.coordinates.map((r, i) => ({ path: [0, i], pts: openRing(r), closed: true }));
  if (g.type === 'MultiPolygon') return g.coordinates.flatMap((rings, p) => rings.map((r, i) => ({ path: [p, i], pts: openRing(r), closed: true })));
  if (g.type === 'LineString') return [{ path: [0], pts: g.coordinates, closed: false }];
  if (g.type === 'MultiLineString') return g.coordinates.map((l, i) => ({ path: [i], pts: l, closed: false }));
  return [];
}
// The geometry with one part's points replaced.
function withPart(f, path, pts) {
  const g = f.geometry;
  const closed = (r) => [...r, r[0].slice()];
  let geometry;
  if (g.type === 'Polygon') geometry = { ...g, coordinates: g.coordinates.map((r, i) => (i === path[1] ? closed(pts) : r)) };
  else if (g.type === 'MultiPolygon') geometry = { ...g, coordinates: g.coordinates.map((rings, p) => (p !== path[0] ? rings : rings.map((r, i) => (i === path[1] ? closed(pts) : r)))) };
  else if (g.type === 'LineString') geometry = { ...g, coordinates: pts };
  else if (g.type === 'MultiLineString') geometry = { ...g, coordinates: g.coordinates.map((l, i) => (i === path[0] ? pts : l)) };
  else return f;
  return { ...f, geometry };
}
const samePath = (a, b) => a && b && a.length === b.length && a.every((x, i) => x === b[i]);
// Every lon/lat point of a feature moved by a world offset.
function moved(f, dwx, dwy) {
  const mv = (p) => roundLonLat(worldToLonLat([lonLatToWorld(p)[0] + dwx, lonLatToWorld(p)[1] + dwy]));
  const map = (c, depth) => (depth === 0 ? mv(c) : c.map((x) => map(x, depth - 1)));
  const depth = { Point: 0, LineString: 1, MultiLineString: 2, Polygon: 2, MultiPolygon: 3 }[f.geometry.type];
  if (depth == null) return f;
  return { ...f, geometry: { ...f.geometry, coordinates: map(f.geometry.coordinates, depth) } };
}

export function createEditor(host) {
  const st = {
    tool: 'select',
    sel: null, // selected feature id
    vertex: null, // { path, i } selected point
    draft: null, // { tool, pts: [frame px], strokeFrom } while drawing
    hover: null, // frame px
    gesture: null, // the press in progress
    lastTap: null, // { t, x, y } for double clicks
    cycle: null, // { x, y, ids } clicking again at one spot selects what's under
  };
  const view = () => host.view();
  // Fingers are less precise than a mouse: handles grab from further away.
  const tolPx = (px = HANDLE) => px * host.pxPerCss() * (st.touch ? 1.8 : 1);
  const toWorld = (pt) => {
    const { cam, M } = view();
    return frameToWorld(pt, cam, M);
  };
  const toFrame = (w) => {
    const { cam, M } = view();
    return worldToFrame(w, cam, M);
  };
  const toLonLat = (pt) => roundLonLat(worldToLonLat(toWorld(pt)));
  const docNow = () => host.getDoc();
  const feature = (id) => docNow().features.find((f) => f.id === id) || null;
  // live: a change in the middle of a drag (drawn now, the panels catch up next frame).
  const replace = (next, live = false) => host.setDoc({ ...docNow(), features: docNow().features.map((f) => (f.id === next.id ? next : f)) }, { live });
  const inMap = ([x, y]) => {
    const { M } = view();
    return x >= M.x && x <= M.x + M.w && y >= M.y && y <= M.y + M.h;
  };
  const changed = () => {
    host.changed();
    host.redraw();
  };

  // ---------- hit testing (frame pixels)

  // The selected feature's handles: points, middles (to add a point), a circle's edge.
  function handleAt(pt) {
    const f = st.sel && feature(st.sel);
    if (!f || f.properties.locked) return null;
    const tol = tolPx(HANDLE + 3);
    if (f.properties.role === 'circle') {
      const c = f.geometry.coordinates;
      const ring = worldGeom(f).polys[0][0];
      const e = toFrame(ring[0]);
      if (Math.hypot(pt[0] - e[0], pt[1] - e[1]) < tol) return { part: 'radius' };
      const cc = toFrame(lonLatToWorld(c));
      if (Math.hypot(pt[0] - cc[0], pt[1] - cc[1]) < tol) return { part: 'body' };
      return null;
    }
    for (const part of partsOf(f)) {
      const fp = part.pts.map((p) => toFrame(lonLatToWorld(p)));
      for (let i = 0; i < fp.length; i++) if (Math.hypot(pt[0] - fp[i][0], pt[1] - fp[i][1]) < tol) return { part: 'vertex', path: part.path, i };
      const n = part.closed ? fp.length : fp.length - 1;
      for (let i = 0; i < n; i++) {
        const a = fp[i];
        const b = fp[(i + 1) % fp.length];
        const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        if (Math.hypot(a[0] - b[0], a[1] - b[1]) > tolPx(HANDLE * 4) && Math.hypot(pt[0] - m[0], pt[1] - m[1]) < tol) return { part: 'mid', path: part.path, i };
      }
    }
    return null;
  }
  // Features under a point, topmost first (marks over lines over areas; locked and hidden left out).
  function featuresAt(pt) {
    const doc = docNow();
    const w = toWorld(pt);
    const { cam } = view();
    const tolW = tolPx(HANDLE + 2) / cam.k;
    const out = [];
    const marks = doc.features.filter((f) => !isArea(f) && !f.properties.hidden && !f.properties.locked);
    for (let i = marks.length - 1; i >= 0; i--) {
      const f = marks[i];
      const g = worldGeom(f);
      const p = f.properties;
      if (g.point) {
        const [x, y] = toFrame(g.point);
        let hit;
        if (p.role === 'text') {
          const size = p.size || 40;
          const lines = String(p.text || '').split('\n');
          const half = (Math.max(...lines.map((l) => l.length)) * size * 0.56) / 2 + 10;
          hit = Math.abs(pt[0] - x) < half && Math.abs(pt[1] - y) < (lines.length * size * 1.15) / 2 + 8;
        } else {
          const r = p.symbol === 'H' || p.symbol === 'L' ? 50 : p.symbol === 'temp' ? 36 : 20;
          hit = Math.hypot(pt[0] - x, pt[1] - y) < r + tolPx(4);
        }
        if (hit) out.push(f.id);
      } else if (g.lines) {
        const reach = tolW + ((p.strokeWidth || (p.role === 'arrow' ? 10 : 5)) / 2) / cam.k;
        if (g.lines.some((l) => l.some((q, j) => j && toSegment(w, l[j - 1], q).d < reach))) out.push(f.id);
      }
    }
    // Areas: inside, or near the outline; the top of the stack first.
    const areas = areasInOrder(doc).filter((f) => !f.properties.locked);
    for (let i = areas.length - 1; i >= 0; i--) {
      const polys = worldGeom(areas[i]).polys || [];
      const near = polys.some((rings) => rings.some((r) => r.some((q, j) => j && toSegment(w, r[j - 1], q).d < tolW)));
      if (near || inPolygon(w, polys)) out.push(areas[i].id);
    }
    return out;
  }

  // ---------- drawing

  const settings = () => host.settings();
  // The category for a new shape: the chosen one only if this forecast has it.
  // (The choice is kept across forecasts; one from another forecast means "No
  // category" here, as the picker shows, never a dangling id: QA ST-007.)
  const newCategory = () => {
    const id = settings().category;
    return id && (docNow().categories || []).some((c) => c.id === id) ? id : null;
  };
  function finishDraft() {
    const d = st.draft;
    if (!d) return;
    const t = toolOf(d.tool);
    const pts = dedupe(d.pts);
    st.draft = null;
    if (t.closed || (t.smooth && t.kind === 'stroke' && closesItself(pts))) {
      if (pts.length < 3) return note('An area needs at least 3 points.');
      commitArea(pts, d, t);
    } else {
      if (pts.length < 2) return note('A line needs at least 2 points.');
      commitLine(pts, d, t);
    }
  }
  const closesItself = (pts) => pts.length > 8 && Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) < tolPx(28);
  const note = (text) => {
    host.notify(text);
    changed();
  };
  // Freehand strokes: smoothed (a shaky hand), simplified, area kept.
  function cleanStroke(pts, closed) {
    const s = settings();
    const { cam } = view();
    let w = pts.map(toWorld);
    const area = closed ? planarArea(w) : 0;
    if (s.smoothing > 0) w = smoothPoints(w, s.smoothing, closed);
    if (closed) w = restoreArea(w, area);
    const tol = (Math.max(0.3, s.detail) * host.pxPerCss()) / cam.k;
    return closed ? simplifyRingKeepArea(w, tol, 0.01) : simplifyLine(w, tol);
  }
  function commitArea(pts, d, t) {
    const w = d.stroked || t.kind === 'stroke' ? cleanStroke(pts, true) : pts.map(toWorld);
    // An outline that crosses itself becomes separate areas (a loop from overshooting is dropped).
    let pieces = [w];
    if (selfCrossings(w, 1).length) {
      pieces = splitCrossings(w);
      if (pieces.length > 1) host.notify(`The outline crossed itself, so it was made into ${pieces.length} areas.`);
    }
    const px2 = view().cam.k ** 2;
    pieces = pieces.filter((r) => planarArea(r) * px2 >= 30);
    if (!pieces.length) return note('That area is too small to keep. Zoom in to draw small areas.');
    const rings = pieces.map((r) => orientRing(r.map((p) => roundLonLat(worldToLonLat(p))), true));
    const geometry = rings.length === 1 ? { type: 'Polygon', coordinates: [rings[0]] } : { type: 'MultiPolygon', coordinates: rings.map((r) => [r]) };
    const chk = checkGeometry(geometry);
    if (!chk.ok) return note(chk.errors[0]);
    add(newFeature('zone', geometry, { category: newCategory(), smooth: !!t.smooth }));
  }
  function commitLine(pts, d, t) {
    let w = d.stroked || t.kind === 'stroke' ? cleanStroke(pts, false) : pts.map(toWorld);
    w = dedupe(w);
    if (w.length < 2) return note('A line needs at least 2 points.');
    const geometry = { type: 'LineString', coordinates: w.map((p) => roundLonLat(worldToLonLat(p))) };
    const chk = checkGeometry(geometry);
    if (!chk.ok) return note(chk.errors[0]);
    const props = t.front ? { front: t.front, smooth: !!t.smooth, flip: false, label: '' } : { category: t.smooth ? newCategory() : null, smooth: !!t.smooth, stroke: '#ffffff', strokeWidth: 4, dash: 'solid' };
    const f = add(newFeature('line', geometry, props));
    if (t.front === 'isobar') host.placed(f);
  }
  function add(f) {
    host.setDoc({ ...docNow(), features: [...docNow().features, f] });
    st.sel = f.id;
    st.vertex = null;
    changed();
    return f;
  }
  function place(pt, t) {
    const at = toLonLat(pt);
    const geometry = { type: 'Point', coordinates: at };
    let f;
    if (t.id === 'text') f = newFeature('text', geometry, { text: 'Label', size: 40, color: '#ffffff', weight: 800, halo: true, bg: null });
    else if (t.symbol === 'H' || t.symbol === 'L') f = newFeature('point', geometry, { symbol: t.symbol, value: '' });
    else if (t.symbol === 'temp') f = newFeature('point', geometry, { symbol: 'temp', value: '', label: '', color: '#ffffff', category: null });
    else f = newFeature('point', geometry, { symbol: 'dot', color: '#ffffff', label: '' });
    add(f);
    host.placed(f);
  }
  function commitDrag(g, pt) {
    const t = toolOf(g.tool);
    const a = g.start;
    if (Math.hypot(pt[0] - a[0], pt[1] - a[1]) < tolPx(10)) return note(t.id === 'circle' ? 'Drag from the center outward to draw a circle.' : 'Drag from the tail to the tip to draw an arrow.');
    if (t.id === 'circle') {
      const c = toLonLat(a);
      const r = distance(c, toLonLat(pt));
      add(newFeature('circle', { type: 'Point', coordinates: c }, { radius: Math.round(r), category: newCategory() }));
    } else {
      const geometry = { type: 'LineString', coordinates: [toLonLat(a), toLonLat(pt)] };
      const kind = t.arrow || 'arrow';
      const f = add(newFeature('arrow', geometry, { kind, label: '', stroke: kind === 'motion' ? '#f472b6' : kind === 'wind' ? '#e2e8f0' : settings().accent || '#ffffff', strokeWidth: kind === 'wind' ? 7 : 10 }));
      if (kind !== 'arrow') host.placed(f);
    }
  }

  // ---------- pointer

  function down(pt, e = {}) {
    st.touch = e.pointerType === 'touch' || e.pointerType === 'pen';
    const t = toolOf(st.tool);
    if (t.kind === 'pan') return false;
    if (!inMap(pt) && t.kind !== 'select') return false;
    st.hover = pt;
    if (t.kind === 'select') {
      const h = handleAt(pt);
      const f = st.sel && feature(st.sel);
      if (h && f) {
        if (h.part === 'vertex' && e.altKey) {
          removeVertex(f, h.path, h.i);
          return true;
        }
        if (h.part === 'mid') {
          // A new point in the middle of that edge, dragged from here.
          const part = partsOf(f).find((p) => samePath(p.path, h.path));
          const pts = part.pts.slice();
          pts.splice(h.i + 1, 0, toLonLat(pt));
          replace(withPart(f, h.path, pts));
          st.vertex = { path: h.path, i: h.i + 1 };
          st.gesture = { kind: 'vertex', start: pt, orig: feature(f.id), path: h.path, i: h.i + 1, base: docNow() };
        } else if (h.part === 'vertex') {
          st.vertex = { path: h.path, i: h.i };
          st.gesture = { kind: 'vertex', start: pt, orig: f, path: h.path, i: h.i, base: docNow() };
        } else if (h.part === 'radius') st.gesture = { kind: 'radius', start: pt, orig: f, base: docNow() };
        else st.gesture = { kind: 'move', start: pt, orig: f, base: docNow() };
        changed();
        return true;
      }
      // Clicking again on the same spot reaches the shape underneath.
      const ids = featuresAt(pt);
      let id = ids[0] || null;
      const c = st.cycle;
      if (c && Math.hypot(c.x - pt[0], c.y - pt[1]) < tolPx(3) && ids.length > 1 && ids.includes(st.sel)) id = ids[(ids.indexOf(st.sel) + 1) % ids.length];
      st.cycle = { x: pt[0], y: pt[1] };
      st.sel = id;
      st.vertex = null;
      if (id) {
        const f = feature(id);
        if (!f.properties.locked) st.gesture = { kind: 'move', start: pt, orig: f, base: docNow(), pending: true };
      }
      changed();
      return !!id;
    }
    if (t.kind === 'place') {
      st.gesture = { kind: 'place', start: pt, tool: t.id };
      return true;
    }
    if (t.kind === 'drag') {
      st.gesture = { kind: 'drag', start: pt, tool: t.id };
      return true;
    }
    if (t.kind === 'stroke') {
      st.draft = { tool: t.id, pts: [pt], stroked: true };
      st.gesture = { kind: 'stroke', start: pt };
      host.redraw();
      return true;
    }
    // Clicks: a press that doesn't move adds a point when released; one that moves traces.
    if (!st.draft || st.draft.tool !== t.id) st.draft = { tool: t.id, pts: [], stroked: false };
    st.gesture = { kind: 'clicks', start: pt, tracing: false, from: st.draft.pts.length };
    host.redraw();
    return true;
  }
  function move(pt) {
    st.hover = pt;
    const g = st.gesture;
    if (!g) {
      if (st.draft) host.redraw();
      return false;
    }
    const dx = pt[0] - g.start[0];
    const dy = pt[1] - g.start[1];
    const far = Math.hypot(dx, dy) > tolPx(TAP);
    if (g.kind === 'move') {
      if (g.pending && !far) return true;
      g.pending = false;
      const { cam } = view();
      replace(moved(g.orig, dx / cam.k, -dy / cam.k), true);
      return true;
    }
    if (g.kind === 'vertex') {
      const f = feature(g.orig.id);
      const part = partsOf(f).find((p) => samePath(p.path, g.path));
      if (!part) return true;
      const pts = part.pts.slice();
      pts[g.i] = toLonLat(pt);
      replace(withPart(f, g.path, pts), true);
      return true;
    }
    if (g.kind === 'radius') {
      replace({ ...g.orig, properties: { ...g.orig.properties, radius: Math.round(distance(g.orig.geometry.coordinates, toLonLat(pt))) } }, true);
      return true;
    }
    if (g.kind === 'stroke' || (g.kind === 'clicks' && (g.tracing || far))) {
      const d = st.draft;
      if (g.kind === 'clicks' && !g.tracing) {
        g.tracing = true;
        d.stroked = true;
        d.pts.push(g.start);
      }
      const last = d.pts[d.pts.length - 1];
      if (!last || Math.hypot(pt[0] - last[0], pt[1] - last[1]) >= tolPx(2.5)) d.pts.push(pt);
      host.redraw();
      return true;
    }
    host.redraw();
    return true;
  }
  function up(pt) {
    const g = st.gesture;
    st.gesture = null;
    if (!g) return false;
    if (g.kind === 'stroke') {
      finishDraft();
      return true;
    }
    if (g.kind === 'place') {
      place(g.start, toolOf(g.tool));
      return true;
    }
    if (g.kind === 'drag') {
      commitDrag(g, pt);
      return true;
    }
    if (g.kind === 'clicks') {
      const d = st.draft;
      if (!d) return true;
      if (g.tracing) {
        host.redraw();
        return true;
      }
      const t = toolOf(d.tool);
      const now = performance.now();
      const dbl = st.lastTap && now - st.lastTap.t < DOUBLE_MS && Math.hypot(st.lastTap.x - pt[0], st.lastTap.y - pt[1]) < tolPx(10);
      st.lastTap = { t: now, x: pt[0], y: pt[1] };
      const first = d.pts[0];
      // Closing an area: click its first point.
      if (t.closed && d.pts.length >= 3 && Math.hypot(pt[0] - first[0], pt[1] - first[1]) < tolPx(HANDLE + 4)) {
        finishDraft();
        return true;
      }
      if (dbl) {
        finishDraft();
        st.lastTap = null;
        return true;
      }
      d.pts.push(g.start);
      host.changed();
      host.redraw();
      return true;
    }
    host.changed();
    host.redraw();
    return true;
  }
  // A second finger landed: whatever the first started is dropped (the map moves instead).
  function cancelGesture() {
    const g = st.gesture;
    st.gesture = null;
    if (!g) return;
    if (g.base) host.setDoc(g.base);
    if (g.kind === 'stroke') st.draft = null;
    if (g.kind === 'clicks' && st.draft) st.draft.pts.length = g.from;
    host.redraw();
  }

  // ---------- editing actions

  function removeVertex(f, path, i) {
    const part = partsOf(f).find((p) => samePath(p.path, path));
    if (!part) return;
    const min = part.closed ? 3 : 2;
    if (part.pts.length <= min) return note(part.closed ? 'An area needs at least 3 points. Delete the area instead.' : 'A line needs at least 2 points.');
    const pts = part.pts.filter((_, j) => j !== i);
    replace(withPart(f, path, pts));
    st.vertex = null;
    changed();
  }
  function deleteSelected() {
    const f = st.sel && feature(st.sel);
    if (!f) return false;
    if (f.properties.locked) {
      note('This shape is locked. Unlock it to delete it.');
      return true;
    }
    if (st.vertex) {
      removeVertex(f, st.vertex.path, st.vertex.i);
      return true;
    }
    host.setDoc({ ...docNow(), features: docNow().features.filter((x) => x.id !== f.id) });
    st.sel = null;
    changed();
    return true;
  }
  function duplicate(id = st.sel) {
    const f = id && feature(id);
    if (!f) return;
    const { cam } = view();
    const copy = moved({ ...f, id: newFeatureId(), properties: { ...f.properties, locked: false } }, 24 / cam.k, -24 / cam.k);
    const list = docNow().features;
    const at = list.findIndex((x) => x.id === f.id);
    host.setDoc({ ...docNow(), features: [...list.slice(0, at + 1), copy, ...list.slice(at + 1)] });
    st.sel = copy.id;
    st.vertex = null;
    changed();
  }
  function reorder(id, dir) {
    const list = docNow().features.slice();
    const i = list.findIndex((f) => f.id === id);
    const j = dir === 'top' ? list.length - 1 : dir === 'bottom' ? 0 : i + dir;
    if (i < 0 || j < 0 || j >= list.length || i === j) return;
    const [f] = list.splice(i, 1);
    list.splice(j, 0, f);
    host.setDoc({ ...docNow(), features: list });
    changed();
  }
  function nudge(dx, dy) {
    const f = st.sel && feature(st.sel);
    if (!f || f.properties.locked) return;
    const { cam } = view();
    replace(moved(f, dx / cam.k, -dy / cam.k));
    host.redraw();
  }

  function key(e) {
    const k = e.key;
    const mod = e.ctrlKey || e.metaKey;
    if (k === 'Escape') {
      if (st.gesture) cancelGesture();
      if (st.draft) {
        st.draft = null;
        changed();
        return true;
      }
      if (st.vertex) st.vertex = null;
      else if (st.sel) st.sel = null;
      else return false;
      changed();
      return true;
    }
    if (st.draft) {
      if (k === 'Enter') {
        finishDraft();
        return true;
      }
      if (k === 'Backspace' || (mod && k.toLowerCase() === 'z' && !e.shiftKey)) {
        st.draft.pts.pop();
        if (!st.draft.pts.length) st.draft = null;
        changed();
        return true;
      }
    }
    if (mod && k.toLowerCase() === 'd' && st.sel) {
      duplicate();
      return true;
    }
    if (mod) return false;
    if ((k === 'Delete' || k === 'Backspace') && st.sel) return deleteSelected();
    if (st.sel && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(k)) {
      const s = (e.shiftKey ? 10 : 1) * host.pxPerCss();
      nudge(k === 'ArrowLeft' ? -s : k === 'ArrowRight' ? s : 0, k === 'ArrowUp' ? -s : k === 'ArrowDown' ? s : 0);
      return true;
    }
    if (k === ']' && st.sel) {
      reorder(st.sel, 1);
      return true;
    }
    if (k === '[' && st.sel) {
      reorder(st.sel, -1);
      return true;
    }
    const t = TOOLS.find((x) => x.key && x.key === k.toLowerCase());
    if (t && !e.altKey) {
      setTool(t.id);
      return true;
    }
    return false;
  }

  function setTool(id) {
    if (st.draft && st.draft.tool !== id) st.draft = null;
    st.tool = toolOf(id).id;
    if (st.tool !== 'select') st.vertex = null;
    changed();
  }
  function select(id) {
    st.sel = id;
    st.vertex = null;
    changed();
  }

  // ---------- what the editor draws on the preview (never in the file)

  function drawOverlay(ctx) {
    const { M } = view();
    const s = host.pxPerCss();
    const accent = '#38bdf8';
    ctx.save();
    ctx.beginPath();
    ctx.rect(M.x, M.y, M.w, M.h);
    ctx.clip();
    const f = st.sel && feature(st.sel);
    if (f && !f.properties.hidden) {
      const g = worldGeom(f);
      ctx.strokeStyle = accent;
      ctx.lineWidth = 2.5 * s;
      ctx.setLineDash([8 * s, 6 * s]);
      for (const rings of g.polys || [])
        for (const r of rings) {
          ctx.beginPath();
          r.map(toFrame).forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
          ctx.stroke();
        }
      for (const l of g.lines || []) {
        ctx.beginPath();
        l.map(toFrame).forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
        ctx.stroke();
      }
      ctx.setLineDash([]);
      if (g.point) {
        const [x, y] = toFrame(g.point);
        ctx.beginPath();
        ctx.arc(x, y, 30 * s, 0, Math.PI * 2);
        ctx.stroke();
      }
      if (!f.properties.locked) {
        const sq = (x, y, on) => {
          ctx.beginPath();
          ctx.rect(x - 6 * s, y - 6 * s, 12 * s, 12 * s);
          ctx.fillStyle = on ? accent : '#ffffff';
          ctx.fill();
          ctx.strokeStyle = on ? '#ffffff' : accent;
          ctx.lineWidth = 2 * s;
          ctx.stroke();
        };
        if (f.properties.role === 'circle') {
          const e = toFrame(g.polys[0][0][0]);
          sq(e[0], e[1], false);
        }
        for (const part of partsOf(f)) {
          const fp = part.pts.map((p) => toFrame(lonLatToWorld(p)));
          const n = part.closed ? fp.length : fp.length - 1;
          for (let i = 0; i < n; i++) {
            const a = fp[i];
            const b = fp[(i + 1) % fp.length];
            if (Math.hypot(a[0] - b[0], a[1] - b[1]) <= tolPx(HANDLE * 4)) continue;
            ctx.beginPath();
            ctx.arc((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 4.5 * s, 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(255,255,255,0.75)';
            ctx.fill();
          }
          fp.forEach(([x, y], i) => sq(x, y, st.vertex && samePath(st.vertex.path, part.path) && st.vertex.i === i));
        }
      }
    }
    const d = st.draft;
    if (d && d.pts.length) {
      const t = toolOf(d.tool);
      const pts = d.pts.slice();
      if (!st.gesture && st.hover && t.kind === 'clicks') pts.push(st.hover);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3 * s;
      ctx.lineJoin = 'round';
      ctx.setLineDash(t.kind === 'stroke' ? [] : [10 * s, 7 * s]);
      ctx.beginPath();
      pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      if (t.closed && pts.length > 2 && t.kind === 'clicks') ctx.closePath();
      ctx.shadowColor = 'rgba(0,0,0,0.7)';
      ctx.shadowBlur = 4 * s;
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.setLineDash([]);
      if (t.kind === 'clicks')
        d.pts.forEach(([x, y], i) => {
          const closing = i === 0 && t.closed && d.pts.length >= 3 && st.hover && Math.hypot(st.hover[0] - x, st.hover[1] - y) < tolPx(HANDLE + 4);
          ctx.beginPath();
          ctx.arc(x, y, (closing ? 10 : 5.5) * s, 0, Math.PI * 2);
          ctx.fillStyle = closing ? accent : '#ffffff';
          ctx.fill();
          ctx.strokeStyle = '#0b1220';
          ctx.lineWidth = 2 * s;
          ctx.stroke();
        });
    }
    const g = st.gesture;
    if (g?.kind === 'drag' && st.hover) {
      const t = toolOf(g.tool);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3 * s;
      ctx.setLineDash([10 * s, 7 * s]);
      ctx.beginPath();
      if (t.id === 'circle') ctx.arc(g.start[0], g.start[1], Math.hypot(st.hover[0] - g.start[0], st.hover[1] - g.start[1]), 0, Math.PI * 2);
      else {
        ctx.moveTo(g.start[0], g.start[1]);
        ctx.lineTo(st.hover[0], st.hover[1]);
      }
      ctx.stroke();
      ctx.setLineDash([]);
      if (t.id === 'circle') {
        const mi = distance(toLonLat(g.start), toLonLat(st.hover)) / 1609.344;
        ctx.font = `700 ${Math.round(22 * s)}px Inter, system-ui, sans-serif`;
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'left';
        ctx.fillText(`${mi < 10 ? mi.toFixed(1) : Math.round(mi)} mi`, st.hover[0] + 12 * s, st.hover[1] - 12 * s);
      }
    }
    ctx.restore();
  }

  return {
    state: st,
    down,
    move,
    up,
    // The pointer left the map: no rubber band to nowhere.
    leave() {
      if (st.gesture) return;
      st.hover = null;
      if (st.draft) host.redraw();
    },
    key,
    cancelGesture,
    setTool,
    select,
    deleteSelected,
    duplicate,
    reorder,
    finishDraft: () => {
      finishDraft();
      changed();
    },
    cancelDraft: () => {
      st.draft = null;
      changed();
    },
    drawOverlay,
    featuresAt,
    hint() {
      const t = toolOf(st.tool);
      if (st.draft && t.kind === 'clicks') {
        const n = st.draft.pts.length;
        if (t.closed) return n < 3 ? `${n} point${n === 1 ? '' : 's'}. Keep clicking around the area.` : `${n} points. Click the first point, double-click or press Enter to close it. Esc cancels.`;
        return n < 2 ? 'Keep clicking along the line.' : `${n} points. Double-click or press Enter to finish. Esc cancels.`;
      }
      return t.tip || '';
    },
  };
}
