-- Weather Spectrum archive registry (D1). One row per dataset day, never per
-- flash or grid cell: the data itself lives in R2 at deterministic keys.
-- Written by scripts/animation/archive-upload.mjs (and ingest jobs); read by
-- operators and by the uploader to build manifests. The Worker never queries it.

CREATE TABLE IF NOT EXISTS datasets (
  id TEXT PRIMARY KEY,                 -- e.g. 'glm-flash-density'
  product TEXT NOT NULL,               -- 'goes-glm-flash-density' | 'mrms-mesh-hail-day'
  title TEXT NOT NULL,
  source TEXT NOT NULL,                -- attribution, as shown on screen
  units TEXT NOT NULL,                 -- e.g. 'flashes per 5 km cell per 10 min'
  grid TEXT NOT NULL,                  -- 'laea-na-5km-v1'
  projection TEXT NOT NULL,            -- 'LAEA WGS84 lat0=45 lon0=-100'
  time_basis TEXT NOT NULL,            -- 'UTC calendar day' | 'convective day 12Z-12Z'
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);

CREATE TABLE IF NOT EXISTS dataset_versions (
  dataset_id TEXT NOT NULL REFERENCES datasets(id),
  version TEXT NOT NULL,               -- archive key version, e.g. 'v1'
  processing TEXT NOT NULL,            -- processing code version, e.g. 'glm-density-v1'
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','superseded','experimental')),
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  PRIMARY KEY (dataset_id, version)
);

-- One partition = one day of one dataset version (both R2 objects).
CREATE TABLE IF NOT EXISTS partitions (
  dataset_id TEXT NOT NULL,
  version TEXT NOT NULL,
  day TEXT NOT NULL,                   -- YYYY-MM-DD (UTC day, or the convective day's start date)
  meta_key TEXT NOT NULL,              -- R2 key of the day record (.json)
  data_key TEXT NOT NULL,              -- R2 key of the grids (.wsgrid.gz)
  data_bytes INTEGER NOT NULL,
  sha256 TEXT NOT NULL,                -- of the uncompressed .wsgrid
  complete INTEGER NOT NULL CHECK (complete IN (0,1)),
  coverage REAL,                       -- share of expected source files/hours present (0..1)
  records INTEGER,                     -- flashes (GLM) or hail cells (MESH)
  processing TEXT NOT NULL,
  processed_at TEXT NOT NULL,
  uploaded_at TEXT,                    -- null until in R2
  PRIMARY KEY (dataset_id, version, day),
  FOREIGN KEY (dataset_id, version) REFERENCES dataset_versions(dataset_id, version)
);
CREATE INDEX IF NOT EXISTS partitions_incomplete ON partitions(dataset_id, version, complete, day);

-- Missing observation periods (missing is never zero).
CREATE TABLE IF NOT EXISTS coverage_gaps (
  dataset_id TEXT NOT NULL,
  version TEXT NOT NULL,
  day TEXT NOT NULL,
  from_utc TEXT NOT NULL,
  to_utc TEXT NOT NULL,
  reason TEXT NOT NULL,                -- 'source files missing upstream' | 'radar hours missing' | ...
  PRIMARY KEY (dataset_id, version, day, from_utc)
);

-- Daily summary statistics (so a year view needs no grid reads).
CREATE TABLE IF NOT EXISTS daily_stats (
  dataset_id TEXT NOT NULL,
  version TEXT NOT NULL,
  day TEXT NOT NULL,
  stat TEXT NOT NULL,                  -- 'flashes' | 'km2_ge_1in' | 'km2_ge_2in' | 'peak_mm' | ...
  value REAL,                          -- null = not measurable (missing data), never 0 for missing
  PRIMARY KEY (dataset_id, version, day, stat)
);

CREATE TABLE IF NOT EXISTS ingest_jobs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  dataset_id TEXT NOT NULL,
  version TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('daily','backfill','correction','upload')),
  first_day TEXT NOT NULL,
  last_day TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'running' CHECK (status IN ('running','done','failed','interrupted')),
  host TEXT,                           -- machine name (no user details)
  args TEXT,                           -- JSON of the run's arguments
  bytes_downloaded INTEGER,
  started_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  finished_at TEXT,
  notes TEXT
);

CREATE TABLE IF NOT EXISTS ingest_checkpoints (
  job_id INTEGER NOT NULL REFERENCES ingest_jobs(id),
  day TEXT NOT NULL,
  stage TEXT NOT NULL,                 -- 'downloaded' | 'processed' | 'uploaded'
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  PRIMARY KEY (job_id, day)
);

CREATE TABLE IF NOT EXISTS ingest_failures (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  job_id INTEGER REFERENCES ingest_jobs(id),
  dataset_id TEXT NOT NULL,
  day TEXT,
  source_key TEXT,                     -- the upstream object that failed, if any
  error TEXT NOT NULL,
  retryable INTEGER NOT NULL DEFAULT 1,
  at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE INDEX IF NOT EXISTS failures_by_day ON ingest_failures(dataset_id, day);

INSERT OR IGNORE INTO datasets (id, product, title, source, units, grid, projection, time_basis, notes) VALUES
  ('glm-flash-density', 'goes-glm-flash-density', 'GOES GLM flash density',
   'NOAA GOES-East/West Geostationary Lightning Mapper (GLM-L2-LCFA), via the NOAA Open Data Dissemination program',
   'flashes per 5 km equal-area cell per 10 minutes', 'laea-na-5km-v1', 'Lambert azimuthal equal-area, WGS84, lat0 45 lon0 -100',
   'UTC calendar day', 'Flashes only (not groups or events); flash_quality_flag 0; East east of 110W, West west of it.'),
  ('mesh-hail-day', 'mrms-mesh-hail-day', 'MRMS MESH daily maximum (radar-estimated hail)',
   'NOAA MRMS Maximum Estimated Size of Hail, daily maxima prepared by Hail Spectrum',
   'max MESH (0.1 mm); area >= 1 in and >= 2 in (0.1 km2) per 5 km cell', 'laea-na-5km-v1', 'Lambert azimuthal equal-area, WGS84, lat0 45 lon0 -100',
   'convective day 12Z-12Z', 'Derived read-only from Hail Spectrum daily fields (0.01 deg); radar-estimated, not ground reports.');
INSERT OR IGNORE INTO dataset_versions (dataset_id, version, processing) VALUES
  ('glm-flash-density', 'v1', 'glm-density-v1'),
  ('mesh-hail-day', 'v1', 'mesh-day-na5-v1');
