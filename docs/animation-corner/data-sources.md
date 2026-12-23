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
  zlib Int16 bands (mm×10, CRC-checked). Read with `wrangler r2 object get --remote` only.
- Derived here (not a competing database): `hail/mesh/v1/days/...`: per 5 km cell the day's max
  MESH, and the area (km², exact from the 0.01° cells) at ≥1 in and ≥2 in. 8-21 KB/day.
- Measures and their honesty: "largest radar-estimated hail at each place"; "area under estimated
  hail ≥1 in" is a **lower bound of the union** (each cell's largest single-day area), stated as
  "at least" — overlapping days are never summed; repeat impacts = cells with ≥2 days over the
  threshold. Everything is labeled **radar-estimated** (not ground reports).
- Not used yet (needs more work): Hail Spectrum's EFC storm polygons/clustering (`hail_swaths`,
  1,031,387 rows) for "distinct hail events"; counties impacted.
- Coverage: the MESH daily tile archive begins around 2020-10-14 (EFC era); legacy MESH polygons
  cover 2019-09..2020-10-13 and are not daily fields. Derived here: 2025-03-01..06-30.

## Storm records (in the repo)
`public/data/stats/ev/{tornado|hail|wind}/<year>.json` (SPC/NCEI). Dates are CST. Tornado tracks
are recorded start-end points joined by a straight line (labeled; real paths curve). F-scale before
Feb 2007, EF after (`isEF`); unknown ratings are their own category. Cross-state tornadoes count
once if any per-state segment is in the chosen states (the statistics' rule); outside parts are
drawn dimmed. Reports are reports, not storms (labeled), placed on their day (no time of day).
Wind maxima use measured gusts only.
