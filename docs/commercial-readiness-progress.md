# Studio: commercial readiness (progress)

How to resume: read this file, then docs/commercial-readiness-plan.md. The SPC source files for the independent checks are downloaded from https://www.spc.noaa.gov/wcm/data/ (`1950-2025_all_tornadoes.csv`, `1955-2025_hail.csv.zip`, `1955-2025_wind.csv.zip`, unzipped into one folder); pass that folder to `node scripts/test-stats.mjs <folder>`.

## Baseline (December 3, 2026, commit 62229e0)

- Unit tests: test-stats 43/43 (with the SPC files), test-composition 76/76, test-studio 11/11, test-forecast 37/37.
- Production build: succeeds in 23 s. Largest client chunks: Studio 737.6 KB (249.1 KB gzipped, over Vite's 500 KB warning), index 444.6 KB, maplibre worker 520.5 KB, leaflet 150.0 KB. `dist` 94 MB, of which statistics records 42 MB.
- Browser suites (from docs/studio-stats-report.md, last full run at 62229e0): forecast-m1..m6, forecast-seo, composition-a..f, studio-audit, studio-tour, inline-text, stats-studio, stats-events all passing; render parity 0.000%.
- Uncommitted at the start: `docs/design-canvas-plan.md` (the user's; untouched).

## Status

| Milestone | State |
|---|---|
| 1. Statistical correctness | Done December 3, 2026 |
| 2. Reliability and security | Not started |
| 3. Shared Spectrum data | Not started |
| 4. Accounts and cloud projects | Not started |
| 5. Subscriptions and entitlements | Not started |
| 6. Release engineering | Not started |

## Findings

| # | Finding | Verdict | Fix | Test |
|---|---|---|---|---|
| 1 | Average comparisons over a continuous range filtered by month | **Confirmed, severe.** April 25-28, 2011 against 1991-2020 gave 179.9 instead of 35.4 (whole Aprils in the middle years), labeled "for the same dates". A leap-day end date failed outright; a period across a new year was refused. | Comparisons now add up exact date windows, one per year (`_windows` in query.js); February 29 only in leap years; across one new year allowed; years outside the records left out and named; the divisor is the years actually used; each year against an average refused | test-stats "review 1" (5) + SPC check against the raw csv |
| 2 | F-only / EF-only ignored by counts | **Confirmed.** 2000-2010 EF-only counted 14,081 (all) instead of 5,279. Also totals, rankings, deaths, path length, yearly averages. Maxima and distributions were right. | The scale choice keeps only the dates rated on that scale (by month: the switch is February 1), for every measure; yearly averages divide by the years left; said in Source and method | "review 2" + SPC check |
| 3 | "Highest measured gust" included measured sustained winds | **Confirmed.** New York 2017 showed 88 kt (101 mph, sustained) as its highest measured gust; the highest measured gust was 70 kt. "Any" was also called a gust while including sustained winds. Wind counts could not be limited by type at all. | Wind maxima kept per measurement type in the summary (format 2); `windTypes` filter for every wind statistic; names follow the types; inspector "Measured as"; event layers' "measured gusts" are MG only; old saved "measured" means measured gusts | "review 3", "review 5" (layers) + SPC check (NY 2017, TX) |
| 4 | Summary maxima below the requested minimum | **Confirmed.** A 2010 map of hail "4 inches or larger" by state showed a value below 4 inches for 35 states (Iowa 3.5 in., ...); an EF-only EF4+ map by state showed a weaker rating for 35 states (counted with the code at 62229e0). | A maximum under a minimum it doesn't meet is "none" (status zero); map legend says "None this large/strong/fast" under a limit | "review 4" + SPC check (every state, 2010) |
| 5 | Map and statistics apply a state's rating limit differently | **Confirmed**, and wider: maps used the whole-track rating, statistics the segment. Also found: national totals under a rating limit used state segments, so a two-state EF3 counted as "EF2 or weaker" and path length/deaths took only qualifying segments (2011: 1,624 vs 1,620 "EF2 or weaker"); unrated tornadoes and unsized reports were let through upper limits. | One rule by place (overall rating nationally; segment in a state; highest within an area), in the engine and the event layers, stated in Source and method and the layer's credit | "review 5" + SPC check (2011) |
| 6 | Files not checked against the dataset version | **Confirmed.** Files carried `v` but nothing read it; files were fetched at fixed addresses. | Versioned addresses, `v` checked on every file, index re-read and one recompute after a mid-session update, "being updated" error otherwise; summary format in the file name and index | "review 6" (store with mixed versions) |
| — | Existing SPC test "highest measured gust (MG and MS)" encoded the same wrong assumption as the code | Confirmed (a shared-logic test) | Rewritten from the csv with MG only | — |

### Missing data audit (Milestone 1)

- Kept as before (correct): zero vs unknown vs no data statuses; counties with no records drawn as zero inside the records' coverage; dates before or after the records clipped and said; dates wholly outside refused; unrated tornadoes their own class; percent change from zero refused.
- Fixed: maxima under a minimum (above); unknown values passing upper limits (above); comparisons silently averaging part-coverage (above); "No reports" legend under a limit; yearly averages over part-years now say each year touched counts as a whole year.
- Considered and left: a width-definition change around 1995 is sometimes cited, but SPC's field description (checked) doesn't state it, so no note was added.

### Milestone 1 tests

- test-stats 58/58 with the SPC files (was 43; 16 new, 1 rewritten). The SPC checks compute their expected values from the raw csv files only, not from Studio's aggregation code: same-dates average (April 25-28, 2011 vs 1991-2020), EF-only and F-only counts 2000-2010, highest measured gust (TX 2006-2025, NY 2017, MS separately), hail of 4 in. or larger by state 2010, national (E)F2-or-weaker 2011. **Executed** against `1950-2025_all_tornadoes.csv`, `1955-2025_hail.csv`, `1955-2025_wind.csv` downloaded from SPC on December 3, 2026.
- Data rebuilt from those files: record counts identical (73,458 / 413,661 / 560,779); year files and outlines byte-identical; tornado and hail summaries identical apart from the new `format` field; wind summary 1.31 MB to 1.45 MB.
- test-composition 76/76, test-studio 11/11, test-forecast 37/37.
- Browser: stats-studio 35/35, stats-events 17/17.
- Render parity against 62229e0 (reference captured this session from a worktree of that commit): 48 frames, largest difference 0.000%.

## Decisions made without the owner

- Old saved queries with "measured" wind maxima now return measured gusts only (what they were labeled); kept values unchanged. One known value changes (New York 2017).
- Average comparisons use the years the dates start in; a period must be shorter than a year; February 29 counts only in leap years.
- Rating limits by place (overall nationally, segment in a state, highest within an area).
- Versioning by checked versions and versioned addresses, one version deployed at a time (no side-by-side copies of the 42 MB of records).

## Next step

Milestone 2: admin sign-in, radar worker resilience, upstream timeouts, backups, dependency audit, Studio.jsx extractions, memory.
