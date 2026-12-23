// The Animation Corner controller: one loaded dataset + settings -> what every
// element of the composition shows at video time v.
//
// It implements the contract Studio already drives for Outbreak Replay
// (src/studio/outbreak/replay.js), so preview, scrubbing and MP4 export go
// through Studio's existing paths unchanged:
//   mapData(el, v, { s, pr, box })  -> { layers, radar, dim }   map panels
//   words(kind, v)                  -> string                   bound text
//   paintElement(c, el, box, rc)    -> boolean                  its own elements
//   length(), set(spec), credit(), provenance(), legendRows()
//   startExport(), exact(), settle(), cancel(), exportGaps(), drawnKey()
//
// Product specifics (lightning, tornadoes, reports, hail) live in a *view*
// (products/*View.js): { timeline(spec), mapData(el, m, ctx), words(kind, m),
// paint(kind, c, box, m, style, k), credit(), summary(), dispose() }.
// Everything is a pure function of v given the loaded data: no playback
// history, no clocks, no randomness.

import { buildTimeline } from './timeline.js';

export const DEFAULT_PLAYBACK = { intro: 2.5, run: 20, hold: 1, outro: 5, compress: false };

export function createAnimation(view, spec = {}) {
  let S = normalize(spec);
  let tl = view.timeline(S);
  let disposed = false;

  function normalize(sp) {
    return { ...sp, playback: { ...DEFAULT_PLAYBACK, ...(sp.playback || {}) }, look: { ...(sp.look || {}) } };
  }
  const moment = (v) => {
    const m = tl.at(v);
    m.spec = S;
    return m;
  };

  const self = {
    kind: 'animation',
    product: view.product,
    view,
    still: false,
    site: null, // (Studio's tornado-replay checks; never a radar site here)
    radar: { onChange: () => () => {} }, // (Studio subscribes to replay radar updates)
    get spec() {
      return S;
    },
    get timeline() {
      return tl;
    },
    set(sp) {
      if (disposed || !sp) return;
      S = normalize(sp);
      view.configure?.(S);
      tl = view.timeline(S);
    },
    length: () => tl.total,
    // Where the opening ends and the closing starts (for the spec given, or the current one):
    // the layout times its opening and closing elements from these, whatever the product's
    // timeline is made of (a run, or a reveal's stages).
    phases(sp) {
      return phasesOf(sp ? view.timeline(normalize(sp)) : tl);
    },
    moment,
    vOf: (ms) => tl.videoAt(ms),
    stats: (v) => view.stats?.(moment(v)) || null,
    mapData(el, v, ctx = {}) {
      if (disposed) return { layers: [], radar: null };
      return view.mapData(el, moment(v), ctx);
    },
    words(kind, v) {
      if (disposed) return '';
      return view.words(kind, moment(v)) ?? '';
    },
    // Elements this animation draws itself (histogram, legend, ...).
    paintElement(c, el, box, rc) {
      const kind = el.replay?.kind;
      if (!kind || !String(kind).startsWith('anim-') || disposed) return false;
      view.paint(kind.slice(5), c, box, moment(rc?.time ?? 0), el.style || {}, rc?.k || 1, el.replay);
      return true;
    },
    legendRows: () => view.legendRows?.() || [],
    credit: () => view.credit(),
    provenance: () => view.provenance?.() || null,
    summary: () => view.summary?.() || null,
    // Export protocol: everything is in memory once loaded, so frames are
    // exact as drawn (no waits). Kept for Studio's loop.
    startExport() {},
    exact() {},
    async settle() {
      return false;
    },
    cancel() {},
    exportGaps: () => null,
    drawnKey: () => '',
    dispose() {
      disposed = true;
      view.dispose?.();
    },
  };
  view.configure?.(S);
  return self;
}

export function phasesOf(tl) {
  const intro = tl.segments.find((s) => s.kind === 'intro');
  const outro = tl.segments.find((s) => s.kind === 'outro');
  return { introEnd: intro ? intro.t1 : 0, closeAt: outro ? outro.t0 : tl.total, total: tl.total, hasOutro: !!outro };
}

// Shared helper for views: the standard intro / run / hold / outro timeline.
export function standardTimeline(pb, from, to, { warp = null, extra = [] } = {}) {
  const segs = [];
  if (pb.intro > 0) segs.push({ kind: 'intro', dur: pb.intro });
  segs.push({ kind: 'run', dur: Math.max(1, pb.run), from, to, warp: pb.compress ? warp : null });
  segs.push(...extra);
  if (pb.hold > 0) segs.push({ kind: 'hold', dur: pb.hold });
  if (pb.outro > 0) segs.push({ kind: 'outro', dur: pb.outro });
  return buildTimeline(segs);
}
