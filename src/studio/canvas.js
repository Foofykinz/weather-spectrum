import { periodRange, periodLabel } from '../warnings/history';

// Shared drawing for the studio's vertical shorts (1080 x 1920): the US map
// with state outlines, a camera that glides between areas, cached map layers
// (so recording stays smooth), and the header and footer every template uses.

export const W = 1080;
export let H = 1920; // the frame height: 1920 for videos, 1350 for feed posts (setFrame)
let FOOT_Y = 1400; // baseline of the name in the footer
let CREDIT_W = 720; // how wide the credit may run
export const FONT = 'Inter, system-ui, -apple-system, "Segoe UI", sans-serif';
// Layout for phone apps: TikTok, Reels and Shorts cover about the bottom
// quarter (captions, username, sound) and a strip on the right (like,
// comment, share), so everything that matters sits above SAFE_BOTTOM and
// numbers stay left of SAFE_RIGHT. The map is background and may run under the
// buttons.
export const SAFE_BOTTOM = 1500;
export const SAFE_RIGHT = 900;
export const MAP = { x: 40, y: 370, w: 1000, h: 600, r: 28 };
// Videos (1080 x 1920) or feed posts (1080 x 1350, 4:5). Set before building
// and before drawing; the map area and footer move with it.
const FRAMES = {
  video: { h: 1920, map: { x: 40, y: 370, w: 1000, h: 600, r: 28 }, foot: 1400, creditW: 720 }, // clear of the apps' buttons
  post: { h: 1350, map: { x: 40, y: 250, w: 1000, h: 700, r: 28 }, foot: 1262, creditW: 1000 },
  // Forecast briefings: the map edge to edge between the header band and the facts strip.
  briefing: { h: 1350, map: { x: 0, y: 196, w: 1080, h: 880, r: 0 }, foot: 1268, creditW: 1020 },
};
export function setFrame(kind) {
  const f = FRAMES[kind] || FRAMES.video;
  H = f.h;
  Object.assign(MAP, f.map);
  FOOT_Y = f.foot;
  CREDIT_W = f.creditW;
}
export const CARD_Y = 1010; // where each template's numbers start
export const LOWER_48 = { w: -125, e: -66.9, s: 24.4, n: 49.4 };
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

// Text style for every template, set by the studio before drawing (design
// settings only: fonts, colors, sizes). Secondary text follows the text color.
const hexRgb = (hex) => {
  const n = parseInt(String(hex).replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const fade = (hex, a) => `rgba(${hexRgb(hex).join(',')},${a})`;
export const DEFAULT_STYLE = { font: 'inter', title: '#ffffff', text: '#ffffff', accent: null, bg: '#0b1220', titleScale: 1, textScale: 1 };
// captionY: the center of the caption box when captions are on (city names stay out of it).
export const S = { captionY: null, head: FONT, body: FONT, headWeight: null, title: '#ffffff', text: '#ffffff', sub: '#cbd5e1', muted: '#94a3b8', bg: '#0b1220', titleScale: 1, textScale: 1 };
// style: DEFAULT_STYLE's fields; fontDef: an entry of FONTS (radar/post.js).
export function setStyle(style, fontDef, captionY = null) {
  const st = { ...DEFAULT_STYLE, ...style };
  Object.assign(S, {
    captionY,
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
const mercY = (lat) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
export const toWorld = ([lon, lat]) => [lon, (mercY(lat) * 180) / Math.PI];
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
export const US_CAMERA = cameraFor(LOWER_48);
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
const AP_STATE = {
  AL: 'ALA.', AZ: 'ARIZ.', AR: 'ARK.', CA: 'CALIF.', CO: 'COLO.', CT: 'CONN.', DE: 'DEL.', FL: 'FLA.', GA: 'GA.', ID: 'IDAHO', IL: 'ILL.', IN: 'IND.',
  IA: 'IOWA', KS: 'KAN.', KY: 'KY.', LA: 'LA.', ME: 'MAINE', MD: 'MD.', MA: 'MASS.', MI: 'MICH.', MN: 'MINN.', MS: 'MISS.', MO: 'MO.', MT: 'MONT.',
  NE: 'NEB.', NV: 'NEV.', NH: 'N.H.', NJ: 'N.J.', NM: 'N.M.', NY: 'N.Y.', NC: 'N.C.', ND: 'N.D.', OH: 'OHIO', OK: 'OKLA.', OR: 'ORE.', PA: 'PA.',
  RI: 'R.I.', SC: 'S.C.', SD: 'S.D.', TN: 'TENN.', TX: 'TEXAS', UT: 'UTAH', VT: 'VT.', VA: 'VA.', WA: 'WASH.', WV: 'W.VA.', WI: 'WIS.', WY: 'WYO.', DC: 'D.C.',
};
const SMALL_STATES = new Set(['NH', 'VT', 'MA', 'RI', 'CT', 'NJ', 'DE', 'MD', 'DC']);
// Label spots set by hand where the middle of the shape reads badly ([lon, lat]).
const LABEL_AT = { FL: [-81.7, 28.4], MI: [-84.8, 43.7], LA: [-92.4, 31.1], ID: [-114.7, 44.2], CA: [-119.8, 37.3], KY: [-85.2, 37.5], TN: [-86.4, 35.85], VA: [-78.6, 37.6], MD: [-76.8, 39.1], NY: [-75.2, 42.9], TX: [-99.2, 31.3], OK: [-97.3, 35.5], MN: [-94.4, 46.2], WV: [-80.6, 38.7] };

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
export const DEFAULT_BACKDROP = 'terrain';
// Adds a backdrop made at run time (a satellite picture for one time); returns its key.
export function registerBackdrop(key, def) {
  BACKDROPS[key] = { dim: 0.2, tint: 0, ...def };
  return key;
}
let countyLines = null; // world-coordinate lines, once loaded
let countyLoad = null;
function loadCounties() {
  if (!countyLoad) {
    countyLoad = fetch('/data/county-lines.json')
      .then((r) => (r.ok ? r.json() : null))
      .then((g) => {
        if (g) countyLines = g.geometry.coordinates.filter((l) => l.length > 1).map((l) => l.map(toWorld));
      })
      .catch(() => {});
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
const zoomFor = (cam, max) => Math.max(2, Math.min(max, Math.ceil(Math.log2((cam.k * 360) / 256))));
function tilesFor(cam, z) {
  const n = 2 ** z;
  const size = 360 / n;
  const halfW = MAP.w / 2 / cam.k;
  const halfH = MAP.h / 2 / cam.k;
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
function drawCities(ctx, cam, px) {
  if (!cities) return;
  ctx.font = CITY_FONT;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  for (const c of cities) {
    if (cam.k < c.minK) continue;
    const [mx, my] = px([c.x, c.y]);
    if (mx < 8 || my < 22 || mx + c.w > MAP.w - 8 || my > MAP.h - 22) continue;
    if (S.captionY != null && Math.abs(MAP.y + my - S.captionY) < 62) continue;
    const x = MAP.x + mx;
    const y = MAP.y + my;
    ctx.beginPath();
    ctx.arc(x, y, 5, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = 'rgba(0,0,0,0.8)';
    ctx.stroke();
    ctx.lineWidth = 6;
    ctx.strokeStyle = 'rgba(0,0,0,0.72)';
    ctx.strokeText(c.name, x + 13, y);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(c.name, x + 13, y);
  }
  ctx.textBaseline = 'alphabetic';
}

// Downloads the imagery for these camera positions (and a coarser level for
// the glides between them), so a recording never shows a missing tile.
export function preloadBackdrop(backdrop, cams) {
  const bd = BACKDROPS[backdrop];
  if (!bd?.url) return loadCities();
  const jobs = [loadCities(), ...(bd.counties ? [loadCounties()] : [])];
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
export function createMapRenderer(stateShapes, accent, backdrop = DEFAULT_BACKDROP) {
  const bd = BACKDROPS[backdrop] || BACKDROPS[DEFAULT_BACKDROP];
  const canvasOf = () => {
    const c = document.createElement('canvas');
    c.width = MAP.w;
    c.height = MAP.h;
    return { c, ctx: c.getContext('2d') };
  };
  const base = canvasOf();
  const lines = canvasOf();
  const imagery = canvasOf();
  const layerCache = new Map(); // id -> { c, ctx, key, shown }
  let baseKey = null;
  let lastCam = null; // the previous frame's camera, to tell a glide from a still view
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
  function drawStateLabels(ctx, cam, px) {
    // Only once the map is close enough for the names to fit.
    if (cam.k < 26) return;
    const size = Math.round(Math.max(24, Math.min(40, cam.k * 0.42)));
    ctx.font = `800 ${size}px ${S.body}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    if ('letterSpacing' in ctx) ctx.letterSpacing = '2px';
    for (const [code, at] of Object.entries(stateLabelPoints())) {
      if (SMALL_STATES.has(code) && cam.k < 70) continue;
      const [x, y] = px(at);
      if (x < 40 || y < 30 || x > MAP.w - 40 || y > MAP.h - 30) continue;
      const name = AP_STATE[code] || code;
      // Not where a city name is shown.
      const half = ctx.measureText(name).width / 2 + 6;
      const hit = (cities || []).some((c) => {
        if (cam.k < c.minK) return false;
        const [cx, cy] = px([c.x, c.y]);
        return cx - 8 < x + half && cx + c.w > x - half && Math.abs(cy - y) < size * 0.5 + 18;
      });
      if (hit) continue;
      ctx.lineWidth = 6;
      ctx.strokeStyle = 'rgba(0,0,0,0.6)';
      ctx.strokeText(name, MAP.x + x, MAP.y + y);
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.fillText(name, MAP.x + x, MAP.y + y);
    }
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
    ctx.textBaseline = 'alphabetic';
  }

  // points: [{ at: world [x, y], color, r }] (storm reports); tracks: [{ from, to: world [x, y], color, width (px) }].
  // paths: [{ pts: world [x, y][], color, width (px) }] (surveyed tornado paths).
  return function drawMap(ctx, cam, { focus = null, layers = [], cityLabels = true, points = [], tracks = [], paths = [], stateLabels = false } = {}) {
    const px = (p) => [MAP.w / 2 + (p[0] - cam.cx) * cam.k, MAP.h / 2 - (p[1] - cam.cy) * cam.k];
    const camKey = `${cam.cx.toFixed(4)}|${cam.cy.toFixed(4)}|${cam.k.toFixed(3)}`;
    // While the camera moves, draw with tiles already here and download none:
    // a glide would otherwise ask for every zoom level it passes through.
    const moving = camKey !== lastCam;
    lastCam = camKey;
    const key = `${camKey}|${focus || ''}`;
    if (key !== baseKey) {
      const b = base.ctx;
      b.clearRect(0, 0, MAP.w, MAP.h);
      b.fillStyle = '#070b14';
      b.fillRect(0, 0, MAP.w, MAP.h);
      // Imagery: the best loaded level, coarser levels underneath as a fallback.
      let complete = true;
      if (bd.url) {
        const im = imagery.ctx;
        im.clearRect(0, 0, MAP.w, MAP.h);
        const zTop = zoomFor(cam, bd.maxZoom);
        // Every level already downloaded, coarse first and finer on top (one
        // level finer than needed too, as the end of a glide is often
        // preloaded). A still camera also downloads its own level and the one
        // two coarser; a moving one downloads nothing (a glide would otherwise
        // ask for every level it passes).
        const want = moving ? [] : [Math.max(2, zTop - 2), zTop];
        const levels = Array.from({ length: Math.min(bd.maxZoom, zTop + 1) - 1 }, (_, i) => i + 2);
        for (const z of levels) {
          for (const t of tilesFor(cam, z)) {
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
        // Everything outside the lower 48 dimmed; the states at full strength.
        b.drawImage(imagery.c, 0, 0);
        b.fillStyle = `rgba(5,9,18,${bd.dim})`;
        b.fillRect(0, 0, MAP.w, MAP.h);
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
        b.drawImage(imagery.c, 0, 0);
        if (bd.tint) {
          b.fillStyle = `rgba(8,14,28,${bd.tint})`;
          b.fillRect(0, 0, MAP.w, MAP.h);
        }
        if (bd.counties && countyLines) {
          // Fainter when the whole country is on screen.
          b.strokeStyle = `rgba(10,10,10,${Math.min(0.75, 0.25 + cam.k / 60)})`;
          b.lineWidth = cam.k > 30 ? 1.1 : 0.7;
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
        }
        b.restore();
      } else {
        b.fillStyle = '#0d1526';
        b.fillRect(0, 0, MAP.w, MAP.h);
        for (const rings of Object.values(stateShapes)) {
          trace(b, rings, px);
          b.fillStyle = '#162238';
          b.fill('evenodd');
        }
      }
      if (focus && stateShapes[focus]) {
        trace(b, stateShapes[focus], px);
        b.fillStyle = 'rgba(56,189,248,0.14)';
        b.fill('evenodd');
      }
      const l = lines.ctx;
      l.clearRect(0, 0, MAP.w, MAP.h);
      l.lineJoin = 'round';
      for (const [code, rings] of Object.entries(stateShapes)) {
        if (code === focus) continue;
        trace(l, rings, px);
        l.strokeStyle = 'rgba(226,232,240,0.38)';
        l.lineWidth = 1.4;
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
    ctx.roundRect(MAP.x, MAP.y, MAP.w, MAP.h, MAP.r);
    ctx.clip();
    ctx.drawImage(base.c, MAP.x, MAP.y);
    for (const layer of layers) {
      let c = layerCache.get(layer.id);
      if (!c) {
        c = { ...canvasOf(), key: null, shown: 0 };
        layerCache.set(layer.id, c);
      }
      const lk = `${key}|${layer.key || ''}`;
      // merge: one area of one color, drawn as a single fill with one outer
      // edge (no lines between the zones it's made of).
      if (layer.merge) {
        if (lk !== c.key) {
          c.key = lk;
          c.edge ||= canvasOf();
          const f = c.ctx;
          const e = c.edge.ctx;
          f.clearRect(0, 0, MAP.w, MAP.h);
          e.clearRect(0, 0, MAP.w, MAP.h);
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
        ctx.drawImage(c.c, MAP.x, MAP.y);
        ctx.globalAlpha = a;
        ctx.drawImage(c.edge.c, MAP.x, MAP.y);
        ctx.globalAlpha = 1;
        continue;
      }
      const shown = layer.shown ?? layer.items.length;
      if (lk !== c.key || shown < c.shown) {
        c.ctx.clearRect(0, 0, MAP.w, MAP.h);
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
        ctx.drawImage(c.c, MAP.x, MAP.y);
        ctx.globalAlpha = 1;
      }
    }
    ctx.drawImage(lines.c, MAP.x, MAP.y);
    const v = ctx.createRadialGradient(MAP.x + MAP.w / 2, MAP.y + MAP.h / 2, MAP.h * 0.45, MAP.x + MAP.w / 2, MAP.y + MAP.h / 2, MAP.w * 0.72);
    v.addColorStop(0, 'rgba(0,0,0,0)');
    v.addColorStop(1, 'rgba(0,0,0,0.45)');
    ctx.fillStyle = v;
    ctx.fillRect(MAP.x, MAP.y, MAP.w, MAP.h);
    // Paths: all dark outlines first, then the colors, so crossings stay clean.
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const pass of [0, 1]) {
      for (const p of paths) {
        ctx.beginPath();
        p.pts.forEach((pt, i) => {
          const [x, y] = px(pt);
          if (i) ctx.lineTo(MAP.x + x, MAP.y + y);
          else ctx.moveTo(MAP.x + x, MAP.y + y);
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
      ctx.moveTo(MAP.x + x0, MAP.y + y0);
      ctx.lineTo(MAP.x + x1, MAP.y + y1);
      ctx.stroke();
      ctx.strokeStyle = tr.color;
      ctx.lineWidth = tr.width;
      ctx.stroke();
    }
    for (const pt of points) {
      const [x, y] = px(pt.at);
      ctx.beginPath();
      ctx.arc(MAP.x + x, MAP.y + y, pt.r || 9, 0, Math.PI * 2);
      ctx.fillStyle = pt.color;
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = 'rgba(0,0,0,0.75)';
      ctx.stroke();
    }
    if (stateLabels) drawStateLabels(ctx, cam, px);
    if (cityLabels) drawCities(ctx, cam, px);
    ctx.restore();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.beginPath();
    ctx.roundRect(MAP.x, MAP.y, MAP.w, MAP.h, MAP.r);
    ctx.stroke();
  };
}

export function drawBackground(ctx) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, S.bg);
  g.addColorStop(1, `rgb(${hexRgb(S.bg).map((v) => Math.min(255, Math.round(v * 1.12 + 6))).join(',')})`); // a touch lighter at the bottom
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
}

// Big header text, up to 4 lines, centered around y.
export function drawHeader(ctx, text, alpha = 1, y = 230) {
  ctx.globalAlpha = alpha;
  ctx.fillStyle = S.title;
  ctx.textAlign = 'center';
  // The chosen size, made smaller only when the title wouldn't fit between
  // the top of the frame and the map (3 lines, about 230 px).
  let k = S.titleScale;
  let lines;
  for (;;) {
    ctx.font = `${S.headWeight || 800} ${Math.round(70 * k)}px ${S.head}`;
    lines = wrapText(ctx, text, 960);
    if ((lines.length <= 3 && lines.length * 84 * k <= 260) || k < 0.55) break;
    k *= 0.93;
  }
  lines.slice(0, 3).forEach((line, i, arr) => ctx.fillText(line, W / 2, y + i * 84 * k - (arr.length - 1) * 38 * k));
  ctx.globalAlpha = 1;
}

// The data credit plus the imagery's, when there is imagery.
export const withImagery = (credit, backdrop) => (BACKDROPS[backdrop]?.credit ? `${credit.replace(/\.?$/, '.')} Imagery: ${BACKDROPS[backdrop].credit}.` : credit);

// Footer: the logo (or name) and the data credit. opts: { logo, footer }.
export function drawFooter(ctx, opts, credit) {
  ctx.textAlign = 'center';
  if (opts.logo) {
    const lh = 70;
    const lw = (opts.logo.naturalWidth / opts.logo.naturalHeight) * lh;
    ctx.drawImage(opts.logo, W / 2 - lw / 2, FOOT_Y - 55, lw, lh);
  } else {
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
