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
