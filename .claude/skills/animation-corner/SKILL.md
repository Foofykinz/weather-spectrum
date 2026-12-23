---
name: animation-corner
description: Working rules for Animation Corner, Studio's data-driven weather animations (src/studio/animation/): GOES GLM lightning density, Hail Spectrum MESH swaths, tornado/hail/wind record animations, rating and size reveals, highlights, layouts in four shapes, MP4 export, the historical lightning archive (scripts/animation/), the archive Worker and D1 registry. Use it for any change to an animation template, product view, timeline, density grid, archive format, ingest or upload script, archive Worker, or Animation Corner panel, and for adding a new animated weather product (hurricanes, rainfall, snowfall, wildfire...). Also use when checking an animation's numbers, exporting sample videos, or benchmarking animation performance. Pairs with production-architecture (engineering standards) and weather-art-direction (looks).
---

# Animation Corner

Read `docs/animation-corner/architecture.md` first, then `progress.md` (latest state) and
`decisions.md` (why things are the way they are). Do not re-derive what those already settle.

## The shape of the code

- **Data adapters** (`products/<x>.js`): load records or archive days into a product dataset.
  No drawing. Inclusion rules match Studio's statistics (`stats/events.js`) exactly: the map,
  the counts and the chart always use one rule.
- **Views** (`products/<x>View.js`): `timeline(spec)`, `mapData(el, m)`, `words(kind, m)`,
  `paint(kind, c, box, m, style, k)`, `credit()`, `milestones()`. Everything is a pure function
  of the moment `m` (from `timeline.at(t)`): no playback history, no network, no `Date.now()`.
- **Controller** (`controller.js`) adapts a view to Studio's replay contract; `document.js`
  lays out one composition with variants for 16:9, 9:16, 4:5 and 1:1 (same elements, same
  names in every shape, or Studio drops the variant).
- **Accumulation** (`accumulate.js`): checkpointed sums/max/counts over sparse frames, bounded
  memory. Never re-aggregate the whole dataset per frame.

A new product = adapter + view + template entry (`templates.js`) + tests. Don't touch
`Studio.jsx` for it; `useAnimation.js` and `AnimationPanel.jsx` are the integration points.

## Data integrity (non-negotiable)

- **Missing is not zero.** A day or bin not in the archive, or with upstream files missing, is
  a gap: recorded per bin, said on screen ("not counted"), never drawn as no lightning or no hail.
- **GLM**: flashes only (not groups or events), `flash_quality_flag == 0`, East/West split at
  110°W, satellite eras in `data-sources.md`. Always "satellite-detected"; GLM sees most
  flashes, not all; never compare counts with ground networks (ENTLN, NLDN).
- **MESH**: a radar estimate, never a measurement. Area is a union lower bound ("at least")
  on the 5 km grid, never summed polygon areas. Repeat impacts count distinct convective days.
  Hail Spectrum's R2/D1 are production: **read only, never write**.
  Production reads them in place through the hail plugin (`hail-plugin-worker/`), never a copy.
  Its database is shared with Hail Spectrum's live site: **no aggregates or unindexed scans on
  `hail_swaths`** (one MIN/MAX overloaded it on 2026-12-23), only the indexed statements in
  `efcDay.js`; keep the per-isolate query limit (2) and the overload back-off; every new query
  gets its rows-read checked with `--json` meta before deploy.
  Hail/wind reports after SPC's final files come from Hail Spectrum's storm-events D1 through the
  same plugin (`reportMonth.js`): NCEI through `ncei_years.covered_through`, SPC preliminary after,
  meeting at one CST instant; never LSRs; labeled preliminary; never mixed with final years.
- **Storm records**: reports are not storms. Hail/wind rows have dates, not times: they appear a
  day at a time. Tornado tracks are start-to-end lines, not surveyed paths. F before Feb 2007,
  EF after; "Unknown" is its own category. Wind maxima use measured gusts only.
- **Words**: superlatives are scoped ("of 2024", "in this period"), never "record". The
  filter is in the title ("of 2 in or larger"). Derived values say how they were derived.
- Synthetic data only in tests, labeled as such.

## Layout and look

- Check every template in every shape: `node scripts/test-animation.mjs` asserts nothing leaves
  the frame and reading elements never overlap. Add any new reading element to `READING`.
- Then look at real renders (dev server + the CDP helpers in `scripts/e2e/cdp.mjs`): start,
  middle, end frames in all four shapes. Hard gradient edges across the map, labels running
  into bars and blobby dots are the usual failures.
- Presets live in `presets.js`; follow weather-art-direction for any new look.

## Export

Studio's own path only (`record.js` `renderMp4`, WebCodecs + mp4-muxer). Verify a real file:
`ffprobe` frame count = duration × 30 (±2), 1920×1080 (or the shape's size), and frames match
the preview (`scripts/e2e/animation.mjs` does this). Sample videos go in `archive/samples/`
(git-ignored).

## Archive and infrastructure

- Ingest: `scripts/animation/glm-archive.mjs` (bounded by `--max-gb`, resumable, idempotent);
  MESH derive: `scripts/animation/mesh-derive.mjs` (reads Hail Spectrum, writes only locally).
- Daily lightning rollup: `scripts/animation/glm-daily.mjs` (one file per UTC month, one frame
  per day; `src/studio/animation/archive/glmDaily.js`). glm-archive rebuilds the month after
  every day; the uploader refuses while a month doesn't list exactly the day files present
  (`staleMonths`). Daily steps (`step: 1440`) always read it, up to 366 days; hourly and
  10-minute stay at 62 days. Its numbers must equal the day files' (tested both ways).
- Production: the archive Worker is live (`DEFAULT_ARCHIVE` in `archive/fetch.js`); the site
  deploys from `main` (Cloudflare Pages), so a push to `main` is a deploy.
- Upload: `scripts/animation/archive-upload.mjs` is a dry run by default; `--local` for the local
  Worker; `--remote` needs `--approved` and refuses any `hail-spectrum*` target.
- Provisioning (`scripts/animation/provision.mjs`) only prints unless `--execute`. Remote
  creation, upload and deploy always need the owner's explicit approval in the conversation.
- Never start an unbounded or national multi-year download.

## Testing and performance

- Unit: `node scripts/test-animation.mjs`; Worker: `node archive-worker/test/run.test.mjs`.
- Browser: `node scripts/test-all.mjs --e2e --base http://127.0.0.1:5199 --only animation`
  (dev server: `npx vite --host 127.0.0.1 --port 5199`; set `VITE_ARCHIVE_URL` to read the local
  archive Worker instead of `/archive`).
- Benchmarks to repeat after performance work are in `performance-and-testing.md` (load, scrub
  median/p95, heap, chunk sizes). Report numbers with their environment.
