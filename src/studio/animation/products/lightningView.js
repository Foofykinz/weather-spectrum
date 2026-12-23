// Lightning animation view: cumulative GLM flash density with recent activity
// glowing on top, a running count, the date, a progressive histogram, a log
// density legend and a busiest-day marker. Built on loadLightning() data.
//
// Look settings (spec.look):
//   ramp: ramps.js id ('spectrum')       mode: 'both' | 'cumulative' | 'recent'
//   persist: steps a flash glows (3)     glow: 0..1 cosmetic bloom (0.55)
//   opacity: 0..1 (1)                    dim: map darkening under the data (0.3)
//   outline: true (the chosen area's edge)

import { createAccumulator } from '../accumulate.js';
import { activityWeights } from '../timeline.js';
import { standardTimeline } from '../controller.js';
import { createDensityPainter, normalize } from '../render/density.js';
import { scaleTop, logTicks } from '../ramps.js';
import { paintHistogram, paintRampLegend, compact } from '../render/charts.js';
import { lonLatToWorld } from '../../projection.js';
import { wherePhrase } from '../region.js';
import { pickMilestones, milestoneAt, roundCounts, countWord } from '../milestones.js';

const DAY = 86400000;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const fmtDay = (ms, o = {}) => new Date(ms).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'long', day: 'numeric', ...o });

export function createLightningView(data, { region } = {}) {
  const cells = data.win.cols * data.win.rows;
  const acc = createAccumulator({ cells, frames: data.frames, op: 'sum', budgetBytes: 48 << 20 });
  // Running totals per completed frame (reconcile exactly with the grids).
  const prefix = new Float64Array(data.frames.length + 1);
  for (let i = 0; i < data.frames.length; i++) {
    let s = 0;
    for (const v of data.frames[i].val) s += v;
    prefix[i + 1] = prefix[i] + s;
  }
  const final = acc.stateAt(data.to).grid;
  const top = scaleTop(final, 0.995);
  let stepTop = 1;
  {
    const vals = [];
    for (const f of data.frames) for (const v of f.val) vals.push(v);
    stepTop = scaleTop(vals, 0.995);
  }
  const ticks = logTicks(top);
  // Bars: one per day when the span is longer than two days, else one per step.
  const multiDay = data.to - data.from > 2 * DAY;
  const bars = multiDay
    ? data.days.map((d) => ({ t0: Date.parse(`${d.date}T00:00:00Z`), t1: Date.parse(`${d.date}T00:00:00Z`) + DAY, v: d.flashes }))
    : data.steps.map((s) => ({ t0: s.t0, t1: s.t1, v: s.flashes }));
  let peakI = -1;
  bars.forEach((b, i) => {
    if (b.v != null && (peakI < 0 || b.v > bars[peakI].v)) peakI = i;
  });
  const busiestDay = data.days.reduce((best, d) => (d.flashes != null && (!best || d.flashes > best.flashes) ? d : best), null);
  const warp = activityWeights(data.steps.map((s) => s.flashes || 0));
  // What isn't counted: whole days not in the archive, and time with satellite files missing.
  const missingDays = data.days.filter((d) => d.missing).length;
  const missingHours = data.steps.reduce((a, s) => a + (s.coverage != null && s.coverage < 0.999 ? ((s.t1 - s.t0) * (1 - s.coverage)) / 3600000 : 0), 0);
  const coverageWords = (() => {
    const h = Math.round(missingHours);
    const hours = missingHours >= 0.5 ? `about ${h} hour${h === 1 ? '' : 's'} of satellite files missing` : '';
    if (missingDays) return `No archived data for ${missingDays} day${missingDays === 1 ? '' : 's'}${hours ? `, and ${hours}` : ''}: not counted.`;
    return hours ? `Satellite data missing for ${hours.replace(' of satellite files missing', '')}: not counted.` : '';
  })();

  // Highlights (milestones.js), scoped to the chosen period ("of this period" — never a record).
  const milestones = (() => {
    const c = [];
    const hourly = data.stepMinutes <= 60;
    const peakStep = data.steps.reduce((b, st) => (st.flashes != null && (!b || st.flashes > b.flashes) ? st : b), null);
    if (multiDay && busiestDay && busiestDay.flashes > 0) {
      const t0 = Date.parse(`${busiestDay.date}T00:00:00Z`);
      c.push({ at: t0 + DAY, pr: 6, slide: 0.15, text: `Busiest day in this period: ${fmtDay(t0)}, ${Math.round(busiestDay.flashes).toLocaleString('en-US')} flashes` });
    }
    if (hourly && peakStep && peakStep.flashes > 0) {
      const h = (ms) => new Date(ms).toISOString().slice(11, 16);
      c.push({ at: peakStep.t1, pr: 5, text: `Busiest ${data.stepMinutes === 60 ? 'hour' : `${data.stepMinutes} minutes`}: ${fmtDay(peakStep.t0)}, ${h(peakStep.t0)}–${h(peakStep.t1) === '00:00' ? '24:00' : h(peakStep.t1)} UTC, ${Math.round(peakStep.flashes).toLocaleString('en-US')} flashes` });
    }
    // Round counts, when the running total first reaches them (frame ends).
    for (const v of roundCounts(data.total, { max: 2, atLeast: 1000 })) {
      const i = prefix.findIndex((p) => p >= v);
      if (i > 0) c.push({ at: data.frames[i - 1].t1, pr: 2, text: `${countWord(v)} flashes detected` });
    }
    return pickMilestones(c, { from: data.from, to: data.to, maxN: 4, gap: 0.12 });
  })();

  let S = { look: {} };
  const painters = new Map(); // map element id -> density painter (one lookup each)
  let normK = -1;
  const cumNorm = new Float32Array(cells);
  const recentRaw = new Float32Array(cells);
  const recentNorm = new Float32Array(cells);
  const stepMs = data.stepMinutes * 60000;

  const look = () => ({ ramp: 'spectrum', mode: 'both', persist: 3, glow: 0.55, opacity: 1, dim: 0.3, outline: true, ...S.look });
  const complete = (m) => acc.countAt(m.data);
  const throughMs = (m) => {
    const k = complete(m);
    return k ? data.frames[k - 1].t1 : data.from;
  };

  const view = {
    product: 'lightning',
    data,
    configure(spec) {
      S = spec;
    },
    timeline(spec) {
      return standardTimeline(spec.playback, data.from, data.to, { warp });
    },
    stats(m) {
      const k = complete(m);
      return { flashes: prefix[k], through: throughMs(m) };
    },
    mapData(el, m, { box } = {}) {
      const L = look();
      const k = complete(m);
      if (k !== normK) {
        normalize(acc.stateAt(m.data).grid, top, cumNorm);
        normK = k;
      }
      let recent = null;
      if (L.mode !== 'cumulative') {
        const peak = acc.recentAt(m.data, Math.max(1, L.persist) * stepMs, recentRaw);
        if (peak > 0) recent = normalize(recentRaw, stepTop, recentNorm);
      }
      let p = painters.get(el.id);
      if (!p) painters.set(el.id, (p = createDensityPainter()));
      const src = {
        grid: data.grid,
        win: data.win,
        cum: L.mode === 'recent' ? null : cumNorm,
        recent,
        look: { ramp: L.ramp, opacity: L.opacity, glow: L.glow, recentStrength: 1 },
      };
      const out = {
        dim: L.dim,
        radar: { paint: (ctx, cam, px, w, h) => p.paint(ctx, cam, w, h, src) },
        layers: [],
      };
      if (L.outline && region?.outline?.length && region.kind !== 'national') {
        const rings = region.outline.map((r) => r.map(lonLatToWorld));
        out.layers.push({
          id: 'anim-outline',
          key: `${region.label}|${rings.length}`,
          paint: (c, px) => {
            c.lineJoin = 'round';
            c.strokeStyle = 'rgba(241,245,249,0.55)';
            c.lineWidth = 1.6;
            c.beginPath();
            for (const ring of rings) ring.forEach((pt, i) => {
              const [x, y] = px(pt);
              if (i) c.lineTo(x, y);
              else c.moveTo(x, y);
            });
            c.stroke();
          },
        });
      }
      return out;
    },
    words(kind, m) {
      const k = complete(m);
      const thru = throughMs(m);
      const year = new Date(data.from).getUTCFullYear();
      const sameYear = new Date(data.to - 1).getUTCFullYear() === year;
      const range = `${fmtDay(data.from)}${data.to - data.from > DAY ? ` – ${fmtDay(data.to - 1, sameYear ? {} : { year: 'numeric' })}` : ''}, ${new Date(data.to - 1).getUTCFullYear()}`;
      switch (kind) {
        case 'date':
          // The last complete step's day (the moment the counts are "through").
          return m.kind === 'intro' ? fmtDay(data.from) : fmtDay(Math.max(data.from, thru - 1));
        case 'time':
          if (data.stepMinutes >= 1440) return '';
          // The clock is "through" this time; midnight closes the day before (24:00, the date above).
          return thru % 86400000 === 0 && thru > data.from ? '24:00 UTC' : `${new Date(thru).toISOString().slice(11, 16)} UTC`;
        case 'count':
          return Math.round(prefix[k]).toLocaleString('en-US');
        case 'countWords':
          return `flashes detected ${wherePhrase(region)}`;
        case 'range':
          return range;
        case 'place':
          return region?.label || '';
        case 'title':
          return `Lightning ${multiDay ? 'over' : 'on'} ${range}`;
        case 'kicker':
          return 'SATELLITE-DETECTED LIGHTNING';
        case 'subtitle':
          return `Every flash GOES detected${region && region.kind !== 'national' ? ` ${wherePhrase(region)}` : ''}, ${data.stepMinutes >= 1440 ? 'one day at a time' : data.stepMinutes >= 60 ? 'hour by hour' : `${data.stepMinutes} minutes at a time`} (UTC)`;
        case 'busiest':
          return busiestDay ? `Busiest day: ${fmtDay(Date.parse(`${busiestDay.date}T12:00:00Z`))}, ${compact(busiestDay.flashes)} flashes` : '';
        case 'total':
          return compact(data.total);
        case 'totalWords':
          return 'flashes';
        case 'summary':
          return `${Math.round(data.total).toLocaleString('en-US')} flashes detected ${wherePhrase(region)}, ${range}.`;
        case 'milestone':
          if (S.look?.notes === false || m.kind === 'intro' || m.kind === 'outro') return '';
          return milestoneAt(milestones, m.data, { from: data.from, to: data.to, show: 0.14 });
        case 'coverage':
          return coverageWords;
        case 'note':
          return 'Satellite-detected total lightning (in-cloud and cloud-to-ground). GLM sees most flashes, not every one; counts are not comparable with ground-based networks.';
        case 'units':
          return `Flashes per ${data.grid.cellKm} km grid cell`;
        default:
          return '';
      }
    },
    paint(kind, c, box, m, st, k, cfg = {}) {
      const L = look();
      if (kind === 'legend') {
        paintRampLegend(c, box, { ramp: L.ramp, ticks, top, title: st.title ?? `Flashes per ${data.grid.cellKm} km grid cell`, family: st.family, color: st.color, muted: st.sub }, k);
        return;
      }
      if (kind === 'histogram') {
        let shown = 0;
        for (let i = 0; i < bars.length; i++) {
          const b = bars[i];
          if (m.data >= b.t1) shown = i + 1;
          else if (m.data > b.t0) {
            shown = i + (m.data - b.t0) / (b.t1 - b.t0);
            break;
          } else break;
        }
        const labels = [];
        if (multiDay) {
          let lastMonth = -1;
          bars.forEach((b, i) => {
            const d = new Date(b.t0);
            if (bars.length > 62) {
              if (d.getUTCMonth() !== lastMonth) labels.push({ at: i, text: MONTHS[d.getUTCMonth()] });
              lastMonth = d.getUTCMonth();
            } else if (bars.length <= 14 || d.getUTCDate() % 7 === 1) labels.push({ at: i, text: bars.length <= 14 ? `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}` : String(d.getUTCDate()) });
          });
        } else
          bars.forEach((b, i) => {
            const h = new Date(b.t0).getUTCHours();
            if (h % 6 === 0) labels.push({ at: i, text: `${String(h).padStart(2, '0')}Z` });
          });
        const peak = cfg.peak !== false && peakI >= 0 ? { at: peakI, text: multiDay ? `Busiest day, ${MONTHS[new Date(bars[peakI].t0).getUTCMonth()]} ${new Date(bars[peakI].t0).getUTCDate()}: ${compact(bars[peakI].v)}` : `Busiest hour: ${compact(bars[peakI].v)}` } : null;
        paintHistogram(c, box, bars.map((b) => b.v), shown, { color: st.barColor || 'rgba(217,80,166,0.82)', accent: st.accent || '#fff2cf', muted: st.sub, text: st.color, labels, peak, family: st.family }, k);
      }
    },
    credit() {
      const sats = data.satellites.map((s) => s.replace('G', 'GOES-')).join(' and ');
      return `Lightning: NOAA ${sats || 'GOES'} Geostationary Lightning Mapper (satellite-detected flashes, quality-controlled). Gridded by Weather Spectrum (5 km equal-area cells).`;
    },
    milestones: () => milestones,
    provenance() {
      return { source: data.source, measure: data.measure, grid: data.grid.id, units: data.unitsLong, gaps: data.gaps, total: data.total, from: data.from, to: data.to };
    },
    summary() {
      return { total: data.total, busiestDay, top, missingHours };
    },
    dispose() {
      for (const p of painters.values()) p.dispose();
      painters.clear();
      acc.dispose();
    },
  };
  return view;
}
