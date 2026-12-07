# Operations Center

Production hardening, milestone 12 (December 7, 2026). What the site records about its own health, where that is kept, who can see it, and what is sent: **nothing is sent**.

## What is collected

In each visitor's browser (`src/ops/diagnostics.js`, installed in `src/main.jsx`):

| What | From | Kept |
|---|---|---|
| **Errors**: script errors, unhandled promise rejections, resources that failed to load, a page that crashed (the page error boundaries) | `window` error and rejection listeners; `PageErrorBoundary`; the broadcast page's boundary | Kind, message, first six stack lines, page path, first and last time, count, build. The same error on the same page is counted, not repeated. At most 50; the oldest is let go first. |
| **Source health**: how each data source answered | Every request made with `fetchTimed`/`fetchBuffered` (`src/utils/fetchTimeout.js`, through `observeRequests`) | Per host: successes, failures, last success, last failure and why (status or "no answer in time"), last response time. At most 40 hosts. A request the page cancelled itself is not counted as a failure. |
| **Freshness**: how new each source's data is | The data gateway's answers (`dataTime`, the time the data itself carries, e.g. NWS `updated`, SPC `ISSUE_ISO`) | Per host: the newest data time seen. |
| **Build** | `vite.config.js` defines `__WS_BUILD__`: the commit Cloudflare Pages built (`CF_PAGES_COMMIT_SHA`), or CI's, or the local checkout's, plus build time and branch | Shown; attached to each error. |

The data gateway keeps its own health per adapter (last success, last failure and why, failures in a row, answers served, stale answers) at `GET /v1/health` (docs/data-gateway.md). That is server-side, per Worker instance, and public by design (no visitor data in it).

## Where it is kept

`localStorage`, key `ws-ops-v1`, in each visitor's own browser. Writes are batched (one per quarter second at most) and flushed when the page is hidden. If storage is full or blocked, the record lives in memory for that page. Corrupt data starts a fresh record.

## Who can see it

The admin page (`/admin`), **after the server has accepted the admin sign-in** (`src/components/AdminDiagnostics.jsx`, rendered only for a signed-in session). It shows:

- the build running and when it was built;
- that sending is off;
- the data gateway's own live health (fetched from `/v1/health`), with failures highlighted;
- the data sources as this browser saw them, with the newest data time;
- this browser's errors, newest first.

Buttons: **Refresh**, **Copy report** (the same data as JSON, to paste into a bug report by hand), **Clear**.

**Limitation, stated plainly:** while sending is off, the admin view shows the admin's own browser's record and the gateway's health. Errors on visitors' devices stay on those devices; nobody can see them. Seeing them centrally needs transmission, below.

## Transmission: off

`TRANSMISSION` in `src/ops/diagnostics.js` is frozen with `enabled: false`. `sendReport()` refuses, and even when told it's enabled it sends nothing: there is no sending code. No other path sends this data: the module makes no requests, and the tests check that nothing reaches the network.

Turning it on is the owner's decision. What it would need:

1. A place to receive reports: for example a route on the existing notification Worker writing to D1, or Workers Analytics Engine. Either is new Cloudflare usage and needs approval.
2. Sending code in `sendReport()`: batched, sampled, size-limited; `navigator.sendBeacon` on page hide.
3. The privacy notice updated (below), before it's turned on.
4. A retention period for stored reports, and a way to delete them.

## Privacy

- **No personal data.** No names, emails, accounts, IP addresses, user agents, device identifiers, cookies or fingerprints are collected.
- **No query strings or hashes.** Page paths are kept without them. Messages and stacks have them removed from every URL and `name=value` parameter. A URL's query can carry a search, a location or a token.
- **Sources by host name only.** `api.weather.gov`, never the request path or its parameters (which can carry a place).
- **Nothing leaves the browser** while transmission is off. Clearing the browser's site data removes it; the admin view's **Clear** removes it for that browser.
- **The data gateway** sees each visitor's IP address as any web server does, and uses it only for its per-visitor rate limit, in memory, never stored or logged by the gateway's code. Cloudflare's own handling of requests is under Cloudflare's privacy policy.

If transmission is turned on, the site's privacy policy must say so first: what is sent (the fields above), why (fixing errors, watching sources), where it's kept and for how long.

## Tests

- `node scripts/test-ops.mjs` (in `scripts/test-all.mjs` and CI): scrubbing, the limits, deduplication, persistence and damaged storage, the request hook (success, failure, timeout; a cancelled request not counted; an observer that throws breaks nothing), the page listeners, and that sending refuses without touching the network.
- `scripts/e2e/admin-auth.mjs` (offline browser suite): no Diagnostics before signing in; after signing in, the build id and "Off"; the gateway's health with a failing adapter shown; an error thrown in the page recorded and shown with its page; sources by host only; and the only requests made were the sign-in's and the gateway health's.
