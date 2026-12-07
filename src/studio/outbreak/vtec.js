// NWS warning products read into the steps of each warning's life: issued, continued (with a new
// polygon, motion and tags), extended, cancelled in part or in full, expired. Pure: text in, steps out.
//
// A product holds one or more segments, each ended by "$$". A segment's VTEC line names the event
// (office, phenomenon, significance, event number), the action and the times:
//   /O.CON.KJAN.TO.W.0054.000000T0000Z-261206T1015Z/
// and its tail carries the polygon, the storm's position and motion, and the impact tags:
//   LAT...LON 3298 9026 3286 9015 ...      (hundredths of a degree; west longitude)
//   TIME...MOT...LOC 0930Z 230DEG 35KT 3281 9051
//   TORNADO...RADAR INDICATED | OBSERVED
//   TORNADO DAMAGE THREAT...CONSIDERABLE (a PDS warning) | CATASTROPHIC (a tornado emergency)
// A statement with two segments for one warning (CAN for some counties, CON for the rest) is a
// partial cancellation: the warning continues with the CON segment's polygon.

const VTEC = /\/([OTEX])\.(NEW|CON|EXT|EXA|EXB|UPG|CAN|EXP|COR|ROU)\.(\w{4})\.(\w{2})\.(\w)\.(\d{4})\.(\d{6}T\d{4}Z)-(\d{6}T\d{4}Z)\//;

// 261206T1015Z -> ms (UTC); 000000T0000Z (unchanged or already begun) -> null.
export function vtecTime(s) {
  if (!s || s.startsWith('000000')) return null;
  const m = /^(\d\d)(\d\d)(\d\d)T(\d\d)(\d\d)Z$/.exec(s);
  if (!m) return null;
  return Date.UTC(2000 + +m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
}

// The warning's key: counted once by this, whatever happens to it. Event numbers (ETN) start again
// at 0001 every year at 00Z on January 1, so office.phen.sig.etn alone names a different warning
// each year: the canonical key adds the year the event was issued (UTC), 'KOUN.TO.W.0109.2026'.
// Without a year it's the legacy key, 'KOUN.TO.W.0109' (as statements' segments are matched, and as
// projects and kept events saved before December 2026 name warnings); legacy keys still resolve
// (sameWarning, resolveKey).
export const keyOf = ({ office, phen, sig, etn, year }) => `${office}.${phen}.${sig}.${String(etn).padStart(4, '0')}${year ? `.${year}` : ''}`;
// 'KOUN.TO.W.0109.2026' -> 'KOUN.TO.W.0109' (a legacy key is returned as it is).
export const legacyOf = (key) => String(key || '').split('.').slice(0, 4).join('.');
export const hasYear = (key) => String(key || '').split('.').length === 5;
// Do two keys name the same warning? A legacy key matches the canonical key it lacks the year of.
export function sameWarning(a, b) {
  if (!a || !b) return (a || '') === (b || '');
  if (a === b) return true;
  return (!hasYear(a) || !hasYear(b)) && legacyOf(a) === legacyOf(b);
}
// The life a key names among lives: exactly, else (a legacy key) the one warning it can only mean.
// Two lives sharing a legacy key (years apart) make a legacy key ambiguous: null, never a guess.
export function resolveKey(lives, key) {
  if (!key) return null;
  const exact = lives.find((l) => l.key === key);
  if (exact || hasYear(key)) return exact || null;
  const hits = lives.filter((l) => legacyOf(l.key) === key);
  return hits.length === 1 ? hits[0] : null;
}

// "LAT...LON 3298 9026 3286 9015 ..." over several lines -> [[lon, lat], ...] (closed).
export function readPolygon(seg) {
  const m = /LAT\.\.\.LON((?:\s+\d{4,5}\s+\d{4,5})+)/.exec(seg);
  if (!m) return null;
  const n = m[1].trim().split(/\s+/).map(Number);
  const pts = [];
  for (let i = 0; i + 1 < n.length; i += 2) {
    const lat = n[i] / 100;
    let lon = n[i + 1] / 100;
    // West longitudes are written without the sign; past 180 they'd be east (not used in the US).
    lon = -lon;
    pts.push([lon, lat]);
  }
  if (pts.length < 3) return null;
  const [a, z] = [pts[0], pts[pts.length - 1]];
  if (a[0] !== z[0] || a[1] !== z[1]) pts.push([a[0], a[1]]);
  return pts;
}

// "TIME...MOT...LOC 0930Z 230DEG 35KT 3281 9051" -> { at: 'HHMM', dir, kt, points: [[lon, lat]] }.
// (The direction is where the storm is moving FROM, in degrees, as the NWS writes it.)
export function readMotion(seg) {
  const m = /TIME\.\.\.MOT\.\.\.LOC\s+(\d{4})Z\s+(\d{1,3})DEG\s+(\d{1,3})KT((?:\s+\d{4,5}\s+\d{4,5})+)/.exec(seg);
  if (!m) return null;
  const n = m[4].trim().split(/\s+/).map(Number);
  const points = [];
  for (let i = 0; i + 1 < n.length; i += 2) points.push([-n[i + 1] / 100, n[i] / 100]);
  return { at: m[1], from: +m[2], kt: +m[3], points };
}

// The tags as written (null when the segment doesn't carry them).
export function readTags(seg) {
  const t = /^\s*TORNADO\.\.\.(RADAR INDICATED|OBSERVED|POSSIBLE)\s*$/m.exec(seg);
  const d = /^\s*TORNADO DAMAGE THREAT\.\.\.(CONSIDERABLE|CATASTROPHIC)\s*$/m.exec(seg);
  return { tornado: t ? t[1] : null, damage: d ? d[1] : null };
}

// Where the warning says the storm was, in its own words: "* At 706 PM CST, radar indicates a likely
// tornado near Ada, moving..." -> "near Ada"; "...was located 8 miles west of Satartia, or 18 miles
// southeast of Rolling Fork, moving..." -> "8 miles west of Satartia". Only quoted, never made up:
// null when the text doesn't say it this way.
export function readPlace(text) {
  const t = String(text || '').replace(/\s+/g, ' ');
  const m = /\bAt \d{3,4} [AP]M [A-Z]{3}, (.*?)(?:, moving|, stationary| is stationary|\. )/.exec(t);
  if (!m) return null;
  const s = m[1];
  const loc = / located (.+)$/.exec(s);
  const raw = loc ? loc[1] : (/\b((?:near|over) .+)$/.exec(s) || [])[1];
  if (!raw) return null;
  const first = raw.split(/, or /)[0].trim();
  return first.length > 2 && first.length < 60 ? first : null;
}

// One product -> its segments that carry a VTEC line.
export function readProduct(text) {
  const out = [];
  for (const seg of String(text || '').split(/^\$\$/m)) {
    const m = VTEC.exec(seg);
    if (!m) continue;
    const [, , action, office, phen, sig, etn, b, e] = m;
    const ugc = /^([A-Z]{2}[CZ][\d>\-A-Z]+-)\s*$/m.exec(seg);
    out.push({
      key: keyOf({ office, phen, sig, etn: +etn }),
      office,
      phen,
      sig,
      etn: +etn,
      action,
      begins: vtecTime(b),
      ends: vtecTime(e),
      polygon: readPolygon(seg),
      motion: readMotion(seg),
      place: readPlace(seg),
      ...readTags(seg),
      ugc: ugc ? ugc[1] : null,
    });
  }
  return out;
}

const ENDING = new Set(['CAN', 'EXP', 'UPG']);
const base = (id) => String(id || '').replace(/-RR[A-Z]$/, '');

// One warning's record ({ report: {text, valid, product_id}, svs: [...] }, as the IEM gives it)
// -> its life: { key, office, phen, sig, etn, issued, ends, steps: [{ at, kind, polygon, tornado,
// damage, motion, product }], notes }. Steps are in time order; `kind` is 'issued', 'continued',
// 'extended', 'cancelled-part' (some area dropped, the rest continues), 'cancelled', 'expired'.
// A correction replaces the statement it corrects. Nothing is guessed: what a statement doesn't say
// carries forward from the step before, and `notes` lists anything that couldn't be read.
// `key` picks the warning's segments: a key ('KOUN.TO.W.0109'), or { wfo, phen, sig, etn } (the
// office as the IEM index gives it, 'OUN', matches 'KOUN').
export function lifeOf(record, key) {
  const match = !key ? () => true : typeof key === 'string' ? (s) => s.key === legacyOf(key) : (s) => s.office.endsWith(key.wfo) && s.phen === key.phen && s.sig === key.sig && s.etn === +key.etn;
  const notes = [];
  const products = [];
  if (record?.report?.text) products.push({ ...record.report, first: true });
  for (const s of record?.svs || []) products.push(s);
  // Corrections: the latest correction of a product stands for it.
  const byBase = new Map();
  for (const p of products) {
    const k = base(p.product_id) + (p.first ? '#first' : '');
    const prev = byBase.get(k);
    if (!prev || String(p.product_id) > String(prev.product_id)) byBase.set(k, p);
  }
  const chosen = [...byBase.values()].sort((a, b) => Date.parse(a.valid) - Date.parse(b.valid) || (a.first ? -1 : b.first ? 1 : 0));
  if (chosen.length < products.length) notes.push(`${products.length - chosen.length} corrected product(s) replaced by their correction`);

  const steps = [];
  let life = null;
  let cur = null;
  for (const p of chosen) {
    const at = Date.parse(p.valid);
    const segs = readProduct(p.text).filter(match);
    if (!segs.length) {
      notes.push(`${p.product_id}: no segment for this warning`);
      continue;
    }
    const k = segs[0].key;
    if (!life) life = { key: k, office: segs[0].office, phen: segs[0].phen, sig: segs[0].sig, etn: segs[0].etn, issued: null, ends: null };
    const going = segs.filter((s) => !ENDING.has(s.action));
    const ending = segs.filter((s) => ENDING.has(s.action));
    const s = going[0] || ending[0];
    const prev = cur || {};
    const polygon = s.polygon || prev.polygon || null;
    if (!s.polygon) notes.push(`${p.product_id}: no polygon in the ${s.action} segment${prev.polygon ? '; the previous one carries forward' : ''}`);
    let kind;
    if (s.action === 'NEW') kind = 'issued';
    else if (!going.length) kind = ending.some((x) => x.action === 'EXP') ? 'expired' : ending.some((x) => x.action === 'UPG') ? 'upgraded' : 'cancelled';
    else if (ending.length) kind = 'cancelled-part';
    else if (/^EX[TAB]$/.test(s.action)) kind = 'extended';
    else kind = 'continued';
    if (kind === 'issued' && life.issued == null) {
      life.issued = s.begins ?? at;
      life.place = readPlace(p.text);
    }
    if (life.issued == null) {
      // The issuance text is missing: the life starts at the first statement we have.
      life.issued = at;
      notes.push('issuance product missing; the warning starts at its first statement');
    }
    const ends = going.length ? going[0].ends ?? prev.ends ?? null : null;
    cur = {
      at: kind === 'issued' ? life.issued : at,
      kind,
      polygon,
      // Tags: a CON segment states them each time; an ending segment usually doesn't, and then
      // nothing changes. (A statement that drops a tag it had is read as dropping it.)
      tornado: going.length ? s.tornado ?? null : prev.tornado ?? null,
      damage: going.length ? s.damage ?? null : prev.damage ?? null,
      motion: s.motion || null,
      place: going.length ? s.place || null : null,
      ugc: (going[0] || s).ugc || prev.ugc || null,
      ends: going.length ? ends : prev.ends ?? null,
      product: p.product_id,
    };
    if (kind === 'expired') {
      // An expiry statement is sent around the end time; the warning ends at its VTEC end.
      cur.at = Math.max(at, 0);
      cur.ended = s.ends ?? prev.ends ?? at;
    } else if (kind === 'cancelled' || kind === 'upgraded') {
      cur.ended = at;
    }
    steps.push(cur);
    if (cur.ended != null) break;
  }
  if (!life) return null;
  // The canonical key: the year the event was issued, as the loader asked for it (the IEM indexes
  // events by it), else the UTC year of its issuance. A warning issued at 23:50Z on December 31
  // keeps that year after midnight. (Without its issuance text the first statement's time stands in.)
  const year = (key && typeof key === 'object' && +key.year) || (typeof key === 'string' && hasYear(key) && +key.split('.')[4]) || new Date(life.issued).getUTCFullYear();
  life.legacyKey = life.key;
  life.key = keyOf({ ...life, year });
  life.year = year;
  const last = steps[steps.length - 1];
  // Ends: cancelled at its statement, expired at its end time, or (no ending statement) at the
  // last end time it was given.
  life.ends = last?.ended ?? last?.ends ?? null;
  if (last && last.ended == null) notes.push('no ending statement; it ends at its last stated end time');
  if (life.ends == null) notes.push('no end time could be read');
  return { ...life, steps, notes };
}

// The states of a statement's counties: "ARC007-OKC041-060715-" -> ['AR', 'OK'] (a code without
// its state, as in "ARC007-015-", is the previous one's).
export const ugcStates = (ugc) => [...new Set([...String(ugc || '').matchAll(/(?:^|-)([A-Z]{2})[CZ]/g)].map((m) => m[1]))];
