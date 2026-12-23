#!/usr/bin/env node
// Preliminary hail and wind report months, read from Hail Spectrum's storm-events database with the
// hail plugin's own code (src/studio/animation/archive/reportMonth.js), written to the local
// archive/ for development and browser tests. Production reads the plugin instead: these files are
// never uploaded (no copies of Hail Spectrum's data).
//
//   node scripts/animation/report-months.mjs --year 2026 [--hazard hail|wind] [--from 01] [--to 12] [--out archive] [--force]
//
// READ ONLY toward Hail Spectrum: SELECTs only (assertReadOnly), one at a time, with a pause
// between months; each reads through report_index's (hazard, time) index or a primary key.

import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdir, writeFile, rename } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

import { assertReadOnly } from '../../src/studio/animation/archive/efcDay.js';
import { readReportMonth, reportKey, HAZARDS } from '../../src/studio/animation/archive/reportMonth.js';

const run = promisify(execFile);
const DB = 'hail-spectrum-storm-events';

// wrangler's --command takes no bound values: inline each, after checking it is one of the shapes
// reportMonth.js binds (a hazard, a year, an ISO instant or an NCEI event type).
export function inlineBinds(sql, binds) {
  let i = 0;
  const out = sql.replace(/\?/g, () => {
    const v = binds[i++];
    if (typeof v === 'number' && Number.isInteger(v)) return String(v);
    if (typeof v === 'string' && (/^(hail|wind)$/.test(v) || /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(v) || Object.values(HAZARDS).includes(v))) return `'${v}'`;
    throw new Error(`Refusing to inline ${JSON.stringify(v)}`);
  });
  if (i !== binds.length) throw new Error('Bound value count does not match.');
  return out;
}

async function query(sql, binds) {
  const bin = resolve('glm-worker/node_modules/wrangler/bin/wrangler.js');
  const { stdout } = await run(process.execPath, [bin, 'd1', 'execute', DB, '--remote', '--json', '--command', assertReadOnly(inlineBinds(sql, binds))], { timeout: 120000, maxBuffer: 256 << 20, cwd: resolve('archive-worker') });
  const out = JSON.parse(stdout.slice(stdout.indexOf('[')));
  if (!out[0]?.success) throw new Error('D1 query failed');
  if (out[0].meta?.rows_written || out[0].meta?.changed_db) throw new Error('D1 reported a write: stopping.');
  query.rowsRead = (query.rowsRead || 0) + (out[0].meta?.rows_read || 0);
  return out[0].results;
}

async function main() {
  const o = { out: 'archive', force: false, hazards: ['hail', 'wind'], from: 1, to: 12 };
  const a = process.argv.slice(2);
  for (let i = 0; i < a.length; i++) {
    if (a[i] === '--year') o.year = +a[++i];
    else if (a[i] === '--hazard') o.hazards = [a[++i]];
    else if (a[i] === '--from') o.from = +a[++i];
    else if (a[i] === '--to') o.to = +a[++i];
    else if (a[i] === '--out') o.out = a[++i];
    else if (a[i] === '--force') o.force = true;
    else throw new Error(`Unknown option ${a[i]}`);
  }
  if (!(o.year >= 2000 && o.year <= 2100)) throw new Error('--year YYYY is required');
  if (!o.hazards.every((h) => HAZARDS[h])) throw new Error('--hazard hail|wind');
  for (const hazard of o.hazards) {
    for (let m = o.from; m <= o.to; m++) {
      const ym = `${o.year}-${String(m).padStart(2, '0')}`;
      const file = join(o.out, reportKey(hazard, ym));
      if (existsSync(file) && !o.force) {
        console.log(`${hazard} ${ym}: already done`);
        continue;
      }
      const t = Date.now(), r0 = query.rowsRead || 0;
      const rec = await readReportMonth(hazard, ym, (sql, ...b) => query(sql, b));
      if (!rec) {
        console.log(`${hazard} ${ym}: not known (before both layers, or in the future): not written`);
        continue;
      }
      await mkdir(dirname(file), { recursive: true });
      await writeFile(`${file}.tmp`, JSON.stringify(rec));
      await rename(`${file}.tmp`, file);
      console.log(`${hazard} ${ym}: ${rec.rows.length} reports from ${rec.parts.map((p) => p.source).join('+')}${rec.skipped ? `, ${rec.skipped} left out (no state/position/size)` : ''}${rec.complete ? '' : ' (month under way)'}; ${(query.rowsRead || 0) - r0} rows read, ${Date.now() - t} ms`);
      await new Promise((r) => setTimeout(r, 1000));
    }
  }
}

if (import.meta.url === `file:///${process.argv[1].replace(/\\/g, '/')}` || import.meta.url.endsWith(process.argv[1]?.replace(/\\/g, '/'))) {
  main().catch((e) => {
    console.error(`report-months: ${e.message}`);
    process.exit(1);
  });
}
