// Event layers on map panels: the storm records themselves, drawn over a map
// (tornado tracks, hail and wind reports), from the per-year record files
// (public/data/stats/ev, scripts/build-stats.mjs).
//
// Honest labeling: SPC's tornado records give where a tornado began and ended,
// not its surveyed path, so a track is a straight line between them (and is
// called that); hail and wind are reports (one per report, several can be the
// same storm), never "storms". The key drawn in the panel and the Data sources
// credit both say so.
//
// A layer on a map panel: { events: { hazard, from, to, states, min, measured }, opacity, key }
// (from, to: 'YYYY-MM-DD'; states: postal codes, empty for all; min: rating,
// inches or mph; measured: measured gusts only, SPC type MG, not sustained winds).
//
// A rating minimum follows the statistics engine (query.js): nationally a tornado's
// overall rating; with states chosen, its highest rating within them (in one state,
// its segment there). The tornado is drawn whole, colored by its overall rating.
//
// Pure apart from the store it reads, so it's tested in Node (scripts/test-stats.mjs).

import { isEF } from './agg.js';
import { lonLatToWorld } from '../projection.js';
import { RAMPS, rampColors } from './chartmath.js';
import { STATE_NAMES } from './catalog.js';

export const EVENT_HAZARDS = [
  { id: 'tornado', label: 'Tornado tracks', first: 1950, maxYears: 30 },
  { id: 'hail', label: 'Hail reports', first: 1955, maxYears: 5 },
  { id: 'wind', label: 'Damaging wind reports', first: 1955, maxYears: 5 },
];
const KT_PER_MPH = 1 / 1.150779;
// Classes for colors (and the key): ratings, hail sizes (inches), wind (mph).
const HAIL_KEY = [
  { lo: 0, label: 'Under 1 in.' },
  { lo: 1, label: '1 to 1.99 in.' },
  { lo: 2, label: '2 to 2.99 in.' },
  { lo: 3, label: '3 in. or larger' },
];
const WIND_KEY = [
  { lo: 0, label: 'Under 65 mph' },
  { lo: 65, label: '65 to 79 mph' },
  { lo: 80, label: '80 mph or more' },
];

export function eventDefaults(hazard = 'tornado', year = 2025) {
  return { events: { hazard, from: `${year}-01-01`, to: `${year}-12-31`, states: [], min: null, measured: false }, opacity: 0.9, key: true };
}

const parseDay = (s) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || '');
  return m ? { y: +m[1], mo: +m[2], dy: +m[3] } : null;
};
const dayNum = (y, mo, dy) => y * 10000 + mo * 100 + dy;

// What's wrong with a layer's settings, in words (null when it can be drawn).
export function eventProblem(spec, finalYear = 2025) {
  const h = EVENT_HAZARDS.find((x) => x.id === spec?.hazard);
  if (!h) return 'Choose tornadoes, hail or wind.';
  const a = parseDay(spec.from);
  const b = parseDay(spec.to);
  if (!a || !b) return 'Choose the dates.';
  if (dayNum(a.y, a.mo, a.dy) > dayNum(b.y, b.mo, b.dy)) return 'The first date is after the last.';
  if (a.y < h.first || b.y > finalYear) return `${h.label} are on record from ${h.first} to ${finalYear}.`;
  if (b.y - a.y + 1 > h.maxYears) return `${h.label}: up to ${h.maxYears} years at a time (so the map stays readable and quick).`;
  return null;
}

// The records a layer draws. store: createStatsStore(). -> { hazard, items, years, total, version }
// Tornado item: { a: [lon, lat], b: [lon, lat] | null, mag, ef, y, mo, dy, fat }; report: { p, v, m (measured), y, mo, dy }.
export async function loadEvents(spec, store, finalYear = 2025) {
  const why = eventProblem(spec, finalYear);
  if (why) throw new Error(why);
  const a = parseDay(spec.from);
  const b = parseDay(spec.to);
  const lo = dayNum(a.y, a.mo, a.dy);
  const hi = dayNum(b.y, b.mo, b.dy);
  const states = new Set(spec.states || []);
  const h = spec.hazard;
  const min = spec.min == null || spec.min === '' ? null : Number(spec.min);
  const ys = [];
  for (let y = a.y; y <= b.y; y++) ys.push(y);
  const files = await Promise.all(ys.map((y) => (store.records || store.year)(h, y)));
  const items = [];
  files.forEach((rows, i) => {
    const y = ys[i];
    for (const r of rows) {
      const d = dayNum(y, r[0], r[1]);
      if (d < lo || d > hi) continue;
      if (h === 'tornado') {
        const there = states.size ? r[14].filter((s) => states.has(s[0])) : null;
        if (there && !there.length) continue;
        if (min != null && !((there ? Math.max(...there.map((s) => s[1])) : r[4]) >= min)) continue;
        // SPC writes 0 for an end point it doesn't have.
        const end = r[10] && r[11] ? [r[11], r[10]] : null;
        items.push({ a: [r[9], r[8]], b: end, mag: r[4], ef: isEF(y, r[0]), y, mo: r[0], dy: r[1], fat: r[7] });
      } else {
        if (states.size && !states.has(r[2])) continue;
        const v = r[4];
        if (h === 'hail') {
          if (min != null && !(v >= min)) continue;
          items.push({ p: [r[6], r[5]], v, y, mo: r[0], dy: r[1] });
        } else {
          const measured = r[5] === 'MG'; // measured gusts only (MS is a sustained wind)
          if (spec.measured && !measured) continue;
          if (min != null && !(v >= min * KT_PER_MPH - 1e-9)) continue;
          items.push({ p: [r[7], r[6]], v: v > 0 ? Math.round(v / KT_PER_MPH) : null, m: measured, y, mo: r[0], dy: r[1] });
        }
      }
    }
  });
  // Weakest first, so the strongest are drawn on top.
  const rank = h === 'tornado' ? (x) => x.mag : (x) => x.v ?? -1;
  items.sort((x, y) => rank(x) - rank(y));
  return { hazard: h, items, years: [a.y, b.y], total: items.length };
}

// Colors and key rows for a layer, on a dark or light map.
// own: your colors, by class (0, 1, ... from the lowest) and 'unknown'; the rest from the scale.
export function eventClasses(hazard, mode = 'dark', own = null) {
  const ramp = RAMPS.ember[mode === 'light' ? 'light' : 'dark'];
  const sub = mode === 'light' ? ramp.slice(1) : ramp.slice(2);
  const unknown = own?.unknown || (mode === 'light' ? '#8a8a8a' : '#94a3b8');
  if (hazard === 'tornado') {
    const c = rampColors(sub, 6);
    return { unknown, rows: c.map((color, i) => ({ lo: i, label: `${i}`, color: own?.[i] || color })) };
  }
  const key = hazard === 'hail' ? HAIL_KEY : WIND_KEY;
  const c = rampColors(sub, key.length);
  return { unknown, rows: key.map((k, i) => ({ ...k, color: own?.[i] || c[i] })) };
}
const classColor = (cls, v) => {
  if (v == null || v < 0) return cls.unknown;
  let out = cls.rows[0].color;
  for (const r of cls.rows) if (v >= r.lo) out = r.color;
  return out;
};

// The words for a layer: its key title, what a mark is, and its credit line.
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
// "Apr 25-28, 2011", "Jan 1 - Dec 31, 2025", "Nov 30, 2024 - Jan 2, 2025".
export function spanWords(from, to) {
  const a = parseDay(from);
  const b = parseDay(to);
  if (!a || !b) return '';
  if (a.y === b.y && a.mo === 1 && a.dy === 1 && b.mo === 12 && b.dy === 31) return `${a.y}`;
  if (a.y !== b.y) return a.mo === 1 && a.dy === 1 && b.mo === 12 && b.dy === 31 ? `${a.y}-${b.y}` : `${MONTHS[a.mo - 1]} ${a.dy}, ${a.y} - ${MONTHS[b.mo - 1]} ${b.dy}, ${b.y}`;
  if (a.mo === b.mo) return a.dy === b.dy ? `${MONTHS[a.mo - 1]} ${a.dy}, ${a.y}` : `${MONTHS[a.mo - 1]} ${a.dy}-${b.dy}, ${a.y}`;
  return `${MONTHS[a.mo - 1]} ${a.dy} - ${MONTHS[b.mo - 1]} ${b.dy}, ${a.y}`;
}

// The words for a layer: its key title, its scope (when, where, what's left
// out), what a mark is, and its credit line.
export function eventWords(spec, data) {
  const h = spec.hazard;
  const n = data?.total ?? 0;
  const scale = data && h === 'tornado' ? (data.items.some((x) => x.ef) ? (data.items.some((x) => !x.ef) ? '(E)F' : 'EF') : 'F') : 'EF';
  const min = spec.min == null || spec.min === '' ? null : Number(spec.min);
  const minText = min == null ? '' : h === 'tornado' ? `${scale}${min} or stronger` : h === 'hail' ? `${min} in. or larger` : `${min} mph or more`;
  const place = (spec.states || []).map((st) => STATE_NAMES[st] || st).join(', ');
  const scope = [spanWords(spec.from, spec.to), place, minText, h === 'wind' && spec.measured ? 'measured gusts' : ''].filter(Boolean).join(' · ');
  const count = n.toLocaleString('en-US');
  if (h === 'tornado') {
    const rule = min != null && spec.states?.length ? `; the minimum applies to each tornado's rating in the chosen state${spec.states.length > 1 ? 's' : ''}, the color to its overall rating` : '';
    return {
      title: `${count} tornado${n === 1 ? '' : 'es'}, by ${scale} rating`,
      scope,
      what: 'Straight lines from start to end point (not surveyed paths)',
      credit: `Tornado tracks (${scope}): straight lines from each tornado's start to end point in the SPC records, not surveyed paths${rule}`,
      scale,
    };
  }
  if (h === 'hail')
    return {
      title: `${count} hail report${n === 1 ? '' : 's'}, by size`,
      scope,
      what: 'One dot per report (one storm can have many)',
      credit: `Hail reports (${scope}): one dot per report`,
    };
  return {
    title: `${count} ${spec.measured ? 'measured ' : ''}wind report${n === 1 ? '' : 's'}, by speed`,
    scope,
    what: spec.measured ? 'Measured gusts only (not sustained winds); one dot per report' : 'One dot per report; most speeds are estimated',
    credit: `Damaging wind reports (${scope}): one dot per report`,
  };
}

// Paints a layer's marks into a map-sized canvas c (the map renderer's own
// layers: under the map's labels, cached until the view or the records change).
// px: world point -> pixel in c. opts: { mode: 'dark'|'light' }
export function paintEvents(c, px, data, opts = {}) {
  if (!data?.items) return;
  const pr = c.getTransform?.().a || 1; // (a cache drawn at a pixel ratio: sizes in its units)
  const W = c.canvas.width / pr;
  const H = c.canvas.height / pr;
  const s = Math.min(W, H) / 1000; // sizes follow the panel
  const cls = eventClasses(data.hazard, opts.mode, opts.colors);
  const inView = ([x, y], pad) => x > -pad && x < W + pad && y > -pad && y < H + pad;
  const at = (ll) => px(lonLatToWorld(ll));
  const halo = opts.mode === 'light' ? 'rgba(255,255,255,0.85)' : 'rgba(0,0,0,0.55)';
  c.lineCap = 'round';
  if (data.hazard === 'tornado') {
    // Thicker for stronger; a dot for a tornado with no end point (or a very short track).
    for (const t of data.items) {
      const a = at(t.a);
      const b = t.b ? at(t.b) : a;
      if (!inView(a, 40 * s) && !inView(b, 40 * s)) continue;
      const w = (1.6 + Math.max(0, t.mag) * 0.9) * s * 2;
      const color = classColor(cls, t.mag);
      if (Math.hypot(b[0] - a[0], b[1] - a[1]) < w) {
        c.beginPath();
        c.arc(a[0], a[1], w * 0.75, 0, Math.PI * 2);
        c.fillStyle = halo;
        c.fill();
        c.beginPath();
        c.arc(a[0], a[1], w * 0.6, 0, Math.PI * 2);
        c.fillStyle = color;
        c.fill();
        continue;
      }
      c.beginPath();
      c.moveTo(a[0], a[1]);
      c.lineTo(b[0], b[1]);
      c.strokeStyle = halo;
      c.lineWidth = w + 2.4 * s;
      c.stroke();
      c.strokeStyle = color;
      c.lineWidth = w;
      c.stroke();
    }
  } else {
    // Dots: smaller when there are many, so clusters still read as places.
    const r = Math.max(1.6, Math.min(5, 5 - Math.log10(Math.max(1, data.items.length)) * 0.9)) * s * 1.6;
    c.lineWidth = Math.max(0.6, 0.7 * s);
    c.strokeStyle = halo;
    for (const x of data.items) {
      const p = at(x.p);
      if (!inView(p, r)) continue;
      c.beginPath();
      c.arc(p[0], p[1], r, 0, Math.PI * 2);
      c.fillStyle = classColor(cls, x.v);
      c.fill();
      c.stroke();
    }
  }
}

// Every layer's key, stacked in the panel's upper left. list: [{ data, spec }].
export function drawEventKeys(ctx, box, list, opts = {}) {
  const s = Math.min(box.w, box.h) / 1000;
  let y = box.y + 14 * s;
  for (const { data, spec, colors } of list) y = drawEventKey(ctx, box, y, data, spec, eventClasses(data.hazard, opts.mode, colors), opts) + 10 * s;
}

// The key in the panel's upper left (the panel's credit runs along its bottom): what's drawn, what a mark is, the classes.
function drawEventKey(ctx, box, y, data, spec, cls, opts) {
  const s = Math.min(box.w, box.h) / 1000;
  const words = eventWords(spec, data);
  const font = opts.font || 'Inter, system-ui, sans-serif';
  const px = Math.max(11, 26 * s);
  const pad = 14 * s;
  // Only the classes this layer can show (above its minimum; unrated or not given only with no minimum).
  const min = spec.min == null || spec.min === '' ? null : Number(spec.min);
  const rows = (data.hazard === 'tornado' ? cls.rows.map((r) => ({ ...r, label: `${words.scale}${r.label}` })) : cls.rows).filter((r, i, all) => min == null || (all[i + 1] ? all[i + 1].lo > min : true));
  const items = min == null ? [...rows, { label: data.hazard === 'tornado' ? 'Unrated' : 'Not given', color: cls.unknown }] : rows;
  ctx.save();
  ctx.font = `800 ${px}px ${font}`;
  const titleW = ctx.measureText(words.title).width;
  ctx.font = `500 ${px * 0.8}px ${font}`;
  const whatW = Math.max(ctx.measureText(words.what).width, ctx.measureText(words.scope).width);
  ctx.font = `600 ${px * 0.85}px ${font}`;
  const itemW = items.map((it) => px * 1.2 + ctx.measureText(it.label).width + px * 0.9);
  const maxW = box.w - pad * 4;
  // Classes in rows that fit the panel.
  const lines = [[]];
  let lw = 0;
  items.forEach((it, i) => {
    if (lw + itemW[i] > maxW && lines.at(-1).length) {
      lines.push([]);
      lw = 0;
    }
    lines.at(-1).push(i);
    lw += itemW[i];
  });
  const w = Math.min(maxW, Math.max(titleW, whatW, ...lines.map((l) => l.reduce((t, i) => t + itemW[i], 0)))) + pad * 2;
  const h = pad * 2 + px * 1.35 + px * 1.1 * 2 + lines.length * px * 1.3;
  const x = box.x + pad;
  const light = opts.mode === 'light';
  ctx.fillStyle = light ? 'rgba(255,255,255,0.94)' : 'rgba(8,12,22,0.92)';
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 10 * s);
  ctx.fill();
  const ink = light ? '#111827' : '#ffffff';
  const sub = light ? '#4b5563' : 'rgba(255,255,255,0.75)';
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  ctx.fillStyle = ink;
  ctx.font = `800 ${px}px ${font}`;
  ctx.fillText(words.title, x + pad, y + pad, w - pad * 2);
  ctx.fillStyle = sub;
  ctx.font = `500 ${px * 0.8}px ${font}`;
  ctx.fillText(words.scope, x + pad, y + pad + px * 1.35, w - pad * 2);
  ctx.fillText(words.what, x + pad, y + pad + px * 2.45, w - pad * 2);
  ctx.font = `600 ${px * 0.85}px ${font}`;
  lines.forEach((l, j) => {
    let cx = x + pad;
    const cy = y + pad + px * 3.65 + j * px * 1.3;
    for (const i of l) {
      const it = items[i];
      ctx.fillStyle = it.color;
      if (data.hazard === 'tornado') ctx.fillRect(cx, cy + px * 0.3, px * 0.95, Math.max(2, px * 0.28));
      else {
        ctx.beginPath();
        ctx.arc(cx + px * 0.45, cy + px * 0.45, px * 0.36, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = ink;
      ctx.fillText(it.label, cx + px * 1.2, cy);
      cx += itemW[i];
    }
  });
  ctx.restore();
  return y + h;
}
