# Release engineering: tests, checks before a deploy, failure scenarios, observability

Milestone 6 of docs/commercial-readiness-plan.md, December 3, 2026.

## Tests

- `node scripts/test-all.mjs`: every unit suite in parallel, one summary, exit code (7 suites, 220 tests, about 5 s). Add `--spc <folder>` for the checks against SPC's raw csv files (before any statistics data rebuild).
- `node scripts/test-all.mjs --e2e --base http://127.0.0.1:5199`: also the browser suites (headless Chrome; about 40-50 min for all; `--only a,b` for some; `--offline` leaves out the suites needing live NOAA data).
- Render parity (`scripts/e2e/render-parity.mjs`): against a reference captured from the last release, for any change to drawing code.
- CI: a proposed GitHub Actions workflow is in docs/ci/github-actions-tests.yml, **not enabled** (enabling it is the owner's choice: free for public repositories, a monthly allowance for private ones). It has never run.

## Before every deploy

1. `git status` clean; `node scripts/test-all.mjs` passes.
2. `npm run build` succeeds; note the Studio chunk size (737.6 KB at the December 3 baseline; Vite warns over 500 KB).
3. If statistics data changed: `node scripts/build-stats.mjs`, then `node scripts/test-all.mjs --spc <folder>`; the index `version` changed and `format` is 2.
4. If drawing changed: render parity against the last release.
5. The browser suites touching what changed (`--only`).
6. Cloudflare Worker changes: `cd cloudflare-worker && npm test && npx wrangler deploy --dry-run`; deploy the Worker **before** the site when the site depends on a new route (admin sign-in: `ADMIN_SESSION_SECRET` set first, then the Worker, then the site, then `ALLOW_LEGACY_ADMIN_PASSWORD=false`).
7. After deploy: the smoke list below on the live site.

## Smoke list on the live site (10 minutes)

- Home, a forecast post page, /tornado-season, /radar (a Level III and a Level II product load; a scan time shows).
- /studio: a template draws; save an image; save a 10 s video; a statistics template shows numbers and its Source and method.
- My projects: save, reload, open; Save a backup (a `.wsbackup` downloads), restore it in a private window.
- Record a voiceover (the browser asks for the microphone; it was blocked by the site's headers until December 3).
- /admin: sign in, see the panel (do not send).

## Browsers and devices

| | Chrome / Edge (Windows, macOS) | Safari (macOS) | Firefox | Safari (iPhone, iPad) | Chrome (Android) |
|---|---|---|---|---|---|
| Site pages, radar | Tested by the suites (Chrome) | Check by hand | Check by hand | Check by hand | Check by hand |
| Studio graphics | Tested | Check | Check | Check (memory: large videos) | Check |
| Studio video (WebCodecs) | Tested | Safari 16.4+ has WebCodecs video; check audio | Firefox 130+; check | Check; falls back to recording where encoding is missing | Check |
| Voiceover recording | Allowed by headers; tested in Chrome by policy only (no microphone in headless) | Check | Check | Check | Check |
| Backups (download and restore) | Tested | Check the `.wsbackup` download | Check | Check (Files app) | Check |

Only Chrome is automated. Everything marked "Check" has not been verified in this work.

## Failure scenarios (what a person sees)

| Failure | Behavior | Verified |
|---|---|---|
| NWS, IEM, SPC or NOAA radar bucket doesn't answer | Every request has a deadline that covers the body; the page says the source is unavailable, never "no severe weather" or endless waiting | test-radar 12/12; radar-smoke (Level II source refused) |
| Radar decoder worker crashes or goes silent | Requests fail at once, the worker is replaced, the next request works | test-radar |
| Storm reports reach the service's 10,000 cap | Refused, not counted | code (reports.js) |
| Statistics files change mid-session (a deploy) | Files are checked against the index version; one recompute after re-reading the index, else "being updated, reload" | test-stats "review 6" |
| Storage full while saving | Says so, with what Studio uses and what to delete | existing |
| A restore fails half way | Nothing is added (one transaction) | composition-f |
| A backup file cut short or damaged | Refused whole (cut short, damaged contents list) or the damaged file named and left out | test-composition |
| The notification Worker unreachable | Admin page: "couldn't be reached", no panel | admin-auth |
| Two tabs edit one project | Files in use are protected across tabs; projects: last save wins (each save now records `rev`/`baseRev`, the basis for a warning; not built) | composition-f |
| Clerk or billing provider down (future) | Studio keeps working on local work; cloud features say they're unavailable; entitlements fall back to the last stored state on the server, never to "free" mid-session without saying so | design only |

## Observability without paid services

- **Cloudflare Workers Logs** (included with Workers): the notification Worker writes one JSON line per admin action (`audit` in cloudflare-worker/src/admin.js: sign-in success and failure, rate limiting, sends; never the password or message body).
- **Cloudflare Web Analytics** (free, no cookies) for page views, if wanted instead of or beside Google Analytics.
- **Browser errors**: today they go nowhere. Proposed (not built): a tiny endpoint on the existing Worker, `POST /client-error`, taking the message, the page and the build version (no personal data), rate-limited per IP hash like the admin sign-in, written to Workers Logs. About 40 lines. **Owner decision** (it is still a new data flow, mention it in the privacy policy).
- **Upstream health**: the radar and warnings pages already show when a source is unavailable; a scheduled check is not needed for launch.
- Paid monitoring (Sentry and the like) not introduced.

## Known gaps before a paid launch

- Vite 4.5 dev-server advisories (dev only, nothing shipped; the fix is a major upgrade to Vite 8: a separate, fully tested change).
- No Content-Security-Policy beyond `frame-ancestors` (Google Analytics, OneSignal, NOAA, IEM, maps and blob workers would all need listing; start with Report-Only).
- Studio chunk over 700 KB (it is a separate lazy chunk, so the public pages don't load it).
- The Worker's 5-minute cron in wrangler.toml has no `scheduled` handler (it runs nothing; remove the cron or add the handler).
