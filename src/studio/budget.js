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

// Budgets follow the device's memory (production hardening M9). The sizes
// below are for a computer with 8 GB or more; together Studio's caches may
// hold up to about 940 MB, which a phone can't spare. Chromium browsers say
// how much memory the device has (navigator.deviceMemory: 0.25 to 8 GB,
// rounded): 4 GB gets half, 2 GB a quarter (the least). Safari and Firefox
// don't say: a touch-screen phone or small tablet gets half, anything else
// the full size. This is our own rule of thumb, not a browser limit. A smaller
// budget only means things not in use are loaded again sooner: what's in use
// is always kept.
export function memoryScale(nav = typeof navigator !== 'undefined' ? navigator : null, win = typeof window !== 'undefined' ? window : null) {
  const gb = Number(nav?.deviceMemory);
  if (gb > 0) return Math.max(0.25, Math.min(1, gb / 8));
  try {
    const phone = win?.matchMedia?.('(pointer: coarse)').matches && Math.min(win.screen?.width || 0, win.screen?.height || 0) < 900;
    if (phone) return 0.5;
  } catch {
    // no media queries: a computer
  }
  return 1;
}
export const MEMORY_SCALE = memoryScale();
export const scaled = (bytes, scale = MEMORY_SCALE) => Math.round(bytes * scale);

// The budgets. Decoded audio: a 3-minute stereo song is about 64 MB.
export const AUDIO_BUDGET = scaled(96e6);
export const IMAGE_BUDGET = scaled(192e6);
export const REFERENCE_BUDGET = scaled(96e6);
export const MAP_DATA_BUDGET = scaled(96e6); // composition/mapData.js, each
export const MAP_PANEL_BUDGET = scaled(160e6); // composition/render.js map panels
export const STATS_BUDGET = scaled(48e6); // stats/store.js year records
export const OUTBREAK_TILE_BUDGET = scaled(160e6); // outbreak/radar.js compressed tiles
// outbreak/radar.js decoded tiles (about 256 KB each): never below two frames' worth.
export const OUTBREAK_DECODED = Math.max(128, Math.round(320 * MEMORY_SCALE));
