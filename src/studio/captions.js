import { W, S } from './canvas';

// Burned-in captions from the voiceover script, for people watching with the
// sound off. Each script line is split at its natural pauses into short
// chunks, shown one after another across that line's time (paced.js gives
// every line enough time), in a dark box over the bottom of the map.

const MAX_CHARS = 32;
const JOIN_MAX = 38; // a short phrase may join its neighbor up to this length
// Words a chunk shouldn't end on (they belong with what follows).
const LEAD = new Set(['a', 'an', 'the', 'and', 'or', 'of', 'at', 'in', 'on', 'to', 'for', 'with', 'by', 'from', 'up', 'as', 'than', 'its', 'their', 'that', 'was', 'were', 'is', 'are']);
const endsOnLead = (w) => LEAD.has(w.toLowerCase().replace(/[^a-z]/g, ''));

// Packs words into lines no longer than `limit`, not ending a line on a LEAD word.
function pack(words, limit) {
  const out = [];
  let cur = [];
  for (let i = 0; i < words.length; i++) {
    const next = [...cur, words[i]].join(' ');
    if (cur.length && next.length > limit) {
      // Pull trailing LEAD words over to the next line.
      const carry = [];
      while (cur.length > 1 && endsOnLead(cur[cur.length - 1])) carry.unshift(cur.pop());
      out.push(cur.join(' '));
      cur = [...carry, words[i]];
    } else cur.push(words[i]);
  }
  if (cur.length) out.push(cur.join(' '));
  return out;
}
// A long phrase in as few, as even pieces as possible: the smallest line
// length that still needs only the minimum number of pieces.
function splitPhrase(phrase) {
  if (phrase.length <= MAX_CHARS) return [phrase];
  const words = phrase.split(/\s+/).filter(Boolean);
  const k = pack(words, MAX_CHARS).length;
  let best = pack(words, MAX_CHARS);
  for (let limit = MAX_CHARS - 1; limit >= 8; limit--) {
    const p = pack(words, limit);
    if (p.length > k) break;
    best = p;
  }
  return best;
}

// Caption chunks: phrases (split after sentence ends, colons, semicolons and
// ", "), short ones joined to the next, long ones split evenly.
function chunksOf(text) {
  const phrases = String(text)
    .split(/(?<=[.!?:;])\s+|(?<=,)\s+/)
    .map((p) => p.trim())
    .filter(Boolean);
  const merged = [];
  for (const p of phrases) {
    const prev = merged[merged.length - 1];
    if (prev && (prev.length < 14 || p.length < 10) && `${prev} ${p}`.length <= JOIN_MAX && !/[.!?]$/.test(prev)) merged[merged.length - 1] = `${prev} ${p}`;
    else merged.push(p);
  }
  return merged.flatMap(splitPhrase);
}

const cache = new WeakMap(); // script -> [{ from, to, text }]
function timeline(script) {
  if (cache.has(script)) return cache.get(script);
  const list = [];
  for (const line of script) {
    const chunks = chunksOf(line.text);
    if (!chunks.length) continue;
    // Time by words (as they'd be spoken), each chunk up for at least 0.7 s when there's room.
    const words = (c) => c.split(/\s+/).length + 0.5;
    const total = chunks.reduce((n, c) => n + words(c), 0);
    const from = line.at[0] + 0.1;
    const span = Math.max(0.5, line.at[1] - 0.15 - from);
    const floor = Math.min(0.7, span / chunks.length);
    const extra = span - floor * chunks.length;
    let at = from;
    for (const c of chunks) {
      const d = floor + (extra * words(c)) / total;
      list.push({ from: at, to: at + d, text: c });
      at += d;
    }
  }
  cache.set(script, list);
  return list;
}

// The caption cues (from the script, not a transcription): [{ from, to, text }] in seconds.
export const captionCues = (script) => (script?.length ? timeline(script) : []);

const clock = (s, sep) => {
  const ms = Math.max(0, Math.round(s * 1000));
  const p = (n, w = 2) => String(n).padStart(w, '0');
  return `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms / 60000) % 60)}:${p(Math.floor(ms / 1000) % 60)}${sep}${p(ms % 1000, 3)}`;
};
// Caption files for uploading alongside a video (YouTube, Facebook, editors).
export function captionFile(script, kind = 'srt') {
  const cues = captionCues(script);
  if (kind === 'vtt') return `WEBVTT\n\n${cues.map((c) => `${clock(c.from, '.')} --> ${clock(c.to, '.')}\n${c.text}`).join('\n\n')}\n`;
  return `${cues.map((c, i) => `${i + 1}\n${clock(c.from, ',')} --> ${clock(c.to, ',')}\n${c.text}`).join('\n\n')}\n`;
}

// Where captions sit: just above the bottom of the map.
export const CAPTION_Y = 1022;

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
