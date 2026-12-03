# Studio statistics: progress

How to resume: read this, then docs/studio-stats-plan.md (milestones, decisions) and docs/studio-stats.md (data and methods). Nothing here is pushed.

The SPC csv files used to build `public/data/stats/` were downloaded to the session scratchpad; to rebuild, download `1950-2025_all_tornadoes.csv`, `1955-2025_hail.csv.zip`, `1955-2025_wind.csv.zip` from https://www.spc.noaa.gov/wcm/data/, unzip, and run `node scripts/build-stats.mjs <folder>`. `node scripts/test-stats.mjs <folder>` checks against them.

## Status

| Milestone | State |
|---|---|
| 1. Data and engine | Done December 2, 2026 |
| 2. Drawing | Done December 2, 2026 |
| 3. Studio | Done December 3, 2026 |
| 4. Event layers | Done December 3, 2026 |
| 5. Starting compositions | Done December 3, 2026 |
| 6. Current year | Not built (source can't give complete counts); integration written down December 3, 2026 |
| 7. Quality | Done December 3, 2026 |

## Milestone 1

- `scripts/build-stats.mjs`, `public/data/stats/` (index, records per year, summaries, outlines).
- `src/studio/stats/agg.js` (mergeable aggregates, shared by the build and the browser), `catalog.js` (hazards, measures, groups, classes, units, wording), `query.js` (engine), `store.js` (loading with bounded caches, results cached by query).
- Tests: `node scripts/test-stats.mjs <spc folder>`: 24/24 (13 on hand-made records, 10 against SPC's own files, 1 memory). Every state-year tornado count 1950-2025 checked against SPC's state rule: 74,141 of 74,146 agree (the 5 others explained in docs/studio-stats.md).

## Milestone 2

- `src/studio/stats/chartmath.js` (ticks, map classes: quantile, equal, natural breaks; ramps light and dark; contrast), `themes.js` (six presets: Modern broadcast, Editorial infographic, Dark cinematic, Scientific and analytical, Bold social media, Clean minimalist), `geo.js` (Albers equal-area with Alaska, Hawaii and Puerto Rico insets, label points, small northeast states in a column with leader lines), `draw.js` (chart, statistical map, map legend and data cards on a canvas; `env.reveal` 0..1 animates bars growing, lines drawing and numbers counting).
- Query additions: split by class (stacked bars), wording of F, EF or (E)F by the period.
- `node scripts/e2e/stats-examples.mjs <out dir> [filter]` (dev server on 5199) renders 21 examples from the real records in all presets; reviewed at full size and phone size.
- Tests: 30/30 (drawing math, map classes and statuses, charts that refuse misleading forms, projection).

## Milestone 3 (with the templates of milestone 5)

- Element types `chart`, `statmap`, `stat` (`src/studio/stats/defaults.js`, `elements.js`); a statistics map's legend is a protected legend bound to it (`source: {map, stat: true}`): required, deleted with it, copied and duplicated with it.
- Rendering through render.js (`drawStatElement`, `drawStatLegend`); entrance "Draw in" (`pose.reveal`).
- Library group "Statistics": 14 pieces with thumbnails drawn from the real records.
- Inspector (`src/components/studio/composition/StatsSection.jsx`): the data explorer (what, measure, grouping, period, place, ratings and sizes, compare, order), provenance, Live or "Keep these" (pinned values with version and date, drawn without the records), chart and map form, words, design preset (one element or the whole piece), legend.
- Data sources credit worded from the elements (final or kept values, versions); "Before saving" lists loading, refused forms and failed loads with "Try again".
- Brand kit font and accent apply to statistics elements.
- Ten templates (`src/studio/stats/templates.js`, Graphics > Statistics): strongest tornado and largest hail in each state, tornadoes by month, this year vs last, most active states, annual summary, how strong, state profile, event recap, blank. Each shape has its own layout (variants), settings: preset, year, state, event dates.
- Reviewed at full size in all four shapes and three presets (`node scripts/e2e/stats-templates.mjs <out> [filter] [shapes] [preset]`); fixes from the review: donut drawn as ring segments, unrated tornadoes in one gray slice and an ordered scale never folded into "Other", comparison card fits short boxes, chart ticks follow the plot height, record ties worded "including".
- Tests: test-stats 29/29, test-composition 76/76, `node scripts/e2e/stats-studio.mjs <out>` 35/35.

## Milestone 4

- `src/studio/stats/events.js`: storm records on map panels (tornado tracks as straight start-to-end lines by rating, hail and wind reports as dots by size or speed), filtered by dates, state, minimum and measured gusts; limits of 30 years (tornadoes) and 5 years (reports).
- Drawn as the map's own paint layers (under its labels, cached per view); keys stacked in the panel's upper left with count, scope and what a mark is; the panel's credit gives the scope and the records' source and update date; "Before saving" lists layers still loading or refused.
- Inspector (`src/components/studio/composition/EventLayers.jsx`): add, change, remove, key, opacity, "Try again".
- Fixed on the way: a map panel's official products were removed, pinned and faded by their place among products, not among all the panel's layers (wrong layer once a panel also had a forecast or storm records); three browser tests matched the "Custom forecasts" tab by its whole text, which the phone layout changed (composition-c, forecast-m2, forecast-seo).
- Tests: test-stats 32/32 (filters, refusals, wording, and the map's counts against the summaries for real dates), `node scripts/e2e/stats-events.mjs <out>` 15/15, stats-studio 35/35, composition-c 39/39, composition-f 25/25, test-composition 76/76.
- Not done (decided): warning outlines as a layer. The warnings archive Studio already uses can draw them, but county-based warnings before 2008 have no polygons; left for later rather than drawn wrongly.

## Milestone 5 (rest)

- Tour: the history card also names Graphics > Statistics (still seven cards; studio-tour 27/27, phone included).
- Docs: "Using statistics in Studio" and "Storm records on maps" in docs/studio-stats.md; a Statistics section, limits and tests in docs/studio-composition.md (its "charts are not built" limitation corrected).

## Milestone 6

Not built. The storm-report source Studio already uses stops at 10,000 reports without saying so and can't be filtered by type; the CSV service's filters return nothing and its counts differ. Counts from it would be silently wrong. What a correct version needs is in docs/studio-stats-plan.md ("Current year").

## Milestone 7

- Full regression, render parity against d4cc09a (0.000%), build, performance and memory, visual review: results in docs/studio-stats-report.md.
- Fixed from it: leaving a statistics template left its layout over the next template (an existing graphic couldn't be saved, and a forecast drag slowed to 140 ms). The layout's ids are kept in `statsTemplate.ids` and go when the template is left; your own elements stay.

## Next step

All milestones are done or decided; the final report is docs/studio-stats-report.md. Open: the current year's preliminary data and warning layers (docs/studio-stats-plan.md), needing your decision.
