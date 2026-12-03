// The arithmetic behind Studio's charts and statistical maps: axis ticks,
// classes for map colors, color ramps, readable text on a fill. Pure, so it's
// tested in Node (scripts/test-stats.mjs).

// "Nice" axis ticks from 0 (counts and sizes start at zero: bars are never cut off).
// -> { max, step, ticks }
export function niceTicks(maxValue, target = 5, minValue = 0) {
  const span = Math.max(1e-9, maxValue - minValue);
  const raw = span / Math.max(1, target);
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) || 10 * mag;
  const lo = Math.floor(minValue / step) * step;
  const hi = Math.max(step, Math.ceil(maxValue / step) * step);
  const ticks = [];
  for (let v = lo; v <= hi + step * 1e-6; v += step) ticks.push(Math.round(v * 1e6) / 1e6);
  return { min: lo, max: hi, step, ticks };
}

// Compact numbers for axes: 950, 1,200, 12K, 1.2M.
export function compact(v) {
  const a = Math.abs(v);
  if (a >= 1e6) return `${+(v / 1e6).toFixed(a >= 1e7 ? 0 : 1)}M`;
  if (a >= 1e4) return `${+(v / 1e3).toFixed(0)}K`;
  return Number(v).toLocaleString('en-US', { maximumFractionDigits: a < 10 && a % 1 ? 2 : 0 });
}

// ---- classes for a statistical map
// values: numbers (no nulls). -> breaks: upper bounds of each class but the last (ascending).
export function quantileBreaks(values, n) {
  const v = [...values].sort((a, b) => a - b);
  if (!v.length) return [];
  const out = [];
  for (let i = 1; i < n; i++) out.push(v[Math.min(v.length - 1, Math.floor((i * v.length) / n))]);
  return [...new Set(out)].filter((b) => b < v.at(-1) || out.length === 1);
}
export function equalBreaks(values, n) {
  if (!values.length) return [];
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  if (hi === lo) return [];
  const t = niceTicks(hi, n, Math.min(0, lo));
  return t.ticks.slice(1, -1).filter((b) => b > lo && b < hi);
}
// Jenks natural breaks (Fisher's exact optimization over the distinct values, weighted by how often each occurs).
export function naturalBreaks(values, n) {
  const counts = new Map();
  for (const v of values) counts.set(v, (counts.get(v) || 0) + 1);
  const u = [...counts.keys()].sort((a, b) => a - b);
  const k = Math.min(n, u.length);
  if (k <= 1) return [];
  const w = u.map((x) => counts.get(x));
  const m = u.length;
  // Prefix sums for weighted variance of any run u[i..j].
  const S = [0];
  const S2 = [0];
  const W = [0];
  for (let i = 0; i < m; i++) {
    S.push(S[i] + u[i] * w[i]);
    S2.push(S2[i] + u[i] * u[i] * w[i]);
    W.push(W[i] + w[i]);
  }
  const ssd = (i, j) => {
    const ww = W[j + 1] - W[i];
    const s = S[j + 1] - S[i];
    return S2[j + 1] - S2[i] - (s * s) / ww;
  };
  const cost = Array.from({ length: k }, () => new Float64Array(m).fill(Infinity));
  const back = Array.from({ length: k }, () => new Int32Array(m));
  for (let j = 0; j < m; j++) cost[0][j] = ssd(0, j);
  for (let c = 1; c < k; c++)
    for (let j = c; j < m; j++)
      for (let i = c; i <= j; i++) {
        const v = cost[c - 1][i - 1] + ssd(i, j);
        if (v < cost[c][j]) {
          cost[c][j] = v;
          back[c][j] = i;
        }
      }
  const out = [];
  let j = m - 1;
  for (let c = k - 1; c > 0; c--) {
    const i = back[c][j];
    out.unshift(u[i - 1]);
    j = i - 1;
  }
  return out;
}
// Rounds breaks to readable numbers (counts: whole; others: 2 significant digits), keeping them distinct and ascending.
export function roundBreaks(breaks, whole = true) {
  const r = (b) => {
    if (whole) {
      if (b < 10) return Math.round(b);
      const mag = 10 ** (Math.floor(Math.log10(b)) - 1);
      return Math.round(b / mag) * mag;
    }
    return +b.toPrecision(2);
  };
  return [...new Set(breaks.map(r))].sort((a, b) => a - b);
}
// The class of a value: 0..breaks.length (values equal to a break fall in its class).
export const classOf = (v, breaks) => {
  let i = 0;
  while (i < breaks.length && v > breaks[i]) i++;
  return i;
};
// Labels for each class: "1-4", "5-12", "13+" (counts), or "Up to 1.75", "1.76 to 2.75"...
// step: the values' resolution (1: whole numbers; 0.01: hail sizes in inches),
// so each class starts just above the last one's top ("1.01-1.75" after "Up
// to 1"); 0 for continuous values (each class runs from over the last break).
// (true and false: 1 and 0.)
export function classLabels(breaks, lo, hi, fmt = (x) => x.toLocaleString('en-US'), step = 1) {
  const st = step === true ? 1 : step === false ? 0 : step;
  const whole = st === 1;
  const out = [];
  const edges = [lo, ...breaks, hi];
  for (let i = 0; i < edges.length - 1; i++) {
    const a = i === 0 ? edges[0] : st ? Math.round((edges[i] + st) / st) * st : edges[i];
    const b = edges[i + 1];
    if (i === edges.length - 2 && i > 0) out.push(whole ? `${fmt(a)}+` : `Over ${fmt(edges[i])}`);
    else if (whole) out.push(a >= b ? fmt(b) : `${fmt(a)}–${fmt(b)}`);
    else out.push(i === 0 ? `Up to ${fmt(b)}` : `${fmt(st ? a : edges[i])}–${fmt(b)}`);
  }
  return out;
}

// ---- colors
export const hexRgb = (h) => {
  const m = /^#?([0-9a-f]{6})$/i.exec(h || '');
  if (!m) return [0, 0, 0];
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const toHex = (c) => `#${c.map((x) => Math.round(Math.max(0, Math.min(255, x))).toString(16).padStart(2, '0')).join('')}`;
export const mix = (a, b, t) => {
  const x = hexRgb(a);
  const y = hexRgb(b);
  return toHex(x.map((v, i) => v + (y[i] - v) * t));
};
const lum = (h) => {
  const c = hexRgb(h).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
export const contrastRatio = (a, b) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};
// White or near-black text on a fill: whichever reads better.
export const inkOn = (fill) => (contrastRatio(fill, '#ffffff') >= contrastRatio(fill, '#111111') ? '#ffffff' : '#111111');
// n colors from a ramp (low to high), evenly through it.
export function rampColors(ramp, n) {
  if (n <= 1) return [ramp.at(-1)];
  const out = [];
  for (let i = 0; i < n; i++) {
    const t = (i / (n - 1)) * (ramp.length - 1);
    const j = Math.min(ramp.length - 2, Math.floor(t));
    out.push(mix(ramp[j], ramp[j + 1], t - j));
  }
  return out;
}

// Sequential ramps, low to high. "Light" ramps rise to dark (for light backgrounds);
// "dark" ramps rise to bright (for dark backgrounds): more is always more contrast with the page.
export const RAMPS = {
  ember: { label: 'Ember (yellow to red)', light: ['#fff1c1', '#fed976', '#feb24c', '#fd8d3c', '#f03b20', '#bd0026', '#7a0019'], dark: ['#3b1d10', '#7c2d12', '#b4410f', '#ea580c', '#f97316', '#fbbf24', '#fef08a'] },
  ocean: { label: 'Ocean (blue)', light: ['#cce3fd', '#9dc8f7', '#6aabf1', '#338ced', '#2370cd', '#1757ac', '#0e3d7e'], dark: ['#0f2747', '#143d6e', '#1b5aa0', '#2f7fd8', '#5aa4f0', '#93c5fd', '#dbeafe'] },
  storm: { label: 'Storm (violet)', light: ['#ede9fe', '#d4c8fb', '#b39cf6', '#8f6cea', '#6d44d6', '#5126b0', '#36157a'], dark: ['#1e1440', '#33206b', '#4c2f9e', '#6d44d6', '#9a7df0', '#c4b5fd', '#ede9fe'] },
  magma: { label: 'Magma', light: ['#fcfdbf', '#feca8d', '#fd9668', '#f1605d', '#cd4071', '#9e2f7f', '#721f81', '#440f76'], dark: ['#2a0b4e', '#511672', '#7c2382', '#a8327d', '#d3436e', '#f2645c', '#fd9e6c', '#fdd49e'] },
  viridis: { label: 'Viridis (color-blind safe)', light: ['#fde725', '#a0da39', '#4ac16d', '#1fa187', '#277f8e', '#365c8d', '#46327e', '#440154'], dark: ['#440154', '#46327e', '#365c8d', '#277f8e', '#1fa187', '#4ac16d', '#a0da39', '#fde725'] },
  mono: { label: 'Gray', light: ['#e7e5e4', '#c8c4c1', '#a29d99', '#78716c', '#57534e', '#3a3633', '#1c1917'], dark: ['#262626', '#404040', '#5c5c5c', '#7a7a7a', '#a3a3a3', '#cfcfcf', '#f5f5f5'] },
};
// Two arms and a gray middle (changes: fewer, the same, more).
export const DIVERGING = { light: { low: '#2370cd', mid: '#e7e7e7', high: '#c8102e' }, dark: { low: '#5aa4f0', mid: '#3a3f4a', high: '#f87171' } };
// Categorical slots in a fixed order (never cycled): validated for color-blind separation between neighbors.
export const CATEGORICAL = { light: ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'], dark: ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'] };
export function divergingColor(t, mode = 'dark') {
  // t in -1..1
  const d = DIVERGING[mode];
  return t < 0 ? mix(d.mid, d.low, Math.min(1, -t)) : mix(d.mid, d.high, Math.min(1, t));
}
