// Event mode for the broadcast: which warnings take over the screen, in what
// order, and the on-screen narration. The narration only quotes the NWS
// warning itself (location and motion, hazard, source, impacts, towns in the
// path); nothing is written by us.

import { fetchBuffered } from '../utils/fetchTimeout.js';
import { motionOf, arrivalsOf, insideRings, ringsOfGeometry } from '../warnings/facts.js';
const IEM = 'https://mesonet.agron.iastate.edu';

// Serious enough to interrupt the tour. Ordinary severe thunderstorm,
// flood and flash flood warnings stay in the crawl.
export function isEventWorthy(w) {
  const phen = w.type?.phen;
  if (w.danger === 'emergency') return true; // tornado / flash flood emergency
  if (phen === 'TO' || phen === 'EW') return true;
  if (phen === 'SV' && w.danger === 'high') return true; // destructive damage threat
  return false;
}

export function eventRank(w) {
  if (w.danger === 'emergency') return 0;
  if (w.type.phen === 'TO' && w.danger === 'high') return 1; // PDS tornado warning
  if (w.type.phen === 'TO' && w.tornado === 'OBSERVED') return 2;
  if (w.type.phen === 'TO') return 3;
  if (w.type.phen === 'EW') return 4;
  return 5;
}

// Most dangerous first; newest first among equals.
export const sortEvents = (list) => [...list].sort((a, b) => eventRank(a) - eventRank(b) || Date.parse(b.sent || 0) - Date.parse(a.sent || 0));

// Bounding box [[s, w], [n, e]] and center of a warning polygon.
export function boundsOf(geometry) {
  const pts = [];
  const walk = (c) => (typeof c[0] === 'number' ? pts.push(c) : c.forEach(walk));
  walk(geometry.coordinates);
  const lats = pts.map((p) => p[1]);
  const lons = pts.map((p) => p[0]);
  const box = [[Math.min(...lats), Math.min(...lons)], [Math.max(...lats), Math.max(...lons)]];
  return { box, center: [(box[0][0] + box[1][0]) / 2, (box[0][1] + box[1][1]) / 2] };
}

const squash = (s) => s.replace(/\s+/g, ' ').trim();

// Lines quoted from the warning text: [{ label, text }]
export function narration(text) {
  if (!text) return [];
  const lines = [];
  const paras = text.split(/\n\s*\n/).map((p) => p.replace(/^\s*\*\s*/, ''));
  const at = paras.find((p) => /\bAt \d{1,4} ?[AP]M\b/i.test(p));
  if (at) lines.push({ label: 'Storm', text: squash(at) });
  for (const key of ['HAZARD', 'SOURCE', 'IMPACT']) {
    const m = new RegExp(`${key}\\.\\.\\.([\\s\\S]+?)(?=\\n\\s*\\n|\\n\\s*[A-Z]{4,}\\.\\.\\.|$)`).exec(text);
    if (m) lines.push({ label: key[0] + key.slice(1).toLowerCase(), text: squash(m[1]) });
  }
  const near = paras.find((p) => /will be near|Locations impacted include|Other locations impacted/i.test(p));
  if (near) {
    const t = squash(near);
    lines.push({ label: 'In the path', text: t.length > 260 ? `${t.slice(0, t.lastIndexOf(' ', 257))}...` : t });
  }
  return lines;
}

// Past warnings (replay): the polygon archive has no text, so fetch the
// warning's own text and counties from IEM's record of the event.
const pastCache = new Map();
export function pastDetails(w, t) {
  const e = w.event;
  if (!e) return Promise.resolve(null);
  const url = `${IEM}/json/vtec_event.py?wfo=${e.wfo}&year=${e.year}&phenomena=${e.phen}&significance=${e.sig}&etn=${e.etn}`;
  if (!pastCache.has(url)) {
    pastCache.set(
      url,
      fetchBuffered(url)
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null)
    );
  }
  return pastCache.get(url).then((j) => {
    if (!j) return null;
    const ugcs = (j.ugcs || []).filter((u) => Date.parse(u.utc_issue) <= t && Date.parse(u.utc_expire) > t);
    const area = [...new Set((ugcs.length ? ugcs : j.ugcs || []).map((u) => `${u.name}, ${u.ugc.slice(0, 2)}`))].join('; ');
    // The newest statement issued by then (warning or follow-up), else the warning.
    const texts = [j.report, ...(j.svs || [])].filter((x) => x && Date.parse(x.valid) <= t);
    const text = (texts[texts.length - 1] || j.report)?.text || '';
    return { area: area || null, text, valid: texts[texts.length - 1]?.valid || j.report?.valid || null };
  });
}

// ---------- Towns in the path

// The places the warning itself names. NWS warnings and statements list them as
//   "This tornado will be near...  Moore around 450 PM CDT.  Norman around 500 PM CDT."
//   "Locations impacted include...  Moore, Norman, and Noble."
//   "Other locations in the path of this tornado include Lexington and Purcell."
// -> { timed: [{ name, time: '4:50 PM CDT' }], named: [name] }, in the warning's order.
// Times are quoted as the NWS wrote them, not recomputed.
const NOT_A_TOWN = /\b(interstate|mile ?markers?|highway|hwy|route|turnpike|parkway|state park|lake|county|counties|exits?)\b/i;
const splitNames = (s) =>
  s
    .replace(/\.\s*$/, '')
    .split(/\s*,\s*(?:and\s+)?|\s+and\s+/i)
    .map((n) => n.trim())
    .filter((n) => n && n.length <= 40 && !NOT_A_TOWN.test(n));
export function nwsPlaces(text) {
  const timed = [];
  const named = [];
  if (!text) return { timed, named };
  const paras = String(text)
    .split(/\n\s*\n/)
    .map((p) => squash(p.replace(/^\s*\*\s*/, '')));
  for (const p of paras) {
    const near = /will be near\.{2,}\s*(.+)$/i.exec(p);
    if (near) {
      for (const piece of near[1].split(/(?<=\b[AP]M [A-Z]{2,4})\.\s*/)) {
        const m = /^(.+?) around (\d{1,2})(\d{2}) ([AP]M) ([A-Z]{2,4})$/i.exec(piece.trim());
        if (!m) continue;
        const time = `${+m[2]}:${m[3]} ${m[4].toUpperCase()} ${m[5].toUpperCase()}`;
        for (const name of splitNames(m[1])) timed.push({ name, time });
      }
      continue;
    }
    const list = /(?:locations impacted include|other locations (?:in the path of|impacted by) this [a-z ]+? include)\.{0,3}\s*(.+)$/i.exec(p);
    if (list) named.push(...splitNames(list[1]));
  }
  const seen = new Set(timed.map((t) => t.name.toLowerCase()));
  return { timed, named: named.filter((n) => !seen.has(n.toLowerCase()) && (seen.add(n.toLowerCase()), true)) };
}

// The storm motion line of a warning's product text (the archive has no CAP
// motion parameter): "TIME...MOT...LOC 2132Z 234DEG 37KT 3530 9741" (a line of
// storms has more points). valid: the product's issue time, for the date.
// -> the same object as motionOf, or null.
export function motionFromText(text, valid) {
  const m = /TIME\.\.\.MOT\.\.\.LOC\s+(\d{2})(\d{2})Z\s+(\d{1,3})DEG\s+(\d{1,3})KT((?:\s+\d{4}\s+\d{4,5})+)/.exec(String(text || ''));
  const v = valid ? new Date(valid) : null;
  if (!m || !v || Number.isNaN(v.getTime())) return null;
  let at = Date.UTC(v.getUTCFullYear(), v.getUTCMonth(), v.getUTCDate(), +m[1], +m[2]);
  if (at > v.getTime() + 3 * 3600e3) at -= 86400e3; // the storm time was before midnight UTC, the product after
  const nums = m[5].trim().split(/\s+/);
  const pts = [];
  for (let i = 0; i + 1 < nums.length; i += 2) pts.push(`${(+nums[i] / 100).toFixed(2)},${(-nums[i + 1] / 100).toFixed(2)}`);
  return motionOf(`${new Date(at).toISOString()}...storm...${m[3].padStart(3, '0')}DEG...${m[4]}KT...${pts.join(' ')}`);
}

// "4:50 PM CDT" on the day of `ref` (the statement's issue time), as a Date; null for a
// zone it doesn't know. US zones only, as NWS warnings write them.
const ZONE_HOURS = { EST: -5, EDT: -4, CST: -6, CDT: -5, MST: -7, MDT: -6, PST: -8, PDT: -7, AKST: -9, AKDT: -8, HST: -10 };
export function clockOn(time, ref) {
  const m = /^(\d{1,2}):(\d{2}) ([AP]M) ([A-Z]{3,4})$/.exec(time || '');
  const r = ref ? new Date(ref) : null;
  if (!m || !(m[4] in ZONE_HOURS) || !r || Number.isNaN(r.getTime())) return null;
  const off = ZONE_HOURS[m[4]];
  const local = new Date(r.getTime() + off * 3600e3); // the issue time on the zone's wall clock (read as UTC)
  const h = (+m[1] % 12) + (m[3] === 'PM' ? 12 : 0);
  let at = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate(), h, +m[2]) - off * 3600e3;
  if (at < r.getTime() - 12 * 3600e3) at += 86400e3; // past midnight: "1210 AM" in a statement from 11:50 PM
  return new Date(at);
}

// Towns (rows of warnings/towns.js) inside the warning polygon, largest first.
export function townsInside(towns, geometry) {
  const rings = ringsOfGeometry(geometry);
  if (!towns?.length || !rings.length) return [];
  const { box } = boundsOf(geometry);
  const out = towns.filter(([, , lon, lat]) => lat >= box[0][0] && lat <= box[1][0] && lon >= box[0][1] && lon <= box[1][1] && insideRings(rings, lon, lat));
  return out.sort((a, b) => b[4] - a[4]);
}

// The list under "In the path", from the best source there is:
//   1. 'nws-times': the places and times the warning gives (quoted), less times passed
//   2. 'nws':       the places the warning names. Those that are Census towns the
//                   storm is heading for get an estimated time (eta) from the
//                   warning's NWS storm motion (warnings/facts.js arrivalsOf) and
//                   come first, soonest first; the rest follow in the warning's order.
//                   (The NWS names many small communities the Census list doesn't
//                   have, so its list is the fuller one.)
//   3. 'estimate':  no places named: the Census towns the storm is heading for, estimated times
//   4. 'inside':    the largest Census towns inside the warning polygon
// -> { kind, items: [{ name, state?, time?, eta? }], more } or null when there's nothing to list.
// towns: null while the town list loads (or if it didn't); NWS lists don't need it.
export function pathTowns(w, text, towns, { now = new Date(), valid = null, max = 6 } = {}) {
  const { timed, named } = nwsPlaces(text);
  const inside = townsInside(towns, w.geometry);
  // NWS names carry no state: the matching Census town inside the warning gives it,
  // else one just outside (a storm "near Tuskegee"), within about 15 miles of the box.
  const states = new Map();
  const { box } = towns?.length ? boundsOf(w.geometry) : { box: null };
  const pad = 0.25;
  const nearby = box ? towns.filter(([, , lon, lat]) => lat >= box[0][0] - pad && lat <= box[1][0] + pad && lon >= box[0][1] - pad && lon <= box[1][1] + pad) : [];
  for (const [name, state] of [...inside, ...nearby]) if (!states.has(name.toLowerCase())) states.set(name.toLowerCase(), state);
  const withState = (name) => ({ name, state: states.get(name.toLowerCase()) || null });
  const cut = (items, kind) => ({ kind, items: items.slice(0, max), more: Math.max(0, items.length - max) });
  // The warning's own times, less those already passed (a statement can be up to an hour old).
  const issued = valid || w.sent;
  const ahead = timed.filter((t) => {
    const at = clockOn(t.time, issued);
    return !at || at.getTime() >= now.getTime() - 2 * 60e3;
  });
  if (ahead.length) return cut(ahead.map((t) => ({ ...withState(t.name), time: t.time })), 'nws-times');
  const motion = w.motion ? null : motionFromText(text, valid);
  const est = towns?.length ? arrivalsOf(motion ? { ...w, motion } : w, towns, { now, max: 100 }) : null;
  if (named.length) {
    const eta = new Map((est?.list || []).map((t) => [t.name.toLowerCase(), t.eta]));
    const items = named.map((n) => {
      const e = eta.get(n.toLowerCase());
      return e ? { ...withState(n), eta: e } : withState(n);
    });
    const timedFirst = [...items.filter((t) => t.eta).sort((a, b) => a.eta - b.eta), ...items.filter((t) => !t.eta)];
    return cut(timedFirst, 'nws');
  }
  if (est) return cut(est.list.map((t) => ({ name: t.name, state: t.state, eta: t.eta })), 'estimate');
  if (inside.length) return cut(inside.map(([name, state]) => ({ name, state })), 'inside');
  return null;
}
