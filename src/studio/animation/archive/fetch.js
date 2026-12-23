// Fetching archive objects (day records, grid files) with a deadline that
// covers the body, cancellation, bounded retries, and a small LRU.
//
// Cache: at most 48 objects / 96 MB of decompressed bytes in memory, per page
// session; keyed by URL (archive keys are versioned and immutable, so no TTL
// is needed — a new processing version is a new key). Errors and 404s are
// never cached as data.

const MAX_ENTRIES = 48;
const MAX_BYTES = 96 << 20;
const cache = new Map(); // url -> Uint8Array | object
let cachedBytes = 0;
const inflight = new Map();

function remember(url, v, size) {
  cache.set(url, v);
  cachedBytes += size;
  while (cache.size > MAX_ENTRIES || cachedBytes > MAX_BYTES) {
    const [k, old] = cache.entries().next().value;
    cache.delete(k);
    cachedBytes -= old?.byteLength || 1024;
  }
}

// The deployed archive Worker (archive-worker/, deployed 2026-12-23). A production build reads it;
// development and test builds (VITE_E2E) read /archive from the dev/preview server, so tests never
// depend on the live archive. VITE_ARCHIVE_URL overrides both.
export const DEFAULT_ARCHIVE = 'https://weather-spectrum-archive.alysonwalters22.workers.dev/v1';
export function archiveBase(e = (typeof import.meta !== 'undefined' && import.meta.env) || {}) {
  if (e.VITE_ARCHIVE_URL) return e.VITE_ARCHIVE_URL;
  return e.PROD && !e.VITE_E2E ? DEFAULT_ARCHIVE : '/archive';
}

// Hail comes from the hail plugin Worker (hail-plugin-worker/), which reads Hail Spectrum's MESH
// fields and storm swaths in place (nothing copied). Development and test builds read /archive
// (a small local sample) so tests never depend on Hail Spectrum. VITE_HAIL_URL overrides both.
export const DEFAULT_HAIL = 'https://weather-spectrum-hail.alysonwalters22.workers.dev/v1';
export function hailBase(e = (typeof import.meta !== 'undefined' && import.meta.env) || {}) {
  if (e.VITE_HAIL_URL) return e.VITE_HAIL_URL;
  return e.PROD && !e.VITE_E2E ? DEFAULT_HAIL : '/archive';
}

export async function gunzip(bytes) {
  if (typeof DecompressionStream === 'undefined') throw new Error('This browser cannot decompress archive files.');
  const ds = new DecompressionStream('gzip');
  const out = new Response(new Blob([bytes]).stream().pipeThrough(ds));
  return new Uint8Array(await out.arrayBuffer());
}

// -> { status: 200, bytes } | { status: 404 } ; throws on network failure.
async function fetchOnce(url, { signal, timeoutMs, fetchImpl }) {
  const ac = new AbortController();
  const stop = () => ac.abort(signal?.reason || new Error('Cancelled.'));
  if (signal) {
    if (signal.aborted) stop();
    signal.addEventListener('abort', stop, { once: true });
  }
  const timer = setTimeout(() => ac.abort(new Error(`Timed out after ${Math.round(timeoutMs / 1000)} s`)), timeoutMs);
  try {
    const r = await (fetchImpl || fetch)(url, { signal: ac.signal });
    if (r.status === 404) return { status: 404 };
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return { status: 200, bytes: new Uint8Array(await r.arrayBuffer()) };
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', stop);
  }
}

// kind: 'json' | 'grid' (gzipped bytes, returned decompressed).
export async function getArchive(url, { kind = 'json', signal, timeoutMs = 30000, tries = 3, fetchImpl, inflate = gunzip } = {}) {
  if (cache.has(url)) {
    const v = cache.get(url);
    cache.delete(url);
    cache.set(url, v); // LRU touch
    return v;
  }
  if (inflight.has(url)) return inflight.get(url);
  const job = (async () => {
    let last;
    for (let k = 0; k < tries; k++) {
      if (signal?.aborted) throw signal.reason || new Error('Cancelled.');
      try {
        const r = await fetchOnce(url, { signal, timeoutMs, fetchImpl });
        if (r.status === 404) return null; // missing: the caller records a gap (never zero)
        if (kind === 'json') {
          const v = JSON.parse(new TextDecoder().decode(r.bytes));
          remember(url, v, r.bytes.length);
          return v;
        }
        const raw = r.bytes[0] === 0x1f && r.bytes[1] === 0x8b ? await inflate(r.bytes) : r.bytes;
        remember(url, raw, raw.byteLength);
        return raw;
      } catch (e) {
        if (signal?.aborted) throw e;
        last = e;
        await new Promise((res) => setTimeout(res, Math.min(8000, 400 * 2 ** k) * (0.5 + Math.random())));
      }
    }
    throw new Error(`The archive couldn't be reached after ${tries} tries (${last?.message || last}).`);
  })();
  inflight.set(url, job);
  try {
    return await job;
  } finally {
    inflight.delete(url);
  }
}

export function clearArchiveCache() {
  cache.clear();
  cachedBytes = 0;
}
