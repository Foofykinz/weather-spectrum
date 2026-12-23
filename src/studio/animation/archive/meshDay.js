// Hail Spectrum's daily MRMS MESH field -> one Animation Corner hail day (3 frames on the NA5
// grid). Shared by the hail plugin Worker (hail-plugin-worker/, which reads Hail Spectrum's
// field in place on request) and scripts/animation/mesh-derive.mjs, so both give the same numbers.
//
// Source (Hail Spectrum swath-lib/mesh-hourly-bands.mjs, MESH_SOURCE_VERSION v1), read only:
//   3500 x 7000 cells, 0.01°, centres lat 54.995 - i*0.01, lon -129.995 + j*0.01;
//   header u32 bandCount (BE) + 35 x (u32 offset, u32 length, u32 crc32) BE;
//   each band = zlib(Int16 LE values, 100 rows x 7000), value = round(mm * 10).
//   Daily = cellwise max of MESH_Max_60min over the convective day 12Z D .. 11Z D+1.
// Output frames:
//   0: max estimated hail per 5 km cell, 0.1 mm
//   1: area within the cell where MESH >= 1 in (25.4 mm), 0.1 km²
//   2: area within the cell where MESH >= 2 in (50.8 mm), 0.1 km²
// Areas are summed from the 0.01° source cells' exact ellipsoidal areas.
//
// Memory: one band (1.4 MB) at a time, and only cells at or above the 0.5 in floor are projected
// (a few hundred thousand on a busy day out of 24.5 M), so this fits a Worker's 128 MB.
// Pure module: inflate is injected (zlib format); the default uses DecompressionStream.

import { NA5, lonLatToGridXY } from './grid.js';
import { frameFromEntries } from './sparse.js';

export const MESH_ROWS = 3500, MESH_COLS = 7000, MESH_BAND_ROWS = 100, MESH_BANDS = 35;
const LAT0 = 54.995, LON0 = -129.995, D = 0.01;
export const MESH_PROCESSING = 'mesh-day-na5-v1';
export const MESH_SOURCE_PREFIX = 'hail-swaths/mesh-daily/v1';
export const FLOOR = 127; // 0.1 mm: 0.5 in, Hail Spectrum's hail-sized floor

const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
export function crc32(b) {
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export async function inflateZlib(bytes) {
  const ds = new DecompressionStream('deflate');
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(ds)).arrayBuffer());
}

// Exact ellipsoidal area (km²) of a 0.01° x 0.01° cell centred at lat.
const A = 6378137, F = 1 / 298.257223563, E2 = F * (2 - F), E = Math.sqrt(E2);
const qf = (s) => (1 - E2) * (s / (1 - E2 * s * s) - (1 / (2 * E)) * Math.log((1 - E * s) / (1 + E * s)));
const cellKm2 = (lat) => ((A * A) / 2) * (qf(Math.sin(((lat + D / 2) * Math.PI) / 180)) - qf(Math.sin(((lat - D / 2) * Math.PI) / 180))) * ((D * Math.PI) / 180) / 1e6;

function na5Of(i, j) {
  const g = lonLatToGridXY(NA5, LON0 + j * D, LAT0 - i * D);
  if (!g) return -1;
  const c = Math.floor(g[0]), r = Math.floor(g[1]);
  return c >= 0 && r >= 0 && c < NA5.cols && r < NA5.rows ? r * NA5.cols + c : -1;
}

// buf: the .bin as Uint8Array. Throws on any damage (bad band count, CRC, length).
export async function deriveMeshDay(buf, { inflate = inflateZlib } = {}) {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  if (buf.length < 4 + MESH_BANDS * 12) throw new Error('MESH field is truncated');
  const n = dv.getUint32(0, false);
  if (n !== MESH_BANDS) throw new Error(`MESH field has ${n} bands, expected ${MESH_BANDS}`);
  const max = new Map(), a1 = new Map(), a2 = new Map();
  let total1 = 0, total2 = 0, peak = 0;
  for (let b = 0; b < MESH_BANDS; b++) {
    const off = dv.getUint32(4 + b * 12, false), len = dv.getUint32(8 + b * 12, false), crc = dv.getUint32(12 + b * 12, false);
    const bytes = buf.subarray(off, off + len);
    if (bytes.length !== len || crc32(bytes) !== crc) throw new Error(`MESH band ${b} failed its CRC check`);
    const raw = await inflate(bytes);
    if (raw.length !== MESH_BAND_ROWS * MESH_COLS * 2) throw new Error(`MESH band ${b} has ${raw.length} bytes`);
    const v = new Int16Array(raw.buffer, raw.byteOffset, raw.length / 2);
    for (let r = 0; r < MESH_BAND_ROWS; r++) {
      const i = b * MESH_BAND_ROWS + r;
      const row = r * MESH_COLS;
      let km2 = 0;
      for (let j = 0; j < MESH_COLS; j++) {
        const x = v[row + j];
        if (x < FLOOR) continue;
        const c = na5Of(i, j);
        if (c < 0) continue;
        km2 ||= cellKm2(LAT0 - i * D);
        if (x > (max.get(c) || 0)) max.set(c, x);
        if (x > peak) peak = x;
        if (x >= 254) {
          a1.set(c, (a1.get(c) || 0) + km2);
          total1 += km2;
        }
        if (x >= 508) {
          a2.set(c, (a2.get(c) || 0) + km2);
          total2 += km2;
        }
      }
    }
  }
  const q = (m) => frameFromEntries([...m].map(([k, x]) => [k, Math.max(1, Math.round(x * 10))]));
  return { frames: [frameFromEntries(max), q(a1), q(a2)], stats: { km2GE1in: total1, km2GE2in: total2, peakMm: peak / 10, cells: max.size } };
}

// The day's grid header and record (the same shapes the archive used, so the loader is unchanged).
// side: Hail Spectrum's sidecar JSON for the day ({ hoursAvailable, hoursMissing, generatedAt }).
export function meshHeader(date, side, { sourceKey, generated = new Date().toISOString() } = {}) {
  const start = Date.parse(`${date}T12:00:00Z`);
  return {
    product: 'mrms-mesh-hail-day',
    archiveVersion: 'v1',
    processing: MESH_PROCESSING,
    date,
    dayBoundary: 'convective-12Z-12Z',
    start: new Date(start).toISOString(),
    end: new Date(start + 86400000).toISOString(),
    grid: { id: NA5.id, cols: NA5.cols, rows: NA5.rows, cellKm: NA5.cellKm, crs: NA5.crs, x0: NA5.x0, y0: NA5.y0 },
    frameNames: ['maxMm10', 'areaGE1in_km2x10', 'areaGE2in_km2x10'],
    units: ['0.1 mm (maximum estimated hail size in the cell)', '0.1 km² of the cell with MESH >= 25.4 mm', '0.1 km² of the cell with MESH >= 50.8 mm'],
    floorMm: 12.7,
    hoursAvailable: side.hoursAvailable || [],
    hoursMissing: side.hoursMissing || [],
    source: 'NOAA MRMS MESH_Max_60min (Maximum Estimated Size of Hail), daily cellwise maximum prepared by Hail Spectrum (mesh-daily v1)',
    sourceKey,
    sourceGenerated: side.generatedAt || null,
    credit: 'Hail: NOAA MRMS Maximum Estimated Size of Hail (radar-estimated), via Hail Spectrum',
    generated,
  };
}

export function meshRecord(date, header, stats, { key, bytes, sha256 = null, sourceBytes = null, generated = header.generated } = {}) {
  return {
    format: 'ws-archive-day',
    product: header.product,
    archiveVersion: 'v1',
    processing: MESH_PROCESSING,
    date,
    grid: NA5.id,
    hoursAvailable: header.hoursAvailable.length,
    hoursMissing: header.hoursMissing,
    complete: header.hoursAvailable.length === 24 && !header.hoursMissing.length,
    km2GE1in: Math.round(stats.km2GE1in),
    km2GE2in: Math.round(stats.km2GE2in),
    peakMm: stats.peakMm,
    cells: stats.cells,
    key,
    bytes,
    sha256,
    sourceBytes,
    generated,
  };
}
