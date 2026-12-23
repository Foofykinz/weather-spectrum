// Storm-record animations: tornado tracks (accumulating through time, or the
// rating-by-rating reveal) and hail / wind report accumulation.
//
// Honesty rules drawn on screen and in words:
//   - tornado tracks are the recorded start and end points joined by a
//     straight line (SPC/NCEI records), not surveyed damage paths;
//   - hail and wind reports are reports (one storm can make many), placed on
//     their day: the rows have no time of day;
//   - F-scale before Feb 2007, EF-scale after; "Unknown" ratings are their own
//     category, never folded into F0/EF0.

import { standardTimeline } from '../controller.js';
import { buildTimeline } from '../timeline.js';
import { paintHistogram, paintCategoryBars, compact, FONT } from '../render/charts.js';
import { rampCss } from '../ramps.js';
import { RATING_COLORS } from '../../tornadoTracks.js';
import { lonLatToWorld } from '../../projection.js';

const DAY = 86400000;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const fmt = (ms, o = {}) => new Date(ms - 6 * 3600000).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'long', day: 'numeric', ...o });
const UNKNOWN = '#94a3b8';

export const HAIL_CLASSES = [
  { lo: 0, label: 'Under 1 in', color: rampCss('inferno', 0.42) },
  { lo: 1, label: '1 to 1.9 in', color: rampCss('inferno', 0.62) },
  { lo: 2, label: '2 to 2.9 in', color: rampCss('inferno', 0.8) },
  { lo: 3, label: '3 in or larger', color: rampCss('inferno', 0.96) },
];
export const WIND_CLASSES = [
  { lo: 50, label: '58-74 mph', color: rampCss('viridis', 0.45) },
  { lo: 65, label: '75-99 mph', color: rampCss('viridis', 0.75) },
  { lo: 87, label: '100 mph or more', color: rampCss('viridis', 1) },
];
const classOf = (classes, v) => {
  if (!(v > 0)) return null;
  let c = null;
  for (const k of classes) if (v >= k.lo) c = k;
  return c || classes[0];
};
const ktToMph = (kt) => Math.round(kt * 1.15078);

export function createEventsView(rec, spec, { region } = {}) {
  const hazard = rec.hazard;
  const items = rec.items;
  const mode = spec.kind === 'reveal' ? 'reveal' : hazard === 'tornado' ? 'tracks' : 'reports';
  const n = items.length;
  const times = Float64Array.from(items.map((it) => it.t));
  // Items visible at data time ms: binary search on time (all items with t < end of their day... ).
  // Reports have day precision: they appear when the data clock passes the END of their day.
  const showAt = Float64Array.from(items.map((it) => (hazard === 'tornado' && it.timeKnown ? it.t : it.day + DAY)));
  const order = Uint32Array.from(items.map((_, i) => i)).sort((a, b) => showAt[a] - showAt[b]);
  const sortedShow = Float64Array.from(order, (i) => showAt[i]);
  const visibleCount = (ms) => {
    let lo = 0, hi = n;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (sortedShow[mid] <= ms) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };
  // Running statistics in show order (prefix maxima), so any moment is O(log n).
  const sig = (it) => (hazard === 'tornado' ? it.mag >= 2 : hazard === 'hail' ? it.v >= 2 : it.v >= 65);
  const prefixSig = new Uint32Array(n + 1);
  const prefixMax = new Float64Array(n + 1);
  const prefixMaxAt = new Int32Array(n + 1).fill(-1);
  const prefixFat = new Uint32Array(n + 1);
  for (let j = 0; j < n; j++) {
    const it = items[order[j]];
    prefixSig[j + 1] = prefixSig[j] + (sig(it) ? 1 : 0);
    const v = hazard === 'tornado' ? it.mag : hazard === 'wind' && !/^M/.test(it.mt || '') ? -1 : it.v; // wind maxima: measured gusts only
    prefixMax[j + 1] = Math.max(prefixMax[j], v);
    prefixMaxAt[j + 1] = v > prefixMax[j] ? order[j] : prefixMaxAt[j];
    prefixFat[j + 1] = prefixFat[j] + (it.fat || 0);
  }
  // Categories (tornado ratings) with counts.
  const cats = hazard === 'tornado'
    ? [0, 1, 2, 3, 4, 5].map((m) => ({ mag: m, label: `${m}`, color: RATING_COLORS[m], count: items.filter((it) => it.mag === m).length }))
    : (hazard === 'hail' ? HAIL_CLASSES : WIND_CLASSES).map((c) => ({ ...c, count: items.filter((it) => classOf(hazard === 'hail' ? HAIL_CLASSES : WIND_CLASSES, it.v) === c).length }));
  const unknownCount = hazard === 'tornado' ? items.filter((it) => it.mag < 0).length : items.filter((it) => !(it.v > 0)).length;
  const eras = hazard === 'tornado' ? { f: items.some((it) => !it.ef), ef: items.some((it) => it.ef) } : null;
  const scaleWord = eras ? (eras.f && eras.ef ? 'F/EF' : eras.ef ? 'EF' : 'F') : '';
  // Bars: per day for a year or less, per month for longer, per year for decades.
  const span = rec.to - rec.from;
  const barKind = span > 6 * 366 * DAY ? 'year' : span > 400 * DAY ? 'month' : 'day';
  const bars = [];
  {
    const d = new Date(rec.from - 6 * 3600000);
    let y = d.getUTCFullYear(), m = d.getUTCMonth(), dd = d.getUTCDate();
    for (let guard = 0; guard < 40000; guard++) {
      const t0 = Date.UTC(y, barKind === 'year' ? 0 : m, barKind === 'day' ? dd : 1) + 6 * 3600000;
      if (t0 >= rec.to) break;
      let t1;
      if (barKind === 'year') t1 = Date.UTC(y + 1, 0, 1) + 6 * 3600000;
      else if (barKind === 'month') t1 = Date.UTC(y, m + 1, 1) + 6 * 3600000;
      else t1 = t0 + DAY;
      bars.push({ t0, t1, v: 0 });
      const nd = new Date(t1 - 6 * 3600000);
      y = nd.getUTCFullYear(); m = nd.getUTCMonth(); dd = nd.getUTCDate();
    }
    let b = 0;
    for (let j = 0; j < n; j++) {
      const t = items[order[j]].day;
      while (b < bars.length - 1 && t >= bars[b].t1) b++;
      if (bars[b]) bars[b].v++;
    }
  }
  let peakI = -1;
  bars.forEach((b, i) => (peakI < 0 || b.v > bars[peakI].v) && (peakI = i));
  const busiest = peakI >= 0 && bars[peakI].v > 0 ? bars[peakI] : null;

  let S = spec;
  const look = () => ({ persist: 4, glow: 0.5, dim: 0.25, outline: true, ...(S.look || {}) });

  // ---- reveal stages: 'all', then each rating present, then unknown.
  const stages = [];
  if (mode === 'reveal') {
    stages.push({ id: 'all', label: `All ${n.toLocaleString('en-US')} tornadoes` });
    for (const c of cats) stages.push({ id: c.mag, label: `${scaleWord}${c.mag}`, count: c.count });
    if (unknownCount) stages.push({ id: 'unknown', label: 'Unknown rating', count: unknownCount });
  }

  const ratingWord = (m) => (m < 0 ? 'unrated' : `${scaleWord}${m}`);
  const yearsWord = rec.years[0] === rec.years[1] ? `${rec.years[0]}` : `${rec.years[0]}–${rec.years[1]}`;
  const noun = hazard === 'tornado' ? 'tornadoes' : hazard === 'hail' ? 'hail reports' : 'damaging wind reports';

  function stageAt(m) {
    if (mode !== 'reveal') return null;
    if (m.stage == null) return m.kind === 'intro' ? null : { i: stages.length, p: 1, done: true };
    if (m.kind === 'hold' || m.kind === 'outro') return { i: stages.length, p: 1, done: true }; // every rating shown
    return { i: m.stage, p: m.stageProgress, done: false };
  }

  function drawTracks(c, px, m, sc, fade = 1) {
    const L = look();
    const st = stageAt(m);
    const vis = mode === 'reveal' ? n : visibleCount(m.data);
    const persist = Math.max(1, L.persist) * (barKind === 'day' ? DAY : 7 * DAY);
    c.lineCap = 'round';
    // Draw weakest first so the strong tracks sit on top.
    const idxs = mode === 'reveal' ? order : order.subarray(0, vis);
    const list = Array.from(idxs).sort((a, b) => items[a].mag - items[b].mag);
    for (const i of list) {
      const it = items[i];
      let color = it.mag >= 0 ? RATING_COLORS[it.mag] : UNKNOWN;
      let alpha = 0.85, glow = 0;
      if (mode === 'reveal') {
        const myStage = it.mag >= 0 ? stages.findIndex((s) => s.id === it.mag) : stages.findIndex((s) => s.id === 'unknown');
        if (!st) alpha = 0;
        else if (st.done) alpha = 0.85;
        else if (st.i === 0) (color = '#cbd5e1'), (alpha = 0.32 * Math.min(1, st.p * 3));
        else if (myStage < st.i) alpha = 0.55;
        else if (myStage === st.i) (alpha = Math.min(1, 0.3 + st.p * 2.2)), (glow = Math.max(0, 1 - st.p) * 0.9 + 0.2);
        else (color = '#cbd5e1'), (alpha = 0.14);
      } else {
        const age = m.data - showAt[i];
        const fresh = Math.max(0, 1 - age / persist);
        alpha = 0.55 + 0.4 * fresh;
        glow = fresh * L.glow;
      }
      alpha *= fade;
      if (alpha <= 0.01) continue;
      const a = px(lonLatToWorld(it.a));
      const b = it.b ? px(lonLatToWorld(it.b)) : null;
      // Wider at a national scale (short tracks are otherwise hair-thin); the strong stay widest.
      const w = Math.max(1.6 * sc, (1.1 + (it.mag >= 0 ? it.mag : 0) * 0.6) * sc * (region?.kind === 'national' ? 1.35 : 1));
      c.globalAlpha = alpha;
      c.strokeStyle = color;
      c.fillStyle = color;
      if (glow > 0.02) {
        c.shadowColor = color;
        c.shadowBlur = 10 * glow * sc;
      } else c.shadowBlur = 0;
      if (b && Math.hypot(b[0] - a[0], b[1] - a[1]) > 1) {
        c.lineWidth = w;
        c.beginPath();
        c.moveTo(a[0], a[1]);
        c.lineTo(b[0], b[1]);
        c.stroke();
      } else {
        c.beginPath();
        c.arc(a[0], a[1], w * 0.9, 0, Math.PI * 2);
        c.fill();
      }
    }
    c.shadowBlur = 0;
    c.globalAlpha = 1;
  }

  function drawReports(c, px, m, sc) {
    const L = look();
    const vis = visibleCount(m.data);
    const persist = Math.max(1, L.persist) * DAY;
    const classes = hazard === 'hail' ? HAIL_CLASSES : WIND_CLASSES;
    for (let j = 0; j < vis; j++) {
      const it = items[order[j]];
      const cls = classOf(classes, it.v);
      const color = cls ? cls.color : UNKNOWN;
      const age = m.data - showAt[order[j]];
      const fresh = Math.max(0, 1 - age / persist);
      const [x, y] = px(lonLatToWorld(it.p));
      const r = (hazard === 'hail' ? 1.6 + Math.min(4, it.v || 0) * 1.1 : 1.8 + (cls ? classes.indexOf(cls) : 0) * 1.1) * sc * (1 + fresh * 0.7);
      c.globalAlpha = 0.5 + 0.45 * fresh;
      const estimated = hazard === 'wind' && !/^M/.test(it.mt || '');
      if (fresh > 0.05 && L.glow > 0) {
        c.shadowColor = color;
        c.shadowBlur = 12 * fresh * L.glow * sc;
      } else c.shadowBlur = 0;
      c.beginPath();
      c.arc(x, y, r, 0, Math.PI * 2);
      if (estimated) {
        c.strokeStyle = color;
        c.lineWidth = Math.max(1, 1.1 * sc);
        c.stroke();
      } else {
        c.fillStyle = color;
        c.fill();
      }
    }
    c.shadowBlur = 0;
    c.globalAlpha = 1;
  }

  const view = {
    product: hazard,
    mode,
    data: rec,
    configure(sp) {
      S = sp;
    },
    timeline(sp) {
      const pb = sp.playback;
      if (mode === 'reveal') {
        const segs = [];
        if (pb.intro > 0) segs.push({ kind: 'intro', dur: pb.intro });
        stages.forEach((s, i) => segs.push({ kind: 'reveal', stage: i, dur: i === 0 ? pb.all ?? 2.5 : pb.category ?? 2.6 }));
        if (pb.hold > 0) segs.push({ kind: 'hold', dur: pb.hold });
        if (pb.outro > 0) segs.push({ kind: 'outro', dur: pb.outro });
        return buildTimeline(segs);
      }
      const warp = bars.length ? bars.map((b) => 0.15 + Math.sqrt(b.v)) : null;
      return standardTimeline(pb, rec.from, rec.to, { warp });
    },
    mapData(el, m, { s = 1 } = {}) {
      const L = look();
      const out = { dim: L.dim, layers: [] };
      const sc = s;
      // A tornado record is drawn whole, but where states were chosen the part of a cross-border
      // track outside them is dimmed (it still counts once, as the statistics count it).
      const clipRings = mode !== 'reports' && region?.kind === 'states' && region.outline?.length ? region.outline.map((r) => r.map(lonLatToWorld)) : null;
      out.layers.push({
        id: `anim-${mode}`,
        key: `${m.t.toFixed(4)}|${JSON.stringify(L)}`,
        paint: (c, px) => {
          if (mode === 'reports') return drawReports(c, px, m, sc);
          if (!clipRings) return drawTracks(c, px, m, sc);
          const ring = (inside) => {
            c.beginPath();
            if (!inside) c.rect(-1e5, -1e5, 2e5, 2e5);
            for (const r of clipRings) r.forEach((pt, i) => (i ? c.lineTo(...px(pt)) : c.moveTo(...px(pt))));
          };
          c.save();
          ring(false);
          c.clip('evenodd');
          drawTracks(c, px, m, sc, 0.28);
          c.restore();
          c.save();
          ring(true);
          c.clip();
          drawTracks(c, px, m, sc, 1);
          c.restore();
        },
      });
      if (L.outline && region?.outline?.length && region.kind !== 'national') {
        const rings = region.outline.map((r) => r.map(lonLatToWorld));
        out.layers.push({
          id: 'anim-outline',
          key: `${region.label}`,
          paint: (c, px) => {
            c.strokeStyle = 'rgba(241,245,249,0.6)';
            c.lineWidth = 1.6 * sc;
            c.lineJoin = 'round';
            c.beginPath();
            for (const ring of rings) ring.forEach((pt, i) => (i ? c.lineTo(...px(pt)) : c.moveTo(...px(pt))));
            c.stroke();
          },
        });
      }
      return out;
    },
    words(kind, m) {
      const vis = mode === 'reveal' ? n : visibleCount(m.data);
      const st = stageAt(m);
      const place = region?.label || '';
      switch (kind) {
        case 'kicker':
          return hazard === 'tornado' ? (mode === 'reveal' ? 'EVERY TORNADO ON RECORD' : 'TORNADO TRACKS') : hazard === 'hail' ? 'HAIL REPORTS' : 'DAMAGING WIND REPORTS';
        case 'title':
          return mode === 'reveal' ? `${place} tornadoes, ${yearsWord}` : `${yearsWord === String(rec.years[0]) ? `A year of ${noun}` : `${noun[0].toUpperCase()}${noun.slice(1)}, ${yearsWord}`}${region?.kind === 'national' ? '' : ` in ${place}`}`;
        case 'subtitle':
          return mode === 'reveal'
            ? `By rating, ${eras.f && eras.ef ? 'F-scale through Jan 2007, EF-scale since' : eras.ef ? 'Enhanced Fujita scale' : 'Fujita scale'}`
            : hazard === 'tornado'
              ? 'Each track drawn from its recorded start to end point, colored by rating'
              : hazard === 'hail'
                ? 'Each dot a report of hail, sized by the hail, one day at a time'
                : 'Filled: measured gust. Ring: estimated. One day at a time';
        case 'place':
          return place;
        case 'range':
          return rec.years[0] === rec.years[1] ? `${fmt(rec.from)} – ${fmt(rec.to - 1)}, ${rec.years[0]}` : yearsWord;
        case 'date':
          if (mode === 'reveal') return st && !st.done && stages[st.i] ? stages[st.i].label : st?.done ? yearsWord : '';
          return m.kind === 'intro' ? fmt(rec.from) : fmt(Math.min(rec.to - 1, Math.max(rec.from, m.data - 1)), rec.years[0] === rec.years[1] ? {} : { year: 'numeric' });
        case 'time':
          return '';
        case 'count': {
          if (mode === 'reveal') {
            if (!st) return '';
            if (st.done || st.i === 0) return n.toLocaleString('en-US');
            return (stages[st.i].count || 0).toLocaleString('en-US');
          }
          return vis.toLocaleString('en-US');
        }
        case 'countWords':
          if (mode === 'reveal') {
            if (!st || st.done || st.i === 0) return `tornadoes on record${place ? ` in ${place}` : ''}`;
            const s = stages[st.i];
            const share = n ? Math.round(((s.count || 0) / n) * 1000) / 10 : 0;
            return `${s.id === 'unknown' ? 'with no rating recorded' : `rated ${s.label}`} · ${share}% of all`;
          }
          return hazard === 'tornado' ? `tornadoes${prefixSig[vis] ? ` · ${prefixSig[vis].toLocaleString('en-US')} rated ${scaleWord}2 or stronger` : ''}` : hazard === 'hail' ? `hail reports${prefixSig[vis] ? ` · ${prefixSig[vis].toLocaleString('en-US')} of 2 in or larger` : ''}` : `wind reports${prefixSig[vis] ? ` · ${prefixSig[vis].toLocaleString('en-US')} of 75 mph or more` : ''}`;
        case 'busiest':
          if (mode === 'reveal') {
            const top = [...cats].reverse().find((c) => c.count > 0);
            return top ? `Strongest on record: ${top.count} rated ${scaleWord}${top.mag}` : '';
          }
          return busiest ? `Busiest ${barKind}: ${barKind === 'day' ? fmt(busiest.t0) : barKind === 'month' ? new Date(busiest.t0 - 6 * 3600000).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'long', year: 'numeric' }) : new Date(busiest.t0 - 6 * 3600000).getUTCFullYear()}, ${busiest.v.toLocaleString('en-US')} ${noun}` : '';
        case 'total':
          return n.toLocaleString('en-US');
        case 'totalWords':
          return noun;
        case 'largest': {
          const i = prefixMaxAt[vis];
          if (i < 0) return '';
          const it = items[i];
          return hazard === 'hail' ? `Largest so far: ${it.v.toFixed(2).replace(/0$/, '')} in` : hazard === 'wind' ? `Strongest measured gust so far: ${ktToMph(it.v)} mph` : `Strongest so far: ${ratingWord(it.mag)}`;
        }
        case 'coverage':
          return '';
        case 'note':
          return hazard === 'tornado'
            ? `Tracks join each record's start and end points; real paths curve. Source: NOAA Storm Prediction Center / NCEI records.${eras.f && eras.ef ? ' F and EF ratings are different scales.' : ''}`
            : hazard === 'hail'
              ? 'Reports, not storms: one hailstorm can produce many reports. Reports are placed by date; their time of day is not in these records.'
              : 'Reports, not storms: one storm can produce many reports. "Estimated" gusts were judged from damage, not measured.';
        case 'summary':
          return `${n.toLocaleString('en-US')} ${noun}${place ? ` in ${place}` : ''}, ${yearsWord}.`;
        default:
          return '';
      }
    },
    paint(kind, c, box, m, st, k, cfg = {}) {
      if (kind === 'histogram') {
        let shown = 0;
        const t = mode === 'reveal' ? rec.to : m.data;
        for (let i = 0; i < bars.length; i++) {
          if (t >= bars[i].t1) shown = i + 1;
          else if (t > bars[i].t0) {
            shown = i + (t - bars[i].t0) / (bars[i].t1 - bars[i].t0);
            break;
          } else break;
        }
        const labels = [];
        if (barKind === 'day') {
          let last = -1;
          bars.forEach((b, i) => {
            const mo = new Date(b.t0 - 6 * 3600000).getUTCMonth();
            if (mo !== last) labels.push({ at: i, text: MONTHS[mo] });
            last = mo;
          });
        } else if (barKind === 'year') {
          bars.forEach((b, i) => {
            const y = new Date(b.t0 - 6 * 3600000).getUTCFullYear();
            if (y % 10 === 0 || i === 0) labels.push({ at: i, text: String(y) });
          });
        } else
          bars.forEach((b, i) => {
            const d = new Date(b.t0 - 6 * 3600000);
            if (d.getUTCMonth() === 0) labels.push({ at: i, text: String(d.getUTCFullYear()) });
          });
        const peak = cfg.peak !== false && busiest ? { at: peakI, text: `Busiest ${barKind}: ${busiest.v.toLocaleString('en-US')}` } : null;
        paintHistogram(c, box, bars.map((b) => b.v), shown, { color: st.barColor || 'rgba(125,211,252,0.8)', accent: st.accent || '#fff', muted: st.sub, text: st.color, labels, peak, family: st.family || FONT }, k);
        return;
      }
      if (kind === 'categories' || kind === 'legend') {
        const s = stageAt(m);
        const rows = hazard === 'tornado'
          ? [...cats.map((cat) => {
              const si = stages.findIndex((x) => x.id === cat.mag);
              const shown = mode !== 'reveal' ? 1 : !s ? 0 : s.done ? 1 : si < s.i ? 1 : si === s.i ? s.p : 0;
              return { label: `${scaleWord}${cat.mag}`, value: cat.count, color: cat.color, shown, highlight: s && si === s.i };
            }), ...(unknownCount ? [{ label: '?', value: unknownCount, color: UNKNOWN, shown: mode !== 'reveal' ? 1 : s?.done || stages[s?.i]?.id === 'unknown' ? (s.done ? 1 : s.p) : 0 }] : [])]
          : cats.map((cat) => ({ label: cat.label, value: cat.count, color: cat.color, shown: 1 }));
        if (mode !== 'reveal' && kind === 'legend') {
          // A compact swatch key for reports/tracks.
          c.save();
          const size = Math.min(15 * k, box.h / 3);
          c.font = `600 ${size}px ${st.family || FONT}`;
          c.textBaseline = 'middle';
          let x = box.x;
          const y = box.y + box.h / 2;
          for (const r of rows) {
            const label = hazard === 'tornado' ? r.label : r.label;
            c.fillStyle = r.color;
            c.beginPath();
            c.arc(x + size * 0.45, y, size * 0.42, 0, Math.PI * 2);
            c.fill();
            c.fillStyle = st.sub || 'rgba(226,232,240,0.8)';
            c.fillText(label, x + size * 1.15, y);
            x += size * 1.6 + c.measureText(label).width + 10 * k;
            if (x > box.x + box.w - 30 * k) break;
          }
          c.restore();
          return;
        }
        paintCategoryBars(c, box, rows, { family: st.family || FONT, color: st.color, muted: st.sub }, k);
      }
    },
    credit() {
      if (hazard === 'tornado') return `Tornadoes: NOAA Storm Prediction Center / NCEI Storm Events records (${yearsWord}), start and end points.${rec.years[1] > 2025 ? ' Latest year preliminary.' : ''}`;
      return `${hazard === 'hail' ? 'Hail' : 'Wind'} reports: NOAA Storm Prediction Center severe weather database (${yearsWord}).`;
    },
    stats(m) {
      return { count: mode === 'reveal' ? n : visibleCount(m.data) };
    },
    provenance() {
      return { hazard, count: n, years: rec.years, eras };
    },
    summary() {
      return { total: n, cats, unknownCount, busiest };
    },
    dispose() {},
  };
  return view;
}
