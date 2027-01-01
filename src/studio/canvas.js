import { periodRange, periodLabel } from '../warnings/history';
import { roadsFor, drawRoadLines, drawShields, preloadRoads, roadsWanted } from './roads';
import { renderLevel3View } from '../radar/providers/level3';
import { lonLatToWorld } from './projection.js';
import { DEFAULT_STYLE, DEFAULT_BACKDROP } from '../brand/kits';
import { paintWash } from './mapLayering.js';

// Roads and small towns on close-up maps (on unless turned off in Studio).
let ROADS = true;
let roadViews = false; // the current piece's cameras come close enough for roads (set when it preloads)
export const setRoads = (on) => {
  ROADS = !!on;
};
const TOWN_K = 200; // towns load from this zoom

// Shared drawing for the studio's vertical shorts (1080 x 1920): the US map
// with state outlines, a camera that glides between areas, cached map layers
// (so recording stays smooth), and the header and footer every template uses.

export const W = 1080;
export let H = 1920; // the frame height: 1920 for videos, 1350 for feed posts (setFrame)
let FOOT_Y = 1400; // baseline of the name in the footer
let CREDIT_W = 720; // how wide the credit may run
let FOOT_IN_MAP = true; // videos: name and credit on the map (more room for the map)
let STATE_LABELS = true; // state names on the map by default
let LABELS = true; // any names and tags on the map (off for thumbnails)
export const setMapLabels = (on) => {
  LABELS = on;
};
export const FONT = 'Inter, system-ui, -apple-system, "Segoe UI", sans-serif';
// Layout for phone apps: TikTok, Reels and Shorts cover about the bottom
// quarter (captions, username, sound) and a strip on the right (like,
// comment, share), so everything that matters sits above SAFE_BOTTOM and
// numbers stay left of SAFE_RIGHT. The map is background and may run under the
// buttons.
export const SAFE_BOTTOM = 1500;
export const SAFE_RIGHT = 900;
export const MAP = { x: 0, y: 312, w: 1080, h: 800, r: 0 };
// Videos (1080 x 1920) or feed posts (1080 x 1350, 4:5). Set before building
// and before drawing; the map area and footer move with it.
const FRAMES = {
  // Videos: the map edge to edge and tall; the name and credit sit on the map, the numbers under it, all above what the apps cover.
  video: { h: 1920, map: { x: 0, y: 312, w: 1080, h: 800, r: 0 }, foot: 0, creditW: 1020, footInMap: true, stateLabels: true },
  post: { h: 1350, map: { x: 40, y: 250, w: 1000, h: 700, r: 28 }, foot: 1262, creditW: 1000, footInMap: false, stateLabels: false },
  // Forecast briefings: the map edge to edge between the header band and the facts strip.
  briefing: { h: 1350, map: { x: 0, y: 196, w: 1080, h: 880, r: 0 }, foot: 1268, creditW: 1020, footInMap: false, stateLabels: true },
  // Custom forecasts: a title band, the map edge to edge, then the legend, times and credit.
  forecast: { h: 1350, map: { x: 0, y: 230, w: 1080, h: 790, r: 0 }, foot: 1290, creditW: 1020, footInMap: false, stateLabels: true },
};
// Video formats. Every video template lays out a 1080-wide column: its title
// (top 312 px), the map, and its numbers from CARD_Y (about 430 px). Other
// shapes keep that column (placed and scaled as one piece) and give the map
// its own area: beside the column for 16:9, between title and numbers for
// 1:1 and 4:5. The map's camera is fitted to its area when the template is
// built, so the data is framed for the shape, never stretched or cut off.
// A template without a map (noMap) is scaled whole to fit.
export { FORMATS, videoLayout, captionSpot, GRAPHIC_USES, graphicLayout } from './layouts.js';
import { FORMATS, videoLayout, graphicLayout } from './layouts.js';
let graphicFormat = '4x5';
export function setGraphicFormat(id) {
  graphicFormat = FORMATS[id] ? id : '4x5';
}
export let HEAD_H = 250; // graphics: the title band's height (in the column)
export let BELOW_Y = 950; // graphics: where the legend and facts start (in the column)
export let BELOW_H = 400; // graphics: how tall that strip is
export let FW = 1080; // the frame's width (H: its height)
export let CARD_Y = 1140; // where each template's numbers start (in the column)
let COL = { x: 0, y: 0, s: 1 }; // the column's place and scale in the frame
let COL_WHOLE = false; // a template without a map, scaled whole
let BAR = 'top';
let videoFormat = '9x16';
let videoNoMap = false;
// The shape of videos from now on (Studio sets it before building and drawing).
export function setVideoFormat(id, { noMap = false } = {}) {
  videoFormat = FORMATS[id] ? id : '9x16';
  videoNoMap = noMap;
}
export function setFrame(kind) {
  const f = FRAMES[kind] || FRAMES.video;
  H = f.h;
  Object.assign(MAP, f.map);
  FOOT_Y = f.foot;
  CREDIT_W = f.creditW;
  FOOT_IN_MAP = f.footInMap;
  STATE_LABELS = f.stateLabels;
  FW = 1080;
  COL = { x: 0, y: 0, s: 1 };
  CARD_Y = 1140;
  BAR = 'top';
  COL_WHOLE = false;
  if (kind === 'post' || kind === 'briefing' || kind === 'forecast') {
    const L = graphicLayout(kind, graphicFormat);
    FW = L.fw;
    H = L.fh;
    Object.assign(MAP, L.map);
    COL = L.col;
    HEAD_H = L.head;
    BELOW_Y = L.below;
    BELOW_H = L.belowH;
    FOOT_Y = L.foot;
  }
  if (kind === 'video' || !FRAMES[kind]) {
    const L = videoLayout(videoFormat, videoNoMap);
    FW = L.fw;
    H = L.fh;
    Object.assign(MAP, L.map);
    COL = L.col;
    CARD_Y = L.cardY;
    BAR = L.bar;
    COL_WHOLE = videoNoMap && L.col.s !== 1;
    if (L.col.s !== 1) CREDIT_W = Math.min(1020, L.map.w - 60);
  }
  US_CAMERA = cameraFor(LOWER_48);
}
// The pixel ratio a frame is drawn at: 1 for the preview and videos, 2 for a large image (the
// frame's units stay the same; every transform back to frame units, the map caches and the map
// imagery's level follow it, so a 2x image is sharp, not scaled up).
let PR = 1;
export const setPixelRatio = (r) => {
  PR = r > 0 ? r : 1;
};
export const pixelRatio = () => PR;
// Back to drawing in frame units.
export function toFrame(ctx) {
  ctx.setTransform(PR, 0, 0, PR, 0, 0);
}
// Back to drawing in the column (after something drew in frame pixels).
export function inColumn(ctx) {
  ctx.setTransform(COL.s * PR, 0, 0, COL.s * PR, COL.x * PR, COL.y * PR);
}
// The column's place and scale in the frame (frame pixels = col.x + column pixels * col.s).
export const columnBox = () => ({ ...COL });
// Drawing in frame pixels (the map, the badge, bars), whatever the column's place.
export function absolute(ctx, fn) {
  ctx.save();
  toFrame(ctx);
  try {
    return fn();
  } finally {
    ctx.restore();
  }
}
export const LOWER_48 = { w: -125, e: -66.9, s: 24.4, n: 49.4 };
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

// Text style for every template, set by the studio before drawing (design
// settings only: fonts, colors, sizes). Secondary text follows the text color.
const hexRgb = (hex) => {
  const n = parseInt(String(hex).replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const fade = (hex, a) => `rgba(${hexRgb(hex).join(',')},${a})`;
// The kit defaults live with the kits (shared with the post makers).
export { DEFAULT_STYLE, DEFAULT_BACKDROP } from '../brand/kits';
// captionY: the center of the caption box when captions are on (city names stay out of it).
export const S = { captionY: null, accent: '#38bdf8', head: FONT, body: FONT, headWeight: null, title: '#ffffff', text: '#ffffff', sub: '#cbd5e1', muted: '#94a3b8', bg: '#0b1220', titleScale: 1, textScale: 1 };
// style: DEFAULT_STYLE's fields; fontDef: an entry of FONTS (radar/post.js).
export function setStyle(style, fontDef, captionY = null, accent = null) {
  const st = { ...DEFAULT_STYLE, ...style };
  Object.assign(S, {
    captionY,
    accent: st.accent || accent || '#38bdf8',
    head: fontDef ? `${fontDef.head}, ${FONT}` : FONT,
    body: fontDef ? `${fontDef.body}, ${FONT}` : FONT,
    headWeight: fontDef?.headWeight === 400 ? 400 : null,
    title: st.title,
    text: st.text,
    sub: fade(st.text, 0.82),
    muted: fade(st.text, 0.6),
    bg: st.bg,
    titleScale: st.titleScale,
    textScale: st.textScale,
  });
}
// font(800, 70) -> '800 70px <body font>' at the chosen size; head = the title font.
export const font = (weight, px, head = false) =>
  `${head && S.headWeight ? S.headWeight : weight} ${Math.round(px * (head ? S.titleScale : S.textScale))}px ${head ? S.head : S.body}`;

export const clamp01 = (x) => Math.max(0, Math.min(1, x));
export const ease = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
export const fmt = (n) => Math.round(n).toLocaleString('en-US');
export const fmt1 = (n) => (n >= 100 ? fmt(n) : String(Math.round(n * 10) / 10));
// [lon, lat] -> world [x, y] (projection.js: Mercator in degrees).
export const toWorld = lonLatToWorld;
// The same array for the same shape every time (so its bounding box can be cached).
const ringsCache = new WeakMap();
export const ringsOf = (geometry) => {
  if (!geometry) return [];
  let r = ringsCache.get(geometry);
  if (!r) {
    r = geometry.type === 'Polygon' ? geometry.coordinates : geometry.type === 'MultiPolygon' ? geometry.coordinates.flat() : [];
    ringsCache.set(geometry, r);
  }
  return r;
};

// "0:03.5" style stamps for scripts.
export const stamp = (s) => `${Math.floor(s / 60)}:${(s % 60).toFixed(s % 1 ? 1 : 0).padStart(s % 1 ? 4 : 2, '0')}`;

// "in 2026 so far", "in May 2024"
export function phraseFor(period, now = new Date()) {
  const [, end] = periodRange(period);
  const label = periodLabel(period);
  return end > now ? `in ${label} so far` : `in ${label}`;
}

// Camera that fits a lon/lat box ({ w, e, s, n }) in the map area.
export function cameraFor(box) {
  const [x0, y0] = toWorld([box.w, box.s]);
  const [x1, y1] = toWorld([box.e, box.n]);
  const k = Math.min(MAP.w / (x1 - x0), MAP.h / (y1 - y0)) * 0.92;
  return { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, k };
}
export let US_CAMERA = cameraFor(LOWER_48); // fitted to the map's area (setFrame)
// Your framing (Studio's camera controls): a function from the template's
// camera to the one drawn, set before drawing (null = the template's own).
// Everything placed on the map goes through the camera drawn, so data stays
// exactly where it belongs however the map is framed.
let camAdjust = null;
export const setCamAdjust = (f) => {
  camAdjust = f || null;
};
export const viewCam = (cam) => (camAdjust && cam && !cam.view ? { ...camAdjust(cam), view: true } : cam);
// Pan (screen pixels at the new zoom) and zoom (a multiple) on top of a camera.
export const adjustCam = (cam, { px = 0, py = 0, zoom = 1 } = {}) => {
  const k = cam.k * zoom;
  return { cx: cam.cx - px / k, cy: cam.cy + py / k, k };
};
// The cameras drawn while run() runs (to download the map tiles they need).
let camLog = null;
export function collectCams(run) {
  camLog = [];
  try {
    run();
    return camLog;
  } finally {
    camLog = null;
  }
}
export function mixCam(a, b, s) {
  // Zoom eases in log space so moving in and out feels even.
  const k = Math.exp(Math.log(a.k) + (Math.log(b.k) - Math.log(a.k)) * s);
  return { cx: a.cx + (b.cx - a.cx) * s, cy: a.cy + (b.cy - a.cy) * s, k };
}

// Box around lon/lat rings, padded so small areas keep their neighbors in view.
export function boxOf(rings, minW = 8, minH = 6, pad = [1.5, 1.2]) {
  let w = 180;
  let e = -180;
  let s = 90;
  let n = -90;
  for (const ring of rings) for (const [x, y] of ring) {
    if (x < w) w = x;
    if (x > e) e = x;
    if (y < s) s = y;
    if (y > n) n = y;
  }
  const padX = Math.max(pad[0], (minW - (e - w)) / 2);
  const padY = Math.max(pad[1], (minH - (n - s)) / 2);
  return { w: w - padX, e: e + padX, s: s - padY, n: n + padY };
}

export function wrapText(ctx, text, maxW) {
  const words = String(text).split(' ');
  const lines = [];
  let line = '';
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    if (ctx.measureText(next).width > maxW && line) {
      lines.push(line);
      line = w;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

// State outlines ({ code: lon/lat rings }) in world coordinates.
export const worldStates = (states) => Object.fromEntries(Object.entries(states).map(([code, rings]) => [code, rings.map((r) => r.map(toWorld))]));

// State names as the Associated Press writes them (the style TV and papers use on maps).
export const AP_STATE = {
  AL: 'ALA.', AZ: 'ARIZ.', AR: 'ARK.', CA: 'CALIF.', CO: 'COLO.', CT: 'CONN.', DE: 'DEL.', FL: 'FLA.', GA: 'GA.', ID: 'IDAHO', IL: 'ILL.', IN: 'IND.',
  IA: 'IOWA', KS: 'KAN.', KY: 'KY.', LA: 'LA.', ME: 'MAINE', MD: 'MD.', MA: 'MASS.', MI: 'MICH.', MN: 'MINN.', MS: 'MISS.', MO: 'MO.', MT: 'MONT.',
  NE: 'NEB.', NV: 'NEV.', NH: 'N.H.', NJ: 'N.J.', NM: 'N.M.', NY: 'N.Y.', NC: 'N.C.', ND: 'N.D.', OH: 'OHIO', OK: 'OKLA.', OR: 'ORE.', PA: 'PA.',
  RI: 'R.I.', SC: 'S.C.', SD: 'S.D.', TN: 'TENN.', TX: 'TEXAS', UT: 'UTAH', VT: 'VT.', VA: 'VA.', WA: 'WASH.', WV: 'W.VA.', WI: 'WIS.', WY: 'WYO.', DC: 'D.C.',
};
export const SMALL_STATES = new Set(['NH', 'VT', 'MA', 'RI', 'CT', 'NJ', 'DE', 'MD', 'DC']);
// Label spots set by hand where the middle of the shape reads badly ([lon, lat]).
export const LABEL_AT = { FL: [-81.7, 28.4], MI: [-84.8, 43.7], LA: [-92.4, 31.1], ID: [-114.7, 44.2], CA: [-119.8, 37.3], KY: [-85.2, 37.5], TN: [-86.4, 35.85], VA: [-78.6, 37.6], MD: [-76.8, 39.1], NY: [-75.2, 42.9], TX: [-99.2, 31.3], OK: [-97.3, 35.5], MN: [-94.4, 46.2], WV: [-80.6, 38.7] };

// Imagery under the map (free, no key, cross-site use allowed so frames can
// be encoded): NASA's Black Marble night lights or USGS satellite. Web
// Mercator tiles line up with this map's projection (x = longitude, y =
// Mercator latitude), so tile (z, x, y) covers world x from -180 + x*360/2^z
// and world y from 180*(1 - 2(y+1)/2^z) to 180*(1 - 2y/2^z).
// Terrain matches the radar page's Terrain map: the same USGS imagery, bright,
// with the Census county lines (public/data/county-lines.json) in dark gray.
// dim: how dark everything outside the lower 48 is; tint: a wash over the states.
export const BACKDROPS = {
  terrain: { label: 'Terrain', url: 'https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/{z}/{y}/{x}', maxZoom: 11, credit: 'USGS; county lines: US Census', dim: 0.4, tint: 0, counties: true },
  night: { label: 'Night', url: 'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/VIIRS_Black_Marble/default/default/GoogleMapsCompatible_Level8/{z}/{y}/{x}.png', maxZoom: 8, credit: 'NASA Black Marble', dim: 0.62, tint: 0.18 },
  plain: { label: 'Plain', url: null, maxZoom: 0, credit: '' },
};
// Adds a backdrop made at run time (a satellite picture for one time); returns its key.
export function registerBackdrop(key, def) {
  BACKDROPS[key] = { dim: 0.2, tint: 0, ...def, hidden: true }; // one picture for one post: not a map choice
  return key;
}
let countyLines = null; // world-coordinate lines, once loaded
let countyLoad = null;
let countyDone = false; // loaded or given up on (drawn without them)
function loadCounties() {
  if (!countyLoad) {
    countyLoad = fetch('/data/county-lines.json')
      .then((r) => (r.ok ? r.json() : null))
      .then((g) => {
        if (g) countyLines = g.geometry.coordinates.filter((l) => l.length > 1).map((l) => l.map(toWorld));
      })
      .catch(() => {})
      .finally(() => {
        countyDone = true;
      });
  }
  return countyLoad;
}
// url -> { img, done, ready }. Most recently used last; the oldest are let go
// past MAX_TILES so a long session doesn't keep every tile it ever showed
// (each one is about 256 KB once decoded).
const tileImages = new Map();
const MAX_TILES = 240;
let pinned = new Set(); // the current video's preloaded tiles: never let go while it's open
const pending = new Set(); // tiles still downloading (their ready promises)
function touch(url) {
  const t = tileImages.get(url);
  if (t) {
    tileImages.delete(url); // move to the end: recently used
    tileImages.set(url, t);
  }
  return t;
}
function evict() {
  if (tileImages.size <= MAX_TILES + pinned.size) return;
  for (const url of tileImages.keys()) {
    if (tileImages.size <= MAX_TILES + pinned.size) break;
    if (!pinned.has(url)) tileImages.delete(url);
  }
}
// Resolves when every tile requested so far has arrived (or failed).
export const tilesSettled = () => Promise.all([...pending]);
// How many tiles (and radar views) are still on their way.
export const tilesPending = () => pending.size;
function tile(url) {
  let t = touch(url);
  if (t) return t;
  t = { img: null, done: false };
  t.ready = new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      t.img = img;
      t.done = true;
      resolve(img);
    };
    // A tile that fails is done too (drawn without it), so the map doesn't keep redrawing waiting for it.
    img.onerror = () => {
      t.done = true;
      resolve(null);
    };
    img.src = url;
  });
  pending.add(t.ready);
  t.ready.then(() => pending.delete(t.ready));
  tileImages.set(url, t);
  evict();
  return t;
}
const zoomFor = (cam, max) => Math.max(2, Math.min(max, Math.ceil(Math.log2((cam.k * PR * 360) / 256)))); // (finer at a higher pixel ratio)
function tilesFor(cam, z, mw = MAP.w, mh = MAP.h) {
  const n = 2 ** z;
  const size = 360 / n;
  const halfW = mw / 2 / cam.k;
  const halfH = mh / 2 / cam.k;
  const x0 = Math.floor((cam.cx - halfW + 180) / size);
  const x1 = Math.floor((cam.cx + halfW + 180) / size);
  const y0 = Math.floor(((180 - (cam.cy + halfH)) / 360) * n);
  const y1 = Math.floor(((180 - (cam.cy - halfH)) / 360) * n);
  const out = [];
  for (let x = Math.max(0, x0); x <= Math.min(n - 1, x1); x++) for (let y = Math.max(0, y0); y <= Math.min(n - 1, y1); y++) out.push({ z, x, y });
  return out;
}
const tileUrl = (bd, { z, x, y }) => bd.url.replace('{z}', z).replace('{x}', x).replace('{y}', y);

// City names (public/data/cities.json, scripts/build-cities.mjs: Natural
// Earth, public domain). Each city gets the zoom (camera k) at which it first
// shows: big metros on the whole-country view, smaller towns as the camera
// moves in, and never where its label would hit a bigger city's. Once shown,
// a label stays while zooming further in, so nothing flickers.
const CITY_FONT = `600 30px ${FONT}`;
const CITY_PAD = 10;
let cities = null; // [{ name, x, y, w, minK }]
let rawCities = null; // [[name, state, lon, lat, population]], largest first
let cityLoad = null;
export const cityList = () => rawCities;
export function loadCities() {
  if (!cityLoad) {
    cityLoad = fetch('/data/cities.json')
      .then((r) => (r.ok ? r.json() : null))
      .then((list) => {
        if (!list) return;
        rawCities = list;
        const m = document.createElement('canvas').getContext('2d');
        m.font = CITY_FONT;
        const placed = [];
        for (const [name, , lon, lat, pop] of list) {
          const [x, y] = toWorld([lon, lat]);
          const w = m.measureText(name).width + 18; // dot and gap
          // Population sets the first zoom; the whole lower 48 is about k 15.
          let minK = pop >= 2e6 ? 0 : pop >= 7e5 ? 22 : pop >= 2.5e5 ? 32 : pop >= 1e5 ? 46 : pop >= 5e4 ? 70 : pop >= 2e4 ? 105 : 150;
          // Then zoom in until this label clears every bigger city's label (both
          // drawn to the right of their dots, 34 px tall).
          for (const c of placed) {
            const dx = x - c.x;
            const dy = y - c.y;
            const needX = dx > 0 ? (c.w + CITY_PAD) / dx : (w + CITY_PAD) / -dx;
            const needY = (34 + CITY_PAD) / Math.abs(dy);
            minK = Math.max(minK, Math.min(needX, needY));
          }
          if (minK < 400) placed.push({ name, x, y, w, minK });
        }
        cities = placed;
      })
      .catch(() => {});
  }
  return cityLoad;
}
// Towns (300 to 9,999 people, public/data/towns.json): labeled only on
// close-ups, never where they'd hit a city's label or a bigger town's.
const TOWN_FONT = `600 26px ${FONT}`;
let towns = null;
let townLoad = null;
function loadTowns() {
  townLoad ||= Promise.all([loadCities(), fetch('/data/towns.json').then((r) => (r.ok ? r.json() : null))])
    .then(([, list]) => {
      if (!list || !cities) return;
      const m = document.createElement('canvas').getContext('2d');
      m.font = TOWN_FONT;
      const grid = new Map(); // 1-degree squares of world x, y
      const at = (x, y) => `${Math.floor(x)}|${Math.floor(y)}`;
      const add = (c) => {
        const k = at(c.x, c.y);
        if (!grid.has(k)) grid.set(k, []);
        grid.get(k).push(c);
      };
      cities.forEach(add);
      const placed = [];
      for (const [name, , lon, lat, pop] of list) {
        const [x, y] = toWorld([lon, lat]);
        const w = m.measureText(name).width + 16;
        let minK = pop >= 5000 ? 230 : pop >= 2000 ? 330 : 460;
        const gx = Math.floor(x);
        const gy = Math.floor(y);
        for (let i = -1; i <= 1; i++)
          for (let j = -1; j <= 1; j++)
            for (const c of grid.get(`${gx + i}|${gy + j}`) || []) {
              const dx = x - c.x;
              const dy = y - c.y;
              const needX = dx > 0 ? (c.w + CITY_PAD) / dx : (w + CITY_PAD) / -dx;
              const needY = (34 + CITY_PAD) / Math.abs(dy);
              minK = Math.max(minK, Math.min(needX, needY));
            }
        if (minK < 6000) {
          const t = { name, x, y, w, minK, town: true };
          placed.push(t);
          add(t);
        }
      }
      towns = placed;
    })
    .catch(() => {});
  return townLoad;
}
// Draws the city (and town) labels in view; returns their boxes (map pixels).
// env: the map area and what to keep clear of ({ M, captionY, footInMap }; the shared layout by default).
// A label's halo: dark under light words (as always), light under dark words (a light map's own
// labels), so a dark label never sits in a black smudge.
// Places a design picked (a map showing a forecast's places): picks.list [{ at: world [x, y], name,
// key }] in the order they matter (key places first); each is named right of its dot, else left,
// only where the words clear the panel's edges, words and shades over the map (keepOut),
// picks.avoid (the forecast's own marks) and every name already placed; a place that can't be
// named clearly is left out, never overlapped. Key places in picks.keyPx, the others (at most
// picks.ctxMax, for bearings) smaller and dimmer. -> the boxes drawn (map units).
function drawPicks(ctx, px, picks, env) {
  const { M } = env;
  const font = picks.font || FONT;
  const color = picks.color || '#ffffff';
  const keyPx = picks.keyPx || 24;
  const ctxPx = picks.ctxPx || Math.round(keyPx * 0.82);
  const placed = [];
  const keepOut = [...(env.keepOut || []), ...(picks.avoid || [])];
  let context = 0;
  const boxes = [];
  ctx.save();
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  for (const p of picks.list || []) {
    if (!p.key && context >= (picks.ctxMax ?? 4)) continue;
    const size = p.key ? keyPx : ctxPx;
    const [mx, my] = px(p.at);
    const edge = size * 0.6;
    if (mx < edge || mx > M.w - edge || my < size || my > M.h - size) continue;
    ctx.font = `${p.key ? 600 : 500} ${Math.round(size)}px ${font}`;
    const w = ctx.measureText(p.name).width;
    const h = size * 1.25;
    const r = Math.max(3, size * 0.17);
    const gap = r + size * 0.3;
    const x = M.x + mx;
    const y = M.y + my;
    const dot = { x: x - r - 2, y: y - r - 2, w: r * 2 + 4, h: r * 2 + 4 };
    const spot = [{ x: x + gap, y: y - h / 2, w, h }, { x: x - gap - w, y: y - h / 2, w, h }].find(
      (b) => b.x > M.x + 6 && b.x + b.w < M.x + M.w - 6 && b.y > M.y + 4 && b.y + b.h < M.y + M.h - 4 && !hits(placed, b.x, b.y, b.x + b.w, b.y + b.h) && !hits(keepOut, b.x, b.y, b.x + b.w, b.y + b.h) && !hits(keepOut, dot.x, dot.y, dot.x + dot.w, dot.y + dot.h)
    );
    if (!spot) continue;
    placed.push(spot, dot);
    if (!p.key) context++;
    ctx.globalAlpha = p.key ? 1 : 0.8;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.lineWidth = Math.max(1.5, r * 0.6);
    ctx.strokeStyle = 'rgba(0,0,0,0.8)';
    ctx.stroke();
    labelText(ctx, p.name, spot.x, y, color, Math.max(3, size * 0.24), env.labelStyle, size / 24);
    ctx.globalAlpha = 1;
    boxes.push({ x0: spot.x - M.x, y0: spot.y - M.y, x1: spot.x + w - M.x, y1: spot.y + h - M.y });
  }
  ctx.restore();
  return boxes;
}
const hits = (boxes, x0, y0, x1, y1) => boxes.some((o) => x0 < o.x + o.w && o.x < x1 && y0 < o.y + o.h && o.y < y1);
function haloFor(color, alpha) {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i.exec(String(color || ''));
  const lum = m ? (0.2126 * parseInt(m[1], 16) + 0.7152 * parseInt(m[2], 16) + 0.0722 * parseInt(m[3], 16)) / 255 : 1;
  return lum < 0.45 ? `rgba(255,255,255,${alpha + 0.1})` : `rgba(0,0,0,${alpha})`;
}
// A place name: its outline (or none, or yours), then the name (with a soft shadow if asked).
// style (a map's layering labels; null: as always): { outline: '#rrggbb' | 'none' | null, shadow }.
function labelText(ctx, text, x, y, color, width, style = null, sc = 1, halo = 0.72) {
  if (!style || style.outline !== 'none') {
    ctx.lineWidth = width;
    ctx.strokeStyle = style?.outline ? fade(style.outline, 0.85) : haloFor(color, halo);
    ctx.strokeText(text, x, y);
  }
  ctx.fillStyle = color;
  if (style?.shadow) {
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.7)';
    ctx.shadowBlur = 10 * sc;
    ctx.shadowOffsetY = 2 * sc;
    ctx.fillText(text, x, y);
    ctx.restore();
  } else ctx.fillText(text, x, y);
}
function drawCities(ctx, cam, px, townsOn = ROADS, color = '#ffffff', env = { M: MAP, captionY: S.captionY, footInMap: FOOT_IN_MAP }) {
  const { M } = env;
  const boxes = [];
  if (!cities) return boxes;
  if (townsOn && cam.k >= TOWN_K && !towns) {
    const w = loadTowns();
    pending.add(w);
    w.then(() => pending.delete(w));
  }
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  // A panel's own label size (1 = as always) and how sparse its names are (thin 2: each city
  // needs twice the zoom to be named, so fewer, bigger places first).
  const sc = env.cityScale ?? 1;
  const thin = env.cityThin ?? 1;
  for (const c of townsOn && towns && cam.k >= TOWN_K ? cities.concat(towns) : cities) {
    if (cam.k < c.minK * thin) continue;
    ctx.font = sc === 1 ? (c.town ? TOWN_FONT : CITY_FONT) : `600 ${Math.round((c.town ? 26 : 30) * sc)}px ${FONT}`;
    const [mx, my] = px([c.x, c.y]);
    if (mx < 8 || my < 22 || mx + c.w * sc > M.w - 8 || my > M.h - 22) continue;
    if (env.captionY != null && Math.abs(M.y + my - env.captionY) < 62) continue;
    if (env.footInMap && my < 120 && mx < 560) continue; // under the brand badge
    // Not under words laid over the map (keepOut: their boxes, in the canvas's drawing units).
    if (env.keepOut?.length && hits(env.keepOut, M.x + mx - 8 * sc, M.y + my - 18 * sc, M.x + mx + c.w * sc, M.y + my + 18 * sc)) continue;
    const x = M.x + mx;
    const y = M.y + my;
    ctx.beginPath();
    ctx.arc(x, y, 5 * sc, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.lineWidth = 2.5 * sc;
    ctx.strokeStyle = 'rgba(0,0,0,0.8)';
    ctx.stroke();
    labelText(ctx, c.name, x + 13 * sc, y, color, 6 * sc, env.labelStyle, sc);
    boxes.push({ x0: mx - 8 * sc, y0: my - 18 * sc, x1: mx + c.w * sc, y1: my + 18 * sc });
  }
  ctx.textBaseline = 'alphabetic';
  return boxes;
}

let siteLogo = null;
// The site's logo (for badges and thumbnails when branding is off), once loaded.
export const siteLogoImage = () => siteLogo;
let siteLogoP = null;
const loadSiteLogo = () =>
  (siteLogoP ||= new Promise((res) => {
    const img = new Image();
    img.onload = () => {
      siteLogo = img;
      res(img);
    };
    img.onerror = () => res(null);
    img.src = '/logo-96.png';
  }));

// Downloads the imagery for these camera positions (and a coarser level for
// the glides between them), so a recording never shows a missing tile.
export function preloadBackdrop(backdrop, cams) {
  roadViews = roadsWanted(cams);
  const extras = ROADS ? [preloadRoads(cams, MAP.w, MAP.h), ...(cams.some((c) => c.k >= TOWN_K) ? [loadTowns()] : [])] : [];
  return Promise.all([preloadImagery(backdrop, cams), ...extras]);
}
function preloadImagery(backdrop, cams) {
  const bd = BACKDROPS[backdrop];
  if (!bd?.url) return Promise.all([loadCities(), loadSiteLogo()]);
  const jobs = [loadCities(), loadSiteLogo(), ...(bd.counties ? [loadCounties()] : [])];
  const urls = new Set();
  for (const cam of cams) {
    const z = zoomFor(cam, bd.maxZoom);
    for (const zz of new Set([z, Math.max(2, z - 2)])) for (const t of tilesFor(cam, zz)) urls.add(tileUrl(bd, t));
  }
  pinned = urls; // this video's tiles stay until another video preloads
  for (const url of urls) jobs.push(tile(url).ready);
  return Promise.all(jobs);
}

// The map: state fills, any number of shape layers, state lines on top. Each
// is a cached image the size of the map area, redrawn only when the camera,
// the highlighted state or the layer itself changes; a layer can also grow
// (only its new shapes are drawn) and fade (alpha is applied when copying).
//
// drawMap(ctx, cam, { focus: 'OK' | null, layers: [{ id, key, items, fill(item), shown, alpha }] })
// items: [{ rings (world) , ... }]; key: changes when the layer's look changes.
// backdrop: a BACKDROPS key (Terrain by default).
// look (custom forecasts; null = the standard look): { states, counties,
//   cities, towns, interstates, highways, stateLabels, land, water (plain
//   map colors), boundary (state lines), labelColor }.
// A layer can also paint itself: { id, key, paint(ctx, px) } (drawn into its
// cached canvas, redrawn when its key or the camera changes).
export function createMapRenderer(stateShapes, accent, backdrop = DEFAULT_BACKDROP, look = null, panel = null) {
  // panel (a map panel of a composition): { area: () => { x, y, w, h, r } in
  // the canvas's current drawing units, labels, stateLabels, roads, font,
  // textScale }. It draws into that area with its own settings and never
  // reads the shared layout (MAP, captions, label switches, your framing),
  // so several panels can be drawn side by side. Without it: a template's
  // map, in the shared layout as before.
  const isolated = !!panel;
  const env = () =>
    isolated
      ? { M: panel.area(), labels: panel.labels !== false, captionY: null, footInMap: false, body: panel.font || FONT, textScale: panel.textScale ?? 1, cityScale: panel.cityScale ?? 1, cityThin: panel.cityThin ?? 1, keepOut: panel.keepOut?.() || [] }
      : { M: MAP, labels: LABELS, captionY: S.captionY, footInMap: FOOT_IN_MAP, body: S.body, textScale: S.textScale };
  let E = env();
  let M = E.M;
  const bd = BACKDROPS[backdrop] || BACKDROPS[DEFAULT_BACKDROP];
  const rgba = (hex, a) => (/^#[0-9a-f]{6}$/i.test(hex || '') ? fade(hex, a) : null);
  const countiesOn = look ? !!look.counties : !!bd.counties;
  const roadKinds = look ? new Set([...(look.interstates ? ['I'] : []), ...(look.highways ? ['F', 'U', 'S'] : [])]) : null;
  const roadsOn = () => (look ? roadKinds.size > 0 : isolated ? !!panel.roads : ROADS);
  const townsOn = () => (look ? !!look.towns : isolated ? !!panel.roads : ROADS);
  const labelColor = look?.labelColor || '#ffffff';
  // Caches are drawn in map units at the pixel ratio (their transform scales them), and drawn
  // back at their size in units (the size of a cache in units: its pixels over the ratio).
  const canvasOf = () => {
    const c = document.createElement('canvas');
    c.width = Math.trunc(M.w * PR);
    c.height = Math.trunc(M.h * PR);
    const ctx = c.getContext('2d');
    ctx.setTransform(PR, 0, 0, PR, 0, 0);
    return { c, ctx };
  };
  const put = (ctx, c, x, y) => ctx.drawImage(c, x, y, c.width / PR, c.height / PR);
  const base = canvasOf();
  const lines = canvasOf();
  const imagery = canvasOf();
  const layerCache = new Map(); // id -> { c, ctx, key, shown }
  let baseKey = null;
  let lastCam = null; // the previous frame's camera, to tell a glide from a still view
  // The panel's layering this frame (mapLayering.js resolveLayering; null: drawn as always).
  let R = null;
  // Radar drawn for exact views (key -> canvas), and the ones being drawn (key -> promise).
  const radarViews = new Map();
  const radarAsked = new Map();
  const radarKey = (d, cam) => `${d.radial.key}|${cam.cx.toFixed(4)}|${cam.cy.toFixed(4)}|${cam.k.toFixed(3)}|${base.c.width}x${base.c.height}`; // the view's size too
  // Draws scan d for exactly this view (this map's size), once; the preview redraws when it lands.
  function radarView(d, cam) {
    const vkey = radarKey(d, cam);
    if (radarViews.has(vkey)) return Promise.resolve();
    if (radarAsked.has(vkey)) return radarAsked.get(vkey);
    const mw = base.c.width; // pixels
    const mh = base.c.height;
    const uw = mw / PR; // map units
    const uh = mh / PR;
    const lat = (y) => (Math.atan(Math.sinh((y * Math.PI) / 180)) * 180) / Math.PI;
    const bounds = [[lat(cam.cy - uh / 2 / cam.k), cam.cx - uw / 2 / cam.k], [lat(cam.cy + uh / 2 / cam.k), cam.cx + uw / 2 / cam.k]];
    const job = renderLevel3View(d.radial, bounds, mw, mh)
      .then((img) => {
        const c = document.createElement('canvas');
        c.width = img.width;
        c.height = img.height;
        c.getContext('2d').putImageData(new ImageData(img.rgba, img.width, img.height), 0, 0);
        radarViews.set(vkey, c);
        while (radarViews.size > 24) radarViews.delete(radarViews.keys().next().value);
      })
      .catch((err) => console.warn('Radar view not drawn:', err?.message)) // the whole scan stays up
      .finally(() => radarAsked.delete(vkey));
    radarAsked.set(vkey, job);
    pending.add(job);
    job.then(() => pending.delete(job));
    return job;
  }
  const trace = (c, rings, px) => {
    c.beginPath();
    for (const ring of rings) {
      ring.forEach((p, j) => {
        const [x, y] = px(p);
        if (j) c.lineTo(x, y);
        else c.moveTo(x, y);
      });
      c.closePath();
    }
  };
  // County lines (downloaded the first time they're wanted).
  const drawCounties = (b, cam, px, color, width = null) => {
    if (!countyLines) {
      const w = loadCounties();
      pending.add(w);
      w.then(() => pending.delete(w));
      return;
    }
    b.strokeStyle = color;
    b.lineWidth = width ?? (cam.k > 30 ? 1.1 : 0.7);
    b.lineJoin = 'round';
    b.beginPath();
    for (const line of countyLines) {
      line.forEach((p, j) => {
        const [x, y] = px(p);
        if (j) b.lineTo(x, y);
        else b.moveTo(x, y);
      });
    }
    b.stroke();
  };

  // Where each state's name goes: the middle of its largest piece (a few set by hand).
  let labelAt = null;
  const stateLabelPoints = () => {
    if (labelAt) return labelAt;
    labelAt = {};
    for (const [code, rings] of Object.entries(stateShapes)) {
      if (LABEL_AT[code]) {
        labelAt[code] = toWorld(LABEL_AT[code]);
        continue;
      }
      let best = null;
      let bestA = 0;
      for (const ring of rings) {
        let a = 0;
        let cx = 0;
        let cy = 0;
        for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
          const f = ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
          a += f;
          cx += (ring[j][0] + ring[i][0]) * f;
          cy += (ring[j][1] + ring[i][1]) * f;
        }
        if (Math.abs(a) > bestA) {
          bestA = Math.abs(a);
          best = [cx / (3 * a), cy / (3 * a)];
        }
      }
      if (best) labelAt[code] = best;
    }
    return labelAt;
  };
  // avoid: screen points of tags (a state name steps aside for them).
  function drawStateLabels(ctx, cam, px, avoid = []) {
    // Only once the map is close enough for the names to fit.
    if (cam.k < 26) return;
    const size = Math.round(Math.max(24, Math.min(40, cam.k * 0.42)));
    ctx.font = `800 ${size}px ${E.body}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    if ('letterSpacing' in ctx) ctx.letterSpacing = '2px';
    for (const [code, at] of Object.entries(stateLabelPoints())) {
      if (SMALL_STATES.has(code) && cam.k < 70) continue;
      const [x, y] = px(at);
      if (x < 40 || y < 30 || x > M.w - 40 || y > M.h - 30) continue;
      const name = AP_STATE[code] || code;
      // Not where a city name is shown.
      const half = ctx.measureText(name).width / 2 + 6;
      const hit = (cities || []).some((c) => {
        if (cam.k < c.minK) return false;
        const [cx, cy] = px([c.x, c.y]);
        return cx - 8 < x + half && cx + c.w > x - half && Math.abs(cy - y) < size * 0.5 + 18;
      });
      if (hit || avoid.some(([ax, ay]) => Math.abs(ax - x) < half + 60 && ay - y > -20 && ay - y < 90)) continue;
      if (E.keepOut?.length && hits(E.keepOut, M.x + x - half, M.y + y - size * 0.6, M.x + x + half, M.y + y + size * 0.6)) continue;
      if (R) labelText(ctx, name, M.x + x, M.y + y, R.labels.color || (look ? labelColor : 'rgba(255,255,255,0.9)'), 6, R.labels, 1.4, 0.6);
      else {
        ctx.lineWidth = 6;
        ctx.strokeStyle = haloFor(look ? labelColor : '#ffffff', 0.6);
        ctx.strokeText(name, M.x + x, M.y + y);
        ctx.fillStyle = look ? labelColor : 'rgba(255,255,255,0.9)';
        ctx.fillText(name, M.x + x, M.y + y);
      }
    }
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
    ctx.textBaseline = 'alphabetic';
  }

  // points: [{ at: world [x, y], color, r }] (storm reports); tracks: [{ from, to: world [x, y], color, width (px) }].
  // paths: [{ pts: world [x, y][], color, width (px) }] (surveyed tornado paths).
  // tags: [{ at: world [x, y], text, color }] (labels pinned to places).
  // radar: { details (a decoded Level III scan), alpha } drawn on the imagery; dim: darkens the imagery first;
  // outlines: [{ rings (world), color, width }] (warning polygons), drawn crisp over the data.
  // The cached canvases follow the area's size (a panel can be resized).
  const fitCaches = () => {
    const w = Math.trunc(M.w * PR);
    const h = Math.trunc(M.h * PR);
    if (base.c.width === w && base.c.height === h) return;
    for (const c of [base, lines, imagery, ...[...layerCache.values()].flatMap((x) => (x.edge ? [x, x.edge] : [x]))]) {
      c.c.width = w;
      c.c.height = h;
      c.ctx.setTransform(PR, 0, 0, PR, 0, 0); // (resizing resets it)
    }
    for (const x of layerCache.values()) x.key = null;
    baseKey = null;
    radarViews.clear();
  };
  // Imagery tiles into im: the best loaded level, coarser levels underneath as a fallback.
  // Returns whether the view's own level is all here.
  const paintTiles = (im, cam, px, moving) => {
    let complete = true;
    const zTop = zoomFor(cam, bd.maxZoom);
    // Every level already downloaded, coarse first and finer on top (one
    // level finer than needed too, as the end of a glide is often
    // preloaded). A still camera also downloads its own level and the one
    // two coarser; a moving one downloads nothing (a glide would otherwise
    // ask for every level it passes).
    const want = moving ? [] : [Math.max(2, zTop - 2), zTop];
    const levels = Array.from({ length: Math.min(bd.maxZoom, zTop + 1) - 1 }, (_, i) => i + 2);
    for (const z of levels) {
      for (const t of tilesFor(cam, z, M.w, M.h)) {
        const url = tileUrl(bd, t);
        const tl = want.includes(z) ? tile(url) : touch(url) || { img: null, done: false };
        if (!tl.img) {
          if (z === zTop && !tl.done) complete = false;
          continue;
        }
        const n = 2 ** z;
        const wx0 = -180 + (t.x * 360) / n;
        const wy0 = 180 * (1 - (2 * t.y) / n);
        const [sx, sy] = px([wx0, wy0]);
        const sizePx = (360 / n) * cam.k;
        im.drawImage(tl.img, sx, sy, sizePx + 0.5, sizePx + 0.5);
      }
    }
    return complete;
  };
  const statesPath = (c, px) => {
    for (const rings of Object.values(stateShapes)) {
      for (const ring of rings) {
        ring.forEach((p, j) => {
          const [x, y] = px(p);
          if (j) c.lineTo(x, y);
          else c.moveTo(x, y);
        });
        c.closePath();
      }
    }
  };
  // The base with layering (R): every ground layer on its own, at its opacity and color, onto a
  // see-through cache (nothing painted where the ground is off). Returns whether it's complete.
  const layeredBase = (cam, px, moving, focus) => {
    const b = base.ctx;
    b.clearRect(0, 0, M.w, M.h);
    let complete = true;
    const imageryOn = !!bd.url && R.imagery.show && R.imagery.alpha > 0;
    if (imageryOn) {
      const im = imagery.ctx;
      im.clearRect(0, 0, M.w, M.h);
      im.fillStyle = '#070b14';
      im.fillRect(0, 0, M.w, M.h);
      complete = paintTiles(im, cam, px, moving);
      // Outside the lower 48 dimmed, the states tinted (as the basemap always is), in the imagery itself.
      im.save();
      im.beginPath();
      im.rect(0, 0, M.w, M.h);
      statesPath(im, px);
      im.clip('evenodd');
      im.fillStyle = `rgba(5,9,18,${bd.dim})`;
      im.fillRect(0, 0, M.w, M.h);
      im.restore();
      if (bd.tint) {
        im.save();
        im.beginPath();
        statesPath(im, px);
        im.clip('evenodd');
        im.fillStyle = `rgba(8,14,28,${bd.tint})`;
        im.fillRect(0, 0, M.w, M.h);
        im.restore();
      }
      if (R.gray > 0) {
        im.save();
        im.globalCompositeOperation = 'saturation';
        im.globalAlpha = R.gray;
        im.fillStyle = '#808080';
        im.fillRect(0, 0, M.w, M.h);
        im.restore();
      }
      b.globalAlpha = R.imagery.alpha;
      put(b, imagery.c, 0, 0);
      b.globalAlpha = 1;
    } else {
      if (R.water.show && R.water.alpha > 0) {
        b.globalAlpha = R.water.alpha;
        b.fillStyle = R.water.color || look?.water || '#0d1526';
        b.fillRect(0, 0, M.w, M.h);
      }
      if (R.land.show && R.land.alpha > 0) {
        b.globalAlpha = R.land.alpha;
        b.beginPath();
        statesPath(b, px);
        b.fillStyle = R.land.color || look?.land || '#162238';
        b.fill('evenodd');
      }
      b.globalAlpha = 1;
    }
    if (R.counties.show ?? countiesOn) {
      b.globalAlpha = R.counties.alpha;
      const dflt = imageryOn ? `rgba(10,10,10,${Math.min(0.75, 0.25 + cam.k / 60)})` : rgba(look?.boundary, Math.min(0.32, 0.12 + cam.k / 300)) || 'rgba(226,232,240,0.2)';
      drawCounties(b, cam, px, R.counties.color ? fade(R.counties.color, Math.min(0.85, 0.35 + cam.k / 120)) : dflt, R.counties.width);
      b.globalAlpha = 1;
      if (!countyLines && !countyDone) complete = false;
    }
    if (focus && stateShapes[focus]) {
      trace(b, stateShapes[focus], px);
      b.fillStyle = 'rgba(56,189,248,0.14)';
      b.fill('evenodd');
    }
    const l = lines.ctx;
    l.clearRect(0, 0, M.w, M.h);
    l.lineJoin = 'round';
    if ((R.states.show ?? look?.states !== false) && R.states.alpha > 0) {
      l.globalAlpha = R.states.alpha;
      for (const [code, rings] of Object.entries(stateShapes)) {
        if (code === focus) continue;
        trace(l, rings, px);
        l.strokeStyle = R.states.color ? fade(R.states.color, 0.9) : (look && rgba(look.boundary, 0.6)) || 'rgba(226,232,240,0.38)';
        l.lineWidth = R.states.width ?? (look ? 1.7 : 1.4);
        l.stroke();
      }
      l.globalAlpha = 1;
    }
    if (focus && stateShapes[focus]) {
      trace(l, stateShapes[focus], px);
      l.save();
      l.shadowColor = accent;
      l.shadowBlur = 24;
      l.strokeStyle = accent;
      l.lineWidth = 5;
      l.stroke();
      l.restore();
      l.strokeStyle = '#ffffff';
      l.lineWidth = 1.5;
      l.stroke();
    }
    return complete;
  };
  const drawMapHere = function drawMap(ctx, camIn, { focus = null, layers = [], cityLabels = true, points = [], tracks = [], paths = [], tags = [], stateLabels = isolated ? panel.stateLabels !== false : STATE_LABELS, radar = null, dim = 0, outlines = [], picks = null } = {}) {
    E = env();
    M = E.M;
    R = (isolated && panel.layering?.()) || null;
    fitCaches();
    const cam = isolated ? camIn : viewCam(camIn);
    if (!isolated) camLog?.push(cam);
    const px = (p) => [M.w / 2 + (p[0] - cam.cx) * cam.k, M.h / 2 - (p[1] - cam.cy) * cam.k];
    const camKey = `${cam.cx.toFixed(4)}|${cam.cy.toFixed(4)}|${cam.k.toFixed(3)}`;
    // While the camera moves, draw with tiles already here and download none:
    // a glide would otherwise ask for every zoom level it passes through.
    const moving = camKey !== lastCam;
    lastCam = camKey;
    const key = R ? `${camKey}|${focus || ''}|${JSON.stringify(R)}` : `${camKey}|${focus || ''}`;
    if (key !== baseKey && R) {
      baseKey = layeredBase(cam, px, moving, focus) ? key : null;
    } else if (key !== baseKey) {
      const b = base.ctx;
      b.clearRect(0, 0, M.w, M.h);
      b.fillStyle = '#070b14';
      b.fillRect(0, 0, M.w, M.h);
      // Imagery: the best loaded level, coarser levels underneath as a fallback.
      let complete = true;
      if (bd.url) {
        const im = imagery.ctx;
        im.clearRect(0, 0, M.w, M.h);
        complete = paintTiles(im, cam, px, moving);
        // Everything outside the lower 48 dimmed; the states at full strength.
        put(b, imagery.c, 0, 0);
        b.fillStyle = `rgba(5,9,18,${bd.dim})`;
        b.fillRect(0, 0, M.w, M.h);
        b.save();
        b.beginPath();
        for (const rings of Object.values(stateShapes)) {
          for (const ring of rings) {
            ring.forEach((p, j) => {
              const [x, y] = px(p);
              if (j) b.lineTo(x, y);
              else b.moveTo(x, y);
            });
            b.closePath();
          }
        }
        b.clip('evenodd');
        put(b, imagery.c, 0, 0);
        if (bd.tint) {
          b.fillStyle = `rgba(8,14,28,${bd.tint})`;
          b.fillRect(0, 0, M.w, M.h);
        }
        if (countiesOn) drawCounties(b, cam, px, `rgba(10,10,10,${Math.min(0.75, 0.25 + cam.k / 60)})`);
        b.restore();
      } else {
        b.fillStyle = look?.water || '#0d1526';
        b.fillRect(0, 0, M.w, M.h);
        for (const rings of Object.values(stateShapes)) {
          trace(b, rings, px);
          b.fillStyle = look?.land || '#162238';
          b.fill('evenodd');
        }
        if (countiesOn) drawCounties(b, cam, px, rgba(look?.boundary, Math.min(0.32, 0.12 + cam.k / 300)) || 'rgba(226,232,240,0.2)');
      }
      if (countiesOn && !countyLines && !countyDone) complete = false; // drawn again once they're in
      if (focus && stateShapes[focus]) {
        trace(b, stateShapes[focus], px);
        b.fillStyle = 'rgba(56,189,248,0.14)';
        b.fill('evenodd');
      }
      const l = lines.ctx;
      l.clearRect(0, 0, M.w, M.h);
      l.lineJoin = 'round';
      for (const [code, rings] of Object.entries(stateShapes)) {
        if (code === focus || look?.states === false) continue;
        trace(l, rings, px);
        l.strokeStyle = (look && rgba(look.boundary, 0.6)) || 'rgba(226,232,240,0.38)';
        l.lineWidth = look ? 1.7 : 1.4;
        l.stroke();
      }
      if (focus && stateShapes[focus]) {
        // The featured state: a soft glow, then a crisp line.
        trace(l, stateShapes[focus], px);
        l.save();
        l.shadowColor = accent;
        l.shadowBlur = 24;
        l.strokeStyle = accent;
        l.lineWidth = 5;
        l.stroke();
        l.restore();
        l.strokeStyle = '#ffffff';
        l.lineWidth = 1.5;
        l.stroke();
      }
      // Imagery still arriving: draw again next frame.
      baseKey = complete ? key : null;
    }
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(M.x, M.y, M.w, M.h, M.r);
    ctx.clip();
    put(ctx, base.c, M.x, M.y);
    if (R?.wash) paintWash(ctx, M, R.wash);
    // The weather's opacity (layering; 1 as always). Its colors are never changed.
    const W = R ? (R.weather.show ? R.weather.alpha : 0) : 1;
    const roadCells = (R?.roads.show ?? roadsOn()) ? roadsFor(cam, M.w, M.h) : [];
    for (const w of roadCells.waiting || []) {
      // Still downloading: the preview draws again once they're in (as with map tiles).
      pending.add(w);
      w.then(() => pending.delete(w));
    }
    const onMap = (fn) => {
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(M.x, M.y, M.w, M.h, M.r);
      ctx.clip();
      ctx.translate(M.x, M.y);
      try {
        fn();
      } finally {
        ctx.restore();
      }
    };
    // (Layered: the darkening is for the ground under the radar, so only as strong as the ground.)
    const dimA = R ? dim * Math.max(R.imagery.show && bd.url ? R.imagery.alpha : 0, R.land.show ? R.land.alpha : 0) : dim;
    if (dimA)
      onMap(() => {
        ctx.fillStyle = `rgba(4,8,16,${dimA})`;
        ctx.fillRect(0, 0, M.w, M.h);
      });
    // Radar: every pixel one real range bin of the scan (drawn for this exact
    // view once the camera holds still; the whole scan, scaled, until then).
    if (radar?.details?.radial && W > 0)
      onMap(() => {
        const d = radar.details;
        const view = radarViews.get(radarKey(d, cam));
        if (!view && !moving) radarView(d, cam);
        ctx.globalAlpha = (radar.alpha ?? 0.92) * W;
        ctx.imageSmoothingEnabled = false; // bins stay sharp-edged, as measured
        if (view) ctx.drawImage(view, 0, 0, M.w, M.h);
        else if (d.canvas && d.bounds) {
          const [[s, w], [n, e]] = d.bounds;
          const [ax, ay] = px(toWorld([w, n]));
          const [bx, by] = px(toWorld([e, s]));
          ctx.drawImage(d.canvas, ax, ay, bx - ax, by - ay);
        }
      });
    // Radar that paints itself (a replay's archived composite tiles): in the same place, under
    // roads, lines, labels and warnings.
    else if (radar?.paint && W > 0)
      onMap(() => {
        if (W < 1) ctx.globalAlpha = W;
        radar.paint(ctx, cam, px, M.w, M.h);
      });
    // Roads: on the imagery (and radar), under the weather data (its colors are never covered).
    if (roadCells.length)
      onMap(() => {
        if (R) ctx.globalAlpha = R.roads.alpha;
        drawRoadLines(ctx, cam, roadCells, px, M.w, M.h, roadKinds);
      });
    for (const layer0 of W > 0 ? layers : []) {
      const layer = W < 1 ? { ...layer0, alpha: (layer0.alpha ?? 1) * W } : layer0;
      let c = layerCache.get(layer.id);
      if (!c) {
        c = { ...canvasOf(), key: null, shown: 0 };
        layerCache.set(layer.id, c);
      }
      const lk = `${key}|${layer.key || ''}`;
      // A layer that paints itself (custom forecast areas).
      if (layer.paint) {
        if (lk !== c.key) {
          c.key = lk;
          c.ctx.clearRect(0, 0, M.w, M.h);
          c.ctx.save();
          layer.paint(c.ctx, px);
          c.ctx.restore();
        }
        if ((layer.alpha ?? 1) > 0.001) {
          ctx.globalAlpha = layer.alpha ?? 1;
          put(ctx, c.c, M.x, M.y);
          ctx.globalAlpha = 1;
        }
        continue;
      }
      // merge: one area of one color, drawn as a single fill with one outer
      // edge (no lines between the zones it's made of).
      if (layer.merge) {
        if (lk !== c.key) {
          c.key = lk;
          c.edge ||= canvasOf();
          const f = c.ctx;
          const e = c.edge.ctx;
          f.clearRect(0, 0, M.w, M.h);
          e.clearRect(0, 0, M.w, M.h);
          for (const item of layer.items) {
            trace(f, item.rings, px);
            f.fillStyle = layer.solid(item);
            f.fill('nonzero');
          }
          e.lineJoin = 'round';
          for (const item of layer.items) {
            trace(e, item.rings, px);
            e.strokeStyle = layer.stroke(item);
            e.lineWidth = (layer.lineWidth || 3) * 2;
            e.stroke();
          }
          e.globalCompositeOperation = 'destination-out'; // keep only the part outside the area
          for (const item of layer.items) {
            trace(e, item.rings, px);
            e.fill('nonzero');
          }
          e.globalCompositeOperation = 'source-over';
        }
        const a = layer.alpha ?? 1;
        ctx.globalAlpha = a * (layer.fillAlpha ?? 0.55);
        put(ctx, c.c, M.x, M.y);
        ctx.globalAlpha = a;
        put(ctx, c.edge.c, M.x, M.y);
        ctx.globalAlpha = 1;
        continue;
      }
      const shown = layer.shown ?? layer.items.length;
      if (lk !== c.key || shown < c.shown) {
        c.ctx.clearRect(0, 0, M.w, M.h);
        c.shown = 0;
        c.key = lk;
      }
      for (let i = c.shown; i < shown; i++) {
        const item = layer.items[i];
        trace(c.ctx, item.rings, px);
        c.ctx.fillStyle = layer.fill(item);
        c.ctx.fill(layer.evenodd ? 'evenodd' : 'nonzero');
        if (layer.stroke) {
          c.ctx.strokeStyle = layer.stroke(item);
          c.ctx.lineWidth = layer.lineWidth || 3;
          c.ctx.lineJoin = 'round';
          c.ctx.stroke();
        }
      }
      c.shown = shown;
      if ((layer.alpha ?? 1) > 0.001) {
        ctx.globalAlpha = layer.alpha ?? 1;
        put(ctx, c.c, M.x, M.y);
        ctx.globalAlpha = 1;
      }
    }
    put(ctx, lines.c, M.x, M.y);
    // Edges darkened softly: clear out to the short side's reach, dark at the long side's (a tall
    // frame used to get these the wrong way round: a dark ring in the middle).
    const shade = R ? R.shade : 1;
    if (shade > 0) {
      const v = ctx.createRadialGradient(M.x + M.w / 2, M.y + M.h / 2, Math.min(M.w, M.h) * 0.45, M.x + M.w / 2, M.y + M.h / 2, Math.max(M.w, M.h) * 0.72);
      v.addColorStop(0, 'rgba(0,0,0,0)');
      v.addColorStop(1, R ? `rgba(0,0,0,${0.45 * shade})` : 'rgba(0,0,0,0.45)');
      ctx.fillStyle = v;
      ctx.fillRect(M.x, M.y, M.w, M.h);
    }
    // The weather drawn over the map (warnings, paths, tracks, reports) at its layering opacity.
    if (W < 1) ctx.globalAlpha = W;
    // Warning outlines: a dark edge, then the warning's color.
    if (outlines.length && W > 0)
      onMap(() => {
        ctx.globalAlpha = W;
        ctx.lineJoin = 'round';
        for (const pass of [0, 1])
          for (const o of outlines) {
            ctx.beginPath();
            for (const ring of o.rings)
              ring.forEach((p, i) => {
                const [x, y] = px(p);
                if (i) ctx.lineTo(x, y);
                else ctx.moveTo(x, y);
              });
            ctx.closePath();
            ctx.strokeStyle = pass ? o.color : 'rgba(0,0,0,0.85)';
            ctx.lineWidth = pass ? o.width || 5 : (o.width || 5) + 4;
            ctx.stroke();
          }
      });
    // Paths: all dark outlines first, then the colors, so crossings stay clean.
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const pass of [0, 1]) {
      for (const p of paths) {
        ctx.beginPath();
        p.pts.forEach((pt, i) => {
          const [x, y] = px(pt);
          if (i) ctx.lineTo(M.x + x, M.y + y);
          else ctx.moveTo(M.x + x, M.y + y);
        });
        ctx.strokeStyle = pass ? p.color : 'rgba(0,0,0,0.6)';
        ctx.lineWidth = pass ? p.width : p.width + 5;
        ctx.stroke();
      }
    }
    for (const tr of tracks) {
      const [x0, y0] = px(tr.from);
      const [x1, y1] = px(tr.to);
      ctx.lineCap = 'round';
      ctx.strokeStyle = 'rgba(0,0,0,0.55)';
      ctx.lineWidth = tr.width + 6;
      ctx.beginPath();
      ctx.moveTo(M.x + x0, M.y + y0);
      ctx.lineTo(M.x + x1, M.y + y1);
      ctx.stroke();
      ctx.strokeStyle = tr.color;
      ctx.lineWidth = tr.width;
      ctx.stroke();
    }
    for (const pt of points) {
      const [x, y] = px(pt.at);
      ctx.beginPath();
      ctx.arc(M.x + x, M.y + y, pt.r || 9, 0, Math.PI * 2);
      ctx.fillStyle = pt.color;
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = 'rgba(0,0,0,0.75)';
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    if (!E.labels) tags = [];
    if (R && R.stateLabels.show != null) stateLabels = R.stateLabels.show;
    if (R && R.cities.show != null) cityLabels = cityLabels && R.cities.show;
    if (stateLabels && E.labels) drawStateLabels(ctx, cam, px, tags.map((tg) => px(tg.at)));
    // (picks: a design's places, named in place of the automatic ones; picks.avoid(cam) its marks.)
    const labelStyle = R ? R.labels : null;
    const cityColor = R?.labels.color || labelColor;
    const labelBoxes = !E.labels || (R && R.cities.show === false) ? [] : picks ? drawPicks(ctx, px, { ...picks, color: R?.labels.color || picks.color || labelColor, avoid: picks.avoid?.(cam, M) || [] }, { M, keepOut: E.keepOut, labelStyle }) : cityLabels ? drawCities(ctx, cam, px, townsOn(), cityColor, { M, captionY: E.captionY, footInMap: E.footInMap, cityScale: E.cityScale, cityThin: E.cityThin, keepOut: E.keepOut, labelStyle }) : [];
    // Route shields, kept off the city labels.
    if (roadCells.length && E.labels) {
      // Also clear of the caption band, the brand badge and the credit strip (videos).
      const keepOut = [...labelBoxes];
      if (E.captionY != null) keepOut.push({ x0: 0, y0: E.captionY - M.y - 62, x1: M.w, y1: E.captionY - M.y + 62 });
      if (E.footInMap) keepOut.push({ x0: 0, y0: 0, x1: 560, y1: 120 }, { x0: 0, y0: M.h - 96, x1: M.w, y1: M.h });
      onMap(() => drawShields(ctx, cam, roadCells, px, M.w, M.h, keepOut, roadKinds));
    }
    // Tags: a pill above the spot, pointing down at it.
    for (const tg of tags) {
      const [x, y] = px(tg.at);
      const X = M.x + x;
      const Y = M.y + y;
      ctx.font = `800 ${Math.round(32 * E.textScale)}px ${E.body}`;
      const w = ctx.measureText(tg.text).width + 34;
      const h = Math.round(48 * E.textScale);
      const bx = Math.max(M.x + 8, Math.min(X - w / 2, M.x + M.w - w - 8));
      const by = Math.max(M.y + 8, Y - h - 16);
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.5)';
      ctx.shadowBlur = 10;
      ctx.fillStyle = 'rgba(8,12,22,0.88)';
      ctx.beginPath();
      ctx.roundRect(bx, by, w, h, 10);
      ctx.fill();
      ctx.restore();
      ctx.fillStyle = tg.color || '#ffffff';
      ctx.beginPath();
      ctx.moveTo(Math.max(bx + 12, Math.min(X, bx + w - 12)) - 9, by + h);
      ctx.lineTo(Math.max(bx + 12, Math.min(X, bx + w - 12)) + 9, by + h);
      ctx.lineTo(X, Math.min(Y - 4, by + h + 12));
      ctx.closePath();
      ctx.fill();
      ctx.fillRect(bx, by + h - 5, w, 5);
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(tg.text, bx + w / 2, by + h / 2 - 2);
      ctx.textBaseline = 'alphabetic';
    }
    ctx.restore();
    if (R && !R.frame) return;
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.beginPath();
    ctx.roundRect(M.x, M.y, M.w, M.h, M.r);
    ctx.stroke();
  };
  // In frame pixels, wherever the template's column is.
  // A panel draws in the canvas's current units (its composition places it).
  const drawMap = isolated ? drawMapHere : (ctx, cam, opts) => absolute(ctx, () => drawMapHere(ctx, cam, opts));
  // Radar loops: draw scans for a view ahead of time (before a video is made).
  drawMap.warmRadar = (cam, details) => (details?.radial ? radarView(details, isolated ? cam : viewCam(cam)) : Promise.resolve());
  // Lets go of the cached canvases and radar views now (a removed panel).
  drawMap.dispose = () => {
    for (const c of [base, lines, imagery, ...[...layerCache.values()].flatMap((x) => (x.edge ? [x, x.edge] : [x]))]) {
      c.c.width = 0;
      c.c.height = 0;
    }
    layerCache.clear();
    radarViews.clear();
    baseKey = null;
  };
  return drawMap;
}

export function drawBackground(ctx) {
  toFrame(ctx);
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, S.bg);
  g.addColorStop(1, `rgb(${hexRgb(S.bg).map((v) => Math.min(255, Math.round(v * 1.12 + 6))).join(',')})`); // a touch lighter at the bottom
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, FW, H);
  // From here the template draws in its column (moved and scaled in other shapes).
  inColumn(ctx);
  if (FOOT_IN_MAP) {
    // The panel the numbers sit in.
    ctx.fillStyle = 'rgba(255,255,255,0.045)';
    ctx.strokeStyle = 'rgba(255,255,255,0.09)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(28, CARD_Y - 10, W - 56, 364, 24);
    ctx.fill();
    ctx.stroke();
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
}

// Big header text (up to 3 lines) and an optional second line in the accent
// color (the date or period); in videos, an accent bar along the map's top.
export function drawHeader(ctx, text, alpha = 1, y = 196, sub = null) {
  ctx.globalAlpha = alpha;
  ctx.fillStyle = S.title;
  ctx.textAlign = 'center';
  const room = sub ? 176 : 232;
  const cy = sub ? 160 : y;
  // The chosen size, made smaller only when the title wouldn't fit above the map.
  let k = S.titleScale;
  let lines;
  for (;;) {
    ctx.font = `${S.headWeight || 800} ${Math.round(70 * k)}px ${S.head}`;
    lines = wrapText(ctx, text, 960);
    if ((lines.length <= (sub ? 2 : 3) && lines.length * 84 * k <= room) || k < 0.55) break;
    k *= 0.93;
  }
  lines.slice(0, 3).forEach((line, i, arr) => ctx.fillText(line, W / 2, cy + i * 84 * k - (arr.length - 1) * 38 * k));
  if (sub) {
    ctx.fillStyle = S.accent;
    ctx.font = `700 ${Math.round(34 * S.textScale)}px ${S.body}`;
    if ('letterSpacing' in ctx) ctx.letterSpacing = '2px';
    ctx.fillText(String(sub).toUpperCase(), W / 2, 282, 1000);
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
  }
  ctx.globalAlpha = 1;
  if (FOOT_IN_MAP) {
    ctx.fillStyle = S.accent;
    absolute(ctx, () => (BAR === 'side' ? ctx.fillRect(MAP.x + MAP.w, 0, 6, H) : ctx.fillRect(MAP.x, MAP.y - 6, MAP.w, 6)));
  }
}

// The data credit plus the imagery's, when there is imagery.
export const withImagery = (credit, backdrop) => (BACKDROPS[backdrop]?.credit ? `${credit.replace(/\.?$/, '.')} Imagery: ${BACKDROPS[backdrop].credit}.` : credit);

// Where the current frame's source credit is drawn (frame pixels), so
// nothing you add can cover it: the strip along the bottom of the map in
// videos, the name and credit lines under the column in graphics.
export function creditBox() {
  if (FOOT_IN_MAP && !COL_WHOLE) return { x: MAP.x, y: MAP.y + MAP.h - 90, w: MAP.w, h: 90 };
  const top = FOOT_Y - 60;
  const bottom = FOOT_Y + 38 + 29 * 2 + 8; // the name, then up to three credit lines
  const x0 = W / 2 - CREDIT_W / 2;
  return { x: COL.x + x0 * COL.s, y: COL.y + top * COL.s, w: CREDIT_W * COL.s, h: (bottom - top) * COL.s };
}

// Footer: the logo (or name) and the data credit. opts: { logo, footer }.
export function drawFooter(ctx, opts, credit0) {
  // Roads and town names come from the Census: credited when this piece shows them.
  const credit = ROADS && roadViews ? `${credit0.replace(/\.?$/, '.')} Roads and places: US Census.` : credit0;
  if (FOOT_IN_MAP && !opts.noMap) {
    // A template without a map, scaled to fit: its badge and credit scale with it (in its column).
    if (COL_WHOLE) {
      const keep = { ...MAP };
      Object.assign(MAP, { x: 0, y: 312, w: 1080, h: 800 });
      try {
        return drawMapFooter(ctx, opts, credit);
      } finally {
        Object.assign(MAP, keep);
      }
    }
    return absolute(ctx, () => drawMapFooter(ctx, opts, credit));
  }
  drawPlainFooter(ctx, opts, credit);
}
function drawMapFooter(ctx, opts, credit) {
  {
    // The brand: logo and name in a badge at the map's top left.
    ctx.save();
    // Your own branding shows only what you gave it (no Weather Spectrum logo in its place).
    const logo = opts.logo || (opts.branded ? null : siteLogo);
    const name = opts.footer ?? 'theweatherspectrum.com';
    const badge = !!(logo || name);
    const lh = name ? 56 : 76;
    const lw = logo ? (logo.naturalWidth / logo.naturalHeight) * lh : 0;
    ctx.font = `800 ${Math.round(30 * S.textScale)}px ${S.body}`;
    const tw = name ? ctx.measureText(name).width : 0;
    const bw = 28 + (logo ? lw : 0) + (logo && name ? 16 : 0) + tw + 24;
    const bh = lh + 22;
    const bx = MAP.x + 18;
    const by = MAP.y + 18;
    if (badge) {
    ctx.shadowColor = 'rgba(0,0,0,0.45)';
    ctx.shadowBlur = 14;
    ctx.fillStyle = 'rgba(8,12,22,0.8)';
    ctx.beginPath();
    ctx.roundRect(bx, by, bw, bh, 14);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = S.accent;
    ctx.beginPath();
    ctx.roundRect(bx, by, 7, bh, [14, 0, 0, 14]);
    ctx.fill();
    if (logo) ctx.drawImage(logo, bx + 22, by + 11, lw, lh);
    if (name) {
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(name, bx + 22 + (logo ? lw + 16 : 0), by + bh / 2 + 1);
      ctx.textBaseline = 'alphabetic';
    }
    }
    ctx.font = `500 21px ${S.body}`;
    const lines = [];
    for (const word of credit.split(' ')) {
      const cur = lines[lines.length - 1];
      if (cur != null && ctx.measureText(`${cur} ${word}`).width <= MAP.w - 48) lines[lines.length - 1] = `${cur} ${word}`;
      else lines.push(word);
    }
    const strip = 18 + lines.length * 25;
    const g = ctx.createLinearGradient(0, MAP.y + MAP.h - strip - 20, 0, MAP.y + MAP.h);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(0,0,0,0.7)');
    ctx.fillStyle = g;
    ctx.fillRect(MAP.x, MAP.y + MAP.h - strip - 20, MAP.w, strip + 20);
    ctx.fillStyle = 'rgba(255,255,255,0.78)';
    ctx.textAlign = 'left';
    lines.forEach((line, i) => ctx.fillText(line, MAP.x + 24, MAP.y + MAP.h - 14 - (lines.length - 1 - i) * 25));
    ctx.restore();
  }
}
function drawPlainFooter(ctx, opts, credit) {
  ctx.textAlign = 'center';
  if (opts.logo) {
    const lh = 70;
    const lw = (opts.logo.naturalWidth / opts.logo.naturalHeight) * lh;
    ctx.drawImage(opts.logo, W / 2 - lw / 2, FOOT_Y - 55, lw, lh);
  } else if (opts.footer || !opts.branded) {
    ctx.fillStyle = S.sub;
    ctx.font = font(700, 36);
    ctx.fillText(opts.footer || 'theweatherspectrum.com', W / 2, FOOT_Y);
  }
  ctx.fillStyle = S.muted;
  ctx.font = `500 24px ${S.body}`;
  // Wrapped under the name, clear of the right-side buttons.
  const lines = [];
  for (const word of credit.split(' ')) {
    const cur = lines[lines.length - 1];
    if (cur != null && ctx.measureText(`${cur} ${word}`).width <= CREDIT_W) lines[lines.length - 1] = `${cur} ${word}`;
    else lines.push(word);
  }
  lines.forEach((line, i) => ctx.fillText(line, W / 2, FOOT_Y + 38 + i * 29));
}

// Segment helpers: segs = { name: [start, end] } in order.
export function segmenter(segs) {
  const order = Object.keys(segs);
  const at = (t) => order.find((k) => t < segs[k][1]) || order[order.length - 1];
  const local = (t, name) => t - segs[name][0];
  return { order, at, local };
}
