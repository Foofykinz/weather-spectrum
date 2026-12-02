# Studio statistics: progress

How to resume: read this, then docs/studio-stats-plan.md (milestones, decisions) and docs/studio-stats.md (data and methods). Nothing here is pushed.

The SPC csv files used to build `public/data/stats/` were downloaded to the session scratchpad; to rebuild, download `1950-2025_all_tornadoes.csv`, `1955-2025_hail.csv.zip`, `1955-2025_wind.csv.zip` from https://www.spc.noaa.gov/wcm/data/, unzip, and run `node scripts/build-stats.mjs <folder>`. `node scripts/test-stats.mjs <folder>` checks against them.

## Status

| Milestone | State |
|---|---|
| 1. Data and engine | Done December 2, 2026 |
| 2. Drawing | not started |
| 3. Studio | not started |
| 4. Event layers | not started |
| 5. Starting compositions | not started |
| 6. Current year | not started |
| 7. Quality | not started |

## Milestone 1

- `scripts/build-stats.mjs`, `public/data/stats/` (index, records per year, summaries, outlines).
- `src/studio/stats/agg.js` (mergeable aggregates, shared by the build and the browser), `catalog.js` (hazards, measures, groups, classes, units, wording), `query.js` (engine), `store.js` (loading with bounded caches, results cached by query).
- Tests: `node scripts/test-stats.mjs <spc folder>`: 24/24 (13 on hand-made records, 10 against SPC's own files, 1 memory). Every state-year tornado count 1950-2025 checked against SPC's state rule: 74,141 of 74,146 agree (the 5 others explained in docs/studio-stats.md).

## Next step

Milestone 2: drawing (chart, statistical map, data cards) and design presets.
