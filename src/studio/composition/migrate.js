// Saved projects before compositions (editor snapshot v1 and v2, see
// projects.js) -> snapshot v3, which carries a composition document.
//
// What the old snapshot drew: the template's own graphic (all of it: header,
// map, legend, credit) with your layers on top. In the composition that's a
// "template" element filling the canvas (drawn by the template, as before,
// until the template is converted into editable parts) and one element per
// layer, above it, in the same order.
//
// Old layers were placed as fractions of the frame or of the template's map
// area, which differs per shape. Each layer becomes canvas pixels in the
// project's shape, and its exact box in every other shape is kept as that
// shape's variant, so every shape looks the same as before.
//
// Deterministic: the same snapshot and areas give the same document (ids come
// from the layers' own ids). The old snapshot is never changed.
//
// No DOM: tested in Node (scripts/test-composition.mjs).

import { COMPOSITION_SCHEMA, SIZES } from './document.js';

export const SNAPSHOT_V3 = 3;
const FORMATS = ['9x16', '16x9', '1x1', '4x5'];

// A layer's box in frame pixels (layers.js toAbs, kept here so migration runs without the DOM).
function layerAbs(l, R) {
  const a = l.anchor === 'map' && R.map ? R.map : R.frame;
  const out = { x: a.x + l.x * a.w, y: a.y + l.y * a.h, w: (l.w || 0) * a.w, h: (l.h || 0) * a.h, x2: a.x + (l.x2 ?? 0) * a.w, y2: a.y + (l.y2 ?? 0) * a.h };
  if (l.ratio && (l.type === 'circle' || l.type === 'image' || l.type === 'clip')) {
    const h = out.w / l.ratio;
    out.y += (out.h - h) / 2;
    out.h = h;
  }
  return out;
}
const r2 = (v) => Math.round(v * 100) / 100;
const boxOfAbs = (l, A) => {
  if (l.type !== 'arrow') return { x: r2(A.x), y: r2(A.y), w: r2(A.w), h: r2(A.h) };
  return { x: r2(Math.min(A.x, A.x2)), y: r2(Math.min(A.y, A.y2)), w: r2(Math.abs(A.x2 - A.x)), h: r2(Math.abs(A.y2 - A.y)) };
};
const arrowPoints = (A) => [
  [A.x2 >= A.x ? 0 : 1, A.y2 >= A.y ? 0 : 1],
  [A.x2 >= A.x ? 1 : 0, A.y2 >= A.y ? 1 : 0],
];

const TYPE = { text: 'text', box: 'rect', circle: 'ellipse', arrow: 'line', image: 'image', clip: 'clip' };
const NAME = { text: 'Text', box: 'Box', circle: 'Circle', arrow: 'Arrow', image: 'Image', clip: 'Clip' };

// One old layer -> one element (its box in the project's shape).
export function elementFromLayer(l, R) {
  const A = layerAbs(l, R);
  // Layers' sizes were at 1080 wide and grew with the frame: in pixels of this frame.
  const k = R.frame.w / 1080;
  const type = TYPE[l.type];
  if (!type) return null;
  const el = {
    id: l.id,
    type,
    name: l.name || NAME[l.type],
    box: boxOfAbs(l, A),
    rotation: 0,
    opacity: l.opacity ?? 1,
    locked: false,
    hidden: !!l.hidden,
    parent: null,
    time: l.from != null || l.to != null ? { from: l.from ?? null, to: l.to ?? null } : null,
    legacy: { anchor: l.anchor || 'frame' }, // where it was measured before (kept for reference)
  };
  if (type === 'text')
    Object.assign(el, {
      text: l.text || '',
      style: { font: l.font || 'inter', size: (l.size || 64) * k, weight: l.weight || 800, color: l.color || '#ffffff', align: l.align || 'center', valign: 'middle', lineHeight: 1.15, letterSpacing: 0, case: 'none', fill: l.fill || null, padding: 18 * k, radius: (l.radius ?? 12) * k, stroke: null, strokeW: 0, shadow: !!l.shadow, fit: 'none', legacyText: true },
    });
  if (type === 'rect') el.style = { fill: l.fill ?? null, stroke: l.stroke ?? null, strokeW: (l.strokeW || 0) * k, radius: (l.radius || 0) * k, shadow: !!l.shadow, gradient: null };
  if (type === 'ellipse') el.style = { fill: l.fill ?? null, stroke: l.stroke ?? null, strokeW: (l.strokeW || 0) * k, shadow: !!l.shadow, gradient: null };
  if (type === 'line') {
    el.points = arrowPoints(A);
    el.style = { stroke: l.stroke || '#ffffff', strokeW: (l.strokeW || 10) * k, head: 'arrow', tail: 'none', shadow: !!l.shadow, dash: null };
  }
  if (type === 'image') Object.assign(el, { asset: l.mediaId || null, style: { fit: 'fill', focus: [0.5, 0.5], radius: 0, stroke: null, strokeW: 0, shadow: !!l.shadow } });
  if (type === 'clip') Object.assign(el, { asset: l.mediaId || null, trimIn: l.trimIn || 0, clipDur: l.clipDur || null, sound: 0, style: { fit: 'cover', radius: 18 * k, stroke: l.stroke || '#ffffff', strokeW: (l.strokeW ?? 5) * k, shadow: !!l.shadow } });
  return el;
}

// The project's kind and shape from an old snapshot.
export function shapeOf(snap, groupOf) {
  const group = snap.forecast ? 'forecast' : groupOf(snap.template);
  const graphic = group === 'posts' || group === 'forecast';
  const format = snap.thumbMode ? '16x9' : graphic ? snap.design?.gFormat || '4x5' : snap.design?.format || '9x16';
  return { kind: group === 'forecast' ? 'forecast' : graphic ? 'graphic' : 'video', format: SIZES[format] ? format : graphic ? '4x5' : '9x16', graphic };
}

// snap: a v1 or v2 snapshot (already brought to v2 by projects.js).
// env: { groupOf(templateId) -> 'live' | 'content' | 'posts' | 'forecast',
//        areasFor(kind, format, snap) -> { frame: { x, y, w, h }, map: { x, y, w, h } | null } }
export function compositionFromSnapshot(snap, env, { id = 'c-migrated', now = 0 } = {}) {
  const { kind, format } = shapeOf(snap, env.groupOf);
  const [w, h] = SIZES[format];
  const layers = (snap.layers || []).filter((l) => TYPE[l?.type]);
  const R = env.areasFor(kind, format, snap);
  const elements = [
    { id: 'template', type: 'template', name: 'Template', template: snap.template, box: { x: 0, y: 0, w, h }, rotation: 0, opacity: 1, locked: true, hidden: false, parent: null },
    ...layers.map((l) => elementFromLayer(l, R)).filter(Boolean),
  ];
  // Every other shape keeps each layer exactly where it was in that shape.
  const variants = {};
  for (const f of FORMATS) {
    if (f === format) continue;
    const Rf = env.areasFor(kind, f, snap);
    const boxes = { template: { x: 0, y: 0, w: SIZES[f][0], h: SIZES[f][1] } };
    for (const l of layers) boxes[l.id] = boxOfAbs(l, layerAbs(l, Rf));
    variants[f] = { size: SIZES[f], boxes };
  }
  const media = [
    ...layers.filter((l) => l.mediaId).map((l) => ({ id: l.mediaId, kind: l.type === 'clip' ? 'video' : 'image', name: l.name || '' })),
    ...Object.values(snap.media || {}).filter((t) => t?.mediaId).map((t) => ({ id: t.mediaId, kind: 'audio', name: t.name || '' })),
    ...(snap.words?.thumb?.photoId ? [{ id: snap.words.thumb.photoId, kind: 'image', name: 'Thumbnail photo' }] : []),
    ...(snap.words?.edits?.scenes || []).filter((it) => it?.mediaId).map((it) => ({ id: it.mediaId, kind: 'video', name: it.name || '' })),
  ];
  const assets = [...new Map(media.map((a) => [a.id, a])).values()];
  const t = snap.forecast?.times;
  return {
    schema: COMPOSITION_SCHEMA,
    id,
    name: snap.forecast?.title || '',
    kind,
    created: now,
    updated: now,
    canvas: { w, h, format, background: { type: 'template' } },
    elements,
    variants,
    maps: {},
    bindings: {},
    assets,
    brand: { kitId: snap.design?.kitId ?? null, overrides: {} },
    scenes: [],
    timeline: { duration: 0 },
    captions: null,
    audio: null,
    integrity: snap.forecast ? { independent: true, issued: t?.issued || null, validFrom: t?.validFrom || null, validTo: t?.validTo || null, tz: t?.tz || null } : { independent: false, issued: null, validFrom: null, validTo: null, tz: null },
    export: { format: 'png', background: 'opaque', scale: 1 },
  };
}

// v1/v2 -> v3: the same snapshot with its composition (layers now live in it).
export function toSnapshotV3(snap, env, opts) {
  if (!snap || typeof snap !== 'object') return snap;
  if (snap.v >= SNAPSHOT_V3 && snap.composition) return snap;
  const composition = compositionFromSnapshot(snap, env, opts);
  const { layers, ...rest } = snap; // eslint-disable-line no-unused-vars
  return { ...rest, v: SNAPSHOT_V3, composition };
}
