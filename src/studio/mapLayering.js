// A map's layers, each on its own: what shows, how strongly, in what color, and the map's shape
// (an edge fade, a mask, a wash over the ground). Opt-in: a map without `layering` draws exactly
// as it always has (resolveLayering gives null and the renderer takes its old path).
//
// map.layering (as saved in a composition):
//   { mode: 'full' | 'muted' | 'transparent' | 'data',
//     opacity: 0..1           (muted: how strongly the ground shows),
//     land, water, imagery, counties, states, roads, cities, stateLabels, weather:
//       { show?: bool, opacity?: 0..1, color?: '#rrggbb', width?: px }   (each optional; see below),
//     labels: { color?, outline?: '#rrggbb' | 'none', shadow?: bool },
//     gray: 0..1              (the imagery's color taken out: documentary, retro),
//     shade: 0..1             (the darkened edges a map has always had),
//     frame: bool             (the thin edge line),
//     fade: { sides: 'all' | 'top' | 'bottom' | 'left' | 'right' | 'ends' | 'round', size: 0..0.5 },
//     mask: 'rect' | 'circle' | 'ellipse' | 'arch',
//     wash: { from: '#rrggbb', to: '#rrggbb', angle: deg, opacity: 0..1 } (over the ground, under the weather) }
//
// What never changes: the weather's own colors. Weather has one setting, its opacity (and it can be
// hidden: an export warns then, see composition/misleading.js), never a color. Geography is never
// moved: a mask or fade only hides the edge of a map that is framed exactly as before.

export const MAP_MODES = [
  { id: 'full', label: 'Full map', blurb: 'The basemap as it is.' },
  { id: 'muted', label: 'Muted', blurb: 'The ground softened; boundaries, labels and weather at full strength.' },
  { id: 'transparent', label: 'Transparent', blurb: 'No ground: boundaries, labels and weather over whatever is underneath.' },
  { id: 'data', label: 'Weather only', blurb: 'Only the weather, over whatever is underneath.' },
];
export const MAP_LAYERS = [
  { id: 'land', label: 'Land', color: true },
  { id: 'water', label: 'Water', color: true },
  { id: 'imagery', label: 'Satellite imagery' },
  { id: 'states', label: 'State lines', color: true, width: [0.5, 6] },
  { id: 'counties', label: 'County lines', color: true, width: [0.3, 4] },
  { id: 'roads', label: 'Roads' },
  { id: 'cities', label: 'City names' },
  { id: 'stateLabels', label: 'State names' },
  { id: 'weather', label: 'Weather', min: 0.35 },
];
export const MAP_MASKS = ['rect', 'circle', 'ellipse', 'arch'];
export const MAP_FADES = ['all', 'top', 'bottom', 'left', 'right', 'ends', 'round'];

const HEX = /^#[0-9a-f]{6}$/i;
const num = (v, lo, hi, d) => (Number.isFinite(+v) && v !== null && v !== '' ? Math.min(hi, Math.max(lo, +v)) : d);
const hex = (v) => (HEX.test(v || '') ? v : null);

// What each mode starts from (before your own per-layer settings).
// (null: as the map's own switches say: its basemap, labels and roads settings.)
const MODE = {
  full: { ground: 1, states: null, counties: null, roads: null, cities: null, stateLabels: null, shade: 1, frame: true },
  muted: { ground: 0.45, states: null, counties: null, roads: null, cities: null, stateLabels: null, shade: 0.5, frame: true },
  transparent: { ground: 0, states: null, counties: null, roads: null, cities: null, stateLabels: null, shade: 0, frame: false },
  data: { ground: 0, states: false, counties: false, roads: false, cities: false, stateLabels: false, shade: 0, frame: false },
};

// A saved layering, cleaned (anything unknown or out of range dropped, so a file can't carry
// a broken setting into the renderer). null when there's none.
export function cleanLayering(lay) {
  if (!lay || typeof lay !== 'object') return null;
  const out = { mode: MODE[lay.mode] ? lay.mode : 'full' };
  if (lay.opacity != null) out.opacity = num(lay.opacity, 0, 1, 0.45);
  for (const { id, color, width, min } of MAP_LAYERS) {
    const l = lay[id];
    if (!l || typeof l !== 'object') continue;
    const c = {};
    if (typeof l.show === 'boolean') c.show = l.show;
    if (l.opacity != null) c.opacity = num(l.opacity, min || 0, 1, 1);
    if (color && hex(l.color)) c.color = l.color;
    if (width && l.width != null) c.width = num(l.width, width[0], width[1], 1);
    if (Object.keys(c).length) out[id] = c;
  }
  if (lay.labels && typeof lay.labels === 'object') {
    const c = {};
    if (hex(lay.labels.color)) c.color = lay.labels.color;
    if (lay.labels.outline === 'none' || hex(lay.labels.outline)) c.outline = lay.labels.outline;
    if (typeof lay.labels.shadow === 'boolean') c.shadow = lay.labels.shadow;
    if (Object.keys(c).length) out.labels = c;
  }
  if (lay.gray != null) out.gray = num(lay.gray, 0, 1, 0);
  if (lay.shade != null) out.shade = num(lay.shade, 0, 1, 1);
  if (typeof lay.frame === 'boolean') out.frame = lay.frame;
  if (lay.fade && MAP_FADES.includes(lay.fade.sides)) out.fade = { sides: lay.fade.sides, size: num(lay.fade.size, 0.02, 0.5, 0.18) };
  if (MAP_MASKS.includes(lay.mask) && lay.mask !== 'rect') out.mask = lay.mask;
  if (lay.wash && hex(lay.wash.from)) out.wash = { from: lay.wash.from, to: hex(lay.wash.to) || lay.wash.from, angle: num(lay.wash.angle, -360, 360, 90), opacity: num(lay.wash.opacity, 0, 1, 0.5) };
  return out;
}

// Everything the renderer needs, every layer decided: { land, water, imagery, counties, states:
// { show, alpha, color, width }, roads, cities, stateLabels: { show } (null show: as the map's
// own switches say), weather: { show, alpha }, labels, gray, shade, frame, fade, mask, wash }.
export function resolveLayering(lay) {
  const L = cleanLayering(lay);
  if (!L) return null;
  const m = MODE[L.mode];
  const ground = L.mode === 'muted' ? (L.opacity ?? m.ground) : m.ground;
  const layer = (id, show, alpha = 1) => {
    const o = L[id] || {};
    return { show: o.show ?? show, alpha: o.opacity ?? alpha, color: o.color || null, width: o.width ?? null };
  };
  const g = (id) => {
    const o = L[id] || {};
    return { show: o.show ?? ground > 0, alpha: o.opacity ?? (ground > 0 ? ground : 1), color: o.color || null, width: null };
  };
  const weather = layer('weather', true, 1);
  return {
    mode: L.mode,
    land: g('land'),
    water: g('water'),
    imagery: g('imagery'),
    counties: layer('counties', m.counties, 1),
    states: layer('states', m.states, 1),
    roads: layer('roads', m.roads, 1),
    cities: layer('cities', m.cities, 1),
    stateLabels: layer('stateLabels', m.stateLabels, 1),
    weather: { show: weather.show, alpha: Math.max(0.35, weather.alpha) },
    labels: { color: L.labels?.color || null, outline: L.labels?.outline || null, shadow: !!L.labels?.shadow },
    gray: L.gray || 0,
    shade: L.shade ?? m.shade,
    frame: L.frame ?? m.frame,
    fade: L.fade || null,
    mask: L.mask || 'rect',
    wash: L.wash || null,
  };
}

// A stable key for caches (the renderer's base and lines are drawn again when it changes).
export const layeringKey = (lay) => (lay ? JSON.stringify(cleanLayering(lay)) : '');

// Whether the panel must be drawn off to the side first (a fade cuts into what's under the map;
// a mask is only a clip).
export const needsOffscreen = (R) => !!R?.fade;

// The map's outline for a mask, in canvas units (box: { x, y, w, h }, r: the corner radius).
export function maskPath(ctx, box, mask = 'rect', r = 0) {
  const { x, y, w, h } = box;
  ctx.beginPath();
  if (mask === 'circle') {
    const rr = Math.min(w, h) / 2;
    ctx.arc(x + w / 2, y + h / 2, rr, 0, Math.PI * 2);
  } else if (mask === 'ellipse') {
    ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
  } else if (mask === 'arch') {
    const rr = Math.min(w / 2, h);
    ctx.moveTo(x, y + h);
    ctx.lineTo(x, y + rr);
    ctx.arc(x + w / 2, y + rr, w / 2, Math.PI, 0, false);
    ctx.lineTo(x + w, y + h);
    ctx.closePath();
  } else ctx.roundRect(x, y, w, h, r);
}

// Fades the edges of what's been drawn on ctx inside box (destination-out: they become see-through).
export function fadeEdges(ctx, box, fade) {
  if (!fade) return;
  const { x, y, w, h } = box;
  const s = fade.size;
  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  if (fade.sides === 'round') {
    const g = ctx.createRadialGradient(x + w / 2, y + h / 2, Math.min(w, h) * Math.max(0.05, 0.5 - s), x + w / 2, y + h / 2, Math.hypot(w, h) / 2);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(Math.min(1, Math.min(w, h) / Math.hypot(w, h)), 'rgba(0,0,0,1)');
    g.addColorStop(1, 'rgba(0,0,0,1)');
    ctx.fillStyle = g;
    ctx.fillRect(x, y, w, h);
  } else {
    const sides = { all: ['top', 'bottom', 'left', 'right'], ends: ['top', 'bottom'] }[fade.sides] || [fade.sides];
    for (const side of sides) {
      const vert = side === 'top' || side === 'bottom';
      const d = (vert ? h : w) * s;
      const [x0, y0, x1, y1] = { top: [x, y, x, y + d], bottom: [x, y + h, x, y + h - d], left: [x, y, x + d, y], right: [x + w, y, x + w - d, y] }[side];
      const g = ctx.createLinearGradient(x0, y0, x1, y1);
      // Eased: most of the fade near the edge, no visible line where it starts.
      g.addColorStop(0, 'rgba(0,0,0,1)');
      g.addColorStop(0.35, 'rgba(0,0,0,0.62)');
      g.addColorStop(0.7, 'rgba(0,0,0,0.18)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      if (side === 'top') ctx.fillRect(x, y, w, d);
      else if (side === 'bottom') ctx.fillRect(x, y + h - d, w, d);
      else if (side === 'left') ctx.fillRect(x, y, d, h);
      else ctx.fillRect(x + w - d, y, d, h);
    }
  }
  ctx.restore();
}

// The wash: a gradient over the ground (under the weather), at its opacity.
export function paintWash(ctx, M, wash) {
  if (!wash || wash.opacity <= 0) return;
  const a = (wash.angle * Math.PI) / 180;
  const cx = M.x + M.w / 2;
  const cy = M.y + M.h / 2;
  const r = (Math.abs(Math.cos(a)) * M.w + Math.abs(Math.sin(a)) * M.h) / 2;
  const g = ctx.createLinearGradient(cx - Math.cos(a) * r, cy - Math.sin(a) * r, cx + Math.cos(a) * r, cy + Math.sin(a) * r);
  g.addColorStop(0, wash.from);
  g.addColorStop(1, wash.to);
  ctx.save();
  ctx.globalAlpha = wash.opacity;
  ctx.fillStyle = g;
  ctx.fillRect(M.x, M.y, M.w, M.h);
  ctx.restore();
}
