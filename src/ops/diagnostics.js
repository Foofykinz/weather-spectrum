// The operations center's collection side (docs/operations-center.md): what went wrong in this
// browser, how each data source has been answering and how new its data is, and which build is
// running. Everything stays in this browser (localStorage); nothing is sent anywhere. The admin
// page shows it (src/components/AdminDiagnostics.jsx).
//
// Privacy: no personal data is collected. Page paths are kept without their query or hash;
// sources by host name only (never the full URL); error messages and stacks with query strings
// removed. No user agent, no IP, no identifiers, no cookies.
//
// Transmission is OFF (TRANSMISSION below): sendReport() refuses, and there is no other path that
// sends this data. Turning it on is the owner's decision.

const KEY = 'ws-ops-v1';
export const MAX_ERRORS = 50;
export const MAX_SOURCES = 40;
const MAX_TEXT = 500;

export const TRANSMISSION = Object.freeze({ enabled: false, endpoint: null, why: 'Off until the owner approves sending diagnostics (docs/operations-center.md).' });

/* global __WS_BUILD__ */
export const BUILD = typeof __WS_BUILD__ !== 'undefined' ? __WS_BUILD__ : { id: 'unknown', time: null, branch: '' };

// ---- Scrubbing
const noQuery = (s) => String(s ?? '').replace(/(\bhttps?:\/\/[^\s?#'")]+)[?#][^\s'")]*/g, '$1').replace(/([?&][\w-]+=)[^&\s'")]*/g, '$1…');
export const scrubText = (s) => noQuery(s).slice(0, MAX_TEXT);
export const scrubPath = (p) => String(p || '/').split(/[?#]/)[0].slice(0, 200);
export function hostOf(url) {
  try {
    return new URL(url, typeof location !== 'undefined' ? location.href : 'http://localhost').hostname;
  } catch {
    return null;
  }
}

// ---- Store (an injectable storage, so it's testable in Node)
const empty = () => ({ v: 1, errors: [], sources: {} });
export function createStore(storage = typeof localStorage !== 'undefined' ? localStorage : null, now = () => Date.now()) {
  let mem = null;
  const load = () => {
    if (mem) return mem;
    try {
      const j = JSON.parse(storage?.getItem(KEY) || 'null');
      mem = j && j.v === 1 && Array.isArray(j.errors) && j.sources ? j : empty();
    } catch {
      mem = empty();
    }
    return mem;
  };
  let pending = null;
  const save = () => {
    // Coalesced: a burst of requests writes once.
    if (pending) return;
    pending = setTimeout(() => {
      pending = null;
      try {
        storage?.setItem(KEY, JSON.stringify(mem));
      } catch {
        /* storage full or blocked: the record lives in memory for this page */
      }
    }, 250);
  };
  const flush = () => {
    if (pending) clearTimeout(pending);
    pending = null;
    try {
      storage?.setItem(KEY, JSON.stringify(load()));
    } catch {
      /* as above */
    }
  };

  function recordError({ kind = 'error', message, stack, path } = {}) {
    const s = load();
    const msg = scrubText(message || 'Unknown error');
    const at = new Date(now()).toISOString();
    const where = scrubPath(path ?? (typeof location !== 'undefined' ? location.pathname : '/'));
    // The same error again on the same page: counted, not repeated.
    const same = s.errors.find((e) => e.message === msg && e.kind === kind && e.path === where);
    if (same) {
      same.count++;
      same.last = at;
      same.build = BUILD.id;
    } else {
      s.errors.push({ kind, message: msg, stack: stack ? scrubText(String(stack).split('\n').slice(0, 6).join('\n')) : null, path: where, first: at, last: at, count: 1, build: BUILD.id });
      while (s.errors.length > MAX_ERRORS) s.errors.shift();
    }
    save();
  }

  function recordRequest({ url, ok, status = null, ms = null, error = null }) {
    const host = hostOf(url);
    if (!host) return;
    const s = load();
    const at = new Date(now()).toISOString();
    const h = (s.sources[host] ||= { host, ok: 0, failed: 0, lastOk: null, lastFail: null, lastError: null, lastStatus: null, ms: null, dataTime: null });
    h.lastStatus = status;
    if (Number.isFinite(ms)) h.ms = Math.round(ms);
    if (ok) {
      h.ok++;
      h.lastOk = at;
    } else {
      h.failed++;
      h.lastFail = at;
      h.lastError = scrubText(error || (status ? `answered ${status}` : 'failed'));
    }
    // Least recently heard from goes first.
    const hosts = Object.values(s.sources);
    if (hosts.length > MAX_SOURCES) {
      const oldest = hosts.sort((a, b) => String(a.lastOk || a.lastFail).localeCompare(String(b.lastOk || b.lastFail)))[0];
      delete s.sources[oldest.host];
    }
    save();
  }

  // The time the data itself carries (a source's own "updated" time), when a feature knows it.
  function recordDataTime(urlOrHost, iso) {
    const host = /^https?:/.test(urlOrHost) ? hostOf(urlOrHost) : urlOrHost;
    if (!host || !iso || Number.isNaN(Date.parse(iso))) return;
    const s = load();
    const h = (s.sources[host] ||= { host, ok: 0, failed: 0, lastOk: null, lastFail: null, lastError: null, lastStatus: null, ms: null, dataTime: null });
    if (!h.dataTime || Date.parse(iso) > Date.parse(h.dataTime)) h.dataTime = new Date(iso).toISOString();
    save();
  }

  const snapshot = () => JSON.parse(JSON.stringify(load()));
  function clear() {
    mem = empty();
    flush();
  }
  // What a report would hold, if sending were ever approved: the same data, nothing more.
  const buildReport = () => ({ format: 'ws-ops', version: 1, build: BUILD, at: new Date(now()).toISOString(), ...snapshot() });
  return { recordError, recordRequest, recordDataTime, snapshot, clear, flush, buildReport };
}

// Refuses while transmission is off; there is no other sending path.
export async function sendReport(_store, transmission = TRANSMISSION) {
  if (!transmission.enabled || !transmission.endpoint) return { sent: false, why: transmission.why };
  return { sent: false, why: 'Sending is not implemented until it is approved.' };
}

// ---- The page's own store and listeners
export const ops = createStore();
let installed = false;
export function installOps(win = typeof window !== 'undefined' ? window : null) {
  if (installed || !win) return;
  installed = true;
  win.addEventListener('error', (e) => {
    // A resource that failed to load (an <img>, a <script>) has no message: recorded by its kind.
    if (!e.message && e.target && e.target !== win) {
      ops.recordError({ kind: 'resource', message: `${e.target.tagName?.toLowerCase() || 'resource'} failed to load: ${hostOf(e.target.src || e.target.href || '') || 'this site'}` });
      return;
    }
    ops.recordError({ kind: 'error', message: e.message, stack: e.error?.stack });
  }, true);
  win.addEventListener('unhandledrejection', (e) => {
    const r = e.reason;
    // A cancelled request is not a fault.
    if (r?.name === 'AbortError') return;
    ops.recordError({ kind: 'rejection', message: r?.message || String(r), stack: r?.stack });
  });
  win.addEventListener('pagehide', () => ops.flush());
}
