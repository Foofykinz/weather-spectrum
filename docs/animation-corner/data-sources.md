# Animation Corner — data sources and integrity

Verified 2026-12-23 against official pages (URLs in the research notes copied below).

## GOES GLM lightning (new archive)
- Source: NOAA GOES-R GLM L2 LCFA, NOAA Open Data Dissemination on AWS (`noaa-goes16/18/19`),
  anonymous access; NODD terms: open use, attribution requested, no implied NOAA endorsement, do
  not present modified data as original. <https://registry.opendata.aws/noaa-goes/>
- Eras used (`scripts/animation/lib/glm-extract.mjs`): East G16 2017-12-18 to 2025-04-06, **G19 from
  2025-04-07** (NESDIS announcement); West G17 2019-02-12 to 2023-01-03, **G18 from 2023-01-04**
  (NESDIS). The AWS registry page shows older planned dates (Apr 4 2025, Jan 10 2023): NESDIS wins.
- Product: 20 s files. Event = one pixel in a 2 ms frame; group = adjacent events in a frame;
  **flash** = groups within 330 ms and 16.5 km. We count **flashes only** with
  `flash_quality_flag == 0` (1/3/5 are degraded), binned by the time of the flash's first event.
- Overlap: East supplies flashes east of 110°W, West west of it (as the live glm-worker), so no
  flash is counted twice.
- Limits stated on screen and in the closing note: GLM sees total lightning (in-cloud and
  cloud-to-ground) and cannot tell them apart; flash detection efficiency is 70-90% (NESDIS; GOES-19
  validated ~92% averaged, lower over CONUS land and in severe/hail storms); counts are **not
  comparable with ground-based networks** (the reference video used Earth Networks data).
  Artifacts (sun glint at sunrise/sunset, solar intrusion, blooming) are not removed beyond NOAA's
  quality flag.
- Missing data: every 10-minute bin records, per satellite, files present vs expected (30). A day
  with any missing file is `complete: false`; missing periods are listed in the registry
  (`coverage_gaps`) and on screen ("Satellite data missing for about N hours: not counted"). A day
  not in the archive is a gap, never zero.
- Units: flashes per 5 km × 5 km equal-area cell (25 km²), Lambert azimuthal equal-area on WGS84
  (Snyder; lat0 45°, lon0 −100°). Cell area is exact (tested against the ellipsoidal area of
  1°×1° boxes). Map zoom never changes the measurement; glow and blur are a separate cosmetic pass.
- Sample archived: 2025-05-15..21 (G19 + G18): 3.81 M quality flashes over the grid domain,
  2.66 M over the Lower 48; 8,635-8,640 of 8,640 files per day.

## Hail: MRMS MESH (existing Hail Spectrum archive, read-only)
- Source: Hail Spectrum's daily MESH maxima `hail-spectrum-hail-swaths/hail-swaths/mesh-daily/v1/{date}.bin`
  (+ `.json` sidecar: hours available/missing), 3500×7000 at 0.01°, convective day 12Z-12Z,
  zlib Int16 bands (mm×10, CRC-checked). In production the hail plugin (`weather-spectrum-hail`) reads it
  in place per request; locally `mesh-derive.mjs` uses `wrangler r2 object get --remote`. Same code (`meshDay.js`).
- Derived here (not a competing database): `hail/mesh/v1/days/...`: per 5 km cell the day's max
  MESH, and the area (km², exact from the 0.01° cells) at ≥1 in and ≥2 in. 8-21 KB/day.
- Measures and their honesty: "largest radar-estimated hail at each place"; "area under estimated
  hail ≥1 in" is a **lower bound of the union** (each cell's largest single-day area), stated as
  "at least" — overlapping days are never summed; repeat impacts = cells with ≥2 days over the
  threshold. Everything is labeled **radar-estimated** (not ground reports).
- Not used yet: counties impacted.
- Coverage: the MESH daily tile archive begins around 2020-10-14 (EFC era); legacy MESH polygons
  cover 2019-09..2020-10-13 and are not daily fields. Probed 2026-12-23: daily fields exist 2020-10-14 → today,
  all served through the plugin. A local sample (2025-03-01..06-30) stays in Weather Spectrum's bucket (owner's choice).
- Known in the source: rare single-cell spikes (e.g. 9.87 in on 2026-07-08). Shown as is, labeled radar-estimated.

## Hail: distinct storm swaths (existing Hail Spectrum table, read-only)
Verified 2026-12-23 against the live D1 (`hail-spectrum-storm-notifications.hail_swaths`, SELECT only):
- 1,027,466 NCEI Event Footprint Catalog swaths, 2020-10-14 → 2026-09-13 (+ 327 from an older clustering
  run, 2021-09 → 2022-12, and 3,594 MESH-derived swaths 2019-08-20 → 2020-05-03, not used). Each row is
  one storm's swath on one convective day: EFC footprint pieces joined by Hail Spectrum's
  spatiotemporal-graph-v1 clustering. Consecutive radar observations are one swath, not many; a storm
  crossing 12Z is a swath on each day.
- `max_hail_in` is the upper edge of the largest EFC size class (0.99, 1.49, 1.99, 2.49, 2.99, 3.99);
  **10 marks the open-ended "4 in or larger" class** — a class, never a 10-inch stone.
- Typical May day: 600–1,200 swaths, ~100 of the 1-inch class or larger.
- `scripts/animation/efc-events.mjs` exports a day as `hail/events/v1/days/…/<date>.json` (centroid,
  class lower edge, start/end minutes from 12Z): ~20 KB/day, ~2 s/day. Mar–Jun 2025 exported (2.6 MB).
- The hail swath animation counts swaths of the 1-inch class or larger whose **centroid** is in the area
  ("storm swaths"), running per day; shown only when every day so far has its file (else not shown,
  never a partial total). Many swaths on a day can be outside the Lower 48 (Mexico, Gulf, Atlantic).

## Storm records (in the repo)
`public/data/stats/ev/{tornado|hail|wind}/<year>.json` (SPC/NCEI). Dates are CST. Tornado tracks
are recorded start-end points joined by a straight line (labeled; real paths curve). F-scale before
Feb 2007, EF after (`isEF`); unknown ratings are their own category. Cross-state tornadoes count
once if any per-state segment is in the chosen states (the statistics' rule); outside parts are
drawn dimmed. Reports are reports, not storms (labeled), placed on their day (no time of day).
Wind maxima use measured gusts only.

## Preliminary hail and wind reports (years after SPC's final files; Hail Spectrum, read-only)
Studio's final files end with SPC's latest release (2025). Later years come from Hail Spectrum's
storm-events D1 (`hail-spectrum-storm-events`), read in place by the hail plugin, a month at a time
(`/v1/hail/reports/v1/{hail|wind}/YYYY/YYYY-MM.json`, `src/studio/animation/archive/reportMonth.js`):
- NOAA NCEI Storm Events ('Hail', 'Thunderstorm Wind') through `ncei_years.covered_through`
  (2026: through July, imported 2026-11-19); SPC's preliminary daily reports after (Hail Spectrum
  collects them from 2026-07-04). The layers meet at one instant (midnight CST starting the first
  month NCEI hasn't covered), so a report counts once. Local storm reports are never used.
- Rows in Studio's shapes, CST dates; NCEI states from state FIPS; SPC mph converted to kt; an
  unknown speed is null. SPC's preliminary wind reports don't say measured or estimated: drawn as
  rings, and the words say "estimated or not stated".
- Labeled preliminary (kicker and credit); never mixed with final years in one animation; the
  month under way ends at yesterday (CST); an unknown month is named, never shown as none.
- Verified 2026-12-23: May 2025 via the NCEI path 2,835 hail / 3,890 wind vs SPC's final file
  2,832 / 3,883; October 2026 via SPC 155 / 316, equal to SPC's own daily files. Reading all of 2026
  read ~150 k rows in 24 queries (largest month ~23 k rows).
- Tornadoes after 2025 stay as before (stats' own NWS DAT path; not in Animation Corner).
