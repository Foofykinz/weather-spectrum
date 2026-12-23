// Weather Spectrum historical archive Worker (Animation Corner's data, read-only).
//
// Serves the processed archive files that scripts/animation/*.mjs write (and
// scripts/animation/archive-upload.mjs puts in R2), at the same keys the local
// dev server serves under /archive/:
//   GET /v1/lightning/glm/v1/days/YYYY/MM/YYYY-MM-DD.json          a day's record (coverage, counts, checksum)
//   GET /v1/lightning/glm/v1/bins/YYYY/MM/YYYY-MM-DD.wsgrid.gz     its 10-minute flash grids
//   GET /v1/hail/mesh/v1/days/YYYY/MM/YYYY-MM-DD.{json,wsgrid.gz}  a convective day of MESH-derived hail
//   GET /v1/manifests/<dataset>.json                               the days a dataset holds (uploader-built)
//   GET /health                                                    no storage read
//
// Cost and load: keys are deterministic, so a browser never needs a listing or
// a database query; every answer is cached at Cloudflare's edge (Cache API), so
// a popular day is one R2 read per data centre per cache lifetime. Nothing here
// writes: the Worker has no D1 binding and only reads its bucket.
//
// Caching: a complete day (the object's Cache-Control is CACHE.complete, or
// customMetadata.complete === 'true'; set by the uploader from the day's record) is cached for a week at the edge and a day in
// browsers, with an ETag; an incomplete day for 10 minutes (it may be
// completed); manifests for 5 minutes. Errors are never cached.
//
// Security: GET/HEAD/OPTIONS only; keys must match the patterns below (no
// traversal, no listing); CORS only for the allowed origins
// (ALLOWED_ORIGINS, comma-separated; defaults below). The .wsgrid.gz files are
// sent as application/octet-stream WITHOUT Content-Encoding (the page gunzips
// them itself), so no browser or proxy decodes them twice.

export const KEY_RE = /^(?:lightning\/glm\/v1\/(?:days\/\d{4}\/\d{2}\/\d{4}-\d{2}-\d{2}\.json|bins\/\d{4}\/\d{2}\/\d{4}-\d{2}-\d{2}\.wsgrid\.gz|daily\/\d{4}\/\d{4}-\d{2}\.(?:json|wsgrid\.gz))|hail\/mesh\/v1\/days\/\d{4}\/\d{2}\/\d{4}-\d{2}-\d{2}\.(?:json|wsgrid\.gz)|hail\/events\/v1\/days\/\d{4}\/\d{2}\/\d{4}-\d{2}-\d{2}\.json|manifests\/[a-z0-9][a-z0-9-]{0,63}\.json)$/;
export const DEFAULT_ORIGINS = ['https://theweatherspectrum.com', 'https://www.theweatherspectrum.com', 'http://localhost:5173', 'http://127.0.0.1:5199', 'http://localhost:5199'];

export const CACHE = {
  complete: 'public, max-age=86400, s-maxage=604800',
  incomplete: 'public, max-age=600, s-maxage=600',
  manifest: 'public, max-age=300, s-maxage=300',
};

const origins = (env) => (env.ALLOWED_ORIGINS ? env.ALLOWED_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean) : DEFAULT_ORIGINS);

export function corsFor(request, env) {
  const o = request.headers.get('Origin');
  if (!o || !origins(env).includes(o)) return {};
  return { 'Access-Control-Allow-Origin': o, 'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS', 'Access-Control-Max-Age': '86400', Vary: 'Origin' };
}

const errorRes = (status, message, cors) => new Response(JSON.stringify({ error: message }), { status, headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

// The answer for one archive key (no caching layer here: fetch() adds it).
export async function serveKey(key, request, env, cors) {
  const obj = await env.ARCHIVE.get(key, request.headers.get('If-None-Match') ? { onlyIf: { etagDoesNotMatch: request.headers.get('If-None-Match').replace(/^W\//, '').replace(/"/g, '') } } : undefined);
  if (!obj) return errorRes(404, 'Not in the archive.', cors);
  const etag = obj.httpEtag || `"${obj.etag}"`;
  // Completeness comes from the uploader: the object's own Cache-Control (wrangler can set it) or
  // customMetadata.complete; only the known policies are honoured, anything else is "incomplete".
  const own = obj.httpMetadata?.cacheControl;
  const cacheControl = key.startsWith('manifests/') ? CACHE.manifest : own === CACHE.complete || obj.customMetadata?.complete === 'true' ? CACHE.complete : CACHE.incomplete;
  const headers = { ...cors, ETag: etag, 'Cache-Control': cacheControl, 'Content-Type': key.endsWith('.json') ? 'application/json' : 'application/octet-stream', 'X-Content-Type-Options': 'nosniff' };
  // R2 returns the object without a body when the ETag matched (onlyIf): not modified.
  if (!('body' in obj) || obj.body == null) return new Response(null, { status: 304, headers });
  if (obj.size != null) headers['Content-Length'] = String(obj.size);
  return new Response(request.method === 'HEAD' ? null : obj.body, { status: 200, headers });
}

export default {
  async fetch(request, env, ctx) {
    const cors = corsFor(request, env);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (request.method !== 'GET' && request.method !== 'HEAD') return errorRes(405, 'Method not allowed.', cors);
    const url = new URL(request.url);
    if (url.pathname === '/health') return new Response(JSON.stringify({ ok: true }), { headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
    const m = /^\/v1\/(.+)$/.exec(url.pathname);
    const key = m ? decodeURIComponent(m[1]) : '';
    if (!KEY_RE.test(key)) return errorRes(404, 'Unknown archive key.', cors);
    // Edge cache first (keyed without the Origin, which only changes CORS headers).
    const cacheKey = new Request(`${url.origin}/v1/${key}`, { method: 'GET' });
    const cache = typeof caches !== 'undefined' ? caches.default : null;
    if (cache && request.method === 'GET' && !request.headers.get('If-None-Match')) {
      const hit = await cache.match(cacheKey);
      if (hit) {
        const h = new Headers(hit.headers);
        for (const [k, v] of Object.entries(cors)) h.set(k, v);
        return new Response(hit.body, { status: hit.status, headers: h });
      }
    }
    let res;
    try {
      res = await serveKey(key, request, env, cors);
    } catch (err) {
      console.log(JSON.stringify({ type: 'archive_read_failed', key, error: String(err?.message || err) }));
      return errorRes(503, 'The archive could not be read; try again shortly.', cors);
    }
    if (cache && res.status === 200 && request.method === 'GET') {
      const store = new Headers(res.headers);
      for (const k of ['Access-Control-Allow-Origin', 'Access-Control-Allow-Methods', 'Access-Control-Max-Age', 'Vary']) store.delete(k);
      const copy = res.clone();
      ctx.waitUntil(cache.put(cacheKey, new Response(copy.body, { status: 200, headers: store })));
    }
    return res;
  },
};
