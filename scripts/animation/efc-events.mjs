#!/usr/bin/env node
// Hail Spectrum's clustered hail swaths (NCEI Event Footprint Catalog, MRMS-based)
// -> Animation Corner's distinct-hail-swath days.
//
//   node scripts/animation/efc-events.mjs --start 2025-05-15 [--end 2025-05-21] [--out archive] [--force]
//
// READ ONLY toward Hail Spectrum: one SELECT per convective day against the
// production D1 (hail-spectrum-storm-notifications, table hail_swaths). The
// script refuses to send anything but a SELECT. Nothing is ever written there.
//
// What a row is (verified 2026-12-23 against the live table):
//   one swath = NCEI EFC daily MRMS hail footprint pieces that Hail Spectrum's
//   spatiotemporal-graph-v1 clustering joined into one storm's swath, on one
//   convective day (12Z-12Z). So consecutive radar observations of one storm are
//   one swath, not many; a storm that crosses 12Z is a swath on each day.
//   max_hail_in is the upper edge of the swath's largest EFC size class
//   (0.99, 1.49, 1.99, 2.49, 2.99, 3.99), and 10 marks the open-ended
//   "4 in or larger" class: a class, never a measured size.
//
// Output per day: archive/hail/events/v1/days/YYYY/MM/<date>.json
//   { format, version, date, source, processing, generated, complete,
//     rows: [[lon, lat, cls, startMin, endMin], ...] }   (cls: class lower edge in inches)

import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdir, writeFile, rename } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

import { classOf, CLASS_OF_MAX, efcKey, selectFor, assertReadOnly, rowsToDay, COVERAGE_SQL, inCoverage, efcDayRecord, EFC_EVENTS_VERSION } from '../../src/studio/animation/archive/efcDay.js';
export { classOf, CLASS_OF_MAX, efcKey, selectFor, assertReadOnly, rowsToDay, COVERAGE_SQL, inCoverage, EFC_EVENTS_VERSION };

const run = promisify(execFile);
const DB = 'hail-spectrum-storm-notifications';
const DAY = 86400000;

async function query(sql) {
  const bin = resolve('glm-worker/node_modules/wrangler/bin/wrangler.js');
  const { stdout } = await run(process.execPath, [bin, 'd1', 'execute', DB, '--remote', '--json', '--command', assertReadOnly(sql)], { timeout: 120000, maxBuffer: 64 << 20, cwd: resolve('archive-worker') });
  const out = JSON.parse(stdout.slice(stdout.indexOf('[')));
  if (!out[0]?.success) throw new Error('D1 query failed');
  if (out[0].meta?.rows_written || out[0].meta?.changed_db) throw new Error('D1 reported a write: stopping.');
  return out[0].results;
}

async function main() {
  const o = { out: 'archive', force: false };
  const a = process.argv.slice(2);
  for (let i = 0; i < a.length; i++) {
    if (a[i] === '--start') o.start = a[++i];
    else if (a[i] === '--end') o.end = a[++i];
    else if (a[i] === '--out') o.out = a[++i];
    else if (a[i] === '--force') o.force = true;
    else throw new Error(`Unknown option ${a[i]}`);
  }
  if (!/^\d{4}-\d\d-\d\d$/.test(o.start || '')) throw new Error('--start YYYY-MM-DD is required');
  o.end ||= o.start;
  const d0 = Date.parse(`${o.start}T00:00:00Z`), d1 = Date.parse(`${o.end}T00:00:00Z`);
  const n = Math.round((d1 - d0) / DAY) + 1;
  if (!(n >= 1 && n <= 400)) throw new Error('Choose 1 to 400 days.');
  const [cov] = await query(COVERAGE_SQL);
  console.log(`Hail Spectrum's EFC swaths cover ${cov?.first} to ${cov?.last}`);
  for (let i = 0; i < n; i++) {
    const date = new Date(d0 + i * DAY).toISOString().slice(0, 10);
    const file = join(o.out, efcKey(date));
    if (!inCoverage(date, cov)) {
      console.log(`${date}: outside the table's coverage, not written (unknown, not zero)`);
      continue;
    }
    if (existsSync(file) && !o.force) {
      console.log(`${date}: already done`);
      continue;
    }
    const t = Date.now();
    const results = await query(selectFor(date));
    const rec = efcDayRecord(date, results, cov);
    const rows = rec.rows;
    await mkdir(dirname(file), { recursive: true });
    await writeFile(`${file}.tmp`, JSON.stringify(rec));
    await rename(`${file}.tmp`, file);
    console.log(`${date}: ${rows.length} swaths (${rows.filter((r) => r[2] >= 1).length} of 1 in+), ${Date.now() - t} ms`);
  }
}

if (import.meta.url === `file://${process.argv[1].replace(/\\/g, '/')}` || process.argv[1]?.endsWith('efc-events.mjs')) main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
