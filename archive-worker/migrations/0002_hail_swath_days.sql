-- Distinct hail swaths per convective day (scripts/animation/efc-events.mjs), derived read-only
-- from Hail Spectrum's clustered NCEI Event Footprint Catalog swaths. JSON only: data_key is the
-- day's own JSON (partitions.data_key is NOT NULL).
INSERT OR IGNORE INTO datasets (id, product, title, source, units, grid, projection, time_basis, notes) VALUES
  ('efc-hail-swath-day', 'efc-hail-swath-day', 'Hail swaths per convective day (EFC, clustered)',
   'NOAA NCEI Event Footprint Catalog (MRMS hail footprints), clustered into storm swaths by Hail Spectrum (spatiotemporal-graph-v1)',
   'swaths: centroid lon/lat, largest EFC size class (lower edge, in), start/end minutes from 12Z', 'none (points)', 'WGS84 lon/lat',
   'convective day 12Z-12Z', 'One swath per storm per convective day; a storm crossing 12Z is a swath on each day. Size is a class, not a measurement; the top class is 4 in or larger.');
INSERT OR IGNORE INTO dataset_versions (dataset_id, version, processing) VALUES
  ('efc-hail-swath-day', 'v1', 'efc-swath-days-v1');
