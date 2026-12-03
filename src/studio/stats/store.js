// Loads Studio's statistics records (public/data/stats, scripts/build-stats.mjs)
// on demand, with bounded caches, and gives the engine (query.js) its source.
//
// Memory: the summaries (one per hazard, about 1 to 1.5 MB of text each) stay
// once loaded; a year's records are kept least recently used first within a
// budget (default 48 MB, estimated as 2.5 bytes per byte of text); outlines
// (states, counties) stay once loaded. Nothing is loaded until a statistic asks.
//
// Results: runQuery calls are cached by their query (64 kept), so the same
// statistic on several elements, or redrawn, is computed once.

import { runQuery, normalizeQuery } from './query.js';

export function createStatsStore({ base = '/data/stats', fetchFn = (u) => fetch(u), budget = 48e6, onLoad = null } = {}) {
  let indexP = null;
  const cubes = new Map();
  const years = new Map(); // `${h}|${y}` -> { p, bytes }
  const geo = new Map();
  const results = new Map(); // query key -> Promise<result>
  let inflight = 0;
  const loading = () => inflight > 0;
  const getJSON = async (url) => {
    inflight++;
    try {
      const r = await fetchFn(url).catch(() => {
        throw new Error("The statistics records couldn't be reached. Check the connection, then try again.");
      });
      if (!r.ok) throw new Error(`The statistics file ${url.split('/').slice(-2).join('/')} couldn't be loaded (${r.status}).`);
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
  const index = () => (indexP ||= getJSON(`${base}/index.json`).then((x) => x.json).catch((err) => ((indexP = null), Promise.reject(err))));
  const cube = (h) => retryable(cubes, h, () => getJSON(`${base}/cube-${h}.json`).then((x) => x.json));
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
  const year = (h, y) => {
    const k = `${h}|${y}`;
    const hit = years.get(k);
    if (hit) {
      years.delete(k); // most recently used last
      years.set(k, hit);
      return hit.p;
    }
    const e = { bytes: 0, p: null };
    e.p = getJSON(`${base}/ev/${h}/${y}.json`)
      .then((x) => {
        e.bytes = x.bytes * 2.5;
        trim();
        return x.json.rows;
      })
      .catch((err) => {
        years.delete(k);
        throw err;
      });
    years.set(k, e);
    return e.p;
  };
  const outlines = (kind) => retryable(geo, kind, () => getJSON(`${base}/geo-${kind}.json`).then((x) => x.json));
  const countyNames = () => outlines('counties').then((g) => g.names);
  const source = async () => ({ index: await index(), cube, year, countyNames });
  const keyOf = (q) => JSON.stringify(normalizeQuery(q));
  return {
    index,
    cube,
    year,
    outlines,
    countyNames,
    source,
    loading,
    // A statistic, computed once per distinct query (kept: 64 most recent).
    query(q) {
      const k = keyOf(q);
      if (results.has(k)) {
        const p = results.get(k);
        results.delete(k);
        results.set(k, p);
        return p;
      }
      const p = source()
        .then((src) => runQuery(q, src))
        .catch((err) => {
          results.delete(k);
          return { error: err.message || String(err), failed: true };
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
