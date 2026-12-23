#!/usr/bin/env node
// Historical GOES GLM lightning -> Animation Corner density archive.
//
//   node scripts/animation/glm-archive.mjs --start 2025-05-16 [--end 2025-05-17]
//        [--out archive] [--bin 10] [--concurrency 8] [--max-gb 20]
//        [--dry-run] [--force] [--hours 0-23] [--quiet] [--no-daily]
//
// After the days, the months they fall in are rolled up into the daily archive
// (scripts/animation/glm-daily.mjs; --no-daily skips that).
//
// Reads NOAA's public GOES-R buckets (noaa-goes16/17/18/19, product
// GLM-L2-LCFA, one netCDF-4 file per 20 s per satellite), counts good-quality
// flashes per cell of the 5 km equal-area grid (src/studio/animation/archive/
// grid.js) in fixed time bins, and writes one file per UTC day:
//
//   <out>/lightning/glm/v1/bins/YYYY/MM/YYYY-MM-DD.wsgrid.gz   frames = bins
//   <out>/lightning/glm/v1/days/YYYY/MM/YYYY-MM-DD.json         day record
//
// The local tree mirrors the R2 key layout (docs/animation-corner/
// infrastructure.md); scripts/animation/archive-upload.mjs uploads it later.
//
// Unattended-safe:
//   - resumable: each finished hour is checkpointed under <out>/_work/; a
//     rerun skips finished days (same version) and finished hours;
//   - idempotent: outputs are written to a temp name and renamed;
//   - bounded: concurrency, per-request timeouts (body included), retries with
//     exponential backoff + jitter, and a total download budget (--max-gb);
//   - honest: every expected 20 s file is accounted for per bin and
//     satellite (present / missing / corrupt). Missing is never zero.
//
// Raw netCDF files are not kept: download -> parse -> discard.

import { mkdir, readFile, writeFile, rename, rm, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { gzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { NA5, cellOf } from '../../src/studio/animation/archive/grid.js';
import { packGrid, frameFromEntries } from '../../src/studio/animation/archive/sparse.js';
import { readFlashes, fileTimes, satellitesFor, SPLIT_LON } from './lib/glm-extract.mjs';

export const ARCHIVE_VERSION = 'v1';
const PROCESSING = 'glm-density-v1'; // bump when counting rules change

// ── args ──────────────────────────────────────────────────────────────────
function args(argv) {
  const o = { out: 'archive', bin: 10, concurrency: 8, maxGb: 20, dryRun: false, force: false, hours: [0, 23], quiet: false };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i], v = argv[i + 1];
    if (a === '--start') (o.start = v), i++;
    else if (a === '--end') (o.end = v), i++;
    else if (a === '--out') (o.out = v), i++;
    else if (a === '--bin') (o.bin = +v), i++;
    else if (a === '--concurrency') (o.concurrency = +v), i++;
    else if (a === '--max-gb') (o.maxGb = +v), i++;
    else if (a === '--hours') (o.hours = v.split('-').map(Number)), i++;
    else if (a === '--dry-run') o.dryRun = true;
    else if (a === '--force') o.force = true;
    else if (a === '--retry-incomplete') o.retryIncomplete = true;
    else if (a === '--quiet') o.quiet = true;
    else if (a === '--no-daily') o.noDaily = true;
    else throw new Error(`Unknown option ${a}`);
  }
  if (!/^\d{4}-\d\d-\d\d$/.test(o.start || '')) throw new Error('--start YYYY-MM-DD is required');
  o.end ||= o.start;
  if (!(o.bin > 0 && 60 % o.bin === 0)) throw new Error('--bin must divide 60 (minutes)');
  if (!(o.concurrency >= 1 && o.concurrency <= 32)) throw new Error('--concurrency 1..32');
  return o;
}

const DAY = 86400000;
const iso = (ms) => new Date(ms).toISOString().slice(0, 10);
const doy = (ms) => String(Math.floor((ms - Date.UTC(new Date(ms).getUTCFullYear(), 0, 1)) / DAY) + 1).padStart(3, '0');
const log = (o, ...m) => !o.quiet && console.log(...m);

// ── network (bounded) ─────────────────────────────────────────────────────
let downloadedBytes = 0;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fetchBytes(url, { timeoutMs = 45000, tries = 4 } = {}) {
  let last;
  for (let k = 0; k < tries; k++) {
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(new Error('timeout')), timeoutMs);
    try {
      const r = await fetch(url, { signal: ac.signal, headers: { 'user-agent': 'weather-spectrum-archive/1' } });
      if (r.status === 404) return { status: 404 };
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const buf = await r.arrayBuffer(); // inside the deadline: body included
      downloadedBytes += buf.byteLength;
      return { status: 200, buf };
    } catch (e) {
      last = e;
      await sleep(Math.min(20000, 500 * 2 ** k) * (0.5 + Math.random()));
    } finally {
      clearTimeout(timer);
    }
  }
  throw last;
}

async function listHour(sat, ms) {
  const d = new Date(ms);
  const prefix = `GLM-L2-LCFA/${d.getUTCFullYear()}/${doy(ms)}/${String(d.getUTCHours()).padStart(2, '0')}/`;
  const keys = [];
  let token = '';
  for (let page = 0; page < 10; page++) {
    const url = `https://noaa-goes${sat}.s3.amazonaws.com/?list-type=2&prefix=${prefix}${token ? `&continuation-token=${encodeURIComponent(token)}` : ''}`;
    const r = await fetchBytes(url, { timeoutMs: 20000 });
    if (r.status === 404) break;
    const xml = new TextDecoder().decode(r.buf);
    for (const m of xml.matchAll(/<Key>([^<]+)<\/Key>/g)) keys.push(m[1]);
    const t = xml.match(/<NextContinuationToken>([^<]+)<\/NextContinuationToken>/);
    if (!t) break;
    token = t[1];
  }
  // Reprocessed duplicates share a start time: keep the newest creation.
  const byStart = new Map();
  for (const key of keys) {
    const ft = fileTimes(key);
    if (!ft) continue;
    const s = ft.start.getTime();
    const prev = byStart.get(s);
    if (!prev || ft.created > prev.created) byStart.set(s, { key, start: s, end: ft.end.getTime(), created: ft.created });
  }
  return [...byStart.values()].sort((a, b) => a.start - b.start);
}

async function pool(items, n, fn) {
  let i = 0;
  const run = async () => {
    while (i < items.length) {
      const k = i++;
      await fn(items[k], k);
    }
  };
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, run));
}

// ── one hour of one satellite ─────────────────────────────────────────────
// Files whose start time falls in [h0, h0+1h) belong to this hour (coverage is
// accounted by file start). Flashes are binned by their own time and may land
// in the neighbouring bin/day; the day assembler routes them.
async function processHour(o, sat, role, h0) {
  const files = (await listHour(sat, h0)).filter((f) => f.start >= h0 && f.start < h0 + 3600000);
  return processFiles(o, sat, role, files);
}

async function processFiles(o, sat, role, files) {
  const res = { sat, role, files: [], cells: {}, spill: [], stats: { total: 0, quality: 0, sector: 0, outside: 0, kept: 0 } };
  const cells = new Map(); // `${binStartMs}` -> Map(cell -> n)
  await pool(files, o.concurrency, async (f) => {
    const url = `https://noaa-goes${sat}.s3.amazonaws.com/${f.key}`;
    let status = 'ok', err = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        if (downloadedBytes > o.maxGb * 1e9) throw Object.assign(new Error('download budget reached'), { budget: true });
        const r = await fetchBytes(url);
        if (r.status === 404) {
          status = 'missing';
          break;
        }
        const { flashes, total, rejectedQuality } = readFlashes(r.buf, f.start);
        res.stats.total += total;
        res.stats.quality += rejectedQuality;
        for (let i = 0; i < flashes.length; i += 3) {
          const lon = flashes[i], lat = flashes[i + 1], t = flashes[i + 2];
          if (role === 'east' ? lon < SPLIT_LON : lon >= SPLIT_LON) {
            res.stats.sector++;
            continue;
          }
          const c = cellOf(NA5, lon, lat);
          if (c < 0) {
            res.stats.outside++;
            continue;
          }
          const b = String(t - (t % (o.bin * 60000)));
          let m = cells.get(b);
          if (!m) cells.set(b, (m = new Map()));
          m.set(c, (m.get(c) || 0) + 1);
          res.stats.kept++;
        }
        status = 'ok';
        err = null;
        break;
      } catch (e) {
        if (e.budget) throw e;
        status = 'corrupt';
        err = String(e.message || e).slice(0, 120);
      }
    }
    res.files.push({ start: f.start, status, ...(err ? { err } : {}) });
  });
  for (const [b, m] of cells) res.cells[b] = [...m];
  res.files.sort((a, b) => a.start - b.start);
  return res;
}

// ── one UTC day ───────────────────────────────────────────────────────────
async function processDay(o, d0) {
  const date = iso(d0);
  const [Y, M] = date.split('-');
  const outBin = join(o.out, 'lightning/glm', ARCHIVE_VERSION, 'bins', Y, M, `${date}.wsgrid.gz`);
  const outDay = join(o.out, 'lightning/glm', ARCHIVE_VERSION, 'days', Y, M, `${date}.json`);
  if (!o.force && existsSync(outDay)) {
    try {
      const rec = JSON.parse(await readFile(outDay, 'utf8'));
      // Done once every hour was read (files NOAA doesn't have stay recorded as missing);
      // --retry-incomplete reads days with missing files again (NOAA sometimes fills them later).
      if (rec.processing === PROCESSING && rec.binMinutes === o.bin && !rec.partialHours && (rec.complete || !o.retryIncomplete)) {
        log(o, `${date}: already archived (${rec.flashes} flashes) — skip`);
        return rec;
      }
    } catch {}
  }
  const sats = satellitesFor(date);
  const roles = Object.entries(sats).filter(([, s]) => s);
  const binMs = o.bin * 60000;
  const nBins = DAY / binMs;
  const expectedPerBin = o.bin * 3; // one file per 20 s
  if (o.dryRun) {
    log(o, `${date}: would read ${roles.map(([r, s]) => `G${s} (${r})`).join(' + ')}, ${roles.length * 4320} files expected, ~${(roles.length * 1.4).toFixed(1)} GB`);
    return null;
  }
  const work = join(o.out, '_work/glm', date);
  await mkdir(work, { recursive: true });

  // Hours: this day's 24, plus the last hour of the previous day for flashes
  // whose file started before midnight but whose time is after it.
  const hourList = [];
  for (let h = o.hours[0]; h <= o.hours[1]; h++) hourList.push(d0 + h * 3600000);
  const prevHour = d0 - 3600000;

  const perBin = Array.from({ length: nBins }, () => new Map());
  const coverage = {}; // sat -> Int16Array(nBins) of present files; -1 corrupt counted separately
  const corrupt = {};
  const stats = { total: 0, quality: 0, sector: 0, outside: 0, kept: 0 };
  const t0 = Date.now();
  const startBytes = downloadedBytes;

  for (const [role, sat] of roles) {
    coverage[`G${sat}`] = new Array(nBins).fill(0);
    corrupt[`G${sat}`] = new Array(nBins).fill(0);
    for (const h0 of [prevHour, ...hourList]) {
      const isPrev = h0 === prevHour;
      const ck = join(work, `G${sat}-${isPrev ? 'prev' : String(new Date(h0).getUTCHours()).padStart(2, '0')}.json`);
      let res;
      if (existsSync(ck)) res = JSON.parse(await readFile(ck, 'utf8'));
      else {
        res = isPrev ? await processTail(o, sat, role, h0) : await processHour(o, sat, role, h0);
        await writeFile(`${ck}.tmp`, JSON.stringify(res));
        await rename(`${ck}.tmp`, ck);
        if (!isPrev) log(o, `  ${date} G${sat} ${String(new Date(h0).getUTCHours()).padStart(2, '0')}Z: ${res.files.filter((f) => f.status === 'ok').length}/${res.files.length} files, ${res.stats.kept} flashes  (${(downloadedBytes / 1e9).toFixed(2)} GB so far)`);
      }
      if (!isPrev) {
        for (const k of Object.keys(stats)) stats[k] += res.stats[k] || 0;
        for (const f of res.files) {
          const b = Math.floor((f.start - d0) / binMs);
          if (b < 0 || b >= nBins) continue;
          if (f.status === 'ok') coverage[`G${sat}`][b]++;
          else if (f.status === 'corrupt') corrupt[`G${sat}`][b]++;
        }
      }
      for (const [b, entries] of Object.entries(res.cells)) {
        const bi = (Number(b) - d0) / binMs;
        if (bi < 0 || bi >= nBins) continue; // belongs to another day
        const m = perBin[bi];
        for (const [c, n] of entries) m.set(c, (m.get(c) || 0) + n);
      }
    }
  }
  // Flashes counted in stats.kept that fell into the next day are dropped here
  // and picked up by that day's "prev" pass, so recompute kept from frames.
  const frames = perBin.map((m) => frameFromEntries(m));
  const binTotals = frames.map((f) => f.total());
  const flashes = binTotals.reduce((a, b) => a + b, 0);

  const satsUsed = roles.map(([role, s]) => ({ role, sat: `G${s}`, bucket: `noaa-goes${s}`, sector: role === 'east' ? `lon >= ${SPLIT_LON}` : `lon < ${SPLIT_LON}` }));
  const missingBins = [];
  for (let b = 0; b < nBins; b++) {
    for (const s of satsUsed) if (coverage[s.sat][b] < expectedPerBin) missingBins.push([b, s.sat, coverage[s.sat][b]]);
  }
  const fullHours = o.hours[0] === 0 && o.hours[1] === 23;
  const header = {
    product: 'goes-glm-flash-density',
    archiveVersion: ARCHIVE_VERSION,
    processing: PROCESSING,
    date,
    start: new Date(d0).toISOString(),
    binMinutes: o.bin,
    grid: { id: NA5.id, cols: NA5.cols, rows: NA5.rows, cellKm: NA5.cellKm, crs: NA5.crs, x0: NA5.x0, y0: NA5.y0 },
    units: 'flashes per 5 km x 5 km cell (25 km²) per bin',
    measure: 'GLM-L2-LCFA flash centroids, flash_quality_flag == 0, binned by time of first optical event',
    satellites: satsUsed,
    expectedFilesPerBin: expectedPerBin,
    coverage, // files present per bin per satellite
    corrupt,
    binTotals,
    source: 'NOAA GOES-R Series Geostationary Lightning Mapper (GLM) L2 LCFA, NOAA Open Data Dissemination (AWS)',
    credit: 'Lightning: NOAA GOES GLM (satellite-detected total lightning)',
    generated: new Date().toISOString(),
  };
  const raw = packGrid(header, frames);
  const gz = gzipSync(raw, { level: 9 });
  const sha256 = createHash('sha256').update(gz).digest('hex');
  await mkdir(dirname(outBin), { recursive: true });
  await mkdir(dirname(outDay), { recursive: true });
  await writeFile(`${outBin}.tmp`, gz);
  await rename(`${outBin}.tmp`, outBin);
  const complete = fullHours && missingBins.length === 0;
  const rec = {
    format: 'ws-archive-day',
    product: header.product,
    archiveVersion: ARCHIVE_VERSION,
    processing: PROCESSING,
    date,
    binMinutes: o.bin,
    grid: NA5.id,
    satellites: satsUsed.map((s) => s.sat),
    flashes,
    nonEmptyCells: frames.reduce((a, f) => a + f.size, 0),
    filesExpected: satsUsed.length * nBins * expectedPerBin,
    filesPresent: Object.values(coverage).flat().reduce((a, b) => a + b, 0),
    filesCorrupt: Object.values(corrupt).flat().reduce((a, b) => a + b, 0),
    incompleteBins: missingBins.length,
    complete,
    partialHours: fullHours ? null : o.hours,
    filtered: { qualityFlag: stats.quality, otherSatelliteSector: stats.sector, outsideGrid: stats.outside },
    key: `lightning/glm/${ARCHIVE_VERSION}/bins/${Y}/${M}/${date}.wsgrid.gz`,
    bytes: gz.length,
    rawBytes: raw.length,
    sha256,
    downloadBytes: downloadedBytes - startBytes,
    seconds: Math.round((Date.now() - t0) / 1000),
    generated: header.generated,
  };
  await writeFile(`${outDay}.tmp`, JSON.stringify(rec, null, 1));
  await rename(`${outDay}.tmp`, outDay);
  await rm(work, { recursive: true, force: true });
  log(o, `${date}: ${flashes.toLocaleString()} flashes, ${rec.filesPresent}/${rec.filesExpected} files, ${(gz.length / 1024).toFixed(0)} KB, ${rec.seconds}s${complete ? '' : `, ${missingBins.length} incomplete bins`}`);
  return rec;
}

// Last hour of the previous day: only its final files can hold flashes after
// midnight (a file spans 20 s; offsets run a few seconds past its end).
async function processTail(o, sat, role, h0) {
  const files = (await listHour(sat, h0)).filter((f) => f.start >= h0 + 3600000 - 45000 && f.start < h0 + 3600000);
  const res = await processFiles(o, sat, role, files);
  res.files = []; // that day's coverage is accounted by that day
  return res;
}
async function main() {
  const o = args(process.argv);
  const t0 = Date.parse(`${o.start}T00:00:00Z`), t1 = Date.parse(`${o.end}T00:00:00Z`);
  if (!(t1 >= t0)) throw new Error('--end must not be before --start');
  if ((t1 - t0) / DAY > 60 && !o.dryRun) throw new Error('More than 60 days in one run: split the backfill (this is deliberate)');
  const recs = [];
  for (let d = t0; d <= t1; d += DAY) {
    try {
      const r = await processDay(o, d);
      if (r) recs.push(r);
      // Keep the daily rollup in step after every day, so a run that stops part-way never
      // leaves a month file that hides days already written.
      if (r && !o.dryRun && !o.noDaily) {
        const { rollMonth } = await import('./glm-daily.mjs');
        rollMonth(o.out, iso(d).slice(0, 7), { log: (m) => log(o, `daily rollup ${m}`) });
      }
    } catch (e) {
      console.error(`${iso(d)}: FAILED — ${e.message}`);
      if (/budget/.test(e.message)) break;
    }
  }
  if (!o.dryRun) log(o, `done: ${recs.length} day(s), ${(downloadedBytes / 1e9).toFixed(2)} GB downloaded`);
}

if (import.meta.url === `file:///${process.argv[1].replace(/\\/g, '/')}` || process.argv[1]?.endsWith('glm-archive.mjs')) {
  main().catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}
