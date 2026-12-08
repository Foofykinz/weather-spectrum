// Pieces for the Remix tests (scripts/test-remix.mjs) and tools: each kind of piece
// as Studio makes it (a customized post, briefing and forecast with every shape's
// layout; a statistics template; an Outbreak Replay).
import { newComposition } from '../src/studio/composition/document.js';
import { postParts, briefingParts, forecastParts } from '../src/studio/composition/convert.js';
import { graphicLayout } from '../src/studio/layouts.js';
import { newForecast } from '../src/studio/forecast/model.js';
import { statsDocument } from '../src/studio/stats/templates.js';
import { replayDocument } from '../src/studio/outbreak/document.js';
import { frameDocument } from '../src/studio/outbreak/frameDocument.js';

export const SHAPES = ['4x5', '1x1', '9x16', '16x9'];
export const VIEW = { w: -103, e: -94, s: 33, n: 38 };

// A customized template, as Studio makes it: the parts in the shape it's in, every other shape's as a variant.
export function partsDoc(kind, make) {
  const L = graphicLayout(kind, '4x5');
  const els = make(L);
  const doc = newComposition({ format: '4x5', kind: kind === 'forecast' ? 'forecast' : 'graphic' });
  const variants = {};
  for (const f of SHAPES.slice(1)) {
    const Lf = graphicLayout(kind, f);
    const pf = make(Lf);
    variants[f] = { size: [Lf.fw, Lf.fh], k: Lf.col.s / L.col.s, boxes: Object.fromEntries(els.map((e, i) => [e.id, pf[i].box])), views: Object.fromEntries(els.filter((e) => e.type === 'map').map((e) => [e.id, { ...VIEW, w: VIEW.w - 1 }])) };
  }
  // (Each shape's elements share the first shape's ids.)
  return { ...doc, canvas: { ...doc.canvas, background: { type: 'solid', color: '#0b1220' } }, variants, elements: els };
}
const fixedIds = (els) => els.map((e, i) => ({ ...e, id: `${e.type}${i}`, ...(e.source?.map ? { source: { ...e.source, map: 'map3' } } : {}) }));
const POST_PARTS = { title: 'Rain totals', subtitle: 'Next 3 days', legendItems: [{ label: '1 in', color: '#22c55e' }, { label: '2 in', color: '#eab308' }, { label: '4 in', color: '#ef4444' }], factLines: ['Heaviest: Ozarks', 'Up to 5 inches', 'Flooding possible'], cityLabels: true };
export const post = () => partsDoc('post', (L) => fixedIds(postParts({ parts: POST_PARTS, layout: L, view: VIEW, style: { bg: '#0b1220' } })));
const BRIEF = { title: 'Tornado Warning', subtitle: 'Cleveland County, OK until 5:45 PM CST', color: '#ff0000', legend: [{ label: 'Tornado Warning', color: '#ff0000' }], factLines: ['Radar indicated rotation'], callouts: [{ text: 'Moore', at: [-97.49, 35.34], box: { x: 600, y: 500, w: 200, h: 70 }, color: '#ff0000' }] };
export function briefing(panes = 0) {
  return partsDoc('briefing', (L) => {
    const parts = { ...BRIEF, ...(panes ? { panes: Array.from({ length: panes }, () => ({})) } : {}) };
    const els = briefingParts({ parts, layout: L, base: graphicLayout('briefing', '4x5'), view: panes ? Array.from({ length: panes }, () => VIEW) : VIEW, style: { bg: '#0b1220' } });
    // Fixed ids: the first map is 'map'; callouts point at it.
    const mapId = els.find((e) => e.type === 'map').id;
    return els.map((e, i) => {
      const id = e.id === mapId ? 'map' : `${e.type}${i}`;
      const out = { ...e, id };
      if (e.source?.map === mapId) out.source = { ...e.source, map: 'map' };
      if (e.type === 'callout') out.map = 'map';
      return out;
    });
  });
}
export function forecast() {
  const fdoc = newForecast('fSevere');
  return partsDoc('forecast', (L) => {
    const els = forecastParts({ doc: fdoc, layout: L, style: { bg: '#0b1220' }, accent: '#38bdf8', backdrop: 'plain', refs: [] });
    const mapId = els.find((e) => e.type === 'map').id;
    return els.map((e, i) => ({ ...e, id: e.id === mapId ? 'fmap' : `${e.type}${i}`, ...(e.source?.map === mapId ? { source: { ...e.source, map: 'fmap' } } : {}) }));
  });
}
export const INFO = { date: '2026-12-05', title: 'December 5–6, 2026', sub: 'Oklahoma, Arkansas and Texas', box: [-101.47, 31.22, -90.15, 36.5], core: [-99, 32, -92, 36], counts: { pds: 4, observed: 20, emergencies: 0, reports: 10 } };
export const replay = (preset = 'broadcast') => replayDocument(preset, '16x9', INFO);
// Tornado warnings in a time frame (a still): its counts, total, busiest hour and note are bound words.
export const FRAME_INFO = { date: 'day5', title: 'December 5, 2026', box: [-100, 30, -90, 37], counts: { observed: 20, pds: 4 }, per: 'hour', states: 4 };
export const frame = (preset = 'numbers', format = '4x5') => frameDocument(preset, format, FRAME_INFO);
export const stats = (id = 'sStrongest') => statsDocument(id, { theme: 'broadcast', year: 2024 }, '4x5');

export const KINDS = { post, briefing: () => briefing(0), radarPanes: () => briefing(2), forecast, replay: () => replay('broadcast'), replayDetailed: () => replay('detailed'), frame: () => frame('numbers'), frameClean: () => frame('clean'), frameBreakdown: () => frame('breakdown'), stats: () => stats('sStrongest'), statsAnnual: () => stats('sAnnual'), statsMonths: () => stats('sMonths') };

