// Memory budgets for Studio's caches (decoded audio, reference layers, layer
// images): what's in use now is always kept; anything else stays only while
// the cache is under its budget, the least recently used let go first.
// Nothing here touches the browser, so it's tested in Node
// (scripts/test-studio.mjs).

// entries: [key, value] pairs, least recently used first.
// keep: a Set of keys in use now (never dropped).
// budget: bytes allowed for everything; sizeOf(value): its bytes (estimated).
// -> the keys to drop.
export function overBudget(entries, { keep = new Set(), budget, sizeOf }) {
  let total = 0;
  for (const [, v] of entries) total += sizeOf(v) || 0;
  const drop = [];
  for (const [k, v] of entries) {
    if (total <= budget) break;
    if (keep.has(k)) continue;
    drop.push(k);
    total -= sizeOf(v) || 0;
  }
  return drop;
}

// Bytes of a decoded AudioBuffer (32-bit samples).
export const audioBytes = (b) => (b ? b.length * b.numberOfChannels * 4 : 0);
// Bytes of a decoded picture (4 bytes a pixel).
export const imageBytes = (img) => (img ? (img.naturalWidth || img.width || 0) * (img.naturalHeight || img.height || 0) * 4 : 0);

// Bytes of a loaded reference layer (forecast/references.js): its areas'
// points, or a radar scan's picture and range bins.
export function referenceBytes(data) {
  if (!data) return 0;
  let n = 0;
  for (const it of data.items || []) for (const r of it.rings || []) n += r.length * 16 + 64;
  const d = data.radar?.details;
  if (d) {
    if (d.canvas) n += (d.canvas.width || 0) * (d.canvas.height || 0) * 4;
    for (const v of Object.values(d.radial || {})) if (v && typeof v.byteLength === 'number') n += v.byteLength;
  }
  return n + 1024;
}

// The budgets. Decoded audio: a 3-minute stereo song is about 64 MB.
export const AUDIO_BUDGET = 96e6;
export const IMAGE_BUDGET = 192e6;
export const REFERENCE_BUDGET = 96e6;
