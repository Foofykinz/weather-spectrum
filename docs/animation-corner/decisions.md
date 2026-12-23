# Animation Corner — decisions

| # | Decision | Why |
|---|---|---|
| D1 | Animations are Studio templates driven by a controller on the **replay contract** | preview, scrubbing, layout editing, undo, projects, backups and MP4 export come for free and stay identical |
| D2 | Settings live in the composition (`doc.anim`) | saved, undoable, restored, Remix-safe like any field |
| D3 | One composition, four shapes as **variants** (same elements) | Studio switches shapes by variant; each shape has its own layout, never a stretched one |
| D4 | Lambert azimuthal equal-area 5 km grid (WGS84) for every density product | a count per cell is a true areal density; zoom never changes measurements; one grid for lightning and hail |
| D5 | Sparse varint-delta frames, gzipped, one object per day | measured 8-208 KB/day; deterministic keys; no listing or DB query to read |
| D6 | GLM **flashes only**, quality flag 0, East/West split at 110°W | the meaningful unit for density; no double counting; matches the live worker |
| D7 | Missing is never zero: per-bin file coverage, gaps in the record, registry and on screen | meteorological integrity |
| D8 | MESH derived from Hail Spectrum's daily fields, read-only; areas as union lower bounds | no competing hail database; overlapping days never summed |
| D9 | One new bucket + one registry for all Animation Corner archives | no per-product resources without need |
| D10 | Registry (D1) for ingestion and coverage, not for delivery | delivery needs no query; D1 rows are per day, never per flash/cell |
| D11 | Processing offline (local) now, hourly cron later | ~3.3 GB of NOAA files per GLM day is not a request-path job |
| D13 | Daily lightning rollup: one file per UTC month, one frame per day; daily steps always read it (a month file not there yet is built in the browser from the day files with the same code) | a year is ~12 requests and ~100-150 MB decoded at most, against ~300 MB of 10-minute frames; identical totals tested both ways; the uploader refuses a month that doesn't list exactly the day files present |
| D12 | Lightning ≤ 62 days (hourly / 10-minute; a day at a time: ≤ 366 days since D13), MESH ≤ ~1 year, tornadoes ≤ 80 years, reports ≤ 5 years per animation | browser memory measured/estimated; the stats layers' own limits are unchanged |
| D13 | Uneven time (activity compression) is off by default and labeled when on | it distorts time |
| D14 | Warning evolution stays in Outbreak Replay | it already models warning identity, updates, cancellations and expirations |
| D16 | Hail data is read **in place** through a read-only plugin Worker, not copied | owner's request (no duplicates); full 2020-10-14 → today coverage; the plugin never scans tables (indexed day query only), sends ≤2 queries at a time and backs off, because Hail Spectrum's site shares that database |
| D15 | No new dependencies in the browser; `jsfive` (already used by glm-worker) as a root devDependency for the ingest script | |
