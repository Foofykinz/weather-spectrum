// Veils over a map: panels and shades drawn over it. A map's place names keep out from under
// what they hide (render.js wordsOver), so no name sits half-faded under a shade. Pure: tested in
// Node (scripts/test-composition.mjs).

// A panel or shade over the map (a gradient, or a fill at least 35% opaque) that isn't a tint of the
// whole map: a place name half-hidden under it reads worse than none.
export const alphaOf = (c) => {
  if (typeof c !== 'string') return 0;
  const m = /^rgba?\(([^)]+)\)$/i.exec(c.trim());
  if (m) {
    const p = m[1].split(',').map((x) => parseFloat(x));
    return p.length > 3 && Number.isFinite(p[3]) ? p[3] : 1;
  }
  return /^#([0-9a-f]{8})$/i.test(c) ? parseInt(c.slice(7, 9), 16) / 255 : c === 'transparent' ? 0 : 1;
};
export const VEIL = 0.35;
export const veils = (e) => e.type === 'rect' && (e.style?.gradient || alphaOf(e.style?.fill) >= VEIL);
// The part of a veil's box that hides what's under it: all of a fill; of a gradient (a shade), the
// span at least 35% opaque along its direction (its clear tail hides nothing). null: none of it.
export function veilBox(e, o) {
  const g = e.style?.gradient;
  if (!g) return o;
  const stops = (g.stops || []).map(([t, c]) => [Math.max(0, Math.min(1, t)), alphaOf(c)]).sort((p, q) => p[0] - q[0]);
  if (!stops.length) return o;
  const at = (t) => {
    if (t <= stops[0][0]) return stops[0][1];
    for (let i = 1; i < stops.length; i++) if (t <= stops[i][0]) {
      const [t0, a0] = stops[i - 1];
      const [t1, a1] = stops[i];
      return t1 > t0 ? a0 + ((a1 - a0) * (t - t0)) / (t1 - t0) : a1;
    }
    return stops[stops.length - 1][1];
  };
  let lo = null;
  let hi = null;
  for (let i = 0; i <= 50; i++) if (at(i / 50) >= VEIL) (lo ??= i / 50), (hi = i / 50);
  if (lo == null) return null;
  const ang = ((((g.angle || 0) % 360) + 360) % 360);
  if (ang === 0) return { ...o, x: o.x + lo * o.w, w: (hi - lo) * o.w };
  if (ang === 180) return { ...o, x: o.x + (1 - hi) * o.w, w: (hi - lo) * o.w };
  if (ang === 90) return { ...o, y: o.y + lo * o.h, h: (hi - lo) * o.h };
  if (ang === 270) return { ...o, y: o.y + (1 - hi) * o.h, h: (hi - lo) * o.h };
  return o;
}
