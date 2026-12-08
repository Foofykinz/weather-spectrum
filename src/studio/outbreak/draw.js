// Drawing a replay's warnings and reports on a map (world coordinates through `px`, the map's own
// mapping). Timing of the animations is in video seconds (a pulse lasts the same on screen whatever
// the replay's speed); what is drawn is decided by event time only (lifecycle.js).
//
// A warning is drawn as the NWS issued it, at its own times: its polygon of the moment (statements
// replace it), its tags of the moment. Nothing is drawn between two polygons (no tweening: that
// would be a shape nobody issued). The footprint is every polygon a warning ever had: the areas
// warned, never a tornado's path.

import { stepAt } from './lifecycle.js';
import { ugcStates } from './vtec.js';
import { lonLatToWorld } from '../projection.js';

// The default look. Colors: the NWS's tornado warning red; observed keeps the red, filled stronger
// with a white inner line; PDS (considerable damage threat) and emergency (catastrophic) are
// set apart by color, as broadcasters do, and named in the legend.
export const WARNING_LOOK = {
  colors: { warning: '#ff0000', observed: '#ff0000', pds: '#ff2bd6', emergency: '#a855f7' },
  fill: 0.16, // the fill of a warning in effect
  width: 2.5, // its line (px at 1080)
  pulse: 'ring', // a new warning: 'ring' (a circle swells from its middle), 'glow' (its outline glows), 'flash' (its fill flashes), 'none'
  pulseLen: 1.0, // seconds of video
  fadeLen: 0.8, // an ended warning fades out over this, in seconds of video
  footprint: false, // the areas warned so far, faint, under the warnings in effect
  footprintColor: '#ff5a5a',
  footprintAlpha: 0.22,
};

// The kind of a step, most serious first.
export const kindOf = (step) => (step?.damage === 'CATASTROPHIC' ? 'emergency' : step?.damage === 'CONSIDERABLE' ? 'pds' : step?.tornado === 'OBSERVED' ? 'observed' : 'warning');
export const KIND_LABEL = {
  warning: 'Tornado warning',
  observed: 'Tornado observed',
  pds: 'PDS: considerable damage threat',
  emergency: 'Tornado emergency',
};

// World rings of a polygon, cached per polygon array.
const worldRings = new WeakMap();
const ringOf = (poly) => {
  let r = worldRings.get(poly);
  if (!r) {
    r = poly.map(lonLatToWorld);
    worldRings.set(poly, r);
  }
  return r;
};
const trace = (ctx, poly, px) => {
  const r = ringOf(poly);
  ctx.beginPath();
  r.forEach((p, i) => {
    const [x, y] = px(p);
    if (i) ctx.lineTo(x, y);
    else ctx.moveTo(x, y);
  });
  ctx.closePath();
};
const rgba = (hex, a) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
};
const ease = (x) => 1 - (1 - Math.min(1, Math.max(0, x))) ** 3;

// What each warning looks like at this moment: [{ life, step, kind, polygon, alpha, pulse (0..1 or
// null), ended }]. t: event ms; v: video seconds; vOf(ms) -> video seconds of that event time.
export function warningFrame(lives, t, v, vOf, look = WARNING_LOOK) {
  const out = [];
  for (const l of lives) {
    if (t < l.issued) continue;
    const step = stepAt(l, t);
    if (step) {
      const age = v - vOf(l.issued);
      out.push({ life: l, step, kind: kindOf(step), polygon: step.polygon, alpha: 1, pulse: look.pulse !== 'none' && age >= 0 && age < look.pulseLen ? age / look.pulseLen : null, ended: false });
    } else if (l.ends != null) {
      const since = v - vOf(l.ends);
      if (since >= 0 && since < look.fadeLen) {
        const last = l.steps.filter((s) => s.at <= l.ends && s.polygon).pop() || l.steps[0];
        out.push({ life: l, step: last, kind: kindOf(last), polygon: last.polygon, alpha: 1 - ease(since / look.fadeLen), pulse: null, ended: true });
      }
    }
  }
  // The most serious drawn last (on top).
  const rank = { warning: 0, observed: 1, pds: 2, emergency: 3 };
  return out.filter((w) => w.polygon).sort((a, b) => rank[a.kind] - rank[b.kind] || a.life.issued - b.life.issued);
}

// Every polygon of the warnings issued by t (each step's), for the footprint.
export function footprintPolys(lives, t) {
  const out = [];
  for (const l of lives) {
    if (l.issued > t) continue;
    for (const s of l.steps) if (s.at <= t && s.polygon) out.push(s.polygon);
  }
  return out;
}

// A canvas the size of another, for the footprint (drawn solid, then laid down once at its
// alpha, so overlaps don't darken: one even area).
let scratch = null;
const scratchFor = (c) => {
  if (!scratch) scratch = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(c.width, c.height) : document.createElement('canvas');
  if (scratch.width !== c.width || scratch.height !== c.height) {
    scratch.width = c.width;
    scratch.height = c.height;
  }
  return scratch;
};

// Paints the warnings. ctx: the map's context (map area at 0,0); s: size scale (1 at 1080).
export function paintWarnings(ctx, px, frame, { lives, t, look = WARNING_LOOK, s = 1 }) {
  const L = { ...WARNING_LOOK, ...look, colors: { ...WARNING_LOOK.colors, ...(look.colors || {}) } };
  if (L.footprint) {
    const polys = footprintPolys(lives, t);
    if (polys.length) {
      const c = scratchFor(ctx.canvas);
      const g = c.getContext('2d');
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, c.width, c.height);
      g.setTransform(ctx.getTransform());
      g.fillStyle = L.footprintColor;
      for (const p of polys) {
        trace(g, p, px);
        g.fill();
      }
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = L.footprintAlpha;
      ctx.drawImage(c, 0, 0);
      ctx.restore();
    }
  }
  const w = L.width * s;
  for (const f of frame) {
    const col = L.colors[f.kind];
    ctx.save();
    ctx.globalAlpha = f.alpha;
    ctx.lineJoin = 'round';
    trace(ctx, f.polygon, px);
    const flash = L.pulse === 'flash' && f.pulse != null ? (1 - f.pulse) * 0.45 : 0;
    ctx.fillStyle = rgba(col, Math.min(0.85, (f.kind === 'warning' ? L.fill : f.kind === 'observed' ? L.fill * 1.9 : L.fill * 1.6) + flash));
    ctx.fill();
    // A dark edge under the color, so it reads on radar and on imagery.
    ctx.strokeStyle = 'rgba(0,0,0,0.7)';
    ctx.lineWidth = w + 3 * s;
    ctx.stroke();
    const cw = f.kind === 'warning' ? w : w * 1.35;
    if (f.kind !== 'warning') {
      // Observed, PDS and emergency: a white line just inside the color (dashed for PDS).
      ctx.save();
      ctx.clip();
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.lineWidth = cw + 2 * 1.8 * s;
      if (f.kind === 'pds') ctx.setLineDash([7 * s, 5 * s]);
      ctx.stroke();
      ctx.restore();
    }
    ctx.strokeStyle = col;
    ctx.lineWidth = cw;
    ctx.stroke();
    if (L.pulse === 'ring' && f.pulse != null) {
      // A circle swelling out from the new warning's middle and fading: a marker that says "new
      // here", plainly not a shape of the warning (an enlarged polygon would be one nobody issued).
      const r = ringOf(f.polygon).map(px);
      const xs = r.map((p) => p[0]);
      const ys = r.map((p) => p[1]);
      const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
      const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
      const span = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
      ctx.beginPath();
      ctx.arc(cx, cy, span * 0.3 + ease(f.pulse) * (span * 0.4 + 28 * s), 0, Math.PI * 2);
      ctx.setLineDash([]);
      ctx.globalAlpha = (1 - f.pulse) * 0.75;
      ctx.strokeStyle = col;
      ctx.lineWidth = (3 - f.pulse * 2) * s;
      ctx.stroke();
    } else if (L.pulse === 'glow' && f.pulse != null) {
      // A glow along the warning's own outline, fading.
      trace(ctx, f.polygon, px);
      ctx.globalAlpha = (1 - f.pulse) * 0.9;
      ctx.shadowColor = col;
      ctx.shadowBlur = 24 * s * (1 - f.pulse);
      ctx.strokeStyle = col;
      ctx.lineWidth = cw * 1.6;
      ctx.stroke();
    }
    ctx.restore();
  }
}

// Preliminary tornado reports at their documented times: each appears with a short pop and stays.
// reports: [{ lon, lat, time (Date), ... }]. vOf as above.
export const REPORT_LOOK = { color: '#ffffff', edge: '#111827', size: 9, pop: 0.6, label: 'Preliminary tornado report' };
export function paintReports(ctx, px, reports, { t, v, vOf, look = REPORT_LOOK, s = 1 }) {
  const L = { ...REPORT_LOOK, ...look };
  for (const r of reports) {
    const at = +r.time;
    if (at > t) continue;
    const age = v - vOf(at);
    const pop = age >= 0 && age < L.pop ? 1 + (1 - ease(age / L.pop)) * 0.8 : 1;
    const [x, y] = px(lonLatToWorld([r.lon, r.lat]));
    const z = L.size * s * pop;
    // An upside-down triangle (the usual mark for a tornado report), white with a dark edge.
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(x - z, y - z * 0.8);
    ctx.lineTo(x + z, y - z * 0.8);
    ctx.lineTo(x, y + z * 0.9);
    ctx.closePath();
    ctx.lineJoin = 'round';
    ctx.lineWidth = 3 * s;
    ctx.strokeStyle = L.edge;
    ctx.stroke();
    ctx.fillStyle = L.color;
    ctx.fill();
    ctx.restore();
  }
}

// ---------- The replay's own elements.

// The timeline: the event's range from left to right in event time (not video time: a hold or a
// slow passage doesn't stretch it), a tick at each warning's issuance (taller for PDS and
// emergencies), the part already played brighter, the playhead, and the start and end times.
// r: the replay (replay.js); v: video seconds; k: style scale.
export function paintTimeline(ctx, b, r, v, st = {}, k = 1) {
  const pb = r.playback;
  const t = r.moment(v).t;
  const L = { ...WARNING_LOOK.colors, ...(st.colors || {}) };
  const size = (st.size || 20) * k;
  const color = st.color || '#f8fafc';
  const accent = st.accent || '#ff3b3b';
  const x0 = b.x;
  const x1 = b.x + b.w;
  const yLine = b.y + b.h * 0.55;
  const X = (ms) => x0 + ((ms - pb.start) / Math.max(1, pb.end - pb.start)) * (x1 - x0);
  ctx.save();
  ctx.lineCap = 'round';
  ctx.globalAlpha = 0.35;
  ctx.strokeStyle = color;
  ctx.lineWidth = 2 * k;
  ctx.beginPath();
  ctx.moveTo(x0, yLine);
  ctx.lineTo(x1, yLine);
  ctx.stroke();
  ctx.globalAlpha = 0.9;
  ctx.beginPath();
  ctx.moveTo(x0, yLine);
  ctx.lineTo(Math.max(x0, Math.min(x1, X(t))), yLine);
  ctx.stroke();
  for (const l of r.tornado) {
    if (l.issued < pb.start || l.issued > pb.end) continue;
    const kind = kindOf(l.steps.find((s) => s.damage === 'CATASTROPHIC') || l.steps.find((s) => s.damage === 'CONSIDERABLE') || l.steps[0]);
    const big = kind === 'pds' || kind === 'emergency';
    const x = X(l.issued);
    const done = l.issued <= t;
    ctx.globalAlpha = done ? 1 : 0.3;
    ctx.strokeStyle = big ? L[kind] : accent;
    ctx.lineWidth = (big ? 3 : 2) * k;
    const hh = (big ? 0.42 : 0.26) * b.h;
    ctx.beginPath();
    ctx.moveTo(x, yLine - hh);
    ctx.lineTo(x, yLine + hh * 0.35);
    ctx.stroke();
  }
  // The playhead.
  const px0 = Math.max(x0, Math.min(x1, X(t)));
  ctx.globalAlpha = 1;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(px0, yLine, 5 * k, 0, Math.PI * 2);
  ctx.fill();
  if (st.labels !== false && b.h >= 30 * k) {
    ctx.font = `600 ${Math.round(size * 0.8)}px Inter, system-ui, sans-serif`;
    ctx.fillStyle = color;
    ctx.globalAlpha = 0.7;
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    const lab = (ms) => new Date(ms).toLocaleTimeString('en-US', { timeZone: r.zone, hour: 'numeric', minute: '2-digit' });
    ctx.fillText(lab(pb.start), x0, yLine + 8 * k);
    ctx.textAlign = 'right';
    ctx.fillText(`${lab(pb.end)} ${new Date(pb.end).toLocaleTimeString('en-US', { timeZone: r.zone, timeZoneName: 'short' }).split(' ').pop()}`, x1, yLine + 8 * k);
  }
  ctx.restore();
}

// The legend: each kind of warning this event had, preliminary reports if shown, and the radar's
// reflectivity colors (the IEM composite's own table) when asked. stops: [[dBZ, color]].
export function paintLegend(ctx, b, r, st = {}, k = 1, { stops = null, look = {}, max = null, ticks = [0, 20, 40, 60], units = '' } = {}) {
  const rows = r.legendRows();
  const L = { ...WARNING_LOOK.colors, ...(look.colors || {}) };
  const size = (st.size || 20) * k;
  const color = st.color || 'rgba(226,232,240,0.85)';
  ctx.save();
  ctx.font = `600 ${Math.round(size)}px Inter, system-ui, sans-serif`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  const sw = size * 1.4;
  // Where each row goes: left to right, wrapping, from the box's top left.
  let x = b.x;
  let y = b.y + size * 0.8;
  const at = [];
  for (const row of rows) {
    const w = sw + 10 * k + ctx.measureText(row.label).width + 26 * k;
    if (x + w > b.x + b.w && x > b.x) {
      x = b.x;
      y += size * 1.7;
    }
    at.push({ row, x, y, w });
    x += w;
  }
  // center (set by a starting point: library/starts.js): each line centred, the lines in the middle
  // of the box. (Without it, as it always was: from the top left.)
  if (st.center && at.length && !stops?.length) {
    const lines = [...new Set(at.map((p) => p.y))];
    const tall = (lines.length - 1) * size * 1.7 + size * 1.6;
    const dy = Math.max(0, (b.h - tall) / 2);
    for (const ly of lines) {
      const on = at.filter((p) => p.y === ly);
      const wide = on.reduce((t, p) => t + p.w, 0) - 26 * k;
      const dx = Math.max(0, (b.w - wide) / 2);
      for (const p of on) Object.assign(p, { x: p.x + dx, y: p.y + dy });
    }
  }
  for (const { row, x, y } of at) {
    const label = row.label;
    if (row.kind === 'report') {
      const z = size * 0.45;
      const cx = x + sw / 2;
      ctx.beginPath();
      ctx.moveTo(cx - z, y - z * 0.8);
      ctx.lineTo(cx + z, y - z * 0.8);
      ctx.lineTo(cx, y + z * 0.9);
      ctx.closePath();
      ctx.fillStyle = REPORT_LOOK.color;
      ctx.strokeStyle = REPORT_LOOK.edge;
      ctx.lineWidth = 2 * k;
      ctx.stroke();
      ctx.fill();
    } else {
      const col = L[row.kind];
      const h = size * 0.85;
      ctx.fillStyle = rgba(col, row.kind === 'warning' ? 0.25 : 0.4);
      ctx.fillRect(x, y - h / 2, sw, h);
      if (row.kind !== 'warning') {
        ctx.strokeStyle = 'rgba(255,255,255,0.9)';
        ctx.lineWidth = 1.5 * k;
        if (row.kind === 'pds') ctx.setLineDash([4 * k, 3 * k]);
        ctx.strokeRect(x + 3 * k, y - h / 2 + 3 * k, sw - 6 * k, h - 6 * k);
        ctx.setLineDash([]);
      }
      ctx.strokeStyle = col;
      ctx.lineWidth = 2.5 * k;
      ctx.strokeRect(x, y - h / 2, sw, h);
    }
    ctx.fillStyle = color;
    ctx.fillText(label, x + sw + 10 * k, y);
  }
  if (stops?.length) {
    // Reflectivity: a bar of the table's colors with a few values under it.
    y += size * 1.5;
    const bw = Math.min(b.w, 520 * k);
    const bh = size * 0.6;
    const lo = stops[0][0];
    const hi = max ?? stops[stops.length - 1][0] + 2.5;
    const X = (dbz) => b.x + ((dbz - lo) / (hi - lo)) * bw;
    stops.forEach(([v0, c], i) => {
      const v1 = stops[i + 1]?.[0] ?? hi;
      ctx.fillStyle = c;
      ctx.fillRect(X(v0), y, X(v1) - X(v0) + 0.5, bh);
    });
    ctx.font = `600 ${Math.round(size * 0.75)}px Inter, system-ui, sans-serif`;
    ctx.fillStyle = color;
    ctx.textBaseline = 'top';
    for (const v0 of ticks) if (v0 >= lo && v0 <= hi) {
      ctx.textAlign = 'center';
      ctx.fillText(String(v0), X(v0), y + bh + 4 * k);
    }
    // What the bar measures: beside it when there's room, else under the values (never on them).
    const what = units || 'dBZ, reflectivity';
    ctx.textAlign = 'left';
    if (X(hi) + 10 * k + ctx.measureText(what).width <= b.x + b.w) ctx.fillText(what, X(hi) + 10 * k, y - size * 0.1);
    else ctx.fillText(what, b.x, y + bh + 6 * k + size * 0.85);
  }
  ctx.restore();
}

// ---------- A time frame's warnings, all at once (the still graphic).
// Each warning's area as issued (its first polygon: later statements only take area away), colored
// by its kind or by when it was issued. In kind mode the parts carrying a tag are drawn over it
// with that tag's polygon (the statement's own area), so an upgrade is never painted onto area it
// didn't cover. Earliest first, so later warnings lie on top.
export const TIME_RAMP = ['#ffe14d', '#ffa431', '#f75a4f', '#d2368f', '#8a3fd6'];
export function rampColor(f, ramp = TIME_RAMP) {
  const x = Math.min(1, Math.max(0, f)) * (ramp.length - 1);
  const i = Math.min(ramp.length - 2, Math.floor(x));
  const a = parseInt(ramp[i].slice(1), 16);
  const b = parseInt(ramp[i + 1].slice(1), 16);
  const k = x - i;
  const mix = (sh) => Math.round(((a >> sh) & 255) + (((b >> sh) & 255) - ((a >> sh) & 255)) * k);
  return `#${((mix(16) << 16) | (mix(8) << 8) | mix(0)).toString(16).padStart(6, '0')}`;
}
export function paintAll(ctx, px, lives, { range, look = {}, s = 1 }) {
  const L = { ...WARNING_LOOK, ...look, colors: { ...WARNING_LOOK.colors, ...(look.colors || {}) } };
  const byTime = look.colorBy === 'time';
  const span = Math.max(1, range.end - range.start);
  const fill = look.allFill ?? (byTime ? 0.34 : 0.22);
  const w = (look.allWidth ?? 1.6) * s;
  const list = lives.filter((l) => l.steps[0]?.polygon).slice().sort((a, b) => a.issued - b.issued);
  ctx.save();
  ctx.lineJoin = 'round';
  for (const l of list) {
    const col = byTime ? rampColor((l.issued - range.start) / span, look.ramp || TIME_RAMP) : L.colors.warning;
    trace(ctx, l.steps[0].polygon, px);
    ctx.fillStyle = rgba(col, fill);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.55)';
    ctx.lineWidth = w + 2 * s;
    ctx.stroke();
    ctx.strokeStyle = col;
    ctx.lineWidth = w;
    ctx.stroke();
  }
  if (!byTime) {
    // The tagged areas, most serious on top: each step's own polygon under its tag.
    const rank = { observed: 1, pds: 2, emergency: 3 };
    const tagged = [];
    for (const l of list)
      for (const st of l.steps) {
        const k = kindOf(st);
        if (k !== 'warning' && st.polygon && !st.ended) tagged.push({ k, poly: st.polygon, at: st.at });
      }
    tagged.sort((a, b) => rank[a.k] - rank[b.k] || a.at - b.at);
    for (const x of tagged) {
      const col = L.colors[x.k];
      trace(ctx, x.poly, px);
      ctx.fillStyle = rgba(col, x.k === 'observed' ? 0.2 : 0.26);
      ctx.fill();
      ctx.save();
      ctx.clip();
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.lineWidth = w * 1.2 + 3 * s;
      if (x.k === 'pds') ctx.setLineDash([6 * s, 4 * s]);
      ctx.stroke();
      ctx.restore();
      ctx.strokeStyle = col;
      ctx.lineWidth = w * 1.3;
      ctx.stroke();
    }
  }
  ctx.restore();
}

// Warnings issued per hour (local, in the replay's zone) or per day, as [{ at, label, n }].
// `per`: 'hour' | 'day' | 'auto' (hours for a frame of up to 2 days).
export function binsOf(r, per = 'auto') {
  const { start, end } = r.playback;
  const z = r.zone;
  const byDay = per === 'day' || (per === 'auto' && end - start > 2 * 864e5 + 3600e3);
  const parts = (ms) => Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: z, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit' }).formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  const keyOfT = (ms) => {
    const p = parts(ms);
    return byDay ? `${p.year}-${p.month}-${p.day}` : `${p.year}-${p.month}-${p.day}T${p.hour}`;
  };
  // The bins: one per local hour (or day) the frame touches, in order, each starting at its first instant.
  const bins = [];
  const index = new Map();
  const step = byDay ? 3600e3 : 15 * 60e3;
  for (let t = start; t < end; t += step) {
    const k = keyOfT(t);
    if (!index.has(k)) {
      index.set(k, bins.length);
      bins.push({ key: k, at: t, n: 0 });
    }
  }
  for (const l of r.tornado) {
    const i = index.get(keyOfT(l.issued));
    if (i != null) bins[i].n++;
  }
  for (const b of bins) {
    const d = new Date(b.at);
    b.label = byDay ? d.toLocaleDateString('en-US', { timeZone: z, weekday: 'short', month: 'short', day: 'numeric' }) : d.toLocaleTimeString('en-US', { timeZone: z, hour: 'numeric' }).replace(':00', '').replace(' AM', 'a').replace(' PM', 'p');
  }
  return { bins, per: byDay ? 'day' : 'hour' };
}

// Bars: warnings issued per hour (or day). Colors follow the map's (the time ramp, or the warning red).
export function paintBars(ctx, b, r, st = {}, k = 1, { look = {} } = {}) {
  const { bins, per } = binsOf(r, st.per || 'auto');
  if (!bins.length) return;
  const size = (st.size || 20) * k;
  const color = st.color || 'rgba(226,232,240,0.85)';
  const byTime = look.colorBy === 'time';
  const max = Math.max(1, ...bins.map((x) => x.n));
  const labH = size * 1.4;
  const topH = size * 1.3;
  const x0 = b.x;
  const y0 = b.y + topH;
  const hh = Math.max(4, b.h - labH - topH);
  const bw = b.w / bins.length;
  const gap = Math.min(6 * k, bw * 0.18);
  const span = Math.max(1, r.playback.end - r.playback.start);
  ctx.save();
  // A baseline.
  ctx.strokeStyle = color;
  ctx.globalAlpha = 0.35;
  ctx.lineWidth = 1.5 * k;
  ctx.beginPath();
  ctx.moveTo(x0, y0 + hh + 0.5);
  ctx.lineTo(x0 + b.w, y0 + hh + 0.5);
  ctx.stroke();
  ctx.globalAlpha = 1;
  const peak = bins.reduce((a, x) => (x.n > a.n ? x : a), bins[0]);
  bins.forEach((x, i) => {
    if (!x.n) return;
    const h = (x.n / max) * hh;
    const mid = per === 'day' ? x.at + 12 * 3600e3 : x.at + 1800e3;
    ctx.fillStyle = byTime ? rampColor((mid - r.playback.start) / span, look.ramp || TIME_RAMP) : st.accent || '#ff3b3b';
    ctx.fillRect(x0 + i * bw + gap / 2, y0 + hh - h, bw - gap, h);
  });
  ctx.font = `700 ${Math.round(size * 0.85)}px Inter, system-ui, sans-serif`;
  ctx.textBaseline = 'bottom';
  ctx.textAlign = 'center';
  ctx.fillStyle = color;
  // The count over the busiest bar (and over every bar when there's room).
  const room = bw > size * 1.6;
  bins.forEach((x, i) => {
    if (!x.n || (!room && x !== peak)) return;
    ctx.fillText(String(x.n), x0 + i * bw + bw / 2, y0 + hh - (x.n / max) * hh - 4 * k);
  });
  // Labels under: every bin when there's room, else every 3rd (hours) or as many as fit.
  ctx.font = `600 ${Math.round(size * 0.75)}px Inter, system-ui, sans-serif`;
  ctx.textBaseline = 'top';
  ctx.globalAlpha = 0.75;
  const wLab = Math.max(...bins.map((x) => ctx.measureText(x.label).width)) + 8 * k;
  const every = Math.max(1, Math.ceil(wLab / bw), per === 'hour' && bins.length > 12 ? 3 : 1);
  bins.forEach((x, i) => {
    if (i % every) return;
    ctx.fillText(x.label, x0 + i * bw + bw / 2, y0 + hh + 6 * k);
  });
  ctx.restore();
}

// The states warned, most warnings first: a row each, a bar and the count. (A warning that covers
// two states counts in each, so the rows can add up to more than the total.)
export function statesOf(r) {
  const n = new Map();
  for (const l of r.tornado) for (const s of new Set(l.steps.flatMap((x) => ugcStates(x.ugc)))) n.set(s, (n.get(s) || 0) + 1);
  return [...n.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}
export function paintStates(ctx, b, r, st = {}, k = 1, { names = {} } = {}) {
  const rows = statesOf(r);
  if (!rows.length) return;
  const size = (st.size || 22) * k;
  const color = st.color || '#f8fafc';
  const rowH = size * 1.75;
  const fit = Math.max(1, Math.floor(b.h / rowH));
  const shown = rows.slice(0, Math.min(st.max || 8, fit));
  const max = shown[0][1];
  ctx.save();
  ctx.font = `700 ${Math.round(size)}px Inter, system-ui, sans-serif`;
  const nameW = Math.min(b.w * 0.42, Math.max(...shown.map(([s]) => ctx.measureText(names[s] || s).width)) + 14 * k);
  const numW = ctx.measureText(String(max)).width + 12 * k;
  const barW = Math.max(10, b.w - nameW - numW);
  ctx.textBaseline = 'middle';
  shown.forEach(([s, n], i) => {
    const y = b.y + i * rowH + rowH / 2;
    ctx.fillStyle = color;
    ctx.textAlign = 'left';
    ctx.globalAlpha = 0.92;
    ctx.fillText(names[s] || s, b.x, y);
    ctx.globalAlpha = 1;
    ctx.fillStyle = st.accent || '#ff3b3b';
    const w = (n / max) * barW;
    ctx.fillRect(b.x + nameW, y - size * 0.38, w, size * 0.76);
    ctx.fillStyle = color;
    ctx.fillText(String(n), b.x + nameW + w + 8 * k, y);
  });
  ctx.restore();
}

// The time legend: the ramp, from the frame's start to its end, with the times under it.
export function paintTimeLegend(ctx, b, r, st = {}, k = 1, { look = {} } = {}) {
  const size = (st.size || 20) * k;
  const color = st.color || 'rgba(226,232,240,0.85)';
  const { start, end } = r.playback;
  const ramp = look.ramp || TIME_RAMP;
  ctx.save();
  ctx.font = `600 ${Math.round(size)}px Inter, system-ui, sans-serif`;
  ctx.textBaseline = 'top';
  ctx.fillStyle = color;
  ctx.textAlign = 'left';
  // center (a starting point's): the title and bar in the middle of the box, as tall as they are.
  const top = st.center ? b.y + Math.max(0, (b.h - size * 3.1) / 2) : b.y;
  ctx.fillText(st.title || 'When each warning was issued', b.x, top);
  const y = top + size * 1.5;
  const bh = size * 0.7;
  const g = ctx.createLinearGradient(b.x, 0, b.x + b.w, 0);
  ramp.forEach((c, i) => g.addColorStop(i / (ramp.length - 1), c));
  ctx.fillStyle = g;
  ctx.fillRect(b.x, y, b.w, bh);
  ctx.font = `600 ${Math.round(size * 0.8)}px Inter, system-ui, sans-serif`;
  ctx.fillStyle = color;
  const multi = end - start > 864e5 + 3600e3;
  const lab = (ms) => (multi ? new Date(ms).toLocaleDateString('en-US', { timeZone: r.zone, month: 'short', day: 'numeric' }) : new Date(ms).toLocaleTimeString('en-US', { timeZone: r.zone, hour: 'numeric', minute: '2-digit' }));
  // As many labels as fit (4 spans, else 2, else the ends).
  const fits = (n) => {
    let w = 0;
    for (let i = 0; i <= n; i++) w += ctx.measureText(lab(start + ((end - start) * i) / n)).width + 24 * k;
    return w <= b.w;
  };
  const n = [4, 2, 1].find(fits) || 1;
  for (let i = 0; i <= n; i++) {
    const t = start + ((end - start) * i) / n;
    ctx.textAlign = i === 0 ? 'left' : i === n ? 'right' : 'center';
    ctx.fillText(lab(t), b.x + (b.w * i) / n, y + bh + 5 * k);
  }
  ctx.restore();
}
