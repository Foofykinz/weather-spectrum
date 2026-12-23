// Radar-estimated hail (MRMS MESH, via Hail Spectrum's daily fields) from the
// Animation Corner archive (scripts/animation/mesh-derive.mjs), per convective
// day (12Z to 12Z), on the 5 km equal-area grid.
//
// loadMesh({ from, to, region, ... }) ->
//   { product: 'mesh', grid, win, mask, frames: [{ t0, t1, idx, val }] (max, 0.1 mm),
//     area1: [{ idx, val }] (0.1 km² >= 1 in per cell), area2: (>= 2 in), days: [...], gaps }
// A day missing from the archive is a gap, never "no hail".

import { NA5 } from '../archive/grid.js';
import { openGrid } from '../archive/sparse.js';
import { getArchive, archiveBase } from '../archive/fetch.js';
import { regionMask, cropFrame, mergeGaps } from './lightning.js';

const DAY = 86400000;
export const MESH_VERSION = 'v1';
// Distinct hail swaths per day (scripts/animation/efc-events.mjs: Hail Spectrum's clustered EFC
// swaths, read-only). Optional: a day without the file has no swath count (null), never zero.
export const efcDayKey = (date) => {
  const [Y, M] = date.split('-');
  return `hail/events/v1/days/${Y}/${M}/${date}.json`;
};
// Swaths of at least min inches (EFC size class lower edge) whose centroid is in the area.
export function countSwaths(rec, region, min = 1) {
  if (!rec?.rows) return null;
  let n = 0;
  for (const [lon, lat, cls] of rec.rows) if (cls >= min && (!region?.contains || region.contains(lon, lat))) n++;
  return n;
}
export const meshKeys = (date, v = MESH_VERSION) => {
  const [Y, M] = date.split('-');
  return { day: `hail/mesh/${v}/days/${Y}/${M}/${date}.json`, grid: `hail/mesh/${v}/days/${Y}/${M}/${date}.wsgrid.gz` };
};

export async function loadMesh({ from, to, region, base = archiveBase(), signal, onProgress, fetchImpl, inflate } = {}) {
  const d0 = Date.parse(`${from}T00:00:00Z`), d1 = Date.parse(`${to}T00:00:00Z`);
  if (!(d1 >= d0)) throw new Error('The end date is before the start date.');
  const n = Math.round((d1 - d0) / DAY) + 1;
  if (n > 400) throw new Error('Choose at most about a year of hail days at a time.');
  const grid = NA5;
  const { win, mask, cellsIn } = regionMask(grid, region);
  const dates = Array.from({ length: n }, (_, i) => new Date(d0 + i * DAY).toISOString().slice(0, 10));
  const got = new Array(n);
  let next = 0, done = 0;
  const opts = { signal, fetchImpl, inflate };
  await Promise.all(Array.from({ length: Math.min(6, n) }, async () => {
    while (next < n) {
      const i = next++;
      const k = meshKeys(dates[i]);
      const rec = await getArchive(`${base}/${k.day}`, { kind: 'json', ...opts });
      const bytes = rec ? await getArchive(`${base}/${k.grid}`, { kind: 'grid', ...opts }) : null;
      const ev = rec ? await getArchive(`${base}/${efcDayKey(dates[i])}`, { kind: 'json', ...opts }).catch((e) => { if (signal?.aborted) throw e; return null; }) : null; // optional: unavailable is null, not 0
      got[i] = { date: dates[i], rec, bytes, ev };
      onProgress?.(++done, n, `radar hail, ${dates[i]}`);
    }
  }));
  const frames = [], area1 = [], area2 = [], days = [], gaps = [];
  let header0 = null;
  for (const { date, rec, bytes, ev } of got) {
    const t0 = Date.parse(`${date}T12:00:00Z`), t1 = t0 + DAY;
    if (!rec || !bytes) {
      days.push({ date, t0, t1, missing: true, km2GE1in: null, peakMm: null });
      gaps.push({ from: t0, to: t1, why: 'not in the archive' });
      continue;
    }
    const g = openGrid(bytes);
    const h = g.header;
    if (h.grid?.id !== grid.id) throw new Error(`Hail archive grid ${h.grid?.id} is not ${grid.id}.`);
    header0 ||= h;
    const mx = cropFrame(g.frameAt(0), grid, win, mask);
    const a1 = cropFrame(g.frameAt(1), grid, win, mask);
    const a2 = cropFrame(g.frameAt(2), grid, win, mask);
    frames.push({ t0, t1, idx: mx.idx, val: mx.val });
    area1.push(a1);
    area2.push(a2);
    let km1 = 0, peak = 0;
    for (const v of a1.val) km1 += v / 10;
    for (const v of mx.val) if (v > peak) peak = v;
    const missingHours = h.hoursMissing?.length || 0;
    days.push({ date, t0, t1, missing: false, km2GE1in: km1, peakMm: peak / 10, hoursAvailable: h.hoursAvailable?.length ?? null, missingHours, swaths1: countSwaths(ev, region, 1) });
    if (missingHours) gaps.push({ from: t0, to: t1, why: `${missingHours} radar hour${missingHours === 1 ? '' : 's'} missing`, coverage: (24 - missingHours) / 24 });
  }
  return {
    product: 'mesh',
    grid,
    win,
    mask,
    cellsIn,
    frames,
    area1,
    area2,
    days,
    gaps: mergeGaps(gaps),
    from: Date.parse(`${from}T12:00:00Z`),
    to: Date.parse(`${to}T12:00:00Z`) + DAY,
    source: header0?.source || 'NOAA MRMS MESH via Hail Spectrum',
  };
}
