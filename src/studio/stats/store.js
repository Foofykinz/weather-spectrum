// Loads Studio's statistics records (public/data/stats, scripts/build-stats.mjs)
// on demand, with bounded caches, and gives the engine (query.js) its source.
//
// Memory: the summaries (one per hazard, about 1 to 1.5 MB of text each) stay
// once loaded; a year's records are kept least recently used first within a
// budget (default 48 MB on a computer, less on a phone: budget.js; estimated as 2.5 bytes per byte of text); outlines
// (states, counties) stay once loaded. Nothing is loaded until a statistic asks.
// The budget bounds what this cache keeps between statistics. It is not a limit
// on the page's memory: a statistic or map being computed holds what it reads
// until it's done (see docs/commercial-readiness-progress.md, memory).
//
// Versions: index.json names the dataset version and the summary format. Every
// other file is asked for with that version in its address (so no cache can hand
// back another version's copy under the same address) and must carry the same
// version when it arrives. A file of another version means the records were
// updated while the page was open: the store reads the index again and, if it
// changed, drops what it holds and answers again from the new version, once.
// Kept (pinned) values never come from here, so they don't change.
//
// Results: runQuery calls are cached by their query (64 kept), so the same
// statistic on several elements, or redrawn, is computed once.
//
// County sources (county.js: NWS warnings, storm reports, damage surveys, an SPC outlook, your
// own values) are read from their services, each request within 30 s (surveys 45 s), body
// included. Their results are kept by query (32 at most); a result whose dates reach into the
// last three days, or the current outlook, is read again after 10 minutes (reports and surveys
// keep arriving). A failure is never kept.

import { runQuery, normalizeQuery } from './query.js';
import { AGG_FORMAT } from './agg.js';
import { loadPrelimTornadoes, PRELIM_SOURCE, tornadoesOf } from './prelim.js';
import { fetchBuffered } from '../../utils/fetchTimeout.js';
import { STATS_BUDGET } from '../budget.js';
import { isCountySource, windowOf } from './countyKinds.js';
import { STATE_NAMES } from './catalog.js';

// Preliminary tornado years are read again after this long (the surveys keep coming in).
const PRELIM_TTL = 30 * 60e3;

const MISMATCH = 'VERSION_MISMATCH';
export const UPDATING =
  'The statistics records are being updated (files of two versions were found). Try again in a few minutes.';

// prelim: read the years after the final records from the NWS damage surveys (tornadoes; prelim.js).
export function createStatsStore({ base = '/data/stats', fetchFn = (u, o) => fetch(u, o), budget = STATS_BUDGET, onLoad = null, prelim = true, now = () => Date.now() } = {}) {
  let indexP = null;
  let cubes = new Map();
  let years = new Map(); // `${h}|${y}` -> { p, bytes }
  const geo = new Map();
  let results = new Map(); // query key -> Promise<result>
  let inflight = 0;
  const loading = () => inflight > 0;
  const getJSON = async (url, init) => {
    inflight++;
    try {
      const r = await fetchFn(url, init).catch(() => {
        throw new Error("The statistics records couldn't be reached. Check the connection, then try again.");
      });
      if (!r.ok) throw new Error(`The statistics file ${url.split('?')[0].split('/').slice(-2).join('/')} couldn't be loaded (${r.status}).`);
      const text = await r.text();
      return { json: JSON.parse(text), bytes: text.length };
    } finally {
      inflight--;
      onLoad?.();
    }
  };
  const retryable = (map, key, make) => {
    if (!map.has(key))
      map.set(
        key,
        make().catch((err) => {
          map.delete(key); // a failed load isn't kept: asking again tries again
          throw err;
        })
      );
    return map.get(key);
  };
  const loadIndex = (init) =>
    getJSON(`${base}/index.json`, init).then((x) => {
      const ix = x.json;
      if ((ix.format ?? 1) !== AGG_FORMAT) throw Object.assign(new Error('The statistics records were updated: reload the page to use them.'), { code: MISMATCH, stale: 'page' });
      return ix;
    });
  const index = () => (indexP ||= loadIndex().catch((err) => ((indexP = null), Promise.reject(err))));
  // A file of the index's version, or an error saying it isn't.
  const versioned = async (path) => {
    const ix = await index();
    const { json, bytes } = await getJSON(`${base}/${path}?v=${encodeURIComponent(`${ix.version}.${AGG_FORMAT}`)}`);
    if (json.v !== ix.version) throw Object.assign(new Error(UPDATING), { code: MISMATCH, file: path, want: ix.version, got: json.v });
    return { json, bytes };
  };
  const cube = (h) =>
    retryable(cubes, h, () =>
      versioned(`cube-${h}.f${AGG_FORMAT}.json`).then(({ json }) => {
        if (json.format !== AGG_FORMAT) throw Object.assign(new Error(UPDATING), { code: MISMATCH });
        return json;
      })
    );
  function trim() {
    let total = 0;
    const list = [...years.entries()].filter(([, v]) => v.bytes);
    for (const [, v] of list) total += v.bytes;
    for (const [k, v] of list) {
      if (total <= budget) break;
      years.delete(k);
      total -= v.bytes;
    }
  }
  // The preliminary years: after the final tornado records, through this year.
  const prelimYears = (ix) => {
    const last = ix?.coverage?.tornado?.last;
    const thisYear = new Date(now()).getUTCFullYear();
    return prelim && last && thisYear > last ? { first: last + 1, last: thisYear } : null;
  };
  const prelimAsOf = new Map(); // year -> ISO time its surveys were read
  const prelimYear = (y) => {
    const k = `tornado|${y}`;
    const hit = years.get(k);
    if (hit && now() - hit.at < PRELIM_TTL) return hit.p;
    const e = { bytes: 0, p: null, at: now() };
    e.p = (async () => {
      inflight++;
      try {
        const geo = await outlines('states');
        // Each page of surveys within 45 s, body included.
        const got = await loadPrelimTornadoes(y, geo, (u) => fetchBuffered(u, { timeout: 45000 }, fetchFn)).catch((err) => {
          throw new Error(err?.message?.startsWith('The NWS') || err?.code === 'TIMEOUT' ? err.message : "The NWS damage surveys couldn't be reached. Check the connection, then try again.");
        });
        prelimAsOf.set(y, got.asOf);
        e.bytes = JSON.stringify(got.rows).length * 2.5;
        results = new Map(); // statistics from the earlier read are out of date
        trim();
        return got.rows;
      } finally {
        inflight--;
        onLoad?.();
      }
    })().catch((err) => {
      if (years.get(k) === e) years.delete(k);
      throw err;
    });
    years.set(k, e);
    return e.p;
  };
  const year = (h, y) => {
    const k = `${h}|${y}`;
    const pre = h === 'tornado' ? prelimYears(indexNow) : null;
    if (pre && y >= pre.first && y <= pre.last) return prelimYear(y);
    const hit = years.get(k);
    if (hit) {
      years.delete(k); // most recently used last
      years.set(k, hit);
      return hit.p;
    }
    const e = { bytes: 0, p: null };
    e.p = versioned(`ev/${h}/${y}.json`)
      .then((x) => {
        e.bytes = x.bytes * 2.5;
        trim();
        return x.json.rows;
      })
      .catch((err) => {
        if (years.get(k) === e) years.delete(k);
        throw err;
      });
    years.set(k, e);
    return e.p;
  };
  const outlines = (kind) => retryable(geo, kind, () => getJSON(`${base}/geo-${kind}.json`).then((x) => x.json));
  const countyNames = () => outlines('counties').then((g) => g.names);
  let indexNow = null;
  const source = async () => {
    const ix = await index();
    indexNow = ix;
    const pre = prelimYears(ix);
    return { index: ix, cube, year, countyNames, ...(pre ? { prelim: { tornado: { ...pre, source: PRELIM_SOURCE, asOf: (y) => prelimAsOf.get(y) || null } } } : {}) };
  };
  const keyOf = (q) => JSON.stringify(normalizeQuery(q));
  // After a version mismatch: read the index again (past every cache). True when it changed, so a new try can work.
  let recheck = null;
  const indexChanged = () =>
    (recheck ||= (async () => {
      const before = await indexP?.catch(() => null);
      const now = await loadIndex({ cache: 'no-store' }).catch(() => null);
      recheck = null;
      if (!now || now.version === before?.version) return false;
      indexP = Promise.resolve(now);
      cubes = new Map();
      years = new Map();
      results = new Map();
      return true;
    })());
  const compute = (q) => source().then((src) => runQuery(q, src));
  const county = new Map(); // query key -> { p, fresh: ms or Infinity }
  const json = (url) => {
    inflight++;
    return fetchBuffered(url, { timeout: url.includes('dat.noaa.gov') ? 45000 : 30000 })
      .then((r) => {
        if (!r.ok) throw new Error(`${new URL(url).hostname} returned ${r.status}. Try again later.`);
        return r.json();
      })
      .finally(() => {
        inflight--;
        onLoad?.();
      });
  };
  const loaders = {
    json,
    outlook: (day, at) => import('../../broadcast/spc.js').then((m) => m.fetchOutlook(day, at)),
    tornadoesOf: (features) => tornadoesOf(features),
  };
  const countyResultOf = (q) => {
    const k = JSON.stringify(q);
    const hit = county.get(k);
    if (hit && hit.fresh > now()) {
      county.delete(k);
      county.set(k, hit);
      return hit.p;
    }
    const w = windowOf(q);
    const recent = (q.source === 'outlook' && !q.at) || (!w.error && w.end > now() - 3 * 86400e3);
    const updated = new Date(now()).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    const p = outlines('counties')
      .then((geoC) => import('./county.js').then((m) => m.countyQuery(q, geoC, loaders, { stateNames: STATE_NAMES, updated }))) // (county.js: loaded the first time)
      .catch((err) => ({ error: err.message || String(err), failed: true }))
      .then((r) => {
        if (r?.error) county.delete(k); // a failure is never kept
        return r;
      });
    county.set(k, { p, fresh: recent ? now() + 10 * 60e3 : Infinity });
    while (county.size > 32) county.delete(county.keys().next().value);
    return p;
  };
  return {
    index,
    cube,
    year,
    // A year's records for a map layer: after an update mid-session, read again from the new version.
    records: (h, y) =>
      year(h, y).catch(async (err) => {
        if (err.code === MISMATCH && !err.stale && (await indexChanged())) return year(h, y);
        throw err;
      }),
    outlines,
    countyNames,
    source,
    loading,
    // A statistic, computed once per distinct query (kept: 64 most recent).
    query(q) {
      if (isCountySource(q)) return countyResultOf(q);
      const k = keyOf(q);
      if (results.has(k)) {
        const p = results.get(k);
        results.delete(k);
        results.set(k, p);
        return p;
      }
      const mine = results;
      const p = compute(q)
        .catch(async (err) => {
          if (err.code === MISMATCH && !err.stale && (await indexChanged())) return compute(q);
          throw err;
        })
        .catch((err) => {
          mine.delete(k);
          return { error: err.message || String(err), failed: true, ...(err.code === MISMATCH ? { updating: true } : {}) };
        });
      results.set(k, p);
      while (results.size > 64) results.delete(results.keys().next().value);
      return p;
    },
    // What's held now (for the memory checks).
    bytes: () => [...years.values()].reduce((s, v) => s + v.bytes, 0),
    yearsHeld: () => years.size,
  };
}
