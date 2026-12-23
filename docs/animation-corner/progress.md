# Animation Corner — progress log (for context recovery)

Branch: `animation-corner` (local only; never pushed without approval). The user's uncommitted
files (`.github/workflows/live-data.yml`, `scripts/e2e/tornado-replay.mjs`, `AGENTS.md`,
`.agents/`, `.claude/skills/{algorithmic-art,canvas-design,frontend-design,skill-creator}/`,
`docs/design-canvas-plan.md`) are NOT ours: never stage them.

Hail Spectrum production R2 (`hail-spectrum-hail-swaths`) and D1 (`hail-spectrum-storm-notifications`):
READ ONLY (user permission 2026-12-23). Never write, migrate or deploy there.

## 2026-12-23
- Baseline: `node scripts/test-all.mjs` → 20/20 unit suites pass.
- Reference video (`Desktop/lightning vid/*.mp4`, 720x900 24fps 18.75 s, Earth Networks data):
  4:5, cumulative density log ramp (indigo→magenta→orange→cream), white for the current day,
  date + running count lower-left, "flashes per 5 km grid cell" legend, daily histogram with
  "Busiest day" callout, source line. We build our own look; GLM ≠ ENTLN (no equivalence claims).
- Audits done (see `infrastructure.md`, `data-sources.md`).
- Added `jsfive@0.4.2` as root devDependency (same as glm-worker) for ingest scripts.
- Built `src/studio/animation/archive/grid.js` (LAEA WGS84, 5 km, 1490x960) and `sparse.js`
  (`.wsgrid` container).
- Built `scripts/animation/glm-archive.mjs`; one-hour test 2025-05-16 20Z: 180/180 files per sat,
  24,189 flashes, 14 s, ~0.07 GB/h for G19. Started week 2025-05-15..21 (bounded 20 GB).
- GLM week done: 05-15..05-21, 3.81 M flashes kept (all regions), 1.2 MB archived from ~21 GB of
  NOAA files (~3.3 GB/day for G19+G18 at full download; ~255-300 s/day on this PC, 8 parallel).
  Incomplete bins (missing upstream files) are recorded per bin, not zero-filled.
- MESH derive done read-only for 2025-03-01..06-30 (122 days, 8-21 KB/day, ~3.5 s/day).
- Fixed: mojibake from PowerShell Get/Set-Content (NEVER use them on source; use Edit/Write/node);
  vite plugin hooks must not return the middleware app; closing timed from the timeline
  (`anim.phases()`); variants silently dropped because shapes had different element lists;
  Math.max(...1.4M-cell grid) stack overflow in meshView.
- Layout reviewed from screenshots in 16:9/9:16/4:5/1:1 (lightning, reveal); compact shapes use two
  columns; tests now check every template in every shape for overlap/out-of-frame.
- Tests: `node scripts/test-animation.mjs` 25/25; `node scripts/e2e/animation.mjs <scratch>` 33/33
  (incl. a real 1080p30 MP4: 316/315 frames, frames match preview within 1%).

## 2026-12-23 (later)
- Committed locally: 822593e (Animation Corner), f72f99c (archive Worker, D1 registry, uploader),
  cb6b554 (docs, 62-day lightning limit), a25dafe (templates, filter, highlights).
- Presets reviewed from renders (5 looks on lightning 16:9): all legible; Modern broadcast's
  condensed axis labels are the smallest but readable at 1080p.
- New templates: Hail reports by size (reveal generalized beyond tornadoes), Significant hail
  (≥ 2 in), Significant wind (≥ 65 kt / 75 mph). Panel: smallest report / weakest rating filter.
- Warning evolution: the Animation Corner home section links Outbreak Replay and the time-frame
  warning map (same engine and rules) rather than a second warning system.
- Highlights (`milestones.js`): busiest day, largest/strongest, first significant, longest track,
  round counts; deterministic, one at a time, scoped, never "record"; switch in the panel.
- Fixed from renders: "4.0 in" for a 4-inch stone; long category labels ran into bars; the square
  and portrait shade's top edge crossed the map; "Lower 48 states hail reports" style titles
  (`wherePhrase`).
- Skill: `.claude/skills/animation-corner/SKILL.md`.
- Tests: test-animation 33/33; e2e animation 33/33, studio-home 50/50, stats-events 17/17;
  all 22 unit suites pass.
- Distinct hail storm swaths: `scripts/animation/efc-events.mjs` (one SELECT per day against Hail
  Spectrum's D1; refuses anything else) exported Mar–Jun 2025 (2.6 MB). `max_hail_in` is a size class
  (10 = "4 in or larger"). The swath animation shows "N storm swaths" (1-inch class+, centroid in the
  area) only when every day so far has its file. Local registry migration 0002 applied (local only).
- Histogram: only the bar the clock is in is highlighted.
- Bundle measured against b2c26c0: Studio chunk +27 KB (+8.9 KB gzip).
- Sample videos (full length) in `archive/samples/` (git-ignored) with start/middle/end PNGs.
- Commits: c7a6463 (EFC swaths, histogram), 0f362d3 (perf doc).

## 2026-12-23 (evening)
- Daily lightning rollup (b208235): month files, a day at a time up to a year; "A month of lightning".
- Hail plugin (7ecf4ab, 8d13e88): Worker `weather-spectrum-hail` reads Hail Spectrum's MESH and swaths in
  place (owner: "use that data as it sits, not duplicate it"), deployed with approval. Coverage 2020-10-14 → today.
- Incident: the first plugin version ran a MIN/MAX over `hail_swaths` (~1 M rows) per isolate; a 6-request test
  burst got "D1 DB is overloaded" on 5 requests. Fixed within the hour (no aggregates; indexed later-day check;
  ≤2 queries per isolate; back-off). After: 36-request burst all 200, hailspectrum.com 200 throughout.
- Tests: hail-plugin 11/11, test-animation 39/39, e2e animation 39/39 with hail through the live plugin.
- May 2025 GLM archived: 31 of 31 days (20 complete; 11 with a few upstream files missing, named on screen), 15.17 M flashes on the grid, 8.56 M over the Lower 48; 82.4 GB read from NOAA; month file 1.36 MB. Checks: test-all 23/23, test-animation 39/39, e2e animation 39/39; bundle 4,191/4,260 KB. Sample: archive/samples/animLightningMonth-16x9.mp4 (33 s, 991 frames, 1920x1080). Deployed archive Worker ca910140, migration 0003 applied remotely, May days + month uploaded (live files byte-identical). Uploader fix: one gap row per start time (both satellites short on a day collided on the registry key; the import rolled back whole, then re-ran clean).
- 2026 hail and wind reports (H4): the 404 on 2026 fixed and pushed (0377f2e); then preliminary months through the hail plugin (Hail Spectrum's storm-events D1, read only: NCEI through July, SPC after). Checks: plugin 16/16, test-animation 41/41, test-all 23/23, e2e animation 45/45 (2026: 7,448 hail >= 1 in, 19,123 wind >= 50 kt Jan-Nov, equal to the month files); bundle 4,195/4,260 KB. Plugin deploy and push pending approval.
