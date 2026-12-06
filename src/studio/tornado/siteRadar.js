// Tornado replay: one radar's scans, per product (ref, vel, cc), loaded when a map first needs
// them. Each frame is one real scan; at any moment the newest scan at or before it is shown
// (none before the first). A scan that can't be read is listed, never replaced.
//
// Lifecycle (production hardening, December 2026): dispose() cancels the loads still going (the
// file listings are aborted; no new scan is started) and nothing that lands afterwards is kept. A
// product whose load failed for a reason that may pass (the network, a busy server) is loaded
// again when it's next asked for, after a short wait, instead of failing for the whole session; a
// scan that can't be read is tried once more before it's listed as missing.
import { SITE_PRODUCTS, scansInWindow, scanAt } from './select.js';
import { pool } from '../outbreak/archive.js';
import { abortError, isAbort, sleep, backoff } from '../../utils/retry.js';

// Enough files to cover a window: Level III lists every low-level scan (as often as every minute
// with mid-volume rescans), Level II one volume every 4 to 6 minutes.
const countFor = (win, level3) => Math.min(level3 ? 160 : 60, Math.ceil((win.end - win.start) / (level3 ? 50e3 : 200e3)) + 4);
const RETRY_AFTER = 15000; // a failed product is loaded again when asked for, at most this often

// The radar access (loaded when first needed, so this module's lifecycle runs in tests with stand-ins).
let radarIo = null;
const loadIo = async () =>
  (radarIo ||= await Promise.all([import('../../radar/products'), import('../../radar/providers/level3'), import('../../radar/providers/level2')]).then(([p, l3, l2]) => ({
    getProduct: p.getProduct,
    listLevel3Before: l3.listLevel3Before,
    fetchLevel3Key: l3.fetchLevel3Key,
    level3KeyTime: l3.level3KeyTime,
    listLevel2Before: l2.listLevel2Before,
    fetchLevel2Key: l2.fetchLevel2Key,
    level2KeyTime: l2.level2KeyTime,
  })));

// site: a station (radar/stations); level3: the event is from April 2020 on; win: { start, end } ms.
export function createSiteRadar({ site, level3, win, io = null, now = () => Date.now(), wait = sleep }) {
  const ctl = new AbortController(); // dispose(): every load of this radar
  let disposed = false;
  const by = new Map(); // product -> { status: 'loading' | 'ok' | 'error', scans, missing, error, job, at, retryable }
  const subs = new Set();
  const changed = () => !disposed && subs.forEach((f) => f());
  const load = async (p, onProgress) => {
    const signal = ctl.signal;
    io ||= await loadIo();
    if (signal.aborted) throw abortError();
    const [id, tilt] = (level3 ? SITE_PRODUCTS.level3 : SITE_PRODUCTS.level2)[p];
    const product = io.getProduct(id);
    const a = product.archive;
    const end = new Date(win.end);
    const count = countFor(win, level3);
    let keys = null;
    let keyTime = io.level3KeyTime;
    if (a.level2) {
      keys = await io.listLevel2Before(site.icao, end, count, signal);
      keyTime = io.level2KeyTime;
    } else {
      for (const code of a.level3(tilt)) {
        try {
          keys = await io.listLevel3Before(site.id, code, end, count, signal);
          break;
        } catch (err) {
          if (err.code !== 'NO_DATA') throw err;
        }
      }
    }
    if (!keys?.length) throw Object.assign(new Error(`No ${p === 'ref' ? 'reflectivity' : p === 'vel' ? 'velocity' : 'correlation coefficient'} scans from ${site.icao} for this event.`), { code: 'NO_DATA' });
    // Only the files of the window (and the one before it), then each read.
    const want = scansInWindow(keys.map((k) => ({ t: keyTime(k), key: k })), win);
    let done = 0;
    const missing = [];
    const read = (key) => (a.level2 ? io.fetchLevel2Key(key, a.level2, a.colors, { tilt, drawSize: 512 }) : io.fetchLevel3Key(key, a.colors, { drawSize: 512 }));
    const scans = (
      await pool(
        want,
        4,
        async ({ key }) => {
          try {
            let r;
            try {
              r = await read(key);
            } catch (e) {
              if (signal.aborted) throw e;
              await wait(backoff(1), signal);
              r = await read(key); // once more: a brief failure isn't a missing scan
            }
            return { t: r.validTime.getTime(), details: r.details };
          } catch (e) {
            if (signal.aborted) throw abortError();
            missing.push({ what: 'radar scan', key, product: p, note: e?.message || String(e) });
            return null;
          } finally {
            if (!signal.aborted) onProgress?.(++done, want.length);
          }
        },
        { signal },
      )
    ).filter(Boolean);
    scans.sort((x, y) => x.t - y.t);
    return { scans, missing, product };
  };
  const self = {
    site,
    level3,
    // Loads a product's scans (once; again after a failure that may pass). -> promise of { scans, missing, product }.
    ensure(p, onProgress) {
      if (disposed) return Promise.reject(abortError());
      let s = by.get(p);
      if (s?.status === 'error' && s.retryable && now() - s.at >= RETRY_AFTER) s = null;
      if (!s) {
        s = { status: 'loading', scans: [], missing: [] };
        const mine = s;
        s.job = load(p, onProgress).then(
          (r) => {
            if (disposed) throw abortError(); // landed after dispose: not kept
            Object.assign(mine, { status: 'ok', ...r });
            changed();
            return r;
          },
          (error) => {
            if (disposed || isAbort(error)) throw isAbort(error) ? error : abortError();
            Object.assign(mine, { status: 'error', error, at: now(), retryable: error?.code !== 'NO_DATA' });
            changed();
            throw error;
          },
        );
        s.job.catch(() => {});
        by.set(p, s);
      }
      return s.job;
    },
    status: (p) => by.get(p)?.status || 'idle',
    error: (p) => by.get(p)?.error || null,
    scans: (p) => by.get(p)?.scans || [],
    product: (p) => by.get(p)?.product || null,
    missing: () => [...by.values()].flatMap((s) => s.missing || []),
    // The scan shown at time t for product p (starts loading it if it isn't yet, or again after a
    // failure that may pass).
    pick(p, t) {
      if (disposed) return null;
      const s = by.get(p);
      if (!s || (s.status === 'error' && s.retryable && now() - s.at >= RETRY_AFTER)) self.ensure(p).catch(() => {});
      return scanAt(self.scans(p), t);
    },
    onChange(f) {
      subs.add(f);
      return () => subs.delete(f);
    },
    get disposed() {
      return disposed;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      ctl.abort();
      subs.clear();
      by.clear();
    },
  };
  return self;
}
