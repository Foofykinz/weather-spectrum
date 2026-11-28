import { W, S } from './canvas';

// Burned-in captions from the voiceover script, for people watching with the
// sound off. Each script line is split into short chunks shown one after
// another across that line's time, longer chunks staying up longer, in a
// dark box over the bottom of the map (clear of what the apps cover).

const MAX_CHARS = 28;

function chunksOf(text) {
  const out = [];
  let cur = '';
  for (const word of String(text).split(/\s+/).filter(Boolean)) {
    const next = cur ? `${cur} ${word}` : word;
    // Start a new chunk when it gets long, or after a sentence ends.
    if (cur && (next.length > MAX_CHARS || /[.!?:]$/.test(cur))) {
      out.push(cur);
      cur = word;
    } else cur = next;
  }
  if (cur) out.push(cur);
  return out;
}

const cache = new WeakMap(); // script -> [{ from, to, text }]
function timeline(script) {
  if (cache.has(script)) return cache.get(script);
  const list = [];
  for (const line of script) {
    const chunks = chunksOf(line.text);
    const total = chunks.reduce((n, c) => n + c.length + 4, 0);
    const from = line.at[0] + 0.15;
    const span = Math.max(0.5, line.at[1] - 0.2 - from);
    let at = from;
    for (const c of chunks) {
      const d = (span * (c.length + 4)) / total;
      list.push({ from: at, to: at + d, text: c });
      at += d;
    }
  }
  cache.set(script, list);
  return list;
}

// Where captions sit: just above the bottom of the map.
export const CAPTION_Y = 915;

// y: the caption's center.
export function drawCaptions(ctx, script, t, y = CAPTION_Y) {
  if (!script?.length) return;
  const cap = timeline(script).find((c) => t >= c.from && t < c.to);
  if (!cap) return;
  ctx.save();
  ctx.font = `800 ${Math.round(46 * S.textScale)}px ${S.body}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const w = Math.min(W - 80, ctx.measureText(cap.text).width + 48);
  const h = Math.round(74 * S.textScale);
  ctx.fillStyle = 'rgba(0,0,0,0.74)';
  ctx.beginPath();
  ctx.roundRect(W / 2 - w / 2, y - h / 2, w, h, 14);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.fillText(cap.text, W / 2, y + 2, W - 120);
  ctx.restore();
}
