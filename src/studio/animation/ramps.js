// Color ramps for density and intensity layers.
//
// The scientific ramps are matplotlib's perceptually uniform colormaps
// (magma, inferno, viridis, cividis; Stéfan van der Walt & Nathaniel Smith,
// CC0), sampled at their published decile/octile values. They are monotone in
// lightness, so brighter always means more. "Spectrum" is Weather Spectrum's
// own ramp in the same spirit (monotone lightness, navy -> violet -> coral ->
// cream), tuned to sit on our dark navy maps.
//
// Pure module.

export const RAMPS = {
  spectrum: {
    label: 'Spectrum',
    stops: [[0, '#1b1f4b'], [0.18, '#3a2a7a'], [0.36, '#6b2f93'], [0.52, '#a3378f'], [0.66, '#d9507a'], [0.8, '#f78a62'], [0.91, '#fdc27e'], [1, '#fff2cf']],
  },
  magma: {
    label: 'Magma',
    source: 'matplotlib',
    stops: [[0, '#000004'], [0.1, '#140e36'], [0.2, '#3b0f70'], [0.3, '#641a80'], [0.4, '#8c2981'], [0.5, '#b73779'], [0.6, '#de4968'], [0.7, '#f7705c'], [0.8, '#fe9f6d'], [0.9, '#fecf92'], [1, '#fcfdbf']],
    floor: 0.16, // the darkest stops vanish on a dark map: start above them
  },
  inferno: {
    label: 'Inferno',
    source: 'matplotlib',
    stops: [[0, '#000004'], [0.1, '#160b39'], [0.2, '#420a68'], [0.3, '#6a176e'], [0.4, '#932667'], [0.5, '#bc3754'], [0.6, '#dd513a'], [0.7, '#f37819'], [0.8, '#fca50a'], [0.9, '#f6d746'], [1, '#fcffa4']],
    floor: 0.16,
  },
  viridis: {
    label: 'Viridis',
    source: 'matplotlib',
    stops: [[0, '#440154'], [0.125, '#472d7b'], [0.25, '#3b528b'], [0.375, '#2c728e'], [0.5, '#21918c'], [0.625, '#28ae80'], [0.75, '#5ec962'], [0.875, '#addc30'], [1, '#fde725']],
  },
  cividis: {
    label: 'Cividis (color-vision safe)',
    source: 'matplotlib',
    stops: [[0, '#00224e'], [0.25, '#35456c'], [0.5, '#7c7b78'], [0.75, '#bcaf6f'], [1, '#fee838']],
  },
  ice: {
    label: 'Ice',
    stops: [[0, '#0b2545'], [0.3, '#13456f'], [0.55, '#2f7fb5'], [0.78, '#7cc4e8'], [0.92, '#cdeefb'], [1, '#ffffff']],
  },
};

const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

// 256-entry RGB lookup (Uint8Array of 768) for a ramp id.
const luts = new Map(); // bounded: one per ramp id
export function rampLut(id) {
  const key = RAMPS[id] ? id : 'spectrum';
  let lut = luts.get(key);
  if (lut) return lut;
  const r = RAMPS[key];
  const stops = r.stops.map(([at, c]) => [at, hex(c)]);
  const floor = r.floor || 0;
  lut = new Uint8Array(768);
  for (let i = 0; i < 256; i++) {
    const x = floor + (1 - floor) * (i / 255);
    let j = 0;
    while (j < stops.length - 2 && stops[j + 1][0] < x) j++;
    const [a0, c0] = stops[j], [a1, c1] = stops[j + 1];
    const f = Math.max(0, Math.min(1, (x - a0) / (a1 - a0 || 1)));
    for (let k = 0; k < 3; k++) lut[i * 3 + k] = Math.round(c0[k] + (c1[k] - c0[k]) * f);
  }
  luts.set(key, lut);
  return lut;
}

export function rampCss(id, x) {
  const lut = rampLut(id);
  const i = Math.max(0, Math.min(255, Math.round(x * 255))) * 3;
  return `rgb(${lut[i]},${lut[i + 1]},${lut[i + 2]})`;
}

// Log scale from 1 to max: v -> 0..1 (0 for v < 1). Densities span orders of
// magnitude, so a linear ramp would show only the few hottest cells.
export function logScale(max) {
  const lm = Math.log(Math.max(2, max));
  return (v) => (v < 1 ? 0 : Math.min(1, Math.log(v) / lm));
}

// "Nice" legend ticks for a log scale up to max: 1, 3, 10, 30, ...
export function logTicks(max) {
  const out = [1];
  for (let d = 1; d <= max * 1.0001; d *= 10) {
    if (d > 1 && d <= max) out.push(d);
    if (d * 3 <= max) out.push(d * 3);
  }
  return [...new Set(out)].sort((a, b) => a - b);
}

// A fixed scale top for a whole animation: a high percentile of the final
// non-zero cells, rounded up to a nice value, so a handful of extreme cells
// don't wash out the rest, and the legend never changes mid-video.
export function scaleTop(values, pct = 0.995) {
  const nz = [];
  for (let i = 0; i < values.length; i++) if (values[i] > 0) nz.push(values[i]);
  if (!nz.length) return 10;
  nz.sort((a, b) => a - b);
  const v = nz[Math.min(nz.length - 1, Math.floor(nz.length * pct))];
  const mag = 10 ** Math.floor(Math.log10(Math.max(1, v)));
  for (const m of [1, 1.5, 2, 3, 5, 7.5, 10]) if (m * mag >= v) return Math.max(3, m * mag);
  return Math.max(3, 10 * mag);
}
