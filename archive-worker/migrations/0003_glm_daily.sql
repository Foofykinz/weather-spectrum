-- Daily lightning rollup (scripts/animation/glm-daily.mjs): one file per UTC month, one frame per
-- UTC day, summed from the 10-minute GLM day files (same flashes, same grid). A partition is a
-- month, keyed by its first day (partitions.day = 'YYYY-MM-01'); its coverage_gaps rows name each
-- day not held or with satellite files missing.
INSERT OR IGNORE INTO datasets (id, product, title, source, units, grid, projection, time_basis, notes) VALUES
  ('glm-flash-density-daily', 'goes-glm-flash-density-daily', 'GOES GLM flash density, daily totals',
   'NOAA GOES-East/West Geostationary Lightning Mapper (GLM-L2-LCFA), via the NOAA Open Data Dissemination program',
   'flashes per 5 km equal-area cell per UTC day', 'laea-na-5km-v1', 'Lambert azimuthal equal-area, WGS84, lat0 45 lon0 -100',
   'UTC calendar day (one file per UTC month)', 'Sums of glm-flash-density days; a day not in that archive is not in this one (never zero).');
INSERT OR IGNORE INTO dataset_versions (dataset_id, version, processing) VALUES
  ('glm-flash-density-daily', 'v1', 'glm-daily-v1');
