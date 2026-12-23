#!/usr/bin/env node
// Animation Corner archive uploader: local archive/ -> R2 bucket + D1 registry + manifests.
//
//   node scripts/animation/archive-upload.mjs [--dataset glm|mesh|all] [--start D] [--end D] [--dir archive]
//        (default: a dry run — prints what it would do and writes the plan; touches nothing)
//        --local                   put objects and registry rows into wrangler's LOCAL storage
//                                  (.wrangler/state under archive-worker/), for `npm run dev` there
//        --remote --approved       the production bucket and registry. Only after the owner's
//                                  approval; refused for any bucket not in ALLOWED_BUCKETS.
//        --sql-out file.sql        also keep the registry SQL
//        --force                   upload days already marked uploaded (corrections)
//        --concurrency N           object uploads at a time (default 8)
//
// What it uploads per day: the day record (.json) and its grids (.wsgrid.gz), with Content-Type
// and Cache-Control from the record (complete days cache long; incomplete days briefly: see
// archive-worker/src/index.js). Then a manifest per dataset (manifests/<dataset>.json: every day
// held, complete or not, with counts and coverage), and registry rows (partitions, gaps, daily
// stats, one ingest_jobs row of kind 'upload').
//
// Safety: this script never deletes. It refuses Hail Spectrum's buckets and databases by name
// (production, read-only for this project), and anything else not listed below.
import { readFileSync, writeFileSync, readdirSync, existsSync, statSync, mkdirSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { execFileSync, execFile } from 'node:child_process';
import { gunzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { hostname } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const ALLOWED_BUCKETS = ['weather-spectrum-archive'];
export const ALLOWED_DATABASES = ['weather-spectrum-archive-registry'];
const FORBIDDEN = /^hail-spectrum/i; // Hail Spectrum production: never written by this project
export const DATASETS = {
  glm: { id: 'glm-flash-density', version: 'v1', meta: 'lightning/glm/v1/days', data: 'lightning/glm/v1/bins' },
  mesh: { id: 'mesh-hail-day', version: 'v1', meta: 'hail/mesh/v1/days', data: 'hail/mesh/v1/days' },
  // JSON only (no grids): the day's record is the data.
  efc: { id: 'efc-hail-swath-day', version: 'v1', meta: 'hail/events/v1/days', data: null },
  // One file per UTC month, one frame per day (scripts/animation/glm-daily.mjs). Its registry
  // partition is keyed by the month's first day.
  glmDaily: { id: 'glm-flash-density-daily', version: 'v1', meta: 'lightning/glm/v1/daily', data: 'lightning/glm/v1/daily', monthly: true },
};
export const CACHE_COMPLETE = 'public, max-age=86400, s-maxage=604800';
export const CACHE_INCOMPLETE = 'public, max-age=600, s-maxage=600';

export function assertTarget(bucket, database) {
  if (FORBIDDEN.test(bucket) || FORBIDDEN.test(database)) throw new Error(`Refusing ${bucket} / ${database}: Hail Spectrum's storage is read-only for this project.`);
  if (!ALLOWED_BUCKETS.includes(bucket)) throw new Error(`Refusing bucket ${bucket}: not in ${ALLOWED_BUCKETS.join(', ')}.`);
  if (!ALLOWED_DATABASES.includes(database)) throw new Error(`Refusing database ${database}: not in ${ALLOWED_DATABASES.join(', ')}.`);
}

const q = (v) => (v == null ? 'NULL' : typeof v === 'number' ? (Number.isFinite(v) ? String(v) : 'NULL') : `'${String(v).replace(/'/g, "''")}'`);

// Every archived day of a dataset (in a date range), from the local archive.
export function scan(dir, ds, start = '0000-00-00', end = '9999-99-99') {
  const base = join(dir, ds.meta);
  if (!existsSync(base)) return [];
  const out = [];
  if (ds.monthly) {
    for (const y of readdirSync(base).sort())
      for (const f of readdirSync(join(base, y)).sort()) {
        const mm = /^(\d{4}-\d{2})\.json$/.exec(f);
        if (!mm || `${mm[1]}-31` < start || `${mm[1]}-01` > end) continue;
        const metaKey = `${ds.meta}/${y}/${mm[1]}.json`, dataKey = `${ds.data}/${y}/${mm[1]}.wsgrid.gz`;
        const dataPath = join(dir, dataKey);
        if (!existsSync(dataPath)) throw new Error(`${mm[1]}: the month record exists but its grids (${dataKey}) don't. Re-run glm-daily for that month.`);
        const rec = JSON.parse(readFileSync(join(dir, metaKey), 'utf8'));
        out.push({ day: `${mm[1]}-01`, metaKey, dataKey, metaPath: join(dir, metaKey), dataPath, rec, dataBytes: statSync(dataPath).size });
      }
    return out;
  }
  for (const y of readdirSync(base).sort())
    for (const m of readdirSync(join(base, y)).sort())
      for (const f of readdirSync(join(base, y, m)).sort()) {
        const mm = /^(\d{4}-\d{2}-\d{2})\.json$/.exec(f);
        if (!mm || mm[1] < start || mm[1] > end) continue;
        const day = mm[1];
        const metaKey = `${ds.meta}/${y}/${m}/${day}.json`;
        const rec = JSON.parse(readFileSync(join(dir, metaKey), 'utf8'));
        if (!ds.data) {
          out.push({ day, metaKey, dataKey: metaKey, metaPath: join(dir, metaKey), dataPath: join(dir, metaKey), rec, dataBytes: statSync(join(dir, metaKey)).size, jsonOnly: true });
          continue;
        }
        const dataKey = `${ds.data}/${y}/${m}/${day}.wsgrid.gz`;
        const dataPath = join(dir, dataKey);
        if (!existsSync(dataPath)) throw new Error(`${day}: the record exists but its grids (${dataKey}) don't. Re-run the ingest for that day.`);
        out.push({ day, metaKey, dataKey, metaPath: join(dir, metaKey), dataPath, rec, dataBytes: statSync(dataPath).size });
      }
  return out;
}

// Verifies a day before it leaves the machine: the stored file matches the record's checksum
// (sha256 of the .wsgrid.gz as written) and its container opens. Returns the grid header.
let openGrid = null;
export async function verify(d) {
  openGrid ||= (await import(pathToFileURL(join(ROOT, 'src', 'studio', 'animation', 'archive', 'sparse.js')).href)).openGrid;
  if (d.jsonOnly) {
    // JSON-only day: checksum of the file as written; it must parse and name its own day.
    const raw = readFileSync(d.dataPath);
    const rec = JSON.parse(raw.toString('utf8'));
    if (rec.date !== d.day || !Array.isArray(rec.rows)) throw new Error(`${d.day}: not a hail swath day file.`);
    d.sha = createHash('sha256').update(raw).digest('hex');
    d.header = null;
    return null;
  }
  const gz = readFileSync(d.dataPath);
  const sha = createHash('sha256').update(gz).digest('hex');
  if (d.rec.sha256 && sha !== d.rec.sha256) throw new Error(`${d.day}: checksum mismatch (record ${d.rec.sha256.slice(0, 12)}, file ${sha.slice(0, 12)}). Re-run the ingest for that day.`);
  d.sha = sha;
  d.header = openGrid(new Uint8Array(gunzipSync(gz))).header;
  return d.header;
}

const coverageOf = (rec) => (rec.filesExpected ? rec.filesPresent / rec.filesExpected : rec.hoursAvailable != null ? rec.hoursAvailable / 24 : null);

export function manifestOf(ds, days) {
  return {
    format: 'ws-archive-manifest',
    dataset: ds.id,
    version: ds.version,
    generated: new Date().toISOString(),
    days: days.map((d) => ({ day: d.day, complete: !!d.rec.complete, coverage: coverageOf(d.rec), records: d.rec.flashes ?? d.rec.cells ?? d.rec.rows?.length ?? null, bytes: d.dataBytes })),
  };
}

export function registrySql(ds, days, job) {
  // (No BEGIN/COMMIT: `wrangler d1 execute --file` runs the whole file as one transaction itself.)
  const lines = [];
  lines.push(`INSERT INTO ingest_jobs (dataset_id, version, kind, first_day, last_day, status, host, args) VALUES (${q(ds.id)}, ${q(ds.version)}, 'upload', ${q(days[0]?.day || '')}, ${q(days[days.length - 1]?.day || '')}, 'done', ${q(job.host)}, ${q(JSON.stringify(job.args))});`);
  for (const d of days) {
    const r = d.rec;
    lines.push(
      `INSERT INTO partitions (dataset_id, version, day, meta_key, data_key, data_bytes, sha256, complete, coverage, records, processing, processed_at, uploaded_at) VALUES (${[ds.id, ds.version, d.day, d.metaKey, d.dataKey, d.dataBytes, d.sha, r.complete ? 1 : 0, coverageOf(r), r.flashes ?? r.cells ?? r.rows?.length ?? null, r.processing, r.generated, job.at].map(q).join(', ')}) ON CONFLICT (dataset_id, version, day) DO UPDATE SET data_bytes = excluded.data_bytes, sha256 = excluded.sha256, complete = excluded.complete, coverage = excluded.coverage, records = excluded.records, processing = excluded.processing, processed_at = excluded.processed_at, uploaded_at = excluded.uploaded_at;`,
    );
    lines.push(`DELETE FROM coverage_gaps WHERE dataset_id = ${q(ds.id)} AND version = ${q(ds.version)} AND day = ${q(d.day)};`);
    for (const g of gapsOf(r, d.day, d.header)) lines.push(`INSERT INTO coverage_gaps (dataset_id, version, day, from_utc, to_utc, reason) VALUES (${[ds.id, ds.version, d.day, g.from, g.to, g.reason].map(q).join(', ')});`);
    for (const [stat, value] of statsOf(r)) lines.push(`INSERT INTO daily_stats (dataset_id, version, day, stat, value) VALUES (${[ds.id, ds.version, d.day, stat, value].map(q).join(', ')}) ON CONFLICT (dataset_id, version, day, stat) DO UPDATE SET value = excluded.value;`);
  }
  return lines.join('\n') + '\n';
}

const iso = (ms) => new Date(ms).toISOString().replace('.000', '');
// Missing observation periods of a day. GLM: every bin where a satellite had fewer files than
// expected (the grid header's per-bin coverage), and hours never processed (partialHours: a run
// limited to some hours). MESH: the radar hours missing from Hail Spectrum's daily field.
export function gapsOf(r, day, header = null) {
  const out = [];
  if (header?.coverage && header.expectedFilesPerBin) {
    const d0 = Date.parse(header.start || `${day}T00:00:00Z`);
    const bin = (header.binMinutes || r.binMinutes) * 60e3;
    for (const [sat, per] of Object.entries(header.coverage))
      per.forEach((n, i) => {
        if (n < header.expectedFilesPerBin) out.push({ from: iso(d0 + i * bin), to: iso(d0 + (i + 1) * bin), reason: `${sat}: ${header.expectedFilesPerBin - n} of ${header.expectedFilesPerBin} files missing upstream` });
      });
  }
  if (header?.binMinutes === 1440 && Array.isArray(header.days)) {
    // Daily rollup (a month): a day not held, or a day with satellite files missing.
    for (const d of header.days) {
      const from = `${d.date}T00:00:00Z`, to = iso(Date.parse(from) + 86400e3);
      if (!d.inArchive) out.push({ from, to, reason: 'day not in the archive' });
      else for (const role of Object.keys(d.expected || {})) if (d.present[role] < d.expected[role]) out.push({ from, to, reason: `${d.sats?.[role] || role}: ${d.expected[role] - d.present[role]} of ${d.expected[role]} files missing upstream` });
    }
  }
  if (r.partialHours?.length) {
    const done = new Set(r.partialHours.map(Number));
    for (let h = 0; h < 24; h++) if (!done.has(h)) out.push({ from: `${day}T${String(h).padStart(2, '0')}:00:00Z`, to: iso(Date.parse(`${day}T00:00:00Z`) + (h + 1) * 3600e3), reason: 'hour not processed' });
  }
  for (const h of r.hoursMissing || []) {
    // MESH: an hour as a time ('YYYY-MM-DDTHH...') or an index from the convective day's 12Z start.
    const from = typeof h === 'string' && h.includes('T') ? iso(Date.parse(h.length <= 13 ? `${h}:00:00Z` : h)) : iso(Date.parse(`${day}T12:00:00Z`) + Number(h) * 3600e3);
    out.push({ from, to: iso(Date.parse(from) + 3600e3), reason: 'radar hour missing' });
  }
  // One row per start time (the registry's key): both satellites short in the same bin or day
  // become one gap naming both, never two rows that collide.
  const byFrom = new Map();
  for (const g of out) {
    const had = byFrom.get(g.from);
    if (!had) byFrom.set(g.from, { ...g });
    else {
      if (g.to > had.to) had.to = g.to;
      had.reason = `${had.reason}; ${g.reason}`;
    }
  }
  return [...byFrom.values()];
}

export function statsOf(r) {
  if (r.product === 'goes-glm-flash-density-daily') return [['flashes', r.flashes], ['days_in_archive', r.daysInArchive], ['days_complete', r.daysComplete]];
  if (r.product === 'goes-glm-flash-density') return [['flashes', r.complete || r.flashes ? r.flashes : null]];
  if (r.format === 'ws-hail-swath-days') return [['swaths', r.rows.length], ['swaths_ge_1in', r.rows.filter((x) => x[2] >= 1).length], ['swaths_ge_2in', r.rows.filter((x) => x[2] >= 2).length]];
  if (r.product === 'mrms-mesh-hail-day') return [['km2_ge_1in', r.km2GE1in ?? null], ['km2_ge_2in', r.km2GE2in ?? null], ['peak_mm', r.peakMm ?? null]];
  return [];
}

const WRANGLER = join(ROOT, 'glm-worker', 'node_modules', 'wrangler', 'bin', 'wrangler.js');
function wrangler(args, { dry }) {
  const all = [WRANGLER, ...args, '--config', join(ROOT, 'archive-worker', 'wrangler.toml')];
  if (dry) return console.log(`  would run: wrangler ${args.join(' ')}`);
  if (!existsSync(WRANGLER)) throw new Error('wrangler not found: run `npm install` in glm-worker (or archive-worker).');
  execFileSync(process.execPath, all, { stdio: ['ignore', 'pipe', 'inherit'], cwd: join(ROOT, 'archive-worker') });
}
// Object uploads, several at a time (each is its own wrangler process, ~3 s). A failure is retried
// twice with backoff; one that still fails stops the run before the registry is written, so the
// registry never lists a day whose objects aren't all there.
async function putAll(jobs, { dry, concurrency = 8 }) {
  if (dry) return jobs.forEach((args) => wrangler(args, { dry }));
  if (!existsSync(WRANGLER)) throw new Error('wrangler not found: run `npm install` in glm-worker (or archive-worker).');
  const once = (args) =>
    new Promise((res, rej) =>
      execFile(process.execPath, [WRANGLER, ...args, '--config', join(ROOT, 'archive-worker', 'wrangler.toml')], { cwd: join(ROOT, 'archive-worker'), timeout: 120000, maxBuffer: 8 << 20 }, (e, _o, err) => (e ? rej(new Error(`${args[3]}: ${String(err || e.message).trim().split('\n').pop()}`)) : res())),
    );
  let next = 0, done = 0, failed = null;
  const worker = async () => {
    while (next < jobs.length && !failed) {
      const args = jobs[next++];
      for (let k = 0; ; k++) {
        try {
          await once(args);
          break;
        } catch (e) {
          if (k >= 2) {
            failed = e;
            return;
          }
          await new Promise((r) => setTimeout(r, 2000 * 2 ** k * (0.5 + Math.random())));
        }
      }
      if (++done % 100 === 0 || done === jobs.length) console.log(`  ${done} of ${jobs.length} objects`);
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, jobs.length) }, worker));
  if (failed) throw new Error(`Upload stopped (the registry was not updated): ${failed.message}`);
}

async function main() {
  const argv = process.argv.slice(2);
  const opt = (k, d = null) => {
    const i = argv.indexOf(`--${k}`);
    return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : d;
  };
  const flag = (k) => argv.includes(`--${k}`);
  const dir = resolve(opt('dir', join(ROOT, 'archive')));
  const which = opt('dataset', 'all');
  const local = flag('local');
  const remote = flag('remote');
  if (local && remote) throw new Error('Choose --local or --remote, not both.');
  if (remote && !flag('approved')) throw new Error('--remote writes to production storage: add --approved only after the owner has approved this upload.');
  const bucket = opt('bucket', ALLOWED_BUCKETS[0]);
  const database = opt('database', ALLOWED_DATABASES[0]);
  assertTarget(bucket, database);
  const dry = !local && !remote;
  const where = remote ? '--remote' : '--local';
  console.log(`${dry ? 'DRY RUN (nothing is uploaded)' : remote ? 'REMOTE (production)' : 'LOCAL (wrangler local storage)'}: ${dir} -> ${bucket} + ${database}`);
  const at = new Date().toISOString();
  const job = { host: hostname(), at, args: { dataset: which, start: opt('start'), end: opt('end'), mode: dry ? 'dry-run' : remote ? 'remote' : 'local' } };
  // A month file that doesn't list exactly the day files here would hide days (or keep a
  // replaced one): rebuild those first.
  if (['all', 'glm', 'glmDaily'].includes(which)) {
    const { staleMonths } = await import('./glm-daily.mjs');
    const stale = staleMonths(dir);
    if (stale.length) throw new Error(`The daily lightning rollup is out of date for ${stale.join(', ')}: run node scripts/animation/glm-daily.mjs first.`);
  }
  let sqlAll = '';
  for (const [k, ds] of Object.entries(DATASETS)) {
    if (which !== 'all' && which !== k) continue;
    const days = scan(dir, ds, opt('start') || undefined, opt('end') || undefined);
    if (!days.length) {
      console.log(`${ds.id}: no days in ${dir}`);
      continue;
    }
    let bytes = 0;
    for (const d of days) {
      await verify(d);
      bytes += d.dataBytes + (d.jsonOnly ? 0 : statSync(d.metaPath).size);
    }
    console.log(`${ds.id}: ${days.length} ${ds.monthly ? 'month' : 'day'}${days.length === 1 ? '' : 's'} (${days.filter((d) => d.rec.complete).length} complete), ${(bytes / 1024).toFixed(0)} KB, ${days.length * (days[0].jsonOnly ? 1 : 2)} objects + manifest`);
    const jobs = [];
    for (const d of days) {
      const cc = d.rec.complete ? CACHE_COMPLETE : CACHE_INCOMPLETE;
      if (!d.jsonOnly) jobs.push(['r2', 'object', 'put', `${bucket}/${d.dataKey}`, '--file', d.dataPath, '--content-type', 'application/octet-stream', '--cache-control', cc, where]);
      jobs.push(['r2', 'object', 'put', `${bucket}/${d.metaKey}`, '--file', d.metaPath, '--content-type', 'application/json', '--cache-control', cc, where]);
    }
    await putAll(jobs, { dry, concurrency: Number(opt('concurrency', 8)) });
    const manPath = join(dir, 'manifests', `${ds.id}.json`);
    mkdirSync(dirname(manPath), { recursive: true });
    writeFileSync(manPath, JSON.stringify(manifestOf(ds, days), null, 1));
    wrangler(['r2', 'object', 'put', `${bucket}/manifests/${ds.id}.json`, '--file', manPath, '--content-type', 'application/json', where], { dry });
    sqlAll += registrySql(ds, days, job);
  }
  if (!sqlAll) return;
  const sqlPath = opt('sql-out') || join(dir, '_work', `registry-${at.replace(/[:.]/g, '-')}.sql`);
  mkdirSync(dirname(sqlPath), { recursive: true });
  writeFileSync(sqlPath, sqlAll);
  console.log(`registry SQL: ${sqlPath}`);
  wrangler(['d1', 'execute', database, '--file', sqlPath, where, '--yes'], { dry });
  console.log(dry ? 'Dry run finished: run again with --local to try it in local storage.' : 'Done.');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    console.error(`archive-upload: ${e.message}`);
    process.exit(1);
  });
}
