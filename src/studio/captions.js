import { W, S, wrapText } from './canvas';
import { luminance } from '../brand/brand';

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

const cache = new WeakMap(); // script -> [{ key, from, to, text }]
function timeline(script) {
  if (cache.has(script)) return cache.get(script);
  const list = [];
  for (const [li, line] of script.entries()) {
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
    for (const [ci, c] of chunks.entries()) {
      const d = floor + (extra * words(c)) / total;
      list.push({ key: `${line.key ?? li}:${ci}`, from: at, to: at + d, text: c });
      at += d;
    }
  }
  cache.set(script, list);
  return list;
}

// The caption cues made from the script (not a transcription), in seconds:
// [{ key, from, to, text }]. key: line:chunk.
export const captionCues = (script) => (script?.length ? timeline(script) : []);

// Your caption edits on top of the script's: edits { key: { orig, text, dFrom,
// dTo, on } } (orig: the script's words for that caption; an edit counts only
// while they're unchanged; times move by dFrom / dTo, so re-pacing the script
// keeps them in step) and extra: your own captions [{ id, from, to, text, on }].
// Returns every cue, in time order: { key, from, to, text, on, kind, base }
// with kind 'script', 'edited' (your words) or 'yours' (one you added).
export function buildCues(script, { edits = {}, extra = [] } = {}, duration = Infinity) {
  const clampT = (x) => Math.max(0, Math.min(duration, x));
  const out = captionCues(script).map((c) => {
    const e = edits[c.key];
    if (!e || e.orig !== c.text) return { ...c, on: true, kind: 'script', base: c };
    const from = clampT(c.from + (e.dFrom || 0));
    const to = Math.max(from + 0.2, clampT(c.to + (e.dTo || 0)));
    const text = e.text ?? c.text;
    return { key: c.key, from, to, text, on: e.on !== false, kind: text !== c.text ? 'edited' : 'script', retimed: !!(e.dFrom || e.dTo), base: c };
  });
  for (const x of extra) out.push({ key: x.id, from: clampT(x.from), to: Math.max(clampT(x.from) + 0.2, clampT(x.to)), text: x.text, on: x.on !== false, kind: 'yours' });
  return out.sort((a, b) => a.from - b.from);
}

const clock = (s, sep) => {
  const ms = Math.max(0, Math.round(s * 1000));
  const p = (n, w = 2) => String(n).padStart(w, '0');
  return `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms / 60000) % 60)}:${p(Math.floor(ms / 1000) % 60)}${sep}${p(ms % 1000, 3)}`;
};
// Caption files for uploading alongside a video (YouTube, Facebook, editors). cues: from buildCues.
export function captionFile(cues, kind = 'srt') {
  const list = cues.filter((c) => c.on && c.text.trim());
  if (kind === 'vtt') return `WEBVTT\n\n${list.map((c) => `${clock(c.from, '.')} --> ${clock(c.to, '.')}\n${c.text}`).join('\n\n')}\n`;
  return `${list.map((c, i) => `${i + 1}\n${clock(c.from, ',')} --> ${clock(c.to, ',')}\n${c.text}`).join('\n\n')}\n`;
}

// Where captions sit: just above the bottom of the map (or near its top).
export const CAPTION_Y = 1022;
export const CAPTION_TOP_Y = 470;
export const CAPTION_PRESETS = [
  ['box', 'Box'],
  ['outline', 'Outline'],
  ['shadow', 'Shadow'],
  ['highlight', 'Highlight'],
];
export const DEFAULT_CAPTION_STYLE = { preset: 'box', size: 1, pos: 'bottom', color: '#ffffff' };

// The caption showing at time t (the latest one started), drawn with style cs;
// y: its center; at: { x (center), maxW } in the frame (the map's middle).
export function drawCaptions(ctx, cues, t, y = CAPTION_Y, cs = DEFAULT_CAPTION_STYLE, at = { x: W / 2, maxW: W - 80, down: cs?.pos === 'top' && y < 700 }) {
  let cap = null;
  for (const c of cues || []) if (c.on && c.text.trim() && t >= c.from && t < c.to) cap = c;
  if (!cap) return;
  const preset = cs?.preset || 'box';
  const px = Math.round(46 * S.textScale * (cs?.size || 1));
  ctx.save();
  ctx.font = `800 ${px}px ${S.body}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const cx = at.x;
  const lines = wrapText(ctx, cap.text.trim(), at.maxW - 90).slice(0, 3);
  const lh = Math.round(px * 1.2);
  const pad = Math.round(px * 0.4);
  const w = Math.min(at.maxW, Math.max(...lines.map((l) => ctx.measureText(l).width)) + 48);
  const h = lines.length * lh + pad;
  // One line sits centered on y; more lines grow away from the map edge
  // (up from the bottom, down from the top), clear of the credit and badge.
  const top = at.down ? y - (lh + pad) / 2 : y + (lh + pad) / 2 - h; // more lines grow away from the map's edge
  let color = cs?.color || '#ffffff';
  if (preset === 'box' || preset === 'highlight') {
    const fill = preset === 'highlight' ? S.accent : 'rgba(0,0,0,0.74)';
    if (preset === 'highlight') color = luminance(S.accent) > 0.4 ? '#0b1220' : '#ffffff';
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.roundRect(cx - w / 2, top, w, h, 14);
    ctx.fill();
  }
  if (preset === 'shadow') {
    ctx.shadowColor = 'rgba(0,0,0,0.9)';
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 3;
  }
  lines.forEach((l, i) => {
    const ly = top + pad / 2 + lh * i + lh / 2 + 2;
    if (preset === 'outline') {
      ctx.lineWidth = Math.max(6, px * 0.2);
      ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(0,0,0,0.92)';
      ctx.strokeText(l, cx, ly, at.maxW - 40);
    }
    ctx.fillStyle = color;
    ctx.fillText(l, cx, ly, at.maxW - 40);
  });
  ctx.restore();
}
