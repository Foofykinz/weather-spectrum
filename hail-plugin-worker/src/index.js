// Hail plugin: Animation Corner reads Hail Spectrum's hail data where it is, copying nothing.
//
//   GET /v1/hail/mesh/v1/days/YYYY/MM/YYYY-MM-DD.json        a hail day's record (stats)
//   GET /v1/hail/mesh/v1/days/YYYY/MM/YYYY-MM-DD.wsgrid.gz   its 3 frames on the 5 km grid
//   GET /v1/hail/events/v1/days/YYYY/MM/YYYY-MM-DD.json      the day's storm swaths
//   GET /v1/hail/reports/v1/{hail|wind}/YYYY/YYYY-MM.json     a month of preliminary storm reports
//                                                             (years past Studio's final SPC files)
//   GET /health
//
// The paths and shapes are those Animation Corner's loaders already read (products/mesh.js), so
// the browser only changes its base address for hail.
//
// READ ONLY toward Hail Spectrum. The bindings are Hail Spectrum's own production bucket and
// database (see wrangler.toml), so this code reaches them only through readOnlySource(): R2 GET
// of the daily MESH field and sidecar (two key shapes), and D1 SELECTs that assertReadOnly
// accepts. No put, delete, insert, update or schema statement exists here; test/run.test.mjs
// fails the build if one appears in this file.
//
// Nothing is stored: each answer is computed from Hail Spectrum's data on request and kept only in
// Cloudflare's cache (Cache API, per data center) and the browser's cache, by Cache-Control:
// a final day for a week at the edge and a day in browsers; a day still gaining radar hours
// (within MESH_LIVE_DAYS of today, as Hail Spectrum defines it) or missing hours for 10 minutes.
// Missing is never zero: a day Hail Spectrum doesn't have is a 404; a day outside the swath
// table's coverage is a 404 (unknown), never an empty day; a read failure is a 503, never cached.
// Load on Hail Spectrum's databases (shared with hailspectrum.com): one indexed query per new swath
// day (~2,800 rows read, ~9 ms), plus a 1-row index check for days with no swaths; for a report
// month, primary-key/first-index-row lookups and one or two (hazard, time)-index range reads (rows
// read = that hazard's reports that month, all layers); at most DB_SLOTS queries at a time per
// isolate across both databases; never a table scan (see efcDay.js on why MIN/MAX is gone).

import { deriveMeshDay, meshHeader, meshRecord, MESH_SOURCE_PREFIX } from '../../src/studio/animation/archive/meshDay.js';
import { packGrid } from '../../src/studio/animation/archive/sparse.js';
import { assertReadOnly, readEfcDay } from '../../src/studio/animation/archive/efcDay.js';
import { readReportMonth } from '../../src/studio/animation/archive/reportMonth.js';

export const MESH_LIVE_DAYS = 2; // Hail Spectrum workers/cache-refresher/src/swaths.js
export const ROUTE_RE = /^\/v1\/hail\/(mesh\/v1\/days\/(\d{4})\/(\d{2})\/(\d{4}-\d{2}-\d{2})\.(json|wsgrid\.gz)|events\/v1\/days\/(\d{4})\/(\d{2})\/(\d{4}-\d{2}-\d{2})\.json)$/;
export const REPORT_RE = /^\/v1\/hail\/reports\/v1\/(hail|wind)\/(\d{4})\/(\d{4})-(0[1-9]|1[0-2])\.json$/;
export const DEFAULT_ORIGINS = ['https://theweatherspectrum.com', 'https://www.theweatherspectrum.com', 'http://localhost:5173', 'http://127.0.0.1:5199', 'http://localhost:5199'];
export const CACHE = {
  final: 'public, max-age=86400, s-maxage=604800',
  live: 'public, max-age=600, s-maxage=600',
  // A finished report month can still change (NCEI publishes a month; SPC removes a report): a day.
  settled: 'public, max-age=3600, s-maxage=86400',
};
const SOURCE_KEY_RE = new RegExp(`^${MESH_SOURCE_PREFIX.replace(/\//g, '\\/')}\\/\\d{4}-\\d{2}-\\d{2}\\.(bin|json)$`);

// The only way this Worker touches Hail Spectrum's storage.
export function readOnlySource(env) {
  return {
    async get(key) {
      if (!SOURCE_KEY_RE.test(key)) throw new Error(`Refusing to read ${key}.`);
      return env.HAIL_SOURCE.get(key);
    },
    // Hail Spectrum's storm-events database (reports), same rules and the same slots.
    async selectEvents(sql, ...binds) {
      return limited(() => selectNow(env.HAIL_EVENTS, sql, binds));
    },
    async select(sql, ...binds) {
      return limited(() => selectNow(env.HAIL_DB, sql, binds));
    },
  };
  async function limited(run) {
      // D1 answers "overloaded" when the database (shared with hailspectrum.com) is busy: wait and
      // try again, twice at most, without holding a slot while waiting. Anything else fails at once.
      for (let k = 0; ; k++) {
        await dbSlot();
        try {
          return await run();
        } catch (e) {
          if (k >= 2 || !/overloaded|too many resources/i.test(String(e?.message || e))) throw e;
        } finally {
          dbFree();
        }
        await new Promise((r) => setTimeout(r, OVERLOAD_WAIT_MS * (k + 1) * (0.5 + Math.random())));
      }
  }
  async function selectNow(db, sql, binds) {
      if (!db) throw new Error('Database binding missing.');
      const st = db.prepare(assertReadOnly(sql));
      const res = await (binds.length ? st.bind(...binds) : st).all();
      if (res?.meta?.changes || res?.meta?.rows_written || res?.meta?.changed_db) throw new Error('D1 reported a write: refusing the answer.');
      return res?.results || [];
  }
}

// At most DB_SLOTS queries at a time per isolate: a burst of new days queues here instead of
// arriving at Hail Spectrum's database all at once (it is shared with hailspectrum.com).
export const DB_SLOTS = 2;
export let OVERLOAD_WAIT_MS = 1000;
export const setOverloadWait = (ms) => (OVERLOAD_WAIT_MS = ms);
let busy = 0;
const waiting = [];
const dbSlot = () => (busy < DB_SLOTS ? (busy++, Promise.resolve()) : new Promise((r) => waiting.push(r)));
const dbFree = () => {
  const next = waiting.shift();
  if (next) next();
  else busy--;
};

const origins = (env) => (env.ALLOWED_ORIGINS ? env.ALLOWED_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean) : DEFAULT_ORIGINS);
export function corsFor(request, env) {
  const o = request.headers.get('Origin');
  if (!o || !origins(env).includes(o)) return {};
  return { 'Access-Control-Allow-Origin': o, 'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS', 'Access-Control-Max-Age': '86400', Vary: 'Origin' };
}
const errorRes = (status, message, cors) => new Response(JSON.stringify({ error: message }), { status, headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...(status === 503 ? { 'Retry-After': '5' } : {}) } });

export const isLive = (date, now = Date.now()) => Date.parse(`${date}T00:00:00Z`) >= Date.parse(new Date(now).toISOString().slice(0, 10) + 'T00:00:00Z') - MESH_LIVE_DAYS * 86400000;

async function gzip(bytes) {
  const cs = new CompressionStream('gzip');
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(cs)).arrayBuffer());
}

// One MESH day -> { json, grid } bodies, or null when Hail Spectrum doesn't have the day.
export async function meshDay(src, date, { now = Date.now(), generated = new Date(now).toISOString() } = {}) {
  const sideObj = await src.get(`${MESH_SOURCE_PREFIX}/${date}.json`);
  if (!sideObj) return null;
  const binObj = await src.get(`${MESH_SOURCE_PREFIX}/${date}.bin`);
  if (!binObj) return null;
  const side = JSON.parse(await sideObj.text());
  const buf = new Uint8Array(await binObj.arrayBuffer());
  const { frames, stats } = await deriveMeshDay(buf);
  const header = meshHeader(date, side, { sourceKey: `hail-spectrum-hail-swaths/${MESH_SOURCE_PREFIX}/${date}.bin`, generated });
  const [Y, M] = date.split('-');
  const grid = await gzip(packGrid(header, frames));
  const rec = meshRecord(date, header, stats, { key: `hail/mesh/v1/days/${Y}/${M}/${date}.wsgrid.gz`, bytes: grid.length, sourceBytes: buf.length });
  rec.via = 'hail-plugin (read in place from Hail Spectrum)';
  const final = rec.complete && !isLive(date, now);
  return { json: JSON.stringify(rec), grid, final };
}

// Hail Spectrum adds EFC days months after the fact (NCEI's lag), so a day in the last 120 days
// may still gain swaths: cached briefly. Older days are final.
export const SWATH_SETTLED_DAYS = 120;
export async function swathDay(src, date, { now = Date.now() } = {}) {
  const rec = await readEfcDay(date, (sql, d) => src.select(sql, d), new Date(now).toISOString());
  if (!rec) return null;
  return { json: JSON.stringify(rec), final: Date.parse(`${date}T00:00:00Z`) < now - SWATH_SETTLED_DAYS * 86400000 };
}
export const resetCoverage = () => {};

// A month of preliminary storm reports (reportMonth.js). The month under way is cached briefly.
export async function reportMonth(src, hazard, ym, { now = Date.now() } = {}) {
  const rec = await readReportMonth(hazard, ym, (sql, ...b) => src.selectEvents(sql, ...b), { now });
  if (!rec) return null;
  return { json: JSON.stringify(rec), final: rec.complete, settled: true };
}

// Several requests for one uncached day in one isolate share one computation, and the isolate
// keeps the last RECENT_MAX answers (about 25 KB each: ~3 MB) so a day's .json and .wsgrid.gz,
// asked one after the other, cost one computation even where the edge cache isn't available.
// Final days stay until pushed out; days still changing for 10 minutes. Errors are never kept.
const inflight = new Map();
const recent = new Map();
export const RECENT_MAX = 128;
const once = (k, fn, now = Date.now()) => {
  const r = recent.get(k);
  if (r && (r.value?.final || now - r.at < 600000)) {
    recent.delete(k);
    recent.set(k, r);
    return Promise.resolve(r.value);
  }
  if (!inflight.has(k))
    inflight.set(
      k,
      fn()
        .then((value) => {
          recent.set(k, { at: now, value });
          while (recent.size > RECENT_MAX) recent.delete(recent.keys().next().value);
          return value;
        })
        .finally(() => inflight.delete(k)),
    );
  return inflight.get(k);
};
export const resetRecent = () => recent.clear();

export default {
  async fetch(request, env, ctx) {
    const cors = corsFor(request, env);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (request.method !== 'GET' && request.method !== 'HEAD') return errorRes(405, 'Method not allowed.', cors);
    const url = new URL(request.url);
    if (url.pathname === '/health') return new Response(JSON.stringify({ ok: true }), { headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
    const rm = REPORT_RE.exec(url.pathname);
    if (rm) return reportRoute(request, env, ctx, url, cors, rm);
    const m = ROUTE_RE.exec(url.pathname);
    if (!m) return errorRes(404, 'Unknown hail path.', cors);
    const isMesh = !!m[1].startsWith('mesh/');
    const date = isMesh ? m[4] : m[8];
    if (Number.isNaN(Date.parse(`${date}T00:00:00Z`)) || new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) !== date) return errorRes(404, 'Not a date.', cors);
    const kind = isMesh ? m[5] : 'json';
    const cache = typeof caches !== 'undefined' ? caches.default : null;
    const keyFor = (k) => new Request(`${url.origin}/v1/hail/${isMesh ? `mesh/v1/days/${date.slice(0, 4)}/${date.slice(5, 7)}/${date}.${k}` : `events/v1/days/${date.slice(0, 4)}/${date.slice(5, 7)}/${date}.json`}`, { method: 'GET' });
    const withCors = (res, hit) => {
      const h = new Headers(res.headers);
      for (const [k, v] of Object.entries(cors)) h.set(k, v);
      h.set('X-Hail-Cache', hit ? 'hit' : 'miss');
      return new Response(request.method === 'HEAD' ? null : res.body, { status: res.status, headers: h });
    };
    if (cache) {
      const hit = await cache.match(keyFor(kind));
      if (hit) return withCors(hit, true);
    }
    const src = readOnlySource(env);
    let out;
    try {
      out = await once(`${isMesh ? 'mesh' : 'efc'} ${date}`, () => (isMesh ? meshDay(src, date) : swathDay(src, date)));
    } catch (err) {
      console.log(JSON.stringify({ type: 'hail_read_failed', path: url.pathname, error: String(err?.message || err).slice(0, 300) }));
      return errorRes(503, "Hail Spectrum's data could not be read; try again shortly.", cors);
    }
    if (!out) return errorRes(404, isMesh ? "Not in Hail Spectrum's MESH archive." : "Outside the dates Hail Spectrum's storm swaths cover.", cors);
    const cc = out.final ? CACHE.final : CACHE.live;
    const make = (k) =>
      k === 'json'
        ? new Response(out.json, { headers: { 'Content-Type': 'application/json', 'Cache-Control': cc, 'X-Content-Type-Options': 'nosniff' } })
        : new Response(out.grid, { headers: { 'Content-Type': 'application/octet-stream', 'Cache-Control': cc, 'X-Content-Type-Options': 'nosniff' } });
    if (cache) {
      // A MESH day computes both files at once: keep both.
      for (const k of isMesh ? ['json', 'wsgrid.gz'] : ['json']) ctx.waitUntil(cache.put(keyFor(k), make(k)).catch(() => {}));
    }
    return withCors(make(kind), false);
  },
};

async function reportRoute(request, env, ctx, url, cors, [, hazard, y, y2, mm]) {
  if (y !== y2) return errorRes(404, 'Unknown hail path.', cors);
  const ym = `${y}-${mm}`;
  const cache = typeof caches !== 'undefined' ? caches.default : null;
  const key = new Request(`${url.origin}${url.pathname}`, { method: 'GET' });
  const reply = (res, hit) => {
    const h = new Headers(res.headers);
    for (const [k, v] of Object.entries(cors)) h.set(k, v);
    h.set('X-Hail-Cache', hit ? 'hit' : 'miss');
    return new Response(request.method === 'HEAD' ? null : res.body, { status: res.status, headers: h });
  };
  if (cache) {
    const hit = await cache.match(key);
    if (hit) return reply(hit, true);
  }
  let out;
  try {
    out = await once(`reports ${hazard} ${ym}`, () => reportMonth(readOnlySource(env), hazard, ym));
  } catch (err) {
    console.log(JSON.stringify({ type: 'hail_read_failed', path: url.pathname, error: String(err?.message || err).slice(0, 300) }));
    return errorRes(503, "Hail Spectrum's storm reports could not be read; try again shortly.", cors);
  }
  if (!out) return errorRes(404, "Outside the months Hail Spectrum's storm reports cover.", cors);
  const res = new Response(out.json, { headers: { 'Content-Type': 'application/json', 'Cache-Control': out.final ? CACHE.settled : CACHE.live, 'X-Content-Type-Options': 'nosniff' } });
  if (cache) ctx.waitUntil(cache.put(key, res.clone()).catch(() => {}));
  return reply(res, false);
}
