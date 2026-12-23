// Radar-estimated hail animation: where hail-sized MESH fell, day by day.
//
// Measures (spec.data.measure):
//   'max'  — the largest estimated hail at each place so far (default)
//   'days' — how many days each place had estimated hail >= threshold
//            (spec.data.threshold inches, default 1): repeat impacts brighten.
// The newest day's swaths glow on top. Statistics:
//   area reached by 1-inch estimated hail: "at least" the sum over cells of
//     each cell's largest single-day area (exact lower bound of the union;
//     summing days would double count repeat impacts);
//   repeat-impact locations: 5 km cells with >= 2 days at the threshold.
// Labels say "radar-estimated" throughout: MESH is not a ground report.

import { createAccumulator } from '../accumulate.js';
import { standardTimeline } from '../controller.js';
import { createDensityPainter } from '../render/density.js';
import { paintHistogram, paintRampLegend, compact, FONT } from '../render/charts.js';
import { rampCss } from '../ramps.js';
import { lonLatToWorld } from '../../projection.js';
import { wherePhrase } from '../region.js';
import { pickMilestones, milestoneAt } from '../milestones.js';

const MM_IN = 25.4;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const fmtDay = (ms) => new Date(ms).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'long', day: 'numeric' });
// Size classes (inches) for the max-size map: Hail Spectrum's bins.
export const SIZE_STOPS = [0.5, 1, 1.5, 2, 2.5, 3, 4];

export function createMeshView(data, spec, { region } = {}) {
  const cells = data.win.cols * data.win.rows;
  const thrIn = spec.data?.threshold ?? 1;
  const thr10 = Math.round(thrIn * MM_IN * 10);
  const accMax = createAccumulator({ cells, frames: data.frames, op: 'max', budgetBytes: 24 << 20 });
  const accDays = createAccumulator({ cells, frames: data.frames, op: 'count', threshold: thr10, budgetBytes: 24 << 20 });
  // Union-area lower bound per completed day count k: sum_c max_{d<k} area1[c,d].
  const areaPrefix = [0];
  {
    const best = new Float64Array(cells);
    let s = 0;
    for (const a of data.area1) {
      for (let i = 0; i < a.idx.length; i++) {
        const v = a.val[i] / 10;
        if (v > best[a.idx[i]]) {
          s += v - best[a.idx[i]];
          best[a.idx[i]] = v;
        }
      }
      areaPrefix.push(s);
    }
  }
  // (a loop: the grid has ~1.4 million cells, too many to spread into Math.max)
  let maxDaysFinal = 2;
  for (const v of accDays.stateAt(data.to).grid) if (v > maxDaysFinal) maxDaysFinal = v;
  const peakPrefix = [0];
  for (const f of data.frames) {
    let p = peakPrefix[peakPrefix.length - 1];
    for (const v of f.val) if (v > p) p = v;
    peakPrefix.push(p);
  }
  // Distinct storm swaths of 1 in+ (Hail Spectrum's clustered EFC swaths, centroid in the area),
  // running per completed day. null once any day so far has no swath file: a partial count would
  // read as a total, so it is not shown at all.
  const swPrefix = [0];
  {
    let ok = true;
    for (const d of data.days.filter((x) => !x.missing)) {
      ok = ok && d.swaths1 != null;
      swPrefix.push(ok ? swPrefix[swPrefix.length - 1] + d.swaths1 : null);
    }
  }
  const busiest = data.days.reduce((b, d) => (d.km2GE1in != null && (!b || d.km2GE1in > b.km2GE1in) ? d : b), null);
  // Highlights (milestones.js): the most widespread day and the largest estimate, scoped to the
  // chosen period. MESH is a radar estimate: the words say "estimated".
  const milestones = (() => {
    const c = [];
    if (busiest && busiest.km2GE1in > 0) c.push({ at: busiest.t0 + 86400000, pr: 5, slide: 0.15, text: `Most widespread day in this period: ${fmtDay(busiest.t0)}, ${Math.round(busiest.km2GE1in).toLocaleString('en-US')} km² under 1-inch+ estimated hail` });
    let pk = -1;
    for (let i = 1; i < peakPrefix.length; i++) if (peakPrefix[i] > peakPrefix[i - 1] && peakPrefix[i] === peakPrefix[peakPrefix.length - 1]) { pk = i - 1; break; }
    if (pk >= 0 && peakPrefix[pk + 1] > 0) c.push({ at: data.frames[pk].t1, pr: 6, text: `Largest radar estimate in this period: ${(peakPrefix[pk + 1] / 10 / MM_IN).toFixed(1)} in, ${fmtDay(data.frames[pk].t0)}` });
    return pickMilestones(c, { from: data.from, to: data.to, maxN: 3, gap: 0.12 });
  })();
  let S = spec;
  const look = () => ({ persist: 1, glow: 0.35, dim: 0.3, outline: true, ...(S.look || {}) });
  const measure = () => S.data?.measure || 'max';
  const painters = new Map();
  const cumNorm = new Float32Array(cells), recentNorm = new Float32Array(cells), recentRaw = new Float32Array(cells);
  let normKey = '';
  const lmax = Math.log(4 / 0.5); // display scale for sizes: 0.5 in .. 4 in (log)
  const sizeNorm = (v10) => (v10 < 127 ? 0 : Math.min(1, 0.06 + (0.94 * Math.log(v10 / 10 / MM_IN / 0.5)) / lmax));

  const view = {
    product: 'mesh',
    data,
    configure(sp) {
      S = sp;
    },
    timeline(sp) {
      return standardTimeline(sp.playback, data.from, data.to, { warp: data.days.map((d) => 0.15 + Math.sqrt(d.km2GE1in || 0)) });
    },
    mapData(el, m) {
      const L = look();
      const k = accMax.countAt(m.data);
      const key = `${k}|${measure()}`;
      if (key !== normKey) {
        if (measure() === 'days') {
          const g = accDays.stateAt(m.data).grid;
          for (let i = 0; i < cells; i++) cumNorm[i] = g[i] ? Math.min(1, 0.12 + (0.88 * (g[i] - 1)) / Math.max(1, maxDaysFinal - 1)) : 0;
        } else {
          const g = accMax.stateAt(m.data).grid;
          for (let i = 0; i < cells; i++) cumNorm[i] = sizeNorm(g[i]);
        }
        normKey = key;
      }
      // The newest day's swaths: brightest while it lands (cosmetic only).
      accMax.recentAt(m.data, Math.max(1, L.persist) * 86400000, recentRaw);
      for (let i = 0; i < cells; i++) recentNorm[i] = recentRaw[i] > 0 ? Math.min(1, sizeNorm(recentRaw[i]) * 0.9) : 0;
      let p = painters.get(el.id);
      if (!p) painters.set(el.id, (p = createDensityPainter()));
      const src = { grid: data.grid, win: data.win, cum: cumNorm, recent: recentNorm, look: { ramp: L.ramp || (measure() === 'days' ? 'viridis' : 'inferno'), opacity: 1, glow: L.glow, recentColor: [255, 244, 214], recentStrength: 0.7 } };
      const out = { dim: L.dim, radar: { paint: (ctx, cam, px, w, h) => p.paint(ctx, cam, w, h, src) }, layers: [] };
      if (L.outline && region?.outline?.length && region.kind !== 'national') {
        const rings = region.outline.map((r) => r.map(lonLatToWorld));
        out.layers.push({ id: 'anim-outline', key: region.label, paint: (c, px) => {
          c.strokeStyle = 'rgba(241,245,249,0.55)';
          c.lineWidth = 1.6;
          c.beginPath();
          for (const ring of rings) ring.forEach((pt, i) => (i ? c.lineTo(...px(pt)) : c.moveTo(...px(pt))));
          c.stroke();
        } });
      }
      return out;
    },
    words(kind, m) {
      const k = accMax.countAt(m.data);
      const place = region?.label || '';
      const first = data.days[0], last = data.days[data.days.length - 1];
      const range = `${fmtDay(first.t0)} – ${fmtDay(last.t0)}, ${new Date(last.t0).getUTCFullYear()}`;
      const repeat = () => {
        const g = accDays.stateAt(m.data).grid;
        let n = 0;
        for (let i = 0; i < cells; i++) if (g[i] >= 2) n++;
        return n;
      };
      switch (kind) {
        case 'kicker':
          return 'RADAR-ESTIMATED HAIL';
        case 'title':
          return `Hail swaths${region?.kind === 'national' ? '' : ` ${wherePhrase(region)}`}, ${range}`;
        case 'subtitle':
          return measure() === 'days' ? `Days with estimated hail of ${thrIn} in or larger, one convective day at a time` : 'The largest hail radar estimated at each place, one convective day (12Z–12Z) at a time';
        case 'place':
          return place;
        case 'range':
          return range;
        case 'date':
          return m.kind === 'intro' ? fmtDay(first.t0) : k ? fmtDay(data.frames[k - 1].t0) : fmtDay(first.t0);
        case 'time':
          return '';
        case 'count':
          return `${Math.round(areaPrefix[k]).toLocaleString('en-US')} km²`;
        case 'countWords':
          return `at least, under estimated hail of 1 in or larger${swPrefix[k] ? ` · ${swPrefix[k].toLocaleString('en-US')} storm swaths` : ''}`;
        case 'largest':
          return peakPrefix[k] ? `Largest estimated: ${(peakPrefix[k] / 10 / MM_IN).toFixed(1)} in` : '';
        case 'repeat':
          return `${repeat().toLocaleString('en-US')} places (5 km) with ${thrIn}-inch estimated hail on 2+ days`;
        case 'busiest':
          return busiest ? `Most widespread day: ${fmtDay(busiest.t0)}, ${Math.round(busiest.km2GE1in).toLocaleString('en-US')} km² of 1-inch+` : '';
        case 'total':
          return `${compact(Math.round(areaPrefix[areaPrefix.length - 1]))} km²`;
        case 'totalWords':
          return 'reached by 1-inch+ estimated hail';
        case 'summary':
          return `Largest radar estimate ${(peakPrefix[peakPrefix.length - 1] / 10 / MM_IN).toFixed(1)} in ${wherePhrase(region)}, ${range}.`;
        case 'milestone':
          if (S.look?.notes === false || m.kind === 'intro' || m.kind === 'outro') return '';
          return milestoneAt(milestones, m.data, { from: data.from, to: data.to, show: 0.16 });
        case 'coverage': {
          const g = data.gaps.filter((x) => x.to <= m.data + 1);
          return g.length ? `Radar data incomplete or missing on ${g.length} day${g.length === 1 ? '' : 's'} so far: not counted as no hail.` : '';
        }
        case 'note':
          return (swPrefix[swPrefix.length - 1] != null ? 'Storm swaths: Hail Spectrum\'s clustering of NCEI footprints, one per storm per convective day (a storm crossing 12Z counts on both days). ' : '') + 'MESH is a radar estimate of the largest hail, not a measurement: it can over- or under-estimate what reached the ground. Ground reports are a separate record.';
        default:
          return '';
      }
    },
    paint(kind, c, box, m, st, k) {
      if (kind === 'legend') {
        if (measure() === 'days') {
          const ticks = [1, 2, 3, 5, 8, 13, 21].filter((t) => t <= maxDaysFinal);
          paintRampLegend(c, box, { ramp: look().ramp || 'viridis', ticks, top: maxDaysFinal, title: `Days with ${thrIn} in+ estimated hail`, family: st.family, color: st.color, muted: st.sub, topPlus: false }, k);
          return;
        }
        // Size classes as stepped swatches.
        c.save();
        const title = 'Largest estimated hail (inches)';
        const size = 14 * k;
        c.font = `600 ${size}px ${st.family || FONT}`;
        c.fillStyle = st.color || '#f1f5f9';
        c.textBaseline = 'top';
        c.fillText(title, box.x, box.y);
        const y = box.y + 24 * k;
        const w = box.w / SIZE_STOPS.length;
        SIZE_STOPS.forEach((s, i) => {
          c.fillStyle = rampCss(look().ramp || 'inferno', sizeNorm(s * MM_IN * 10 + 1));
          c.fillRect(box.x + i * w, y, w - 2 * k, 10 * k);
          c.fillStyle = st.sub || 'rgba(226,232,240,0.75)';
          c.font = `500 ${13 * k}px ${st.family || FONT}`;
          c.fillText(`${s}${i === SIZE_STOPS.length - 1 ? '+' : ''}`, box.x + i * w, y + 15 * k);
        });
        c.restore();
        return;
      }
      if (kind === 'histogram') {
        const bars = data.days.map((d) => (d.missing ? null : d.km2GE1in));
        let shown = 0;
        data.days.forEach((d, i) => {
          if (m.data >= d.t1) shown = i + 1;
          else if (m.data > d.t0 && shown === i) shown = i + (m.data - d.t0) / (d.t1 - d.t0);
        });
        const labels = [];
        let lastMo = -1;
        data.days.forEach((d, i) => {
          const dt = new Date(d.t0);
          if (data.days.length > 40) {
            if (dt.getUTCMonth() !== lastMo) labels.push({ at: i, text: MONTHS[dt.getUTCMonth()] });
            lastMo = dt.getUTCMonth();
          } else labels.push({ at: i, text: `${MONTHS[dt.getUTCMonth()]} ${dt.getUTCDate()}` });
        });
        const pi = busiest ? data.days.indexOf(busiest) : -1;
        paintHistogram(c, box, bars, shown, { color: st.barColor || 'rgba(251,146,60,0.85)', accent: st.accent || '#fff', muted: st.sub, text: st.color, labels, peak: pi >= 0 ? { at: pi, text: `Most widespread: ${Math.round(busiest.km2GE1in).toLocaleString('en-US')} km²` } : null, family: st.family }, k);
      }
    },
    credit() {
      return 'Hail: NOAA MRMS Maximum Estimated Size of Hail (MESH, radar-estimated), daily maxima prepared by Hail Spectrum; gridded by Weather Spectrum (5 km).';
    },
    milestones: () => milestones,
    provenance() {
      return { source: data.source, days: data.days.length, gaps: data.gaps, threshold: thrIn };
    },
    summary() {
      return { area: areaPrefix[areaPrefix.length - 1], peakIn: peakPrefix[peakPrefix.length - 1] / 10 / MM_IN, busiest };
    },
    dispose() {
      for (const p of painters.values()) p.dispose();
      painters.clear();
      accMax.dispose();
      accDays.dispose();
    },
  };
  return view;
}
