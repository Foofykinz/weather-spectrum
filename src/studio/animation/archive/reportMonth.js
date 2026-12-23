// Preliminary storm reports for a year Studio's final SPC files don't cover yet (2026 as of
// writing), read from Hail Spectrum's storm-events database in place. Shared by the hail plugin
// Worker (hail-plugin-worker/) and scripts/animation/report-months.mjs (local copies for testing).
//
// What a month holds (verified 2026-12-23 against Hail Spectrum's live tables, read only):
//   - NOAA NCEI Storm Events ('Hail', 'Thunderstorm Wind' events) for the months NCEI has published:
//     ncei_years.covered_through (2026: through 2026-07). The same records SPC's final database is
//     built from, so the closest match to Studio's final years; still preliminary until SPC's
//     yearly release.
//   - after that, SPC's preliminary daily storm reports (raw_spc_reports, collected by Hail Spectrum
//     every day; spot-checked equal to SPC's own files for 2026-09-20 and 2026-11-04).
//   One report counts once: the layers meet at one instant (the first moment, in CST, of the first
//   month NCEI hasn't covered); NCEI rows before it, SPC rows from it on. Local storm reports (LSR)
//   are never used: SPC's list is made from them, so they would count reports twice.
//
// Row shapes are Studio's (public/data/stats/ev/<hazard>/<year>.json), dates in CST like SPC's:
//   hail: [month, day, state, county FIPS (0: not recorded), size in, lat, lon]
//   wind: [month, day, state, county FIPS, speed kt (null: not given), 'EG'|'MG'|'ES'|'MS'|'' , lat, lon]
// SPC's preliminary wind speeds are mph (converted to kt, rounded); "UNK" is null, never zero.
// Pure module.

export const REPORT_VERSION = 'v1';
export const REPORT_PROCESSING = 'report-month-v1';
export const REPORT_FORMAT = 'ws-report-month';
export const HAZARDS = { hail: 'Hail', wind: 'Thunderstorm Wind' };
const CST = 6 * 3600000;
const MPH_PER_KT = 1.150779;
const YM_RE = /^(\d{4})-(0[1-9]|1[0-2])$/;

export const reportKey = (hazard, ym, v = REPORT_VERSION) => `hail/reports/${v}/${hazard}/${ym.slice(0, 4)}/${ym}.json`;

// State FIPS -> postal code (the 50 states, DC and the territories Studio's files hold).
export const STATE_OF_FIPS = {
  1: 'AL', 2: 'AK', 4: 'AZ', 5: 'AR', 6: 'CA', 8: 'CO', 9: 'CT', 10: 'DE', 11: 'DC', 12: 'FL', 13: 'GA', 15: 'HI', 16: 'ID', 17: 'IL',
  18: 'IN', 19: 'IA', 20: 'KS', 21: 'KY', 22: 'LA', 23: 'ME', 24: 'MD', 25: 'MA', 26: 'MI', 27: 'MN', 28: 'MS', 29: 'MO', 30: 'MT',
  31: 'NE', 32: 'NV', 33: 'NH', 34: 'NJ', 35: 'NM', 36: 'NY', 37: 'NC', 38: 'ND', 39: 'OH', 40: 'OK', 41: 'OR', 42: 'PA', 44: 'RI',
  45: 'SC', 46: 'SD', 47: 'TN', 48: 'TX', 49: 'UT', 50: 'VT', 51: 'VA', 53: 'WA', 54: 'WV', 55: 'WI', 56: 'WY',
  60: 'AS', 66: 'GU', 69: 'MP', 72: 'PR', 78: 'VI',
};

// The queries (one bound value each, or a window). All read through report_index's
// (hazard, ts_utc) index or a primary key: rows read = that hazard's reports in the window.
export const COVER_SQL = 'SELECT covered_through FROM ncei_years WHERE year = ?';
export const NCEI_SQL =
  "SELECT ri.ts_utc, ri.lat, ri.lon, ri.magnitude, ri.magnitude_unit, e.state_fips, e.cz_type, e.cz_fips, e.magnitude_type FROM report_index ri JOIN raw_ncei_events e ON e.event_id = CAST(ri.id AS INTEGER) WHERE ri.hazard = ? AND ri.ts_utc >= ? AND ri.ts_utc < ? AND ri.type = 'NCEI' AND ri.removed = 0 AND ri.event_type = ? ORDER BY ri.ts_utc, ri.id";
export const SPC_SQL =
  "SELECT ri.ts_utc, ri.lat, ri.lon, ri.magnitude, ri.magnitude_unit, ri.state FROM report_index ri WHERE ri.hazard = ? AND ri.ts_utc >= ? AND ri.ts_utc < ? AND ri.type = 'SPC_PRELIM' AND ri.removed = 0 ORDER BY ri.ts_utc, ri.id";
// SPC's layer: its first collected day (file_date is YYMMDD; the index's first entry, 1 row) and
// when Hail Spectrum last collected it (one primary-key row).
export const SPC_FIRST_SQL = 'SELECT file_date FROM raw_spc_reports ORDER BY file_date LIMIT 1';
export const SPC_STATE_SQL = "SELECT last_ok_at FROM source_state WHERE source = 'spc'";

const iso = (t) => new Date(t).toISOString().replace('.000Z', 'Z');
// A CST month [start, end) as UTC instants.
export function monthWindow(ym) {
  const m = YM_RE.exec(ym);
  if (!m) throw new Error(`Bad month ${ym}`);
  const y = +m[1], mo = +m[2];
  return [Date.UTC(y, mo - 1, 1) + CST, Date.UTC(y, mo, 1) + CST];
}
// covered_through 'YYYY-MM' -> the first instant NCEI doesn't cover (CST), or null (none covered).
export function nceiCutoff(coveredThrough) {
  const m = YM_RE.exec(coveredThrough || '');
  if (!m) return null;
  return Date.UTC(+m[1], +m[2], 1) + CST;
}

const cstDate = (ts) => {
  const d = new Date(Date.parse(ts) - CST);
  return [d.getUTCMonth() + 1, d.getUTCDate()];
};
const num = (v) => (v == null || v === '' || !Number.isFinite(+v) ? null : +v);
const kt = (v, unit) => {
  const x = num(v);
  if (x == null) return null;
  return unit === 'mph' ? Math.round(x / MPH_PER_KT) : Math.round(x);
};

export function nceiRow(hazard, r) {
  const st = STATE_OF_FIPS[+r.state_fips];
  if (!st || num(r.lat) == null || num(r.lon) == null) return null;
  const [mo, dy] = cstDate(r.ts_utc);
  const fips = r.cz_type === 'C' ? +r.cz_fips || 0 : 0;
  if (hazard === 'hail') return num(r.magnitude) == null ? null : [mo, dy, st, fips, +r.magnitude, +r.lat, +r.lon];
  const mt = ['EG', 'MG', 'ES', 'MS'].includes(r.magnitude_type) ? r.magnitude_type : '';
  return [mo, dy, st, fips, kt(r.magnitude, r.magnitude_unit), mt, +r.lat, +r.lon];
}
export function spcRow(hazard, r) {
  const st = typeof r.state === 'string' && /^[A-Z]{2}$/.test(r.state) ? r.state : null;
  if (!st || num(r.lat) == null || num(r.lon) == null) return null;
  const [mo, dy] = cstDate(r.ts_utc);
  if (hazard === 'hail') return num(r.magnitude) == null ? null : [mo, dy, st, 0, +r.magnitude, +r.lat, +r.lon];
  return [mo, dy, st, 0, kt(r.magnitude, r.magnitude_unit), '', +r.lat, +r.lon];
}

// One month, read with select(sql, ...binds) -> rows. null = not known (a month before SPC's layer
// begins with NCEI not covering it, or one entirely in the future): never an empty month.
export async function readReportMonth(hazard, ym, select, { now = Date.now() } = {}) {
  if (!HAZARDS[hazard]) throw new Error(`Unknown hazard ${hazard}`);
  const [s, e] = monthWindow(ym);
  if (s > now) return null;
  const end = Math.min(e, Math.floor(now / 1000) * 1000); // whole seconds: the instant is bound as text
  const cover = (await select(COVER_SQL, +ym.slice(0, 4)))[0]?.covered_through || null;
  const cut = nceiCutoff(cover);
  const rows = [];
  const parts = [];
  let skipped = 0;
  if (cut != null && s < cut) {
    const b = Math.min(end, cut);
    for (const r of await select(NCEI_SQL, hazard, iso(s), iso(b), HAZARDS[hazard])) {
      const row = nceiRow(hazard, r);
      if (row) rows.push(row);
      else skipped++;
    }
    parts.push({ source: 'ncei', from: iso(s), to: iso(b) });
  }
  let spcAsOf = null;
  if (cut == null || end > cut) {
    const a = cut == null ? s : Math.max(s, cut);
    const first = (await select(SPC_FIRST_SQL))[0]?.file_date;
    // SPC file YYMMDD covers 12Z that day to 12Z the next: its layer starts at 12Z of the first file.
    const spcStart = first && /^\d{6}$/.test(first) ? Date.parse(`20${first.slice(0, 2)}-${first.slice(2, 4)}-${first.slice(4, 6)}T12:00:00Z`) : null;
    if (spcStart == null || spcStart > a) return null;
    spcAsOf = (await select(SPC_STATE_SQL))[0]?.last_ok_at || null;
    for (const r of await select(SPC_SQL, hazard, iso(a), iso(end))) {
      const row = spcRow(hazard, r);
      if (row) rows.push(row);
      else skipped++;
    }
    parts.push({ source: 'spc', from: iso(a), to: iso(end) });
  }
  rows.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  return reportMonthRecord(hazard, ym, rows, { parts, nceiThrough: cover, spcAsOf, complete: end === e, skipped, generated: iso(now) });
}

export const REPORT_SOURCES = {
  ncei: 'NOAA NCEI Storm Events Database (published months)',
  spc: "NOAA Storm Prediction Center preliminary storm reports",
};
export function reportMonthRecord(hazard, ym, rows, { parts, nceiThrough, spcAsOf, complete, skipped = 0, generated }) {
  return {
    format: REPORT_FORMAT,
    version: REPORT_VERSION,
    processing: REPORT_PROCESSING,
    hazard,
    month: ym,
    status: 'preliminary',
    // Which layer each part of the month came from, as UTC instants [from, to).
    parts,
    sources: [...new Set(parts.map((p) => REPORT_SOURCES[p.source]))],
    nceiThrough,
    spcAsOf,
    // false while the month is still under way (rows through `generated`).
    complete,
    // Rows without a state, position or (hail) size: left out and counted here.
    skipped,
    generated,
    via: "read in place from Hail Spectrum's storm-events database",
    rows,
  };
}
