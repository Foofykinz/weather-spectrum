# Studio statistics: plan

Historical statistics and data graphics inside Studio's composition editor: statistical maps, charts, data cards, event layers on map panels, and starting compositions. An extension of the composition architecture (docs/studio-composition.md), not a new editor. Progress: docs/studio-stats-progress.md. Methods and sources: docs/studio-stats.md.

## What the data supports (surveyed December 2, 2026)

| Data | Source | Years | Detail | State | County | Status |
|---|---|---|---|---|---|---|
| Tornadoes | SPC Severe Weather Database (`1950-2025_all_tornadoes.csv`) | 1950-2025 | one record per tornado; per-state segments; up to 4 county FIPS per segment plus continuation records; rating, deaths, injuries, length, width, start and end points | yes (segments) | yes (FIPS) | final |
| Hail reports | SPC (`1955-2025_hail.csv`) | 1955-2025 | one record per report; size in inches; one county | yes | yes | final |
| Damaging wind reports | SPC (`1955-2025_wind.csv`) | 1955-2025 | one record per report; knots; measured or estimated from 2006; one county | yes | yes | final |
| 2026 storm reports | IEM archive of NWS Local Storm Reports (runtime, by month) | 2026 | reports, not events; duplicates common | yes | yes (UGC) | preliminary |
| 2026 tornado surveys | NWS Damage Assessment Toolkit (runtime) | 2026 | surveyed tornadoes with EF rating; incomplete | by start point | no | preliminary |
| Tornado warnings | IEM archive of NWS warnings (runtime, by year, already used by Studio) | 2002- | each warning as issued; counties (UGC) | yes (UGC) | yes (UGC) | as issued |

Not available and not offered: hail and wind "events" (only reports exist), surveyed tornado paths before the Damage Assessment Toolkit (the SPC record has start and end points only: drawn as straight lines and labeled so), damage dollars (inconsistent categories before 1996: left out), severe thunderstorm warnings (could use the same archive; left for later).

## Milestones

1. **Data and engine.** `scripts/build-stats.mjs` builds `public/data/stats/` from the SPC files: per-year event files, a per-year x state x month summary (the "cube") built by the same aggregation code the browser runs, map outlines (states with Alaska, Hawaii and Puerto Rico; counties by FIPS). `src/studio/stats/`: catalog of hazards and measures (only what the data supports), mergeable aggregates, the query engine (state, county, month, year, rating and size groupings; comparisons; year to date), loaders with bounded caches. Tested in Node against independent counts from the raw CSV.
2. **Drawing.** Chart, statistical map and data card elements drawn by the composition renderer; six design presets; animation (bars grow, lines draw on).
3. **Studio.** Element types in the document, library ("Statistics"), inspector (data and style), live and pinned values, provenance on every element and the required Data sources credit, export checks (loading or unavailable data blocks saving).
4. **Event layers.** Tornado tracks, hail and wind reports, warning outlines on map panels, with legends that say what is a report, a straight line or a survey.
5. **Starting compositions.** Ten statistics templates; tour and documentation.
6. **Current year.** Preliminary 2026 data from storm reports and damage surveys, labeled as preliminary, with year-to-date comparisons.
7. **Quality.** Visual QA of exports at full size and phone size, performance and memory, full regression, render parity, production build.

## Decisions (made without the user's guidance; listed in the final report)

- Ratings: F-scale before February 1, 2007 and EF-scale after. Distributions keep F and EF apart. "Strongest" over a range that spans 2007 is shown as (E)F with a note, or limited to one scale (inspector choice). Unknown ratings (-9) are their own category (EFU or FU); SPC's estimated ratings for 1953-1982 (`fc = 1`) are counted and flagged.
- State totals count a tornado once in every state it touched (SPC's own rule: per-state segments), so state totals add up to more than the national total; national and multi-state region totals count each tornado once, from whole tracks.
- Wind speeds are stored in knots as SPC records them and shown in mph by default; "highest measured gust" uses measured gusts only.
- Hail of every recorded size is counted (sizes under 1 inch were severe before 2010); a size filter is offered.
- Exact duplicate reports (same date, time, place, state and size or speed) are removed; how many is stated in the dataset notes.
