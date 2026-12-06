// Automatic cameras for a replay map. Pure: given the warnings, the clock and the map's own framing
// (its "overview"), the view at any video time. Every mode is computed on a grid of video times,
// then smoothed over time (a Gaussian in center and in zoom, on a log scale), so the camera never
// jumps, and the same video time always gives the same view (preview equals export).
//
// Modes:
//   fixed   the map's own view (and its keyframes): nothing automatic
//   follow  frames the warnings in effect, gently (the whole event's overview when there are none)
//   focus   the overview, drifting toward where new warnings are being issued
//   tour    the overview, then a close look at each significant warning (PDS, emergency, or the
//           first with a tornado observed), then back; the opening and closing stay on the overview

import { lonLatToWorld, worldToLonLat } from '../projection.js';
import { stepAt } from './lifecycle.js';

export const CAMERA_MODES = [
  ['fixed', 'Fixed (or your keyframes)'],
  ['follow', 'Follow the warnings'],
  ['focus', 'Drift toward new warnings'],
  ['tour', 'Overview, then highlights'],
];

const DT = 0.2; // seconds of video between samples
const GLIDE = 1.8; // seconds of video a tour takes to glide in, and out
const rectOf = (polys) => {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const p of polys)
    for (const q of p || []) {
      const [x, y] = lonLatToWorld(q);
      if (x < x0) x0 = x;
      if (y < y0) y0 = y;
      if (x > x1) x1 = x;
      if (y > y1) y1 = y;
    }
  return x0 === Infinity ? null : { x0, y0, x1, y1 };
};
const rectOfView = (v) => {
  const [x0, y0] = lonLatToWorld([v.w, v.s]);
  const [x1, y1] = lonLatToWorld([v.e, v.n]);
  return { x0, y0, x1, y1 };
};
// A rect as a camera for an aspect (w / h): center and the world width shown (log).
const camOf = (r, aspect, pad = 1) => {
  const w = Math.max(r.x1 - r.x0, (r.y1 - r.y0) * aspect) * pad;
  return { cx: (r.x0 + r.x1) / 2, cy: (r.y0 + r.y1) / 2, lw: Math.log(Math.max(1e-6, w)) };
};
const mix = (a, b, f) => ({ cx: a.cx + (b.cx - a.cx) * f, cy: a.cy + (b.cy - a.cy) * f, lw: a.lw + (b.lw - a.lw) * f });
const smooth = (f) => f * f * (3 - 2 * f);

// The significant moments of a replay: [{ at (event ms), life, why }], in time order. A warning
// counts once, at the first statement that made it significant.
export function highlights(lives, { max = 6 } = {}) {
  const out = [];
  for (const l of lives) {
    const s = l.steps.find((x) => x.damage === 'CATASTROPHIC') || l.steps.find((x) => x.damage === 'CONSIDERABLE');
    if (s) out.push({ at: s.at, life: l, why: s.damage === 'CATASTROPHIC' ? 'emergency' : 'pds' });
  }
  // Without PDS or emergencies: the first few warnings with a tornado observed.
  if (!out.length)
    for (const l of lives) {
      const s = l.steps.find((x) => x.tornado === 'OBSERVED');
      if (s) out.push({ at: s.at, life: l, why: 'observed' });
    }
  return out.sort((a, b) => a.at - b.at).slice(0, max);
}

// replay: { lives, playback (pb), moment(v) -> { part, t }, vOf(ms) -> v, length() }
// overview: the map's own view { w, s, e, n }; aspect: the map's width / height.
export function createCamera(replay, { mode = 'fixed', overview, aspect = 16 / 9, minSpan = 4.2, sigma = null } = {}) {
  if (mode === 'fixed' || !overview) return null;
  const ov = camOf(rectOfView(overview), aspect);
  const len = replay.length();
  const n = Math.max(2, Math.ceil(len / DT) + 1);
  const minLw = Math.log(minSpan);
  const fit = (r, pad) => {
    const c = camOf(r, aspect, pad);
    return { ...c, lw: Math.min(ov.lw, Math.max(minLw, c.lw)) };
  };
  const hl = mode === 'tour' ? highlights(replay.lives).map((h) => ({ ...h, v: replay.vOf(h.at) })) : [];
  // Visits: highlights within an hour and a few degrees of each other are one visit, framing all of them. A visit
  // glides in (GLIDE seconds) to arrive as its first warning is issued, stays until 2.4 s after its last
  // (never past the end of its warnings), and glides out. One that would overlap the
  // visit before is left out, not delayed: a late arrival would show warnings already over.
  const groups = [];
  const span = (ls) => {
    const r = rectOf(ls.map((h) => h.life.steps[0].polygon));
    return r ? Math.max(r.x1 - r.x0, r.y1 - r.y0) : 0;
  };
  for (const h of hl) {
    const g = groups[groups.length - 1];
    // Near in time (an hour) and in place (all of them within about 4 degrees).
    if (g && h.at - g[g.length - 1].at <= 60 * 60e3 && span([...g, h]) <= 4) g.push(h);
    else groups.push([h]);
  }
  const plan = [];
  for (const g of groups) {
    const prev = plan[plan.length - 1];
    const v0 = g[0].v;
    const v1 = g[g.length - 1].v;
    const start = v0 - GLIDE;
    if (prev && start < prev.end + 0.3) continue;
    const ends = Math.max(...g.map((h) => (h.life.ends != null ? replay.vOf(h.life.ends) : h.v + 2.4)));
    const close = Math.max(v1 + 0.6, Math.min(v1 + 2.4, ends));
    plan.push({ lives: g.map((h) => h.life), v: v0, start, end: close + GLIDE, why: g.map((h) => h.why) });
  }
  const raw = [];
  for (let i = 0; i < n; i++) {
    const v = i * DT;
    const m = replay.moment(v);
    if (m.part !== 'replay') {
      raw.push(ov);
      continue;
    }
    const t = m.t;
    if (mode === 'follow') {
      const act = replay.lives.map((l) => stepAt(l, t)).filter((s) => s?.polygon);
      const r = rectOf(act.map((s) => s.polygon));
      raw.push(r ? fit(r, 1.8) : ov);
    } else if (mode === 'focus') {
      // Warnings issued in the last 40 minutes, the newest weighing most: lean toward them, a little closer.
      let wx = 0;
      let wy = 0;
      let ws = 0;
      for (const l of replay.lives) {
        const age = (t - l.issued) / 60e3;
        if (age < 0 || age > 40) continue;
        const r = rectOf([l.steps[0]?.polygon]);
        if (!r) continue;
        const w = 1 - age / 40;
        wx += ((r.x0 + r.x1) / 2) * w;
        wy += ((r.y0 + r.y1) / 2) * w;
        ws += w;
      }
      if (!ws) raw.push(ov);
      else {
        const k = Math.min(1, ws / 2) * 0.55;
        raw.push({ cx: ov.cx + (wx / ws - ov.cx) * k, cy: ov.cy + (wy / ws - ov.cy) * k, lw: ov.lw - Math.log(1.6) * Math.min(1, ws / 2) });
      }
    } else {
      // tour
      const p = plan.find((x) => v >= x.start && v <= x.end);
      if (!p) raw.push(ov);
      else {
        // Every warning of the visit, as issued (the frame holds still while their polygons update).
        const r = rectOf(p.lives.map((l) => l.steps[0].polygon));
        const close = r ? fit(r, 3.2) : ov;
        const f = v < p.v ? smooth((v - p.start) / GLIDE) : v > p.end - GLIDE ? smooth((p.end - v) / GLIDE) : 1;
        raw.push(mix(ov, close, Math.max(0, Math.min(1, f))));
      }
    }
  }
  // Smoothed over time (follow the most: warnings come and go).
  const sg = sigma ?? (mode === 'follow' ? 1.6 : mode === 'focus' ? 1.2 : 0.35);
  const R = Math.ceil((sg * 3) / DT);
  const wts = Array.from({ length: R * 2 + 1 }, (_, j) => Math.exp(-(((j - R) * DT) ** 2) / (2 * sg * sg)));
  const path = raw.map((_, i) => {
    let cx = 0;
    let cy = 0;
    let lw = 0;
    let s = 0;
    for (let j = -R; j <= R; j++) {
      const q = raw[Math.max(0, Math.min(n - 1, i + j))];
      const w = wts[j + R];
      cx += q.cx * w;
      cy += q.cy * w;
      lw += q.lw * w;
      s += w;
    }
    return { cx: cx / s, cy: cy / s, lw: lw / s };
  });
  // -> the view at video time v, as { w, s, e, n } (lon/lat), for this aspect.
  const viewAt = (v) => {
    const x = Math.max(0, Math.min(n - 1, v / DT));
    const i = Math.floor(x);
    const c = mix(path[i], path[Math.min(n - 1, i + 1)], x - i);
    const w = Math.exp(c.lw);
    const h = w / aspect;
    const [lw0, ls] = worldToLonLat([c.cx - w / 2, c.cy - h / 2]);
    const [le, ln] = worldToLonLat([c.cx + w / 2, c.cy + h / 2]);
    return { w: lw0, s: ls, e: le, n: ln };
  };
  viewAt.highlights = plan;
  return viewAt;
}
