// GOES GLM lightning, from the Animation Corner archive (scripts/animation/
// glm-archive.mjs), as an animation dataset.
//
// loadLightning({ from, to, region, stepMinutes, base, signal, onProgress })
//   from, to: 'YYYY-MM-DD' (UTC days, inclusive)
//   region: regionOf(...) — cells whose centre is inside are included
//   stepMinutes: the animation's time step (a multiple of the archive bin,
//     e.g. 10, 60, or 1440 for a day at a time)
// ->
//   { product: 'lightning', grid, win, mask, frames: [{t0, t1, idx, val}],
//     steps: [{ t0, t1, flashes, coverage: 0..1 | null (missing) }],
//     days: [{ date, flashes, coverage, missing }], total, gaps, source, credit }
//
// Missing data stays missing: a day with no archive file, or a time step
// where satellite files are absent, is listed in gaps and carries coverage
// < 1 (or null). Its flash count is what was observed, never filled in.

import { NA5, windowOfBox, cellCenter } from '../archive/grid.js';
import { openGrid } from '../archive/sparse.js';
import { getArchive, archiveBase } from '../archive/fetch.js';

const DAY = 86400000;
export const LIGHTNING_VERSION = 'v1';

export function lightningKeys(date, v = LIGHTNING_VERSION) {
  const [Y, M] = date.split('-');
  return {
    day: `lightning/glm/${v}/days/${Y}/${M}/${date}.json`,
    bins: `lightning/glm/${v}/bins/${Y}/${M}/${date}.wsgrid.gz`,
  };
}

// Window-local mask of included cells, plus a global->local index map.
export function regionMask(grid, region) {
  const win = windowOfBox(grid, region.box, 1);
  if (!win) throw new Error('The chosen area is outside the archive grid.');
  const mask = new Uint8Array(win.cols * win.rows);
  let n = 0;
  for (let r = 0; r < win.rows; r++)
    for (let c = 0; c < win.cols; c++) {
      const [lon, lat] = cellCenter(grid, (win.r0 + r) * grid.cols + (win.c0 + c));
      if (region.contains(lon, lat)) {
        mask[r * win.cols + c] = 1;
        n++;
      }
    }
  return { win, mask, cellsIn: n };
}

// Crop one global sparse frame to the window and mask -> local {idx, val}.
export function cropFrame(frame, grid, win, mask) {
  const idx = [], val = [];
  const { cols } = grid;
  for (let i = 0; i < frame.idx.length; i++) {
    const g = frame.idx[i];
    const r = Math.floor(g / cols) - win.r0;
    if (r < 0 || r >= win.rows) continue;
    const c = (g % cols) - win.c0;
    if (c < 0 || c >= win.cols) continue;
    const l = r * win.cols + c;
    if (!mask[l]) continue;
    idx.push(l);
    val.push(frame.val[i]);
  }
  return { idx: Uint32Array.from(idx), val: Uint32Array.from(val) };
}

function mergeLocal(list) {
  if (list.length === 1) return list[0];
  const m = new Map();
  for (const f of list) for (let i = 0; i < f.idx.length; i++) m.set(f.idx[i], (m.get(f.idx[i]) || 0) + f.val[i]);
  const keys = [...m.keys()].sort((a, b) => a - b);
  return { idx: Uint32Array.from(keys), val: Uint32Array.from(keys.map((k) => m.get(k))) };
}

// Which satellites' files matter for this window (by the longitude split).
function satsForWindow(header, grid, win) {
  const lons = [];
  for (const [c, r] of [[0, 0], [win.cols - 1, 0], [0, win.rows - 1], [win.cols - 1, win.rows - 1], [Math.floor(win.cols / 2), Math.floor(win.rows / 2)]])
    lons.push(cellCenter(grid, (win.r0 + r) * grid.cols + win.c0 + c)[0]);
  const w = Math.min(...lons), e = Math.max(...lons);
  return (header.satellites || []).filter((s) => {
    const m = String(s.sector).match(/lon (>=|<) (-?\d+(\.\d+)?)/);
    if (!m) return true;
    const L = +m[2];
    return m[1] === '>=' ? e >= L : w < L;
  });
}

export async function loadLightning({ from, to, region, stepMinutes = 60, base = archiveBase(), signal, onProgress, fetchImpl, inflate } = {}) {
  const d0 = Date.parse(`${from}T00:00:00Z`), d1 = Date.parse(`${to}T00:00:00Z`);
  if (!(d1 >= d0)) throw new Error('The end date is before the start date.');
  const nDays = Math.round((d1 - d0) / DAY) + 1;
  // (Memory: ~0.8 MB of decoded 10-minute frames per active day over the Lower 48, so a season is
  // ~50 MB; a year would be ~300 MB. Longer ranges wait for the daily rollup partition: roadmap L4.)
  if (nDays > 62) throw new Error('Choose at most 62 days of lightning at a time (longer ranges need the daily archive, not built yet).');
  const grid = NA5;
  const { win, mask, cellsIn } = regionMask(grid, region);
  if (!cellsIn) throw new Error('No archive cells fall inside the chosen area.');
  const stepMs = stepMinutes * 60000;
  const frames = [], steps = [], days = [], gaps = [];
  let header0 = null, done = 0;
  const opts = { signal, fetchImpl, inflate };
  // Bounded parallelism: 4 days at a time.
  const dates = Array.from({ length: nDays }, (_, i) => new Date(d0 + i * DAY).toISOString().slice(0, 10));
  const results = new Array(nDays);
  let next = 0;
  const worker = async () => {
    while (next < nDays) {
      const i = next++;
      const date = dates[i];
      const k = lightningKeys(date);
      const rec = await getArchive(`${base}/${k.day}`, { kind: 'json', ...opts });
      const bytes = rec ? await getArchive(`${base}/${k.bins}`, { kind: 'grid', ...opts }) : null;
      results[i] = { date, rec, bytes };
      onProgress?.(++done, nDays, `lightning, ${date}`);
    }
  };
  await Promise.all(Array.from({ length: Math.min(4, nDays) }, worker));

  for (const { date, rec, bytes } of results) {
    const day0 = Date.parse(`${date}T00:00:00Z`);
    if (!rec || !bytes) {
      days.push({ date, flashes: null, coverage: null, missing: true });
      gaps.push({ from: day0, to: day0 + DAY, why: 'not in the archive' });
      for (let t = day0; t < day0 + DAY; t += stepMs) steps.push({ t0: t, t1: t + stepMs, flashes: null, coverage: null });
      continue;
    }
    const g = openGrid(bytes);
    const h = g.header;
    if (h.grid?.id !== grid.id) throw new Error(`Archive grid ${h.grid?.id} is not ${grid.id}.`);
    header0 ||= h;
    const binMs = h.binMinutes * 60000;
    if (stepMs % binMs) throw new Error(`The time step must be a multiple of ${h.binMinutes} minutes.`);
    const per = stepMs / binMs;
    const sats = satsForWindow(h, grid, win);
    let dayFlashes = 0, present = 0, expected = 0;
    for (let s = 0; s < h.frames.length; s += per) {
      const list = [];
      let cPresent = 0, cExpected = 0;
      for (let b = s; b < Math.min(h.frames.length, s + per); b++) {
        const local = cropFrame(g.frameAt(b), grid, win, mask);
        if (local.idx.length) list.push(local);
        for (const sat of sats) {
          cPresent += Math.min(h.expectedFilesPerBin, h.coverage?.[sat.sat]?.[b] ?? 0);
          cExpected += h.expectedFilesPerBin;
        }
      }
      const t0 = day0 + s * binMs, t1 = Math.min(day0 + DAY, t0 + stepMs);
      const merged = list.length ? mergeLocal(list) : { idx: new Uint32Array(0), val: new Uint32Array(0) };
      let n = 0;
      for (let i = 0; i < merged.val.length; i++) n += merged.val[i];
      const coverage = cExpected ? cPresent / cExpected : null;
      frames.push({ t0, t1, idx: merged.idx, val: merged.val });
      steps.push({ t0, t1, flashes: n, coverage });
      if (coverage !== null && coverage < 0.999) gaps.push({ from: t0, to: t1, why: coverage === 0 ? 'no satellite files' : `${Math.round(coverage * 100)}% of satellite files`, coverage });
      dayFlashes += n;
      present += cPresent;
      expected += cExpected;
    }
    days.push({ date, flashes: dayFlashes, coverage: expected ? present / expected : null, missing: false });
  }
  const total = days.reduce((a, d) => a + (d.flashes || 0), 0);
  return {
    product: 'lightning',
    grid,
    win,
    mask,
    cellsIn,
    areaKm2: cellsIn * grid.cellKm * grid.cellKm,
    frames,
    steps,
    days,
    total,
    gaps: mergeGaps(gaps),
    from: d0,
    to: d1 + DAY,
    stepMinutes,
    units: `flashes per ${grid.cellKm} km cell`,
    unitsLong: `flashes per ${grid.cellKm} × ${grid.cellKm} km cell (${grid.cellKm * grid.cellKm} km²)`,
    measure: header0?.measure || 'GLM flashes',
    satellites: header0?.satellites?.map((s) => s.sat) || [],
    source: header0?.source || 'NOAA GOES GLM',
    credit: 'Lightning: NOAA GOES Geostationary Lightning Mapper (satellite-detected total lightning, flashes), processed by Weather Spectrum.',
  };
}

export function mergeGaps(gaps) {
  const s = gaps.slice().sort((a, b) => a.from - b.from);
  const out = [];
  for (const g of s) {
    const last = out[out.length - 1];
    if (last && g.from <= last.to && g.why === last.why) last.to = Math.max(last.to, g.to);
    else out.push({ ...g });
  }
  return out;
}
