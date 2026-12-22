// Loading an event from the archives (all from the Iowa Environmental Mesonet, free, open CORS):
// - the warnings issued in the time range (geojson/sbw.py: issuance polygons),
// - each warning's full life (json/vtec_event.py: the warning text and every statement),
// - storm reports (geojson/lsr.geojson, via reports.js),
// - the radar scan list (json/radar.py, the national reflectivity composite every 5 minutes).
// Anything that can't be loaded is kept in `missing`, never filled in (plan section 3, rule 6).

import { fetchBuffered } from '../../utils/fetchTimeout.js';
import { abortError, backoff, retryAfterMs, retryable, sleep } from '../../utils/retry.js';
import { lifeOf, keyOf, ugcStates, hasYear, resolveKey } from './vtec.js';
import { uniqueLives, eventOf, boxOf, stormChain } from './lifecycle.js';

const IEM = 'https://mesonet.agron.iastate.edu';
const iso = (ms) => new Date(ms).toISOString().slice(0, 16) + 'Z';

// Run `fn` over items, at most `n` at a time. With a signal, no new item starts once it aborts and
// the pool rejects with an AbortError.
export async function pool(items, n, fn, { signal } = {}) {
  const out = new Array(items.length);
  let i = 0;
  const work = async () => {
    while (i < items.length) {
      if (signal?.aborted) throw abortError();
      const k = i++;
      out[k] = await fn(items[k], k);
    }
  };
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, work));
  if (signal?.aborted) throw abortError();
  return out;
}

// JSON from the IEM: a deadline per try (30 s, body included), up to `tries` tries for a busy or
// broken server (429, 5xx, network), waiting a growing, randomized time between them, or the
// server's Retry-After. Other statuses fail at once. A cancel ends the waits too.
export async function getJson(url, { tries = 3, signal, get, wait = sleep, random = Math.random } = {}) {
  let err;
  for (let k = 0; k < tries; k++) {
    let after = null;
    try {
      const res = await fetchBuffered(url, { timeout: 30000, signal }, get);
      if (res.ok) return await res.json();
      err = Object.assign(new Error(`${res.status} from ${url}`), { status: res.status });
      if (!retryable(res.status)) break;
      after = retryAfterMs(res);
      if (after === Infinity) break; // asked to wait longer than is worth it
    } catch (e) {
      if (signal?.aborted) throw e;
      err = e;
    }
    if (k < tries - 1) await wait(after ?? backoff(k + 1, { base: 600, random }), signal);
  }
  // A network failure ("Failed to fetch", "Load failed"): say which archive couldn't be reached.
  if (err instanceof TypeError) throw Object.assign(new Error(`The Iowa Environmental Mesonet archive (${new URL(url).hostname}) couldn't be reached after ${tries} tries. Try again in a few minutes.`), { cause: err });
  throw err;
}

// The warnings issued between start and end (ms), of the given phenomena ('TO', 'SV', 'FF'), as
// [{ wfo, phen, sig, etn, year, issued, expires, polygon, pds, emergency }] (issuance only).
export async function loadIssuances({ start, end, phenomena = ['TO'] }, opts = {}) {
  const json = await getJson(`${IEM}/geojson/sbw.py?sts=${iso(start)}&ets=${iso(end)}`, opts);
  const seen = new Set();
  const out = [];
  for (const f of json.features || []) {
    const p = f.properties || {};
    if (p.significance !== 'W' || !phenomena.includes(p.phenomena) || p.status !== 'NEW') continue;
    const id = `${p.wfo}.${p.phenomena}.${p.eventid}.${p.year}`;
    if (seen.has(id)) continue;
    seen.add(id);
    // (A warning's polygon is one ring (LAT...LON); the IEM wraps it as a MultiPolygon of one part:
    // all 611 of December 5-7, 2026 were. The first part's outer ring is the polygon.)
    const ring = f.geometry?.type === 'MultiPolygon' ? f.geometry.coordinates[0]?.[0] : f.geometry?.coordinates?.[0];
    out.push({
      wfo: p.wfo,
      phen: p.phenomena,
      sig: p.significance,
      etn: p.eventid,
      year: p.year,
      issued: Date.parse(p.issue || p.polygon_begin),
      expires: Date.parse(p.expire_utc || p.expire),
      polygon: ring || null,
      pds: !!p.is_pds,
      emergency: !!p.is_emergency,
      tornado: p.tornadotag || null,
      damage: p.damagetag || null,
    });
  }
  return out.sort((a, b) => a.issued - b.issued);
}

// A life made from the issuance alone, when the statements can't be read: issued to its original
// end with its first polygon. Marked `partial` and listed.
export function issuanceLife(w) {
  const office = w.wfo.length === 3 ? `K${w.wfo}` : w.wfo;
  const year = +w.year || new Date(w.issued).getUTCFullYear();
  return {
    key: keyOf({ office, phen: w.phen, sig: w.sig, etn: w.etn, year }),
    legacyKey: keyOf({ office, phen: w.phen, sig: w.sig, etn: w.etn }),
    year,
    office: w.wfo,
    phen: w.phen,
    sig: w.sig,
    etn: w.etn,
    issued: w.issued,
    ends: w.expires,
    partial: true,
    steps: [{ at: w.issued, kind: 'issued', polygon: w.polygon, tornado: w.tornado, damage: w.damage, motion: null, ends: w.expires, product: null }],
    notes: ['statements could not be loaded; shown from the issuance only, to its original end time'],
  };
}

// One warning's full life.
export async function loadLife(w, opts = {}) {
  const url = `${IEM}/json/vtec_event.py?wfo=${w.wfo}&year=${w.year}&phenomena=${w.phen}&significance=${w.sig}&etn=${w.etn}`;
  try {
    const rec = await getJson(url, opts);
    const life = lifeOf(rec, { wfo: w.wfo, phen: w.phen, sig: w.sig, etn: w.etn, year: w.year });
    if (!life || !life.steps.length) return issuanceLife(w);
    return life;
  } catch (e) {
    if (opts.signal?.aborted) throw e;
    return issuanceLife(w);
  }
}

// The national composite's scans between start and end: [ms, ...] (every 5 minutes, as archived).
export async function loadScans({ start, end }, opts = {}) {
  const json = await getJson(`${IEM}/json/radar.py?operation=list&radar=USCOMP&product=N0Q&start=${iso(start)}&end=${iso(end)}`, opts);
  return (json.scans || []).map((s) => Date.parse(s.ts)).filter(Number.isFinite).sort((a, b) => a - b);
}

// Scans the archive should have (every 5 minutes) but doesn't list. Scans of the last 15 minutes
// before `now` (or after it) may simply not be archived yet: they aren't called missing.
export function missingScans(scans, start, end, { step = 5 * 60e3, now = Date.now() } = {}) {
  const have = new Set(scans);
  const out = [];
  const last = Math.min(end, now - 15 * 60e3);
  for (let t = Math.ceil(start / step) * step; t <= last; t += step) if (!have.has(t)) out.push(t);
  return out;
}

// A whole day's event: the warnings of the 36 hours from 00Z on `date` (an outbreak running past
// midnight UTC is kept whole; one still going at either edge is followed up to two days further),
// their lives, the event found among them, and the reports and scans
// for the event's time (with a margin). onProgress(done, total, what).
export async function loadEvent({ date, phenomena = ['TO'], start, end, margin = 30 * 60e3 }, { onProgress, signal, get, loadReports, now = Date.now() } = {}) {
  const opts = { signal, get };
  // (Loaded when needed, so this module's pure helpers run outside the browser too.)
  const reportsOf = loadReports || (await import('../reports.js')).loadStormReports;
  const day0 = Date.parse(`${date}T00:00:00Z`);
  let from = start ?? day0;
  let to = end ?? day0 + 36 * 3600e3;
  let done = 0;
  let all = 0;
  const livesIn = async (a, b) => {
    onProgress?.(0, 1, 'warnings');
    const issued = await loadIssuances({ start: a, end: b, phenomena }, opts);
    all += issued.length;
    return pool(
      issued,
      6,
      async (w) => {
        const l = await loadLife(w, opts);
        onProgress?.(++done, all, 'warning statements');
        return l;
      },
      { signal },
    );
  };
  let lives = uniqueLives(await livesIn(from, to));
  // The event is found from the tornado warnings (the story), or from all of them if none.
  const findEvent = (seed = null) => {
    const tor = lives.filter((l) => l.phen === 'TO');
    return eventOf(tor.length ? tor : lives, { seed });
  };
  let found = findEvent();
  // (The day's own event leads: what another day adds joins it, never replaces it.)
  const seed = found ? new Set(found.lives.map((l) => l.key)) : null;
  // An outbreak that runs past the day's window (warnings still being issued within EDGE of its
  // edge) is followed into the day before or after, up to two days each way: its extent comes from
  // the warnings, never from the calendar. A day that can't be loaded isn't guessed at: what was
  // loaded stays, that side stops, and `missing` says which hours of warnings weren't read.
  const EDGE = 3 * 3600e3;
  const cut = [];
  let later = true;
  let earlier = true;
  for (let k = 0; k < 4 && found; k++) {
    const issuedTimes = found.lives.map((l) => l.issued);
    const side =
      later && end == null && to < now && Math.max(...issuedTimes) > to - EDGE && to - (day0 + 36 * 3600e3) < 2 * 864e5 ? 'later'
      : earlier && start == null && Math.min(...issuedTimes) < from + EDGE && day0 - from < 2 * 864e5 ? 'earlier'
      : null;
    if (!side) break;
    const [a, b] = side === 'later' ? [to, Math.min(to + 864e5, now)] : [from - 864e5, from];
    try {
      lives = uniqueLives([...lives, ...(await livesIn(a, b))]);
      if (side === 'later') to = b;
      else from = a;
    } catch (e) {
      if (signal?.aborted) throw e;
      cut.push({ what: 'warnings', side, from: a, to: b, note: e.message });
      if (side === 'later') later = false;
      else earlier = false;
      continue;
    }
    found = findEvent(seed);
  }
  const evStart = start ?? (found ? found.start : from);
  // (Never past the time the warnings were loaded through: a warning issued after it isn't known,
  // so a replay running on would show that time without it.)
  const evEnd = end ?? Math.min(found ? found.end : to, to, now);
  const keys = new Set((found?.lives || []).map((l) => l.key));
  // Other hazards' warnings are kept if they fall in the event's time and box.
  const box = found?.box;
  const inEvent = (l) =>
    keys.has(l.key) ||
    (l.phen !== 'TO' && l.issued < evEnd && (l.ends ?? l.issued) > evStart && (!box || l.steps.some((s) => (s.polygon || []).some(([x, y]) => x >= box[0] - 1 && x <= box[2] + 1 && y >= box[1] - 1 && y <= box[3] + 1))));
  const range = { start: evStart - margin, end: evEnd + margin };
  onProgress?.(0, 1, 'reports and radar');
  const [reports, scans] = await Promise.all([
    reportsOf({ start: new Date(range.start), end: new Date(range.end) }, { signal }).catch((e) => {
      if (signal?.aborted) throw e;
      return { error: e.message };
    }),
    loadScans(range, opts).catch((e) => {
      if (signal?.aborted) throw e;
      return { error: e.message };
    }),
  ]);
  const missing = [...cut];
  for (const l of lives) if (l.partial) missing.push({ what: 'statements', key: l.key, note: l.notes[0] });
  if (reports.error) missing.push({ what: 'reports', note: reports.error });
  if (scans.error) missing.push({ what: 'radar list', note: scans.error });
  else for (const t of missingScans(scans, range.start, range.end, { now })) missing.push({ what: 'radar scan', at: t });
  return {
    date,
    phenomena,
    loaded: now,
    // Recent enough that more warnings or statements may still come: the piece says "as of".
    ongoing: lives.some((l) => l.ends == null || l.ends > now) || to > now - 2 * 3600e3,
    lives,
    event: found ? { keys: [...keys], box: found.box, start: evStart, end: evEnd, left: found.left.map((g) => ({ count: g.lives.length, box: g.box, start: g.start, end: g.end, offices: [...new Set(g.lives.map((l) => l.office))] })) } : null,
    inEvent: lives.filter(inEvent).map((l) => l.key),
    reports: Array.isArray(reports) ? reports : [],
    scans: Array.isArray(scans) ? scans : [],
    range,
    missing,
  };
}

// ---------- A time frame of tornado warnings (the still graphic: "Tornado warnings in a time frame").
// spec: { mode: 'day', day: 'YYYY-MM-DD' } or { mode: 'range', from: 'YYYY-MM-DDTHH:MM', to: ... },
// with zone ('auto': where most of the warnings were; or an IANA zone) and state ('' or 'OK').
// Times are wall-clock times in the zone: a day is its local midnight to midnight.
export const FRAME_MAX_DAYS = 7;
export const FRAME_ZONES = [
  ['auto', 'Where most warnings were'],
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
// A wall-clock time in a zone -> ms (UTC). (Two passes settle the zone's offset at that moment,
// daylight saving included.)
export function wallToUtc(wall, zone) {
  const m = /^(\d{4})-(\d\d)-(\d\d)(?:T(\d\d):(\d\d))?$/.exec(wall || '');
  if (!m) return NaN;
  const asUtc = Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0));
  const offset = (ms) => {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
    return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute) - ms;
  };
  let t = asUtc - offset(asUtc);
  t = asUtc - offset(t);
  return t;
}
const nextDay = (day) => new Date(Date.parse(`${day}T12:00:00Z`) + 864e5).toISOString().slice(0, 10);
// The frame's [start, end) in ms for a zone, or { error }.
export function frameRange(spec, zone) {
  const z = zone && zone !== 'auto' ? zone : 'America/Chicago';
  const start = spec.mode === 'range' ? wallToUtc(spec.from, z) : wallToUtc(spec.day, z);
  const end = spec.mode === 'range' ? wallToUtc(spec.to, z) : wallToUtc(nextDay(spec.day), z);
  if (!Number.isFinite(start) || !Number.isFinite(end)) return { error: 'Pick the start and the end of the time frame.' };
  if (end <= start) return { error: 'The time frame ends before it starts.' };
  if (end - start > FRAME_MAX_DAYS * 864e5 + 3600e3) return { error: `A time frame can be up to ${FRAME_MAX_DAYS} days (each warning's statements are read, one by one).` };
  return { start, end };
}
export const frameKey = (spec) => JSON.stringify([spec.mode, spec.mode === 'range' ? [spec.from, spec.to] : spec.day, spec.zone || 'auto', spec.state || '']);
const statesOfLife = (l) => [...new Set(l.steps.flatMap((s) => ugcStates(s.ugc)))];

// Every tornado warning issued in the frame (each counted once, with its whole life), as data for
// createReplay (no radar, no reports). zoneOf(states) -> zone, for 'auto'.
export async function loadFrame(spec, { zoneOf, onProgress, signal, get, now = Date.now() } = {}) {
  const opts = { signal, get };
  const auto = !spec.zone || spec.zone === 'auto';
  // 'auto' on a day: read wide enough for any US zone's local day (UTC-4 to UTC-10), then cut.
  let wide;
  if (auto && spec.mode !== 'range') {
    const d0 = Date.parse(`${spec.day}T00:00:00Z`);
    if (!Number.isFinite(d0)) throw new Error('Pick a day.');
    wide = { start: d0 + 3 * 3600e3, end: d0 + 36 * 3600e3 };
  } else {
    const r = frameRange(spec, auto ? 'America/Chicago' : spec.zone);
    if (r.error) throw new Error(r.error);
    wide = r;
  }
  if (wide.start > now) throw new Error('That time frame is in the future.');
  onProgress?.(0, 1, 'warnings');
  const issued = (await loadIssuances({ start: wide.start, end: Math.min(wide.end, now), phenomena: ['TO'] }, opts)).filter((w) => w.issued >= wide.start && w.issued < wide.end && w.issued <= now);
  let done = 0;
  let lives = uniqueLives(
    await pool(
      issued,
      6,
      async (w) => {
        const l = await loadLife(w, opts);
        onProgress?.(++done, issued.length, 'warning statements');
        return l;
      },
      { signal },
    ),
  ).filter((l) => l.phen === 'TO');
  if (spec.state) lives = lives.filter((l) => statesOfLife(l).includes(spec.state));
  const zone = auto ? (zoneOf ? zoneOf(lives.flatMap(statesOfLife).length ? lives.flatMap(statesOfLife) : spec.state ? [spec.state] : []) : 'America/Chicago') : spec.zone;
  const range = frameRange(spec, zone);
  if (range.error) throw new Error(range.error);
  lives = lives.filter((l) => l.issued >= range.start && l.issued < range.end).sort((a, b) => a.issued - b.issued);
  const missing = lives.filter((l) => l.partial).map((l) => ({ what: 'statements', key: l.key, note: l.notes[0] }));
  return {
    date: frameKey(spec),
    frame: { ...spec, zone, start: range.start, end: range.end },
    zone,
    phenomena: ['TO'],
    loaded: now,
    // A frame still under way, or just over: more warnings or statements may come.
    ongoing: range.end > now - 2 * 3600e3,
    lives,
    event: { keys: lives.map((l) => l.key), box: boxOf(lives.flatMap((l) => l.steps.map((s) => s.polygon)).filter(Boolean)), start: range.start, end: Math.min(range.end, now), left: [] },
    inEvent: lives.map((l) => l.key),
    reports: [],
    scans: [],
    range: { start: range.start, end: Math.min(range.end, now) },
    missing,
  };
}

// ---------- Keeping a loaded event with a project (so it reopens exactly as it was, even while the
// archive is still filling in for a recent day). A gzipped JSON blob in the media store.
export const KEPT_TYPE = 'application/vnd.ws.replay+json';
export const KEPT_VERSION = 1;
export async function packEvent(ev) {
  const json = JSON.stringify({ format: 'outbreak-replay', version: KEPT_VERSION, ev: { ...ev, keptId: undefined } });
  const raw = new Blob([json], { type: 'application/json' });
  if (typeof CompressionStream === 'undefined') return new Blob([json], { type: KEPT_TYPE });
  const gz = await new Response(raw.stream().pipeThrough(new CompressionStream('gzip'))).blob();
  return new Blob([gz], { type: `${KEPT_TYPE};gzip` });
}
export async function unpackEvent(blob) {
  const gz = /gzip/.test(blob.type || '');
  const text = gz ? await new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).text() : await blob.text();
  const d = JSON.parse(text);
  if (d?.format !== 'outbreak-replay' || !d.ev?.lives) throw new Error("This project's kept event couldn't be read.");
  // Report times come back as Dates (as loadStormReports gives them).
  for (const r of d.ev.reports || []) r.time = new Date(r.time);
  return migrateKeys(d.ev);
}

// An event kept before warnings had canonical keys (December 2026) names them without the year:
// each life gets its canonical key (the UTC year of its issuance) and every list naming it follows.
// Already canonical: unchanged. Pure; returns the same event object.
export function migrateKeys(ev) {
  const map = new Map();
  for (const l of ev.lives || []) {
    if (hasYear(l.key)) continue;
    const year = new Date(l.issued).getUTCFullYear();
    const key = `${l.key}.${year}`;
    map.set(l.key, key);
    Object.assign(l, { legacyKey: l.key, key, year });
  }
  if (!map.size) return ev;
  const to = (k) => map.get(k) || k;
  if (ev.event?.keys) ev.event.keys = ev.event.keys.map(to);
  if (ev.inEvent) ev.inEvent = ev.inEvent.map(to);
  if (ev.counted) ev.counted = ev.counted.map(to);
  if (ev.storm) ev.storm = { ...ev.storm, key: to(ev.storm.key), keys: (ev.storm.keys || []).map(to) };
  for (const m of ev.missing || []) if (m.key) m.key = to(m.key);
  return ev;
}

// ---------- One storm of a loaded event (Outbreak Replay's "Storm" choice). From the same loaded
// data, nothing fetched: the storm's warnings (stormChain) are the ones counted and called out;
// other warnings in effect nearby are drawn (so the map never looks unwarned where it wasn't) but
// not counted; the reports, radar scans and gaps are those of the storm's time (with `margin`) and
// area (with `pad` degrees). -> the event, focused, or null when the warning isn't in it.
export function focusStorm(ev, asked, { margin = 30 * 60e3, pad = 0.75, lead = 20 * 60e3 } = {}) {
  // (A project saved before canonical keys names the storm without the year: resolved here.)
  const key = resolveKey(ev.lives, asked)?.key;
  const chain = key && stormChain(ev.lives, key);
  if (!chain) return null;
  const keys = chain.map((l) => l.key);
  const box = boxOf(chain.flatMap((l) => l.steps.map((s) => s.polygon)));
  const start = Math.min(...chain.map((l) => l.issued));
  const end = Math.max(...chain.map((l) => l.ends ?? l.issued));
  const range = { start: start - margin, end: end + margin };
  const area = [box[0] - pad, box[1] - pad, box[2] + pad, box[3] + pad];
  const inArea = ([x, y]) => x >= area[0] && x <= area[2] && y >= area[1] && y <= area[3];
  const near = (l) => l.issued < range.end && (l.ends ?? l.issued) > range.start && l.steps.some((s) => (s.polygon || []).some(inArea));
  const shown = ev.lives.filter((l) => keys.includes(l.key) || near(l)).map((l) => l.key);
  return {
    ...ev,
    storm: { key, keys },
    // (The replay starts `lead` before the first warning: the storm and any report before it.)
    event: { keys, box, start: start - lead, end, left: [] },
    inEvent: shown,
    counted: keys,
    reports: (ev.reports || []).filter((r) => +r.time >= range.start && +r.time <= range.end && inArea([r.lon, r.lat])),
    scans: (ev.scans || []).filter((t) => t >= range.start - 10 * 60e3 && t <= range.end + 10 * 60e3),
    range,
    missing: (ev.missing || []).filter((m) => (m.what === 'radar scan' ? m.at >= range.start && m.at <= range.end : m.key ? shown.includes(m.key) : true)),
  };
}
