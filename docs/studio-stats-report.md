# Studio statistics: final report (December 3, 2026)

Historical statistics and data graphics in Studio, built as part of the existing composition editor. Everything is in local commits on `main` (371d416 to the last "Studio statistics" commit). Nothing was pushed or deployed, and no service, subscription or infrastructure was added. Details: docs/studio-stats.md (data, methods, limits, how to use it), docs/studio-stats-plan.md (plan, decisions), docs/studio-stats-progress.md (milestone by milestone), docs/studio-composition.md (architecture).

## What was built

| Milestone | Result |
|---|---|
| 1. Data and engine | SPC's final records (tornadoes 1950-2025, hail and wind 1955-2025, updated 2026-04-24) built into summaries plus per-year record files (`public/data/stats`, 42 MB, fetched only when a statistic asks). A query engine for counts, strongest or largest, averages, per-year rates, comparisons, rankings, by state, county, month or class. 74,141 of 74,146 state-year tornado counts agree with SPC's own state rule; the 5 others are explained. |
| 2. Drawing | Charts (columns, bars, line, area, stacked, pie, donut, histogram, scatter, year over year), statistics maps by state and county (natural, quantile or equal classes; Alaska, Hawaii and Puerto Rico insets), legends and data cards (number, comparison, record, ranking, table, breakdown). Six design presets: Modern broadcast, Editorial infographic, Dark cinematic, Scientific and analytical, Bold social media, Clean minimalist. |
| 3. Studio | Element types chart, statistics map and data card, with selection, undo, copy, duplicate, saved projects, designs, brand kits, the four shapes, exports and video ("Draw in" entrance). The data explorer and "Source and method" in the inspector; live or kept values; a required, bound map legend; a Data sources credit; checks before saving. Fourteen library pieces. |
| 4. Event layers | Tornado tracks and hail and wind reports on any map panel, with keys and credits that say what a mark is ("straight lines from start to end point, not surveyed paths"; "one dot per report") and the scope shown. |
| 5. Starting compositions | Ten templates (strongest tornado and largest hail in each state, tornadoes by month, this year vs last year, most active states, annual summary, how strong, state profile, event recap, blank), each laid out for every shape; tour and documentation. |
| 6. Current year | **Not built.** See below. |
| 7. Quality | Full regression, render parity, production build, performance and memory: below. |

## Not built, and why

- **The current year's preliminary data.** The storm-report source Studio already uses stops at 10,000 reports without saying so and can't be filtered by type; its CSV service returned nothing for type filters and different counts for the same day. Counts built on it would be silently wrong. What a correct version needs (a scheduled or build-time job, a `preliminary` status, like-with-like year-to-date comparisons, surveyed tornadoes from the Damage Assessment Toolkit shown separately) is in docs/studio-stats-plan.md. It adds a scheduled job or server work, so it's your decision.
- **Warning outlines as an event layer and tornado warning counts.** Warnings before October 2007 are by county with no outlines; left for later rather than drawn wrongly.

## Decisions made without your guidance

- F-scale before February 1, 2007 and EF after; a span across both is "(E)F". Unknown ratings are their own class, never folded into others.
- A tornado counts in every state it touched (SPC's rule), so state totals add up to more than the national total, and pies of tornadoes by state are refused.
- Wind in mph (stored as SPC's knots); "highest measured gust" uses measured gusts only. Hail of every recorded size counts. Exact duplicate reports are removed (counted in the notes).
- Charts refuse misleading forms (a pie of a maximum, of years, of tornadoes by state) and say what to use instead.
- Leaving a statistics template takes its layout away (it is that template's content); elements you added stay, and undo brings the layout back.

## Problems found and fixed outside the statistics work

- A map panel's official products were removed, pinned and faded by their place among products rather than among all the panel's layers, so the wrong layer changed once a panel also had a forecast or other layers.
- Three browser tests (composition-c, forecast-m2, forecast-seo) matched the "Custom forecasts" tab by its whole text, which the phone layout (f2db214) changed.

## Tests and checks (final run)

- Unit: test-stats 33/33, test-composition 76/76.
- Browser, all passing: forecast-m1 26, m2 21, m3 38, m4 20, m5 13, m6 38, forecast-seo 14, composition-a 20, b 31, c 39, d 95, e 24, f 25, studio-audit 15, studio-tour 27, inline-text 18, stats-studio 35, stats-events 17.
- Render parity against the code before statistics reached Studio (d4cc09a): 48 renders, six pieces in every shape, largest difference 0.000% of pixels.
- forecast-m6 first failed twice in the full run (an existing graphic couldn't be saved; dragging a forecast point took 140 ms). Both came from one bug in this work: leaving a statistics template left its layout over the next template. Fixed (above); after the fix 38/38 and 68 ms (the code before this work: 62-64 ms).
- `npm run build`: succeeds. The Studio chunk is 737 KB (249 KB gzipped) and still triggers Vite's existing chunk-size warning.
- Performance (headless Chrome, dev server): a statistics template is ready 0.12-0.4 s from a cold start including its records; a frame draws in 7-23 ms; the JS heap grows 34 MB across all ten templates (80 to 114 MB), within the store's limits (records 48 MB, least recently used first). Queries don't need a Web Worker.
- Visual review: every template in all four shapes in three presets at full size and at phone size, with fixes from it (donut ring, unrated slice, comparison card, axis ticks, record ties, map share in the state profile).

Not tested: Safari, Firefox and real phones (headless Chrome and its phone emulation only, as for the rest of Studio).
