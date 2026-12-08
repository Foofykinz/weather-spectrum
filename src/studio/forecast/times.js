// Issue and valid times for independent forecasts. A time is stored as the
// wall clock you typed ('2026-12-01T18:00') plus the forecast's IANA time
// zone, so it means the same thing on any computer and prints with the
// right abbreviation for its date (CST or CDT). A time the clocks skip for
// daylight saving is refused; a time they show twice is the first one unless
// times.later[key] picks the second. Every output uses that one instant.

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
// Every instant a wall clock names in tz, earliest first: one normally,
// none in the hour skipped when clocks spring forward (02:30 on a March
// Sunday doesn't exist), two in the hour repeated when they fall back.
export function wallInstants(wall, tz) {
  const m = WALL.exec(wall || '');
  if (!m || !tz) return [];
  const guess = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  const offs = new Set([offsetAt(guess - 864e5 / 2, tz), offsetAt(guess, tz), offsetAt(guess + 864e5 / 2, tz)]);
  const out = [...offs].map((o) => guess - o).filter((t) => dateToWall(new Date(t), tz) === wall);
  return [...new Set(out)].sort((a, b) => a - b).map((t) => new Date(t));
}
// 'ok', 'gap' (the clock skips it) or 'fold' (the clock shows it twice).
export function wallKind(wall, tz) {
  const n = wallInstants(wall, tz).length;
  return n === 1 ? 'ok' : n === 0 ? (isWall(wall) && tz ? 'gap' : 'none') : 'fold';
}
// '2026-12-01T18:00' in tz -> a Date. null if it isn't a time, or names a
// time that doesn't exist there (the hour skipped by daylight saving). A
// repeated time is its first occurrence unless later is set.
export function wallToDate(wall, tz, { later = false } = {}) {
  const all = wallInstants(wall, tz);
  if (!all.length) return null;
  return later ? all[all.length - 1] : all[0];
}
// One of a forecast's times ('issued', 'validFrom', 'validTo') as the instant
// it means, honoring which occurrence was picked for a repeated hour.
export const timeOf = (t, key) => wallToDate(t?.[key], t?.tz, { later: !!t?.later?.[key] });
// An instant -> the fields that name it: { [key]: wall, later: {...} }.
export function setTime(t, key, d) {
  if (!d) return { [key]: '', later: { ...(t.later || {}), [key]: false } };
  const wall = dateToWall(d, t.tz);
  const all = wallInstants(wall, t.tz);
  return { [key]: wall, later: { ...(t.later || {}), [key]: all.length > 1 && d.getTime() === all[all.length - 1].getTime() } };
}
// "-05:00" for tz at d.
export function offsetText(d, tz) {
  const o = Math.round(offsetAt(d.getTime(), tz) / 60000);
  const a = Math.abs(o);
  return `${o < 0 ? '-' : '+'}${String(Math.floor(a / 60)).padStart(2, '0')}:${String(a % 60).padStart(2, '0')}`;
}
// One of a forecast's times in ISO 8601 with its UTC offset, the unambiguous
// form for files ('2026-11-01T01:30:00-04:00'); null when it isn't a time.
export function isoTime(t, key) {
  const d = timeOf(t, key);
  return d ? `${t[key]}:00${offsetText(d, t.tz)}` : null;
}
// Why a time can't be used as typed, or what it was taken to mean: { error } or { note } or {}.
export function wallNote(t, key) {
  const wall = t?.[key];
  const kind = wallKind(wall, t?.tz);
  const zoneName = ZONES.find(([z]) => z === t?.tz)?.[1] || t?.tz;
  if (kind === 'gap') {
    const day = new Date(`${wall.slice(0, 10)}T12:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' });
    const h = +wall.slice(11, 13);
    const clock = `${h % 12 || 12}:${wall.slice(14, 16)} ${h < 12 ? 'AM' : 'PM'}`;
    return { error: `${clock} doesn't exist on ${day} in ${zoneName} time: the clocks skip that hour for daylight saving. Pick a time before or after it.` };
  }
  if (kind === 'fold') {
    const all = wallInstants(wall, t.tz);
    const which = t.later?.[key] ? 1 : 0;
    return { note: `This time happens twice that night. Using the ${which ? 'second' : 'first'} one (${zoneAbbr(all[which], t.tz)}).`, choices: all.map((d) => zoneAbbr(d, t.tz)), which };
  }
  return {};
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
export function formatWall(wall, tz, { short = false, zone = true, later = false } = {}) {
  const d = wallToDate(wall, tz, { later });
  if (!d) return '';
  const opts = short ? { timeZone: tz, weekday: 'short', hour: 'numeric', minute: '2-digit' } : { timeZone: tz, weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' };
  const s = d.toLocaleString('en-US', opts).replace(':00', '');
  return zone ? `${s} ${zoneAbbr(d, tz)}` : s;
}
// "Valid Tue, Dec 2, 6 AM to Wed, Dec 3, 6 AM CST" with the zone once (twice when it changes).
export function validText(t) {
  const a = timeOf(t, 'validFrom');
  const b = timeOf(t, 'validTo');
  if (!a || !b) return '';
  const sameZone = zoneAbbr(a, t.tz) === zoneAbbr(b, t.tz);
  return `Valid ${formatWall(t.validFrom, t.tz, { zone: !sameZone, later: !!t.later?.validFrom })} to ${formatWall(t.validTo, t.tz, { later: !!t.later?.validTo })}`;
}
export const issuedText = (t) => (timeOf(t, 'issued') ? `Issued ${formatWall(t.issued, t.tz, { later: !!t.later?.issued })}` : '');

// Problems with the times: { errors, warnings }. now: for "has it ended".
export function checkTimes(t, now = new Date()) {
  const errors = [];
  const warnings = [];
  // Times are optional (owner, 2026-12-08): a forecast without them saves. Times that are set
  // have to be real: a zone to read them in, a wall time the clock doesn't skip, an end after the start.
  const anySet = ['issued', 'validFrom', 'validTo'].some((k) => t?.[k]);
  if (anySet && (!t?.tz || !isZone(t.tz))) errors.push('Pick the time zone the forecast is in.');
  const issued = timeOf(t, 'issued');
  const from = timeOf(t, 'validFrom');
  const to = timeOf(t, 'validTo');
  // A time the clock skips is named, not reported as missing.
  const gaps = ['issued', 'validFrom', 'validTo'].map((k) => wallNote(t, k).error).filter(Boolean);
  errors.push(...gaps);
  if (from && to && to <= from) errors.push('The valid period has to end after it starts.');
  if (issued && to && issued > to) warnings.push('It is issued after its valid period ends.');
  if (issued && issued - now > 7 * 864e5) warnings.push('The issue time is more than a week from now.');
  if (to && to < now) warnings.push('Its valid period has ended. If this is a new forecast, update the times.');
  if (from && to && to - from > 16 * 864e5) warnings.push('The valid period is longer than 16 days.');
  return { errors, warnings };
}
