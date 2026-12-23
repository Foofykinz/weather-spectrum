#!/usr/bin/env node
// Hail Spectrum's daily MRMS MESH fields -> Animation Corner hail days.
//
//   node scripts/animation/mesh-derive.mjs --start 2025-05-15 [--end 2025-05-21] [--out archive]
//        [--source r2|dir] [--dir <folder of YYYY-MM-DD.bin/.json>] [--force]
//
// READ ONLY toward Hail Spectrum: the source objects are read with
// `wrangler r2 object get --remote` (a GET) from hail-spectrum-hail-swaths
// (hail-swaths/mesh-daily/v1/{date}.bin + .json). Nothing is ever written
// there. This is a *derived* product for visualization efficiency (5 km
// cells instead of 24.5 M 0.01° cells per day); it does not replace or
// duplicate Hail Spectrum's archive, which stays the source of truth.
//
// Source field (Hail Spectrum swath-lib/mesh-hourly-bands.mjs, MESH_SOURCE_VERSION v1):
//   3500 x 7000 cells, 0.01°, centres lat 54.995 - i*0.01, lon -129.995 + j*0.01;
//   header u32 bandCount (BE) + 35 x (u32 offset, u32 length, u32 crc32) BE;
//   each band = zlib(Int16 LE values, 100 rows x 7000), value = round(mm * 10).
//   Daily = cellwise max of MESH_Max_60min over the convective day 12Z D .. 11Z D+1.
//
// Output per convective day (grid NA5, frames):
//   frame 0: max estimated hail per 5 km cell, 0.1 mm units
//   frame 1: area within the cell where MESH >= 1 in (25.4 mm), in 0.1 km²
//   frame 2: area within the cell where MESH >= 2 in (50.8 mm), in 0.1 km²
// Areas are summed from the 0.01° source cells' exact ellipsoidal areas, so
// impacted area is not inflated to whole 5 km cells.

import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdir, readFile, writeFile, rename, rm, mkdtemp } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { inflateSync, gzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { NA5, lonLatToGridXY } from '../../src/studio/animation/archive/grid.js';
import { packGrid, frameFromEntries } from '../../src/studio/animation/archive/sparse.js';

const run = promisify(execFile);
export const MESH_ARCHIVE_VERSION = 'v1';
const PROCESSING = 'mesh-day-na5-v1';
const ROWS = 3500, COLS = 7000, BAND_ROWS = 100, BANDS = 35;
const LAT0 = 54.995, LON0 = -129.995, D = 0.01;
const SOURCE_BUCKET = 'hail-spectrum-hail-swaths';

function args(argv) {
  const o = { out: 'archive', source: 'r2', dir: null, force: false };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i], v = argv[i + 1];
    if (a === '--start') (o.start = v), i++;
    else if (a === '--end') (o.end = v), i++;
    else if (a === '--out') (o.out = v), i++;
    else if (a === '--source') (o.source = v), i++;
    else if (a === '--dir') (o.dir = v), i++;
    else if (a === '--force') o.force = true;
    else throw new Error(`Unknown option ${a}`);
  }
  if (!/^\d{4}-\d\d-\d\d$/.test(o.start || '')) throw new Error('--start YYYY-MM-DD is required');
  o.end ||= o.start;
  return o;
}

// GET one object (read-only). Uses the repo's wrangler (glm-worker devDependency).
async function r2Get(key, file) {
  const bin = resolve('glm-worker/node_modules/wrangler/bin/wrangler.js');
  try {
    await run(process.execPath, [bin, 'r2', 'object', 'get', `${SOURCE_BUCKET}/${key}`, '--remote', '--file', file], { timeout: 120000, maxBuffer: 1 << 20 });
    return true;
  } catch (e) {
    if (/not found|404|does not exist/i.test(String(e.stderr || e.message))) return false;
    throw new Error(`wrangler r2 object get ${key}: ${(e.stderr || e.message).toString().split('\n').slice(-3).join(' ').slice(0, 200)}`);
  }
}

// CRC-32 (IEEE), as Hail Spectrum computes per band.
const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(b) {
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

// Decode the banded daily field -> Int16Array(ROWS*COLS) of 0.1 mm. Throws on corruption.
export function decodeMeshField(buf) {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const n = dv.getUint32(0, false);
  if (n !== BANDS) throw new Error(`MESH field has ${n} bands, expected ${BANDS}`);
  const out = new Int16Array(ROWS * COLS);
  for (let b = 0; b < BANDS; b++) {
    const off = dv.getUint32(4 + b * 12, false), len = dv.getUint32(8 + b * 12, false), crc = dv.getUint32(12 + b * 12, false);
    const bytes = buf.subarray(off, off + len);
    if (bytes.length !== len || crc32(bytes) !== crc) throw new Error(`MESH band ${b} failed its CRC check`);
    const raw = inflateSync(bytes);
    if (raw.length !== BAND_ROWS * COLS * 2) throw new Error(`MESH band ${b} has ${raw.length} bytes`);
    const v = new Int16Array(raw.buffer, raw.byteOffset, raw.length / 2);
    out.set(v, b * BAND_ROWS * COLS);
  }
  return out;
}

// Exact ellipsoidal area (km²) of a 0.01° x 0.01° cell centred at lat.
const A = 6378137, F = 1 / 298.257223563, E2 = F * (2 - F), E = Math.sqrt(E2);
const qf = (s) => (1 - E2) * (s / (1 - E2 * s * s) - (1 / (2 * E)) * Math.log((1 - E * s) / (1 + E * s)));
const cellKm2 = (lat) => ((A * A) / 2) * (qf(Math.sin(((lat + D / 2) * Math.PI) / 180)) - qf(Math.sin(((lat - D / 2) * Math.PI) / 180))) * ((D * Math.PI) / 180) / 1e6;

// Source cell -> NA5 cell index map (built once; 24.5 M entries as Int32).
let mapCache = null;
function sourceToNa5() {
  if (mapCache) return mapCache;
  const map = new Int32Array(ROWS * COLS).fill(-1);
  for (let i = 0; i < ROWS; i++) {
    const lat = LAT0 - i * D;
    for (let j = 0; j < COLS; j++) {
      const g = lonLatToGridXY(NA5, LON0 + j * D, lat);
      if (!g) continue;
      const c = Math.floor(g[0]), r = Math.floor(g[1]);
      if (c >= 0 && r >= 0 && c < NA5.cols && r < NA5.rows) map[i * COLS + j] = r * NA5.cols + c;
    }
  }
  return (mapCache = map);
}

export function deriveDay(field) {
  const map = sourceToNa5();
  const max = new Map(), a1 = new Map(), a2 = new Map();
  let total1 = 0, total2 = 0, peak = 0;
  for (let i = 0; i < ROWS; i++) {
    const km2 = cellKm2(LAT0 - i * D);
    const row = i * COLS;
    for (let j = 0; j < COLS; j++) {
      const v = field[row + j];
      if (v < 127) continue; // below 0.5 in (12.7 mm): not hail-sized MESH (Hail Spectrum's floor)
      const c = map[row + j];
      if (c < 0) continue;
      if (v > (max.get(c) || 0)) max.set(c, v);
      if (v > peak) peak = v;
      if (v >= 254) {
        a1.set(c, (a1.get(c) || 0) + km2);
        total1 += km2;
      }
      if (v >= 508) {
        a2.set(c, (a2.get(c) || 0) + km2);
        total2 += km2;
      }
    }
  }
  const q = (m) => frameFromEntries([...m].map(([k, v]) => [k, Math.max(1, Math.round(v * 10))]));
  return { frames: [frameFromEntries(max), q(a1), q(a2)], stats: { km2GE1in: total1, km2GE2in: total2, peakMm: peak / 10, cells: max.size } };
}

const DAY = 86400000;
async function main() {
  const o = args(process.argv);
  const d0 = Date.parse(`${o.start}T00:00:00Z`), d1 = Date.parse(`${o.end}T00:00:00Z`);
  if ((d1 - d0) / DAY > 200) throw new Error('At most 200 days per run (split longer backfills).');
  const tmp = await mkdtemp(join(tmpdir(), 'ws-mesh-'));
  try {
    for (let d = d0; d <= d1; d += DAY) {
      const date = new Date(d).toISOString().slice(0, 10);
      const [Y, M] = date.split('-');
      const outBin = join(o.out, 'hail/mesh', MESH_ARCHIVE_VERSION, 'days', Y, M, `${date}.wsgrid.gz`);
      const outDay = join(o.out, 'hail/mesh', MESH_ARCHIVE_VERSION, 'days', Y, M, `${date}.json`);
      if (!o.force && existsSync(outDay)) {
        const rec = JSON.parse(await readFile(outDay, 'utf8'));
        if (rec.processing === PROCESSING && rec.complete) {
          console.log(`${date}: already derived — skip`);
          continue;
        }
      }
      const t0 = Date.now();
      let binPath, sidePath;
      if (o.source === 'dir') {
        binPath = join(o.dir, `${date}.bin`);
        sidePath = join(o.dir, `${date}.json`);
        if (!existsSync(binPath)) {
          console.log(`${date}: no source field — recorded as missing`);
          continue;
        }
      } else {
        binPath = join(tmp, `${date}.bin`);
        sidePath = join(tmp, `${date}.json`);
        const hasSide = await r2Get(`hail-swaths/mesh-daily/v1/${date}.json`, sidePath);
        const hasBin = hasSide && (await r2Get(`hail-swaths/mesh-daily/v1/${date}.bin`, binPath));
        if (!hasBin) {
          console.log(`${date}: not in Hail Spectrum's MESH archive — recorded as missing`);
          continue;
        }
      }
      const side = JSON.parse(await readFile(sidePath, 'utf8'));
      const buf = new Uint8Array(await readFile(binPath));
      const field = decodeMeshField(buf);
      const { frames, stats } = deriveDay(field);
      const start = Date.parse(`${date}T12:00:00Z`);
      const header = {
        product: 'mrms-mesh-hail-day',
        archiveVersion: MESH_ARCHIVE_VERSION,
        processing: PROCESSING,
        date,
        dayBoundary: 'convective-12Z-12Z',
        start: new Date(start).toISOString(),
        end: new Date(start + DAY).toISOString(),
        grid: { id: NA5.id, cols: NA5.cols, rows: NA5.rows, cellKm: NA5.cellKm, crs: NA5.crs, x0: NA5.x0, y0: NA5.y0 },
        frameNames: ['maxMm10', 'areaGE1in_km2x10', 'areaGE2in_km2x10'],
        units: ['0.1 mm (maximum estimated hail size in the cell)', '0.1 km² of the cell with MESH >= 25.4 mm', '0.1 km² of the cell with MESH >= 50.8 mm'],
        floorMm: 12.7,
        hoursAvailable: side.hoursAvailable || [],
        hoursMissing: side.hoursMissing || [],
        source: 'NOAA MRMS MESH_Max_60min (Maximum Estimated Size of Hail), daily cellwise maximum prepared by Hail Spectrum (mesh-daily v1)',
        sourceKey: `${SOURCE_BUCKET}/hail-swaths/mesh-daily/v1/${date}.bin`,
        sourceGenerated: side.generatedAt || null,
        credit: 'Hail: NOAA MRMS Maximum Estimated Size of Hail (radar-estimated), via Hail Spectrum',
        generated: new Date().toISOString(),
      };
      const gz = gzipSync(packGrid(header, frames), { level: 9 });
      await mkdir(dirname(outBin), { recursive: true });
      await writeFile(`${outBin}.tmp`, gz);
      await rename(`${outBin}.tmp`, outBin);
      const complete = (side.hoursAvailable || []).length === 24 && !(side.hoursMissing || []).length;
      const rec = {
        format: 'ws-archive-day',
        product: header.product,
        archiveVersion: MESH_ARCHIVE_VERSION,
        processing: PROCESSING,
        date,
        grid: NA5.id,
        hoursAvailable: header.hoursAvailable.length,
        hoursMissing: header.hoursMissing,
        complete,
        km2GE1in: Math.round(stats.km2GE1in),
        km2GE2in: Math.round(stats.km2GE2in),
        peakMm: stats.peakMm,
        cells: stats.cells,
        key: `hail/mesh/${MESH_ARCHIVE_VERSION}/days/${Y}/${M}/${date}.wsgrid.gz`,
        bytes: gz.length,
        sha256: createHash('sha256').update(gz).digest('hex'),
        sourceBytes: buf.length,
        seconds: Math.round((Date.now() - t0) / 100) / 10,
        generated: header.generated,
      };
      await writeFile(`${outDay}.tmp`, JSON.stringify(rec, null, 1));
      await rename(`${outDay}.tmp`, outDay);
      console.log(`${date}: peak ${(stats.peakMm / 25.4).toFixed(2)} in, ${Math.round(stats.km2GE1in).toLocaleString()} km² >= 1 in, ${(gz.length / 1024).toFixed(0)} KB, ${rec.seconds}s${complete ? '' : ' (incomplete day)'}`);
      await rm(binPath, { force: true });
    }
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
}

if (process.argv[1]?.endsWith('mesh-derive.mjs')) {
  main().catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}
