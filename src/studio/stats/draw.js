// Draws statistics elements: charts, statistical maps, data cards and a
// statistical map's legend. Called by the composition renderer (render.js)
// for the preview and every file alike.
//
//   drawStatElement(ctx, el, box, state, env)
//     state: { status: 'ready' | 'loading' | 'unavailable', result, why, second? (scatter: the y values) }
//     env: { k (shape scale), sk (frame scale), fontFamily(id), mode ('preview' | 'export'),
//            reveal (0..1: how far an entrance has drawn the data; 1 when still), geo: { states, counties } | null,
//            details(ref) -> { place, date } | null (a record's where and when, once loaded) }
//
// Rules (from the data-visualization method): bars start at zero and are never
// cut off; one value axis; sequential colors run one way (more = stronger);
// categorical colors in a fixed order; text in text colors, never series colors;
// missing, unknown and zero are drawn differently and said in the legend.

import { niceTicks, compact, classOf, quantileBreaks, equalBreaks, naturalBreaks, roundBreaks, classLabels, RAMPS, CATEGORICAL, rampColors, mix, inkOn, hexRgb } from './chartmath.js';
import { projectRings, toPath, labelSpots, MAP_EXTENT, insetBoxes, partOf, ringsBox, project } from './geo.js';
import { combinedLabel, ratingLabel, unitLabel } from './catalog.js';
import { unknownText } from './query.js';
import { tallyWords } from './countyKinds.js';

const FALLBACK = 'Inter, system-ui, -apple-system, "Segoe UI", sans-serif';
const fam = (env, id) => env.fontFamily?.(id) || FALLBACK;
const clamp01 = (x) => Math.max(0, Math.min(1, x));
const easeOut = (f) => 1 - (1 - f) ** 3;
const rgba = (hex, a) => {
  if (!hex || hex[0] !== '#') return hex;
  const [r, g, b] = hexRgb(hex);
  return `rgba(${r},${g},${b},${a})`;
};
function setFont(ctx, env, id, weight, px, tracking = 0) {
  ctx.font = `${weight} ${Math.max(1, Math.round(px))}px ${fam(env, id)}`;
  if ('letterSpacing' in ctx) ctx.letterSpacing = `${tracking}px`;
}
const casing = (t, c) => (c === 'upper' ? String(t).toUpperCase() : String(t));
// Text that fits a width: shrunk (to 60%), then cut with an ellipsis as a last resort.
function fitText(ctx, env, text, maxW, id, weight, px, tracking = 0) {
  let size = px;
  setFont(ctx, env, id, weight, size, tracking);
  while (ctx.measureText(text).width > maxW && size > px * 0.6) {
    size *= 0.93;
    setFont(ctx, env, id, weight, size, tracking);
  }
  if (ctx.measureText(text).width <= maxW) return { text, size };
  let t = text;
  while (t.length > 1 && ctx.measureText(`${t}…`).width > maxW) t = t.slice(0, -1);
  return { text: `${t}…`, size };
}

// ---- the panel behind an element (fill, outline, shadow, accent bar or rule)
function panel(ctx, b, st, k, sk) {
  const r = Math.min((st.radius ?? 0) * k, b.w / 2, b.h / 2);
  if (st.fill && st.fill !== 'transparent') {
    ctx.save();
    if (st.shadow) {
      ctx.shadowColor = 'rgba(0,0,0,0.45)';
      ctx.shadowBlur = 28 * sk;
      ctx.shadowOffsetY = 10 * sk;
    }
    ctx.beginPath();
    ctx.roundRect(b.x, b.y, b.w, b.h, r);
    ctx.fillStyle = st.fill;
    ctx.fill();
    ctx.restore();
  }
  if (st.stroke && st.strokeW) {
    ctx.beginPath();
    ctx.roundRect(b.x, b.y, b.w, b.h, r);
    ctx.strokeStyle = st.stroke;
    ctx.lineWidth = st.strokeW * k;
    ctx.stroke();
  }
  if (st.accentBar) {
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(b.x, b.y, b.w, b.h, r);
    ctx.clip();
    const g = ctx.createLinearGradient(b.x, 0, b.x + b.w, 0);
    g.addColorStop(0, st.accent || '#ff7a18');
    g.addColorStop(1, st.accent2 || st.accent || '#ffc93c');
    ctx.fillStyle = g;
    ctx.fillRect(b.x, b.y, b.w, 6 * k);
    ctx.restore();
  }
  if (st.rule) {
    ctx.fillStyle = st.color || '#111';
    ctx.fillRect(b.x, b.y, b.w, 3 * k);
  }
}

// Title and second line inside an element (when it has them) -> the box left below.
function heading(ctx, el, b, st, env, k) {
  let y = b.y;
  const pad = (st.padding ?? 36) * k;
  const inner = b.w - pad * 2;
  if (el.title) {
    const px = (st.titleSize || 44) * k;
    const f = fitText(ctx, env, casing(el.title, st.titleCase), inner, st.titleFont || st.font, st.titleWeight || 800, px, (st.tracking || 0) * k);
    ctx.fillStyle = st.color || '#fff';
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    ctx.fillText(f.text, b.x + pad, y + pad);
    y += pad + f.size * 1.12;
  }
  if (el.subtitle) {
    const px = (st.subSize || 26) * k;
    const f = fitText(ctx, env, el.subtitle, inner, st.font, 500, px);
    ctx.fillStyle = st.sub || 'rgba(255,255,255,0.7)';
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    ctx.fillText(f.text, b.x + pad, y + (el.title ? 8 * k : pad));
    y += (el.title ? 8 * k : pad) + f.size * 1.2;
  }
  if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
  const top = el.title || el.subtitle ? y + 18 * k : b.y + pad;
  return { x: b.x + pad, y: top, w: inner, h: b.y + b.h - pad - top };
}

// A small line at the bottom: the element's note (its limits, in short), when on.
function footnote(ctx, el, area, st, env, k, text) {
  if (!text) return area;
  const px = (st.noteSize || 18) * k;
  const f = fitText(ctx, env, text, area.w, st.font, 500, px);
  ctx.fillStyle = st.faint || st.sub || 'rgba(255,255,255,0.6)';
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.fillText(f.text, area.x, area.y + area.h);
  return { ...area, h: area.h - f.size * 1.6 };
}

// What an element says while its data isn't ready (the preview only: such a piece can't be saved).
function waiting(ctx, b, state, st, env, k) {
  if (env.mode !== 'preview') return;
  ctx.save();
  ctx.setLineDash([10 * k, 8 * k]);
  ctx.strokeStyle = rgba(st.color || '#ffffff', 0.35);
  ctx.lineWidth = 2 * k;
  ctx.strokeRect(b.x, b.y, b.w, b.h);
  ctx.setLineDash([]);
  const msg = state.status === 'loading' ? 'Loading the records…' : `Unavailable: ${state.why || ''}`;
  const f = fitText(ctx, env, msg, b.w - 40 * k, st.font, 600, 26 * k);
  ctx.fillStyle = state.status === 'loading' ? rgba(st.color || '#ffffff', 0.75) : '#fbbf24';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(f.text, b.x + b.w / 2, b.y + b.h / 2);
  ctx.restore();
}

// Short notes that travel with a value (the element's footnote, when "auto").
export function shortNote(result) {
  if (!result?.provenance) return '';
  // A county source (county.js): its time frame, and preliminary when it is.
  if (result.source) return [result.provenance.when, result.provenance.status === 'preliminary' ? 'Preliminary' : result.provenance.status === 'yours' ? 'Your own values' : ''].filter(Boolean).join(' · ');
  const q = result.q;
  const out = [];
  const lim = result.provenance.limitations.join(' ');
  if (q.hazard !== 'tornado') out.push('Reports, not storms');
  const ratings = q.hazard === 'tornado' && (q.measure === 'max' || q.group === 'class' || q.split === 'class' || q.min != null || q.max != null);
  if (ratings && /not equivalent/.test(lim)) out.push('F scale before Feb. 2007, EF after');
  if (q.hazard === 'tornado' && q.group === 'state') out.push('A tornado counts in each state it touched');
  if (result.provenance.status === 'preliminary') out.push('Preliminary');
  const when = result.provenance.when;
  return [when, ...out].filter(Boolean).join(' · ');
}

// ---- series colors
function seriesColor(st, i) {
  if (i === 0) return st.accent || '#ff7a18';
  const cat = CATEGORICAL[st.mode === 'light' ? 'light' : 'dark'];
  return cat[i % cat.length];
}
function barPaint(ctx, st, color, x0, y0, x1, y1) {
  if (st.barFill !== 'gradient') return color;
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  g.addColorStop(0, color);
  g.addColorStop(1, st.accent2 && color === st.accent ? st.accent2 : mix(color, '#ffffff', 0.35));
  return g;
}
function glowOn(ctx, st, color, k) {
  if (!st.glow) return;
  ctx.shadowColor = rgba(color, Math.min(0.9, st.glow));
  ctx.shadowBlur = 22 * k * st.glow;
}
// A bar with a rounded data end and a square baseline.
function bar(ctx, x, y, w, h, r, horizontal) {
  ctx.beginPath();
  if (horizontal) ctx.roundRect(x, y, w, h, [0, r, r, 0]);
  else ctx.roundRect(x, y, w, h, [r, r, 0, 0]);
  ctx.fill();
}

// ---- charts
const CHART_KINDS = ['column', 'bar', 'line', 'area', 'stacked', 'pie', 'donut', 'histogram', 'scatter', 'yoy'];
export { CHART_KINDS };
// Can this result be drawn as this kind? -> null or why not.
export function chartProblem(kind, result) {
  if (!result || result.error) return null;
  const q = result.q;
  if ((kind === 'pie' || kind === 'donut') && result.measure.id !== 'count' && result.measure.id !== 'fat' && result.measure.id !== 'inj' && result.measure.id !== 'len')
    return 'A pie shows parts of a whole: choose a total (not a strongest, largest or average).';
  if ((kind === 'pie' || kind === 'donut') && q.hazard === 'tornado' && (q.group === 'state' || q.group === 'county'))
    return "A pie can't show tornadoes by state: a tornado that crossed states counts in each, so the slices would add up to more than the whole.";
  if ((kind === 'pie' || kind === 'donut') && q.group === 'year') return 'A pie of years hides the trend: use columns or a line.';
  if (kind === 'stacked' && !result.rows.some((r) => r.parts)) return 'Stacked bars need a total split by intensity or size (Split: by class).';
  if (kind === 'yoy' && !result.rows.some((r) => r.compare)) return 'This year against another needs a comparison (Compare with: the period before).';
  if (kind === 'histogram' && q.group !== 'class') return 'A histogram shows how many fall in each class: group by intensity or size.';
  if (kind === 'scatter' && (q.group === 'class' || q.group === 'none')) return 'A scatter plot needs groups (states, counties, months or years).';
  if ((kind === 'line' || kind === 'area') && q.group !== 'month' && q.group !== 'year') return 'Lines are for change through time: group by month or year.';
  return null;
}

// The rows a chart draws (ordered as the query says; no-data rows left out).
const plotted = (result) => result.rows.filter((r) => r.status !== 'nodata');
const shortLabel = (r, q, many) => (q.group === 'state' && many ? r.key : q.group === 'month' ? String(r.label).slice(0, 3) : q.group === 'county' && many ? String(r.label).split(',')[0] : r.label);
const valueText = (r, q) => r.text;
// Axis tick text for a value in the result's units.
function tickText(v, result) {
  if (result.measure.what === 'rating') return v >= 0 ? (result.q.scale === 'F' ? `F${v}` : result.q.scale === 'EF' ? `EF${v}` : `(E)F${v}`) : '';
  return compact(v);
}

function drawChart(ctx, el, b, state, env) {
  const st = el.style || {};
  const { k, sk } = env;
  const c = el.chart || {};
  const kind = c.kind || 'column';
  panel(ctx, b, st, k, sk);
  let area = heading(ctx, el, b, st, env, k);
  if (state.status !== 'ready') return waiting(ctx, area, state, st, env, k);
  const result = state.result;
  const note = el.note === 'off' ? '' : el.note && el.note !== 'auto' ? el.note : shortNote(result);
  area = footnote(ctx, el, area, st, env, k, note);
  const why = chartProblem(kind, result);
  if (why) return waiting(ctx, area, { status: 'unavailable', why }, st, env, k);
  const reveal = env.reveal ?? 1;
  ctx.save();
  if (kind === 'pie' || kind === 'donut') drawPie(ctx, el, area, result, st, env, reveal, kind === 'donut');
  else if (kind === 'bar') drawBars(ctx, el, area, result, st, env, reveal);
  else if (kind === 'scatter') drawScatter(ctx, el, area, result, state.second, st, env, reveal);
  else drawColumns(ctx, el, area, result, st, env, reveal, kind);
  ctx.restore();
  if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
}

// Legend chips in one row: [{ label, color, kind: 'box' | 'line' }]. -> height used.
function legendRow(ctx, items, x, y, w, st, env, k, align = 'left') {
  const px = (st.legendSize || 22) * k;
  setFont(ctx, env, st.font, 600, px);
  const sw = px * 0.9;
  const gap = px * 1.2;
  const widths = items.map((it) => sw + px * 0.45 + ctx.measureText(it.label).width);
  let total = widths.reduce((s, x0) => s + x0, 0) + gap * (items.length - 1);
  let cx = align === 'right' ? x + w - total : x;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  items.forEach((it, i) => {
    ctx.fillStyle = it.color;
    if (it.kind === 'line') ctx.fillRect(cx, y + px / 2 - 2 * k, sw, 4 * k);
    else if (it.hatch) hatchRect(ctx, cx, y + px / 2 - sw / 2, sw, sw, it.color, it.base || 'transparent', k);
    else {
      ctx.beginPath();
      ctx.roundRect(cx, y + px / 2 - sw / 2, sw, sw, 3 * k);
      ctx.fill();
    }
    ctx.fillStyle = st.sub || st.color;
    ctx.fillText(it.label, cx + sw + px * 0.45, y + px / 2);
    cx += widths[i] + gap;
  });
  total = px * 1.6;
  return total;
}
function hatchRect(ctx, x, y, w, h, color, base, k) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  if (base && base !== 'transparent') {
    ctx.fillStyle = base;
    ctx.fillRect(x, y, w, h);
  }
  ctx.strokeStyle = color;
  ctx.lineWidth = 2 * k;
  for (let d = -h; d < w + h; d += 7 * k) {
    ctx.beginPath();
    ctx.moveTo(x + d, y + h);
    ctx.lineTo(x + d + h, y);
    ctx.stroke();
  }
  ctx.restore();
}

// Vertical: columns, stacked columns, histogram, lines, areas, this-year-vs-another.
function drawColumns(ctx, el, a, result, st, env, reveal, kind) {
  const { k } = env;
  const q = result.q;
  const c = el.chart || {};
  const rows = plotted(result);
  if (!rows.length) return;
  const many = rows.length > 12;
  const tickPx = (st.axisSize || 20) * k;
  const labelPx = (st.labelSize || (many ? 18 : 22)) * k;
  const valPx = (st.valueSize || 22) * k;
  const twoSeries = kind === 'yoy';
  const stacked = kind === 'stacked';
  // Legend (two or more series).
  let top = a.y;
  const legendItems = twoSeries
    ? [
        { label: periodName(result, false), color: st.accent || '#ff7a18' },
        { label: rows.find((r) => r.compare)?.compare?.label || 'Before', color: st.mode === 'light' ? '#9ca3af' : '#64748b' },
      ]
    : stacked
      ? (rows[0].parts || []).map((p, i, arr) => ({ label: p.label, color: partColor(st, i, arr.length, p), hatch: p.unknown, base: st.mode === 'light' ? '#e5e7eb' : '#334155' }))
      : [];
  if (legendItems.length && c.legend !== false) top += legendRow(ctx, legendItems, a.x, top, a.w, st, env, k, 'left') + 6 * k;
  // Value scale from zero.
  const vals = rows.map((r) => (stacked ? (r.parts || []).reduce((s, p) => s + p.value, 0) : r.unitValue ?? 0));
  if (twoSeries) for (const r of rows) vals.push(r.compare?.value ?? 0);
  const rating = result.measure.what === 'rating';
  const vmax = rating ? 5 : Math.max(1e-9, ...vals);
  const unit = result.measure.unit;
  const axisTitle = c.axisTitle !== false && (unit || c.yTitle) ? c.yTitle || `${result.measure.label} (${unit})` : c.yTitle || '';
  const bottomH = labelPx * (many && q.group !== 'state' ? 2.4 : 1.8);
  const plotY = top + valPx * 1.6 + (axisTitle ? tickPx * 1.4 : 0);
  // As many ticks as the height holds without their labels touching (at most five lines).
  const room = Math.max(1, Math.min(4, Math.floor((a.y + a.h - bottomH - plotY) / (tickPx * 2.2))));
  const t = rating ? { min: 0, max: 5, ticks: room >= 4 ? [0, 1, 2, 3, 4, 5] : [0, 5] } : niceTicks(vmax, room);
  // Axis label column width.
  setFont(ctx, env, st.font, 500, tickPx);
  const axisW = c.grid === false ? 0 : Math.max(...t.ticks.map((v) => ctx.measureText(tickText(v, result)).width)) + 14 * k;
  const plot = { x: a.x + axisW, y: plotY, w: a.w - axisW, h: 0 };
  plot.h = a.y + a.h - bottomH - plot.y;
  if (plot.h < 40 * k || plot.w < 40 * k) return;
  const yOf = (v) => plot.y + plot.h - ((v - t.min) / (t.max - t.min)) * plot.h;
  // Grid and ticks (recessive), the axis title above them.
  if (axisTitle) {
    setFont(ctx, env, st.font, 600, tickPx);
    ctx.fillStyle = st.faint || st.sub;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'bottom';
    ctx.fillText(axisTitle, a.x, plot.y - valPx * 1.2);
  }
  if (c.grid !== false) {
    setFont(ctx, env, st.font, 500, tickPx);
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    for (const v of t.ticks) {
      const y = Math.round(yOf(v)) + 0.5;
      ctx.fillStyle = st.grid || 'rgba(255,255,255,0.12)';
      ctx.fillRect(plot.x, y, plot.w, Math.max(1, 1 * k));
      ctx.fillStyle = st.faint || st.sub;
      ctx.fillText(tickText(v, result), plot.x - 12 * k, y);
    }
  }
  const n = rows.length;
  const slot = plot.w / n;
  const isLine = kind === 'line' || kind === 'area';
  const thick = Math.min(slot * (twoSeries ? 0.78 : kind === 'histogram' ? 0.94 : 0.64), (st.barMax || (twoSeries ? 90 : 120)) * k);
  const r = Math.min((st.barRadius ?? 8) * k, thick / 2);
  const hl = c.highlight;
  // Data.
  if (isLine) drawLine(ctx, rows, plot, yOf, slot, st, env, reveal, kind === 'area', result);
  else
    rows.forEach((row, i) => {
      const grow = easeOut(clamp01(reveal * 1.4 - (i / n) * 0.4));
      const cx = plot.x + slot * (i + 0.5);
      if (twoSeries) {
        const w2 = thick / 2 - 2 * k;
        const prev = row.compare?.value ?? 0;
        const muted = st.mode === 'light' ? '#9ca3af' : '#64748b';
        ctx.fillStyle = muted;
        const hp = (yOf(t.min) - yOf(prev)) * grow;
        if (hp > 0) bar(ctx, cx + 2 * k, yOf(t.min) - hp, w2, hp, Math.min(r, w2 / 2));
        const v = row.unitValue ?? 0;
        const h = (yOf(t.min) - yOf(v)) * grow;
        ctx.save();
        glowOn(ctx, st, st.accent, k);
        ctx.fillStyle = barPaint(ctx, st, st.accent || '#ff7a18', 0, yOf(t.min), 0, yOf(t.min) - h);
        if (h > 0) bar(ctx, cx - w2 - 2 * k, yOf(t.min) - h, w2, h, Math.min(r, w2 / 2));
        ctx.restore();
        if (row.partial) hatchRect(ctx, cx - thick / 2, plot.y, thick, plot.h, rgba(st.faint || '#888', 0.4), 'transparent', k);
        return;
      }
      if (stacked) {
        let y = yOf(t.min);
        (row.parts || []).forEach((p, j, arr) => {
          const h = (yOf(t.min) - yOf(p.value)) * grow;
          if (h <= 0) return;
          const color = partColor(st, j, arr.length, p);
          const last = j === arr.length - 1 || arr.slice(j + 1).every((x) => !x.value);
          if (p.unknown) hatchRect(ctx, cx - thick / 2, y - h, thick, h - (j ? 2 * k : 0), color, st.mode === 'light' ? '#e5e7eb' : '#334155', k);
          else {
            ctx.fillStyle = color;
            bar(ctx, cx - thick / 2, y - h, thick, h - (j ? 2 * k : 0), last ? r : 0); // a 2px surface gap between segments
          }
          y -= h;
        });
        return;
      }
      const v = row.unitValue ?? 0;
      const h = (yOf(t.min) - yOf(v)) * grow;
      const color = hl != null && String(hl) !== String(row.key) ? (st.mode === 'light' ? '#c4c4c4' : '#3a4560') : st.accent || '#ff7a18';
      ctx.save();
      if (hl == null || String(hl) === String(row.key)) glowOn(ctx, st, color, k);
      ctx.fillStyle = barPaint(ctx, st, color, 0, yOf(t.min), 0, yOf(t.min) - h);
      if (h > 0.5) bar(ctx, cx - thick / 2, yOf(t.min) - h, thick, h, r);
      ctx.restore();
      if (row.status === 'unknown') {
        setFont(ctx, env, st.font, 600, labelPx * 0.8);
        ctx.fillStyle = st.faint || st.sub;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillText('?', cx, yOf(t.min) - 4 * k);
      }
    });
  // Value labels: selective (the largest, the highlighted, or all when few and they fit).
  const labels = c.labels || 'auto';
  if (labels !== 'none' && !isLine) {
    const best = rows.reduce((bi, r0, i) => ((r0.unitValue ?? -1) > (rows[bi].unitValue ?? -1) ? i : bi), 0);
    setFont(ctx, env, st.font, 800, valPx);
    const fits = rows.every((r0) => ctx.measureText(stacked ? compact(sumParts(r0)) : valueText(r0, q)).width < slot * 0.98);
    rows.forEach((row, i) => {
      const show = labels === 'all' ? fits || i % 2 === 0 : labels === 'top' ? i === best : (fits && n <= 16) || i === best || String(hl) === String(row.key);
      if (!show || row.status === 'zero' || row.status === 'unknown') return;
      const v = stacked ? sumParts(row) : row.unitValue ?? 0;
      const y = yOf(v) * reveal + yOf(t.min) * (1 - reveal);
      ctx.fillStyle = st.color || '#fff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      const cx = plot.x + slot * (i + 0.5) - (twoSeries ? thick / 4 : 0);
      ctx.globalAlpha = clamp01(reveal * 2 - 1);
      ctx.fillText(stacked ? compact(v) : valueText(row, q), cx, y - 6 * k);
      ctx.globalAlpha = 1;
    });
  }
  // Category labels.
  setFont(ctx, env, st.font, 600, labelPx);
  ctx.fillStyle = st.sub || st.color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  const every = Math.max(1, Math.ceil((n * (ctx.measureText('0000').width + 8 * k)) / plot.w));
  rows.forEach((row, i) => {
    if (q.group === 'year' && i % every && i !== n - 1) return;
    const f = fitText(ctx, env, String(shortLabel(row, q, many)), slot * (q.group === 'year' ? every : 1) - 4 * k, st.font, 600, labelPx);
    ctx.fillText(f.text, plot.x + slot * (i + 0.5), plot.y + plot.h + 10 * k);
  });
  // Baseline.
  ctx.fillStyle = st.color || '#fff';
  ctx.globalAlpha = 0.5;
  ctx.fillRect(plot.x, Math.round(yOf(t.min)), plot.w, Math.max(1, 1.5 * k));
  ctx.globalAlpha = 1;
  // An annotation on one bar or point: a short line of your words above it.
  if (c.annotate?.key != null && c.annotate.text) {
    const i = rows.findIndex((r0) => String(r0.key) === String(c.annotate.key));
    if (i >= 0) {
      const v = stacked ? sumParts(rows[i]) : rows[i].unitValue ?? 0;
      annotate(ctx, plot.x + slot * (i + 0.5), yOf(v) - valPx * 1.6, c.annotate.text, plot, st, env, k);
    }
  }
}
// The color under the marks (for the gaps between slices and the rings round points): the panel's when it's opaque, else the page's.
const surfaceOf = (st) => (st.fill && /^#|rgb\(/.test(st.fill) ? st.fill : st.fill && /rgba\([^)]*,\s*(0\.[89]|1)\d*\)$/.test(st.fill) ? st.fill : st.surface || (st.mode === 'light' ? '#ffffff' : '#0b1220'));
// A share in whole percent; a small share that isn't zero says "<1%", never "0%".
const pctText = (v, total) => {
  const p = (v / total) * 100;
  return v > 0 && p < 1 ? '<1%' : `${Math.round(p)}%`;
};
const sumParts = (r) => (r.parts || []).reduce((s, p) => s + p.value, 0);
function partColor(st, j, n, p) {
  if (p.unknown) return st.mode === 'light' ? '#8a8a8a' : '#94a3b8';
  const ramp = RAMPS[st.ramp || 'ember'][st.mode === 'light' ? 'light' : 'dark'];
  // Ordered classes: one ramp, weakest to strongest, the same color for a class wherever it's drawn
  // (ratings by their number). The steps nearest the page are skipped so every segment holds against it.
  const sub = st.mode === 'light' ? ramp.slice(1) : ramp.slice(2);
  const mag = p.mag ?? (/^E?F(\d)$/.exec(p.key || '') ? +/(\d)$/.exec(p.key)[1] : null);
  if (mag != null && mag >= 0) return rampColors(sub, 6)[mag];
  return rampColors(sub, Math.max(2, n))[Math.min(j, n - 1)];
}
function periodName(result) {
  const w = result.provenance.when || '';
  return w.length > 24 ? w.slice(0, 24) : w;
}
function annotate(ctx, x, y, text, plot, st, env, k) {
  const px = (st.labelSize || 22) * k;
  setFont(ctx, env, st.font, 700, px);
  const w = ctx.measureText(text).width + 24 * k;
  const bx = Math.max(plot.x, Math.min(plot.x + plot.w - w, x - w / 2));
  const by = Math.max(plot.y - px * 1.2, y - px * 1.9);
  ctx.fillStyle = st.mode === 'light' ? '#111111' : '#ffffff';
  ctx.beginPath();
  ctx.roundRect(bx, by, w, px * 1.6, 8 * k);
  ctx.fill();
  ctx.fillStyle = st.mode === 'light' ? '#ffffff' : '#111111';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, bx + 12 * k, by + px * 0.8);
}

function drawLine(ctx, rows, plot, yOf, slot, st, env, reveal, area, result) {
  const { k } = env;
  const pts = rows.map((r, i) => [plot.x + slot * (i + 0.5), yOf(r.unitValue ?? 0), r]);
  const upto = Math.max(1, reveal * (pts.length - 1));
  const cut = (i) => i <= upto;
  const path = new Path2D();
  let last = pts[0];
  pts.forEach((p, i) => {
    if (i === 0) path.moveTo(p[0], p[1]);
    else if (cut(i)) {
      path.lineTo(p[0], p[1]);
      last = p;
    } else if (i - 1 < upto) {
      const f = upto - (i - 1);
      const q0 = pts[i - 1];
      last = [q0[0] + (p[0] - q0[0]) * f, q0[1] + (p[1] - q0[1]) * f, null];
      path.lineTo(last[0], last[1]);
    }
  });
  const color = st.accent || '#ff7a18';
  if (area) {
    const fillP = new Path2D(path);
    fillP.lineTo(last[0], plot.y + plot.h);
    fillP.lineTo(pts[0][0], plot.y + plot.h);
    fillP.closePath();
    const g = ctx.createLinearGradient(0, plot.y, 0, plot.y + plot.h);
    g.addColorStop(0, rgba(color, st.barFill === 'gradient' ? 0.45 : 0.16));
    g.addColorStop(1, rgba(color, 0.02));
    ctx.fillStyle = g;
    ctx.fill(fillP);
  }
  ctx.save();
  glowOn(ctx, st, color, k);
  ctx.strokeStyle = color;
  ctx.lineWidth = (st.lineW || 5) * k;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.stroke(path);
  ctx.restore();
  // End dot and the latest value (a surface ring keeps it clear of the line).
  if (last) {
    ctx.beginPath();
    ctx.arc(last[0], last[1], 8 * k, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.lineWidth = 3 * k;
    ctx.strokeStyle = surfaceOf(st);
    ctx.stroke();
    const lastRow = rows[Math.min(rows.length - 1, Math.floor(upto))];
    if (reveal >= 1 && lastRow) {
      setFont(ctx, env, st.font, 800, (st.valueSize || 22) * k);
      ctx.fillStyle = st.color || '#fff';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'bottom';
      ctx.fillText(lastRow.text, last[0], last[1] - 14 * k);
    }
  }
  // The highest point, labeled.
  const best = rows.reduce((bi, r, i) => ((r.unitValue ?? -1) > (rows[bi].unitValue ?? -1) ? i : bi), 0);
  if (reveal >= 1 && best !== rows.length - 1) {
    const p = pts[best];
    ctx.beginPath();
    ctx.arc(p[0], p[1], 6 * k, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    setFont(ctx, env, st.font, 700, (st.valueSize || 22) * 0.9 * k);
    ctx.fillStyle = st.color || '#fff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillText(rows[best].text, p[0], p[1] - 12 * k);
  }
}

// Horizontal bars (a ranking): names on the left, values at the tips.
function drawBars(ctx, el, a, result, st, env, reveal) {
  const { k } = env;
  const q = result.q;
  const c = el.chart || {};
  const rows = plotted(result).filter((r) => r.status !== 'zero' || q.group === 'month');
  if (!rows.length) return;
  const n = rows.length;
  const rowH = a.h / n;
  const px = Math.min((st.labelSize || 26) * k, rowH * 0.5);
  setFont(ctx, env, st.font, 700, px);
  const nameW = Math.min(a.w * 0.38, Math.max(...rows.map((r) => ctx.measureText(String(r.label)).width)) + 18 * k);
  setFont(ctx, env, st.font, 800, px);
  const valW = Math.max(...rows.map((r) => ctx.measureText(r.text).width)) + 16 * k;
  const plot = { x: a.x + nameW, y: a.y, w: a.w - nameW - valW, h: a.h };
  const rating = result.measure.what === 'rating';
  const vmax = rating ? 5 : Math.max(1e-9, ...rows.map((r) => r.unitValue ?? 0));
  const thick = Math.min(rowH * 0.62, (st.barMax || 56) * k);
  const r = Math.min((st.barRadius ?? 8) * k, thick / 2);
  rows.forEach((row, i) => {
    const grow = easeOut(clamp01(reveal * 1.4 - (i / n) * 0.4));
    const cy = a.y + rowH * (i + 0.5);
    const v = rating ? (row.unitValue ?? -1) + 1 : row.unitValue ?? 0;
    const w = Math.max(0, (v / (rating ? 6 : vmax)) * plot.w * grow);
    // Track
    ctx.fillStyle = st.mode === 'light' ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.06)';
    ctx.beginPath();
    ctx.roundRect(plot.x, cy - thick / 2, plot.w, thick, r);
    ctx.fill();
    const hl = c.highlight;
    const color = hl != null && String(hl) !== String(row.key) ? (st.mode === 'light' ? '#bdbdbd' : '#3a4560') : st.accent || '#ff7a18';
    ctx.save();
    glowOn(ctx, st, color, k);
    ctx.fillStyle = barPaint(ctx, st, color, plot.x, 0, plot.x + w, 0);
    if (w > 0.5) bar(ctx, plot.x, cy - thick / 2, w, thick, r, true);
    ctx.restore();
    setFont(ctx, env, st.font, 700, px);
    ctx.fillStyle = st.color || '#fff';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    const f = fitText(ctx, env, String(row.label), nameW - 18 * k, st.font, 700, px);
    ctx.fillText(f.text, plot.x - 18 * k, cy);
    setFont(ctx, env, st.font, 800, px);
    ctx.textAlign = 'left';
    ctx.globalAlpha = clamp01(reveal * 2 - 1);
    ctx.fillText(row.text, plot.x + w + 12 * k, cy);
    ctx.globalAlpha = 1;
  });
}

// Pie and doughnut: parts of a whole, largest first; past six, the rest fold into "Other".
function drawPie(ctx, el, a, result, st, env, reveal, donut) {
  const { k } = env;
  let rows = plotted(result).filter((r) => (r.value || 0) > 0);
  if (!rows.length) return;
  const total = rows.reduce((s, r) => s + r.value, 0);
  if (result.q.group !== 'class' && result.q.group !== 'month') rows = rows.slice().sort((x, y) => y.value - x.value);
  // Unrated or unknown last, as in the breakdown card: the scale reads in order from the top.
  else rows = rows.slice().sort((x, y) => (x.unknown ? 1 : 0) - (y.unknown ? 1 : 0));
  // Unrated in one slice (both scales' unknowns together).
  const unk = rows.filter((r) => r.unknown);
  if (unk.length > 1) rows = [...rows.filter((r) => !r.unknown), { key: 'unk', label: 'Not rated', value: unk.reduce((s, r) => s + r.value, 0), unknown: true }];
  // Past six, the rest fold into "Other" -- never for an ordered scale (an EF5 must keep its own slice).
  if (rows.length > 6 && result.q.group !== 'class' && result.q.group !== 'month') {
    const rest = rows.slice(5);
    rows = [...rows.slice(0, 5), { key: 'other', label: `Other (${rest.length})`, value: rest.reduce((s, r) => s + r.value, 0) }];
  }
  const legendW = a.w > a.h * 1.15 ? a.w * 0.42 : 0;
  const lpx0 = (st.legendSize || 26) * k;
  const legendH = legendW ? 0 : Math.ceil(rows.length / 2) * lpx0 * 1.8 + 30 * k;
  const cx = a.x + (a.w - legendW) / 2;
  const R = Math.min(a.w - legendW, a.h - legendH) / 2 - 6 * k;
  const cy = legendW ? a.y + a.h / 2 : a.y + (a.h - legendH) / 2;
  const surface = surfaceOf(st);
  const ordered = result.q.group === 'class';
  let ang = -Math.PI / 2;
  const sweep = Math.PI * 2 * easeOut(reveal);
  rows.forEach((r, i) => {
    const da = (r.value / total) * sweep;
    const color = ordered ? partColor(st, i, rows.length, r) : seriesColor(st, i);
    ctx.beginPath();
    if (donut) {
      // A ring segment (not a wedge under a filled hole: a see-through page would show the wedges).
      ctx.arc(cx, cy, R, ang, ang + da);
      ctx.arc(cx, cy, R * 0.56, ang + da, ang, true);
    } else {
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, R, ang, ang + da);
    }
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    ctx.lineWidth = 3 * k;
    ctx.strokeStyle = surface; // the gap between slices
    ctx.stroke();
    // Percent inside a slice when it fits.
    if (reveal >= 1 && da > 0.32) {
      const mid = ang + da / 2;
      const rr = donut ? R * 0.78 : R * 0.64;
      setFont(ctx, env, st.font, 800, (st.valueSize || 26) * k);
      ctx.fillStyle = inkOn(color);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(pctText(r.value, total), cx + Math.cos(mid) * rr, cy + Math.sin(mid) * rr);
    }
    ang += da;
  });
  if (donut) {
    setFont(ctx, env, st.titleFont || st.font, st.titleWeight || 800, R * 0.32);
    ctx.fillStyle = st.color || '#fff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(compact(Math.round(total * reveal)), cx, cy - R * 0.06);
    setFont(ctx, env, st.font, 600, R * 0.1);
    ctx.fillStyle = st.sub || st.color;
    ctx.fillText('in all', cx, cy + R * 0.2);
  }
  // Legend: every slice named (identity is never color alone), with its count.
  const px = Math.min(lpx0, legendW ? a.h / (rows.length * 1.9) : lpx0);
  const lx = legendW ? a.x + a.w - legendW + 16 * k : a.x;
  let ly = legendW ? cy - (rows.length * px * 1.8) / 2 : cy + R + 24 * k;
  const colW = legendW ? legendW - 16 * k : a.w / 2;
  rows.forEach((r, i) => {
    const color = ordered ? partColor(st, i, rows.length, r) : seriesColor(st, i);
    const x = legendW ? lx : lx + (i % 2) * colW;
    if (!legendW && i % 2 === 0 && i) ly += px * 1.8;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(x, ly + px * 0.1, px * 0.9, px * 0.9, 3 * k);
    ctx.fill();
    setFont(ctx, env, st.font, 600, px);
    ctx.fillStyle = st.color || '#fff';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    const f = fitText(ctx, env, `${r.label}  ${compact(r.value)}`, colW - px * 1.5, st.font, 600, px);
    ctx.fillText(f.text, x + px * 1.3, ly);
    if (legendW) ly += px * 1.8;
  });
}

// Scatter: one point per group, x from the element's statistic, y from its second one.
function drawScatter(ctx, el, a, result, second, st, env, reveal) {
  const { k } = env;
  if (!second?.rows) return;
  const ys = new Map(second.rows.map((r) => [String(r.key), r]));
  const pts = plotted(result)
    .map((r) => ({ r, y: ys.get(String(r.key)) }))
    .filter((p) => p.r.unitValue != null && p.y?.unitValue != null);
  if (!pts.length) return;
  const tickPx = (st.axisSize || 20) * k;
  const tx = niceTicks(Math.max(...pts.map((p) => p.r.unitValue)), 5);
  const ty = niceTicks(Math.max(...pts.map((p) => p.y.unitValue)), 4);
  setFont(ctx, env, st.font, 500, tickPx);
  const axisW = Math.max(...ty.ticks.map((v) => ctx.measureText(compact(v)).width)) + 14 * k;
  const plot = { x: a.x + axisW, y: a.y + tickPx * 2.8, w: a.w - axisW - 10 * k, h: a.h - tickPx * 5.4 };
  const X = (v) => plot.x + (v / tx.max) * plot.w;
  const Y = (v) => plot.y + plot.h - (v / ty.max) * plot.h;
  ctx.textBaseline = 'middle';
  for (const v of ty.ticks) {
    ctx.fillStyle = st.grid;
    ctx.fillRect(plot.x, Math.round(Y(v)), plot.w, Math.max(1, k));
    ctx.fillStyle = st.faint || st.sub;
    ctx.textAlign = 'right';
    ctx.fillText(compact(v), plot.x - 12 * k, Y(v));
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  for (const v of tx.ticks) {
    ctx.fillStyle = st.faint || st.sub;
    ctx.fillText(compact(v), X(v), plot.y + plot.h + 10 * k);
  }
  setFont(ctx, env, st.font, 600, tickPx);
  ctx.fillStyle = st.sub;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'bottom';
  ctx.fillText(`${result.measure.about}${result.measure.unit ? ` (${result.measure.unit})` : ''} →`, plot.x + plot.w, a.y + a.h);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'bottom';
  ctx.fillText(`↑ ${second.measure.about}${second.measure.unit ? ` (${second.measure.unit})` : ''}`, a.x, plot.y - tickPx * 1.4);
  const surface = surfaceOf(st);
  const color = st.accent || '#ff7a18';
  // Points, then labels on the few that stand out (largest on either measure).
  const lead = new Set([...pts].sort((p, q2) => q2.r.unitValue - p.r.unitValue).slice(0, 3).concat([...pts].sort((p, q2) => q2.y.unitValue - p.y.unitValue).slice(0, 3)).map((p) => p.r.key));
  pts.forEach((p, i) => {
    const f = easeOut(clamp01(reveal * 1.5 - (i / pts.length) * 0.5));
    if (f <= 0) return;
    ctx.globalAlpha = f;
    ctx.beginPath();
    ctx.arc(X(p.r.unitValue), Y(p.y.unitValue), 9 * k, 0, Math.PI * 2);
    ctx.fillStyle = rgba(color, 0.85);
    ctx.fill();
    ctx.lineWidth = 2.5 * k;
    ctx.strokeStyle = surface;
    ctx.stroke();
    ctx.globalAlpha = 1;
  });
  if (reveal >= 1) {
    setFont(ctx, env, st.font, 700, tickPx);
    ctx.fillStyle = st.color;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    for (const p of pts) if (lead.has(p.r.key)) ctx.fillText(String(result.q.group === 'state' ? p.r.key : p.r.label), X(p.r.unitValue) + 14 * k, Y(p.y.unitValue));
  }
}

// ---- statistical maps
// Colors for a map's values: { classes: [{ color, label }], colorOf(row), statuses: [...] } (also its legend's).
export function mapScale(el, result) {
  const st = el.style || {};
  const sm = el.smap || {};
  const mode = st.mode === 'light' ? 'light' : 'dark';
  const ramp = RAMPS[st.ramp || 'ember'][mode];
  const rows = (result?.allRows || result?.rows || []).filter((r) => r.status === 'ok');
  const rating = result?.measure.what === 'rating';
  const statuses = [];
  const seen = new Set((result?.allRows || result?.rows || []).map((r) => r.status));
  const zeroText = result?.measure.id === 'max' || result?.measure.id?.startsWith('max') ? 'None' : '0';
  // Under a size, speed or rating limit, "none" means none that qualify, not none at all.
  const limited = result?.q.min != null || result?.q.max != null;
  const noneText = limited ? { tornado: 'None this strong', hail: 'None this large', wind: 'None this fast' }[result.q.hazard] : result?.q.hazard === 'tornado' ? 'No tornadoes' : 'No reports';
  // A county source (county.js) words its own statuses (its zero row says what none means there).
  const srcText = (status) => (result?.source ? (result.allRows || result.rows).find((r) => r.status === status)?.text : null);
  if (seen.has('pending')) statuses.push({ status: 'pending', label: 'Pending', color: st.zero, hatch: true });
  if (seen.has('zero') || (el.smap?.level === 'county' && !(result?.source && !seen.has('zero')))) statuses.push({ status: 'zero', label: srcText('zero') || (zeroText === 'None' ? noneText : '0'), color: st.zero });
  if (seen.has('unknown')) statuses.push({ status: 'unknown', label: srcText('unknown') || textUnknown(result), color: st.unknown, hatch: true });
  if (seen.has('nodata') && result?.source) statuses.push({ status: 'nodata', label: srcText('nodata') || 'No data', color: st.nodata || 'transparent' });
  if (result?.measure.what === 'category' && result.classes) {
    // Categories (an outlook, warned or not, your own): the product's own colors, or the ones you chose
    // for your own values. An official product's classes show only where they're on the map; yours all show.
    const present = new Set(rows.map((r) => r.value));
    const all = result.source === 'own' || sm.allClasses;
    const classes = result.classes.map((c, i) => ({ color: c.color, label: c.label, value: i, key: `c${i}` })).filter((c) => all || present.has(c.value));
    return { classes, statuses, colorOf: (r) => (r.status === 'ok' ? result.classes[r.value]?.color || statusColor(r, st) : statusColor(r, st)) };
  }
  if (rating) {
    // One class per rating (ordinal).
    const present = [...new Set(rows.map((r) => r.value))].sort((a, b) => a - b);
    const all = [0, 1, 2, 3, 4, 5];
    // Your own color for a rating (style.classColors: { r0..r5 }), else the color scale's.
    const colors = rampColors(ramp.slice(1), 6).map((c, m) => st.classColors?.[`r${m}`] || c);
    const scale = rows.find((r) => r.scale)?.scale;
    const lab = (m) => (result.q.scale === 'both' ? (rows.some((r) => r.scale && r.scale !== scale) || scale === '(E)F' ? combinedLabel(m) : ratingLabel(scale || 'EF', m)) : ratingLabel(result.q.scale, m));
    const classes = all.filter((m) => present.includes(m) || sm.allClasses).map((m) => ({ color: colors[m], label: lab(m), value: m, key: `r${m}` }));
    return { classes, statuses, colorOf: (r) => (r.status === 'ok' ? colors[r.value] : statusColor(r, st)) };
  }
  const vals = rows.map((r) => r.unitValue);
  const whole = result?.measure.what === 'count' || result?.measure.what === 'avg' ? result.measure.what === 'count' : false;
  const n = Math.max(2, Math.min(7, sm.classes?.n || 5));
  const method = (sm.classes?.method !== 'auto' && sm.classes?.method) || (result?.measure.what === 'size' || result?.measure.what === 'speed' ? 'preset' : 'natural');
  let breaks;
  if (method === 'manual' && sm.classes?.breaks?.length) breaks = [...sm.classes.breaks].sort((a, b) => a - b);
  else if (method === 'preset' && result.measure.what === 'size') breaks = result.q.units.size === 'cm' ? [2.5, 4.4, 7, 10.2] : [1, 1.75, 2.75, 4];
  else if (method === 'preset' && result.measure.what === 'speed') breaks = result.q.units.speed === 'kt' ? [55, 65, 75, 85] : result.q.units.speed === 'kmh' ? [100, 120, 140, 160] : [65, 75, 85, 100];
  else if (method === 'quantile') breaks = roundBreaks(quantileBreaks(vals, n), whole);
  else if (method === 'equal') breaks = roundBreaks(equalBreaks(vals, n), whole);
  else breaks = roundBreaks(naturalBreaks(vals, n), whole);
  const lo = vals.length ? Math.min(...vals) : 0;
  const hi = vals.length ? Math.max(...vals) : 0;
  breaks = breaks.filter((x) => x >= lo && x < hi);
  // Your own color for a class, by its place from lowest (style.classColors: { c0, c1, ... }), else the scale's.
  const colors = rampColors(ramp.slice(mode === 'dark' ? 1 : 0), breaks.length + 1).map((c, i) => st.classColors?.[`c${i}`] || c);
  const unit = result ? unitLabel(result.measure.what, result.q.units) : '';
  const fmt = (x) => (whole ? Math.round(x).toLocaleString('en-US') : `${+x.toFixed(2)}`);
  const step = whole ? 1 : result?.measure.what === 'size' && result.q.units.size !== 'cm' ? 0.01 : 0;
  const labels = classLabels(breaks, whole ? Math.max(1, Math.floor(lo)) : lo, hi, fmt, step).map((l, i) => (unit && i === 0 ? `${l} ${unit}` : l));
  const classes = colors.map((color, i) => ({ color, label: labels[i] || '', key: `c${i}` }));
  return { classes, statuses, colorOf: (r) => (r.status === 'ok' ? colors[classOf(r.unitValue, breaks)] : statusColor(r, st)), breaks };
}
const textUnknown = (result) => unknownText({ ...result.q, measure: 'max' });
const statusColor = (r, st) => (r.status === 'zero' || r.status === 'pending' ? st.zero || '#1a2a4d' : r.status === 'unknown' ? st.unknown || '#3b4a6b' : st.nodata || 'transparent');
// Hatching over a filled shape (unknown, pending): in map units, lw(px) a line width.
function hatchShape(ctx, path, bb, st, lw) {
  ctx.save();
  ctx.clip(path, 'evenodd');
  ctx.strokeStyle = st.mode === 'light' ? 'rgba(0,0,0,0.35)' : 'rgba(255,255,255,0.4)';
  ctx.lineWidth = lw(1.5);
  const step = lw(7);
  for (let d = -bb.h; d < bb.w + bb.h; d += step) {
    ctx.beginPath();
    ctx.moveTo(bb.x + d, bb.y + bb.h);
    ctx.lineTo(bb.x + d + bb.h, bb.y);
    ctx.stroke();
  }
  ctx.restore();
}

// Map features in map units, built once per outline set: { st: { path, rings, box } }.
const featureCache = new WeakMap();
function features(geoJson, kind) {
  if (!geoJson) return null;
  let f = featureCache.get(geoJson);
  if (f) return f;
  f = {};
  const src = kind === 'counties' ? geoJson.counties : geoJson.states;
  for (const [id, packed] of Object.entries(src)) {
    const st = kind === 'counties' ? id.slice(0, 2) : id;
    const rings = projectRings(packed, st);
    f[id] = { rings, path: typeof Path2D !== 'undefined' ? toPath(rings) : null, box: ringsBox(rings), st };
  }
  featureCache.set(geoJson, f);
  return f;
}

// The part of the map a statistical map frames: the nation (with insets), or the states asked for.
// (A county source's neighboring counties, q.extra, are framed too: countyF given.)
function frameOf(el, stateF, result, countyF = null) {
  const focus = el.smap?.focus || result?.q.states || null;
  if (!focus?.length) return { box: { x: 0, y: 0, w: MAP_EXTENT.w + 70, h: MAP_EXTENT.h }, nationwide: true, show: null };
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  const extra = countyF && result?.source ? (result.q.extra || []).filter((key) => countyF[key]) : [];
  for (const s of [...focus, ...extra]) {
    const b = (s.length > 2 ? countyF[s] : stateF[s])?.box;
    if (!b) continue;
    x0 = Math.min(x0, b.x);
    y0 = Math.min(y0, b.y);
    x1 = Math.max(x1, b.x + b.w);
    y1 = Math.max(y1, b.y + b.h);
  }
  if (!Number.isFinite(x0)) return { box: { x: 0, y: 0, w: MAP_EXTENT.w, h: MAP_EXTENT.h }, nationwide: true, show: null };
  const pad = Math.max(x1 - x0, y1 - y0) * 0.04;
  return { box: { x: x0 - pad, y: y0 - pad, w: x1 - x0 + pad * 2, h: y1 - y0 + pad * 2 }, nationwide: false, show: new Set(focus), extra: new Set(extra) };
}

function drawStatMap(ctx, el, b, state, env) {
  const st = el.style || {};
  const { k, sk } = env;
  panel(ctx, b, st, k, sk);
  let area = heading(ctx, el, b, { ...st, padding: st.padding ?? 8 }, env, k);
  const stateF = features(env.geo?.states, 'states');
  if (state.status !== 'ready' || !stateF) return waiting(ctx, area, stateF ? state : { status: 'loading' }, st, env, k);
  const result = state.result;
  const note = el.note === 'off' ? '' : el.note && el.note !== 'auto' ? el.note : shortNote(result);
  area = footnote(ctx, el, area, st, env, k, note);
  const county = el.smap?.level === 'county';
  const countyF = county ? features(env.geo?.counties, 'counties') : null;
  if (county && !countyF) return waiting(ctx, area, { status: 'loading' }, st, env, k);
  const scale = mapScale(el, result);
  const frame = frameOf(el, stateF, result, countyF);
  const fb = frame.box;
  const s = Math.min(area.w / fb.w, area.h / fb.h);
  const ox = area.x + (area.w - fb.w * s) / 2 - fb.x * s;
  const oy = area.y + (area.h - fb.h * s) / 2 - fb.y * s;
  const reveal = env.reveal ?? 1;
  const byKey = new Map((result.allRows || result.rows).map((r) => [String(r.key), r]));
  const zeroRow = { status: 'zero' };
  const insetOK = el.smap?.insets !== false;
  const shown = (stCode) => (frame.show ? frame.show.has(stCode) : insetOK || partOf(stCode) === 'conus');
  ctx.save();
  ctx.translate(ox, oy);
  ctx.scale(s, s);
  const lw = (px) => (px * k) / s;
  // Insets: a quiet frame around Alaska, Hawaii and Puerto Rico (they're not where they are on Earth).
  if (frame.nationwide && insetOK) {
    ctx.strokeStyle = rgba(st.faint && st.faint[0] === '#' ? st.faint : '#8899aa', 0.35);
    ctx.lineWidth = lw(1.2);
    for (const ib of Object.values(insetBoxes())) {
      ctx.beginPath();
      ctx.roundRect(ib.x - 6, ib.y - 6, ib.w + 12, ib.h + 12, 6);
      ctx.stroke();
    }
  }
  const fade = (i, nn) => easeOut(clamp01(reveal * 1.6 - (i / Math.max(1, nn)) * 0.6));
  if (county) {
    // Counties: filled by their value (zero where none was recorded), state lines on top.
    const list = Object.entries(countyF).filter(([id, f]) => shown(f.st) || frame.extra?.has(id));
    list.forEach(([id, f], i) => {
      const r = byKey.get(id) || zeroRow;
      ctx.globalAlpha = r.status === 'ok' ? fade(i, list.length) : 1;
      ctx.fillStyle = scale.colorOf(r);
      ctx.fill(f.path, 'evenodd');
      // Unknown and pending are hatched, so neither reads as a value or as none.
      if (r.status === 'unknown' || r.status === 'pending') {
        ctx.globalAlpha = 1;
        hatchShape(ctx, f.path, f.box, st, lw);
      }
    });
    ctx.globalAlpha = 1;
    ctx.strokeStyle = st.line || 'rgba(0,0,0,0.6)';
    ctx.lineWidth = lw((st.lineW || 1.2) * (result.source ? 0.6 : 0.35));
    for (const [, f] of list) ctx.stroke(f.path);
    ctx.strokeStyle = st.borderLine || (st.mode === 'light' ? '#ffffff' : 'rgba(255,255,255,0.55)');
    ctx.lineWidth = lw(st.stateW || 1.6);
    for (const [code, f] of Object.entries(stateF)) if (shown(code)) ctx.stroke(f.path);
    // A neighbor's counties you added: their own outline, so it's clear they're across the line.
    if (frame.extra?.size) {
      ctx.setLineDash([lw(5), lw(4)]);
      for (const id of frame.extra) ctx.stroke(countyF[id].path);
      ctx.setLineDash([]);
    }
    // Survey paths (damage surveys): each tornado's surveyed track, darker for a higher rating, cased so it shows on any fill.
    if (result.paths?.length && el.smap?.paths !== false && reveal >= 0.5) {
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      const pts = result.paths.map((t) => t.path.map(([lon, lat]) => project(lon, lat, 'conus')));
      for (const pass of [0, 1])
        result.paths.forEach((t, i) => {
          const w = (st.pathW || 2.4) + Math.max(0, t.mag) * 0.6;
          ctx.strokeStyle = pass ? st.pathColor || (st.mode === 'light' ? '#111827' : '#ffffff') : st.mode === 'light' ? 'rgba(255,255,255,0.9)' : 'rgba(0,0,0,0.75)';
          ctx.lineWidth = lw(pass ? w : w + 2.5);
          ctx.beginPath();
          pts[i].forEach(([x, y], j) => (j ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
          ctx.stroke();
        });
    }
  } else {
    const list = Object.entries(stateF).filter(([code]) => shown(code));
    const order = [...list].sort((x, y) => (byKey.get(x[0])?.unitValue ?? -1) - (byKey.get(y[0])?.unitValue ?? -1));
    order.forEach(([code, f], i) => {
      const r = byKey.get(code) || { status: 'nodata' };
      ctx.globalAlpha = r.status === 'ok' ? fade(i, order.length) : 1;
      ctx.fillStyle = scale.colorOf(r);
      ctx.fill(f.path, 'evenodd');
      if (r.status === 'unknown') {
        ctx.save();
        ctx.clip(f.path, 'evenodd');
        const bb = f.box;
        ctx.strokeStyle = st.mode === 'light' ? 'rgba(0,0,0,0.35)' : 'rgba(255,255,255,0.35)';
        ctx.lineWidth = lw(1.5);
        const step = lw(7);
        for (let d = -bb.h; d < bb.w + bb.h; d += step) {
          ctx.beginPath();
          ctx.moveTo(bb.x + d, bb.y + bb.h);
          ctx.lineTo(bb.x + d + bb.h, bb.y);
          ctx.stroke();
        }
        ctx.restore();
      }
    });
    ctx.globalAlpha = 1;
    ctx.strokeStyle = st.line || 'rgba(0,0,0,0.8)';
    ctx.lineWidth = lw(st.lineW || 1.2);
    ctx.lineJoin = 'round';
    for (const [, f] of list) ctx.stroke(f.path);
    // Optional glow outline around the nation (broadcast looks).
    if (st.glow && frame.nationwide) {
      ctx.save();
      ctx.shadowColor = rgba(st.accent || '#ff7a18', 0.35 * st.glow);
      ctx.shadowBlur = 30 * k;
      ctx.restore();
    }
  }
  ctx.restore();
  // County names (smap.countyLabels: 'data' those with a value or pending, 'all'), where they fit.
  const cl = county ? el.smap?.countyLabels || 'none' : 'none';
  if (cl !== 'none' && reveal >= 0.6) {
    ctx.save();
    ctx.globalAlpha = clamp01((reveal - 0.6) / 0.4);
    const px = (st.countyLabelSize || 15) * k;
    setFont(ctx, env, st.font, 700, px);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const [id, f] of Object.entries(countyF)) {
      if (!(shown(f.st) || frame.extra?.has(id))) continue;
      const r = byKey.get(id) || zeroRow;
      if (cl === 'data' && r.status !== 'ok' && r.status !== 'pending') continue;
      const name = env.countyName?.(id) || result.allRows?.find((x) => x.key === id)?.label;
      if (!name) continue;
      const w = f.box.w * s;
      if (ctx.measureText(name).width > w * 1.25 || f.box.h * s < px * 1.1) continue; // doesn't fit: left off
      const x = ox + (f.box.x + f.box.w / 2) * s;
      const y = oy + (f.box.y + f.box.h / 2) * s;
      const fill = scale.colorOf(r);
      ctx.fillStyle = inkOn(fill === 'transparent' ? (st.mode === 'light' ? '#ffffff' : '#000000') : fill);
      ctx.fillText(name, x, y);
    }
    ctx.restore();
  }
  // Labels (state abbreviations and values), in screen pixels so text stays crisp.
  const lab = el.smap?.labels ?? 'both';
  if (!county && lab !== 'none' && reveal >= 0.6) {
    ctx.save();
    ctx.globalAlpha = clamp01((reveal - 0.6) / 0.4);
    const spots = labelSpots(frame.nationwide);
    const basePx = (st.mapLabelSize || 20) * k * Math.min(1.6, Math.max(0.7, (s * 1000) / (1000 * Math.max(0.55, area.w / 1000))));
    for (const [code, sp] of Object.entries(spots)) {
      if (!stateF[code] || !shown(code)) continue;
      const r = byKey.get(code) || { status: 'nodata' };
      const x = ox + sp.x * s;
      const y = oy + sp.y * s;
      const fill = scale.colorOf(r);
      const fb2 = stateF[code].box;
      const big = fb2.w * s > basePx * 2.2 && fb2.h * s > basePx * 1.6;
      if (!sp.side && !big && frame.nationwide) continue;
      const lines = lab === 'abbr' ? [code] : lab === 'value' ? [r.status === 'ok' ? shortVal(r) : ''] : [code, r.status === 'ok' ? shortVal(r) : ''];
      if (sp.side) {
        // A leader line from the small state to its label in the column.
        const ax = ox + sp.at[0] * s;
        const ay = oy + sp.at[1] * s;
        ctx.strokeStyle = st.faint || 'rgba(255,255,255,0.5)';
        ctx.lineWidth = 1.2 * k;
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(x - 6 * k, y);
        ctx.stroke();
        ctx.fillStyle = fill;
        ctx.beginPath();
        ctx.roundRect(x - 2 * k, y - basePx * 0.45, basePx * 0.9, basePx * 0.9, 3 * k);
        ctx.fill();
        if (r.status !== 'ok') {
          // A zero or unknown swatch can be the page's own color: outlined so it shows.
          ctx.strokeStyle = st.faint || 'rgba(255,255,255,0.5)';
          ctx.lineWidth = 1.2 * k;
          ctx.stroke();
        }
        setFont(ctx, env, st.font, 800, basePx * 0.8);
        ctx.fillStyle = st.color || '#fff';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(lines.filter(Boolean).join(' '), x + basePx, y);
        continue;
      }
      const ink = inkOn(fill === 'transparent' ? (st.mode === 'light' ? '#ffffff' : '#000000') : fill);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      lines.forEach((t2, j) => {
        if (!t2) return;
        setFont(ctx, env, st.font, j === 0 ? 800 : 700, basePx * (j === 0 ? 1 : 0.85));
        ctx.fillStyle = ink;
        ctx.fillText(t2, x, y + (j - (lines.filter(Boolean).length - 1) / 2) * basePx * 1.05);
      });
    }
    ctx.restore();
  }
}
const shortVal = (r) => (r.unitValue != null && r.text.length > 7 ? String(r.text).replace(/ (in\.|mph|kt|km\/h|mi|yd|cm|km|m)$/, '') : r.text);

// A statistical map's legend (a legend element bound to the map: source.stat).
export function drawStatLegend(ctx, el, b, mapEl, state, env) {
  const st = el.style || {};
  const { k } = env;
  if (st.fill) {
    ctx.beginPath();
    ctx.roundRect(b.x, b.y, b.w, b.h, (st.radius || 0) * k);
    ctx.fillStyle = st.fill;
    ctx.fill();
  }
  if (!mapEl || state.status !== 'ready') return;
  const scale = mapScale(mapEl, state.result);
  const items = [...scale.classes.map((c) => ({ ...c })), ...scale.statuses];
  const px = (st.size || 24) * k;
  const pad = (st.padding ?? 10) * k;
  const title = el.title ?? `${state.result.measure.about}${state.result.measure.unit && state.result.measure.what !== 'rating' ? '' : ''}`;
  ctx.textBaseline = 'middle';
  let y = b.y + pad;
  if (title) {
    const f = fitText(ctx, env, title, b.w - pad * 2, st.font, 700, px * 0.9);
    ctx.fillStyle = st.sub || st.color || '#fff';
    ctx.textAlign = 'left';
    ctx.fillText(f.text, b.x + pad, y + px * 0.5);
    y += px * 1.4;
  }
  if (st.layout === 'vertical') {
    const rowH = Math.min(px * 1.5, (b.y + b.h - pad - y) / items.length);
    items.forEach((it, i) => {
      const yy = y + rowH * i;
      swatch(ctx, b.x + pad, yy + rowH * 0.15, rowH * 0.7 * 1.4, rowH * 0.7, it, st, k);
      setFont(ctx, env, st.font, 600, Math.min(px, rowH * 0.7));
      ctx.fillStyle = st.color || '#fff';
      ctx.textAlign = 'left';
      ctx.fillText(it.label, b.x + pad + rowH * 1.25, yy + rowH / 2);
    });
    return;
  }
  // Horizontal: the classes as one stepped bar, labels under each step; statuses after, set apart.
  const nC = scale.classes.length;
  const statusW = scale.statuses.length ? Math.min(b.w * 0.34, scale.statuses.length * px * 6) : 0;
  const barW = b.w - pad * 2 - statusW;
  const sw = barW / Math.max(1, nC);
  const barH = Math.max(10 * k, px * 0.75);
  scale.classes.forEach((c, i) => {
    ctx.fillStyle = c.color;
    const x = b.x + pad + sw * i;
    ctx.beginPath();
    ctx.roundRect(x + (i ? 1 * k : 0), y, sw - (i ? 1 * k : 0), barH, i === 0 ? [4 * k, 0, 0, 4 * k] : i === nC - 1 ? [0, 4 * k, 4 * k, 0] : 0);
    ctx.fill();
    const f = fitText(ctx, env, c.label, sw - 4 * k, st.font, 600, px * 0.82);
    ctx.fillStyle = st.color || '#fff';
    ctx.textAlign = 'center';
    ctx.fillText(f.text, x + sw / 2, y + barH + px * 0.75);
  });
  let sx = b.x + pad + barW + px;
  for (const it of scale.statuses) {
    swatch(ctx, sx, y, barH * 1.4, barH, it, st, k);
    setFont(ctx, env, st.font, 600, px * 0.78);
    ctx.fillStyle = st.color || '#fff';
    ctx.textAlign = 'left';
    const f = fitText(ctx, env, it.label, statusW / scale.statuses.length - barH * 1.8, st.font, 600, px * 0.78);
    ctx.fillText(f.text, sx, y + barH + px * 0.75);
    sx += statusW / scale.statuses.length;
  }
}
function swatch(ctx, x, y, w, h, it, st, k) {
  if (it.hatch) return hatchRect(ctx, x, y, w, h, st.mode === 'light' ? 'rgba(0,0,0,0.4)' : 'rgba(255,255,255,0.45)', it.color, k);
  ctx.fillStyle = it.color;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 3 * k);
  ctx.fill();
  if (it.status === 'zero') {
    ctx.strokeStyle = st.mode === 'light' ? 'rgba(0,0,0,0.2)' : 'rgba(255,255,255,0.25)';
    ctx.lineWidth = 1 * k;
    ctx.stroke();
  }
}

// ---- data cards
export const CARD_KINDS = ['number', 'compare', 'ranking', 'table', 'record', 'breakdown', 'tally'];
function drawCard(ctx, el, b, state, env) {
  const st = el.style || {};
  const { k, sk } = env;
  panel(ctx, b, st, k, sk);
  const kind = el.card?.kind || 'number';
  const pad = (st.padding ?? 36) * k;
  const a = { x: b.x + pad, y: b.y + pad + (st.accentBar ? 6 * k : 0), w: b.w - pad * 2, h: b.h - pad * 2 - (st.accentBar ? 6 * k : 0) };
  if (state.status !== 'ready') return waiting(ctx, a, state, st, env, k);
  const result = state.result;
  const reveal = env.reveal ?? 1;
  ctx.save();
  if (kind === 'ranking' || kind === 'table') drawRanking(ctx, el, a, result, st, env, reveal, kind === 'table');
  else if (kind === 'breakdown') drawBreakdown(ctx, el, a, result, st, env, reveal);
  else if (kind === 'tally') drawTally(ctx, el, { x: a.x, y: b.y, w: a.w, h: b.h }, result, st, env, reveal); // (a line: the whole height)
  else if (kind === 'compare') drawCompare(ctx, el, a, result, st, env, reveal);
  else drawNumber(ctx, el, a, result, st, env, reveal, kind === 'record');
  ctx.restore();
  if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
}
// A count banner: one line, "Preliminary: 1 EF4 · 2 EF3 · 4 EF1" (county.js tallyWords; your label leads it when set).
function drawTally(ctx, el, a, result, st, env, reveal) {
  const { k } = env;
  const words = tallyWords(result, el.label || null);
  if (!words) return waiting(ctx, a, { status: 'unavailable', why: 'Nothing to count in this time frame.' }, st, env, k);
  ctx.globalAlpha = easeOut(clamp01(reveal * 1.4));
  const f = fitText(ctx, env, words, a.w, st.titleFont || st.font, st.titleWeight || 800, Math.min((st.labelSize || 34) * k, a.h * 0.7));
  ctx.fillStyle = st.color;
  ctx.textAlign = st.align || 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(f.text, st.align === 'center' ? a.x + a.w / 2 : st.align === 'right' ? a.x + a.w : a.x, a.y + a.h / 2);
  ctx.globalAlpha = 1;
}
// The one value a number card shows: the total (or the first row, when sorted to a leader).
const headRow = (result, el) => (el.card?.pick === 'first' && result.rows[0] ? result.rows[0] : result.q.group === 'none' ? result.rows[0] : result.total ? { ...result.total, status: result.total.value == null ? 'zero' : 'ok', label: 'Total' } : result.rows[0]);
// Counting up during an entrance: numbers only (ratings and words appear whole).
function countUp(row, result, reveal) {
  if (reveal >= 1 || row.value == null || result.measure.what !== 'count') return row.text;
  return Math.round(row.value * easeOut(reveal)).toLocaleString('en-US');
}
function drawNumber(ctx, el, a, result, st, env, reveal, record) {
  const { k } = env;
  const row = headRow(result, el) || { text: '—' };
  // (A county source's total says what it counts: "Tornadoes surveyed", not the map's measure.)
  const label = el.label || (result.totalLabel && row.label === 'Total' ? result.totalLabel : result.measure.about);
  const sub = el.sub === 'off' ? '' : el.sub && el.sub !== 'auto' ? el.sub : [result.provenance.where, result.provenance.when].filter(Boolean).join(' · ');
  const align = st.align || 'left';
  const x = align === 'center' ? a.x + a.w / 2 : align === 'right' ? a.x + a.w : a.x;
  ctx.textAlign = align;
  // Eyebrow label (small capitals in the accent... as text: the accent only marks a rule beside it).
  let y = a.y;
  const ePx = (st.eyebrowSize || 24) * k;
  const fe = fitText(ctx, env, casing(label, 'upper'), a.w, st.font, 800, ePx, 2.5 * k);
  ctx.fillStyle = st.sub || st.color;
  ctx.textBaseline = 'top';
  ctx.fillText(fe.text, x, y);
  y += fe.size * 1.7;
  // The value.
  const details = record && row.refs?.[0] ? env.details?.(row.refs[0], result.q) : null;
  const detailLines = record ? (details ? [details.place, details.date].filter(Boolean) : row.refs?.length ? ['…'] : []) : [];
  // With ties, the place and date are one of them (said so: they aren't all at that place and date).
  const tieLine = row.ties > 1 ? `${row.ties.toLocaleString('en-US')} ${result.q.hazard === 'tornado' ? 'tornadoes' : 'reports'} share this${detailLines.length ? ', including' : ''}` : '';
  const reserve = (sub ? 1.5 : 0) + (detailLines.length + (tieLine ? 1 : 0)) * 1.4 + (row.compare ? 1.6 : 0);
  const smallPx = (st.subSize || 26) * k;
  const maxV = a.y + a.h - y - reserve * smallPx;
  const vPx = Math.min((st.valueSize || 150) * k, maxV / 1.0);
  const txt = countUp(row, result, reveal);
  const fv = fitText(ctx, env, txt, a.w, st.titleFont || st.font, st.titleWeight || 800, vPx, (st.tracking || 0) * k);
  ctx.save();
  if (st.glow) {
    ctx.shadowColor = rgba(st.accent || '#ff7a18', 0.55 * st.glow);
    ctx.shadowBlur = 40 * k * st.glow;
  }
  if (st.valueGradient !== false && st.barFill === 'gradient') {
    const w = ctx.measureText(fv.text).width;
    const x0 = align === 'center' ? x - w / 2 : align === 'right' ? x - w : x;
    const g = ctx.createLinearGradient(x0, 0, x0 + w, 0);
    g.addColorStop(0, st.accent || '#ff7a18');
    g.addColorStop(1, st.accent2 || st.accent || '#ffc93c');
    ctx.fillStyle = g;
  } else ctx.fillStyle = st.valueColor || st.color;
  ctx.fillText(fv.text, x, y);
  ctx.restore();
  y += fv.size * 1.02;
  if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
  setFont(ctx, env, st.font, 600, smallPx);
  ctx.fillStyle = st.color;
  for (const line of [tieLine, ...detailLines].filter(Boolean)) {
    const f = fitText(ctx, env, line, a.w, st.font, 600, smallPx);
    ctx.fillText(f.text, x, y + 6 * k);
    y += f.size * 1.4;
  }
  if (row.compare) {
    y += 10 * k;
    deltaChip(ctx, row.compare, x, y, align, st, env, k, smallPx, a.w);
    y += smallPx * 1.6;
  }
  if (sub) {
    const f = fitText(ctx, env, sub, a.w, st.font, 500, smallPx * 0.9);
    ctx.fillStyle = st.faint || st.sub;
    ctx.textBaseline = 'bottom';
    ctx.fillText(f.text, x, a.y + a.h);
  }
}
// "▲ 23% vs 2024": direction by an arrow (and words), not by color alone; no percent from zero.
function deltaChip(ctx, cmp, x, y, align, st, env, k, px, maxW = Infinity) {
  if (cmp.unavailable) {
    setFont(ctx, env, st.font, 600, px * 0.85);
    ctx.fillStyle = st.faint || st.sub;
    ctx.fillText(cmp.unavailable, x, y);
    return;
  }
  const up = (cmp.change || 0) > 0;
  const same = !cmp.change;
  const amount = cmp.pct != null ? `${Math.abs(Math.round(cmp.pct)).toLocaleString('en-US')}%` : cmp.change != null ? Math.abs(Math.round(cmp.change * 10) / 10).toLocaleString('en-US') : '';
  const words = same ? `Same as ${cmp.label}` : `${up ? '▲' : '▼'} ${amount} ${up ? 'above' : 'below'} ${cmp.label}`;
  const fw = fitText(ctx, env, words, maxW - 28 * k, st.font, 800, px * 0.92);
  const said = fw.text;
  const w = ctx.measureText(said).width + 28 * k;
  const x0 = align === 'center' ? x - w / 2 : align === 'right' ? x - w : x;
  ctx.fillStyle = st.mode === 'light' ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.1)';
  ctx.beginPath();
  ctx.roundRect(x0, y, w, px * 1.45, px * 0.72);
  ctx.fill();
  ctx.fillStyle = st.color;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(said, x0 + 14 * k, y + px * 0.74);
  ctx.textAlign = align;
  ctx.textBaseline = 'top';
}
function drawCompare(ctx, el, a, result, st, env, reveal) {
  const { k } = env;
  const row = headRow(result, el);
  if (!row?.compare) return waiting(ctx, a, { status: 'unavailable', why: 'Choose what to compare with.' }, st, env, k);
  const label = el.label || result.measure.about;
  const ePx = (st.eyebrowSize || 24) * k;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  // The change goes below the values; in a short card, beside the label instead (never over the values).
  const chipPx = (st.subSize || 26) * k;
  const topSpace = (h) => (a.h - h * 2 - 26 * k * 1.5) / 1.05;
  const chipUp = topSpace(ePx) - chipPx * 1.45 - 14 * k < (st.valueSize || 110) * k * 0.6;
  const fe = fitText(ctx, env, casing(label, 'upper'), chipUp ? a.w * 0.5 : a.w, st.font, 800, ePx, 2.5 * k);
  ctx.fillStyle = st.sub;
  ctx.fillText(fe.text, a.x, a.y);
  if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
  const top = a.y + fe.size * 2;
  const colW = a.w / 2;
  const sides = [
    { name: periodName(result), text: countUp(row, result, reveal), accent: true },
    { name: row.compare.label, text: row.compare.text, accent: false },
  ];
  const vPx = Math.max(8 * k, Math.min((st.valueSize || 110) * k, (a.h - (top - a.y) - 26 * k * 1.5 - (chipUp ? 0 : chipPx * 1.45 + 14 * k)) / 1.05));
  sides.forEach((s, i) => {
    const x = a.x + colW * i + (i ? 24 * k : 0);
    const f = fitText(ctx, env, s.name, colW - 30 * k, st.font, 700, 26 * k);
    ctx.fillStyle = st.sub;
    ctx.fillText(f.text, x, top);
    const fv = fitText(ctx, env, s.text, colW - 30 * k, st.titleFont || st.font, st.titleWeight || 800, vPx, (st.tracking || 0) * k);
    ctx.fillStyle = s.accent ? st.accent || st.color : st.color;
    ctx.fillText(fv.text, x, top + f.size * 1.5);
  });
  // The divider.
  ctx.fillStyle = st.grid || 'rgba(255,255,255,0.15)';
  ctx.fillRect(a.x + colW, top, Math.max(1, 1.5 * k), vPx * 1.4);
  if (chipUp) deltaChip(ctx, row.compare, a.x + a.w, a.y + fe.size / 2 - chipPx * 0.72, 'right', st, env, k, chipPx, a.w * 0.48);
  else deltaChip(ctx, row.compare, a.x, a.y + a.h - chipPx * 1.45, 'left', st, env, k, chipPx, a.w);
}
function drawRanking(ctx, el, a, result, st, env, reveal, table) {
  const { k } = env;
  const q = result.q;
  const rows = result.rows.filter((r) => r.status === 'ok').slice(0, el.card?.rank || q.limit || 5);
  if (!rows.length) return waiting(ctx, a, { status: 'unavailable', why: 'Nothing to rank in this period.' }, st, env, k);
  const label = el.label;
  let top = a.y;
  if (label) {
    const fe = fitText(ctx, env, casing(label, 'upper'), a.w, st.font, 800, (st.eyebrowSize || 24) * k, 2.5 * k);
    ctx.fillStyle = st.sub;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(fe.text, a.x, a.y);
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
    top += fe.size * 2;
  }
  const n = rows.length;
  const rowH = (a.y + a.h - top) / n;
  const px = Math.min((st.labelSize || 34) * k, rowH * 0.42);
  const vmax = Math.max(1e-9, ...rows.map((r) => (r.unitValue ?? 0) + (result.measure.what === 'rating' ? 1 : 0)));
  const rankW = px * 1.6;
  setFont(ctx, env, st.font, 900, px);
  const valW = Math.max(...rows.map((r) => ctx.measureText(r.text).width)) + 12 * k;
  rows.forEach((r, i) => {
    const y = top + rowH * i;
    const cy = y + rowH / 2;
    const f = easeOut(clamp01(reveal * 1.5 - (i / n) * 0.5));
    ctx.globalAlpha = f;
    // Rank
    setFont(ctx, env, st.titleFont || st.font, st.titleWeight || 800, px * 1.05);
    ctx.fillStyle = i === 0 ? st.accent || st.color : st.faint || st.sub;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(i + 1), a.x, cy - (table ? 0 : px * 0.28));
    // Name and value
    const nameX = a.x + rankW;
    const nf = fitText(ctx, env, String(r.label), a.w - rankW - valW - 10 * k, st.font, 700, px);
    ctx.fillStyle = st.color;
    ctx.fillText(nf.text, nameX, cy - (table ? 0 : px * 0.28));
    setFont(ctx, env, st.font, 900, px);
    ctx.textAlign = 'right';
    ctx.fillText(r.text, a.x + a.w, cy - (table ? 0 : px * 0.28));
    if (table) {
      // Rule between rows; details (when and where) under a record.
      ctx.fillStyle = st.grid;
      ctx.fillRect(a.x, y + rowH - 1, a.w, Math.max(1, k));
    } else {
      // A bar under the name, from zero.
      const w = ((r.unitValue ?? 0) + (result.measure.what === 'rating' ? 1 : 0)) / vmax;
      const by = cy + px * 0.42;
      const bh = Math.max(6 * k, px * 0.26);
      ctx.fillStyle = st.mode === 'light' ? 'rgba(0,0,0,0.07)' : 'rgba(255,255,255,0.08)';
      ctx.beginPath();
      ctx.roundRect(nameX, by, a.w - rankW, bh, bh / 2);
      ctx.fill();
      ctx.save();
      glowOn(ctx, st, st.accent, k);
      ctx.fillStyle = barPaint(ctx, st, st.accent || '#ff7a18', nameX, 0, nameX + (a.w - rankW) * w, 0);
      ctx.beginPath();
      ctx.roundRect(nameX, by, Math.max(bh, (a.w - rankW) * w * f), bh, bh / 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  });
}
function drawBreakdown(ctx, el, a, result, st, env, reveal) {
  const { k } = env;
  const rows = result.rows.filter((r) => r.value > 0).sort((x, y) => (x.unknown ? 1 : 0) - (y.unknown ? 1 : 0));
  const total = rows.reduce((s, r) => s + r.value, 0);
  if (!total) return waiting(ctx, a, { status: 'unavailable', why: 'None in this period.' }, st, env, k);
  let top = a.y;
  const label = el.label || `${result.measure.about} by ${result.q.hazard === 'tornado' ? 'rating' : result.q.hazard === 'hail' ? 'size' : 'speed'}`;
  const fe = fitText(ctx, env, casing(label, 'upper'), a.w, st.font, 800, (st.eyebrowSize || 24) * k, 2.5 * k);
  ctx.fillStyle = st.sub;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(fe.text, a.x, a.y);
  if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
  top += fe.size * 2.2;
  // Labels under the bar in as many columns as it takes to fit the card.
  let px = (st.labelSize || 26) * k;
  let cols = Math.min(rows.length, a.w > 700 * k ? 6 : 3);
  const room = () => a.y + a.h - top - Math.min(a.h * 0.28, 70 * k) - px * 1.2;
  // Two lines a label (class, then count and share) when there's room; one line when the card is short.
  let lineH = 2.9;
  while (Math.ceil(rows.length / cols) * px * lineH > room() && (cols < rows.length || px > 18 * k || lineH > 1.6)) {
    if (cols < rows.length && a.w / (cols + 1) > px * 5.5) cols++;
    else if (lineH > 1.6) lineH = 1.6;
    else px *= 0.92;
  }
  const oneLine = lineH < 2;
  const barH = Math.min(a.h * 0.28, 70 * k);
  let x = a.x;
  const sweep = a.w * easeOut(reveal);
  rows.forEach((r, i) => {
    const w = (r.value / total) * sweep;
    const color = partColor(st, i, rows.length, r);
    if (r.unknown) hatchRect(ctx, x, top, Math.max(0, w - 3 * k), barH, color, st.mode === 'light' ? '#e5e7eb' : '#334155', k);
    else {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.roundRect(x, top, Math.max(0, w - 3 * k), barH, i === 0 ? [8 * k, 0, 0, 8 * k] : i === rows.length - 1 ? [0, 8 * k, 8 * k, 0] : 0);
      ctx.fill();
    }
    x += w;
  });
  // Labels in a grid below: swatch, class, count and share.
  const cw = a.w / cols;
  rows.forEach((r, i) => {
    const cx = a.x + (i % cols) * cw;
    const cy = top + barH + px * 1.2 + Math.floor(i / cols) * px * lineH;
    const color = partColor(st, i, rows.length, r);
    if (r.unknown) hatchRect(ctx, cx, cy, px * 0.8, px * 0.8, color, st.mode === 'light' ? '#e5e7eb' : '#334155', k);
    else {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.roundRect(cx, cy, px * 0.8, px * 0.8, 3 * k);
      ctx.fill();
    }
    setFont(ctx, env, st.font, 800, px);
    ctx.fillStyle = st.color;
    ctx.textBaseline = 'top';
    ctx.fillText(r.label, cx + px * 1.1, cy - px * 0.08);
    const lw = ctx.measureText(r.label).width;
    setFont(ctx, env, st.font, 600, px * 0.85);
    ctx.fillStyle = st.sub;
    const share = `${r.value.toLocaleString('en-US')} · ${pctText(r.value, total)}`;
    if (oneLine) ctx.fillText(share, cx + px * 1.1 + lw + px * 0.5, cy + px * 0.06);
    else ctx.fillText(share, cx + px * 1.1, cy + px * 1.1);
  });
}

export function drawStatElement(ctx, el, b, state, env) {
  if (el.type === 'chart') return drawChart(ctx, el, b, state, env);
  if (el.type === 'statmap') return drawStatMap(ctx, el, b, state, env);
  if (el.type === 'stat') return drawCard(ctx, el, b, state, env);
}
