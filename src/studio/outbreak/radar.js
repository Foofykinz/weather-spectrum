// Archived radar for a replay: the national NEXRAD base reflectivity composite (every 5 minutes),
// as map tiles from the Iowa Environmental Mesonet:
//   https://mesonet.agron.iastate.edu/cache/tile.py/1.0.0/ridge::USCOMP-N0Q-YYYYMMDDHHMM/{z}/{x}/{y}.png
// Web Mercator tiles (Studio's projection), 256 px, open CORS, the same pixels as the IEM's WMS
// for the same box (checked December 6, 2026). Each frame shown is one real scan at its own time:
// scans are never blended or moved.
//
// Memory: tiles are kept as their compressed PNGs (about 1 to 20 KB each; a budget in bytes, oldest
// let go first) and decoded only while needed (at most `decoded` bitmaps, about 256 KB each).
// Requests run a few at a time. The preview draws the newest scan whose tiles for this view are all
// here (and says which scan it is); an export waits for the exact scan (ensure()).

const BASE = 'https://mesonet.agron.iastate.edu/cache/tile.py/1.0.0/ridge::USCOMP-N0Q-';
const stamp = (ms) => new Date(ms).toISOString().replace(/[-:T]/g, '').slice(0, 12);
export const tileUrl = (scan, { z, x, y }) => `${BASE}${stamp(scan)}/${z}/${x}/${y}.png`;

// The composite's finest useful level: its pixels are about 0.005 degrees (level 8 is 0.0055 at
// 256 px). One level finer keeps close-ups from looking blocky through smoothing; beyond that is
// only enlargement.
export const RADAR_MAX_ZOOM = 9;

// The newest scan at or before t (scans sorted, ms). -> { scan, age } or null before the first.
export function scanFor(scans, t) {
  let lo = 0;
  let hi = scans.length - 1;
  let best = -1;
  while (lo <= hi) {
    const m = (lo + hi) >> 1;
    if (scans[m] <= t) {
      best = m;
      lo = m + 1;
    } else hi = m - 1;
  }
  return best < 0 ? null : { scan: scans[best], age: t - scans[best], index: best };
}

// The tile level for a camera (k: pixels per world degree, times the pixel ratio).
export const zoomFor = (k, pr = 1, max = RADAR_MAX_ZOOM) => Math.max(3, Math.min(max, Math.ceil(Math.log2((k * pr * 360) / 256))));

// The tiles covering a camera's view of a w x h area, at level z.
export function tilesFor(cam, w, h, z) {
  const n = 2 ** z;
  const size = 360 / n;
  const halfW = w / 2 / cam.k;
  const halfH = h / 2 / cam.k;
  const x0 = Math.floor((cam.cx - halfW + 180) / size);
  const x1 = Math.floor((cam.cx + halfW + 180) / size);
  const y0 = Math.floor(((180 - (cam.cy + halfH)) / 360) * n);
  const y1 = Math.floor(((180 - (cam.cy - halfH)) / 360) * n);
  const out = [];
  for (let x = Math.max(0, x0); x <= Math.min(n - 1, x1); x++) for (let y = Math.max(0, y0); y <= Math.min(n - 1, y1); y++) out.push({ z, x, y });
  return out;
}

// A tile's top left corner and size in world degrees.
export const tileWorld = ({ z, x, y }) => {
  const n = 2 ** z;
  return { wx: -180 + (x * 360) / n, wy: 180 * (1 - (2 * y) / n), size: 360 / n };
};

// The store. scans: the archived scan times (ms, sorted). Options for tests: fetcher, decode.
export function createRadar({
  scans,
  blobBudget = 160e6,
  decoded = 320,
  parallel = 8,
  fetcher = (u, o) => fetch(u, o),
  decode = (blob) => createImageBitmap(blob),
} = {}) {
  const blobs = new Map(); // url -> Blob (most recently used last)
  let blobBytes = 0;
  const bitmaps = new Map(); // url -> ImageBitmap (most recently used last)
  const asked = new Map(); // url -> Promise<Blob|null> (downloading)
  const decoding = new Map(); // url -> Promise<bitmap|null>
  const failed = new Set(); // urls that failed twice (drawn without, listed)
  const queue = []; // [url, resolve]
  let running = 0;
  let listeners = new Set();
  const changed = () => listeners.forEach((fn) => fn());

  const pump = () => {
    while (running < parallel && queue.length) {
      const [url, resolve] = queue.shift();
      running++;
      (async () => {
        let blob = null;
        for (let k = 0; k < 2 && !blob; k++) {
          try {
            const r = await fetcher(url);
            if (r.ok) blob = await r.blob();
          } catch {
            // tried again below
          }
        }
        if (blob) {
          blobs.set(url, blob);
          blobBytes += blob.size;
          while (blobBytes > blobBudget && blobs.size > 1) {
            const [k0, b0] = blobs.entries().next().value;
            blobs.delete(k0);
            blobBytes -= b0.size;
          }
        } else failed.add(url);
        resolve(blob);
      })().finally(() => {
        running--;
        asked.delete(url);
        pump();
      });
    }
  };
  const download = (url, front = false) => {
    if (blobs.has(url)) {
      const b = blobs.get(url);
      blobs.delete(url);
      blobs.set(url, b);
      return Promise.resolve(b);
    }
    if (failed.has(url)) return Promise.resolve(null);
    if (asked.has(url)) return asked.get(url);
    const p = new Promise((resolve) => (front ? queue.unshift([url, resolve]) : queue.push([url, resolve])));
    asked.set(url, p);
    pump();
    return p;
  };
  const keepBitmap = (url, bm) => {
    bitmaps.set(url, bm);
    while (bitmaps.size > decoded) {
      const [k0, b0] = bitmaps.entries().next().value;
      bitmaps.delete(k0);
      b0?.close?.();
    }
  };
  const ready = (url) => {
    const bm = bitmaps.get(url);
    if (bm) {
      bitmaps.delete(url);
      bitmaps.set(url, bm);
    }
    return bm;
  };
  // Downloaded and decoded.
  const get = (url, front) => {
    if (bitmaps.has(url)) return Promise.resolve(ready(url));
    if (decoding.has(url)) return decoding.get(url);
    const p = download(url, front)
      .then((blob) => (blob ? decode(blob).catch(() => null) : null))
      .then((bm) => {
        if (bm) keepBitmap(url, bm);
        decoding.delete(url);
        changed();
        return bm;
      });
    decoding.set(url, p);
    return p;
  };

  const urlsFor = (scan, cam, w, h, pr = 1) => tilesFor(cam, w, h, zoomFor(cam.k, pr)).map((t) => ({ ...t, url: tileUrl(scan, t) }));
  // Whether every tile of this scan for this view is here (decoded, or failed for good).
  const complete = (list) => list.every((t) => bitmaps.has(t.url) || failed.has(t.url));

  return {
    scans,
    scanFor: (t) => scanFor(scans, t),
    // For the preview: the scan to show at event time t for this view. Starts loading the wanted
    // scan's tiles (first in line), and returns the newest scan at or before it that is complete
    // here, so the picture is always one whole real scan. -> { want, shown, list, loading }
    pick(t, cam, w, h, pr = 1) {
      const s = scanFor(scans, t);
      if (!s) return { want: null, shown: null, list: [], loading: false };
      const want = urlsFor(s.scan, cam, w, h, pr);
      if (complete(want)) return { want: s.scan, shown: s.scan, list: want, loading: false };
      for (const t0 of want) get(t0.url, true);
      for (let i = s.index - 1; i >= Math.max(0, s.index - 24); i--) {
        const list = urlsFor(scans[i], cam, w, h, pr);
        if (complete(list)) return { want: s.scan, shown: scans[i], list, loading: true };
      }
      return { want: s.scan, shown: null, list: [], loading: true };
    },
    // For an export: the exact scan's tiles, downloaded and decoded. -> { scan, list, missing }
    async ensure(t, cam, w, h, pr = 1) {
      const s = scanFor(scans, t);
      if (!s) return { scan: null, list: [], missing: 0 };
      const list = urlsFor(s.scan, cam, w, h, pr);
      await Promise.all(list.map((x) => get(x.url, true)));
      // Decoded tiles may have been let go while others arrived: decode again what's missing.
      await Promise.all(list.filter((x) => !bitmaps.has(x.url) && !failed.has(x.url)).map((x) => get(x.url, true)));
      return { scan: s.scan, list, missing: list.filter((x) => failed.has(x.url)).length };
    },
    // Downloads (not decodes) ahead: [{ t, cam, w, h, pr }].
    prefetch(views) {
      const urls = new Set();
      for (const v of views) {
        const s = scanFor(scans, v.t);
        if (s) for (const x of urlsFor(s.scan, v.cam, v.w, v.h, v.pr)) urls.add(x.url);
      }
      return Promise.all([...urls].map((u) => download(u)));
    },
    // Draws a list of tiles (from pick or ensure) for the camera: px maps world to the map area.
    paint(ctx, list, cam, px, { alpha = 0.9, smooth = true } = {}) {
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.imageSmoothingEnabled = smooth;
      if (smooth) ctx.imageSmoothingQuality = 'high';
      for (const t of list) {
        const bm = ready(t.url);
        if (!bm) continue;
        const { wx, wy, size } = tileWorld(t);
        const [sx, sy] = px([wx, wy]);
        const s = size * cam.k;
        ctx.drawImage(bm, sx, sy, s + 0.5, s + 0.5);
      }
      ctx.restore();
    },
    failed: () => [...failed],
    stats: () => ({ blobs: blobs.size, blobBytes, bitmaps: bitmaps.size, queued: queue.length, running, failed: failed.size }),
    onChange(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    dispose() {
      for (const bm of bitmaps.values()) bm?.close?.();
      bitmaps.clear();
      blobs.clear();
      blobBytes = 0;
      queue.length = 0;
      listeners = new Set();
    },
  };
}
