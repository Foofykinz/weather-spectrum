// Video time <-> event time. A replay video is an optional opening, the replay itself, and an
// optional closing. In the replay, event time runs at a steady speed, slower over chosen passages,
// and stands still at holds (a key moment kept on screen). Pure.
//
// playback = {
//   open, replay, close,        seconds of video for each part (open and close may be 0)
//   start, end,                 the event's time range (ms, UTC)
//   holds: [{ at, len }],       at: event ms; len: seconds of video the clock stands still
//   slow:  [{ from, to, rate }] event ms; rate: speed relative to the rest (0.5 = half speed)
// }

// A replay's default timing: a 3 second opening, 36 seconds of replay, a 6 second closing.
export const DEFAULT_PLAYBACK = { open: 3, replay: 36, close: 6, holds: [], slow: [] };

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

// The replay's pieces, in video seconds from the start of the replay part:
// [{ v0, v1, t0, t1 }] where event time goes t0 -> t1 over video v0 -> v1 (t0 === t1 for a hold).
export function plan(pb) {
  const { start, end } = pb;
  const total = Math.max(0.1, pb.replay || 0);
  const span = Math.max(1, end - start);
  const holds = (pb.holds || []).filter((h) => h.at >= start && h.at <= end && h.len > 0).sort((a, b) => a.at - b.at);
  // Holds take at most half the replay; beyond that they're shortened in proportion.
  let held = holds.reduce((s, h) => s + h.len, 0);
  const shrink = held > total / 2 ? total / 2 / held : 1;
  held *= shrink;
  // Slow passages, clipped to the event, not overlapping (the earlier one wins).
  const slow = [];
  for (const s of (pb.slow || []).slice().sort((a, b) => a.from - b.from)) {
    const from = clamp(s.from, start, end);
    const to = clamp(s.to, start, end);
    const rate = clamp(s.rate || 1, 0.05, 1);
    const prev = slow[slow.length - 1];
    const f = prev ? Math.max(from, prev.to) : from;
    if (to > f) slow.push({ from: f, to, rate });
  }
  // Event-time stretches with their weight (1 / rate).
  const cuts = [start, end, ...slow.flatMap((s) => [s.from, s.to]), ...holds.map((h) => h.at)];
  const times = [...new Set(cuts)].sort((a, b) => a - b);
  const rateAt = (t) => slow.find((s) => t >= s.from && t < s.to)?.rate || 1;
  let weight = 0;
  for (let i = 0; i + 1 < times.length; i++) weight += (times[i + 1] - times[i]) / rateAt(times[i]);
  const perMs = (total - held) / weight; // video seconds per event ms at normal speed
  const out = [];
  let v = 0;
  for (let i = 0; i < times.length; i++) {
    const t = times[i];
    for (const h of holds.filter((x) => x.at === t)) {
      out.push({ v0: v, v1: v + h.len * shrink, t0: t, t1: t, hold: true });
      v += h.len * shrink;
    }
    if (i + 1 < times.length) {
      const d = ((times[i + 1] - t) / rateAt(t)) * perMs;
      out.push({ v0: v, v1: v + d, t0: t, t1: times[i + 1], rate: rateAt(t) });
      v += d;
    }
  }
  return { pieces: out, total, span, perMs };
}

// The whole video's length in seconds.
export const lengthOf = (pb) => (pb.open || 0) + (pb.replay || 0) + (pb.close || 0);

// At video second `s`: { part: 'open' | 'replay' | 'close', t (event ms), into (seconds into the
// part), progress (0..1 of the part), hold (the clock is standing still) }.
export function at(pb, s, p = plan(pb)) {
  const open = pb.open || 0;
  const replay = pb.replay || 0;
  if (s < open) return { part: 'open', t: pb.start, into: s, progress: open ? s / open : 1, hold: true };
  const r = s - open;
  if (r >= replay) {
    const c = r - replay;
    return { part: 'close', t: pb.end, into: c, progress: pb.close ? clamp(c / pb.close, 0, 1) : 1, hold: true };
  }
  const piece = p.pieces.find((x) => r >= x.v0 && r < x.v1) || p.pieces[p.pieces.length - 1];
  if (!piece) return { part: 'replay', t: pb.start, into: r, progress: 0, hold: false };
  const f = piece.v1 > piece.v0 ? clamp((r - piece.v0) / (piece.v1 - piece.v0), 0, 1) : 0;
  return { part: 'replay', t: piece.t0 + (piece.t1 - piece.t0) * f, into: r, progress: r / replay, hold: !!piece.hold, rate: piece.rate || 0 };
}

// The video second at which the replay reaches event time t (the first, if a hold sits there).
export function videoAt(pb, t, p = plan(pb)) {
  const open = pb.open || 0;
  const tt = clamp(t, pb.start, pb.end);
  for (const x of p.pieces) {
    if (x.hold) {
      if (x.t0 === tt) return open + x.v0;
      continue;
    }
    if (tt >= x.t0 && tt <= x.t1) return open + x.v0 + ((tt - x.t0) / Math.max(1, x.t1 - x.t0)) * (x.v1 - x.v0);
  }
  return open + (pb.replay || 0);
}

// Event minutes per video second at normal speed (for the "1 second = 6 minutes" readout).
export const minutesPerSecond = (pb, p = plan(pb)) => 1 / p.perMs / 60e3;
