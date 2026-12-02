# Studio statistics: progress

How to resume: read this, then docs/studio-stats-plan.md (milestones, decisions) and docs/studio-stats.md (data and methods). Nothing here is pushed.

The SPC csv files used to build `public/data/stats/` were downloaded to the session scratchpad; to rebuild, download `1950-2025_all_tornadoes.csv`, `1955-2025_hail.csv.zip`, `1955-2025_wind.csv.zip` from https://www.spc.noaa.gov/wcm/data/, unzip, and run `node scripts/build-stats.mjs <folder>`. `node scripts/test-stats.mjs <folder>` checks against them.

## Status

| Milestone | State |
|---|---|
| 1. Data and engine | Done December 2, 2026 |
| 2. Drawing | Done December 2, 2026 |
| 3. Studio | not started |
| 4. Event layers | not started |
| 5. Starting compositions | not started |
| 6. Current year | not started |
| 7. Quality | not started |

## Milestone 1

- `scripts/build-stats.mjs`, `public/data/stats/` (index, records per year, summaries, outlines).
- `src/studio/stats/agg.js` (mergeable aggregates, shared by the build and the browser), `catalog.js` (hazards, measures, groups, classes, units, wording), `query.js` (engine), `store.js` (loading with bounded caches, results cached by query).
- Tests: `node scripts/test-stats.mjs <spc folder>`: 24/24 (13 on hand-made records, 10 against SPC's own files, 1 memory). Every state-year tornado count 1950-2025 checked against SPC's state rule: 74,141 of 74,146 agree (the 5 others explained in docs/studio-stats.md).

## Milestone 2

- `src/studio/stats/chartmath.js` (ticks, map classes: quantile, equal, natural breaks; ramps light and dark; contrast), `themes.js` (six presets: Modern broadcast, Editorial infographic, Dark cinematic, Scientific and analytical, Bold social media, Clean minimalist), `geo.js` (Albers equal-area with Alaska, Hawaii and Puerto Rico insets, label points, small northeast states in a column with leader lines), `draw.js` (chart, statistical map, map legend and data cards on a canvas; `env.reveal` 0..1 animates bars growing, lines drawing and numbers counting).
- Query additions: split by class (stacked bars), wording of F, EF or (E)F by the period.
- `node scripts/e2e/stats-examples.mjs <out dir> [filter]` (dev server on 5199) renders 21 examples from the real records in all presets; reviewed at full size and phone size.
- Tests: 30/30 (drawing math, map classes and statuses, charts that refuse misleading forms, projection).

## Next step

Milestone 3: Studio integration (element types chart, statmap, stat; the map legend bound to a map; render.js path; Library "Statistics"; inspector data and style; live and pinned; Data sources credit; export checks).
