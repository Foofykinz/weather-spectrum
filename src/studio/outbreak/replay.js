// A loaded replay, frame by frame: the event (archive.js), its radar (radar.js), the clock
// (clock.js) and the drawing (draw.js) together. Studio asks it, for a video time:
// - what a map panel draws (mapData: radar, warnings, reports, and the camera's view if automatic),
// - the words of the replay's text elements (words: clock, date, counts...),
// - and, before an export frame, to have that exact radar scan ready (ready).
//
// settings (kept in the composition as doc.replay): {
//   playback: { open, replay, close, holds, slow },
//   range: { start, end } | null (the event's own, found from the data),
//   look: { warnings: WARNING_LOOK fields, reports: REPORT_LOOK fields, radar: { alpha } },
//   layers: { radar, warnings, reports },
// }

import { at as clockAt, plan, videoAt, lengthOf, DEFAULT_PLAYBACK } from './clock.js';
import { statsAt } from './lifecycle.js';
import { ugcStates } from './vtec.js';
import { warningFrame, paintWarnings, paintReports, paintAll, binsOf, statesOf as statesCounted, KIND_LABEL, WARNING_LOOK } from './draw.js';
import { createRadar } from './radar.js';
import { createCamera } from './camera.js';
import { zoneForStates } from '../zones.js';
import { STATES } from '../../warnings/history.js';

export { DEFAULT_PLAYBACK };
export const DEFAULT_LAYERS = { radar: true, warnings: true, reports: true };

// The states of a warning's counties ("OKC063-123-..." -> OK).
const statesOf = (l) => [...new Set(l.steps.flatMap((s) => ugcStates(s.ugc)))];
// A statement's state for its place: only when all its counties are in one state (a warning over
// two states doesn't say which one its town is in).
export const stateOfUgc = (ugc) => {
  const s = ugcStates(ugc);
  return s.length === 1 ? s[0] : null;
};

// Local clock and date words for an event time in a zone.
export const clockWords = (ms, zone) => new Date(ms).toLocaleTimeString('en-US', { timeZone: zone, hour: 'numeric', minute: '2-digit', timeZoneName: 'short' });
export const dateWords = (ms, zone, style = 'long') =>
  new Date(ms).toLocaleDateString('en-US', style === 'short' ? { timeZone: zone, month: 'short', day: 'numeric' } : { timeZone: zone, weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
const dayOf = (ms, zone) => new Date(ms).toLocaleDateString('en-CA', { timeZone: zone });
const hm = (ms) => {
  const m = Math.max(0, Math.round(ms / 60e3));
  return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
};

export function createReplay(data, settings = {}) {
  const keys = new Set(data.inEvent || data.event?.keys || []);
  const lives = data.lives.filter((l) => keys.has(l.key));
  // Drawn: every tornado warning shown. Counted (and called out): the event's, or one storm's
  // (data.counted: its neighbors are drawn but not counted).
  const drawn = lives.filter((l) => l.phen === 'TO');
  const counted = data.counted ? new Set(data.counted) : null;
  const tornado = counted ? drawn.filter((l) => counted.has(l.key)) : drawn;
  const ev = data.event || { start: data.range.start, end: data.range.end, box: null };
  // (A time frame names its own zone: its day is that zone's midnight to midnight.)
  const zone = data.zone || zoneForStates(tornado.flatMap(statesOf));
  const still = !!data.frame;
  // One radar's scans (Tornado replay: data.siteRadar, tornado/siteRadar.js, made where the event
  // loads), or the national composite's tiles (Outbreak Replay).
  // (The site radar belongs to the loaded event, which disposes it; the composite's tiles to this replay.)
  const site = data.siteRadar || null;
  const radar = site || createRadar({ scans: data.scans });
  const ownsRadar = !site;
  // A map's product at a moment: its own (ref by default), or the one it switches to.
  const productAt = (cfg, t) => (cfg.switch?.to && t >= cfg.switch.at ? cfg.switch.to : cfg.product || 'ref');
  const PRODUCT_NAME = { ref: 'reflectivity', vel: 'velocity', cc: 'correlation coefficient' };
  const reports = (data.reports || []).filter((r) => r.kind?.id === 'tornado');
  let S = {};
  let pb = null;
  let P = null;
  const cameras = new Map(); // mode|aspect|overview -> viewAt (made again when the timing changes)
  const set = (next = {}) => {
    S = { ...next, playback: { ...DEFAULT_PLAYBACK, ...(next.playback || {}) }, layers: { ...DEFAULT_LAYERS, ...(next.layers || {}) }, look: next.look || {} };
    const range = S.range || { start: ev.start, end: ev.end };
    pb = { ...S.playback, start: range.start, end: range.end };
    P = plan(pb);
    cameras.clear();
  };
  set(settings);
  const vOf = (ms) => videoAt(pb, ms, P);
  const crosses = dayOf(pb.start, zone) !== dayOf(pb.end - (still ? 1 : 0), zone);

  // The moment: { part, t, hold, progress }.
  // A still (a time frame) is always its finished moment: every warning issued, the final counts.
  const moment = (v) => (still ? { part: 'close', t: pb.end, into: 0, progress: 1, hold: false, rate: 1 } : clockAt(pb, Math.max(0, v ?? 0), P));
  let lastScan = null; // the scan the last drawn map showed (the clock's radar stamp)
  let waiting = null; // while an export frame is drawn: the scans it still needs
  let drawnScans = []; // (one radar) the scans the frame being exported drew: 'product:time'
  let exportCtl = new AbortController(); // cancel(): an export's waits for scans stop at once
  // An export's radar gaps: scans drawn with tiles the archive couldn't give (scan -> tiles missing).
  // Said with the result; the map there stays blank, never filled from another scan.
  const gaps = new Map();

  // Callouts: one line per significant moment, in the NWS's own terms.
  const significant = () => {
    const out = [];
    for (const l of tornado) {
      let seen = null;
      for (const st of l.steps) {
        // (A tornado replay also says when each warning was issued.)
        const k = st.damage === 'CATASTROPHIC' ? 'emergency' : st.damage === 'CONSIDERABLE' ? 'pds' : st.tornado === 'OBSERVED' ? 'observed' : site && st.kind === 'issued' ? 'issued' : null;
        const rank = { issued: 0, observed: 1, pds: 2, emergency: 3 };
        if (k && (!seen || rank[k] > rank[seen])) {
          seen = k;
          out.push({ at: st.at, life: l, kind: k, place: st.place || (st.kind === 'issued' ? l.place : null), state: stateOfUgc(st.ugc) });
        }
      }
    }
    return out.sort((a, b) => a.at - b.at);
  };
  let sigList = null;
  const calloutAt = (v) => {
    sigList ||= significant();
    const t = moment(v).t;
    // Shown up to 3 seconds of video, and never more than 45 minutes of the event after it. When
    // several are recent, the most serious leads (an emergency, then PDS, then observed), then the newest.
    const RANK = { issued: 0, observed: 1, pds: 2, emergency: 3 };
    let best = null;
    for (const x of sigList) {
      if (x.at > t) break;
      if (v - vOf(x.at) <= (S.look.calloutLen ?? 3) && t - x.at <= 45 * 60e3 && (!best || RANK[x.kind] >= RANK[best.kind])) best = x;
    }
    if (!best) return null;
    const what = { emergency: 'Tornado emergency', pds: 'PDS tornado warning', observed: 'Tornado observed', issued: 'Tornado warning issued' }[best.kind];
    // (The place the statement itself gave at that moment; none rather than an older one.)
    const where = best.place ? ` ${best.place}${best.state ? `, ${best.state}` : ''}` : '';
    return `${what}${where} · ${clockWords(best.at, zone)}`;
  };
  const words = (kind, v, opts = {}) => {
    const m = moment(v);
    const t = m.t;
    const s = statsAt(tornado, t);
    switch (kind) {
      case 'clock':
        return crosses && opts.withDate !== false ? `${dateWords(t, zone, 'short')} · ${clockWords(t, zone)}` : clockWords(t, zone);
      case 'date':
        return dateWords(t, zone);
      case 'elapsed':
        return `${hm(t - pb.start)} elapsed`;
      case 'scan':
        if (site) return lastScan?.scan ? `${site.site.icao} ${PRODUCT_NAME[lastScan.product]} ${clockWords(lastScan.scan, zone)}` : lastScan?.before ? `${site.site.icao}: no scan yet` : `${site.site.icao} loading`;
        return lastScan ? `Radar ${clockWords(lastScan.shown ?? lastScan.scan, zone)}${lastScan.loading ? ' (loading)' : ''}` : 'Radar loading';
      case 'issued':
        return String(s.issued);
      case 'active':
        return String(s.active);
      case 'peak':
        return String(s.peak);
      case 'pds':
        return String(s.pds);
      case 'emergencies':
        return String(s.emergencies);
      case 'observed':
        return String(s.observed);
      case 'reports':
        return String(reports.filter((r) => +r.time <= t).length);
      case 'range':
        return `${clockWords(pb.start, zone)}${crosses ? ` ${dateWords(pb.start, zone, 'short')}` : ''} to ${clockWords(pb.end, zone)}${crosses ? ` ${dateWords(pb.end, zone, 'short')}` : ''}`;
      case 'callout': {
        // The newest significant warning (PDS, emergency, or tornado observed), for 3.5 seconds of
        // video after it: what the NWS called it, where its text placed the storm, when.
        const hit = calloutAt(v);
        return hit || '';
      }
      case 'total':
        return String(statsAt(tornado, pb.end).issued);
      case 'totalWords':
        return statsAt(tornado, pb.end).issued === 1 ? 'tornado warning' : 'tornado warnings';
      case 'summary': {
        // The whole event's counts (each warning once), plainly: warnings, not tornadoes.
        const a = statsAt(tornado, pb.end);
        const n = (x, one, many) => `${x} ${x === 1 ? one : many}`;
        return [a.observed ? `${a.observed} with a tornado observed` : '', a.pds ? n(a.pds, 'PDS warning', 'PDS warnings') : '', a.emergencies ? n(a.emergencies, 'tornado emergency', 'tornado emergencies') : '', `as many as ${a.peak} in effect at once`].filter(Boolean).join(' · ');
      }
      case 'frameLine': {
        // Under a title that already gives the date: "Saturday, midnight to midnight CST".
        const f = data.frame;
        if (f && f.mode !== 'range') return words('frame', v).replace(/^(\w+), [A-Z][a-z]+ \d+, \d{4}, /, '$1, ');
        return words('frame', v);
      }
      case 'frame': {
        // The time frame, in its zone: "Friday, December 5, 2026, midnight to midnight CST", or its ends.
        const f = data.frame;
        if (!f) return '';
        const abbr = new Date(pb.start).toLocaleTimeString('en-US', { timeZone: zone, timeZoneName: 'short' }).split(' ').pop();
        const sofar = data.ongoing && f.end > data.loaded ? `, so far (as of ${clockWords(data.loaded, zone)})` : '';
        if (f.mode !== 'range') return `${dateWords(f.start, zone)}, midnight to midnight ${abbr}${sofar}`;
        const same = dayOf(f.start, zone) === dayOf(f.end - 1, zone);
        const d = (ms) => new Date(ms).toLocaleDateString('en-US', { timeZone: zone, month: 'short', day: 'numeric', year: 'numeric' });
        return same ? `${d(f.start)}, ${clockWords(f.start, zone).replace(/ \S+$/, '')} to ${clockWords(f.end, zone)}${sofar}` : `${d(f.start)}, ${clockWords(f.start, zone).replace(/ \S+$/, '')} to ${d(f.end)}, ${clockWords(f.end, zone)}${sofar}`;
      }
      case 'busiest': {
        // The busiest hour (or day) of the frame: "Busiest hour: 6 PM CST, 14 warnings issued".
        const { bins, per } = binsOf(self, opts.per || 'auto');
        const top = bins.reduce((a, x) => (x.n > (a?.n ?? 0) ? x : a), null);
        if (!top) return '';
        const ties = bins.filter((x) => x.n === top.n).length;
        // An hour as "6 to 7 PM CST" (from the hour's start; "11 AM to 12 PM CST" across noon).
        const hourWords = (ms) => {
          const [h0, ap0, z0] = clockWords(ms, zone).replace(':00', '').split(' ');
          const [h1, ap1] = clockWords(ms + 3600e3, zone).replace(':00', '').split(' ');
          return ap0 === ap1 ? `${h0} to ${h1} ${ap1} ${z0}` : `${h0} ${ap0} to ${h1} ${ap1} ${z0}`;
        };
        const when = per === 'day' ? new Date(top.at).toLocaleDateString('en-US', { timeZone: zone, weekday: 'long', month: 'short', day: 'numeric' }) : `${hourWords(top.at)}${crosses ? `, ${dateWords(top.at, zone, 'short')}` : ''}`;
        return `Busiest ${per}: ${when}, ${top.n} ${top.n === 1 ? 'warning' : 'warnings'} issued${ties > 1 ? ` (tied with ${ties - 1} other${ties > 2 ? 's' : ''})` : ''}`;
      }
      case 'states': {
        const n = statesCounted(self).length;
        return `${n} ${n === 1 ? 'state' : 'states'}`;
      }
      case 'offices': {
        const n = new Set(tornado.map((l) => l.office)).size;
        return `${n} NWS ${n === 1 ? 'office' : 'offices'}`;
      }
      // A tornado replay's event (the event page's own words).
      case 'place':
        return data.tornadoEvent?.place || '';
      case 'eventDate':
        return data.tornadoEvent?.dateText || '';
      case 'rating':
        return data.tornadoEvent?.rating || '';
      case 'note':
        if (still) return `Shaded: the areas warned, as each warning was issued (not the paths of tornadoes). Each warning is counted once, whatever its updates.${data.frame?.state ? ` Warnings that covered part of ${STATES[data.frame.state] || data.frame.state}.` : ''}`;
        return `The shaded areas are where warnings were in effect, not the paths of tornadoes.${drawn.length > tornado.length ? ` Counted: this storm's ${tornado.length === 1 ? 'warning' : `${tornado.length} warnings`}; other warnings nearby are shown, not counted.` : ''}${reports.length ? ' Storm reports are preliminary; NWS damage surveys may differ.' : ''}`;
      default:
        return '';
    }
  };

  const self = {
    lives,
    tornado,
    storm: data.storm || null,
    site,
    tornadoEvent: data.tornadoEvent || null,
    // When the NWS first said a tornado was observed (or a PDS / emergency), else null: where a
    // "debris signature" map switches to correlation coefficient.
    firstObserved() {
      let at = null;
      for (const l of tornado) for (const st of l.steps) if ((st.tornado === 'OBSERVED' || st.damage === 'CONSIDERABLE' || st.damage === 'CATASTROPHIC') && (at == null || st.at < at)) at = st.at;
      return at;
    },
    reports,
    zone,
    radar,
    event: ev,
    still,
    frame: data.frame || null,
    crosses,
    get playback() {
      return pb;
    },
    set,
    length: () => lengthOf(pb),
    moment,
    vOf,
    words,
    stats: (v) => statsAt(tornado, moment(v).t),
    // A map panel's data at video time v. s: size scale; pr: pixel ratio (finer radar tiles).
    mapData(el, v, { s = 1, pr = 1, box = null } = {}) {
      const cfg = el.map.replay || {};
      const L = { ...S.layers, ...(cfg.layers || {}) };
      const m = moment(v);
      const t = m.t;
      const out = { layers: [], radar: null };
      // An automatic camera: the view at this moment, from the map's own view as its overview.
      const mode = cfg.camera?.mode || 'fixed';
      if (mode !== 'fixed' && box?.w > 0 && box?.h > 0) {
        const aspect = box.w / box.h;
        const key = `${mode}|${aspect.toFixed(3)}|${JSON.stringify(el.map.view)}`;
        if (!cameras.has(key)) cameras.set(key, createCamera(self, { mode, overview: el.map.view, aspect }));
        const cam = cameras.get(key);
        if (cam) out.view = cam(v);
      }
      if (L.radar && site) {
        out.dim = cfg.dim ?? 0.25;
        const p = productAt(cfg, t);
        const f = site.pick(p, t);
        // An export frame: the product's scans must be here before it's drawn.
        if (waiting && site.status(p) === 'loading') waiting.push(site.ensure(p).catch(() => {}));
        lastScan = f ? { scan: f.t, product: p } : { product: p, before: site.status(p) === 'ok' };
        if (waiting && f) drawnScans.push(`${p}:${f.t}`);
        if (f) out.radar = { details: f.details, alpha: S.look.radar?.alpha ?? 0.92 };
      } else if (L.radar) {
        out.dim = cfg.dim ?? 0.25;
        out.radar = {
          // (An export calls ready() first, so the exact scan is here and is the one drawn.)
          paint: (ctx, cam, px, w, h) => {
            const p = radar.pick(t, cam, w, h, pr);
            // An export frame: if this isn't the exact scan yet, wait for it and draw again.
            if (waiting && p.want != null && p.shown !== p.want) waiting.push(radar.ensure(t, cam, w, h, pr, { signal: exportCtl.signal }));
            if (waiting && p.shown != null && p.shown === p.want && p.gaps) gaps.set(p.shown, Math.max(gaps.get(p.shown) || 0, p.gaps));
            lastScan = p.want ? { scan: p.want, shown: p.shown, loading: p.loading } : null;
            if (p.list.length) radar.paint(ctx, p.list, cam, px, { alpha: S.look.radar?.alpha ?? 0.9 });
          },
        };
      }
      if (still) {
        if (L.warnings !== false)
          out.layers.push({
            id: 'frame-warnings',
            key: `all|${JSON.stringify(S.look.warnings || {})}|${tornado.length}`,
            paint: (c, px) => paintAll(c, px, tornado, { range: pb, look: S.look.warnings || {}, s }),
          });
        return out;
      }
      if (L.warnings) {
        // The closing shows every area warned (the footprint), unless turned off.
        const wl = { ...(S.look.warnings || {}) };
        if (m.part === 'close' && S.look.closeFootprint !== false) wl.footprint = true;
        const frame = warningFrame(drawn, t, v, vOf, { ...WARNING_LOOK, ...wl });
        out.layers.push({
          id: 'replay-warnings',
          key: `${t}|${v}|${JSON.stringify(wl)}`,
          paint: (c, px) => paintWarnings(c, px, frame, { lives: drawn, t, look: wl, s }),
        });
      }
      if (L.reports && reports.length)
        out.layers.push({ id: 'replay-reports', key: `${t}|${v}`, paint: (c, px) => paintReports(c, px, reports, { t, v, vOf, look: S.look.reports || {}, s }) });
      return out;
    },
    // An export frame: exact() before drawing it, then `await settle()`: true when a map needed a
    // scan that wasn't here yet (now it is: draw the frame again). The file never shows a stand-in.
    exact() {
      waiting = [];
      drawnScans = [];
      radar.release?.(); // the last frame's tiles may be let go again
    },
    // An export starts: its gap list starts empty. cancel(): its waits for scans stop at once.
    startExport() {
      gaps.clear();
      if (exportCtl.signal.aborted) exportCtl = new AbortController();
    },
    cancel() {
      exportCtl.abort();
    },
    // After an export: how many scans were drawn with tiles missing, and how many tiles (0 and 0: none).
    exportGaps: () => ({ scans: gaps.size, tiles: [...gaps.values()].reduce((a, b) => a + b, 0) }),
    // (One radar) which scans the last exported frame drew: a new one has its sharp view drawn
    // for the map before the frame is kept (Studio waits for it).
    drawnKey: () => drawnScans.join(','),
    // A map's product at video time v (a legend follows its map's switch).
    productAt: (cfg, v) => productAt(cfg || {}, moment(v).t),
    async settle() {
      const w = waiting;
      waiting = null;
      if (!w?.length) return false;
      await Promise.all(w);
      return true;
    },
    // The legend's rows for what's on screen (warning kinds that occur in this event, reports).
    legendRows() {
      const kinds = new Set(['warning']);
      for (const l of drawn)
        for (const st of l.steps) {
          if (st.tornado === 'OBSERVED') kinds.add('observed');
          if (st.damage === 'CONSIDERABLE') kinds.add('pds');
          if (st.damage === 'CATASTROPHIC') kinds.add('emergency');
        }
      const rows = ['warning', 'observed', 'pds', 'emergency'].filter((k) => kinds.has(k)).map((k) => ({ kind: k, label: KIND_LABEL[k] }));
      if (reports.length) rows.push({ kind: 'report', label: 'Preliminary tornado report' });
      return rows;
    },
    // Where every piece of the loaded data came from (docs/data-provenance.md), kept with the
    // project whether or not the visible credit is shown or a layer is on: the visible credit is
    // the user's choice, this record isn't. Sources, the products each warning was read from, when
    // it was loaded, what's missing and what this app computed rather than read. Plain JSON.
    provenance() {
      const iso = (ms) => (Number.isFinite(ms) ? new Date(ms).toISOString() : null);
      const scanMissing = [...(data.missing || []), ...(site ? site.missing() : [])].filter((x) => x.what === 'radar scan');
      const te = data.tornadoEvent;
      return {
        format: 'ws-provenance',
        version: 1,
        loadedAt: iso(data.loaded),
        // An event still filling in at the archive: what's here is as of loadedAt.
        archiveAsOf: data.ongoing ? iso(data.loaded) : null,
        range: data.range ? { start: iso(data.range.start), end: iso(data.range.end) } : null,
        sources: [
          {
            id: 'warnings',
            data: 'NWS warnings and their statements (VTEC)',
            publisher: 'National Weather Service',
            via: 'Iowa Environmental Mesonet VTEC archive (mesonet.agron.iastate.edu)',
            shown: !!S.layers.warnings,
            // Each warning by its canonical key, with the products (issuance and statements) read.
            warnings: lives.map((l) => ({ key: l.key, products: l.steps.map((s) => s.product).filter(Boolean), ...(l.partial ? { partial: true } : {}) })),
          },
          site
            ? { id: 'radar', data: `NOAA NEXRAD ${site.level3 ? 'Level III' : 'Level II'}, ${site.site.icao}`, publisher: 'NOAA National Weather Service', via: 'NOAA NEXRAD archive on AWS (Unidata)', shown: !!S.layers.radar, scansMissing: scanMissing.length }
            : still
              ? null
              : { id: 'radar', data: 'NEXRAD base reflectivity national composite (N0Q), every 5 minutes', publisher: 'NOAA National Weather Service', via: 'Iowa Environmental Mesonet radar archive', shown: !!S.layers.radar, scans: (data.scans || []).length, scansMissing: scanMissing.length },
          reports.length ? { id: 'reports', data: 'NWS local storm reports (preliminary)', publisher: 'National Weather Service', via: 'Iowa Environmental Mesonet LSR archive', shown: !!S.layers.reports, count: reports.length } : null,
          te?.sources?.length ? { id: 'facts', data: 'Event facts', sources: te.sources.map((x) => ({ label: x.label, ...(x.url ? { url: x.url } : {}) })) } : null,
        ].filter(Boolean),
        // Computed here from the sources above, not read from them.
        derived: [
          'warnings in effect at each moment, and the counts, from the VTEC times of each issuance and statement',
          'observed, PDS and emergency counts from the tags each statement carried at its time',
          ...(data.storm ? ['the storm: warnings chained by overlap in place and time (stormChain), not an NWS grouping'] : []),
          ...(data.event && !data.frame ? ['the event: warnings grouped by place and time (clusters), not an NWS grouping'] : []),
        ],
        gaps: {
          radarScans: scanMissing.length,
          warningsFromIssuanceOnly: lives.filter((l) => l.partial).map((l) => l.key),
          warningsNotLoaded: (data.missing || []).filter((x) => x.what === 'warnings').map((x) => ({ side: x.side, from: iso(x.from), to: iso(x.to) })),
        },
      };
    },
    // Exactly what's drawn, for the credit.
    credit() {
      const parts = [];
      if (S.layers.radar && site) parts.push(`Radar: NOAA NEXRAD ${site.level3 ? 'Level III' : 'Level II'}, ${site.site.icao}${site.site.name ? ` (${site.site.name})` : ''}, archived scans, each frame one scan at its own time`);
      else if (S.layers.radar && !still) parts.push('Radar: NEXRAD base reflectivity national composite, every 5 minutes (Iowa Environmental Mesonet archive)');
      if (still) parts.push('Warnings: NWS tornado warnings issued in this time frame, with every statement (IEM VTEC archive); areas as issued, not tornado paths');
      else if (S.layers.warnings) parts.push('Warnings: NWS tornado warnings and their statements, at their issued times (IEM VTEC archive); warned areas, not tornado paths');
      if (S.layers.reports && reports.length) parts.push('Reports: NWS local storm reports, preliminary');
      const missing = [...(data.missing || []), ...(site ? site.missing() : [])].filter((x) => x.what === 'radar scan');
      const partial = lives.filter((l) => l.partial).length;
      const notes = [];
      if (missing.length) notes.push(`${missing.length} radar scan${missing.length === 1 ? '' : 's'} missing from the archive (the previous scan stays, with its time)`);
      if (partial) notes.push(`${partial} warning${partial === 1 ? '' : 's'} shown from the issuance only (statements unavailable)`);
      // (Warnings for a stretch the event may run into couldn't be read: said, never filled in.)
      for (const c of (data.missing || []).filter((x) => x.what === 'warnings'))
        notes.push(`warnings ${c.side === 'later' ? `after ${dateWords(c.from, zone, 'short')}, ${clockWords(c.from, zone)}` : `before ${dateWords(c.to, zone, 'short')}, ${clockWords(c.to, zone)}`} could not be loaded; the event may have run ${c.side === 'later' ? 'longer' : 'earlier'}`);
      if (data.ongoing) notes.push(`archive as of ${clockWords(data.loaded, zone)}`);
      const te = data.tornadoEvent;
      if (te?.sources?.length) parts.push(`Facts: ${te.sources.map((x) => x.label).join('; ')}`);
      return `${parts.join('. ')}.${notes.length ? ` ${notes.join('; ')}.` : ''}`;
    },
    // Where most of the warnings were: the middle 80% of their centers each way, as [w, s, e, n]
    // (a tall shape frames this rather than the whole event's box).
    core() {
      const c = tornado.map((l) => {
        const p = l.steps[0]?.polygon || [];
        const xs = p.map((q) => q[0]);
        const ys = p.map((q) => q[1]);
        return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
      }).filter((q) => Number.isFinite(q[0]));
      if (c.length < 3) return ev.box;
      const q = (arr, f) => arr.slice().sort((a, b) => a - b)[Math.min(arr.length - 1, Math.max(0, Math.round(f * (arr.length - 1))))];
      const xs = c.map((p) => p[0]);
      const ys = c.map((p) => p[1]);
      return [q(xs, 0.1) - 0.6, q(ys, 0.1) - 0.6, q(xs, 0.9) + 0.6, q(ys, 0.9) + 0.6];
    },
    // The states warned, most warnings first: "Oklahoma, Texas, Arkansas and Louisiana".
    region(max = 5) {
      const n = new Map();
      for (const l of tornado) for (const st of statesOf(l)) n.set(st, (n.get(st) || 0) + 1);
      const names = [...n.entries()].sort((a, b) => b[1] - a[1]).map(([st]) => STATES[st] || st);
      const shown = names.slice(0, max);
      const more = names.length - shown.length;
      if (more > 0) return `${shown.join(', ')} and ${more} more`;
      return shown.length > 1 ? `${shown.slice(0, -1).join(', ')} and ${shown[shown.length - 1]}` : shown[0] || '';
    },
    // The dates the event covers, in its zone: "December 5, 2026" or "December 5-6, 2026".
    dates() {
      const a = new Date(pb.start);
      const b = new Date(pb.end - (still ? 1 : 0));
      const o = (d, x) => d.toLocaleDateString('en-US', { timeZone: zone, ...x });
      if (!crosses) return o(a, { month: 'long', day: 'numeric', year: 'numeric' });
      if (o(a, { month: 'long' }) === o(b, { month: 'long' })) return `${o(a, { month: 'long', day: 'numeric' })}\u2013${o(b, { day: 'numeric' })}, ${o(b, { year: 'numeric' })}`;
      return `${o(a, { month: 'long', day: 'numeric' })} \u2013 ${o(b, { month: 'long', day: 'numeric', year: 'numeric' })}`;
    },
    dispose() {
      exportCtl.abort();
      if (ownsRadar) radar.dispose();
    },
  };
  return self;
}

// One storm's place, as its first warning gave it: "Siloam Springs, AR" when the statement put the
// storm over or near a place (its state from the statement's counties, or from a storm report at
// that place; none rather than a guess), else null.
export function stormPlace(rp) {
  const l = rp.storm && rp.tornado.find((x) => x.key === rp.storm.key);
  const s = l?.steps[0];
  const m = /^(?:over|near) (.+)$/i.exec(s?.place || l?.place || '');
  if (!m) return null;
  const town = m[1].trim();
  const st = stateOfUgc(s.ugc) || rp.reports.find((x) => String(x.city || '').toLowerCase() === town.toLowerCase())?.st || null;
  return st ? `${town}, ${st}` : town;
}

// The event's own words for titles: "Tornado warnings, December 5, 2026" etc.
export function eventTitle(replay) {
  const z = replay.zone;
  const d = dateWords(replay.playback.start, z);
  return { title: `Tornado warnings, ${d.replace(/^\w+, /, '')}`, date: d };
}
