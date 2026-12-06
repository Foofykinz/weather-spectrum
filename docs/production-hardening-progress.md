# Production hardening: progress

Kept as the work goes, so it can resume after an interruption. Plan: docs/production-hardening-plan.md.

## Status

| # | Milestone | Status |
|---|---|---|
| 0 | Baseline | done |
| 2 | Replay reliability | in progress |
| others | | not started |

Resume from: the first milestone not marked done, in the plan's order.

## Baseline (December 6, 2026)

- **Commit**: `b6c526f` on `main` (clean apart from the untracked `docs/design-canvas-plan.md`, which is someone else's and is left alone). Another session (`weather-spectrum-4f`, idle) committed `b6c526f` while this work started; `git status` is checked before every commit.
- **Tools**: Node 22.17.0, npm 10.9.2, Chrome 158 (Windows 11).
- **Unit suites** (`node scripts/test-all.mjs`): 9 of 9 pass. stats 50, composition 95, studio 22, forecast 40, radar 19, entitlements 9, outbreak 76, tornado 18, worker 10 (339 tests).
- **Build** (`npm run build`): passes in 29 s (client 17 s, then SSR and prerender of 38 sitemap URLs). Warnings: one CSS minify warning (`-: T;` at line 3144 of the bundled CSS, a stray declaration), `reports.js` both statically and dynamically imported, chunks over 500 KB.
- **Bundle** (minified / gzip): Studio 954.7 / 324.6 KB (737.6 KB on Dec 3), main `index` 467.3 / 147.1 KB, maplibre-gl 1,104.4 / 301.6 KB, RadarPage 89.4 / 28.7 KB, maplibre worker 520.5 KB. dist/ is 97 MB (public data files).
- **Render parity**: reference captured from `b6c526f` (48 frames: three history videos at three times and three custom forecasts, four shapes each) in the scratch folder `parity-ref-b6c526f`.
- **Dependency audit** (`npm audit`): root 1 high (vite 4.5 dev server), 1 moderate (esbuild, through vite); fix is Vite 8 (major). `--omit=dev`: 0. cloudflare-worker: 3 high (wrangler/miniflare/ws, dev tooling, fix within wrangler 4). glm-worker: 6 high (wrangler 4.59.2 pinned and its tooling; fix wrangler 4.171.0). None ship to browsers or run in the Workers.
- **Browsers**: only Chrome is automated (scripts/e2e/cdp.mjs). Safari, Firefox, iOS, Android: not verified (docs/release-checklist.md).
- **Persistence**: IndexedDB (src/studio/db.js) for projects, media, gallery; projects carry `rev`/`baseRev`; backups format 2 (binary, checked per file, all-or-nothing restore), format 1 still restores. Outbreak Replay keeps loaded events as gzipped JSON (`KEPT_VERSION` 1) in the media store.
- **Security posture**: admin sign-in is server-checked with sessions (commit 6f1e0de), legacy password path still accepted until `ALLOW_LEGACY_ADMIN_PASSWORD=false`; headers in public/_headers (frame-ancestors, HSTS, permissions, nosniff, referrer); no full CSP; notification Worker has a 5-minute cron with no handler.
- **Workers**: `cloudflare-worker` (notifications, admin; KV `SENT_ALERTS`), `glm-worker` (GOES GLM every minute into R2 `weather-spectrum-glm`). Neither is deployed by this work.

### External hosts called by the app (from the source)

IEM (mesonet.agron.iastate.edu: warnings archive, VTEC events, LSRs, radar tiles and lists, storm attributes), NWS API (api.weather.gov), SPC (www.spc.noaa.gov), NOAA map services (mapservices.weather.noaa.gov, opengeo.ncep.noaa.gov), Unidata NEXRAD buckets on AWS (Level II, Level II chunks, Level III), NASA GIBS (satellite), OpenFreeMap tiles, USGS National Map basemap, Google Fonts, Google Tag Manager, OneSignal, Nominatim, the two Workers.

## Milestone 2: findings (confirmed by reading the code at b6c526f)

src/studio/outbreak/radar.js (national composite tiles):
1. Confirmed: tile requests use plain `fetch` with no deadline; a stalled body never ends.
2. Confirmed: `dispose()` empties the queue without settling the queued promises, so an `ensure()` (export frame) waiting on them never returns.
3. Confirmed: in-flight requests are not aborted on dispose and, when they land, are put back into the emptied caches (`blobs`, and decoded `bitmaps` that are then never closed).
4. Confirmed: a tile that failed twice is in `failed` for the life of the replay; a brief outage leaves holes for good.
5. Confirmed: a decode failure is not recorded: the tile is neither drawn nor counted missing, `complete()` stays false, so the preview never shows that scan and `ensure()` reports `missing: 0`.
6. Confirmed: `ensure()`'s `missing` is ignored by the replay; an export frame with tiles that failed is drawn and kept without the credit or the panel saying so.
7. Confirmed: decoded bitmaps can be evicted (cap 320) between `ensure()` and drawing when a view needs many tiles; the frame is then drawn with holes.
8. Confirmed: no 429/Retry-After handling, no backoff or jitter for tiles.

src/studio/tornado/siteRadar.js: no cancellation; dispose leaves loads running; a failed load stays failed for the session (no retry); Level III listing (`listHour`) has no deadline and an unbounded listing cache (src/radar/providers/level3.js).

src/studio/outbreak/archive.js: `getJson` retries 429 but ignores Retry-After, no jitter, sleeps through an abort; `pool` keeps starting work after an abort. Studio's load effect (src/pages/Studio.jsx, data effect) passes no signal to `loadEvent`/`loadFrame`/`loadTornadoEvent`, so a project switch leaves the old load running, and a tornado replay's site radar made by an abandoned load is never disposed. `loadStormReports` takes no signal.

### Milestone 2, part 1: done (replay radar lifecycle)

- New src/utils/retry.js: `backoff` (full jitter), `retryAfterMs` (seconds or date, capped at 2 min: longer = give up for now), `retryable`, abortable `sleep`, `raceSignal`.
- radar.js `createRadar`: deadline per request (headers and body, `timeout` 20 s) and per decode; store-wide AbortController; `dispose()` aborts in-flight requests, resolves every queued promise with null, ignores and closes late results, is idempotent; up to 3 tries per tile with jittered backoff; 429/503 Retry-After pauses the whole queue; 404/410 missing for good, other failures missing for a cool-down (30 s, growing to 4×) then asked again; empty bodies and decode failures counted (`stats().decodeFailures`, `byKind`); front-of-line moves for what's on screen; `ensure()` takes a signal, holds its tiles until `release()`, and returns `failures` with the reason; `pick()` returns `gaps`.
- replay.js: the replay disposes only the composite radar it made (a tornado replay's site radar belongs to the loaded event); `exact()` releases the last frame's tiles; `startExport()`, `cancel()`, `exportGaps()`.
- siteRadar.js: AbortController; dispose cancels listings, stops new scans, keeps nothing that lands later, refuses new loads; a product that failed for a passing reason reloads when next asked for (after 15 s); "no scans" stays an answer; each scan tried twice before it is listed missing (with the reason). Radar access is loaded lazily and injectable (tests).
- archive.js: `pool` takes a signal; `getJson` exported, honors Retry-After, jittered backoff, no wait after the last try, waits end on cancel; reports and the scan list rethrow on cancel instead of recording "missing". tornado/data.js and reports.js take the signal.
- level3.js: the hour listing has a deadline covering the body; its cache is bounded (400 hours).
- Studio.jsx: the load effect aborts its loads on change/unmount and disposes a site radar made for a load that was abandoned; the loaded event's site radar is disposed when the event changes; export start/cancel reach the replay; the save message says when scans were drawn with tiles the archive couldn't give ("blank, never filled from another scan").

Tests: test-outbreak 76 → 90 (12 new; one changed, see decisions), test-tornado 18 → 21. Against the old radar.js the new tests hang at the first stalled request (killed at 60 s), which reproduces finding 1.

Browser suites outbreak-replay and tornado-replay: **not verified**. The IEM (mesonet.agron.iastate.edu) did not accept connections from this machine on December 6 (connect failure after 21 s; NWS, SPC, AWS answered). Both suites timed out waiting for the event. To rerun when the IEM is back.

## Decisions made without the owner

1. An export frame's decoded radar tiles may exceed the decoded-tile count (320) while that one frame is drawn, so a frame needing more tiles than the count is never drawn with holes; the count holds again when the next frame starts. The unit test "decoded ones within their count" was changed to check the count after the frame lets go (and that the tiles let go are closed). Intended behavior change, not a hidden regression.
2. Tile failures: 404/410 missing for good; everything else retried after a 30 s cool-down (growing to 2 min). A Retry-After over 2 minutes is treated as "missing for now" rather than waited for.
3. The save message names radar gaps in a finished replay video; the credit in the video is unchanged (it already lists scans missing from the archive's list).

## Commits

(see git log; listed in the report)
