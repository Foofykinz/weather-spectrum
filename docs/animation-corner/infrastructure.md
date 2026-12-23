# Animation Corner — infrastructure, costs and production steps

## What exists (audited 2026-12-23)
Verified in the Cloudflare account (wrangler, read-only listing) vs. this repo's configuration:

| Resource | Where it is defined | Used by Animation Corner |
|---|---|---|
| R2 `hail-spectrum-hail-swaths` (MESH hourly/daily fields, tiles, swath files) | Hail Spectrum repo | **read only**: the hail plugin reads one day's `mesh-daily/v1/<date>.bin` per request; never written |
| D1 `hail-spectrum-storm-notifications` (`hail_swaths`: 1,031,387 rows) | Hail Spectrum repo | **read only**: the hail plugin runs one indexed day query (~2,800 rows, ~9 ms) per uncached swath day; never written |
| R2 `weather-spectrum-glm` (live 15-minute flash window) | `glm-worker/wrangler.toml` | no (live only; history is a separate archive) |
| D1 `hail-spectrum-storm-events` (report_index, raw_ncei_events, ncei_years, raw_spc_reports, source_state) | Hail Spectrum repo | **read only**: the hail plugin reads preliminary report months (indexed range reads, ≤ ~23 k rows a month, cached a day); never written |
| R2 `hail-spectrum-radar`, `tornado-spectrum-archive`; D1 tornado/flood DBs | other Spectrum products | no |
| KV `SENT_ALERTS` | `cloudflare-worker/wrangler.toml` | no |
| Workers: notifications, data gateway, GLM | this repo | no change |

**New, provisioned and deployed with the owner's approval on 2026-12-23:**
- Worker `weather-spectrum-archive` at `https://weather-spectrum-archive.alysonwalters22.workers.dev/v1`
  (a production build reads it by default: `DEFAULT_ARCHIVE` in `src/studio/animation/archive/fetch.js`).
- R2 bucket `weather-spectrum-archive`: GLM 2025-05-01..31 (days + month file), MESH and EFC swath days 2025-03-01..06-30.
- Worker `weather-spectrum-hail` (the **hail plugin**) at `https://weather-spectrum-hail.alysonwalters22.workers.dev/v1`,
  deployed with the owner's approval on 2026-12-23 (`hail-plugin-worker/`). It reads Hail Spectrum's bucket and
  database **in place** (bindings HAIL_SOURCE, HAIL_DB) and copies nothing: per request it shrinks one day's
  MESH field to the 5 km grid or reads one day's EFC swaths, and keeps the answer only in Cloudflare's cache
  (finished days a week at the edge; recent days 10 minutes). A production build reads it by default
  (`DEFAULT_HAIL`, `hailBase()` in `fetch.js`). Read-only is enforced in code and tests: R2 `get` only on
  `mesh-daily/v1/<date>.(bin|json)`, D1 only `SELECT` statements from `efcDay.js`, at most 2 queries at a
  time per isolate, "overloaded" retried twice then 503 + Retry-After.
  **Never run an aggregate over `hail_swaths`** (MIN/MAX/COUNT read all ~1 M rows, ~1 s): on 2026-12-23 an
  early version did this per isolate and briefly overloaded Hail Spectrum's D1 during a test burst
  (5 requests refused; hailspectrum.com kept answering). Fixed the same hour; see D16.
- D1 `weather-spectrum-archive-registry` (id c5deadac-…, created in region WEUR, which is
  wrangler's default and harmless here: the Worker never queries it), migrations 0001 and 0002 applied.

Details:
- `archive-worker/`: read-only delivery of the processed archive from R2 bucket
  `weather-spectrum-archive` (edge-cached; CORS allowlist; no database query per request).
- `archive-worker/migrations/0001_registry.sql`: D1 `weather-spectrum-archive-registry`
  (datasets, versions, per-day partitions, coverage gaps, daily stats, jobs, checkpoints, failures).
  Applied locally and remotely, including `0003_glm_daily.sql` (the daily rollup dataset).

Why one new bucket and one registry, not one per product: both datasets share the grid, the key
scheme and the delivery Worker; later products (rain, snow, fire) are new key prefixes, not new
resources.

## Archive layout (R2 keys = local `archive/` paths)
```
lightning/glm/v1/days/YYYY/MM/YYYY-MM-DD.json        day record: counts, files expected/present, complete, sha256
lightning/glm/v1/bins/YYYY/MM/YYYY-MM-DD.wsgrid.gz   144 ten-minute sparse frames + per-bin coverage header
lightning/glm/v1/daily/YYYY/YYYY-MM.{json,wsgrid.gz} daily rollup: one frame per UTC day of the month (L4)
hail/mesh/v1/days/YYYY/MM/YYYY-MM-DD.{json,wsgrid.gz} convective day: max MESH, area >=1 in, >=2 in per cell
manifests/<dataset>.json                             every day held (complete or not), built by the uploader
```
Versioning: `v1` is the archive key version; a processing change that alters values gets `v2`
alongside (old projects keep reading `v1`). Corrections of the same version re-upload the day
(`--force`); complete days are cached a week at the edge, so a correction is visible within a week
(or purge the URL).

Formats were chosen by measurement: a sparse varint-delta container gzipped was 159-208 KB per
active May day of lightning (from ~3.3 GB of NOAA files), 8-21 KB per MESH day; a dense Uint16
grid would be 2.9 MB per frame before compression.

## Processing
| Job | Where | Measured |
|---|---|---|
| GLM day (G19+G18, 8,640 files) | local machine, `glm-archive.mjs` (8 parallel) | ~3.3 GB downloaded, 255-300 s, ~170 KB out |
| MESH day | local machine, `mesh-derive.mjs` (1 R2 read) | ~1 MB read, ~3.5 s, ~15 KB out |
| Upload day (2 objects + registry rows) | `archive-upload.mjs` via wrangler | ~1.5 s per object with the CLI |

Projections (GLM dominates; activity varies, so out-of-season days are smaller: assumption):
| Span | GLM download | GLM processing (this PC) | Archive size (GLM + MESH) |
|---|---|---|---|
| 1 month | ~100 GB | ~2.3 h | ~5 MB + 0.5 MB |
| 1 year | ~1.2 TB | ~28 h | ~60 MB + 5 MB |
| 5 years | ~6 TB | ~6 days | ~300 MB + 27 MB |
| All (GLM 2018-, MESH daily 2020-10-) | ~10.8 TB | ~10.5 days | ~550 MB + 35 MB |

Backfills are bounded by design: `--max-gb` (default 20) and at most 60 days per run, resumable
from per-hour checkpoints; a large backfill needs the owner's approval.

**Daily incremental (recommended, not built):** an hourly Cron Trigger on a Worker (15 min CPU
allowed at intervals ≥ 1 h; 128 MB memory; 10,000 subrequests) can read the hour's ~360 GLM files
(~16 ms parse each: ~6 s CPU) and write the hour's frames; a nightly step merges them into the day
object and the registry row. ~4.3 M CPU-ms/month, inside the 30 M included. Until then, the local
script run daily does the same.

## Costs (Workers Paid already held: $5/month)
Prices from developers.cloudflare.com, read 2026-12-23: R2 Standard $0.015/GB-month (**rising to
$0.0185 on 2027-03-15** for existing accounts), Class A $4.50/M, Class B $0.36/M, egress free; free
tier 10 GB, 1 M Class A, 10 M Class B per month. Workers: 10 M requests + 30 M CPU-ms included,
then $0.30/M and $0.02/M CPU-ms. D1: 25 B rows read, 50 M written, 5 GB included. The Cache API
does **not** skip the Worker (each request is a billed Worker request; a hit avoids the R2 read).

Storage: the whole archive (< 1 GB) fits the free 10 GB: **$0**. Uploads (~2 objects/day/dataset):
free. Registry: ~10 rows written per day: free.

Delivery per animation (file counts and sizes measured from the archive):
| Animation | Requests | Browser transfer | Browser memory, decoded frames (estimate: ~0.8 MB per active day) |
|---|---|---|---|
| Lightning, 1 week | 14 | ~1.2 MB | ~6 MB |
| Lightning, 62 days (the current maximum) | 124 | ~11 MB | ~50 MB |
| MESH, 1 week / 4 months | 14 / 244 | 0.1 / 2 MB | small |
| Storm records (Kansas 1950-2025) | 76 (static files, already served) | 5.8 MB | ~90 MB page heap measured |

| Generations/day | Week animations: Worker requests/month | Extra cost | 62-day animations | Extra cost |
|---|---|---|---|---|
| 100 | 42 k | $0 | 0.37 M | $0 |
| 1,000 | 420 k | $0 | 3.7 M | $0 |
| 10,000 | 4.2 M | $0 | 37 M | ~$8 requests + up to ~$10 R2 reads if most miss the edge cache |

The lowest-cost sustainable setup: R2 + this read-only Worker with edge caching, static manifests
instead of database queries, local or hourly-cron processing, and no server-side rendering (export
is in the browser). Serving the bucket on a custom domain with a Cache Everything rule instead of a
Worker would make cached reads free of Worker requests too (a later option).

## Production steps (each needs the owner's approval)
1. `node scripts/animation/provision.mjs` prints the plan; `--execute` creates the bucket and the
   registry, applies the migrations remotely and deploys `archive-worker` (after
   `wrangler deploy --dry-run`). Put the registry's `database_id` in `archive-worker/wrangler.toml`.
2. Upload: `node scripts/animation/archive-upload.mjs --remote --approved --start <day> --end <day>`.
3. Build the site with `VITE_ARCHIVE_URL=https://<archive worker host>/v1` (otherwise Animation
   Corner reads `/archive`, which only the dev/preview server serves).
4. Then the gallery's lightning and hail-swath templates work in production; storm-record templates
   work already (they use the repo's static records).

Local equivalent (verified 2026-12-23): `cd archive-worker && npx wrangler d1 migrations apply
weather-spectrum-archive-registry --local`, `node scripts/animation/archive-upload.mjs --local`,
`npx wrangler dev --local --port 8787`, then `VITE_ARCHIVE_URL=http://127.0.0.1:8787/v1 npx vite`.
