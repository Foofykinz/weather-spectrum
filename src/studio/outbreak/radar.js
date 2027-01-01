// Archived radar for a replay: the national NEXRAD base reflectivity composite (every 5 minutes),
// as map tiles from the Iowa Environmental Mesonet:
//   https://iem.weather.im/cache/tile.py/1.0.0/ridge::USCOMP-N0Q-YYYYMMDDHHMM/{z}/{x}/{y}.png
// Web Mercator tiles (Studio's projection), 256 px, open CORS, the same pixels as the IEM's WMS
// for the same box (checked December 6, 2026). Each frame shown is one real scan at its own time:
// scans are never blended or moved.
//
// Memory: tiles are kept as their compressed PNGs (about 1 to 20 KB each; a budget in bytes, oldest
// let go first) and decoded only while needed (at most `decoded` bitmaps, about 256 KB each).
// Requests run a few at a time. The preview draws the newest scan whose tiles for this view are all
// here (and says which scan it is); an export waits for the exact scan (ensure()).
//
// Lifecycle (production hardening, December 2026): every request has a deadline that covers its
// body and is cancelled by dispose(); every promise this store hands out settles (dispose resolves
// what was waiting with null); nothing that lands after dispose() is kept. A failed tile is retried
// a few times with growing, randomized waits (the IEM's Retry-After respected, pausing every
// request); afterwards it counts as missing for a cool-down, then is asked for again, so a brief
// outage doesn't leave holes for good. A 404 (the archive has no such tile) is missing for good.
// A tile that downloads but can't be decoded is missing too, and counted. An export frame's tiles
// are held (not let go for others) until the next frame starts (release()).

import { deadline } from '../../utils/fetchTimeout.js';
import { OUTBREAK_TILE_BUDGET, OUTBREAK_DECODED } from '../budget.js';
import { backoff, retryAfterMs, retryable, sleep, raceSignal } from '../../utils/retry.js';
import { IEM } from '../../utils/iem.js';

const BASE = `${IEM}/cache/tile.py/1.0.0/ridge::USCOMP-N0Q-`;
// (Digits only: 2026-12-06T10:15:00.000Z -> 202612061015. Written /\D/ rather than a class of the
// separators, which Tailwind's class scanner read as an arbitrary property and shipped as junk CSS.)
const stamp = (ms) => new Date(ms).toISOString().replace(/\D/g, '').slice(0, 12);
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

// The store. scans: the archived scan times (ms, sorted). Options for tests: fetcher, decode, now,
// random, wait. timeout: per request (headers and body) and per decode; tries: per tile;
// cooldown: how long a failed tile counts as missing before it is asked for again.
export function createRadar({
  scans,
  blobBudget = OUTBREAK_TILE_BUDGET, // 160 MB on a computer, less on a phone (budget.js)
  decoded = OUTBREAK_DECODED, // 320 on a computer, at least 128
  parallel = 8,
  fetcher = (u, o) => fetch(u, o),
  decode = (blob) => createImageBitmap(blob),
  timeout = 20000,
  tries = 3,
  cooldown = 30000,
  now = () => Date.now(),
  random = Math.random,
  wait = sleep,
} = {}) {
  const ctl = new AbortController(); // aborted by dispose(): every request of this store
  let disposed = false;
  // Compressed tiles: a byte budget, least recently used let go first; invalidated by dispose().
  const blobs = new Map(); // url -> Blob (most recently used last)
  let blobBytes = 0;
  // Decoded tiles: at most `decoded` (plus an export frame's held ones), least recently used closed first.
  const bitmaps = new Map(); // url -> ImageBitmap (most recently used last)
  const pins = new Set(); // urls an export frame is drawing: not let go until release()
  const asked = new Map(); // url -> Promise<Blob|null> (queued or downloading)
  const decoding = new Map(); // url -> Promise<bitmap|null>
  // Failures: url -> { kind: 'http'|'timeout'|'network'|'empty'|'decode', status, count, until, permanent }
  const failed = new Map();
  const queue = []; // { url, resolve } (front: what's on screen or being exported)
  let running = 0;
  let pausedUntil = 0; // a 429/503 with Retry-After pauses every request until then
  let pauseTimer = null;
  const counts = { requests: 0, retries: 0, timeouts: 0, rateLimited: 0, decodeFailures: 0 };
  let listeners = new Set();
  const changed = () => listeners.forEach((fn) => fn());

  const failedNow = (url) => {
    const f = failed.get(url);
    return !!f && (f.permanent || now() < f.until);
  };
  const fail = (url, kind, { status = null, permanent = false } = {}) => {
    const count = (failed.get(url)?.count || 0) + 1;
    // (Each failure of the same tile waits longer before it's asked for again, up to 4 cool-downs.)
    failed.set(url, { kind, status, count, at: now(), until: now() + cooldown * Math.min(4, count), permanent });
  };

  // One request: { blob } | { res } (not ok) | { error: 'timeout'|'network' } | { aborted }.
  const fetchOnce = async (url) => {
    const d = deadline(timeout, ctl.signal);
    try {
      counts.requests++;
      const res = await raceSignal(Promise.resolve().then(() => fetcher(url, { signal: d.signal })), d.signal);
      if (!res?.ok) return { res: res || { status: 0 } };
      return { res, blob: await raceSignal(res.blob(), d.signal) };
    } catch {
      if (disposed) return { aborted: true };
      return { error: d.timedOut() ? 'timeout' : 'network' };
    } finally {
      d.cancel();
    }
  };
  const pauseFor = (ms) => {
    if (ms > 0) pausedUntil = Math.max(pausedUntil, now() + ms);
  };
  const keepBlob = (url, blob) => {
    blobs.set(url, blob);
    blobBytes += blob.size;
    while (blobBytes > blobBudget && blobs.size > 1) {
      const [k0, b0] = blobs.entries().next().value;
      blobs.delete(k0);
      blobBytes -= b0.size;
    }
  };
  const dropBlob = (url) => {
    const b = blobs.get(url);
    if (!b) return;
    blobs.delete(url);
    blobBytes -= b.size;
  };

  const run = async ({ url, resolve }) => {
    let blob = null;
    let last = null;
    for (let k = 0; k < tries && !disposed; k++) {
      try {
        if (k) {
          counts.retries++;
          await wait(last?.after ?? backoff(k, { random }), ctl.signal);
        }
        const paused = pausedUntil - now();
        if (paused > 0) await wait(paused, ctl.signal);
      } catch {
        break; // disposed while waiting
      }
      const r = await fetchOnce(url);
      if (r.aborted) break;
      if (r.blob?.size > 0) {
        blob = r.blob;
        break;
      }
      if (r.blob) {
        last = { kind: 'empty' }; // a tile with no bytes isn't a picture: asked again
        continue;
      }
      if (r.error) {
        if (r.error === 'timeout') counts.timeouts++;
        last = { kind: r.error };
        continue;
      }
      const status = r.res.status;
      last = { kind: 'http', status };
      if (status === 429) counts.rateLimited++;
      if (status === 429 || status === 503) {
        const after = retryAfterMs(r.res, { now: now() });
        if (after === Infinity) break; // asked to wait longer than is worth it: missing (cool-down) for now
        if (after != null) {
          pauseFor(after);
          last.after = after;
        }
      }
      if (!retryable(status)) {
        last.permanent = status === 404 || status === 410;
        break;
      }
    }
    if (disposed) return resolve(null);
    if (blob) {
      failed.delete(url);
      keepBlob(url, blob);
    } else fail(url, last?.kind || 'network', { status: last?.status ?? null, permanent: !!last?.permanent });
    resolve(blob);
  };
  const pump = () => {
    if (disposed) return;
    const paused = pausedUntil - now();
    if (paused > 0) {
      if (!pauseTimer)
        pauseTimer = setTimeout(() => {
          pauseTimer = null;
          pump();
        }, paused);
      return;
    }
    while (running < parallel && queue.length) {
      const job = queue.shift();
      running++;
      run(job).finally(() => {
        running--;
        asked.delete(job.url);
        pump();
      });
    }
  };
  const download = (url, front = false) => {
    if (disposed) return Promise.resolve(null);
    if (blobs.has(url)) {
      const b = blobs.get(url);
      blobs.delete(url);
      blobs.set(url, b);
      return Promise.resolve(b);
    }
    if (failedNow(url)) return Promise.resolve(null);
    if (asked.has(url)) {
      // Asked for again by what's on screen: to the front of the line if it's still waiting.
      if (front) {
        const i = queue.findIndex((j) => j.url === url);
        if (i > 0) queue.unshift(...queue.splice(i, 1));
      }
      return asked.get(url);
    }
    let resolve;
    const p = new Promise((r) => (resolve = r));
    if (front) queue.unshift({ url, resolve });
    else queue.push({ url, resolve });
    asked.set(url, p);
    pump();
    return p;
  };
  // Over the count: the least recently used decoded tiles that no export frame holds are closed.
  const trim = () => {
    if (bitmaps.size <= decoded) return;
    for (const [k, bm] of bitmaps) {
      if (bitmaps.size <= decoded) break;
      if (pins.has(k)) continue;
      bitmaps.delete(k);
      bm?.close?.();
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
  // A decode that ends: null after `timeout`, or when it fails (a late bitmap is closed).
  const decodeTimed = (blob) =>
    new Promise((resolve) => {
      let done = false;
      const t = setTimeout(() => {
        done = true;
        resolve(null);
      }, timeout);
      Promise.resolve()
        .then(() => decode(blob))
        .then(
          (bm) => {
            if (done) return bm?.close?.();
            done = true;
            clearTimeout(t);
            resolve(bm || null);
          },
          () => {
            if (done) return;
            done = true;
            clearTimeout(t);
            resolve(null);
          },
        );
    });
  // Downloaded and decoded.
  const get = (url, front) => {
    if (disposed) return Promise.resolve(null);
    if (bitmaps.has(url)) return Promise.resolve(ready(url));
    if (decoding.has(url)) return decoding.get(url);
    const p = download(url, front)
      .then(async (blob) => {
        if (!blob || disposed) return null;
        const bm = await decodeTimed(blob);
        if (disposed) {
          bm?.close?.();
          return null;
        }
        if (!bm) {
          // Downloaded but not a picture this browser can read: counted missing; downloaded again after the cool-down.
          counts.decodeFailures++;
          dropBlob(url);
          fail(url, 'decode');
          return null;
        }
        bitmaps.set(url, bm);
        trim();
        return bm;
      })
      .finally(() => {
        decoding.delete(url);
        if (!disposed) changed();
      });
    decoding.set(url, p);
    return p;
  };

  const urlsFor = (scan, cam, w, h, pr = 1) => tilesFor(cam, w, h, zoomFor(cam.k, pr)).map((t) => ({ ...t, url: tileUrl(scan, t) }));
  // Whether every tile of this scan for this view is here (decoded, or missing for now).
  const complete = (list) => list.every((t) => bitmaps.has(t.url) || failedNow(t.url));
  const gapsOf = (list) => list.filter((t) => !bitmaps.has(t.url)).length;

  return {
    scans,
    scanFor: (t) => scanFor(scans, t),
    // For the preview: the scan to show at event time t for this view. Starts loading the wanted
    // scan's tiles (first in line), and returns the newest scan at or before it that is complete
    // here, so the picture is always one whole real scan. -> { want, shown, list, loading, gaps }
    // (gaps: tiles of the shown scan that couldn't be had, drawn without).
    pick(t, cam, w, h, pr = 1) {
      const s = scanFor(scans, t);
      if (!s) return { want: null, shown: null, list: [], loading: false, gaps: 0 };
      const want = urlsFor(s.scan, cam, w, h, pr);
      if (complete(want)) return { want: s.scan, shown: s.scan, list: want, loading: false, gaps: gapsOf(want) };
      for (const t0 of want) get(t0.url, true);
      for (let i = s.index - 1; i >= Math.max(0, s.index - 24); i--) {
        const list = urlsFor(scans[i], cam, w, h, pr);
        if (complete(list)) return { want: s.scan, shown: scans[i], list, loading: true, gaps: gapsOf(list) };
      }
      return { want: s.scan, shown: null, list: [], loading: true, gaps: 0 };
    },
    // For an export: the exact scan's tiles, downloaded and decoded, and held until release().
    // Always settles (signal: stop waiting, e.g. the export was cancelled).
    // -> { scan, list, missing, failures: [{ url, kind, status }] }
    async ensure(t, cam, w, h, pr = 1, { signal } = {}) {
      const s = scanFor(scans, t);
      if (!s || disposed) return { scan: s?.scan ?? null, list: [], missing: 0, failures: [] };
      const list = urlsFor(s.scan, cam, w, h, pr);
      for (const x of list) pins.add(x.url);
      const fetchAll = (xs) => raceSignal(Promise.all(xs.map((x) => get(x.url, true))), signal).catch(() => {});
      await fetchAll(list);
      // Anything still not here and not failed (let go while others arrived): once more.
      const again = list.filter((x) => !bitmaps.has(x.url) && !failedNow(x.url));
      if (again.length && !signal?.aborted && !disposed) await fetchAll(again);
      const gone = list.filter((x) => !bitmaps.has(x.url));
      const why = (u) => {
        const f = failed.get(u);
        return f ? { kind: f.kind, status: f.status } : { kind: signal?.aborted ? 'cancelled' : disposed ? 'disposed' : 'unavailable', status: null };
      };
      return { scan: s.scan, list, missing: gone.length, failures: gone.map((x) => ({ url: x.url, ...why(x.url) })) };
    },
    // An export frame is done with its tiles: they may be let go again.
    release() {
      pins.clear();
      trim();
    },
    // Downloads (not decodes) ahead: [{ t, cam, w, h, pr }]. Behind what's on screen.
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
    // Tiles missing right now (failed, within their cool-down or for good).
    failed: () => [...failed.keys()].filter(failedNow),
    stats: () => {
      const byKind = {};
      for (const [u, f] of failed) if (failedNow(u)) byKind[f.kind] = (byKind[f.kind] || 0) + 1;
      return { blobs: blobs.size, blobBytes, bitmaps: bitmaps.size, held: pins.size, queued: queue.length, running, failed: Object.values(byKind).reduce((a, b) => a + b, 0), byKind, pausedFor: Math.max(0, pausedUntil - now()), disposed, ...counts };
    },
    onChange(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      ctl.abort();
      clearTimeout(pauseTimer);
      for (const job of queue.splice(0)) job.resolve(null);
      for (const bm of bitmaps.values()) bm?.close?.();
      bitmaps.clear();
      blobs.clear();
      blobBytes = 0;
      pins.clear();
      listeners = new Set();
    },
  };
}
