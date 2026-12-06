// Weather Spectrum GLM lightning Worker.
//
// Every minute (cron): find new GOES-19/18 GLM Level 2 files on NOAA's public
// AWS buckets, extract good-quality flash locations over North America, and
// keep the last 15 minutes in ONE R2 object. Writing a single object per run
// (and none when nothing changed) keeps R2 writes to roughly 43,000 a month.
//
// Browsers get three views of that object, all cached at Cloudflare's edge:
//   GET /window.json             everything in the last 15 minutes (first load)
//   GET /index.json              list of 20-second chunks, without flashes (poll every 20 s)
//   GET /chunks/g19/<end>.json   one chunk's flashes (immutable once published)
//   GET /status.json             per-satellite health and processing latency (not cached)
// Flash format: [lat, lon, secondsAfterChunkStart].
//
// GOES-East (G19) supplies flashes east of 110°W and GOES-West (G18) west of it,
// so overlapping coverage never produces duplicate markers.
//
// Missing is not zero (production hardening, December 2026): a chunk with no flashes is a 20-second
// period that was read and had none; a period that couldn't be read is listed in `gaps` for its
// satellite, with the reason, and `health` says per satellite when it last succeeded and whether
// its last try failed. One satellite failing never discards the other's chunks. Every request to
// NOAA has a deadline covering the body, a run stops starting new files after RUN_BUDGET_MS so it
// finishes before the next one, a file that can't be read is skipped after MAX_TRIES runs (listed as
// a gap) instead of holding its satellite back, and the write is conditional on the object being
// the one this run read (R2 onlyIf etag): an overlapping run's chunks are merged, never overwritten.

import { extractFlashes, fileTimes } from './glm.js';

const SATS = ['19', '18'];
export const WINDOW_MS = 15 * 60 * 1000;
export const PERIOD_MS = 20 * 1000; // one GLM file
// Catch-up limit per satellite per run: after a missed run or outage we
// backfill at most 3 minutes; older gaps simply show as gaps.
const MAX_FILES_PER_RUN = 9;
export const STORE_KEY = 'window.json';
const LIST_TIMEOUT_MS = 10000;
const FILE_TIMEOUT_MS = 15000;
export const RUN_BUDGET_MS = 40000; // a run starts no new file after this (the cron is every 60 s)
export const MAX_TRIES = 2; // runs a file may fail before it's skipped as a gap

const pad = (n, w = 2) => String(n).padStart(w, '0');
function hourPrefix(d) {
  const doy = Math.floor((Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - Date.UTC(d.getUTCFullYear(), 0, 1)) / 86400000) + 1;
  return `GLM-L2-LCFA/${d.getUTCFullYear()}/${pad(doy, 3)}/${pad(d.getUTCHours())}/`;
}

// A request to NOAA's bucket that ends: the deadline covers reading the body.
async function timed(get, url, ms, read) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    const res = await get(url, { signal: ctl.signal });
    if (!res.ok) throw new Error(`${new URL(url).hostname} returned ${res.status}`);
    return await read(res);
  } catch (err) {
    if (ctl.signal.aborted) throw new Error(`${new URL(url).hostname} didn't answer within ${ms / 1000} s`);
    throw err;
  } finally {
    clearTimeout(t);
  }
}

async function listRecent(get, sat, now) {
  const keys = [];
  for (const d of [new Date(now - 3600e3), new Date(now)]) {
    const text = await timed(get, `https://noaa-goes${sat}.s3.amazonaws.com/?list-type=2&prefix=${hourPrefix(d)}`, LIST_TIMEOUT_MS, (r) => r.text());
    for (const m of text.matchAll(/<Key>([^<]+)<\/Key>/g)) keys.push(m[1]);
  }
  return keys.sort();
}

const emptyHealth = () => ({ lastSuccess: null, lastAttempt: null, lastError: null, failures: 0, newestEnd: null });
async function loadStore(env) {
  const obj = await env.GLM.get(STORE_KEY);
  const s = obj ? await obj.json() : null;
  return {
    etag: obj?.etag || null,
    store: {
      chunks: s?.chunks || [],
      last: s?.last || {},
      latency: s?.latency || [],
      health: s?.health || {},
      gaps: s?.gaps || [], // [{ sat, start, end, reason }] periods that couldn't be read
      tries: s?.tries || {}, // file key -> failed runs (dropped once out of the window)
      errors: s?.errors || [],
    },
  };
}

// Periods missing between a satellite's chunks (more than one 20-second file apart), for the
// window: [{ sat, start, end }]. The time after the newest chunk isn't missing: not processed yet.
export function holesOf(chunks) {
  const out = [];
  const bySat = new Map();
  for (const c of chunks) {
    if (!bySat.has(c.sat)) bySat.set(c.sat, []);
    bySat.get(c.sat).push(c);
  }
  for (const [sat, list] of bySat) {
    list.sort((a, b) => a.end.localeCompare(b.end));
    for (let i = 1; i < list.length; i++) {
      const prevEnd = Date.parse(list[i - 1].end);
      const start = Date.parse(list[i].start);
      if (start - prevEnd > PERIOD_MS / 2) out.push({ sat, start: new Date(prevEnd).toISOString(), end: new Date(start).toISOString() });
    }
  }
  return out;
}

// Merges an overlapping run's store into ours: chunks by path (each period once), the newest
// `last` per satellite, both runs' latency and gaps.
export function mergeStores(mine, theirs) {
  const byPath = new Map(theirs.chunks.map((c) => [c.path, c]));
  for (const c of mine.chunks) byPath.set(c.path, c);
  const last = { ...theirs.last };
  for (const [k, v] of Object.entries(mine.last)) last[k] = Math.max(v, last[k] || 0);
  const gapKey = (g) => `${g.sat}|${g.start}`;
  const gaps = new Map([...theirs.gaps, ...mine.gaps].map((g) => [gapKey(g), g]));
  return { ...mine, chunks: [...byPath.values()], last, latency: [...theirs.latency, ...mine.latency], gaps: [...gaps.values()], tries: { ...theirs.tries, ...mine.tries } };
}

// One run. deps (tests): fetch, extract, now, budget.
export async function run(env, { get = fetch, extract = extractFlashes, now = Date.now(), budget = RUN_BUDGET_MS, clock = () => Date.now() } = {}) {
  const t0 = clock();
  const { etag, store } = await loadStore(env);
  // What a write would change (lastAttempt alone isn't worth one; chunks expire every 20 s anyway).
  const snapshot = () => JSON.stringify({ c: store.chunks.map((c) => c.path), g: store.gaps, e: store.errors, t: store.tries, h: Object.fromEntries(Object.entries(store.health).map(([k, v]) => [k, [v.failures, v.lastError]])) });
  const before = snapshot();
  const errors = [];
  let added = 0;

  for (const sat of SATS) {
    const name = `G${sat}`;
    const h = { ...emptyHealth(), ...(store.health[name] || {}) };
    h.lastAttempt = new Date(now).toISOString();
    let satError = null;
    try {
      const keys = await listRecent(get, sat, now);
      const fresh = keys
        .map((key) => ({ key, ...fileTimes(key) }))
        .filter((k) => k.end && k.end.getTime() > now - WINDOW_MS && (!store.last[sat] || k.end.getTime() > store.last[sat]))
        .slice(-MAX_FILES_PER_RUN);
      const have = new Set(store.chunks.map((c) => c.path));
      for (const f of fresh) {
        if (clock() - t0 > budget) break; // the rest next run, before the next cron starts
        const path = `chunks/g${sat}/${f.end.getTime()}.json`;
        if (have.has(path)) continue; // never duplicate a period
        let flashes;
        try {
          const buf = await timed(get, `https://noaa-goes${sat}.s3.amazonaws.com/${f.key}`, FILE_TIMEOUT_MS, (r) => r.arrayBuffer());
          flashes = extract(buf, sat, f.start, f.end);
        } catch (err) {
          // Tried again next run; after MAX_TRIES runs it's a gap, and the satellite moves on.
          const n = (store.tries[f.key] || 0) + 1;
          store.tries[f.key] = n;
          if (n < MAX_TRIES) throw err;
          store.gaps.push({ sat: name, start: f.start.toISOString(), end: f.end.toISOString(), reason: String(err.message || err).slice(0, 120) });
          store.last[sat] = f.end.getTime();
          satError = `${err.message} (skipped after ${n} tries)`;
          continue;
        }
        delete store.tries[f.key];
        store.chunks.push({ path, sat: name, start: f.start.toISOString(), end: f.end.toISOString(), flashes });
        store.last[sat] = f.end.getTime();
        h.newestEnd = f.end.toISOString();
        // Seconds from the end of the 20-second observation period until it was processed here.
        store.latency.push({ sat: name, end: f.end.toISOString(), processedSec: Math.round((now + (clock() - t0) - f.end.getTime()) / 1000) });
        added++;
      }
      h.lastSuccess = new Date(now).toISOString();
    } catch (err) {
      satError = err.message || String(err);
    }
    if (satError) {
      errors.push(`${name}: ${satError}`);
      h.lastError = satError;
      h.failures = (h.failures || 0) + 1;
    } else {
      h.lastError = null;
      h.failures = 0;
    }
    store.health[name] = h;
  }

  // The window: chunks, gaps and file tries older than 15 minutes go.
  const cutoff = now - WINDOW_MS;
  store.chunks = store.chunks.filter((c) => Date.parse(c.end) > cutoff).sort((a, b) => a.end.localeCompare(b.end));
  store.gaps = store.gaps.filter((g) => Date.parse(g.end) > cutoff);
  for (const k of Object.keys(store.tries)) if (!(fileTimes(k)?.end?.getTime() > cutoff)) delete store.tries[k];
  store.errors = errors;

  const after = snapshot();
  // Nothing new, nothing expired and the same errors: no write (a satellite that stays down
  // doesn't cost a write a minute).
  if (after === before) return { written: false, added, errors };

  const body = (s) => JSON.stringify({ generated: new Date(now).toISOString(), windowMinutes: 15, ...s, latency: s.latency.slice(-60) });
  const opts = { httpMetadata: { contentType: 'application/json' } };
  // Only over the object this run read: another run that wrote meanwhile is merged in, not lost.
  let written = await env.GLM.put(STORE_KEY, body(store), etag ? { ...opts, onlyIf: { etagMatches: etag } } : opts);
  let merged = false;
  if (written === null) {
    const now2 = await loadStore(env);
    const m = mergeStores(store, now2.store);
    m.chunks = m.chunks.filter((c) => Date.parse(c.end) > cutoff).sort((a, b) => a.end.localeCompare(b.end));
    written = await env.GLM.put(STORE_KEY, body(m), now2.etag ? { ...opts, onlyIf: { etagMatches: now2.etag } } : opts);
    merged = true;
  }
  const result = { written: written !== null, merged, added, errors, ms: clock() - t0 };
  console.log(JSON.stringify({ type: 'glm_run', ...result }));
  return result;
}

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, OPTIONS' };
const json = (body, cacheControl, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json', 'Cache-Control': cacheControl } });

// Every period of the window with no chunk: the recorded ones (with their reason) and holes between
// chunks not covered by one (not processed: past the catch-up limit after an outage).
export function gapsOf(s) {
  const known = s.gaps || [];
  const covered = (h) => known.some((g) => g.sat === h.sat && Date.parse(g.start) < Date.parse(h.end) && Date.parse(g.end) > Date.parse(h.start));
  return [...known, ...holesOf(s.chunks || []).filter((h) => !covered(h)).map((h) => ({ ...h, reason: 'not processed' }))].sort((a, b) => a.start.localeCompare(b.start));
}

export async function respond(key, env) {
  const obj = await env.GLM.get(STORE_KEY);
  if (!obj) return json({ error: 'No lightning data yet.' }, 'no-store', 503);
  const s = await obj.json();
  // (gaps: periods that couldn't be read, plus holes between chunks; health per satellite.)
  const meta = { generated: s.generated, windowMinutes: s.windowMinutes, errors: s.errors || [], health: s.health || {}, gaps: gapsOf(s) };
  if (key === 'window.json') {
    return json({ ...meta, chunks: s.chunks.map(({ path, sat, start, end, flashes }) => ({ path, sat, start, end, flashes })) }, 'public, max-age=10');
  }
  if (key === 'index.json') {
    return json({ ...meta, chunks: s.chunks.map(({ flashes, ...c }) => ({ ...c, n: flashes.length })) }, 'public, max-age=10');
  }
  if (key === 'status.json') {
    return json({ ...meta, last: s.last, latency: s.latency.slice(-12) }, 'no-store');
  }
  const chunk = s.chunks.find((c) => c.path === key);
  return chunk ? json(chunk, 'public, max-age=86400, immutable') : json({ error: 'Expired or unknown chunk.' }, 'public, max-age=60', 404);
}

export default {
  async scheduled(_event, env, ctx) {
    ctx.waitUntil(
      run(env).catch((err) => {
        console.log(JSON.stringify({ type: 'glm_run_failed', error: String(err?.message || err) }));
      }),
    );
  },

  async fetch(request, env, ctx) {
    if (request.method === 'OPTIONS') return new Response(null, { headers: CORS });
    if (request.method !== 'GET') return new Response('Method not allowed', { status: 405, headers: CORS });
    const key = new URL(request.url).pathname.replace(/^\/+/, '');
    if (!['index.json', 'window.json', 'status.json'].includes(key) && !/^chunks\/g1[89]\/\d+\.json$/.test(key)) {
      return new Response('Not found', { status: 404, headers: CORS });
    }
    // Serve from Cloudflare's edge cache when possible, so most requests never touch R2.
    const cache = caches.default;
    const cached = await cache.match(request);
    if (cached) return cached;
    const res = await respond(key, env);
    if (res.ok && !res.headers.get('Cache-Control').includes('no-store')) ctx.waitUntil(cache.put(request, res.clone()));
    return res;
  },
};
