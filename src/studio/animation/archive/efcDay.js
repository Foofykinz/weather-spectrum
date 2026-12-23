// Hail Spectrum's clustered hail swaths (NCEI Event Footprint Catalog, MRMS-based) -> one
// Animation Corner swath day. Shared by the hail plugin Worker (hail-plugin-worker/, which reads
// Hail Spectrum's table in place) and scripts/animation/efc-events.mjs.
//
// What a row is (verified 2026-12-23 against the live table hail_swaths):
//   one swath = NCEI EFC daily MRMS hail footprint pieces that Hail Spectrum's
//   spatiotemporal-graph-v1 clustering joined into one storm's swath, on one convective day
//   (12Z-12Z). Consecutive radar observations of one storm are one swath, not many; a storm that
//   crosses 12Z is a swath on each day. max_hail_in is the upper edge of the swath's largest EFC
//   size class (0.99, 1.49, 1.99, 2.49, 2.99, 3.99), and 10 marks the open-ended "4 in or
//   larger" class: a class, never a measured size.
//
// Day shape: { format, version, date, source, processing, generated, coverage, complete,
//   unclassified, rows: [[lon, lat, cls, startMin, endMin], ...] }  (cls: class lower edge, in)
// Pure module.

export const EFC_EVENTS_VERSION = 'v1';
export const EFC_PROCESSING = 'efc-swath-days-v1';
export const EFC_SOURCE = 'NCEI Event Footprint Catalog (MRMS hail), clustered into swaths by Hail Spectrum (spatiotemporal-graph-v1); read from Hail Spectrum';

// Upper edge stored by Hail Spectrum -> the class's lower edge, in inches.
export const CLASS_OF_MAX = new Map([[0.99, 0.5], [1.49, 1], [1.99, 1.5], [2.49, 2], [2.99, 2.5], [3.99, 3], [10, 4]]);
export function classOf(maxIn) {
  if (CLASS_OF_MAX.has(maxIn)) return CLASS_OF_MAX.get(maxIn);
  // Unknown edges: the largest known class not above it (never invents a larger class).
  let c = null;
  for (const [hi, lo] of CLASS_OF_MAX) if (maxIn >= lo && hi >= maxIn) c = lo;
  return c;
}

export const efcKey = (date, v = EFC_EVENTS_VERSION) => {
  const [Y, M] = date.split('-');
  return `hail/events/${v}/days/${Y}/${M}/${date}.json`;
};

// The day's query, as SQL with one bound parameter (the Worker) or inlined (wrangler's --command).
export const DAY_SQL = "SELECT centroid_lon, centroid_lat, max_hail_in, start_utc, end_utc FROM hail_swaths WHERE convective_day = ? AND source_dataset = 'NCEI_EFC' ORDER BY start_utc, id";
export function selectFor(date) {
  if (!/^\d{4}-\d\d-\d\d$/.test(date)) throw new Error(`Bad date ${date}`);
  return DAY_SQL.replace('?', `'${date}'`);
}

// Which days the table covers. A day outside is never answered: no data means "not known", where
// an empty day inside would claim zero storms.
//   - first: the start of Hail Spectrum's NCEI EFC backfill (verified 2026-12-23: MIN = 2020-10-14).
//     Fixed, because asking MIN/MAX reads all ~1 M rows (~1 s): run concurrently it overloaded
//     Hail Spectrum's database on 2026-12-23. Never ask it again.
//   - the end: an empty day is inside only if a later EFC swath day exists. That check runs only for
//     empty days and walks the convective_day index (1 row read, < 1 ms, measured); INDEXED BY
//     because source_dataset has no index and the planner otherwise scans the table.
export const EFC_FIRST_DAY = '2020-10-14';
export const AFTER_SQL = "SELECT 1 AS hit FROM hail_swaths INDEXED BY idx_hail_swaths_convective_day WHERE convective_day >= ? AND source_dataset = 'NCEI_EFC' LIMIT 1";
const DATE_RE = /^\d{4}-\d\d-\d\d$/;
// Inline a validated date for wrangler's --command (the Worker binds it instead).
export function inline(sql, date) {
  if (!DATE_RE.test(date)) throw new Error(`Bad date ${date}`);
  return sql.replace('?', `'${date}'`);
}
// One day, read with select(sql, date) -> rows. null = outside the table (unknown, never zero).
export async function readEfcDay(date, select, generated = new Date().toISOString()) {
  if (!DATE_RE.test(date) || date < EFC_FIRST_DAY) return null;
  const rows = await select(DAY_SQL, date);
  if (!rows.length && !(await select(AFTER_SQL, date)).length) return null;
  return efcDayRecord(date, rows, { first: EFC_FIRST_DAY }, generated);
}

// Only ever a single SELECT (Hail Spectrum's production database is read only to us).
export function assertReadOnly(sql) {
  const s = sql.trim();
  if (!/^SELECT\s/i.test(s) || /;\s*\S/.test(s) || /\b(INSERT|UPDATE|DELETE|DROP|ALTER|CREATE|REPLACE|ATTACH|PRAGMA|VACUUM)\b/i.test(s)) throw new Error('Refusing to send anything but one SELECT to Hail Spectrum.');
  return s;
}

export function rowsToDay(date, results) {
  const t12 = Date.parse(`${date}T12:00:00Z`);
  const mins = (iso) => (iso ? Math.round((Date.parse(iso) - t12) / 60000) : null);
  const rows = [];
  let unclassified = 0;
  for (const r of results) {
    const cls = classOf(+r.max_hail_in);
    if (cls == null) {
      unclassified++;
      continue;
    }
    rows.push([+(+r.centroid_lon).toFixed(3), +(+r.centroid_lat).toFixed(3), cls, mins(r.start_utc), mins(r.end_utc)]);
  }
  return { rows, unclassified };
}

export function efcDayRecord(date, results, cov = { first: EFC_FIRST_DAY }, generated = new Date().toISOString()) {
  const { rows, unclassified } = rowsToDay(date, results);
  return {
    format: 'ws-hail-swath-days',
    version: EFC_EVENTS_VERSION,
    date,
    source: EFC_SOURCE,
    processing: EFC_PROCESSING,
    generated,
    coverage: { first: cov.first },
    // Inside the table's coverage (readEfcDay checks), an empty day is a real zero.
    complete: true,
    unclassified,
    rows,
  };
}
