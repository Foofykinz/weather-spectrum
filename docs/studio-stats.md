# Studio statistics: data, methods and limits

How Studio's historical statistics are computed, from which records, and what they can't tell you. Code: `src/studio/stats/`; data: `public/data/stats/` (built by `scripts/build-stats.mjs`); tests: `scripts/test-stats.mjs`.

## Using statistics in Studio

- **Start from a template**: Graphics > Statistics has ten (strongest tornado and largest hail in each state, tornadoes by month, this year vs last year, most active states, annual summary, how strong, state profile, event recap, and a blank one). Choose the design preset, year, state or event dates under the template; every shape has its own layout.
- **Add a piece**: Elements > Statistics adds a map by state or county, a chart (columns, bars, line, year over year, donut, histogram, ...) or a data card (a number, a comparison, a record, a ranking, a table, a breakdown). Each comes with what it needs: a map with its legend, and the piece with its Data sources credit.
- **Change what it shows**: select it; the Data section asks in plain words: which records, which measure, grouped how, for which dates and where, which ratings or sizes, and compared with what. Under it, Source and method says where the numbers come from and how they were counted.
- **Keep the numbers**: "Keep these" stores the values in the project, so a post stays as published even after the records are updated; the credit says when they were kept.
- **Look**: a design preset for one piece, or "Use on the whole piece" (background too, if you like). Colors, fonts and sizes stay yours to change; Apply my brand uses your kit's font and accent.
- **Storm records on a map**: select a map, then "Add storm records" under Map for tornado tracks or hail and wind reports for the dates you choose.
- **Before saving** lists anything still loading, a statistic that can't be shown (and why), or a chart form that would mislead (Studio suggests the right one).

## Sources

| Records | Source | Years | Status |
|---|---|---|---|
| Tornadoes | NOAA/NWS Storm Prediction Center Severe Weather Database, `1950-2025_all_tornadoes.csv` | 1950-2025 | final (SPC files dated April 24, 2026) |
| Hail reports | SPC, `1955-2025_hail.csv` | 1955-2025 | final |
| Damaging wind reports | SPC, `1955-2025_wind.csv` | 1955-2025 | final |
| State and county outlines | US Census Bureau cartographic boundaries, 1:10,000,000 (us-atlas 3.0.1) | | |

Dataset version: `spc-2025-2026-04-24` (in `index.json`; every statistic carries it). See "Versions" below for how a page never mixes files of two versions. SPC publishes a year's final records in the spring after; until then a year is preliminary (see "Current year").

Field definitions follow SPC's `SPC_severe_database_description.pdf`.

**Tornadoes from Tornado Spectrum's database.** Tornado Spectrum keeps the same SPC file in its tornado database (D1 `tornado-spectrum-db`; tornado-spectrum/docs/tornado-database-plan.md) and exports it in this format (tornado-spectrum/workers/tornado-data/scripts/export-studio.mjs). `TORNADO_EXPORT=<export folder> node scripts/build-stats.mjs <folder with the hail and wind csv files>` builds the tornado records from that export instead of the CSV: it refuses an export of another release or with a file that doesn't match its manifest's SHA-256, and `index.json` then names the database as the tornado source. Checked December 7, 2026 against the production database: the 76 exported year files were byte-identical to the ones built from the CSV, a full build with the export changed no file but `index.json` (its date and that source line), and test-stats passed 64 of 64. Without `TORNADO_EXPORT` the build reads the CSV as before.

## What's stored

- `ev/<hazard>/<year>.json`: every record of a year, compact rows (fields in `agg.js`). Tornadoes keep their per-state segments with each state's rating, length, width, deaths, injuries and counties.
- `cube-<hazard>.f2.json`: aggregates per year, state and month (the summary format, 2, is in the name), plus the nation, built by the same code (`agg.js`) the browser uses on the records. Most statistics come from it; the records are read only when a statistic needs them (counties, parts of months, size or speed limits between classes, a region of several states for tornadoes, leaving out estimated ratings).
- Sizes: records 39 MB in all (13 MB hail, 20 MB wind, 6 MB tornadoes; a year is 0.1 to 0.7 MB), summaries 1.0 to 1.5 MB each, outlines 0.5 MB. A browser loads only what a statistic asks for.

## Counting

**Tornadoes.** One tornado is one whole-track record (SPC `sg = 1`). Its per-state segments (`sg = 2`) say which states it touched; continuation records (`sg = -9`) add counties past the fourth. A one-state tornado's segment is its whole record.

- National and multi-state-region totals count each tornado once.
- **Rating limits** ("EF3 or stronger", "EF2 or weaker") depend on the place, and the Source and method says which applies: nationally, a tornado's overall (whole-track) rating, length, deaths and injuries; in one state (or by state or county), its segment in that state; in an area of several states, its highest segment rating within the area. Event layers on maps use the same rule (the tornado is drawn whole, colored by its overall rating). Unrated tornadoes never meet a rating limit.
- **F only or EF only** keeps only the dates rated on that scale (EF from February 1, 2007) for every measure: counts, rankings, totals, averages, maxima. A yearly average then divides by the years left (2007 counts as a year with its February to December).
- **State totals count a tornado in every state it touched** (SPC's own rule for state totals), so state totals add up to more than the national total. A state's rating, length, width, deaths and injuries for a tornado are those of its segment in that state.
- **County totals** count a tornado in every county its segment lists. Only counts and the highest rating are offered by county: lengths, deaths and injuries are recorded per state, not per county.
- Matching segments to their tornado: by year and number (the part before `-NN` in numbers from 2016 on), preferring the multi-state record and the same date when two tornadoes share a number (numbers since 2016 are start times, so two tornadoes starting the same minute share one). Checked against SPC's state rule (`sn = 1` records) for every state and year 1950-2025: 74,141 of 74,146 state counts agree; the 5 others are tornadoes that left a state and came back (SPC counts that state twice; Studio counts the tornado once there). Four records list a different number of states than they say; one segment and two continuation records have no matching tornado (left out).

**Hail and wind.** One record is one report. Exact duplicates (same date, time, state, place and size or speed, and for wind the measurement type) are removed: 820 hail and 1,309 wind reports. Reports are not storms: one storm can make many reports.

## Ratings

- F-scale before February 1, 2007; EF-scale from then on (by the tornado's date).
- Distributions keep F and EF classes apart (F3 and EF3 are separate bars), and a scale with no tornadoes in the period isn't shown (no false zero).
- "Strongest" across a period that spans the change is said as F or EF for the tornado that holds it; when F and EF tie it's (E)F. The inspector can limit it to one scale. The note "the two scales are not equivalent" goes with it.
- Unknown ratings (SPC `-9`, shown EFU or FU) are their own class: a state whose tornadoes are all unrated shows "Unrated only", never zero and never a guess.
- 1,863 tornadoes of 1953-1982 first entered as unknown were given estimated ratings by SPC from damage and path length (`fc = 1`). They're counted by default, flagged in the notes, and can be left out.

## Sizes and speeds

- Hail sizes in inches as recorded (cm on request). Hail of 3/4 inch was severe until 2010 and 1 inch since; Studio counts every recorded size and offers size limits (the note says so for earlier years).
- Wind speeds are recorded in knots and shown in mph by default (kt and km/h on request; 1 kt = 1.15078 mph). Many reports give no speed (damage only): they count as reports but never as a speed.
- **Measurement types** (SPC's `mt`, recorded from 2006 on) are kept apart: measured gust (`MG`), estimated gust (`EG`), measured sustained (`MS`), estimated sustained (`ES`), and no type recorded (every report before 2006). "Measured as" in the inspector limits any wind statistic to some of them. The highest speed defaults to **measured gusts only** and is named for what it counts ("Highest measured gust", "Highest measured sustained wind", "Highest reported wind speed" for every type). Before December 2026, "measured" also took in measured sustained winds while being called a gust (it changed one value: New York, 2017); saved projects asking for "measured" now get measured gusts, and kept values are unchanged.

## Statuses

Every value has one: a value; **zero** (no records: a real zero, drawn as "None" or 0); **unknown** (records, but none with a known rating, size or speed); **no data** (outside the records' years or map). Missing information is never drawn as zero.

## Comparisons

- **Previous period**: the same dates the period's length earlier. If that's before the records begin, there's no comparison (never a partial one). February 29 in a year without one becomes February 28, and the note says the period is a day shorter.
- **Average**: exactly the same dates in each year of the chosen range (April 25-28 of each year, never whole Aprils), added up and divided by the number of years used (for "strongest or largest", the record over those dates instead). The years are the years the dates start in, so a period may cross one new year (December to February: "the 2003/04-2007/08 average"); the period must be shorter than a year. February 29 counts only in leap years. Years outside the records are left out, never counted as zero, and the label and Source and method name the years used ("Uses 2 of the 5 years asked for"). Each year against an average is refused (choose one total).
- An average reaching across February 2007 with a rating limit or a "strongest" says that it mixes F and EF ratings.
- A change from zero has no percent ("can't be given"), never infinity or 0%.

## Versions

`index.json` names the dataset version and the summary format. The browser asks for every other file with the version in its address (`?v=<version>.<format>`), so no browser or CDN cache can return another version's copy, and checks the `v` inside each file against the index. A mismatch means the records were updated while the page was open: Studio reads the index again past every cache and, if it changed, drops what it held and computes again from the new version (once); otherwise the statistic says the records are being updated. A page built for another summary format is told to reload. Kept (pinned) values are stored in the project with their version and never recomputed. Older files aren't kept beside new ones: one version is deployed at a time, so storage doesn't grow with each update.

## Storm records on maps

A map panel can show the records themselves (inspector, Map, "Storm records on this map"; `src/studio/stats/events.js`):

- **Tornado tracks**: one line per tornado from its start point to its end point in the record, colored by its rating (F before February 1, 2007, EF after; "(E)F" when the dates span both), thicker for stronger; a tornado with no end point, or a very short one, is a dot. These are straight lines, not surveyed paths: the key and the map's credit say so. A state filter keeps tornadoes that touched the state (the state count rule).
- **Hail and wind reports**: one dot per report, colored by size or speed. Several reports can come from one storm: the key says so. Wind speeds are estimated for most reports unless "Measured gusts only" is chosen (measured gusts, `MG`; sustained winds are not gusts).
- A rating minimum with states chosen uses each tornado's rating in those states, as the statistics do; the credit says so.
- Up to 30 years of tornadoes or 5 years of reports at once; longer spans are refused with the reason (and the piece isn't saved until they're changed).
- The key names the count, the dates, the place and the smallest shown, and lists only the classes that can appear; the map's credit repeats the scope and names the records and their update date.
- Counts on the map match the statistics engine for the same dates, place and minimum (checked in scripts/test-stats.mjs against the summaries).

## Limits

- Records are what was reported and surveyed, not every event that happened. Reporting has grown with population, spotter networks and radar (most of the rise in weak-tornado and hail-report counts since the 1950s is reporting, not climate); maps of report counts show where people report as much as where storms happen.
- Tornado tracks in the record are a start and an end point: drawn as straight lines and labeled so, not as surveyed paths.
- County codes are those of the record; 151 tornado, 356 hail and 465 wind county codes aren't on the current county map (counties renamed or merged); they count in their state and are listed, not drawn.
- Times are Central Standard Time as SPC records them (37 tornado records have another or unknown time zone).
