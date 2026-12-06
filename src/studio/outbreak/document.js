// The replay's starting compositions: five presets, each laid out for every shape (16:9, 9:16,
// 1:1, 4:5) as that shape's own layout (the same pieces, placed for it; never a cropped
// landscape). Every piece is an ordinary Studio element: the map, text (some bound to the replay:
// the clock, the date, the counts), boxes, the credit and your brand, plus two drawn by the
// replay (the timeline and the legend). The template only places them.
//
// replayDocument(preset, format, info) -> a composition document with doc.replayTemplate
// info: { date, title, sub, box: [w, s, e, n], legend (has PDS, observed, emergency, reports),
//         counts: { pds, observed, emergencies, reports } (for which counters a preset shows) }
// No DOM: tested in Node (scripts/test-outbreak.mjs).

import { newElement, newComposition, SIZES } from '../composition/document.js';
import { DEFAULT_PLAYBACK } from './clock.js';

export const REPLAY_PRESETS = [
  { id: 'cinematic', label: 'Cinematic Outbreak Replay', blurb: 'The map full frame, quiet type, an opening and a closing' },
  { id: 'broadcast', label: 'Broadcast Weather Coverage', blurb: 'A lower third with the clock and the counts' },
  { id: 'minimal', label: 'Minimalist Radar Replay', blurb: 'Radar, warnings and the time. Nothing else' },
  { id: 'detailed', label: 'Detailed Storm Analysis', blurb: 'Every count, the legend and the timeline' },
  { id: 'vertical', label: 'Vertical Social Media Replay', blurb: 'Made for 9:16 first: big type in the safe zones' },
  // (Raw is made for one person: offered only on the owner's own copy (the dev server), never on the site.)
  { id: 'warnings', label: 'Warnings only, no radar', blurb: 'The tornado warnings on the terrain map, steady (no pulse), the whole event held: no words, no opening or closing' },
  { id: 'raw', local: true, label: 'Raw, radar and warnings only', blurb: 'Only the radar and the tornado warnings: no words, no opening or closing, for your own graphics' },
];
export const REPLAY_SHAPES = ['16x9', '9x16', '1x1', '4x5'];
// The replay settings a bare preset sets, whatever they were (laid out fresh or switched to).
export const PRESET_REPLAY = {
  raw: { playback: { open: 0, close: 0 }, layers: { reports: false } },
  warnings: { playback: { open: 0, close: 0 }, layers: { radar: false, reports: false }, look: { warnings: { pulse: 'none' } } },
};
export function withPresetReplay(preset, replay) {
  const o = PRESET_REPLAY[preset];
  if (!o) return replay;
  return {
    ...replay,
    playback: { ...replay.playback, ...o.playback },
    layers: { ...replay.layers, ...(o.layers || {}) },
    look: { ...replay.look, ...(o.look ? { warnings: { ...(replay.look?.warnings || {}), ...o.look.warnings } } : {}) },
  };
}

const FONT = 'inter';
const WHITE = '#f8fafc';
const SOFT = 'rgba(226,232,240,0.78)';
const FAINT = 'rgba(226,232,240,0.62)';
const ACCENT = '#ff3b3b';

// The map's view for a shape: the event's box with room around it, wide enough for the shape.
export function viewFor([w, s, e, n], [W, H], pad = 0.12) {
  const cx = (w + e) / 2;
  const cy = (s + n) / 2;
  const kx = Math.cos((cy * Math.PI) / 180);
  let dx = (e - w) * (1 + pad * 2);
  let dy = (n - s) * (1 + pad * 2);
  // Degrees of longitude per pixel and of latitude per pixel kept in the shape's proportion.
  const aspect = W / H;
  if ((dx * kx) / dy < aspect) dx = (dy * aspect) / kx;
  else dy = (dx * kx) / aspect;
  return { w: +(cx - dx / 2).toFixed(4), e: +(cx + dx / 2).toFixed(4), s: +(cy - dy / 2).toFixed(4), n: +(cy + dy / 2).toFixed(4) };
}

// One preset in one shape: { elements, background, open, close }.
export function replayComposition(preset, [W, H], info) {
  if (preset === 'raw' || preset === 'warnings') return rawComposition([W, H], info, preset);
  const u = Math.min(W, H) / 1080;
  const landscape = W / H > 1.25;
  const tall = H / W > 1.5;
  const pad = (landscape ? 64 : 56) * u;
  const pb = { ...DEFAULT_PLAYBACK, ...(info.playback || {}) };
  const tOpen = pb.open;
  const tClose = pb.open + pb.replay;
  const els = [];
  const add = (type, props) => {
    const e = newElement(type, props);
    els.push(e);
    return e;
  };
  const text = (name, box, words, style = {}, extra = {}) =>
    add('text', { name, box, text: words, ...extra, style: { font: FONT, size: 40 * u, weight: 700, color: WHITE, align: 'left', valign: 'middle', lineHeight: 1.1, letterSpacing: 0, case: 'none', fill: null, padding: 0, radius: 0, stroke: null, strokeW: 0, shadow: true, fit: 'shrink', ...style } });
  const bound = (name, kind, box, style = {}, extra = {}) => text(name, box, '', style, { source: { replay: kind }, ...extra });
  const scrim = (name, box, from, to) =>
    add('rect', { name, box, locked: false, style: { fill: null, stroke: null, strokeW: 0, radius: 0, shadow: false, gradient: { angle: 90, stops: [[0, from], [1, to]] } } });
  const fadeOut = (until) => ({ replayRole: 'open', time: { from: 0, to: until }, anim: { in: { kind: 'none', dur: 0 }, out: { kind: 'fade', dur: 0.6 } } });
  const fadeIn = (from) => ({ replayRole: 'close', time: { from, to: null }, anim: { in: { kind: 'fade', dur: 0.8 }, out: { kind: 'none', dur: 0 } } });

  // ---------- The map: the whole frame (a band in Broadcast's landscape), the event framed for the shape.
  const basemap = preset === 'cinematic' || preset === 'vertical' ? 'terrain' : preset === 'minimal' ? 'night' : 'plain';
  const mapBox = { x: 0, y: 0, w: W, h: H };
  const map = add('map', {
    name: 'Replay map',
    box: mapBox,
    // (A tall shape frames where most warnings were: the whole event's width would leave it mostly empty sky and sea.)
    map: {
      view: viewFor(tall && info.core ? info.core : info.box, [mapBox.w, mapBox.h], tall ? 0.04 : 0.1),
      basemap, look: null, layers: [], link: null, labels: true, stateLabels: preset === 'detailed' || preset === 'broadcast', roads: false,
      // The camera: Cinematic tours the highlights, Vertical follows the warnings (a narrow frame
      // can't hold the whole event), the others hold the regional view.
      replay: { layers: {}, camera: { mode: preset === 'cinematic' ? 'tour' : preset === 'vertical' ? 'follow' : 'fixed' } },
      // City names small and few: the radar and the warnings lead.
      cityScale: preset === 'broadcast' || preset === 'detailed' ? 0.8 : 0.72,
      cityThin: preset === 'detailed' ? 1.4 : preset === 'broadcast' ? 1.8 : 2.4,
    },
    style: { radius: 0, stroke: null, strokeW: 0 },
  });

  // Scrims under the type (for reading, not decoration): top and bottom, dark to clear.
  const topH = (tall ? 420 : landscape ? 230 : 300) * u;
  const botH = (tall ? 560 : landscape ? 250 : 330) * u;
  if (preset !== 'minimal') {
    scrim('Shade, top', { x: 0, y: 0, w: W, h: topH }, 'rgba(3,6,12,0.72)', 'rgba(3,6,12,0)');
    scrim('Shade, bottom', { x: 0, y: H - botH, w: W, h: botH }, 'rgba(3,6,12,0)', 'rgba(3,6,12,0.8)');
  }

  // ---------- Title: the kicker, the date, the states.
  const titleSize = (preset === 'vertical' || tall ? 78 : landscape ? 56 : 64) * u * (preset === 'minimal' ? 0.72 : 1);
  const top = tall ? 150 * u : pad; // 9:16: under the app's top bar
  const titleW = landscape ? W * 0.55 : W - pad * 2;
  text('Kicker', { x: pad, y: top, w: titleW, h: 32 * u }, info.kicker || 'TORNADO WARNINGS', { size: 24 * u, weight: 800, color: ACCENT, letterSpacing: 3 * u, shadow: false });
  text('Title', { x: pad, y: top + 40 * u, w: titleW, h: titleSize * 1.2 }, info.title, { size: titleSize, weight: 800 });
  if (preset !== 'minimal') text('Second line', { x: pad, y: top + 48 * u + titleSize * 1.2, w: titleW, h: 38 * u }, info.sub, { size: 28 * u, weight: 600, color: SOFT });

  // ---------- The clock (event time, local, with the date when the event crosses midnight).
  const clockSize = (preset === 'vertical' || tall ? 84 : preset === 'minimal' ? 46 : 64) * u;
  let clockBox;
  if (landscape) clockBox = { x: W - pad - 620 * u, y: top + 4 * u, w: 620 * u, h: clockSize * 1.2 };
  else if (tall) clockBox = { x: pad, y: top + 48 * u + titleSize * 1.2 + 60 * u, w: W - pad * 2, h: clockSize * 1.2 };
  else clockBox = { x: pad, y: top + 48 * u + titleSize * 1.2 + 52 * u, w: W - pad * 2, h: clockSize * 1.2 };
  bound('Clock', 'clock', clockBox, { size: clockSize, weight: 800, align: landscape ? 'right' : 'left' });
  // The radar scan's own time, small, under the clock (a missing scan shows here).
  bound('Radar time', 'scan', { x: clockBox.x, y: clockBox.y + clockBox.h + 4 * u, w: clockBox.w, h: 30 * u }, { size: 22 * u, weight: 600, color: FAINT, align: landscape ? 'right' : 'left', shadow: false });

  // ---------- Counts: a number over a label, side by side, understated.
  const want = {
    cinematic: ['issued', 'active'],
    broadcast: ['issued', 'active', 'observed', 'pds'],
    minimal: [],
    detailed: ['issued', 'active', 'peak', 'observed', 'pds', 'emergencies', 'reports'],
    vertical: ['issued', 'active', 'observed'],
  }[preset];
  const has = info.counts || {};
  // A count of something the event never had is left out (except in Detailed, which shows all).
  const metrics = want.filter((m) => preset === 'detailed' || !['pds', 'observed', 'emergencies', 'reports'].includes(m) || has[m] > 0);
  const LABEL = { issued: 'Tornado warnings', active: 'In effect now', peak: 'Most at once', observed: 'Tornado-observed warnings', pds: 'PDS warnings', emergencies: 'Tornado emergencies', reports: 'Preliminary reports' };
  const cBottom = H - (tall ? 300 : landscape ? 120 : 150) * u;
  const numSize = (tall ? 92 : landscape ? 64 : 72) * u;
  const per = landscape ? Math.min(250 * u, (W * 0.55) / Math.max(1, metrics.length)) : (W - pad * 2) / Math.max(1, Math.min(4, metrics.length));
  const rows = landscape || metrics.length <= 4 ? 1 : 2;
  const perRow = Math.ceil(metrics.length / rows);
  metrics.forEach((m, i) => {
    const r = Math.floor(i / perRow);
    const c = i % perRow;
    const w0 = landscape ? per : (W - pad * 2) / perRow;
    const x = pad + c * w0;
    const y = cBottom - (rows - r) * (numSize * 1.1 + 44 * u) - (rows - r - 1) * 18 * u;
    // (They step aside for the closing, which says the totals itself.)
    const during = pb.close > 0 && preset !== 'minimal' ? { replayRole: 'replay', time: { from: 0, to: tClose }, anim: { in: { kind: 'none', dur: 0 }, out: { kind: 'fade', dur: 0.5 } } } : {};
    bound(`Count: ${LABEL[m]}`, m, { x, y, w: w0 - 16 * u, h: numSize * 1.1 }, { size: numSize, weight: 800, color: m === 'active' ? '#ff6b6b' : WHITE }, during);
    text(`Label: ${LABEL[m]}`, { x, y: y + numSize * 1.1, w: w0 - 16 * u, h: 34 * u }, LABEL[m], { size: 22 * u, weight: 700, color: SOFT, case: 'upper', letterSpacing: 1.5 * u, shadow: false }, during);
  });

  // ---------- A callout for each significant warning (PDS, emergency, tornado observed), in the
  // NWS's own terms and places, for a few seconds after it.
  if (preset !== 'minimal') {
    const top0 = metrics.length ? cBottom - rows * (numSize * 1.1 + 44 * u) - (rows - 1) * 18 * u : cBottom;
    const cbox = tall ? { x: pad, y: clockBox.y + clockBox.h + 44 * u, w: W - pad * 2, h: 48 * u } : { x: pad, y: top0 - 64 * u, w: landscape ? W * 0.6 : W - pad * 2, h: 46 * u };
    bound('Callout', 'callout', cbox, { size: (tall ? 34 : 30) * u, weight: 800, color: '#ffe4e4' });
  }

  // ---------- Timeline and legend (drawn by the replay).
  if (preset !== 'minimal') {
    const tlY = H - (tall ? 250 : landscape ? 96 : 120) * u;
    add('replay', { name: 'Timeline', box: { x: pad, y: tlY, w: W - pad * 2, h: 40 * u }, replay: { kind: 'timeline' }, style: { color: WHITE, accent: ACCENT, size: 20 * u } });
  }
  if (preset === 'detailed' || preset === 'broadcast' || preset === 'cinematic') {
    const lw = landscape ? 520 * u : W - pad * 2;
    const lh = (preset === 'detailed' ? 150 : 110) * u;
    const lx = landscape ? W - pad - lw : pad;
    const ly = landscape ? H - (preset === 'cinematic' ? 118 : 120) * u - lh - 20 * u : cBottom - (metrics.length ? (rows * (numSize * 1.1 + 44 * u)) + 24 * u : 0) - lh - 10 * u;
    add('replay', { name: 'Legend', box: { x: lx, y: ly, w: lw, h: lh }, replay: { kind: 'legend', radar: preset !== 'cinematic' }, style: { color: SOFT, size: 20 * u } });
  }

  // ---------- Credit and your name, at the foot.
  const footY = H - (tall ? 190 : landscape ? 48 : 92) * u;
  add('credit', { name: 'Data sources', source: { map: map.id, replay: true }, box: { x: pad, y: footY, w: W - pad * 2 - (landscape ? 360 * u : 0), h: 32 * u }, style: { size: 17 * u, weight: 500, color: FAINT, fill: null, align: 'left', padding: 0, fit: 'shrink', radius: 0, font: FONT } });
  text('Your name', landscape ? { x: W - pad - 340 * u, y: footY, w: 340 * u, h: 32 * u } : { x: pad, y: footY + 36 * u, w: W - pad * 2, h: 30 * u }, '', { size: 20 * u, weight: 800, color: SOFT, align: landscape ? 'right' : 'left', shadow: false }, { source: { brand: 'name' } });

  // ---------- Opening and closing (optional: delete them, or set their times).
  if (preset !== 'minimal' && tOpen > 0) {
    const ob = { x: pad, y: H / 2 - 120 * u, w: W - pad * 2, h: 150 * u };
    add('rect', { name: 'Opening shade', box: { x: 0, y: 0, w: W, h: H }, ...fadeOut(tOpen), style: { fill: 'rgba(3,6,12,0.55)', stroke: null, strokeW: 0, radius: 0, shadow: false, gradient: null } });
    text('Opening title', ob, info.title, { size: (tall ? 100 : 92) * u, weight: 800, align: 'center' }, fadeOut(tOpen));
    bound('Opening line', 'range', { x: pad, y: ob.y + ob.h + 12 * u, w: W - pad * 2, h: 48 * u }, { size: 34 * u, weight: 600, color: SOFT, align: 'center' }, fadeOut(tOpen));
  }
  if (preset !== 'minimal' && pb.close > 0) {
    const bigN = (tall ? 220 : 180) * u;
    const cy = H / 2 - bigN * 0.75;
    add('rect', { name: 'Closing shade', box: { x: 0, y: 0, w: W, h: H }, ...fadeIn(tClose), style: { fill: 'rgba(3,6,12,0.5)', stroke: null, strokeW: 0, radius: 0, shadow: false, gradient: null } });
    bound('Closing count', 'total', { x: pad, y: cy, w: W - pad * 2, h: bigN }, { size: bigN, weight: 800, align: 'center' }, fadeIn(tClose));
    bound('Closing count words', 'totalWords', { x: pad, y: cy + bigN, w: W - pad * 2, h: 60 * u }, { size: 44 * u, weight: 700, align: 'center', case: 'upper', letterSpacing: 3 * u }, fadeIn(tClose + 0.2));
    bound('Closing summary', 'summary', { x: pad, y: cy + bigN + 80 * u, w: W - pad * 2, h: (tall ? 110 : 50) * u }, { size: 34 * u, weight: 600, align: 'center', fit: tall ? 'wrap' : 'shrink', lineHeight: 1.25 }, fadeIn(tClose + 0.4));
    bound('Closing note', 'note', { x: pad + (landscape ? W * 0.12 : 0), y: cy + bigN + (tall ? 210 : 150) * u, w: W - pad * 2 - (landscape ? W * 0.24 : 0), h: 80 * u }, { size: 24 * u, weight: 500, color: SOFT, align: 'center', fit: 'wrap', lineHeight: 1.3, shadow: false }, fadeIn(tClose + 0.6));
  }
  return { elements: els, background: { type: 'solid', color: '#05080f' } };
}

// Leaving a bare preset for another: what it set goes back to the usual (timing from the defaults).
export function withoutPresetReplay(preset, replay) {
  const o = PRESET_REPLAY[preset];
  if (!o) return replay;
  const layers = { ...replay.layers };
  for (const k of Object.keys(o.layers || {})) delete layers[k];
  const warnings = { ...(replay.look?.warnings || {}) };
  for (const k of Object.keys(o.look?.warnings || {})) delete warnings[k];
  const playback = { ...replay.playback };
  for (const k of Object.keys(o.playback || {})) playback[k] = DEFAULT_PLAYBACK[k];
  return { ...replay, playback, layers, look: { ...replay.look, warnings } };
}

// Raw: the map alone, the whole frame, held on the event (radar and tornado warnings; no reports,
// no words, no shades). The playback has no opening or closing (PRESET_REPLAY). Made tall, the
// camera follows the warnings (a narrow frame can't hold the whole event); otherwise it holds.
// Warnings only: the same bare frame on the terrain map, no radar, the warnings steady, never moving.
function rawComposition([W, H], info, preset = 'raw') {
  const raw = preset === 'raw';
  const tall = H / W > 1.5;
  const map = newElement('map', {
    name: 'Replay map',
    box: { x: 0, y: 0, w: W, h: H },
    map: {
      view: viewFor(tall && info.core ? info.core : info.box, [W, H], tall ? 0.04 : 0.1),
      basemap: raw ? 'plain' : 'terrain', look: null, layers: [], link: null, labels: true, stateLabels: true, roads: false,
      replay: { layers: {}, camera: { mode: raw && tall ? 'follow' : 'fixed' } },
      cityScale: 0.72, cityThin: 2.4,
    },
    style: { radius: 0, stroke: null, strokeW: 0 },
  });
  return { elements: [map], background: { type: 'solid', color: '#05080f' } };
}

// The opening's and closing's times follow the playback: elements marked replayRole 'open' show
// through the opening, 'close' from the closing on (each keeps its own delay), 'body' between the two
// (the replay's own title, after the opening's). -> patches by id.
export function retime(elements, before, after) {
  const out = {};
  const closeAt = (p) => (p.open || 0) + (p.replay || 0);
  for (const e of elements) {
    if (e.replayRole === 'open' && e.time) out[e.id] = { time: { ...e.time, to: after.open || 0 }, hidden: !(after.open > 0) };
    if (e.replayRole === 'replay' && e.time) out[e.id] = { time: { ...e.time, to: after.close > 0 ? closeAt(after) : null } };
    if (e.replayRole === 'body' && e.time) out[e.id] = { time: { ...e.time, from: after.open > 0 ? Math.max(0, after.open - 0.4) : 0, to: after.close > 0 ? closeAt(after) : null } };
    if (e.replayRole === 'close' && e.time) out[e.id] = { time: { ...e.time, from: closeAt(after) + Math.max(0, (e.time.from ?? 0) - closeAt(before)) }, hidden: !(after.close > 0) };
  }
  return out;
}

// The whole composition: made in `format`, with every other shape's own layout as a variant.
export function replayDocument(preset, format, info) {
  const [w, h] = SIZES[format] || SIZES['16x9'];
  const main = replayComposition(preset, [w, h], info);
  const doc = newComposition({ format, kind: 'video' });
  const tpl = newElement('template', { id: 'template', name: 'Template', locked: true, hidden: true, box: { x: 0, y: 0, w, h } });
  const variants = {};
  for (const f of REPLAY_SHAPES) {
    if (f === format) continue;
    const [fw, fh] = SIZES[f];
    const other = replayComposition(preset, [fw, fh], info);
    if (other.elements.length !== main.elements.length || other.elements.some((e, i) => e.type !== main.elements[i].type)) continue;
    const mapI = main.elements.findIndex((e) => e.type === 'map');
    variants[f] = {
      size: [fw, fh],
      k: Math.min(fw, fh) / Math.min(w, h),
      boxes: Object.fromEntries(main.elements.map((e, i) => [e.id, other.elements[i].box])),
      // Each shape frames the event for itself.
      views: { [main.elements[mapI].id]: other.elements[mapI].map.view },
    };
  }
  return {
    ...doc,
    name: info.title,
    canvas: { ...doc.canvas, background: main.background },
    variants,
    // (storm: one storm of the event, a tornado warning's key; the data stays the whole day's.)
    replay: withPresetReplay(preset, { date: info.date, ...(info.storm ? { storm: info.storm } : {}), preset, playback: { ...DEFAULT_PLAYBACK, ...(info.playback || {}) }, look: {}, layers: {} }),
    replayTemplate: { preset, date: info.date, ...(info.storm ? { storm: info.storm } : {}), ids: main.elements.map((e) => e.id) },
    elements: [tpl, ...main.elements],
  };
}
