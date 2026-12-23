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
const inflate = async (b) => inflateSync(b);
import { createHash } from 'node:crypto';
import { packGrid } from '../../src/studio/animation/archive/sparse.js';
import { deriveMeshDay, meshHeader, meshRecord, MESH_PROCESSING } from '../../src/studio/animation/archive/meshDay.js';

const run = promisify(execFile);
export const MESH_ARCHIVE_VERSION = 'v1';
const PROCESSING = MESH_PROCESSING;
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
      const { frames, stats } = await deriveMeshDay(buf, { inflate });
      const header = meshHeader(date, side, { sourceKey: `${SOURCE_BUCKET}/hail-swaths/mesh-daily/v1/${date}.bin` });
      const gz = gzipSync(packGrid(header, frames), { level: 9 });
      await mkdir(dirname(outBin), { recursive: true });
      await writeFile(`${outBin}.tmp`, gz);
      await rename(`${outBin}.tmp`, outBin);
      const rec = meshRecord(date, header, stats, { key: `hail/mesh/${MESH_ARCHIVE_VERSION}/days/${Y}/${M}/${date}.wsgrid.gz`, bytes: gz.length, sha256: createHash('sha256').update(gz).digest('hex'), sourceBytes: buf.length });
      rec.seconds = Math.round((Date.now() - t0) / 100) / 10;
      const complete = rec.complete;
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
