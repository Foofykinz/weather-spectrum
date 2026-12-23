// Storm records (SPC/NCEI tornadoes, hail and wind reports, as Studio's
// statistics hold them: public/data/stats/ev/<hazard>/<year>.json) as
// animation datasets.
//
// Inclusion (the same rules as the statistics, src/studio/stats/events.js):
//   tornadoes, states: a record counts if any of its per-state segments is in
//     the chosen states (a cross-state tornado counts once); rating = the
//     record's overall rating.
//   tornadoes, other areas: if its recorded start-to-end line passes through
//     the area (sampled every ~1 km).
//   reports: the report's point is inside the area.
// Times: SPC dates are Central Standard Time. Tornado records carry a start
// time (CST); hail and wind rows carry the date only, so reports are placed at
// their day and animate one day at a time — never at invented times of day.

import { isEF } from '../../stats/agg.js';
import { getArchive, hailBase } from '../archive/fetch.js';
import { reportKey } from '../archive/reportMonth.js';

const DAY = 86400000;
const CST = 6 * 3600000;
// Year limits per animation (benchmarked: the whole 1950-2025 tornado record
// is 5.6 MB of JSON; a national year of wind reports ~0.8 MB). Map layers keep
// their own limits (stats/events.js).
export const ANIM_LIMITS = { tornado: 80, hail: 5, wind: 5 };

export const ratingLabel = (mag, ef) => (mag < 0 ? 'Unknown' : `${ef ? 'EF' : 'F'}${mag}`);

function dayStart(y, mo, dy) {
  return Date.UTC(y, mo - 1, dy) + CST; // midnight CST, in UTC ms
}

function lineInside(region, a, b) {
  if (!b) return region.contains(a[0], a[1]);
  const km = Math.hypot((b[0] - a[0]) * 111 * Math.cos((a[1] * Math.PI) / 180), (b[1] - a[1]) * 111);
  const n = Math.max(1, Math.min(400, Math.ceil(km)));
  for (let i = 0; i <= n; i++) {
    const f = i / n;
    if (region.contains(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f)) return true;
  }
  return false;
}

// Hail and wind reports for years after SPC's final files (2026 as of writing): Hail Spectrum's
// preliminary reports, read in place a month at a time through the hail plugin (reportMonth.js:
// NCEI Storm Events where published, SPC's preliminary reports after). Labeled preliminary, and
// never combined with final years in one animation. A month not known is said, never shown as none.
async function prelimRows(hazard, y, from, to, { base, signal, fetchImpl, onMonth }) {
  const months = [];
  const a = Math.max(Date.UTC(y, 0, 1), Date.parse(`${from}T00:00:00Z`)), b = Math.min(Date.UTC(y, 11, 31), Date.parse(`${to}T00:00:00Z`));
  for (let d = new Date(a); d.getTime() <= b; d = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1))) months.push(d.toISOString().slice(0, 7));
  const recs = await Promise.all(months.map(async (ym) => {
    const r = await getArchive(`${base}/${reportKey(hazard, ym)}`, { signal, fetchImpl });
    onMonth?.();
    return r;
  }));
  const missing = months.filter((_, i) => !recs[i]);
  if (missing.length) throw new Error(`No preliminary ${hazard} reports are known for ${missing.map((m) => new Date(`${m}-01T00:00:00Z`).toLocaleString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })).join(', ')} yet: choose dates through today.`);
  // The month under way holds reports through the moment it was read; today (CST) isn't finished:
  // the last whole day is yesterday's. Days after it would show as no reports.
  const open = recs.filter((r) => !r.complete).map((r) => r.generated).sort().pop();
  if (open) {
    const last = new Date(Date.parse(open) - CST - DAY).toISOString().slice(0, 10);
    if (to > last) throw new Error(`Preliminary ${hazard} reports go through ${new Date(`${last}T00:00:00Z`).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' })}: choose an end date up to then.`);
  }
  return {
    rows: recs.flatMap((r) => r.rows),
    info: {
      sources: [...new Set(recs.flatMap((r) => r.sources || []))],
      nceiThrough: recs.find((r) => r.nceiThrough)?.nceiThrough || null,
      spcAsOf: recs.map((r) => r.spcAsOf).filter(Boolean).sort().pop() || null,
      generated: recs.map((r) => r.generated).sort().pop() || null,
      complete: recs.every((r) => r.complete),
    },
  };
}

// store: createStatsStore() (records(h, y) -> rows).
export async function loadEventRecords({ hazard, region, from, to, store, min = null, signal, onProgress, base = hailBase(), fetchImpl, now = Date.now() }) {
  const y0 = +from.slice(0, 4), y1 = +to.slice(0, 4);
  if (!(y1 >= y0)) throw new Error('The end year is before the start year.');
  if (y1 - y0 + 1 > ANIM_LIMITS[hazard]) throw new Error(`Choose at most ${ANIM_LIMITS[hazard]} years of ${hazard} records for one animation.`);
  // The years the final SPC records cover (index.json): a later year is said plainly, never a 404.
  const cov = (await store.index?.().catch(() => null))?.coverage?.[hazard];
  const noun = hazard === 'tornado' ? 'tornado records' : `${hazard} reports`;
  const thisYear = new Date(now).getUTCFullYear();
  const prelim = hazard !== 'tornado' && cov?.last && y1 > cov.last && y1 <= thisYear;
  if (prelim && y0 <= cov.last) throw new Error(`Preliminary ${y1} ${noun} can't be combined with final years in one animation: choose dates within ${cov.last + 1}${y1 > cov.last + 1 ? `–${y1}` : ''}, or up to Dec 31, ${cov.last}.`);
  if (!prelim && cov?.last && y1 > cov.last) throw new Error(`The final SPC ${noun} go through ${cov.last}. ${cov.last + 1 === y1 ? y1 : `${cov.last + 1}–${y1}`} isn't in Animation Corner yet: choose dates up to Dec 31, ${cov.last}.`);
  if (cov?.first && y0 < cov.first) throw new Error(`The SPC ${noun} start in ${cov.first}: choose dates from Jan 1, ${cov.first}.`);
  const t0 = Date.parse(`${from}T00:00:00Z`) + CST, t1 = Date.parse(`${to}T00:00:00Z`) + CST + DAY;
  const items = [];
  let done = 0;
  const years = [];
  for (let y = y0; y <= y1; y++) years.push(y);
  const rowsByYear = new Map();
  let prelimInfo = null;
  if (prelim) {
    for (const y of years) {
      if (signal?.aborted) throw signal.reason || new Error('Cancelled.');
      const p = await prelimRows(hazard, y, from, to, { base, signal, fetchImpl, onMonth: () => onProgress?.(done, years.length, `preliminary ${hazard} reports, ${y}`) });
      rowsByYear.set(y, p.rows);
      prelimInfo = prelimInfo ? { ...p.info, complete: prelimInfo.complete && p.info.complete, sources: [...new Set([...prelimInfo.sources, ...p.info.sources])] } : p.info;
      onProgress?.(++done, years.length, `preliminary ${hazard} reports, ${y}`);
    }
  }
  // Bounded parallelism (6 years at a time); the store caches and bounds memory.
  let next = 0;
  if (!prelim) await Promise.all(Array.from({ length: Math.min(6, years.length) }, async () => {
    while (next < years.length) {
      const y = years[next++];
      if (signal?.aborted) throw signal.reason || new Error('Cancelled.');
      rowsByYear.set(y, await store.records(hazard, y));
      onProgress?.(++done, years.length, `${hazard} records, ${y}`);
    }
  }));
  const states = region.kind === 'states' ? new Set(region.states) : null;
  for (const y of years) {
    const rows = rowsByYear.get(y) || [];
    rows.forEach((r, i) => {
      if (hazard === 'tornado') {
        const [mo, dy, mins, , mag, , inj, fat, slat, slon, elat, elon, len, wid, segs] = r;
        const t = dayStart(y, mo, dy) + (mins >= 0 ? mins * 60000 : 0);
        if (t < t0 || t >= t1) return;
        const a = [slon, slat];
        const b = elat && elon ? [elon, elat] : null;
        if (states ? !(segs || []).some((s) => states.has(s[0])) : region.kind !== 'national' && !lineInside(region, a, b)) return;
        if (min != null && !(mag >= min)) return;
        items.push({ t, day: dayStart(y, mo, dy), timeKnown: mins >= 0, y, mo, dy, st: segs?.[0]?.[0] || '', a, b, mag, ef: isEF(y, mo), inj: inj || 0, fat: fat || 0, len: len || 0, wid: wid || 0, ref: [y, i] });
      } else {
        const isHail = hazard === 'hail';
        const [mo, dy, st, , v, a5, a6, a7, a8, a9] = r;
        const lat = isHail ? a5 : a6, lon = isHail ? a6 : a7;
        const t = dayStart(y, mo, dy);
        if (t < t0 || t >= t1) return;
        if (states ? !states.has(st) : region.kind !== 'national' && !region.contains(lon, lat)) return;
        if (min != null && !(v >= min)) return;
        items.push({ t, day: t, y, mo, dy, st, p: [lon, lat], v, mt: isHail ? null : a5 || '', inj: (isHail ? a7 : a8) || 0, fat: (isHail ? a8 : a9) || 0, ref: [y, i] });
      }
    });
  }
  items.sort((p, q) => p.t - q.t || (p.mag ?? p.v) - (q.mag ?? q.v));
  return { hazard, items, from: t0, to: t1, years: [y0, y1], min, ...(prelimInfo ? { prelim: prelimInfo } : {}) };
}
