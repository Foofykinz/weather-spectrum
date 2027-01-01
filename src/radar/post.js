// Social post maker: a radar image sized for Facebook plus caption drafts.
// Every fact in a caption (warning type, area, end time, hail/wind tags, scan
// time, radar) comes from the NWS alert or the scan itself. Nothing about the
// storms is described beyond what those say.

import { warningsAt, watchesAtPoint } from './providers/warnings';
import { radarMode } from './legends';
import { legendFor } from './palettes';
import { postTheme, logoSize, withAlpha } from '../brand/brand';
import { headerStyle, headerText, headerFill, headerBgLight, drawAccent } from './postHeader';
import { fetchBuffered } from '../utils/fetchTimeout.js';
import { IEM } from '../utils/iem.js';

export const SIZES = [
  { id: 'square', label: 'Square', note: '1080 x 1080', w: 1080, h: 1080 },
  { id: 'landscape', label: 'Wide', note: '1200 x 630', w: 1200, h: 630 },
  { id: 'portrait', label: 'Tall', note: '1080 x 1350', w: 1080, h: 1350 },
];

// Reels / Shorts / TikTok.
export const VERTICAL = { id: 'vertical', label: 'Vertical', note: '1080 x 1920', w: 1080, h: 1920 };

export const STYLES = [
  { id: 'spectrum', label: 'Spectrum', note: 'Navy bars, orange accent' },
  { id: 'alert', label: 'Alert', note: 'Banner in the warning color' },
  { id: 'clean', label: 'Clean', note: 'Full map, small text' },
];

const SYSTEM = 'system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';
// Fonts from Google Fonts, loaded only when picked.
export const FONTS = [
  { id: 'system', label: 'Standard', head: SYSTEM, body: SYSTEM },
  { id: 'oswald', label: 'Oswald', head: '"Oswald"', body: '"Oswald"', css: 'Oswald:wght@400;600;700' },
  { id: 'bebas', label: 'Bebas Neue', head: '"Bebas Neue"', body: SYSTEM, css: 'Bebas+Neue', headWeight: 400 },
  { id: 'inter', label: 'Inter', head: '"Inter"', body: '"Inter"', css: 'Inter:wght@400;600;800', headWeight: 800 },
  { id: 'slab', label: 'Roboto Slab', head: '"Roboto Slab"', body: '"Roboto Slab"', css: 'Roboto+Slab:wght@400;600;700' },
];

export async function loadFont(font) {
  if (!font.css) return true;
  const id = `ws-font-${font.id}`;
  if (!document.getElementById(id)) {
    const link = document.createElement('link');
    link.id = id;
    link.rel = 'stylesheet';
    link.href = `https://fonts.googleapis.com/css2?family=${font.css}&display=swap`;
    const loaded = new Promise((res, rej) => {
      link.onload = res;
      link.onerror = rej;
    });
    document.head.appendChild(link);
    await loaded;
  }
  const w = font.headWeight || 700;
  await Promise.all([document.fonts.load(`${w} 40px ${font.head}`), document.fonts.load(`400 20px ${font.body}`), document.fonts.load(`600 20px ${font.body}`)]);
  return document.fonts.check(`${w} 40px ${font.head}`);
}

// ---------- what's in the picture

// panes: how many radar panels share the map area (dual / quad view): the crop fits one panel.
export function cropFor(snap, size, styleId, header, panes = 1) {
  const { width: W, height: H } = snap.canvas;
  const area = paneAreas(size, styleId, header, panes)[0];
  const aspect = area.w / area.h;
  let cw = W;
  let ch = W / aspect;
  if (ch > H) {
    ch = H;
    cw = H * aspect;
  }
  return { x: (W - cw) / 2, y: (H - ch) / 2, w: cw, h: ch };
}

function rank(w) {
  // Wind / winter alerts (forecast zones) come after the storm warnings:
  // warnings, then watches, then advisories.
  if (w.zone) return 100 + w.type.tier * 20 + w.type.rank;
  return (w.danger === 'emergency' ? -20 : w.danger === 'high' ? -10 : 0) + (w.type?.rank ?? 99);
}

function pointsOf(coords, out = []) {
  if (typeof coords[0] === 'number') out.push(coords);
  else for (const c of coords) pointsOf(c, out);
  return out;
}

// Warnings / watches that are inside the cropped picture: a vertex inside it,
// or a sample point of the picture inside the shape. Wind and winter alerts
// (state.zones) are listed with the warnings, after them.
export function alertsInView(state, snap, crop) {
  const nw = snap.toLatLng(crop.x, crop.y);
  const se = snap.toLatLng(crop.x + crop.w, crop.y + crop.h);
  const inBox = (lat, lon) => lat <= nw.lat && lat >= se.lat && lon >= nw.lng && lon <= se.lng;
  const samples = [];
  for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4; j++) samples.push(snap.toLatLng(crop.x + (crop.w * i) / 4, crop.y + (crop.h * j) / 4));
  const warnings = (state?.warnings || []).filter(
    (w) => pointsOf(w.geometry.coordinates).some(([lon, lat]) => inBox(lat, lon)) || samples.some((p) => warningsAt([w], p.lat, p.lng).length)
  );
  const shapes = state?.shapes;
  const watches = shapes
    ? (state.watches || []).filter(
        (w) =>
          w.ugcs.some((u) => shapes.has(u) && pointsOf(shapes.get(u)).some(([lat, lon]) => inBox(lat, lon))) ||
          samples.some((p) => watchesAtPoint([w], shapes, p.lat, p.lng).length)
      )
    : [];
  const zones = (state?.zones || [])
    .filter((a) => a.shapes.some((g) => pointsOf(g.coordinates).some(([lon, lat]) => inBox(lat, lon))) || samples.some((p) => warningsAt(a.shapes.map((geometry) => ({ geometry })), p.lat, p.lng).length))
    .map((a) => ({ ...a, key: a.id, zone: true }));
  // Same kind of alert: the one at the middle of the picture first, then the
  // one with the biggest numbers (gusts or snow).
  const mid = snap.toLatLng(crop.x + crop.w / 2, crop.y + crop.h / 2);
  const atMid = (w) => (w.zone && warningsAt(w.shapes.map((geometry) => ({ geometry })), mid.lat, mid.lng).length ? 0 : 1);
  const order = (a, b) => rank(a) - rank(b) || (a.zone && b.zone ? atMid(a) - atMid(b) || b.amount - a.amount : 0);
  return { warnings: [...warnings, ...zones].sort(order), watches };
}

// Past warnings: the polygon archive has no county names, so look them up in
// IEM's record of the event (the counties under the warning at time t).
const areaCache = new Map();
export function pastArea(w, t) {
  const e = w.event;
  if (!e) return Promise.resolve(null);
  const url = `${IEM}/json/vtec_event.py?wfo=${e.wfo}&year=${e.year}&phenomena=${e.phen}&significance=${e.sig}&etn=${e.etn}`;
  if (!areaCache.has(url)) {
    areaCache.set(
      url,
      fetchBuffered(url)
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => {
          areaCache.delete(url);
          return null;
        })
    );
  }
  return areaCache.get(url).then((j) => {
    const ugcs = (j?.ugcs || []).filter((u) => Date.parse(u.utc_issue) <= t && Date.parse(u.utc_expire) > t);
    const list = (ugcs.length ? ugcs : j?.ugcs || []).filter((u) => u.name).map((u) => `${u.name}, ${u.ugc.slice(0, 2)}`);
    return list.length ? [...new Set(list)].join('; ') : null;
  });
}

// ---------- text helpers

// Time zone for all post text (undefined = the viewer's own).
export const TIME_ZONES = [
  { id: '', label: 'My time' },
  { id: 'America/New_York', label: 'Eastern' },
  { id: 'America/Chicago', label: 'Central' },
  { id: 'America/Denver', label: 'Mountain' },
  { id: 'America/Phoenix', label: 'Arizona' },
  { id: 'America/Los_Angeles', label: 'Pacific' },
  { id: 'America/Anchorage', label: 'Alaska' },
  { id: 'Pacific/Honolulu', label: 'Hawaii' },
  { id: 'America/Puerto_Rico', label: 'Atlantic' },
];
let tz;
const setTz = (z) => {
  tz = z || undefined;
};
const time = (d) => new Date(d).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', timeZoneName: 'short', timeZone: tz });
const dateLong = (d) => new Date(d).toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: tz });
const dayTime = (d) => new Date(d).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit', timeZoneName: 'short', timeZone: tz });
// End time of an alert: wind / winter alerts run for a day or more, so their
// times carry the weekday.
const endOf = (w) => (w.zone ? dayTime(w.ends) : time(w.ends));
const dateShort = (d) => new Date(d).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric', timeZone: tz });

// Best guess of a radar's time zone from its state (split states use the
// zone most of the state is in). Users can change it.
const STATE_TZ = {
  Eastern: 'CT DE DC FL GA IN KY ME MD MA MI NH NJ NY NC OH PA RI SC VT VA WV',
  Central: 'AL AR IL IA KS LA MN MS MO NE ND OK SD TN TX WI',
  Mountain: 'CO ID MT NM UT WY',
  Arizona: 'AZ',
  Pacific: 'CA NV OR WA',
  Alaska: 'AK',
  Hawaii: 'HI',
  Atlantic: 'PR',
};
export function zoneForStation(station) {
  const st = station?.state;
  const label = Object.keys(STATE_TZ).find((k) => STATE_TZ[k].split(' ').includes(st));
  return label ? TIME_ZONES.find((z) => z.label === label).id : '';
}

// "Osage, OK; Washington, OK" -> "Osage and Washington, OK"
export function bannerText(w) {
  // Wind / winter alerts: the NWS's own WHERE line when it's short enough.
  if (w?.zone && w.where && w.where.length <= 120) return w.where.replace(/\.$/, '');
  if (!w?.area) return '';
  const byState = new Map();
  for (const part of w.area.split(';').map((s) => s.trim()).filter(Boolean)) {
    const m = part.match(/^(.*),\s*([A-Z]{2})$/);
    const [name, st] = m ? [m[1], m[2]] : [part, ''];
    if (!byState.has(st)) byState.set(st, []);
    byState.get(st).push(name);
  }
  const list = (a) => (a.length <= 2 ? a.join(' and ') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`);
  return [...byState].map(([st, names]) => `${list(names)}${st ? `, ${st}` : ''}`).join('; ');
}
export const bannerTime = (w, zone) => {
  setTz(zone);
  if (w?.zone && Date.parse(w.onset) > Date.now()) return `${dayTime(w.onset)} to ${dayTime(w.ends)}`;
  return w?.ends ? `until ${endOf(w)}` : '';
};
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : /(ch|sh|s|x)$/.test(word) ? 'es' : 's'}`;

export function warningName(w) {
  if (w.danger === 'emergency') return w.type.phen === 'FF' ? 'Flash Flood Emergency' : w.type.phen === 'TO' ? 'Tornado Emergency' : w.type.event;
  if (w.danger === 'high' && w.type.phen === 'TO') return 'PDS Tornado Warning';
  return w.type.event;
}

// Where an alert is, for captions: the NWS's own WHERE line for wind / winter
// alerts (first letter lowercased to follow "for"), else the county list.
function placeOf(w, max = 140) {
  if (w.zone && w.where) return w.where.replace(/\.$/, '').replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase());
  return shortArea(w.area, max);
}

function shortArea(area, max = 140) {
  if (!area) return null;
  return area.length > max ? `${area.slice(0, area.lastIndexOf(';', max) > 0 ? area.lastIndexOf(';', max) : max)} and nearby areas` : area;
}

function tagLine(w) {
  if (w.zone) return w.what || ''; // quoted from the NWS alert
  const t = [];
  if (w.tornado === 'OBSERVED') t.push('Tornado observed.');
  else if (w.tornado === 'RADAR INDICATED') t.push('Radar indicated rotation.');
  else if (w.tornado === 'POSSIBLE') t.push('Tornado possible.');
  if (w.hail) t.push(`Hail up to ${w.hail}.`);
  if (w.wind) t.push(`Wind gusts to ${w.wind}.`);
  if (w.danger === 'high' && w.type.phen !== 'TO') t.push('Damage threat: considerable or destructive.');
  return t.join(' ');
}

const ACTION = {
  TO: 'If you are in the warning, go to your safe place now: an interior room on the lowest floor, away from windows.',
  EW: 'If you are in the warning, take shelter now as if for a tornado.',
  SV: 'If you are in the warning, move indoors and stay away from windows.',
  FF: 'Turn around, don’t drown: never drive into flooded roads.',
  FA: 'Avoid flooded areas and never drive into flooded roads.',
  SQ: 'Travel will be dangerous. Delay travel if you can.',
};

function countList(items, name) {
  const counts = new Map();
  for (const it of items) counts.set(name(it), (counts.get(name(it)) || 0) + 1);
  return [...counts].map(([k, n]) => plural(n, k)).join(', ');
}

const productNames = (info, key) => {
  const list = (info.panes?.length ? info.panes.map((p) => p.product) : [info.product]).map((p) => (key === 'short' ? p.short.replace(/^Site /, '') : p.name));
  return list.length > 1 ? `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}` : list[0];
};
function radarLine(info) {
  const where = info.station ? `${info.station.icao} (${info.station.name}, ${info.station.state})` : 'the national radar mosaic';
  return `${productNames(info, 'name')} from ${where}`;
}

export function hashtag(info) {
  const st = info.station?.state;
  return st && /^[A-Z]{2}$/.test(st) ? `#${st.toLowerCase()}wx` : '';
}

// Caption drafts. info: { product, station, time, past, warnings, watches }
export function buildCaptions(info, { link, tags }) {
  setTz(info.tz);
  const t = info.time;
  const ws = info.warnings;
  const top = ws[0];
  const was = info.past;
  const radar = `${radarLine(info)} at ${time(t)}${was ? ` on ${dateShort(t)}` : ''}.`;
  const tail = [
    link ? `Live radar: theweatherspectrum.com/radar` : '',
    'Official warnings: weather.gov',
    tags ? hashtag(info) : '',
  ].filter(Boolean);
  const join = (parts) => [...parts.filter(Boolean), tail.join('\n')].join('\n\n');
  const inEffect = () => {
    const parts = [];
    if (ws.length) parts.push(countList(ws, warningName));
    if (info.watches.length) parts.push(countList(info.watches, (w) => w.type.event));
    return parts.join(', and ');
  };

  const alert = top
    ? join([
        `${warningName(top).toUpperCase()}${top.area ? ` for ${placeOf(top)}` : ''}${
          top.zone && !was && Date.parse(top.onset) > Date.now()
            ? `, ${dayTime(top.onset)} to ${dayTime(top.ends)}`
            : top.ends ? (was ? `, in effect until ${endOf(top)}` : ` until ${endOf(top)}`) : ''
        }.`,
        tagLine(top),
        was ? '' : top.zone ? top.impacts || 'Follow the instructions from the National Weather Service.' : ACTION[top.type.phen] || 'Follow the instructions from the National Weather Service.',
        ws.length > 1 ? `Also ${was ? 'in effect then' : 'in effect'}: ${countList(ws.slice(1), warningName)}.` : '',
        radar,
      ])
    : null;

  const update = join([
    was ? `Looking back at ${dateLong(t)}.` : `Radar update, ${time(t)}.`,
    inEffect() ? `${was ? 'In effect in this area at that time' : 'In effect in this area right now'}: ${inEffect()}.` : was ? '' : 'No warnings in effect in this area right now.',
    radar,
    was ? '' : 'Have more than one way to get warnings, and know where you would shelter.',
  ]);

  const short = join([
    top && was
      ? `${warningName(top)}${top.area ? ` for ${placeOf(top, 80)}` : ''}, ${time(t)} on ${dateShort(t)}.`
      : top
      ? `${warningName(top)}${top.area ? ` for ${placeOf(top, 80)}` : ''}${top.ends ? ` until ${endOf(top)}` : ''}.`
      : `${was ? 'Radar' : 'Latest radar'}, ${time(t)}${was ? ` ${dateShort(t)}` : ''}.`,
  ]);

  const recap = join([
    `Looking back: ${radarLine(info)} at ${time(t)} on ${dateLong(t)}.`,
    inEffect() ? `At that time: ${inEffect()}.` : '',
    top && top.area ? `${warningName(top)} for ${placeOf(top)}.` : '',
    top ? tagLine(top) : '',
  ]);

  const list = [];
  if (alert) list.push({ id: 'alert', label: 'Warning', text: alert });
  list.push({ id: 'update', label: 'Update', text: update });
  list.push({ id: 'short', label: 'Short', text: short });
  list.push({ id: 'recap', label: 'Recap', text: recap });
  if (was) list.sort((a, b) => (b.id === 'recap') - (a.id === 'recap'));
  return list;
}

export function defaultHeadline(info) {
  const top = info.warnings[0];
  if (top) return warningName(top);
  return info.past ? 'Radar look back' : 'Radar update';
}

export function defaultSubline(info) {
  setTz(info.tz);
  const short = info.panes?.length ? info.panes.map((p) => p.product.short.replace(/^Site /, '')).join(' + ') : info.product.short.replace(/^Site /, '');
  const where = info.station ? `${info.station.icao} ${short}` : info.product.short;
  return `${where}  |  ${info.past ? `${dateShort(info.time)}, ` : ''}${time(info.time)}`;
}

// ---------- drawing

// Where the map goes. header (optional): the header options; its height and
// position move the map, and a glass header lets the map run underneath it.
// headY: top of the header band; overlay: header drawn over the map.
export function mapArea(size, style, header) {
  if (style === 'clean') return { x: 0, y: 0, w: size.w, h: size.h };
  const hd = header || {};
  const head = Math.round(Math.max(96, size.h * 0.12) * (hd.height || 1));
  const foot = Math.round(Math.max(48, size.h * 0.05));
  const bottom = hd.position === 'bottom';
  if (hd.bg === 'glass') return { x: 0, y: 0, w: size.w, h: size.h - foot, head, foot, headY: bottom ? size.h - foot - head : 0, overlay: true, bottom };
  if (bottom) return { x: 0, y: 0, w: size.w, h: size.h - head - foot, head, foot, headY: size.h - foot - head, bottom };
  return { x: 0, y: head, w: size.w, h: size.h - head - foot, head, foot, headY: 0 };
}

// The map area split into panels (dual / quad view posts): two side by side in a
// wide or square picture, one above the other in a tall one; four in a 2 x 2 grid.
export const PANE_GAP = 4;
export function paneAreas(size, style, header, n = 1) {
  const a = mapArea(size, style, header);
  if (n <= 1) return [a];
  const g = PANE_GAP;
  const rect = (x, y, w, h) => ({ ...a, x, y, w, h });
  if (n >= 4) {
    const w = (a.w - g) / 2;
    const h = (a.h - g) / 2;
    return [rect(a.x, a.y, w, h), rect(a.x + w + g, a.y, w, h), rect(a.x, a.y + h + g, w, h), rect(a.x + w + g, a.y + h + g, w, h)];
  }
  if (a.w >= a.h * 0.95) {
    const w = (a.w - g) / 2;
    return [rect(a.x, a.y, w, a.h), rect(a.x + w + g, a.y, w, a.h)];
  }
  const h = (a.h - g) / 2;
  return [rect(a.x, a.y, a.w, h), rect(a.x, a.y + h + g, a.w, h)];
}

// A panel's name and scan time, in its top corner (dual / quad view posts).
function drawPaneLabel(ctx, pane, x, y, font, scale) {
  const name = pane.product.short.replace(/^Site /, '');
  const when = pane.time ? time(pane.time) : '';
  const fs = Math.round(20 * scale);
  ctx.font = `700 ${fs}px ${font}`;
  const w1 = ctx.measureText(name).width;
  ctx.font = `500 ${Math.round(fs * 0.85)}px ${font}`;
  const w2 = when ? ctx.measureText(when).width : 0;
  const pad = Math.round(10 * scale);
  const bw = w1 + (when ? w2 + pad : 0) + pad * 2;
  const bh = Math.round(fs * 1.7);
  ctx.fillStyle = 'rgba(11,18,32,0.86)';
  roundRect(ctx, x, y, bw, bh, 8);
  ctx.fill();
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';
  ctx.font = `700 ${fs}px ${font}`;
  ctx.fillText(name, x + pad, y + bh / 2);
  if (when) {
    ctx.fillStyle = '#cbd5e1';
    ctx.font = `500 ${Math.round(fs * 0.85)}px ${font}`;
    ctx.fillText(when, x + pad * 2 + w1, y + bh / 2);
  }
  ctx.textBaseline = 'alphabetic';
}

// Raw replay frame: the map exactly as it was on screen (every panel in dual / quad
// view, side by side or 2 x 2), with only each panel's product and scan time in a
// small corner tag. No header, footer or branding. Longest side at most maxSide,
// both sides even (video encoders need that).
export function drawRawFrame(canvas, frame, { product, zone, font = SYSTEM, maxSide = 1920 } = {}) {
  setTz(zone);
  const panes = frame.panes?.length ? frame.panes : [{ snap: frame.snap, product, time: frame.time }];
  const n = panes.length;
  const cols = n === 4 ? 2 : n;
  const rows = Math.ceil(n / cols);
  const sw = panes[0].snap.canvas.width;
  const sh = panes[0].snap.canvas.height;
  const gap = n > 1 ? 4 : 0;
  const W = cols * sw + (cols - 1) * gap * 2;
  const H = rows * sh + (rows - 1) * gap * 2;
  const s = Math.min(1, maxSide / Math.max(W, H));
  canvas.width = Math.round((W * s) / 2) * 2;
  canvas.height = Math.round((H * s) / 2) * 2;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#0b1220';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const pw = (canvas.width - (cols - 1) * gap) / cols;
  const ph = (canvas.height - (rows - 1) * gap) / rows;
  const sc = Math.max(0.6, Math.min(1.2, pw / 900));
  panes.forEach((p, i) => {
    const x = (i % cols) * (pw + gap);
    const y = Math.floor(i / cols) * (ph + gap);
    ctx.drawImage(p.snap.canvas, x, y, pw, ph);
    if (p.product) drawPaneLabel(ctx, p, x + Math.round(12 * sc), y + Math.round(12 * sc), font, sc);
  });
  return canvas;
}

const luminance = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    v /= 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

function fitText(ctx, text, font, weight, maxSize, maxWidth, minSize = 14) {
  let s = maxSize;
  for (; s > minSize; s -= 2) {
    ctx.font = `${weight} ${s}px ${font}`;
    if (ctx.measureText(text).width <= maxWidth) break;
  }
  ctx.font = `${weight} ${s}px ${font}`;
  return s;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function legendBands(legend, frame) {
  // -> { bands: [[from, to, color]] in 0..1, ticks: [[pos, label]] }
  if (legend.type === 'gradient') {
    const min = legend.stops[0][0];
    const span = legend.max - min;
    return {
      bands: legend.stops.map(([v, c], i) => [(v - min) / span, ((i + 1 < legend.stops.length ? legend.stops[i + 1][0] : legend.max) - min) / span, c]),
      ticks: legend.ticks.map((t) => [(t - (legend.min ?? min)) / (legend.max - (legend.min ?? min)), String(t)]),
    };
  }
  if (legend.type === 'ramps') {
    const p = (v) => (v - legend.min) / (legend.max - legend.min);
    return { ramps: legend.ramps.map(([a, b, c1, c2]) => [p(a), p(b), c1, c2]), ticks: legend.ticks.map((t) => [p(t), String(t)]) };
  }
  if (legend.type === 'categories') {
    const n = legend.items.length;
    return { bands: legend.items.map((it, i) => [i / n, (i + 1) / n, it.color]), ticks: legend.items.map((it, i) => [(i + 0.5) / n, it.code]) };
  }
  if (legend.type === 'levels') {
    const mode = legend.modes[radarMode(frame?.details?.vcp)] || null;
    const colors = (mode || legend.modes.precip).colors;
    const n = colors.length;
    return {
      bands: colors.map((c, i) => [i / n, (i + 1) / n, c]),
      ticks: mode ? mode.levels.map((l, i) => [(i + 0.5) / n, l > 0 ? `+${l}` : String(l)]) : [],
    };
  }
  return null;
}

const LEGEND_H = 84; // height of the color scale box
function drawLegend(ctx, info, x, y, w, font, legendImg) {
  const legend = legendFor(info.product.legend);
  if (!legend) return;
  const pad = 14;
  const barH = 18;
  const h = LEGEND_H;
  ctx.fillStyle = 'rgba(11,18,32,0.86)';
  roundRect(ctx, x, y - h, w, h, 10);
  ctx.fill();
  ctx.fillStyle = '#e2e8f0';
  ctx.font = `600 17px ${font}`;
  ctx.textBaseline = 'top';
  ctx.fillText(info.product.short.replace(/^Site /, ''), x + pad, y - h + pad - 2);
  if (legend.units) {
    ctx.textAlign = 'right';
    ctx.fillStyle = '#94a3b8';
    ctx.fillText(legend.units, x + w - pad, y - h + pad - 2);
    ctx.textAlign = 'left';
  }
  const bx = x + pad;
  const by = y - h + pad + 24;
  const bw = w - pad * 2;
  if (legend.type === 'image') {
    if (legendImg) ctx.drawImage(legendImg, bx, by, bw, (bw * legendImg.naturalHeight) / legendImg.naturalWidth);
    return;
  }
  const b = legendBands(legend, info.frame);
  if (!b) return;
  if (b.ramps) {
    for (const [a, z, c1, c2] of b.ramps) {
      const g = ctx.createLinearGradient(bx + a * bw, 0, bx + z * bw, 0);
      g.addColorStop(0, c1);
      g.addColorStop(1, c2);
      ctx.fillStyle = g;
      ctx.fillRect(bx + a * bw, by, (z - a) * bw + 0.5, barH);
    }
  } else {
    for (const [a, z, c] of b.bands) {
      ctx.fillStyle = c;
      ctx.fillRect(bx + a * bw, by, (z - a) * bw + 0.5, barH);
    }
  }
  ctx.fillStyle = '#cbd5e1';
  ctx.font = `400 14px ${font}`;
  ctx.textAlign = 'center';
  for (const [p, label] of b.ticks) if (p >= 0 && p <= 1) ctx.fillText(label, bx + p * bw, by + barH + 4);
  ctx.textAlign = 'left';
}

const listHeight = (warnings) => 24 + Math.min(4, warnings.length) * 34 + (warnings.length > 4 ? 24 : 0) - 6;
function drawWarningList(ctx, warnings, x, y, w, font, past) {
  if (!warnings.length) return;
  const rows = warnings.slice(0, 4);
  const more = warnings.length - rows.length;
  const rowH = 34;
  const pad = 12;
  const h = listHeight(warnings);
  ctx.fillStyle = 'rgba(11,18,32,0.86)';
  roundRect(ctx, x, y, w, h, 10);
  ctx.fill();
  ctx.textBaseline = 'middle';
  rows.forEach((wn, i) => {
    const cy = y + pad + i * rowH + 12;
    ctx.fillStyle = wn.type.color;
    roundRect(ctx, x + pad, cy - 9, 18, 18, 4);
    ctx.fill();
    ctx.fillStyle = '#f1f5f9';
    const until = wn.ends && !past ? `until ${endOf(wn)}` : '';
    ctx.font = `400 15px ${font}`;
    const uw = until ? ctx.measureText(until).width + 10 : 0;
    fitText(ctx, warningName(wn), font, 600, 19, w - pad * 2 - 28 - uw, 12);
    ctx.fillText(warningName(wn), x + pad + 28, cy);
    if (until) {
      ctx.font = `400 15px ${font}`;
      ctx.fillStyle = '#94a3b8';
      ctx.textAlign = 'right';
      ctx.fillText(until, x + w - pad, cy);
      ctx.textAlign = 'left';
    }
  });
  if (more > 0) {
    ctx.fillStyle = '#94a3b8';
    ctx.font = `400 15px ${font}`;
    ctx.fillText(`+ ${plural(more, warnings.some((w) => w.zone) ? 'more alert' : 'more warning')}`, x + pad, y + pad + rows.length * rowH + 4);
  }
  ctx.textBaseline = 'alphabetic';
}

// Estimated arrival times (warnings/facts.js arrivalsOf): the towns in the storm's path,
// soonest first, the next one in the warning's color; how they were worked out underneath.
export const ARRIVALS_W = 380;
export const arrivalsHeight = (a) => 44 + a.list.length * 42 + 36;
const clock = (d) => new Date(d).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', timeZone: tz });
function drawArrivals(ctx, a, color, x, y, w, font) {
  const pad = 14;
  const h = arrivalsHeight(a);
  const c = /^#[0-9a-f]{6}$/i.test(color || '') ? color : '#ef4444';
  ctx.fillStyle = 'rgba(11,18,32,0.9)';
  roundRect(ctx, x, y, w, h, 10);
  ctx.fill();
  ctx.fillStyle = c;
  roundRect(ctx, x, y, 6, h, 3);
  ctx.fill();
  ctx.textBaseline = 'middle';
  // Heading: what this is, and how many towns.
  ctx.fillStyle = '#cbd5e1';
  ctx.font = `700 14px ${font}`;
  if ('letterSpacing' in ctx) ctx.letterSpacing = '1.5px';
  ctx.fillText('ESTIMATED ARRIVAL', x + pad + 6, y + 24);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#94a3b8';
  ctx.fillText(plural(a.list.length, 'town').toUpperCase(), x + w - pad, y + 24);
  if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
  ctx.textAlign = 'left';
  a.list.forEach((t, i) => {
    const ry = y + 44 + i * 42;
    const cy = ry + 21;
    if (i === 0) {
      ctx.fillStyle = withAlpha(c, 0.22);
      ctx.fillRect(x + 6, ry, w - 6, 42);
    } else {
      ctx.fillStyle = 'rgba(148,163,184,0.18)';
      ctx.fillRect(x + pad + 6, ry, w - pad * 2 - 6, 1);
    }
    const when = clock(t.eta);
    const mins = t.minutes <= 1 ? 'now' : `${t.minutes} min`;
    ctx.font = `700 22px ${font}`;
    const tw = ctx.measureText(when).width;
    ctx.font = `500 15px ${font}`;
    const mw = ctx.measureText(mins).width;
    fitText(ctx, t.name.toUpperCase(), font, 700, 22, w - pad * 2 - 6 - tw - mw - 26, 13);
    ctx.fillStyle = i === 0 ? '#ffffff' : i === 1 ? '#e2e8f0' : '#94a3b8';
    ctx.fillText(t.name.toUpperCase(), x + pad + 6, cy);
    ctx.textAlign = 'right';
    ctx.font = `700 22px ${font}`;
    ctx.fillStyle = i === 0 ? '#ffffff' : i === 1 ? '#e2e8f0' : '#94a3b8';
    ctx.fillText(when, x + w - pad, cy);
    ctx.font = `500 15px ${font}`;
    ctx.fillStyle = i === 0 ? '#ffffff' : '#94a3b8';
    ctx.fillText(mins, x + w - pad - tw - 10, cy + 1);
    ctx.textAlign = 'left';
  });
  // Where the times come from.
  ctx.fillStyle = '#94a3b8';
  const note = `From the NWS storm motion at ${time(a.at)}, ${a.motion.dir} at ${a.motion.mph} mph`;
  fitText(ctx, note, font, 400, 13, w - pad * 2 - 6, 9);
  ctx.fillText(note, x + pad + 6, y + h - 18);
  ctx.textBaseline = 'alphabetic';
}

// Strip across the bottom of the map: the warned counties and the end time.
function drawBanner(ctx, text, right, color, y, w, h, font, M) {
  ctx.fillStyle = 'rgba(11,18,32,0.92)';
  ctx.fillRect(0, y, w, h);
  ctx.fillStyle = color || '#38bdf8';
  ctx.fillRect(0, y, Math.round(h * 0.18), h);
  ctx.textBaseline = 'middle';
  let rw = 0;
  if (right) {
    ctx.font = `600 ${Math.round(h * 0.38)}px ${font}`;
    rw = ctx.measureText(right).width + M;
    ctx.fillStyle = '#7dd3fc';
    ctx.textAlign = 'right';
    ctx.fillText(right, w - M, y + h / 2);
    ctx.textAlign = 'left';
  }
  const maxW = w - M * 2 - rw;
  const s = fitText(ctx, text, font, 600, Math.round(h * 0.46), maxW, 12);
  let shown = text;
  ctx.font = `600 ${s}px ${font}`;
  while (shown.length > 4 && ctx.measureText(shown).width > maxW) shown = `${shown.slice(0, shown.length - 6).trimEnd()}...`;
  ctx.fillStyle = '#ffffff';
  ctx.fillText(shown, M, y + h / 2 + 1);
  ctx.textBaseline = 'alphabetic';
}

const BASE_CREDIT = 'Data: NOAA/NWS. Map: OpenFreeMap, © OpenStreetMap';
const TERRAIN_CREDIT = 'Data: NOAA/NWS. Map: OpenFreeMap, © OpenStreetMap, USGS';
const NIGHT_CREDIT = 'Data: NOAA/NWS. Map: OpenFreeMap, © OpenStreetMap, NASA';

// opts: { size, style, font, headline, subline, legend, list, brand, logoImg, moves }
// moves: { head|list|legend: { px, py, s } } boxes the user moved or resized
// (top-left corner as fractions of the picture, and scale).
// Returns where each box was drawn: { id: { x, y, w, h, s } } in canvas pixels.
export function drawPost(canvas, snap, crop, info, opts, legendImg) {
  const CREDIT = snap.terrain ? TERRAIN_CREDIT : snap.night ? NIGHT_CREDIT : BASE_CREDIT;
  const { size, style, font } = opts;
  setTz(info.tz);
  canvas.width = size.w;
  canvas.height = size.h;
  const ctx = canvas.getContext('2d');
  const hd = headerStyle(opts.header);
  const area = mapArea(size, style.id, hd);
  const headWeight = font.headWeight || 700;
  const top = info.warnings[0];
  const T = postTheme(opts.brand, opts.logoImg);

  ctx.fillStyle = '#0b1220';
  ctx.fillRect(0, 0, size.w, size.h);
  ctx.imageSmoothingQuality = 'high';
  // Dual / quad view: each panel in its part of the map area, all cropped the same
  // (the panels show the same place), with its own name, time and color scale.
  const panes = info.panes?.length > 1 ? info.panes : null;
  const paneRects = panes ? paneAreas(size, style.id, hd, panes.length) : null;
  if (panes) {
    ctx.fillStyle = 'rgba(148,163,184,0.55)';
    ctx.fillRect(area.x, area.y, area.w, area.h); // the lines between panels
    panes.forEach((p, i) => ctx.drawImage(p.snap.canvas, crop.x, crop.y, crop.w, crop.h, paneRects[i].x, paneRects[i].y, paneRects[i].w, paneRects[i].h));
  } else ctx.drawImage(snap.canvas, crop.x, crop.y, crop.w, crop.h, area.x, area.y, area.w, area.h);

  const M = Math.round(size.w * 0.035);
  const bannerH = opts.banner ? Math.round(Math.max(46, size.h * 0.055)) : 0;

  // Movable boxes: drawn at 0,0 inside a translate + scale; the caller restores.
  const boxes = {};
  // The part of the map not under the header (boxes and banner stay in it).
  const freeTop = area.overlay && !area.bottom ? area.head : area.y;
  const freeBottom = area.overlay && area.bottom ? area.headY : area.y + area.h;
  const room = style.id === 'clean' ? { x: 0, y: 0, w: size.w, h: size.h - 34 - bannerH } : { x: 0, y: freeTop, w: size.w, h: freeBottom - freeTop - bannerH };
  const place = (id, w, h, anchor) => {
    const m = opts.moves?.[id] || {};
    const k = Math.max(0.5, Math.min(m.s || 1, 2.2, room.w / w, room.h / h));
    const sw = w * k;
    const sh = h * k;
    const [x, y] = m.px != null ? [m.px * size.w, m.py * size.h] : anchor(sw, sh);
    const nx = Math.max(room.x, Math.min(x, room.x + room.w - sw));
    const ny = Math.max(room.y, Math.min(y, room.y + room.h - sh));
    boxes[id] = { x: nx, y: ny, w: sw, h: sh, s: k };
    ctx.save();
    ctx.translate(nx, ny);
    ctx.scale(k, k);
  };
  const hasLegend = opts.legend && legendFor(info.product.legend);
  const legendW = Math.min(440, size.w * 0.5);
  // Panels: each one's color scale at its bottom-left (in the free part of the map), its name and time just above.
  const paneOverlays = (bottom) => {
    if (!panes) return;
    paneRects.forEach((r, i) => {
      // Smaller panels, smaller overlays: they shouldn't hide the storm.
      const sc = Math.max(0.55, Math.min(1, r.w / 760, r.h / 600));
      const labelH = Math.round(20 * sc * 1.7);
      const x = r.x + Math.round(10 * sc);
      let b = Math.min(r.y + r.h, bottom) - Math.round(10 * sc);
      if (opts.legend && legendFor(panes[i].product.legend)) {
        const lw = Math.min(400 * sc, r.w - 20 * sc);
        const k = lw / 400;
        ctx.save();
        ctx.translate(x, b - LEGEND_H * k);
        ctx.scale(k, k);
        drawLegend(ctx, { ...info, product: panes[i].product, frame: panes[i].frame }, 0, LEGEND_H, lw / k, font.body, panes[i].legendImg);
        ctx.restore();
        b -= LEGEND_H * k + Math.round(6 * sc);
      }
      drawPaneLabel(ctx, panes[i], x, b - labelH, font.body, sc);
    });
  };
  const legendBox = (bottom) => {
    if (panes) return paneOverlays(bottom); // each panel has its own
    if (!hasLegend) return;
    place('legend', legendW, LEGEND_H, (w2, h2) => [M, bottom - h2]);
    drawLegend(ctx, info, 0, LEGEND_H, legendW, font.body, legendImg);
    ctx.restore();
  };
  const listBox = (y) => {
    if (!opts.list || !info.warnings.length) return;
    place('list', 380, listHeight(info.warnings), (w2) => [size.w - M - w2, y]);
    drawWarningList(ctx, info.warnings, 0, 0, 380, font.body, info.past);
    ctx.restore();
  };
  // Estimated arrival times, bottom-right (the color scale is bottom-left).
  const arrivalsBox = (bottom) => {
    const a = opts.arrivals;
    if (!a?.list?.length) return;
    place('arrivals', ARRIVALS_W, arrivalsHeight(a), (w2, h2) => [size.w - M - w2, bottom - h2]);
    drawArrivals(ctx, a, a.color || top?.type.color, 0, 0, ARRIVALS_W, font.body);
    ctx.restore();
  };

  if (style.id === 'clean') {
    // Headline in a box at top-left (with the logo, if any), credits along the bottom.
    const logo = logoSize(T.logo, 220 * hd.logoSize, (Math.round(Math.max(54, size.h * 0.045)) + 40) * hd.logoSize);
    const lw = logo.w ? logo.w + 18 : 0;
    const tb = headerText(ctx, hd, { head: font.head, body: font.body, headWeight, caps: false }, opts.headline, opts.subline, size.w - M * 2 - 40 - lw, Math.round(Math.max(54, size.h * 0.045)), Math.round(Math.max(22, size.h * 0.02)), top);
    const bw = tb.w + 40 + lw;
    const bh = Math.max(tb.h + 44, logo.h + 24);
    place('head', bw, bh, () => [M, M]);
    ctx.fillStyle = hd.bg === 'auto' ? withAlpha(T.primary, 0.86) : headerFill(ctx, hd, 0, 0, bw, bh, top?.type.color);
    roundRect(ctx, 0, 0, bw, bh, 12);
    ctx.fill();
    const aw = hd.accent === 'stripes' ? Math.max(8, hd.accentWidth) : hd.accent === 'color' ? Math.max(3, hd.accentWidth * 0.8) : 5;
    drawAccent(ctx, hd, 0, 14, aw, bh - 28, top ? top.type.color : T.accentSolid);
    if (logo.w) ctx.drawImage(T.logo, 20, (bh - logo.h) / 2, logo.w, logo.h);
    const light = hd.bg === 'auto' ? T.text === '#0b1220' : headerBgLight(hd, top?.type.color);
    const headColor = hd.color || (hd.bg === 'auto' ? T.text : light ? '#0b1220' : '#ffffff');
    const subColor = hd.subColor || (hd.bg === 'auto' ? T.sub : light ? '#1e293b' : 'rgba(255,255,255,0.85)');
    tb.draw(22 + lw, (bh - tb.h) / 2, { head: headColor, sub: subColor });
    ctx.restore();
    Object.defineProperty(boxes, 'regions', { value: { banner: bannerH ? { x: 0, y: size.h - 34 - bannerH, w: size.w, h: bannerH } : null } });
    ctx.textBaseline = 'alphabetic';
    listBox(M + bh + 14 > size.h * 0.4 ? M : M + bh + 14);
    legendBox(size.h - M - 36 - bannerH);
    arrivalsBox(size.h - M - 36 - bannerH);
    if (bannerH) drawBanner(ctx, opts.banner, opts.bannerRight, top?.type.color, size.h - 34 - bannerH, size.w, bannerH, font.body, M);
    ctx.fillStyle = withAlpha(T.primary, 0.8);
    ctx.fillRect(0, size.h - 34, size.w, 34);
    ctx.textBaseline = 'middle';
    let left = 0;
    if (T.footName) {
      fitText(ctx, T.footName, font.body, 600, 17, size.w * 0.45, 11);
      ctx.fillStyle = T.footText;
      ctx.fillText(T.footName, M, size.h - 17);
      left = ctx.measureText(T.footName).width + M;
    }
    fitText(ctx, CREDIT, font.body, 400, 14, size.w - M * 2 - left, 9);
    ctx.fillStyle = T.footMuted;
    ctx.textAlign = 'right';
    ctx.fillText(CREDIT, size.w - M, size.h - 17);
    ctx.textAlign = 'left';
    return boxes;
  }

  // Header band (top or bottom; over the map when it's glass).
  const alertBand = style.id === 'alert' && top;
  const HY = area.headY;
  const HH = area.head;
  if (hd.bg === 'auto') {
    if (alertBand) {
      ctx.fillStyle = top.type.color;
    } else {
      const g = ctx.createLinearGradient(0, HY, 0, HY + HH);
      g.addColorStop(0, T.headTop);
      g.addColorStop(1, T.headBottom);
      ctx.fillStyle = g;
    }
  } else {
    ctx.fillStyle = headerFill(ctx, hd, 0, HY, size.w, HH, top?.type.color);
  }
  ctx.fillRect(0, HY, size.w, HH);
  const aw = hd.accent === 'auto' ? 6 : Math.round(hd.accentWidth * (size.w / 1080));
  const accentOn = hd.accent !== 'off';
  const accentY = area.bottom ? HY : HY + HH - aw;
  drawAccent(ctx, hd, 0, accentY, size.w, aw, alertBand ? 'rgba(0,0,0,0.35)' : T.accentFill(ctx, 0, size.w));
  const innerY = area.bottom && accentOn ? HY + aw : HY;
  const innerH = HH - (accentOn ? aw : 0);

  // Text colors: automatic ones follow the background.
  const autoLight = hd.bg === 'auto' ? (alertBand ? luminance(top.type.color) > 0.35 : T.text === '#0b1220') : headerBgLight(hd, top?.type.color);
  const headColor = hd.color || (hd.bg === 'auto' && !alertBand ? T.text : autoLight ? '#0b1220' : '#ffffff');
  const subColor = hd.subColor || (hd.bg === 'auto' && !alertBand ? T.sub : autoLight ? '#1e293b' : 'rgba(255,255,255,0.88)');

  // Logo on the chosen side.
  const logo = logoSize(T.logo, size.w * 0.26 * hd.logoSize, Math.min(innerH - 8, innerH * 0.72 * hd.logoSize));
  const logoLeft = hd.logoSide === 'left';
  if (logo.w) ctx.drawImage(T.logo, logoLeft ? M : size.w - M - logo.w, innerY + (innerH - logo.h) / 2, logo.w, logo.h);
  const textX0 = M + (logo.w && logoLeft ? logo.w + M * 0.6 : 0);
  const textW = size.w - M * 2 - (logo.w ? logo.w + M * 0.6 : 0);

  const tb = headerText(ctx, hd, { head: font.head, body: font.body, headWeight, caps: !!alertBand }, opts.headline, opts.subline, textW, Math.round(HH * 0.46), Math.round(Math.max(18, HH * 0.2)), top);
  const tx = hd.align === 'center' ? textX0 + (textW - tb.w) / 2 : hd.align === 'right' ? textX0 + textW - tb.w : textX0;
  tb.draw(tx, innerY + Math.round((innerH - tb.h) / 2), { head: headColor, sub: subColor });
  // Where the header and banner are, for tap-to-edit (not saved, not movable).
  Object.defineProperty(boxes, 'regions', { value: { header: { x: 0, y: HY, w: size.w, h: HH }, banner: bannerH ? { x: 0, y: freeBottom - bannerH, w: size.w, h: bannerH } : null } });

  // Map overlays.
  listBox(freeTop + M * 0.6);
  legendBox(freeBottom - M * 0.6 - bannerH);
  arrivalsBox(freeBottom - M * 0.6 - bannerH);
  if (bannerH) drawBanner(ctx, opts.banner, opts.bannerRight, top?.type.color, freeBottom - bannerH, size.w, bannerH, font.body, M);

  // Footer band.
  const fy = size.h - area.foot;
  ctx.fillStyle = T.foot;
  ctx.fillRect(0, fy, size.w, area.foot);
  ctx.textBaseline = 'middle';
  let left = 0;
  if (T.footName) {
    fitText(ctx, T.footName, font.body, 600, Math.round(area.foot * 0.4), size.w * 0.45, 11);
    ctx.fillStyle = T.footText;
    ctx.fillText(T.footName, M, fy + area.foot / 2);
    left = ctx.measureText(T.footName).width + M;
  }
  fitText(ctx, CREDIT, font.body, 400, Math.round(area.foot * 0.3), size.w - M * 2 - left, 10);
  ctx.fillStyle = T.footMuted;
  ctx.textAlign = 'right';
  ctx.fillText(CREDIT, size.w - M, fy + area.foot / 2);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  return boxes;
}
