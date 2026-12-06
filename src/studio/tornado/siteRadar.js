// Tornado replay: one radar's scans, per product (ref, vel, cc), loaded when a map first needs
// them. Each frame is one real scan; at any moment the newest scan at or before it is shown
// (none before the first). A scan that can't be read is listed, never replaced.
import { getProduct } from '../../radar/products';
import { listLevel3Before, fetchLevel3Key, level3KeyTime } from '../../radar/providers/level3';
import { listLevel2Before, fetchLevel2Key, level2KeyTime } from '../../radar/providers/level2';
import { SITE_PRODUCTS, scansInWindow, scanAt } from './select.js';
import { pool } from '../outbreak/archive.js';

// Enough files to cover a window: Level III lists every low-level scan (as often as every minute
// with mid-volume rescans), Level II one volume every 4 to 6 minutes.
const countFor = (win, level3) => Math.min(level3 ? 160 : 60, Math.ceil((win.end - win.start) / (level3 ? 50e3 : 200e3)) + 4);

// site: a station (radar/stations); level3: the event is from April 2020 on; win: { start, end } ms.
export function createSiteRadar({ site, level3, win }) {
  const by = new Map(); // product -> { status: 'loading' | 'ok' | 'error', scans, missing, error, job }
  const subs = new Set();
  const changed = () => subs.forEach((f) => f());
  const load = async (p, onProgress) => {
    const [id, tilt] = (level3 ? SITE_PRODUCTS.level3 : SITE_PRODUCTS.level2)[p];
    const product = getProduct(id);
    const a = product.archive;
    const end = new Date(win.end);
    const count = countFor(win, level3);
    let keys = null;
    let keyTime = level3KeyTime;
    if (a.level2) {
      keys = await listLevel2Before(site.icao, end, count);
      keyTime = level2KeyTime;
    } else {
      for (const code of a.level3(tilt)) {
        try {
          keys = await listLevel3Before(site.id, code, end, count);
          break;
        } catch (err) {
          if (err.code !== 'NO_DATA') throw err;
        }
      }
    }
    if (!keys?.length) throw new Error(`No ${p === 'ref' ? 'reflectivity' : p === 'vel' ? 'velocity' : 'correlation coefficient'} scans from ${site.icao} for this event.`);
    // Only the files of the window (and the one before it), then each read.
    const want = scansInWindow(keys.map((k) => ({ t: keyTime(k), key: k })), win);
    let done = 0;
    const missing = [];
    const scans = (
      await pool(want, 4, async ({ key }) => {
        try {
          const r = a.level2 ? await fetchLevel2Key(key, a.level2, a.colors, { tilt, drawSize: 512 }) : await fetchLevel3Key(key, a.colors, { drawSize: 512 });
          return { t: r.validTime.getTime(), details: r.details };
        } catch {
          missing.push({ what: 'radar scan', key, product: p });
          return null;
        } finally {
          onProgress?.(++done, want.length);
        }
      })
    ).filter(Boolean);
    scans.sort((x, y) => x.t - y.t);
    return { scans, missing, product };
  };
  const self = {
    site,
    level3,
    // Loads a product's scans (once). -> promise of { scans, missing, product }.
    ensure(p, onProgress) {
      let s = by.get(p);
      if (!s) {
        s = { status: 'loading', scans: [], missing: [] };
        s.job = load(p, onProgress).then(
          (r) => {
            Object.assign(s, { status: 'ok', ...r });
            changed();
            return r;
          },
          (error) => {
            Object.assign(s, { status: 'error', error });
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
    // The scan shown at time t for product p (starts loading it if it isn't yet).
    pick(p, t) {
      if (!by.has(p)) self.ensure(p);
      return scanAt(self.scans(p), t);
    },
    onChange(f) {
      subs.add(f);
      return () => subs.delete(f);
    },
    dispose() {
      subs.clear();
      by.clear();
    },
  };
  return self;
}
