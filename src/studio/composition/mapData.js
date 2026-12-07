// Official products shown on map panels: loaded through the reference
// adapters (forecast/references.js), shared by every panel that shows the
// same product (a radar product is per radar site), kept within a memory
// budget, and never mixed up: an entry's key is the product and, for radar,
// the site; a refresh sets aside anything still loading from before.
//
// States: 'loading', 'ready', 'failed' (with the reason; tried again
// automatically after 15 s, 60 s and 4 min, then only on Refresh).
//
// createMapData({ load(refId, { view }) -> Promise<data>, keyOf(refId, view), onChange, timeoutMs, budget, now })
//   .want(list of { refId, view }) -> for each: { key, status, data, error }
//   .refresh() .status(key) .bytes()
// No DOM: tested in Node (scripts/test-composition.mjs).

import { overBudget, referenceBytes, MAP_DATA_BUDGET } from '../budget.js';

const RETRY_MS = [15e3, 60e3, 240e3];

export function createMapData({ load, keyOf = (id) => id, onChange = () => {}, timeoutMs = 45e3, budget = MAP_DATA_BUDGET, now = () => Date.now(), schedule = (fn, ms) => setTimeout(fn, ms) }) {
  const entries = new Map(); // key -> { status, data, error, tries, gen, nextTry }  (least recently used first)
  let gen = 0;
  const touch = (key) => {
    const e = entries.get(key);
    entries.delete(key);
    entries.set(key, e);
    return e;
  };
  function start(key, refId, view) {
    const myGen = gen;
    const prev = entries.get(key);
    const e = { status: 'loading', data: prev?.data || null, error: null, tries: (prev?.tries || 0) + 1, gen: myGen, refId, view };
    entries.set(key, e);
    let timer = null;
    const timeout = new Promise((_, rej) => {
      timer = setTimeout(() => rej(new Error("It didn't load in time.")), timeoutMs);
    });
    Promise.race([load(refId, { view }), timeout])
      .then((data) => {
        if (myGen !== gen || entries.get(key) !== e) return; // set aside by a refresh
        Object.assign(e, { status: 'ready', data, error: null, tries: 0, loadedAt: now() });
        trim(new Set([key]));
        onChange();
      })
      .catch((err) => {
        if (myGen !== gen || entries.get(key) !== e) return;
        Object.assign(e, { status: 'failed', data: null, error: err?.message || "It couldn't be loaded." });
        const wait = RETRY_MS[e.tries - 1];
        if (wait != null) {
          e.nextTry = now() + wait;
          schedule(() => {
            if (entries.get(key) !== e || e.status !== 'failed' || myGen !== gen) return;
            start(key, refId, view);
            onChange();
          }, wait);
        }
        onChange();
      })
      .finally(() => clearTimeout(timer));
  }
  function trim(keep) {
    const loaded = [...entries].filter(([, e]) => e.status === 'ready');
    for (const k of overBudget(loaded, { keep, budget, sizeOf: (e) => referenceBytes(e.data) })) entries.delete(k);
  }
  return {
    want(list) {
      const keys = new Set();
      const out = list.map(({ refId, view }) => {
        const key = keyOf(refId, view);
        keys.add(key);
        if (!entries.has(key)) start(key, refId, view);
        const e = touch(key);
        return { key, refId, status: e.status, data: e.status === 'ready' ? e.data : null, error: e.error };
      });
      trim(keys);
      return out;
    },
    // Newer versions of everything (live products change through the day).
    refresh() {
      gen += 1;
      const wanted = [...entries].map(([key, e]) => [key, e.refId, e.view]);
      entries.clear();
      for (const [key, refId, view] of wanted) start(key, refId, view);
      onChange();
    },
    status: (key) => entries.get(key)?.status || null,
    bytes: () => [...entries.values()].reduce((n, e) => n + (e.status === 'ready' ? referenceBytes(e.data) : 0), 0),
    size: () => entries.size,
  };
}
