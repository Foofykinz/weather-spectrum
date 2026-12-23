// The daily lightning rollup: one file per UTC month, one frame per UTC day (the day's flash
// total per 5 km cell), built from the 10-minute day files (scripts/animation/glm-daily.mjs).
// Animations that step a day at a time read these, so a range of up to a year is ~12 requests
// and ~0.3-0.6 MB of decoded frames per active day, instead of 144 frames a day.
//
//   lightning/glm/v1/daily/YYYY/YYYY-MM.wsgrid.gz   frames[i] = day i+1 of the month
//   lightning/glm/v1/daily/YYYY/YYYY-MM.json        month record (days held, checksums of sources)
//
// Grid header (beyond the usual product/grid/units fields):
//   binMinutes: 1440, month: 'YYYY-MM', start: first day 00:00Z,
//   roles: [{ role: 'east'|'west', sector: 'lon >= -110' }],
//   days: [{ date, inArchive, complete, flashes, sats: { east: 'G19', west: 'G18' },
//            present: { east, west }, expected: { east, west }, partial }]
// Satellite coverage is kept per role (east/west), not per satellite name, because the satellite
// in a role can change mid-month (GOES-16 -> GOES-19 East on 2025-04-07).
//
// Missing stays missing: a day without a day file has inArchive: false and an empty frame; it is
// never a day of zero lightning. present/expected count the 20-second files per role over the
// whole day (hours never processed count as missing).
//
// Pure module (no DOM, no Node APIs): the builder and the browser's fallback (a month file not
// there yet) both use dayFromBins, so both give identical numbers.

import { sumFrames, SparseFrame } from './sparse.js';

export const DAILY_PROCESSING = 'glm-daily-v1';
export const DAILY_PRODUCT = 'goes-glm-flash-density-daily';

export function dailyKeys(ym, v = 'v1') {
  const [Y] = ym.split('-');
  return { meta: `lightning/glm/${v}/daily/${Y}/${ym}.json`, grid: `lightning/glm/${v}/daily/${Y}/${ym}.wsgrid.gz` };
}

export const daysInMonth = (ym) => {
  const [Y, M] = ym.split('-').map(Number);
  return new Date(Date.UTC(Y, M, 0)).getUTCDate();
};

export const monthsBetween = (from, to) => {
  const out = [];
  let [Y, M] = from.slice(0, 7).split('-').map(Number);
  const [Y1, M1] = to.slice(0, 7).split('-').map(Number);
  while (Y < Y1 || (Y === Y1 && M <= M1)) {
    out.push(`${Y}-${String(M).padStart(2, '0')}`);
    M++;
    if (M > 12) (M = 1), Y++;
  }
  return out;
};

const roleOf = (s) => s.role || (/>=/.test(s.sector || '') ? 'east' : 'west');

// One day's 10-minute grid (header + frames) -> the day's total frame and its coverage per role.
// header: the day file's grid header; frames: its bins (SparseFrame or {idx, val}).
export function dayFromBins(header, frames, rec = null, date = header.date) {
  const perDay = Math.round(1440 / header.binMinutes);
  const sats = {}, present = {}, expected = {};
  for (const s of header.satellites || []) {
    const r = roleOf(s);
    sats[r] = s.sat;
    const cov = header.coverage?.[s.sat] || [];
    let n = 0;
    for (let b = 0; b < perDay; b++) n += Math.min(header.expectedFilesPerBin, cov[b] ?? 0);
    present[r] = n;
    expected[r] = perDay * header.expectedFilesPerBin;
  }
  const frame = sumFrames(frames.map((f) => (f instanceof SparseFrame ? f : new SparseFrame(f.idx, f.val))));
  let flashes = 0;
  for (let i = 0; i < frame.val.length; i++) flashes += frame.val[i];
  const full = Object.keys(expected).every((r) => present[r] >= expected[r]);
  return {
    frame,
    day: {
      date,
      inArchive: true,
      complete: !!(rec ? rec.complete && !rec.partialHours : full) && full,
      partial: !!rec?.partialHours,
      flashes,
      sats,
      present,
      expected,
    },
  };
}

// Header + frames of a month file. dayResults: Map(date -> dayFromBins result) for days held.
// first: any held day's header (grid, units, sectors are copied from it).
export function buildMonth(ym, dayResults, first) {
  const n = daysInMonth(ym);
  const days = [], frames = [];
  const roles = [];
  for (const s of first.satellites || []) if (!roles.some((r) => r.role === roleOf(s))) roles.push({ role: roleOf(s), sector: s.sector });
  for (let i = 1; i <= n; i++) {
    const date = `${ym}-${String(i).padStart(2, '0')}`;
    const r = dayResults.get(date);
    if (r) {
      days.push(r.day);
      frames.push(r.frame);
    } else {
      days.push({ date, inArchive: false, complete: false, flashes: null });
      frames.push(new SparseFrame(new Uint32Array(0), new Uint32Array(0)));
    }
  }
  const header = {
    product: DAILY_PRODUCT,
    archiveVersion: first.archiveVersion || 'v1',
    processing: DAILY_PROCESSING,
    sourceProcessing: first.processing,
    month: ym,
    start: `${ym}-01T00:00:00.000Z`,
    binMinutes: 1440,
    grid: first.grid,
    units: `flashes per ${first.grid.cellKm} km x ${first.grid.cellKm} km cell (${first.grid.cellKm * first.grid.cellKm} km²) per UTC day`,
    measure: first.measure,
    source: first.source,
    roles,
    days,
  };
  return { header, frames };
}

// Coverage of a day for the roles that matter to a window (null when the day isn't held).
export function dayCoverage(day, roles) {
  if (!day?.inArchive) return null;
  let p = 0, e = 0;
  for (const r of roles) {
    p += day.present?.[r] ?? 0;
    e += day.expected?.[r] ?? 0;
  }
  return e ? p / e : null;
}
