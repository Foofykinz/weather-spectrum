// Fits a video's timing to its script: each script line gets at least as long
// as it takes to read aloud at a steady voiceover pace (about 150 words a
// minute), so the narration and the captions never run past the end. When a
// line needs more time than its part of the video, that part plays a little
// slower (camera moves and counters stretch out) instead of freezing.

const WORDS_PER_SECOND = 2.5;
const BREATH = 0.6; // a pause after each line
export const need = (text) => {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean).length;
  return words ? words / WORDS_PER_SECOND + BREATH : 0;
};

// video: { draw, duration, script: [{ at: [from, to], text }] }; script: the
// lines as shown (with your edits). -> { draw, duration, script } on the new timeline.
export function paced(video, script) {
  const lines = script.map((s, i) => ({ ...s, i })).sort((a, b) => a.at[0] - b.at[0]);
  // Pieces of the original timeline, in order: each script line's span, and
  // any gaps between them, each with its new length.
  const pieces = [];
  let t = 0;
  for (const l of lines) {
    const [a, b] = l.at;
    if (a > t) pieces.push({ a: t, b: a, len: a - t });
    if (b <= a) continue;
    pieces.push({ a, b, len: Math.max(b - a, need(l.text)), line: l });
    t = Math.max(t, b);
  }
  if (video.duration > t) pieces.push({ a: t, b: video.duration, len: video.duration - t });
  let at = 0;
  for (const p of pieces) {
    p.A = at;
    at += p.len;
  }
  const duration = at;
  // New time -> original time: each piece stretched evenly to its new length.
  const original = (T) => {
    const p = pieces.find((q) => T < q.A + q.len) || pieces[pieces.length - 1];
    if (!p) return T;
    const f = p.len ? Math.min(1, (T - p.A) / p.len) : 0;
    return p.a + Math.min(f * (p.b - p.a), Math.max(0, p.b - p.a - 0.001));
  };
  const out = script.map((s) => {
    const p = pieces.find((q) => q.line && q.line.i === script.indexOf(s));
    return p ? { ...s, at: [Math.round(p.A * 100) / 100, Math.round((p.A + p.len) * 100) / 100] } : s;
  });
  return {
    duration,
    script: out,
    draw: (ctx, T) => video.draw(ctx, original(Math.min(T, duration))),
  };
}
