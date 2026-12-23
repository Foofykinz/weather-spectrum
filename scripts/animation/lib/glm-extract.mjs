// Flash extraction for the historical lightning archive.
//
// Same reading rules as the live GLM worker (glm-worker/src/glm.js) so the
// archive and the live layer agree: GLM-L2-LCFA flash centroids, product
// quality flag 0 only, time of first optical event, the unsigned 16-bit time
// offset decoded with the file's own scale_factor/add_offset.
//
// Flashes, groups and events are different things in GLM: an *event* is one
// pixel exceeding threshold in one 2 ms frame, a *group* is adjacent events in
// the same frame, a *flash* is groups clustered in space and time (roughly one
// lightning flash). The archive counts FLASHES only.

import * as hdf5 from 'jsfive';
export { parseGlmTime, fileTimes } from '../../../glm-worker/src/glm.js';

const TIME_SCALE = 0.00038147560553625226;
const TIME_OFFSET = -5.0;

function attr(ds, name, fallback) {
  try {
    const v = ds.attrs?.[name];
    const n = Array.isArray(v) ? v[0] : v;
    return typeof n === 'number' && Number.isFinite(n) ? n : fallback;
  } catch {
    return fallback;
  }
}

// Returns { flashes: Float64Array [lon, lat, timeMs, ...], total, rejectedQuality }
// timeMs is absolute UTC (file start + offset).
export function readFlashes(arrayBuffer, startMs) {
  const f = new hdf5.File(arrayBuffer, 'glm.nc');
  const lat = f.get('flash_lat').value;
  const lon = f.get('flash_lon').value;
  const q = f.get('flash_quality_flag').value;
  const tDs = f.get('flash_time_offset_of_first_event');
  const tRaw = tDs.value;
  if (!(lat.length === lon.length && lat.length === q.length && lat.length === tRaw.length)) {
    throw new Error('GLM flash arrays have different lengths');
  }
  const scale = attr(tDs, 'scale_factor', TIME_SCALE);
  const offset = attr(tDs, 'add_offset', TIME_OFFSET);
  const out = new Float64Array(lat.length * 3);
  let n = 0, rejectedQuality = 0;
  for (let i = 0; i < lat.length; i++) {
    if (q[i] !== 0) {
      rejectedQuality++;
      continue;
    }
    const raw = tRaw[i] < 0 ? tRaw[i] + 65536 : tRaw[i];
    const t = raw * scale + offset;
    if (!(t >= -5 && t <= 30)) continue; // outside any sane file period: decode problem, drop
    out[n++] = lon[i];
    out[n++] = lat[i];
    out[n++] = startMs + Math.round(t * 1000);
  }
  return { flashes: out.subarray(0, n), total: lat.length, rejectedQuality };
}

// Which GOES satellite supplied the operational East / West GLM on a date.
// Sources (NOAA OSPO / NESDIS operational transition notices):
//   GOES-16 East 2017-12-18 .. 2025-04-06; GOES-19 East from 2025-04-07.
//   GOES-17 West 2019-02-12 .. 2023-01-03; GOES-18 West from 2023-01-04.
// Archive presence was spot-checked in the noaa-goesNN buckets (see
// docs/animation-corner/data-sources.md). Before 2019-02-12 there is no
// operational West GLM: dates then are East-only and labelled so.
export const SATELLITE_ERAS = [
  { role: 'east', sat: '16', from: '2017-12-18', to: '2025-04-06' },
  { role: 'east', sat: '19', from: '2025-04-07', to: null },
  { role: 'west', sat: '17', from: '2019-02-12', to: '2023-01-03' },
  { role: 'west', sat: '18', from: '2023-01-04', to: null },
];

// Longitude where the two views hand over (same as the live worker). Each
// flash is taken from exactly one satellite, so nothing is counted twice.
export const SPLIT_LON = -110;

export function satellitesFor(date) {
  const pick = (role) =>
    SATELLITE_ERAS.find((e) => e.role === role && date >= e.from && (!e.to || date <= e.to))?.sat || null;
  return { east: pick('east'), west: pick('west') };
}
