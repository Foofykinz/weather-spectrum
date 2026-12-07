# Data Gateway

A small Cloudflare Worker (`gateway-worker/`) that can sit between the site and the public weather sources: it asks each source once for many visitors, keeps answers for a bounded time, serves the last good answer (said so) when a source fails, and says where every answer came from and how old it is. Built December 7, 2026 (production hardening, milestone 4).

**Status: deployed December 7, 2026, with the owner's approval** (Workers Paid plan, already on the account), at `https://weather-spectrum-data-gateway.alysonwalters22.workers.dev` (no route on the site's domain). Production builds of the site use it for the features listed under "From the browser".

## Why

Today every visitor's browser asks api.weather.gov, SPC, the Iowa Environmental Mesonet and the NOAA radar archive directly. That works, and stays the fallback. During a big severe-weather day, thousands of browsers asking the same NWS alerts list every minute is the moment a source rate-limits us (api.weather.gov does) or slows down. A gateway turns those into one request per source per minute, and keeps something to show when a source is down.

## Contract

Every answer is JSON with `format: "ws-gateway"` and `version: 1`. The browser client refuses any other format or version and goes to the source directly, so a later contract change can't break an older page.

`GET /v1/<adapter>?<params>` ->

| Field | Meaning |
|---|---|
| `adapter` | Which source |
| `source` | `{ host, url, credit }`: the exact upstream URL, and the credit line for the source (kept even when the site's visible credits are turned off) |
| `fetchedAt` | When the gateway got it from the source (UTC) |
| `dataTime` | The time the data itself carries, when the source states one (the NWS `updated`, SPC `ISSUE_ISO`, the newest radar file name); `null` when it doesn't. Never made up. |
| `ageSec`, `maxAgeSec` | How old the answer is, and how long it counts as fresh |
| `stale` | `true` when the source failed and this is the last good answer; then `error` says why |
| `data` | The source's own data, checked for shape (a GeoJSON FeatureCollection, a bucket listing) but not changed |

`GET /v1/<bundle>`: several adapters in one answer, `parts.<name>` each with its own envelope or its own error; `partial: true` when some part failed. Only when every part fails is the answer an error.

`GET /v1/health`: per adapter the last success, last failure and its message, failures in a row, latency, upstream requests, answers served and stale answers served; the cache size; requests in flight. Not rate limited, not cached.

Errors: 400 (a parameter outside what the adapter accepts: the message says what's allowed), 404 (no such adapter), 429 (rate limit, with `Retry-After`), 502 (the source answered with an error or with something that isn't what it should be), 503 (too many waiting for one source), 504 (the source didn't answer in 15 s). Internal errors say only "Gateway error".

## Adapters

Only these, and only to these hosts (anything else is refused before a request is made: the gateway can't be used as an open proxy):

| Adapter | Source | Parameters | Fresh for |
|---|---|---|---|
| `nws-alerts` | api.weather.gov `/alerts/active?status=actual` | `area` (optional, two letters) | 1 minute |
| `spc-outlook` | SPC day 1-3 outlook GeoJSON | `day` 1-3, `kind` cat/torn/hail/wind (day 3: cat only) | 5 minutes |
| `iem-sbw` | IEM storm-based warnings in a window | `begin`, `end` (UTC, at most 48 hours, not in the future) | 1 minute; a day once the window ended over 2 hours ago |
| `level3-list` | The Level III files for one radar, product and hour (Unidata on AWS) | `site` (3 letters), `product`, `hour` YYYY_MM_DD_HH | 1 minute; a day for a finished hour |

Bundle `live-alerts`: `nws-alerts` and the SPC day 1 categorical outlook.

Adding a source means adding an adapter (URL, parameter checks, freshness, shape check, data time, credit) and its host to `ALLOWED_HOSTS`, with tests.

## How it behaves

- **Coalescing:** identical requests while one is in flight share it: a thousand visitors asking at once make one upstream request.
- **Cache:** at most 300 answers and 24 MB per Worker instance; least recently used goes first; an answer larger than the whole cache isn't kept.
- **Stale if error:** when a source fails, an expired answer is served for up to ten times its freshness, at least an hour, marked `stale` with the reason. After that, the error.
- **Upstream limits:** at most 4 requests at once per source host, 50 more waiting; past that, 503 with `Retry-After`. A 429 or 503 from the source passes its `Retry-After` on. Each request times out at 15 s. Requests carry a User-Agent naming the site (api.weather.gov asks for one).
- **Per-visitor limit:** a token bucket per IP address, 60 requests at once and 1 a second after that (the site polls alerts once a minute).
- **Browser caching:** a fresh answer carries `Cache-Control: max-age` for the time it has left; a stale or partial one `max-age=0`.
- **CORS:** only the site's own origin (and local development) may read the answers.

**What these are not:** the cache, the in-flight sharing and the rate limits live in one Worker instance's memory. Cloudflare runs many instances (per data center, and it may start more), so these are savings and protections, not exact global numbers: a busy day might make a few dozen upstream requests a minute instead of one, still far fewer than one per visitor. Exact global limits would need a Durable Object or KV, which cost money and weren't added. Also: a Worker's own answers aren't kept by Cloudflare's edge cache because of `Cache-Control`; that header helps browsers. Using the Cache API (or Workers caching) in front would cut Worker requests further; not done, because a cache hit there is still billed as a request (below).

## From the browser

`src/utils/dataGateway.js`: `viaGateway(adapter, params, direct)` asks the gateway in a production build (the deployed address; `VITE_DATA_GATEWAY=<url>` sets another, `VITE_DATA_GATEWAY=off` turns it off). Development and test builds go to the sources directly, so the browser suites don't depend on it. When the gateway fails in any way (unreachable, no answer in 8 s, an error, a contract it doesn't know, not JSON), it calls `direct()`, the existing request, and doesn't ask the gateway for that adapter again for 2 minutes, so a gateway that's down costs one slow request, not one before every direct request. When both fail, the source's own error is the one reported. A **stale** gateway answer (its source failed) isn't used while the source can be reached directly: `direct()` is tried first, and the stale answer only if that fails too (`meta.stale` says so). It returns where the data came from (`via`) and the gateway's `meta` (source, times, stale).

**What goes through it (December 7, 2026):**

| Feature | Adapter |
|---|---|
| Studio: NWS alerts briefing (`loadAlerts`, src/studio/briefing.js); its "as of" is when the gateway got the alerts from the NWS | `nws-alerts` |
| Studio: SPC threat briefings, tornado/wind/hail days 1-2 (`loadThreat`); the intensity-group file still comes from SPC directly | `spc-outlook` |
| The current SPC outlooks everywhere `src/broadcast/spc.js` is used (broadcast screens, Studio outlook, forecast references): categorical days 1-3, tornado/wind/hail day 1 | `spc-outlook` |

**Not through it, and why:**
- The broadcast's alert lists (warnings, watches, and the wind/winter alerts in `zoneAlerts.js`) ask the NWS for only those event types; the gateway's `nws-alerts` is every alert (2.2 MB against 0.27 MB for the filtered answer, measured December 7), so every viewer would download more.
- Live Level III radar (`latestKey`): the gateway keeps the current hour's listing for a minute, which would show a new scan up to a minute later. The S3 archive doesn't rate-limit like the NWS does, so the trade isn't worth it.
- Warnings (`sbw.py`, `sbw_interval` with `ph=TO&only_new`) and archived outlooks use URLs or parameters the adapters don't accept. Adding them means new adapter parameters, with tests.

## Tests

- `node gateway-worker/test/gateway.test.mjs` (also in `scripts/test-all.mjs` and CI): 18 tests with a fake source and clock: parameter checks, the host allowlist, coalescing, freshness, stale if error and its limit, the cache bounds, the per-host limit and its queue, the rate limit, bundles with a failing part, timeouts, a source sending the wrong shape or an error, CORS, health.
- `node gateway-worker/test/live.mjs`: every adapter against the real sources, twice: all answered 200 on December 7, 2026, and the second round came from cache. Not in CI (it depends on the sources being up).
- `node scripts/test-live.mjs`: the browser client against the real gateway code, and every way the gateway can fail falling back to the source.
- CI bundles it with `wrangler deploy --dry-run` (16.35 KiB, 5.62 KiB gzipped).

## Costs (Cloudflare's published figures, checked December 7, 2026)

From developers.cloudflare.com, Workers pricing (updated 2026-12-03) and limits (2026-11-25):

- **Free plan:** 100,000 requests a day (reset at midnight UTC), 10 ms CPU per request. Over the daily limit, requests fail with error 1027. The gateway's CPU per request is small (it mostly waits on the source, and waiting isn't CPU time), so the request count is the limit that matters.
- **Paid plan:** $5 a month minimum, which includes 10 million requests and 30 million CPU milliseconds a month; then $0.30 per additional million requests and $0.02 per additional million CPU milliseconds.
- Subrequests (the gateway's requests to sources): 50 per request on Free, 10,000 on Paid; the largest bundle makes 2.

**What a spike would cost:** the gateway counts one Worker request per browser request (cached or not). If 5,000 visitors keep the radar open through an outbreak afternoon, polling alerts once a minute, that's 5,000 × 60 = 300,000 requests an hour: over the Free daily limit in about 20 minutes, after which every gateway request fails (and the site falls back to the sources directly, so visitors still get data, as today). On the Paid plan the same afternoon (6 hours, 1.8 million requests) fits in the included 10 million; a month with several such days might reach 20 million, about $3 above the $5. These are worked examples from the published prices, not measurements of our traffic.

**Ways to keep it down if it's deployed:** route only the features that benefit most (the live alerts poll); keep the browser's own caching (the `max-age` headers already make repeat requests within a minute free); and since the fallback is the current behavior, hitting the Free limit costs nothing and loses nothing compared with today.

## Deploying

Deployed December 7, 2026 (version 4cb194f9) with `npx wrangler deploy` from `gateway-worker/`. Every adapter, a bundle, a 404, a 400 and CORS (allowed for the site, not for another origin) were checked against the deployed address the same day. SPC answered the gateway's first day 1 categorical request with a 502 and the next one normally: the case the fallback is for. To redeploy after a change: `cd gateway-worker && npx wrangler deploy`. To stop the site using it without a redeploy of the gateway: build with `VITE_DATA_GATEWAY=off`.

On the live site the same day, `/broadcast?outlook=1` took all six current outlook files (categorical days 1-3; tornado, wind, hail day 1) from the gateway and drew the outlook; the page could read the gateway (content policy and CORS both allow it).

The original steps, for reference:

1. Decide the plan (Free is enough to try it; a big day can exhaust it, with the fallback above).
2. Pick an address (a route on the site's domain, e.g. `/gw/*`, or a workers.dev subdomain) and set it in `wrangler.toml`; set `ALLOWED_ORIGINS` if it differs.
3. `cd gateway-worker && npx wrangler deploy`.
4. Check `GET /v1/health`, then build the site with `VITE_DATA_GATEWAY=<address>` and switch the first feature over with `viaGateway`.
