// Weather Spectrum data gateway (docs/data-gateway.md). LOCAL ONLY: not deployed, and the site
// doesn't use it unless VITE_DATA_GATEWAY is set, and then falls back to the source directly.
//
// GET /v1/<adapter>?<params>  ->  { format: 'ws-gateway', version: 1, adapter, params, source,
//   fetchedAt, dataTime, ageSec, maxAgeSec, stale, error?, partial?, parts?, data }
// GET /v1/health              ->  per adapter: last success and failure, last error, latency;
//                                 the cache's size; the contract version.
//
// Only the adapters below exist (no open proxy): each builds its upstream URL from parameters it
// validates, and checks the answer's shape before it is kept or passed on. Identical requests in
// flight share one upstream request; answers are kept in a bounded cache, and served stale (said
// so) when the source fails; requests per client are rate limited and requests per upstream host
// are capped. Everything held is per isolate: a deployment has many isolates, so these are
// protections and savings, not exact global limits.

export const CONTRACT = { format: 'ws-gateway', version: 1 };

export class GatewayError extends Error {
  constructor(status, message, extra = {}) {
    super(message);
    this.status = status;
    Object.assign(this, extra);
  }
}
const bad = (message) => new GatewayError(400, message);

// ---- Adapters
const MIN = 60;
const HOUR = 3600;
const DAY = 86400;
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?Z$/;
const isFeatureCollection = (j) => j && j.type === 'FeatureCollection' && Array.isArray(j.features);

// Each: params (name -> validator returning the clean value or throwing), required names,
// url(params), ttl(params, now) seconds, parse(text) -> data (throws when the shape is wrong),
// dataTime(data) -> ISO or null, credit.
export const ADAPTERS = {
  'nws-alerts': {
    about: 'NWS alerts in effect (api.weather.gov/alerts/active, status actual), optionally one state or marine area',
    params: { area: (v) => (/^[A-Z]{2}$/.test(v) ? v : bad('area: a two-letter state or marine area code')) },
    url: (p) => `https://api.weather.gov/alerts/active?status=actual${p.area ? `&area=${p.area}` : ''}`,
    headers: { Accept: 'application/geo+json' },
    ttl: () => MIN,
    parse: (text) => {
      const j = JSON.parse(text);
      if (!isFeatureCollection(j)) throw new Error('not a FeatureCollection');
      return j;
    },
    dataTime: (d) => d.updated || null,
    credit: 'National Weather Service',
  },
  'spc-outlook': {
    about: "SPC convective outlook, days 1-3 (categorical, tornado, hail, wind), as SPC's GeoJSON",
    params: {
      day: (v) => (/^[123]$/.test(v) ? Number(v) : bad('day: 1, 2 or 3')),
      kind: (v) => (['cat', 'torn', 'hail', 'wind'].includes(v) ? v : bad('kind: cat, torn, hail or wind')),
    },
    required: ['day', 'kind'],
    check: (p) => {
      if (p.day === 3 && p.kind !== 'cat') throw bad('day 3 has only the categorical outlook');
    },
    url: (p) => `https://www.spc.noaa.gov/products/outlook/day${p.day}otlk_${p.kind}.lyr.geojson`,
    ttl: () => 5 * MIN,
    parse: (text) => {
      const j = JSON.parse(text);
      if (!isFeatureCollection(j)) throw new Error('not a FeatureCollection');
      return j;
    },
    dataTime: (d) => d.features[0]?.properties?.ISSUE_ISO || null,
    credit: 'NOAA/NWS Storm Prediction Center',
  },
  'iem-sbw': {
    about: "NWS storm-based warnings in a time window (at most 48 hours), from the Iowa Environmental Mesonet's VTEC archive",
    params: {
      begin: (v) => (ISO.test(v) && !Number.isNaN(Date.parse(v)) ? v : bad('begin: UTC time like 2026-12-05T18:00Z')),
      end: (v) => (ISO.test(v) && !Number.isNaN(Date.parse(v)) ? v : bad('end: UTC time like 2026-12-06T18:00Z')),
    },
    required: ['begin', 'end'],
    check: (p, now) => {
      const [b, e] = [Date.parse(p.begin), Date.parse(p.end)];
      if (!(e > b)) throw bad('end must be after begin');
      if (e - b > 48 * HOUR * 1000) throw bad('at most 48 hours');
      if (b > now) throw bad('begin is in the future');
    },
    url: (p) => `https://mesonet.agron.iastate.edu/api/1/vtec/sbw_interval.geojson?begints=${p.begin}&endts=${p.end}`,
    // A window that ended more than 2 hours ago no longer changes much: kept a day.
    ttl: (p, now) => (Date.parse(p.end) < now - 2 * HOUR * 1000 ? DAY : MIN),
    parse: (text) => {
      const j = JSON.parse(text);
      if (!isFeatureCollection(j)) throw new Error('not a FeatureCollection');
      return j;
    },
    dataTime: () => null,
    credit: 'NWS warnings via the Iowa Environmental Mesonet',
  },
  'level3-list': {
    about: "The NOAA Level III files for one radar, product and hour (Unidata's archive on AWS)",
    params: {
      site: (v) => (/^[A-Z]{3}$/.test(v) ? v : bad('site: three letters, e.g. TLX')),
      product: (v) => (/^(N[0-3AB][BGCXKQUS]|DVL|EET)$/.test(v) ? v : bad('product: e.g. N0B, N0G, N0C, DVL, EET')),
      hour: (v) => (/^\d{4}_\d{2}_\d{2}_\d{2}$/.test(v) ? v : bad('hour: YYYY_MM_DD_HH (UTC)')),
    },
    required: ['site', 'product', 'hour'],
    url: (p) => `https://unidata-nexrad-level3.s3.amazonaws.com/?list-type=2&prefix=${p.site}_${p.product}_${p.hour}`,
    // A past hour's files don't change; the current hour's grow.
    ttl: (p, now) => {
      const [y, mo, d, h] = p.hour.split('_').map(Number);
      return Date.UTC(y, mo - 1, d, h + 1) < now - 10 * MIN * 1000 ? DAY : MIN;
    },
    parse: (text) => {
      if (!text.includes('<ListBucketResult')) throw new Error('not a bucket listing');
      if (/<IsTruncated>true</.test(text)) throw new Error('listing truncated');
      return { keys: [...text.matchAll(/<Key>([^<]+)<\/Key>/g)].map((m) => m[1]) };
    },
    dataTime: (d) => {
      const m = d.keys.at(-1)?.match(/(\d{4})_(\d{2})_(\d{2})_(\d{2})_(\d{2})_(\d{2})$/);
      return m ? `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}Z` : null;
    },
    credit: 'NOAA NEXRAD Level III (Unidata on AWS)',
  },
};

// Bundles: several adapters in one answer, each part with its own status (one failing doesn't
// fail the others: the answer says partial).
export const BUNDLES = {
  'live-alerts': {
    about: 'NWS alerts in effect and the SPC day 1 categorical outlook, each with its own status',
    parts: { alerts: ['nws-alerts', {}], outlook: ['spc-outlook', { day: '1', kind: 'cat' }] },
  },
};

export const ALLOWED_HOSTS = ['api.weather.gov', 'www.spc.noaa.gov', 'mesonet.agron.iastate.edu', 'unidata-nexrad-level3.s3.amazonaws.com'];

// ---- Pieces

// Least recently used first; bounded by entries and bytes.
export function createCache({ maxEntries = 300, maxBytes = 24e6 } = {}) {
  const map = new Map();
  let bytes = 0;
  const drop = (k) => {
    const e = map.get(k);
    if (!e) return;
    map.delete(k);
    bytes -= e.bytes;
  };
  return {
    get(k) {
      const e = map.get(k);
      if (!e) return null;
      map.delete(k);
      map.set(k, e);
      return e;
    },
    set(k, e) {
      drop(k);
      if (e.bytes > maxBytes) return;
      map.set(k, e);
      bytes += e.bytes;
      for (const old of map.keys()) {
        if (map.size <= maxEntries && bytes <= maxBytes) break;
        drop(old);
      }
    },
    stats: () => ({ entries: map.size, bytes, maxEntries, maxBytes }),
  };
}

// Token bucket per client: `burst` requests, refilled at `perSec`. Bounded number of clients.
export function createLimiter({ burst = 60, perSec = 1, maxClients = 10000, now = () => Date.now() } = {}) {
  const buckets = new Map();
  return (client) => {
    const t = now();
    let b = buckets.get(client);
    if (!b) {
      if (buckets.size >= maxClients) buckets.delete(buckets.keys().next().value);
      b = { tokens: burst, at: t };
    } else buckets.delete(client);
    b.tokens = Math.min(burst, b.tokens + ((t - b.at) / 1000) * perSec);
    b.at = t;
    buckets.set(client, b);
    if (b.tokens < 1) return Math.ceil((1 - b.tokens) / perSec);
    b.tokens -= 1;
    return 0;
  };
}

// At most `max` requests at once per host; a bounded line waits for a slot.
function createSlots(max, maxWaiting) {
  const hosts = new Map();
  return async (host, fn) => {
    let h = hosts.get(host);
    if (!h) hosts.set(host, (h = { running: 0, waiting: [] }));
    if (h.running >= max) {
      if (h.waiting.length >= maxWaiting) throw new GatewayError(503, `${host} is busy`, { retryAfter: 5 });
      await new Promise((r) => h.waiting.push(r));
    }
    h.running++;
    try {
      return await fn();
    } finally {
      h.running--;
      h.waiting.shift()?.();
    }
  };
}

// ---- The gateway
export function createGateway({
  fetch: get = (u, o) => fetch(u, o),
  now = () => Date.now(),
  timeoutMs = 15000,
  cache = createCache(),
  limiter = createLimiter({ now }),
  perHost = 4,
  waitingPerHost = 50,
  staleFor = (ttl) => Math.max(HOUR, ttl * 10), // how long an expired answer may be served when the source fails
  userAgent = 'WeatherSpectrumDataGateway/1 (local)',
  origins = ['https://theweatherspectrum.com', 'http://localhost:5173', 'http://127.0.0.1:5199'],
  build = 'local',
} = {}) {
  const inflight = new Map(); // key -> Promise<entry>
  const slots = createSlots(perHost, waitingPerHost);
  const health = Object.fromEntries(Object.keys(ADAPTERS).map((k) => [k, { lastSuccess: null, lastFailure: null, lastError: null, failures: 0, latencyMs: null, upstream: 0, served: 0, stale: 0 }]));
  const iso = (ms) => new Date(ms).toISOString();

  // Clean, validated parameters: unknown names and bad values are refused before any request.
  function paramsFor(a, given) {
    const p = {};
    for (const [k, v] of Object.entries(given)) {
      if (!a.params[k]) throw bad(`unknown parameter: ${k}`);
      const clean = a.params[k](v); // (a validator gives the clean value, or the error for a bad one)
      if (clean instanceof GatewayError) throw clean;
      p[k] = clean;
    }
    for (const k of a.required || []) if (p[k] == null) throw bad(`missing parameter: ${k}`);
    a.check?.(p, now());
    return p;
  }

  async function fetchUpstream(name, a, url) {
    const host = new URL(url).host;
    if (!ALLOWED_HOSTS.includes(host)) throw new GatewayError(500, 'adapter host not allowed');
    const h = health[name];
    return slots(host, async () => {
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), timeoutMs);
      const t0 = now();
      h.upstream++;
      try {
        const res = await get(url, { signal: ctl.signal, headers: { 'User-Agent': userAgent, ...(a.headers || {}) } });
        const text = await res.text(); // inside the deadline: a stalled body ends too
        if (!res.ok) throw new GatewayError(502, `${host} answered ${res.status}`, { upstreamStatus: res.status, retryAfter: res.status === 429 || res.status === 503 ? Number(res.headers?.get?.('retry-after')) || null : null });
        let data;
        try {
          data = a.parse(text);
        } catch (err) {
          throw new GatewayError(502, `${host} sent something unexpected (${err.message})`);
        }
        h.latencyMs = now() - t0;
        return { data, text, bytes: text.length * 2 };
      } catch (err) {
        if (ctl.signal.aborted) throw new GatewayError(504, `${host} didn't answer within ${Math.round(timeoutMs / 1000)} s`);
        if (err instanceof GatewayError) throw err;
        throw new GatewayError(502, `${host} couldn't be reached`);
      } finally {
        clearTimeout(timer);
      }
    });
  }

  // -> { entry, stale, error }: fresh from cache, or fetched (shared by identical requests), or
  // stale from cache when the source fails. Throws when there's nothing to serve.
  async function load(name, given) {
    const a = ADAPTERS[name];
    const p = paramsFor(a, given);
    const url = a.url(p);
    const key = `${name} ${url}`;
    const h = health[name];
    const hit = cache.get(key);
    if (hit && now() < hit.expires) return { entry: hit, params: p, stale: false };
    let job = inflight.get(key);
    if (!job) {
      job = (async () => {
        const got = await fetchUpstream(name, a, url);
        const ttl = a.ttl(p, now());
        const entry = { url, data: got.data, bytes: got.bytes, fetchedAt: now(), dataTime: a.dataTime(got.data), maxAge: ttl, expires: now() + ttl * 1000, staleUntil: now() + (ttl + staleFor(ttl)) * 1000 };
        cache.set(key, entry);
        return entry;
      })().finally(() => inflight.delete(key));
      inflight.set(key, job);
    }
    try {
      const entry = await job;
      Object.assign(h, { lastSuccess: iso(now()), failures: 0 });
      return { entry, params: p, stale: false };
    } catch (err) {
      Object.assign(h, { lastFailure: iso(now()), lastError: err.message, failures: h.failures + 1 });
      if (hit && now() < hit.staleUntil) {
        h.stale++;
        return { entry: hit, params: p, stale: true, error: err.message };
      }
      throw err;
    }
  }

  const envelope = (name, a, { entry, params, stale, error }) => ({
    ...CONTRACT,
    adapter: name,
    params,
    source: { host: new URL(entry.url).host, url: entry.url, credit: a.credit },
    fetchedAt: iso(entry.fetchedAt),
    dataTime: entry.dataTime,
    ageSec: Math.round((now() - entry.fetchedAt) / 1000),
    maxAgeSec: entry.maxAge,
    stale,
    ...(error ? { error } : {}),
    data: entry.data,
  });

  function cors(request) {
    const o = request.headers.get('Origin');
    return o && origins.includes(o) ? { 'Access-Control-Allow-Origin': o, Vary: 'Origin' } : {};
  }
  const json = (request, status, body, extra = {}) =>
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'X-Content-Type-Options': 'nosniff', ...cors(request), ...extra } });

  async function handle(request) {
    const url = new URL(request.url);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...cors(request), 'Access-Control-Allow-Methods': 'GET', 'Access-Control-Max-Age': '86400' } });
    if (request.method !== 'GET') return json(request, 405, { error: 'GET only' }, { Allow: 'GET, OPTIONS' });
    const m = url.pathname.match(/^\/v1\/([a-z0-9-]+)$/);
    if (!m) return json(request, 404, { error: 'Not found. GET /v1/health lists what this gateway serves.' });
    const name = m[1];
    if (name === 'health') {
      return json(request, 200, { ...CONTRACT, build, at: iso(now()), adapters: health, bundles: Object.keys(BUNDLES), cache: cache.stats(), inflight: inflight.size }, { 'Cache-Control': 'no-store' });
    }
    const wait = limiter(request.headers.get('CF-Connecting-IP') || 'local');
    if (wait) return json(request, 429, { error: 'Too many requests' }, { 'Retry-After': String(wait) });
    const given = Object.fromEntries(url.searchParams);
    try {
      if (BUNDLES[name]) {
        if (Object.keys(given).length) throw bad('a bundle takes no parameters');
        const parts = {};
        let failed = 0;
        let maxAge = Infinity;
        await Promise.all(
          Object.entries(BUNDLES[name].parts).map(async ([part, [ad, p]]) => {
            try {
              const r = await load(ad, p);
              health[ad].served++;
              const e = envelope(ad, ADAPTERS[ad], r);
              parts[part] = e;
              maxAge = Math.min(maxAge, e.maxAgeSec);
            } catch (err) {
              failed++;
              parts[part] = { ...CONTRACT, adapter: ad, error: err.message, status: err.status || 502 };
            }
          }),
        );
        const n = Object.keys(parts).length;
        if (failed === n) return json(request, 502, { ...CONTRACT, bundle: name, partial: false, error: 'every part failed', parts });
        return json(request, 200, { ...CONTRACT, bundle: name, partial: failed > 0, parts }, { 'Cache-Control': `public, max-age=${failed ? 0 : Math.min(maxAge, 60)}` });
      }
      const a = ADAPTERS[name];
      if (!a) return json(request, 404, { error: `No such source: ${name}. GET /v1/health lists what this gateway serves.` });
      const r = await load(name, given);
      health[name].served++;
      const body = envelope(name, a, r);
      // Browsers and the edge may keep a fresh answer until it expires; a stale one not at all.
      const left = r.stale ? 0 : Math.max(0, r.entry.maxAge - body.ageSec);
      return json(request, 200, body, { 'Cache-Control': `public, max-age=${left}` });
    } catch (err) {
      const status = err.status || 500;
      return json(request, status, { ...CONTRACT, adapter: name, error: status === 500 ? 'Gateway error' : err.message }, err.retryAfter ? { 'Retry-After': String(err.retryAfter) } : {});
    }
  }

  return { handle, health: () => health, cache };
}

// The Worker: one gateway per isolate.
let gateway = null;
export default {
  fetch(request, env) {
    gateway ||= createGateway({
      userAgent: env.USER_AGENT || undefined,
      origins: env.ALLOWED_ORIGINS ? env.ALLOWED_ORIGINS.split(',').map((s) => s.trim()) : undefined,
      build: env.BUILD_ID || 'unknown',
    });
    return gateway.handle(request);
  },
};
