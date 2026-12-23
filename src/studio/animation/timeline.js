// Animation Corner timeline: video seconds -> what the data shows.
//
// A timeline is a list of segments laid end to end:
//   { kind: 'intro', dur }                 data clock parked at the start, intro text
//   { kind: 'run', dur, from, to, warp? }  data time sweeps from -> to (ms, UTC)
//   { kind: 'reveal', dur, stage, hold? }  a category reveal step (data parked at its end)
//   { kind: 'hold', dur }                  parked at the end (final frame held)
//   { kind: 'outro', dur }                 closing summary over the final state
//
// at(t) is a pure function of t (no playback history), so a project rendered at
// the same t always shows the same weather, in preview, scrubbing and export.
//
// warp: optional inactive-period compression. weights[i] for equal data steps
// across [from, to]; video time is spent in proportion to weight, so quiet
// stretches pass quickly. Uneven time is flagged (state.compressed) so the UI
// can say so on screen. Weights must come from the data (activity), never
// from randomness.
//
// Pure module: tested in Node (scripts/test-animation.mjs).

export function buildTimeline(segments) {
  const segs = [];
  let t = 0;
  for (const s of segments) {
    const dur = Math.max(0, +s.dur || 0);
    if (!dur && s.kind !== 'run') continue;
    const seg = { ...s, dur, t0: t, t1: t + dur };
    if (s.kind === 'run') {
      if (!(s.to > s.from)) throw new Error('A run segment needs to > from.');
      seg.cum = s.warp ? warpTable(s.warp) : null;
    }
    segs.push(seg);
    t += dur;
  }
  const total = t;
  const run = segs.find((s) => s.kind === 'run') || null;
  const first = run ? run.from : 0;
  const last = [...segs].reverse().find((s) => s.kind === 'run')?.to ?? first;

  function at(tIn) {
    const tt = Math.max(0, Math.min(total, Number.isFinite(tIn) ? tIn : 0));
    // Last segment wins at a boundary, except t = total (stays in the final segment).
    let i = segs.findIndex((s) => tt >= s.t0 && tt < s.t1);
    if (i < 0) i = segs.length - 1;
    const s = segs[i];
    if (!s) return { t: tt, total, kind: 'empty', data: first, progress: 0, index: -1 };
    const p = s.dur ? (tt - s.t0) / s.dur : 1;
    // The data clock: the latest run reached so far.
    let data = first, compressed = false, runProgress = 0;
    for (let k = 0; k <= i; k++) {
      const r = segs[k];
      if (r.kind !== 'run') continue;
      if (k < i) {
        data = r.to;
        runProgress = 1;
      } else {
        const f = r.cum ? warpAt(r.cum, p) : p;
        data = r.from + (r.to - r.from) * f;
        compressed = !!r.cum;
        runProgress = p;
      }
    }
    const stage = [...segs.slice(0, i + 1)].reverse().find((x) => x.kind === 'reveal');
    return {
      t: tt,
      total,
      kind: s.kind,
      index: i,
      progress: p, // within this segment, 0..1
      data, // data time (ms UTC) shown at this moment
      runProgress,
      compressed,
      stage: stage ? stage.stage : null,
      stageProgress: stage === s ? p : stage ? 1 : 0,
      segment: s,
    };
  }

  // Video time at which the data clock first reaches ms (for markers); null if never.
  function videoAt(ms) {
    for (const s of segs) {
      if (s.kind !== 'run' || ms < s.from || ms > s.to) continue;
      const f = (ms - s.from) / (s.to - s.from);
      return s.t0 + s.dur * (s.cum ? unwarp(s.cum, f) : f);
    }
    return null;
  }

  return { total, segments: segs, at, videoAt, from: first, to: last };
}

// Cumulative share of video time for each data step: a monotone table
// cum[0] = 0 .. cum[n] = 1 over n equal data steps.
function warpTable(weights) {
  const w = weights.map((x) => (Number.isFinite(x) && x > 0 ? x : 0));
  const sum = w.reduce((a, b) => a + b, 0);
  const n = w.length;
  if (!n || !(sum > 0)) return null;
  const cum = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) cum[i + 1] = cum[i] + w[i] / sum;
  cum[n] = 1;
  return cum;
}

// Video fraction p -> data fraction.
function warpAt(cum, p) {
  const n = cum.length - 1;
  let lo = 0, hi = n;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (cum[mid] <= p) lo = mid;
    else hi = mid;
  }
  const span = cum[lo + 1] - cum[lo];
  const f = span > 0 ? (p - cum[lo]) / span : 0;
  return Math.min(1, (lo + Math.max(0, Math.min(1, f))) / n);
}

// Data fraction -> video fraction.
function unwarp(cum, f) {
  const n = cum.length - 1;
  const x = Math.max(0, Math.min(n, f * n));
  const i = Math.min(n - 1, Math.floor(x));
  return cum[i] + (cum[i + 1] - cum[i]) * (x - i);
}

// Activity weights for compression: busy steps get full time, quiet ones a
// floor share (so time never stops entirely). counts: per data step.
export function activityWeights(counts, { floor = 0.15 } = {}) {
  const max = Math.max(0, ...counts);
  if (!(max > 0)) return null;
  return counts.map((c) => floor + (1 - floor) * Math.sqrt(Math.max(0, c) / max));
}
