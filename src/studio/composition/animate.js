// Motion in videos: when an element is on screen, how it comes in and goes
// out, and how it moves between keyframes (Milestone E).
//
// el.time: { from, to } seconds it shows (null: from the start, to the end).
// el.scene: the uid of the scene it belongs to ("Your scene" in the scene
//   list); its times are then counted from that scene's start, and it shows
//   only while that scene plays. Elements without a scene follow the whole video.
// el.anim: {
//   in:  { kind, dur }   how it arrives (ENTRANCES), dur seconds ('draw': a
//        statistic draws its data in; the pose's reveal runs 0 to 1)
//   out: { kind, dur }   how it leaves (EXITS)
//   keys: [{ t, dx, dy, sx, sy, rotation, opacity, view }]
//     t: seconds (the element's own clock: the scene's, or the video's)
//     dx, dy: how far it has moved from its place, in the composition's
//       pixels (scaled with the layout in other shapes); sx, sy: its size
//       against its box; rotation: degrees; opacity: times its own;
//       view: a map's view (a camera move). Each is optional: a key sets only
//       what it has, and each property moves between the keys that have it.
// }
// Stills (time null) are never animated: what you see is the element's place.
//
// No DOM: tested in Node (scripts/test-composition.mjs).

export const ENTRANCES = [
  ['none', 'None'],
  ['fade', 'Fade in'],
  ['rise', 'Rise'],
  ['drop', 'Drop'],
  ['left', 'From the left'],
  ['right', 'From the right'],
  ['pop', 'Pop'],
  // Statistics draw their data in: bars grow, lines draw, numbers count up, maps fill.
  ['draw', 'Draw in'],
];
export const EXITS = [
  ['none', 'None'],
  ['fade', 'Fade out'],
  ['rise', 'Rise away'],
  ['drop', 'Drop away'],
  ['left', 'To the left'],
  ['right', 'To the right'],
  ['pop', 'Shrink'],
];
export const KEY_PROPS = ['dx', 'dy', 'sx', 'sy', 'rotation', 'opacity', 'view'];
// Keys this close (seconds) are the same key.
export const KEY_SNAP = 0.05;

const clamp01 = (x) => Math.max(0, Math.min(1, x));
export const easeOut = (f) => 1 - (1 - f) ** 3;
export const easeInOut = (f) => (f < 0.5 ? 4 * f * f * f : 1 - (-2 * f + 2) ** 3 / 2);
const lerp = (a, b, f) => a + (b - a) * f;

// Can this element be animated? Required information stays put and fully
// shown (it has to be readable for the whole video); groups and templates aren't.
export const animatable = (el, protectedTypes) => !!el && !protectedTypes.has(el.type) && el.type !== 'group' && el.type !== 'template';

// When an element shows, on its own clock. scene(uid) -> { start, len } of
// the scene playing it, or null when it isn't in the video; duration: the
// video's length. -> { local, from, to } or null when it isn't showing at t.
export function windowAt(el, t, { scene = null, duration = null } = {}) {
  if (t == null) return { local: null, from: 0, to: null };
  let local = t;
  let end = duration;
  if (el.scene) {
    const s = scene?.(el.scene);
    if (!s) return null;
    local = t - s.start;
    if (local < 0 || local >= s.len) return null;
    end = s.len;
  }
  const from = el.time?.from ?? 0;
  const to = el.time?.to ?? end;
  if (local < from || (to != null && local >= to)) return null;
  return { local, from, to };
}

// A map's view between two: the center moves (on the Mercator map) and the
// size changes evenly in scale, so a zoom feels steady.
const mercY = (lat) => Math.log(Math.tan(Math.PI / 4 + (Math.max(-85, Math.min(85, lat)) * Math.PI) / 360));
const latOf = (y) => ((2 * Math.atan(Math.exp(y)) - Math.PI / 2) * 180) / Math.PI;
export function mixView(a, b, f) {
  if (f <= 0) return a;
  if (f >= 1) return b;
  const ca = [(a.w + a.e) / 2, (mercY(a.s) + mercY(a.n)) / 2];
  const cb = [(b.w + b.e) / 2, (mercY(b.s) + mercY(b.n)) / 2];
  const wa = Math.max(1e-6, a.e - a.w);
  const wb = Math.max(1e-6, b.e - b.w);
  const ha = Math.max(1e-9, mercY(a.n) - mercY(a.s));
  const hb = Math.max(1e-9, mercY(b.n) - mercY(b.s));
  const w = Math.exp(lerp(Math.log(wa), Math.log(wb), f));
  const h = Math.exp(lerp(Math.log(ha), Math.log(hb), f));
  const cx = lerp(ca[0], cb[0], f);
  const cy = lerp(ca[1], cb[1], f);
  return { w: cx - w / 2, e: cx + w / 2, s: latOf(cy - h / 2), n: latOf(cy + h / 2) };
}

// One property at time t from the keys that have it (eased between them,
// held before the first and after the last). -> the value, or undefined.
export function keyed(keys, prop, t) {
  const ks = (keys || []).filter((k) => k[prop] != null);
  if (!ks.length) return undefined;
  if (t <= ks[0].t) return ks[0][prop];
  const last = ks[ks.length - 1];
  if (t >= last.t) return last[prop];
  const i = ks.findIndex((k) => k.t > t);
  const a = ks[i - 1];
  const b = ks[i];
  const f = easeInOut((t - a.t) / Math.max(1e-6, b.t - a.t));
  return prop === 'view' ? mixView(a.view, b.view, f) : lerp(a[prop], b[prop], f);
}

// How an element looks at a moment: { dx, dy, sx, sy, rotation, opacity, view }
// (dx, dy in the composition's pixels; rotation absolute; opacity a factor;
// view null for none). w: windowAt(...).
export function poseAt(el, w) {
  const keys = el.anim?.keys;
  const t = w?.local;
  const p = { dx: 0, dy: 0, sx: 1, sy: 1, rotation: el.rotation || 0, opacity: 1, view: null, reveal: 1 };
  if (t == null || !el.anim) return p;
  if (keys?.length) {
    for (const prop of KEY_PROPS) {
      const v = keyed(keys, prop, t);
      if (v !== undefined) p[prop] = v;
    }
  }
  const step = (spec, f) => {
    // f: 0 = fully away, 1 = fully here.
    if (!spec || spec.kind === 'none' || f >= 1) return;
    const away = 1 - easeOut(f);
    const dist = 160;
    if (spec.kind === 'fade') p.opacity *= f;
    else if (spec.kind === 'draw') {
      // The element is there at once (faded in quickly); its data draws over the entrance's time.
      p.reveal = f;
      p.opacity *= Math.min(1, f * 5);
    }
    else if (spec.kind === 'pop') {
      const s = 1 - 0.4 * away;
      p.sx *= s;
      p.sy *= s;
      p.opacity *= Math.min(1, f * 2);
    } else {
      p.opacity *= Math.min(1, f * 1.6);
      if (spec.kind === 'rise') p.dy += dist * away;
      if (spec.kind === 'drop') p.dy -= dist * away;
      if (spec.kind === 'left') p.dx -= dist * 2 * away;
      if (spec.kind === 'right') p.dx += dist * 2 * away;
    }
  };
  const into = el.anim.in;
  if (into && into.kind !== 'none') step(into, clamp01((t - w.from) / Math.max(0.05, into.dur || 0.5)));
  const out = el.anim.out;
  if (out && out.kind !== 'none' && w.to != null) {
    // Leaving runs arriving backwards; "rise away" ends above (an entrance's
    // "rise" starts below), "drop away" below. To the left ends on the left.
    const f = clamp01((w.to - t) / Math.max(0.05, out.dur || 0.5));
    step({ kind: { rise: 'drop', drop: 'rise' }[out.kind] || out.kind }, f);
  }
  return p;
}

// The box an element is drawn in, from its box in the shape (b) and a pose;
// k: the shape's scale against the composition (offsets grow with the layout).
export function posedBox(b, p, k = 1) {
  if (!p.dx && !p.dy && p.sx === 1 && p.sy === 1) return b;
  const w = b.w * p.sx;
  const h = b.h * p.sy;
  const cx = b.x + b.w / 2 + p.dx * k;
  const cy = b.y + b.h / 2 + p.dy * k;
  return { x: cx - w / 2, y: cy - h / 2, w, h };
}

// The pose that puts an element at `shown` (a box in the shape) when its own
// box there is b: what a move or resize records in a keyframe.
export function poseFor(b, shown, k = 1) {
  return {
    dx: (shown.x + shown.w / 2 - (b.x + b.w / 2)) / k,
    dy: (shown.y + shown.h / 2 - (b.y + b.h / 2)) / k,
    sx: b.w ? shown.w / b.w : 1,
    sy: b.h ? shown.h / b.h : 1,
  };
}

// The keys with one set (or changed) at t: an existing key within KEY_SNAP
// takes the patch; otherwise a new key starts from how the element looks
// there (its pose), so adding a key never makes anything jump.
export function withKey(el, t, patch) {
  const keys = (el.anim?.keys || []).map((k) => ({ ...k }));
  const at = Math.round(t * 100) / 100;
  const hit = keys.find((k) => Math.abs(k.t - at) <= KEY_SNAP);
  if (hit) Object.assign(hit, patch);
  else {
    const here = {};
    for (const prop of KEY_PROPS) {
      const v = keyed(keys, prop, at);
      if (v !== undefined) here[prop] = v;
    }
    keys.push({ dx: 0, dy: 0, sx: 1, sy: 1, rotation: el.rotation || 0, opacity: 1, ...here, ...patch, t: at });
  }
  keys.sort((a, b) => a.t - b.t);
  return keys;
}
