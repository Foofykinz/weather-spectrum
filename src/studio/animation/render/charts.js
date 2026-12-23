// Animated chart elements for Animation Corner, drawn into an element's box.
// Sizes are in frame pixels scaled by k (the shape's scale). Pure canvas 2D;
// no layout outside the box (nothing ever spills over other elements).

import { rampCss } from '../ramps.js';

export const FONT = 'Inter, system-ui, -apple-system, "Segoe UI", sans-serif';

function font(c, size, weight = 600, family = FONT) {
  c.font = `${weight} ${Math.max(6, size)}px ${family}`;
}

export function compact(n) {
  if (n == null || !Number.isFinite(n)) return '—';
  const a = Math.abs(n);
  if (a >= 1e9) return `${(n / 1e9).toFixed(a >= 1e10 ? 0 : 1).replace(/\.0$/, '')} billion`;
  if (a >= 1e6) return `${(n / 1e6).toFixed(a >= 1e7 ? 1 : 2).replace(/\.?0+$/, '')} million`;
  return Math.round(n).toLocaleString('en-US');
}

// values: number|null per bar (null = no data: drawn as a hatched stub, never
// as zero). shown: bars revealed so far (fractional: the last one grows).
// opts: { color, accent, muted, labels: [{ at: barIndex, text }], peak: { at, text } | null,
//         peakShownAfter: index, refLine: { value, text } | null, family }
export function paintHistogram(c, box, values, shown, opts, k = 1) {
  const n = values.length;
  if (!n) return;
  const labH = opts.labels?.length ? 22 * k : 0;
  const peakH = opts.peak ? 24 * k : 0;
  const x0 = box.x, y0 = box.y + peakH, w = box.w, h = Math.max(4, box.h - labH - peakH);
  let max = 0;
  for (const v of values) if (v > max) max = v;
  if (opts.refLine?.value > max) max = opts.refLine.value;
  if (!(max > 0)) max = 1;
  const bw = w / n;
  const gap = bw > 4 * k ? Math.min(2 * k, bw * 0.18) : 0;
  c.save();
  // Baseline.
  c.fillStyle = opts.muted || 'rgba(226,232,240,0.22)';
  c.fillRect(x0, y0 + h, w, Math.max(1, k));
  if (opts.refLine) {
    const yy = y0 + h - (opts.refLine.value / max) * h;
    c.strokeStyle = opts.muted || 'rgba(226,232,240,0.3)';
    c.setLineDash([3 * k, 4 * k]);
    c.lineWidth = Math.max(1, k);
    c.beginPath();
    c.moveTo(x0, yy);
    c.lineTo(x0 + w, yy);
    c.stroke();
    c.setLineDash([]);
    font(c, 13 * k, 500, opts.family);
    c.fillStyle = opts.muted || 'rgba(226,232,240,0.55)';
    c.textBaseline = 'bottom';
    c.textAlign = 'left';
    c.fillText(opts.refLine.text, x0, yy - 3 * k);
  }
  const full = Math.floor(shown);
  // The bar the clock is in (the partial one, or the last whole one at a boundary) is the only
  // highlighted bar: one "now", never two.
  const cur = shown > full ? full : full - 1;
  for (let i = 0; i < Math.min(n, Math.ceil(shown)); i++) {
    const v = values[i];
    const f = i < full ? 1 : shown - full;
    const bx = x0 + i * bw + gap / 2;
    if (v == null) {
      // Missing: a short hatched stub at the baseline.
      c.fillStyle = 'rgba(148,163,184,0.35)';
      c.fillRect(bx, y0 + h - 4 * k, Math.max(1, bw - gap), 4 * k);
      continue;
    }
    const bh = (v / max) * h * f;
    c.fillStyle = i === cur ? opts.accent || '#fff2cf' : opts.color || 'rgba(232,121,249,0.85)';
    c.fillRect(bx, y0 + h - bh, Math.max(1, bw - gap), bh);
  }
  // Labels along the base (months, days...).
  if (opts.labels?.length) {
    font(c, 13 * k, 600, opts.family);
    c.fillStyle = opts.muted || 'rgba(226,232,240,0.6)';
    c.textBaseline = 'top';
    c.textAlign = 'center';
    let lastRight = -Infinity;
    for (const l of opts.labels) {
      const cx = x0 + (l.at + 0.5) * bw;
      const tw = c.measureText(l.text).width;
      const left = Math.max(x0, Math.min(x0 + w - tw, cx - tw / 2));
      if (left < lastRight + 6 * k) continue; // never overlap: skip a crowded label
      c.textAlign = 'left';
      c.fillText(l.text, left, y0 + h + 6 * k);
      lastRight = left + tw;
    }
  }
  // Peak marker, once the bar has been reached.
  if (opts.peak && shown > opts.peak.at + 0.999) {
    const px = x0 + (opts.peak.at + 0.5) * bw;
    const v = values[opts.peak.at] || 0;
    const py = y0 + h - (v / max) * h;
    c.strokeStyle = opts.accent || '#fff2cf';
    c.lineWidth = Math.max(1, k);
    c.beginPath();
    c.moveTo(px, py - 2 * k);
    c.lineTo(px, box.y + peakH - 4 * k);
    c.stroke();
    font(c, 14 * k, 700, opts.family);
    c.fillStyle = opts.text || '#f8fafc';
    c.textBaseline = 'bottom';
    const tw = c.measureText(opts.peak.text).width;
    const left = Math.max(x0, Math.min(x0 + w - tw, px - tw / 2));
    c.textAlign = 'left';
    c.fillText(opts.peak.text, left, box.y + peakH - 6 * k);
  }
  c.restore();
}

// A continuous ramp bar with log ticks. ticks: numbers; top: scale top.
export function paintRampLegend(c, box, { ramp, ticks, top, title, family, color, muted, topPlus = true }, k = 1) {
  c.save();
  const titleH = title ? 20 * k : 0;
  if (title) {
    font(c, 14 * k, 600, family);
    c.fillStyle = color || 'rgba(241,245,249,0.92)';
    c.textBaseline = 'top';
    c.textAlign = 'left';
    c.fillText(title, box.x, box.y);
  }
  const barY = box.y + titleH + 4 * k;
  const barH = Math.max(4 * k, Math.min(12 * k, box.h * 0.22));
  const g = c.createLinearGradient(box.x, 0, box.x + box.w, 0);
  for (let i = 0; i <= 16; i++) g.addColorStop(i / 16, rampCss(ramp, i / 16));
  c.fillStyle = g;
  c.fillRect(box.x, barY, box.w, barH);
  font(c, 13 * k, 500, family);
  c.fillStyle = muted || 'rgba(226,232,240,0.7)';
  c.textBaseline = 'top';
  const lm = Math.log(Math.max(2, top));
  let lastRight = -Infinity;
  ticks.forEach((t, i) => {
    const x = box.x + (t <= 1 ? 0 : Math.log(t) / lm) * box.w;
    const label = `${t.toLocaleString('en-US')}${topPlus && i === ticks.length - 1 ? '+' : ''}`;
    const tw = c.measureText(label).width;
    const left = Math.max(box.x, Math.min(box.x + box.w - tw, x - tw / 2));
    if (left < lastRight + 8 * k && i !== ticks.length - 1) return;
    c.textAlign = 'left';
    c.fillText(label, left, barY + barH + 5 * k);
    lastRight = left + tw;
  });
  c.restore();
}

// Horizontal category bars (e.g. EF0..EF5 counts), revealed progressively.
// rows: [{ label, value, color, shown (0..1), highlight }]
export function paintCategoryBars(c, box, rows, { family, color, muted, max: maxIn } = {}, k = 1) {
  if (!rows.length) return;
  c.save();
  const rowH = box.h / rows.length;
  const size = Math.min(18 * k, rowH * 0.55);
  // The label column fits the widest label (EF0 is short, "3 in or larger" is not), within limits.
  font(c, size, 800, family);
  const widest = Math.max(0, ...rows.map((r) => c.measureText(r.label).width));
  const labelW = Math.min(box.w * 0.42, Math.max(Math.min(box.w * 0.24, 92 * k), widest + 12 * k));
  const numW = Math.min(box.w * 0.22, 90 * k);
  const barW = Math.max(0, box.w - labelW - numW);
  const max = maxIn || Math.max(1, ...rows.map((r) => r.value || 0));
  rows.forEach((r, i) => {
    const y = box.y + i * rowH;
    const a = r.shown ?? 1;
    c.globalAlpha = 0.35 + 0.65 * Math.min(1, a * 1.5);
    font(c, size, 800, family);
    c.textBaseline = 'middle';
    c.textAlign = 'left';
    c.fillStyle = r.highlight ? r.color : color || '#f1f5f9';
    c.fillText(r.label, box.x, y + rowH / 2);
    const bh = Math.max(3 * k, rowH * 0.46);
    c.fillStyle = 'rgba(148,163,184,0.16)';
    c.fillRect(box.x + labelW, y + (rowH - bh) / 2, barW, bh);
    c.fillStyle = r.color;
    c.fillRect(box.x + labelW, y + (rowH - bh) / 2, (barW * Math.min(1, a) * (r.value || 0)) / max, bh);
    font(c, size, 700, family);
    c.textAlign = 'right';
    c.fillStyle = muted || 'rgba(226,232,240,0.85)';
    c.fillText(r.value == null ? '—' : Math.round((r.value || 0) * Math.min(1, a)).toLocaleString('en-US'), box.x + box.w, y + rowH / 2);
  });
  c.restore();
}
