#!/usr/bin/env node
// Daily lightning rollup: the 10-minute day files of the GLM archive -> one file per UTC month
// with one frame per day (src/studio/animation/archive/glmDaily.js has the format).
//
//   node scripts/animation/glm-daily.mjs [--start YYYY-MM] [--end YYYY-MM] [--out archive] [--force]
//        (default: every month that has at least one day file)
//
// Local only: reads and writes <out>/lightning/glm/v1/{bins,days,daily}. Uploading is
// scripts/animation/archive-upload.mjs --dataset glmDaily (after approval for --remote).
//
// Idempotent: a month is rebuilt only when its source days changed (the record keeps each source
// day's sha256 and the processing version) or with --force. Output goes to a temp name and is
// renamed, so an interrupted run never leaves a half-written month. Days without a day file stay
// "not in the archive" in the month; they are never zero.
import { readFileSync, writeFileSync, renameSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { gzipSync, gunzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const lib = (p) => import(pathToFileURL(join(ROOT, 'src', 'studio', 'animation', 'archive', p)).href);
const { openGrid, packGrid } = await lib('sparse.js');
const { dayFromBins, buildMonth, dailyKeys, daysInMonth, DAILY_PROCESSING, DAILY_PRODUCT } = await lib('glmDaily.js');

const sha = (b) => createHash('sha256').update(b).digest('hex');
const atomic = (path, data) => {
  mkdirSync(dirname(path), { recursive: true });
  const tmp = `${path}.tmp-${process.pid}`;
  writeFileSync(tmp, data);
  renameSync(tmp, path);
};

// Months that have at least one day file under <out>.
export function monthsHeld(out) {
  const base = join(out, 'lightning', 'glm', 'v1', 'days');
  if (!existsSync(base)) return [];
  const out2 = [];
  for (const y of readdirSync(base).sort()) for (const m of readdirSync(join(base, y)).sort()) if (readdirSync(join(base, y, m)).some((f) => /^\d{4}-\d\d-\d\d\.json$/.test(f))) out2.push(`${y}-${m}`);
  return out2;
}

// The day files a month is made from, with their checksums (what a month record must list).
export function monthSources(out, ym) {
  const [Y, M] = ym.split('-');
  const sources = [];
  for (let i = 1; i <= daysInMonth(ym); i++) {
    const date = `${ym}-${String(i).padStart(2, '0')}`;
    const recPath = join(out, 'lightning', 'glm', 'v1', 'days', Y, M, `${date}.json`);
    const binPath = join(out, 'lightning', 'glm', 'v1', 'bins', Y, M, `${date}.wsgrid.gz`);
    if (existsSync(recPath) && existsSync(binPath)) sources.push({ date, sha256: sha(readFileSync(binPath)) });
  }
  return sources;
}

// Months whose daily file is missing or doesn't list exactly the day files there now. The
// uploader refuses to upload while any is stale: a stale month would hide days that exist.
export function staleMonths(out) {
  return monthsHeld(out).filter((ym) => {
    const metaPath = join(out, dailyKeys(ym).meta);
    if (!existsSync(metaPath) || !existsSync(join(out, dailyKeys(ym).grid))) return true;
    const rec = JSON.parse(readFileSync(metaPath, 'utf8'));
    return rec.processing !== DAILY_PROCESSING || JSON.stringify(rec.sources) !== JSON.stringify(monthSources(out, ym));
  });
}

// Builds (or skips) one month. Returns { ym, status: 'built' | 'unchanged' | 'empty', record }.
export function rollMonth(out, ym, { force = false, log = () => {} } = {}) {
  const [Y, M] = ym.split('-');
  const sources = [];
  const results = new Map();
  let first = null;
  for (let i = 1; i <= daysInMonth(ym); i++) {
    const date = `${ym}-${String(i).padStart(2, '0')}`;
    const recPath = join(out, 'lightning', 'glm', 'v1', 'days', Y, M, `${date}.json`);
    const binPath = join(out, 'lightning', 'glm', 'v1', 'bins', Y, M, `${date}.wsgrid.gz`);
    if (!existsSync(recPath) || !existsSync(binPath)) continue;
    const rec = JSON.parse(readFileSync(recPath, 'utf8'));
    const gz = readFileSync(binPath);
    const s = sha(gz);
    if (rec.sha256 && rec.sha256 !== s) throw new Error(`${date}: the day file doesn't match its record's checksum. Re-run glm-archive for that day.`);
    sources.push({ date, sha256: s });
    results.set(date, { rec, gz });
  }
  if (!sources.length) return { ym, status: 'empty' };
  const keys = dailyKeys(ym);
  const metaPath = join(out, keys.meta), gridPath = join(out, keys.grid);
  if (!force && existsSync(metaPath) && existsSync(gridPath)) {
    const old = JSON.parse(readFileSync(metaPath, 'utf8'));
    if (old.processing === DAILY_PROCESSING && JSON.stringify(old.sources) === JSON.stringify(sources)) return { ym, status: 'unchanged', record: old };
  }
  const days = new Map();
  for (const [date, { rec, gz }] of results) {
    const g = openGrid(new Uint8Array(gunzipSync(gz)));
    first ||= g.header;
    if (g.header.grid?.id !== first.grid.id) throw new Error(`${date}: grid ${g.header.grid?.id} differs from ${first.grid.id}.`);
    const frames = g.header.frames.map((_, b) => g.frameAt(b));
    const r = dayFromBins(g.header, frames, rec, date);
    if (r.day.flashes !== rec.flashes) throw new Error(`${date}: the day sums to ${r.day.flashes} flashes but its record says ${rec.flashes}.`);
    days.set(date, r);
  }
  const { header, frames } = buildMonth(ym, days, first);
  const gz = gzipSync(packGrid(header, frames), { level: 9 });
  const held = header.days.filter((d) => d.inArchive);
  let filesPresent = 0, filesExpected = 0;
  for (const d of held) for (const r of Object.keys(d.expected)) (filesPresent += d.present[r]), (filesExpected += d.expected[r]);
  const record = {
    format: 'ws-archive-month',
    product: DAILY_PRODUCT,
    archiveVersion: 'v1',
    processing: DAILY_PROCESSING,
    month: ym,
    grid: first.grid.id,
    daysInMonth: header.days.length,
    daysInArchive: held.length,
    daysComplete: held.filter((d) => d.complete).length,
    // complete = every day of the month held and complete (a partial month is cached briefly).
    complete: held.length === header.days.length && held.every((d) => d.complete),
    flashes: held.reduce((a, d) => a + d.flashes, 0),
    filesExpected,
    filesPresent,
    days: header.days.map((d) => ({ date: d.date, inArchive: d.inArchive, complete: d.complete, flashes: d.flashes })),
    sources,
    key: keys.grid,
    bytes: gz.length,
    sha256: sha(gz),
    generated: new Date().toISOString(),
  };
  atomic(gridPath, gz);
  atomic(metaPath, JSON.stringify(record, null, 1));
  log(`${ym}: ${held.length} of ${header.days.length} days, ${record.flashes.toLocaleString('en-US')} flashes, ${(gz.length / 1024).toFixed(0)} KB`);
  return { ym, status: 'built', record };
}

export function rollMonths(out, { start, end, force = false, log = console.log } = {}) {
  const months = monthsHeld(out).filter((m) => (!start || m >= start) && (!end || m <= end));
  return months.map((ym) => rollMonth(out, ym, { force, log }));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const argv = process.argv.slice(2);
  const opt = (k) => {
    const i = argv.indexOf(`--${k}`);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  for (const k of ['start', 'end']) if (opt(k) && !/^\d{4}-\d\d$/.test(opt(k))) throw new Error(`--${k} is a month: YYYY-MM`);
  const out = resolve(opt('out') || join(ROOT, 'archive'));
  const res = rollMonths(out, { start: opt('start'), end: opt('end'), force: argv.includes('--force') });
  for (const r of res) if (r.status !== 'built') console.log(`${r.ym}: ${r.status}`);
  if (!res.length) console.log('No lightning days in the archive.');
}
