// Issue and valid times for independent forecasts. A time is stored as the
// wall clock you typed ('2026-12-01T18:00') plus the forecast's IANA time
// zone, so it means the same thing on any computer and prints with the
// right abbreviation for its date (CST or CDT).

export const ZONES = [
  ['America/New_York', 'Eastern'],
  ['America/Chicago', 'Central'],
  ['America/Denver', 'Mountain'],
  ['America/Phoenix', 'Arizona'],
  ['America/Los_Angeles', 'Pacific'],
  ['America/Anchorage', 'Alaska'],
  ['Pacific/Honolulu', 'Hawaii'],
  ['America/Puerto_Rico', 'Atlantic (Puerto Rico)'],
  ['UTC', 'UTC'],
];
export const isZone = (tz) => ZONES.some(([z]) => z === tz);
// This computer's zone when it's one of ours, else Central.
export function localZone() {
  try {
    const z = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return isZone(z) ? z : 'America/Chicago';
  } catch {
    return 'America/Chicago';
  }
}

const WALL = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;
export const isWall = (s) => typeof s === 'string' && WALL.test(s);

// The zone's offset from UTC (ms) at an instant.
function offsetAt(ms, tz) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })
      .formatToParts(new Date(ms))
      .map((p) => [p.type, p.value])
  );
  const asUtc = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour % 24, +parts.minute, +parts.second);
  return asUtc - Math.floor(ms / 1000) * 1000;
}
// '2026-12-01T18:00' in tz -> a Date (null if it isn't a time).
export function wallToDate(wall, tz) {
  const m = WALL.exec(wall || '');
  if (!m || !tz) return null;
  const guess = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  let t = guess - offsetAt(guess, tz);
  t = guess - offsetAt(t, tz); // again, for the hours around a clock change
  return new Date(t);
}
// A Date -> the wall clock in tz ('2026-12-01T18:00').
export function dateToWall(d, tz) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
      .formatToParts(d)
      .map((x) => [x.type, x.value])
  );
  return `${p.year}-${p.month}-${p.day}T${String(+p.hour % 24).padStart(2, '0')}:${p.minute}`;
}
// "CST" for that moment in tz.
export function zoneAbbr(d, tz) {
  try {
    const name = new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'short' }).formatToParts(d).find((p) => p.type === 'timeZoneName')?.value;
    return name === 'GMT' || name === 'UTC' ? 'UTC' : name || tz;
  } catch {
    return tz;
  }
}
// "Mon, Dec 1, 6:00 PM CST" (short: "Mon 6 PM").
export function formatWall(wall, tz, { short = false, zone = true } = {}) {
  const d = wallToDate(wall, tz);
  if (!d) return '';
  const opts = short ? { timeZone: tz, weekday: 'short', hour: 'numeric', minute: '2-digit' } : { timeZone: tz, weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' };
  const s = d.toLocaleString('en-US', opts).replace(':00', '');
  return zone ? `${s} ${zoneAbbr(d, tz)}` : s;
}
// "Valid Tue, Dec 2, 6 AM to Wed, Dec 3, 6 AM CST" with the zone once (twice when it changes).
export function validText(t) {
  const a = wallToDate(t.validFrom, t.tz);
  const b = wallToDate(t.validTo, t.tz);
  if (!a || !b) return '';
  const sameZone = zoneAbbr(a, t.tz) === zoneAbbr(b, t.tz);
  return `Valid ${formatWall(t.validFrom, t.tz, { zone: !sameZone })} to ${formatWall(t.validTo, t.tz)}`;
}
export const issuedText = (t) => (wallToDate(t.issued, t.tz) ? `Issued ${formatWall(t.issued, t.tz)}` : '');

// Problems with the times: { errors, warnings }. now: for "has it ended".
export function checkTimes(t, now = new Date()) {
  const errors = [];
  const warnings = [];
  if (!t?.tz || !isZone(t.tz)) errors.push('Pick the time zone the forecast is in.');
  const issued = wallToDate(t?.issued, t?.tz);
  const from = wallToDate(t?.validFrom, t?.tz);
  const to = wallToDate(t?.validTo, t?.tz);
  if (!issued) errors.push('Set when the forecast is issued.');
  if (!from || !to) errors.push('Set when the forecast is valid, from and to.');
  if (from && to && to <= from) errors.push('The valid period has to end after it starts.');
  if (issued && to && issued > to) warnings.push('It is issued after its valid period ends.');
  if (issued && issued - now > 7 * 864e5) warnings.push('The issue time is more than a week from now.');
  if (to && to < now) warnings.push('Its valid period has ended. If this is a new forecast, update the times.');
  if (from && to && to - from > 16 * 864e5) warnings.push('The valid period is longer than 16 days.');
  return { errors, warnings };
}
