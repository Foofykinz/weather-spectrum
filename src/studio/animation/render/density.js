// Density raster rendering: a window of the equal-area grid drawn onto a
// Studio map (spherical Web Mercator camera { cx, cy, k }).
//
// Measurement vs. look: the grid values are the measurement and never change
// with zoom or canvas size. This module only *samples* them for display:
// bilinear between cell centres (so 5 km cells don't read as pixel blocks at
// close zoom) and an optional blurred copy of recent activity as glow. Both
// are cosmetic; legends and statistics read the grid, never these pixels.
//
// Cost: a per-view lookup (output pixel -> fractional grid cell) is built once
// per camera/size and reused every frame; per frame is one pass over output
// pixels at <= ~0.7 MP (upscaled with smoothing to the panel size).

import { worldToLonLat } from '../../projection.js';
import { lonLatToGridXY } from '../archive/grid.js';
import { rampLut, logScale } from '../ramps.js';

const MAX_RASTER_PX = 700000;

// Output pixel -> grid position, for one view. Pure (tested in Node).
export function buildLookup(grid, win, cam, W, H) {
  const s = Math.min(1, Math.sqrt(MAX_RASTER_PX / Math.max(1, W * H)));
  const rw = Math.max(1, Math.ceil(W * s)), rh = Math.max(1, Math.ceil(H * s));
  const gx = new Float32Array(rw * rh), gy = new Float32Array(rw * rh);
  for (let j = 0; j < rh; j++) {
    const Y = (j + 0.5) / s;
    const wy = cam.cy - (Y - H / 2) / cam.k;
    for (let i = 0; i < rw; i++) {
      const X = (i + 0.5) / s;
      const wx = cam.cx + (X - W / 2) / cam.k;
      const [lon, lat] = worldToLonLat([wx, wy]);
      const g = lonLatToGridXY(grid, lon, lat);
      const p = j * rw + i;
      if (!g) {
        gx[p] = NaN;
        continue;
      }
      // Window-local, relative to cell centres.
      gx[p] = g[0] - win.c0 - 0.5;
      gy[p] = g[1] - win.r0 - 0.5;
    }
  }
  return { rw, rh, s, gx, gy };
}

// Per-cell display values (0..1) from a count grid on a log scale up to top.
export function normalize(values, top, out) {
  const f = logScale(top);
  for (let i = 0; i < values.length; i++) out[i] = values[i] > 0 ? f(values[i]) : 0;
  return out;
}

function sample(v, cols, rows, x, y) {
  if (!(x > -1 && y > -1 && x < cols && y < rows)) return 0;
  const x0 = Math.floor(x), y0 = Math.floor(y);
  const fx = x - x0, fy = y - y0;
  const at = (c, r) => (c < 0 || r < 0 || c >= cols || r >= rows ? 0 : v[r * cols + c]);
  const a = at(x0, y0), b = at(x0 + 1, y0), c = at(x0, y0 + 1), d = at(x0 + 1, y0 + 1);
  return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy;
}

// Fill RGBA for one frame. cum, recent: per-cell 0..1 (either may be null).
// look: { ramp, opacity, recentColor:[r,g,b], recentStrength, smooth }
// Returns the RGBA buffer (rw*rh*4). Pure (tested in Node).
export function rasterize(lookup, win, cum, recent, look, out) {
  const { rw, rh, gx, gy } = lookup;
  const px = out || new Uint8ClampedArray(rw * rh * 4);
  const lut = rampLut(look.ramp);
  const op = look.opacity ?? 1;
  const [gr, gg, gb] = look.recentColor || [255, 248, 230];
  const rs = look.recentStrength ?? 1;
  const smooth = look.smooth !== false;
  const cols = win.cols, rows = win.rows;
  for (let p = 0; p < rw * rh; p++) {
    const x = gx[p];
    const o = p * 4;
    if (x !== x) {
      px[o + 3] = 0;
      continue;
    }
    const y = gy[p];
    let c, r;
    if (smooth) {
      c = cum ? sample(cum, cols, rows, x, y) : 0;
      r = recent ? sample(recent, cols, rows, x, y) : 0;
    } else {
      const ci = Math.round(x), ri = Math.round(y);
      const ok = ci >= 0 && ri >= 0 && ci < cols && ri < rows;
      c = ok && cum ? cum[ri * cols + ci] : 0;
      r = ok && recent ? recent[ri * cols + ci] : 0;
    }
    if (c <= 0.001 && r <= 0.001) {
      px[o + 3] = 0;
      continue;
    }
    // Accumulated: ramp color; alpha eases in over the lowest values so the
    // edge of activity is soft, never a hard outline.
    const li = Math.min(255, Math.round(c * 255)) * 3;
    let R = lut[li], G = lut[li + 1], B = lut[li + 2];
    let A = Math.min(1, c * 6) * op;
    // Recent: toward the glow color, always on top.
    if (r > 0) {
      const k = Math.min(1, r * rs);
      R += (gr - R) * k;
      G += (gg - G) * k;
      B += (gb - B) * k;
      A = Math.max(A, Math.min(1, k * 1.15));
    }
    px[o] = R;
    px[o + 1] = G;
    px[o + 2] = B;
    px[o + 3] = Math.round(A * 255);
  }
  return px;
}

// The canvas side: one painter per map panel (owns its canvases and lookup).
export function createDensityPainter() {
  let lookup = null, lookupKey = '';
  let canvas = null, glow = null, img = null;
  const make = (w, h) => {
    if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  };
  return {
    // src: { grid, win, cum (0..1 per cell), recent (0..1 per cell) | null, look }
    paint(ctx, cam, W, H, src) {
      const key = `${src.grid.id}|${src.win.c0},${src.win.r0},${src.win.cols},${src.win.rows}|${cam.cx.toFixed(5)}|${cam.cy.toFixed(5)}|${cam.k.toFixed(4)}|${W}|${H}`;
      if (key !== lookupKey) {
        lookup = buildLookup(src.grid, src.win, cam, W, H);
        lookupKey = key;
        if (!canvas || canvas.width !== lookup.rw || canvas.height !== lookup.rh) {
          canvas = make(lookup.rw, lookup.rh);
          img = null;
        }
      }
      const cx = canvas.getContext('2d');
      img ||= cx.createImageData(lookup.rw, lookup.rh);
      rasterize(lookup, src.win, src.cum, src.recent, src.look, img.data);
      cx.putImageData(img, 0, 0);
      ctx.save();
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(canvas, 0, 0, W, H);
      // Glow (cosmetic): the recent activity again, blurred and added on top.
      if (src.recent && src.look.glow > 0 && typeof ctx.filter === 'string') {
        if (!glow || glow.width !== lookup.rw || glow.height !== lookup.rh) glow = make(lookup.rw, lookup.rh);
        const gc = glow.getContext('2d');
        gc.clearRect(0, 0, glow.width, glow.height);
        const gimg = gc.createImageData(lookup.rw, lookup.rh);
        rasterize(lookup, src.win, null, src.recent, { ...src.look, opacity: 0 }, gimg.data);
        gc.putImageData(gimg, 0, 0);
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = Math.min(1, src.look.glow);
        ctx.filter = `blur(${Math.max(2, Math.round(6 * (W / 1920) + 2))}px)`;
        ctx.drawImage(glow, 0, 0, W, H);
        ctx.filter = 'none';
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = 'source-over';
      }
      ctx.restore();
    },
    dispose() {
      lookup = null;
      canvas = glow = img = null;
    },
  };
}
