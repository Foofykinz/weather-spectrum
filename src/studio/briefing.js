import { hatchFor } from './hatch';
import { STATES } from '../warnings/history';
import {
  W, MAP, LOWER_48, toWorld, ringsOf, cameraFor, boxOf, worldStates, createMapRenderer, drawBackground, drawFooter,
  preloadBackdrop, withImagery, cityList, registerBackdrop, wrapText, S, viewCam, absolute, HEAD_H, BELOW_Y,
} from './canvas';
import { spreadTowns } from './spreadTowns.js';
import { ownFacts } from './postText.js';
import { listNames, inside, zoneForStates, timeIn } from './live';
import { busiest, nearestCity, ratingColor, trackName } from './tornadoTracks';
import { fetchBuffered } from '../utils/fetchTimeout.js';
import { viaGateway } from '../utils/dataGateway.js';
import { stormLocation } from './postText.js';

// Forecast briefings: 1080 x 1350 posts with a header band, the map edge to
// edge (state names, city names), labeled callouts pointing at the area, and
// a strip of facts. Data is official and drawn as issued:
//   Warnings & advisories: NWS active alerts (api.weather.gov), with the
//     forecast zone / county outlines from the same API when an alert has none.
//   Severe threat: SPC day 1 and 2 tornado, wind and hail probabilities.
//   Satellite: GOES-East / GOES-West GeoColor from NASA GIBS.
//   Tornado tracks: SPC's official record, with NWS survey paths (tornadoTracks.js).
// Callouts start where they're least in the way; the studio lets you drag
// them and change their words (the words are never saved).

const NWS = 'https://api.weather.gov';
const SPC = 'https://www.spc.noaa.gov/products/outlook';
const hexA = (c, a) => (c.startsWith('#') && c.length === 7 ? `${c}${Math.round(a * 255).toString(16).padStart(2, '0')}` : c);

// ---------- layout pieces

export function headerBand(ctx, title, subtitle, color, style = 'bar') {
  const h = HEAD_H;
  if (style === 'banner') {
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, W, h);
  } else {
    ctx.fillStyle = S.bg;
    ctx.fillRect(0, 0, W, h);
    ctx.fillStyle = color;
    ctx.fillRect(0, h - 8, W, 8);
  }
  // Dark text on a light banner, light text otherwise.
  const rgb = color.startsWith('#') ? [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16)) : [0, 0, 0];
  const light = style === 'banner' && 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2] > 150;
  ctx.textAlign = 'center';
  ctx.fillStyle = style === 'banner' ? (light ? '#0b1220' : '#ffffff') : S.title;
  let k = S.titleScale;
  let lines;
  for (;;) {
    ctx.font = `${S.headWeight || 900} ${Math.round(76 * k)}px ${S.head}`;
    lines = wrapText(ctx, title.toUpperCase(), 1000);
    if (lines.length === 1 || k < 0.6) break;
    k *= 0.92;
  }
  if ('letterSpacing' in ctx) ctx.letterSpacing = '1px';
  ctx.fillText(lines[0], W / 2, subtitle ? 104 : 124, 1020);
  if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
  if (subtitle) {
    ctx.font = `700 ${Math.round(36 * S.textScale)}px ${S.body}`;
    ctx.fillStyle = style === 'banner' ? (light ? 'rgba(11,18,32,0.8)' : 'rgba(255,255,255,0.85)') : color;
    ctx.fillText(subtitle.toUpperCase(), W / 2, 158, 1000);
  }
}

// Legend chips and up to two lines of facts in the strip under the map.
export function factsStrip(ctx, legend = [], lines = []) {
  let y = BELOW_Y + 46;
  if (legend.length) {
    ctx.font = `700 ${Math.round(27 * S.textScale)}px ${S.body}`;
    const widths = legend.map((it) => 34 + ctx.measureText(it.label).width + 30);
    // As many rows as the swatches need (a key with official products added runs long).
    const rows = [[]];
    let used = 0;
    widths.forEach((w, i) => {
      if (used + w - 30 > 1020 && rows[rows.length - 1].length) {
        rows.push([]);
        used = 0;
      }
      rows[rows.length - 1].push(i);
      used += w;
    });
    ctx.textAlign = 'left';
    for (const row of rows) {
      const total = row.reduce((a, i) => a + widths[i], 0) - 30;
      let x = W / 2 - Math.min(total, 1020) / 2;
      for (const i of row) {
        const it = legend[i];
        ctx.fillStyle = it.color;
        ctx.beginPath();
        ctx.roundRect(x, y - 21, 26, 26, 5);
        ctx.fill();
        if (it.hatch) {
          // The hatching itself, on a light swatch, as on the map.
          ctx.fillStyle = '#e5e7eb';
          ctx.fill();
          ctx.fillStyle = hatchFor(+it.hatch || 1, it.hatchWeight);
          ctx.fill();
          ctx.strokeStyle = 'rgba(0,0,0,0.7)';
          ctx.lineWidth = 2;
          ctx.stroke();
        }
        ctx.fillStyle = S.text;
        ctx.fillText(it.label, x + 34, y, Math.max(40, W - 20 - x - 34));
        x += widths[i];
      }
      y += 44;
    }
  }
  ctx.textAlign = 'center';
  lines.filter(Boolean).slice(0, 2).forEach((l, i) => {
    ctx.fillStyle = i === 0 ? S.text : S.sub;
    ctx.font = `${i === 0 ? 700 : 600} ${Math.round((i === 0 ? 32 : 28) * S.textScale)}px ${S.body}`;
    ctx.fillText(l, W / 2, y + i * 40, 1020);
  });
}

// ---------- callouts

const screenOf = (cam, [lon, lat]) => {
  const [x, y] = toWorld([lon, lat]);
  return [MAP.x + MAP.w / 2 + (x - cam.cx) * cam.k, MAP.y + MAP.h / 2 - (y - cam.cy) * cam.k];
};

function calloutBox(ctx, c) {
  ctx.font = `800 ${Math.round(34 * S.textScale)}px ${S.body}`;
  const lines = String(c.text || '').split('\n').flatMap((l) => wrapText(ctx, l, 400)).slice(0, 3);
  const w = Math.max(...lines.map((l) => ctx.measureText(l).width), 60) + 58;
  const h = lines.length * Math.round(42 * S.textScale) + 30;
  return { lines, w, h };
}

// Callouts without a spot get one: a corner or side of the map near their
// target, clear of the area (box: screen box of the area) and of each other.
export function placeCallouts(ctx, callouts, cam, area) {
  const taken = [];
  for (const c of callouts) {
    const { w, h } = calloutBox(ctx, c);
    if (!c.box) {
      const [tx, ty] = screenOf(cam, c.at);
      const m = 34;
      const xs = [MAP.x + m, MAP.x + MAP.w / 2 - w / 2, MAP.x + MAP.w - w - m];
      const ys = [MAP.y + m, MAP.y + MAP.h / 2 - h / 2, MAP.y + MAP.h - h - m];
      let best = null;
      for (const x of xs)
        for (const y of ys) {
          const overArea = area && x < area.x1 && x + w > area.x0 && y < area.y1 && y + h > area.y0;
          const overOther = taken.some((t) => x < t.x + t.w && x + w > t.x && y < t.y + t.h && y + h > t.y);
          const d = Math.hypot(x + w / 2 - tx, y + h / 2 - ty);
          const score = (overArea ? 5000 : 0) + (overOther ? 9000 : 0) + Math.abs(d - 330);
          if (!best || score < best.score) best = { x, y, score };
        }
      c.box = { x: best.x, y: best.y };
    }
    taken.push({ ...c.box, w, h });
  }
}

export function drawCallouts(ctx, callouts, cam) {
  for (const c of callouts) {
    if (!c.text) continue;
    const { lines, w, h } = calloutBox(ctx, c);
    // Always inside the map.
    c.box = { x: Math.max(MAP.x + 12, Math.min(c.box.x, MAP.x + MAP.w - w - 12)), y: Math.max(MAP.y + 12, Math.min(c.box.y, MAP.y + MAP.h - h - 12)) };
    const { x, y } = c.box;
    const [tx, ty] = screenOf(cam, c.at);
    // Leader line from the nearest point of the box edge to the target.
    const ex = Math.max(x, Math.min(tx, x + w));
    const ey = Math.max(y, Math.min(ty, y + h));
    if (Math.hypot(tx - ex, ty - ey) > 24) {
      ctx.lineCap = 'round';
      ctx.strokeStyle = 'rgba(0,0,0,0.55)';
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.moveTo(ex, ey);
      ctx.lineTo(tx, ty);
      ctx.stroke();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(tx, ty, 11, 0, Math.PI * 2);
      ctx.fillStyle = c.color || '#ffffff';
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();
    }
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.45)';
    ctx.shadowBlur = 18;
    ctx.fillStyle = 'rgba(8,12,22,0.9)';
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 12);
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = c.color || '#ffffff';
    ctx.beginPath();
    ctx.roundRect(x, y, 10, h, [12, 0, 0, 12]);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = `800 ${Math.round(34 * S.textScale)}px ${S.body}`;
    const lh = Math.round(42 * S.textScale);
    lines.forEach((l, i) => ctx.fillText(l, x + 32, y + 15 + lh / 2 + i * lh));
    ctx.textBaseline = 'alphabetic';
  }
}

// Which callout part (if any) is under a canvas point: { i, part: 'box' | 'tip' }.
export function hitCallout(ctx, callouts, cam, px, py) {
  for (let i = callouts.length - 1; i >= 0; i--) {
    const c = callouts[i];
    const [tx, ty] = screenOf(cam, c.at);
    if (Math.hypot(px - tx, py - ty) < 30) return { i, part: 'tip' };
    const { w, h } = calloutBox(ctx, c);
    if (c.box && px >= c.box.x && px <= c.box.x + w && py >= c.box.y && py <= c.box.y + h) return { i, part: 'box' };
  }
  return null;
}
// Canvas point -> [lon, lat] (for moving a callout's tip).
export function lonLatAt(cam, px, py) {
  const x = cam.cx + (px - MAP.x - MAP.w / 2) / cam.k;
  const y = cam.cy - (py - MAP.y - MAP.h / 2) / cam.k;
  const lat = (Math.atan(Math.sinh((y * Math.PI) / 180)) * 180) / Math.PI;
  return [x, lat];
}

// ---------- the post

const areaBox = (cam, rings) => {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const r of rings)
    for (const p of r) {
      const [x, y] = screenOf(cam, p);
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x);
      y1 = Math.max(y1, y);
    }
  return { x0, y0, x1, y1 };
};

// spec: { title, subtitle, color, layers, rings (lon/lat, the area), cam, callouts, legend, lines, credit, fileBase, extent (lon/lat box, optional) }
function makeBriefing(spec, opts) {
  const drawMap = createMapRenderer(worldStates(opts.states), opts.accent || '#38bdf8', spec.backdrop || opts.backdrop);
  const callouts = spec.callouts || [];
  let placed = false;
  function draw(ctx) {
    drawBackground(ctx);
    const cam = viewCam(spec.cam); // your framing, if any: callouts follow it
    drawMap(ctx, cam, { layers: spec.layers || [], paths: spec.paths || [], stateLabels: true });
    // Callouts without a spot (new ones, or ones restored by undo or a saved project) get one.
    absolute(ctx, () => {
      // Callouts sit on the map: frame pixels, wherever the map is.
      if (!placed || callouts.some((c) => c.text && !c.box)) {
        placeCallouts(ctx, callouts, cam, spec.rings?.length ? areaBox(cam, spec.rings) : null);
        placed = true;
      }
      drawCallouts(ctx, callouts, cam);
    });
    // Title, second line and header style come from opts.brief, read at each
    // draw, so editing them doesn't rebuild the post (or move the callouts).
    const b = (typeof opts.brief === 'function' ? opts.brief() : opts.brief) || {};
    headerBand(ctx, b.title || spec.title, b.subtitle || spec.subtitle, spec.color, b.headerStyle);
    const own = ownFacts(b.facts); // your facts, when you've typed them
    factsStrip(ctx, spec.legend, own.length ? own : spec.lines);
    drawFooter(ctx, opts, withImagery(spec.credit, spec.backdrop || opts.backdrop));
  }
  return {
    still: true,
    briefing: true,
    duration: 0,
    draw,
    cam: spec.cam,
    callouts,
    defaults: { title: spec.title, subtitle: spec.subtitle },
    fileBase: spec.fileBase,
    preload: () => preloadBackdrop(spec.backdrop || opts.backdrop, [spec.cam]),
    // The same parts, for "Customize layout" (composition/convert.js briefingParts).
    parts: { kind: 'briefing', title: spec.title, subtitle: spec.subtitle, color: spec.color, layers: spec.layers || [], paths: spec.paths || [], cam: spec.cam, callouts, legend: spec.legend || [], factLines: (spec.lines || []).filter(Boolean), credit: spec.credit, backdrop: spec.backdrop || null, postLines: spec.postLines || [], extent: spec.extent || null },
  };
}
// The legend chips and facts under the map, drawn in a box (canvas pixels): for a customized layout.
// A box narrower than the strip (a column or a card a Remix design gives it) gets the same chips and
// lines laid out in its own width, aligned to its side, and smaller (to 60%) when they'd run past its
// foot. A box as wide as the strip draws exactly as before.
export function drawBriefingFacts(ctx, legend, lines, box, scale = 1, align = 'center') {
  if (box.w < 1020 * scale - 1) return factsInBox(ctx, legend, lines.filter(Boolean).slice(0, 2), box, scale, align);
  ctx.save();
  ctx.translate(box.x + box.w / 2 - (W / 2) * scale, box.y - (BELOW_Y + 25) * scale);
  ctx.scale(scale, scale);
  factsStrip(ctx, legend, lines);
  ctx.restore();
}
function factsInBox(ctx, legend, lines, box, scale0, align) {
  const plan = (sc) => {
    const bw = box.w / sc;
    ctx.font = `700 ${Math.round(27 * S.textScale)}px ${S.body}`;
    const widths = legend.map((it) => Math.min(bw, 34 + ctx.measureText(it.label).width));
    const rows = [[]];
    let used = 0;
    widths.forEach((w, i) => {
      if (rows[rows.length - 1].length && used + w > bw) {
        rows.push([]);
        used = 0;
      }
      rows[rows.length - 1].push(i);
      used += w + 30;
    });
    const text = lines.map((l, i) => {
      ctx.font = `${i === 0 ? 700 : 600} ${Math.round((i === 0 ? 32 : 28) * S.textScale)}px ${S.body}`;
      return wrapText(ctx, l, bw);
    });
    const h = (legend.length ? rows.length * 44 : 0) + text.reduce((a, t) => a + t.length * 38, 0) + 8;
    return { bw, widths, rows: legend.length ? rows : [], text, h };
  };
  let sc = scale0;
  let p = plan(sc);
  while (p.h * sc > box.h && sc > scale0 * 0.6) p = plan((sc *= 0.92));
  const xAt = (w) => (align === 'left' ? 0 : align === 'right' ? p.bw - w : (p.bw - w) / 2);
  ctx.save();
  ctx.translate(box.x, box.y);
  ctx.scale(sc, sc);
  ctx.textBaseline = 'alphabetic';
  let y = 30;
  ctx.font = `700 ${Math.round(27 * S.textScale)}px ${S.body}`;
  for (const row of p.rows) {
    const total = row.reduce((a, i) => a + p.widths[i], 0) + (row.length - 1) * 30;
    let x = xAt(total);
    for (const i of row) {
      const it = legend[i];
      ctx.fillStyle = it.color;
      ctx.beginPath();
      ctx.roundRect(x, y - 21, 26, 26, 5);
      ctx.fill();
      if (it.hatch) {
        ctx.fillStyle = '#e5e7eb';
        ctx.fill();
        ctx.fillStyle = hatchFor(+it.hatch || 1, it.hatchWeight);
        ctx.fill();
        ctx.strokeStyle = 'rgba(0,0,0,0.7)';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      ctx.fillStyle = S.text;
      ctx.textAlign = 'left';
      ctx.fillText(it.label, x + 34, y, Math.max(20, p.widths[i] - 34));
      x += p.widths[i] + 30;
    }
    y += 44;
  }
  ctx.textAlign = align === 'left' ? 'left' : align === 'right' ? 'right' : 'center';
  const tx = align === 'left' ? 0 : align === 'right' ? p.bw : p.bw / 2;
  p.text.forEach((ls, i) => {
    ctx.fillStyle = i === 0 ? S.text : S.sub;
    ctx.font = `${i === 0 ? 700 : 600} ${Math.round((i === 0 ? 32 : 28) * S.textScale)}px ${S.body}`;
    for (const l of ls) {
      ctx.fillText(l, tx, y + 4);
      y += 38;
    }
  });
  ctx.restore();
}
const fillLayer = (id, items, fill, stroke, lineWidth = 3) => ({ id, key: id, items, fill, stroke, lineWidth });
const worldItems = (feats, extra) => feats.map((f) => ({ ...extra(f), rings: ringsOf(f.geometry).map((r) => r.map(toWorld)) }));
const camFor = (rings, minW, minH) => (rings.length ? cameraFor(boxOf(rings, minW, minH, [0.5, 0.35])) : cameraFor(LOWER_48));
// The largest towns inside an area, spread across it (spreadTowns): one metro doesn't fill the list.
function citiesInside(rings, n = 4) {
  const out = [];
  for (const [name, st, lon, lat] of cityList() || []) if (inside(rings, lon, lat)) out.push({ name, st, lon, lat });
  return spreadTowns(out, rings, n);
}

// ---------- Warnings & advisories (NWS)

// NWS's own map colors (weather.gov hazard map), for the common land alerts.
const ALERT_COLORS = {
  'Freeze Warning': '#483D8B', 'Hard Freeze Warning': '#9400D3', 'Freeze Watch': '#00FFFF', 'Hard Freeze Watch': '#4169E1', 'Frost Advisory': '#6495ED',
  'Winter Storm Warning': '#FF69B4', 'Winter Storm Watch': '#4682B4', 'Winter Weather Advisory': '#7B68EE', 'Blizzard Warning': '#FF4500', 'Ice Storm Warning': '#8B008B',
  'Lake Effect Snow Warning': '#008B8B', 'Extreme Cold Warning': '#0000FF', 'Extreme Cold Watch': '#5F9EA0', 'Cold Weather Advisory': '#AFEEEE',
  'Wind Advisory': '#D2B48C', 'High Wind Warning': '#DAA520', 'High Wind Watch': '#B8860B', 'Extreme Heat Warning': '#C71585', 'Extreme Heat Watch': '#800000',
  'Heat Advisory': '#FF7F50', 'Red Flag Warning': '#FF1493', 'Fire Weather Watch': '#FFDEAD', 'Dense Fog Advisory': '#708090', 'Flood Warning': '#00FF00',
  'Flood Watch': '#2E8B57', 'Flood Advisory': '#00FF7F', 'Flash Flood Warning': '#8B0000', 'Coastal Flood Warning': '#228B22', 'Coastal Flood Advisory': '#7CFC00',
  'Tornado Watch': '#FFFF00', 'Severe Thunderstorm Watch': '#DB7093', 'Air Quality Alert': '#808080', 'Dust Storm Warning': '#FFE4C4', 'Blowing Dust Advisory': '#BDB76B',
};
const alertColor = (ev) => ALERT_COLORS[ev] || '#38bdf8';
// Alerts for land in the lower 48 (not marine zones, Alaska, Hawaii or territories).
const FAR = new Set(['AK', 'HI', 'PR', 'VI', 'GU', 'AS', 'MP']);
const isLand = (p) => (p.geocode?.UGC || []).some((u) => STATES[u.slice(0, 2)] && !FAR.has(u.slice(0, 2)));

// The NWS API has brief hiccups (and turns away bursts of requests): up to 3
// tries, 2 then 4 seconds apart.
async function nwsJson(url) {
  let last = null;
  for (let tries = 0; tries < 3; tries++) {
    if (tries) await new Promise((res) => setTimeout(res, 2000 * tries));
    try {
      const r = await fetchBuffered(url, { headers: { Accept: 'application/geo+json' } });
      if (r.ok) return await r.json();
      last = new Error(`NWS returned ${r.status}`);
    } catch (err) {
      last = err;
    }
  }
  throw new Error(`The NWS couldn't be reached (${last.message}). Try Refresh in a moment.`);
}
// The active alerts, kept for the session until `refresh` changes (the Refresh button),
// so choosing another alert doesn't download them all again.
let alertsCache = null;
export async function loadAlerts(refresh = 0) {
  if (alertsCache && alertsCache.refresh === refresh) return alertsCache.promise;
  // Through the data gateway when it's there (one request to the NWS for many visitors); "as of" is
  // when the gateway got them from the NWS, not when this browser got them from the gateway.
  const promise = viaGateway('nws-alerts', {}, () => nwsJson(`${NWS}/alerts/active?status=actual`)).then((r) => parseAlerts(r.data, r.meta?.fetchedAt));
  alertsCache = { refresh, promise };
  promise.catch(() => {
    if (alertsCache?.promise === promise) alertsCache = null;
  });
  return promise;
}
function parseAlerts(j, fetchedAt) {
  const alerts = (j.features || []).filter((f) => f.properties.messageType !== 'Cancel' && isLand(f.properties));
  const counts = new Map();
  for (const a of alerts) counts.set(a.properties.event, (counts.get(a.properties.event) || 0) + 1);
  return { alerts, events: [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([event, n]) => ({ event, n })), asOf: fetchedAt ? new Date(fetchedAt) : new Date() };
}
const zoneCache = new Map();
function zoneShape(url) {
  if (!zoneCache.has(url)) {
    const p = nwsJson(url).then((j) => j?.geometry || null);
    p.catch(() => zoneCache.delete(url)); // try again next time
    zoneCache.set(url, p);
  }
  return zoneCache.get(url);
}
// Outlines shipped with the site: public forecast zones (zone-shapes.json,
// scripts/build-zone-shapes.mjs) and counties (ugc-shapes.json), as
// Map(ugc -> rings of [lon, lat]).
const decode = (raw) => {
  const m = new Map();
  for (const [ugc, rings] of Object.entries(raw))
    m.set(
      ugc,
      rings.map((enc) => {
        const pts = [];
        let x = 0;
        let y = 0;
        for (let i = 0; i < enc.length; i += 2) {
          x += enc[i];
          y += enc[i + 1];
          pts.push([x / 100, y / 100]);
        }
        return pts;
      })
    );
  return m;
};
let zonesP = null;
let countiesP = null;
const outlines = (url, cache) =>
  fetchBuffered(url).then((r) => {
    if (!r.ok) throw new Error(`${url} returned ${r.status}`);
    return r.json();
  }).then(decode).catch((err) => {
    cache(null);
    throw err;
  });
const zoneOutlines = () => (zonesP ||= outlines('/data/zone-shapes.json', (v) => (zonesP = v)));
const countyOutlines = () => (countiesP ||= outlines('/data/ugc-shapes.json', (v) => (countiesP = v)));

// The alerts of one event, each with its shape: the alert's own, else its
// zones' and counties' outlines from the files above (fire weather zones, a
// different set, come from the NWS API). Every area must be found: a map with
// some missing would show the wrong area.
export async function alertShapes(alerts, event) {
  const list = alerts.filter((a) => a.properties.event === event);
  const [zones, counties] = await Promise.all([zoneOutlines(), countyOutlines()]);
  const out = [];
  const fetchJobs = [];
  for (const a of list) {
    if (a.geometry) {
      out.push({ p: a.properties, geometry: a.geometry });
      continue;
    }
    for (const url of a.properties.affectedZones || []) {
      const ugc = url.split('/').pop();
      if (FAR.has(ugc.slice(0, 2))) continue;
      const kind = url.split('/').slice(-2)[0]; // forecast | county | fire
      const rings = kind === 'forecast' ? zones.get(ugc) : kind === 'county' ? counties.get(ugc) : null;
      if (rings) out.push({ p: a.properties, geometry: { type: 'Polygon', coordinates: rings } });
      else fetchJobs.push({ p: a.properties, url });
    }
  }
  for (let i = 0; i < fetchJobs.length; i += 4) {
    let got;
    try {
      got = await Promise.all(fetchJobs.slice(i, i + 4).map((j) => zoneShape(j.url)));
    } catch {
      throw new Error("Some of the alert's zone outlines couldn't be loaded from the NWS. Try Refresh in a moment.");
    }
    got.forEach((g, k) => g && out.push({ p: fetchJobs[i + k].p, geometry: g }));
  }
  return out;
}

export const defaultAlertColor = alertColor;

// wide: the whole lower 48; otherwise the busiest area (the zone with the most others near it).
// opts.alertColor: your own color for the alert (areas, header, callout, key); NWS's otherwise.
export function buildAlertsBriefing({ shapes: all, event, asOf }, opts, wide = false) {
  if (!all.length) throw new Error(`No ${event} areas could be drawn.`);
  const color = opts.alertColor || alertColor(event);
  const mid = (s) => {
    const b = boxOf(ringsOf(s.geometry), 0, 0, [0, 0]);
    return [(b.w + b.e) / 2, (b.s + b.n) / 2];
  };
  const mids = all.map(mid);
  const near = (a, b) => Math.abs(a[0] - b[0]) < 8 && Math.abs(a[1] - b[1]) < 5;
  let best = 0;
  let bestN = -1;
  mids.forEach((m, i) => {
    const n = mids.reduce((k, o) => k + (near(m, o) ? 1 : 0), 0);
    if (n > bestN) [best, bestN] = [i, n];
  });
  const shapes = wide ? all : all.filter((s, i) => near(mids[best], mids[i]));
  const rings = shapes.flatMap((s) => ringsOf(s.geometry));
  const ugcStates = [...new Set(shapes.flatMap((s) => (s.p.geocode?.UGC || []).map((u) => u.slice(0, 2))).filter((st) => STATES[st]))];
  const zone = zoneForStates(ugcStates);
  const at = timeIn(zone);
  const day = (d) => new Date(d).toLocaleDateString('en-US', { timeZone: zone, weekday: 'short' });
  const starts = shapes.map((s) => Date.parse(s.p.onset || s.p.effective)).filter(Number.isFinite);
  const ends = shapes.map((s) => Date.parse(s.p.ends || s.p.expires)).filter(Number.isFinite);
  const from = Math.min(...starts);
  const to = Math.max(...ends);
  const when = Number.isFinite(from) && Number.isFinite(to) ? `${from > asOf ? `${day(from)} ${at(from).replace(/ [A-Z]{3,4}$/, '')}` : 'Now'} to ${day(to)} ${at(to)}` : '';
  const cam = wide ? cameraFor(LOWER_48) : camFor(rings, 4, 2.8);
  const cities = citiesInside(rings);
  const n = new Set(shapes.map((s) => s.p.id)).size;
  const plural = n === 1 ? event : event.replace(/(Warning|Watch|Advisory|Statement|Alert)$/, (w) => ({ Warning: 'Warnings', Watch: 'Watches', Advisory: 'Advisories', Statement: 'Statements', Alert: 'Alerts' })[w]);
  const centroid = (() => {
    const b = boxOf(rings, 0, 0, [0, 0]);
    // A point inside the area near the middle of its box.
    const mid = [(b.w + b.e) / 2, (b.s + b.n) / 2];
    if (inside(rings, mid[0], mid[1])) return mid;
    const r = rings.reduce((a, c) => (c.length > a.length ? c : a), rings[0]);
    return r[Math.floor(r.length / 2)];
  })();
  return makeBriefing(
    {
      title: plural,
      subtitle: when,
      color,
      cam,
      rings,
      layers: [{ id: 'alerts', key: 'alerts', merge: true, items: worldItems(all, () => ({})), solid: () => color, stroke: () => color, lineWidth: 2.5, fillAlpha: 0.55 }],
      callouts: [{ text: `${event}\nuntil ${day(to)} ${at(to)}`, at: centroid, color }],
      legend: [{ color, label: event }],
      lines: [cities.length ? `Includes ${listNames(cities.slice(0, 4).map((c) => c.name))}` : `Parts of ${listNames(ugcStates.map((s) => STATES[s]).slice(0, 4))}`],
      credit: `Data: NOAA/NWS alerts (api.weather.gov), as of ${at(asOf)}.`,
      // For the post text: each warning's "At 10:00 AM CST, ... was located near ..." sentence, newest first.
      postLines: [...new Map(shapes.map((s) => [s.p.id, s.p])).values()]
        .sort((a, b) => Date.parse(b.sent || b.effective || 0) - Date.parse(a.sent || a.effective || 0))
        .map((p) => stormLocation(p.description))
        .filter(Boolean)
        .slice(0, 3),
      fileBase: `${event.toLowerCase().replace(/\s+/g, '-')}-${new Date(asOf).toISOString().slice(0, 10)}`,
    },
    opts
  );
}

// ---------- Severe threat (SPC tornado / wind / hail probabilities)

export const THREATS = [
  { id: 'torn', label: 'Tornado', word: 'tornado', callout: 'Tornadoes possible' },
  { id: 'wind', label: 'Damaging wind', word: 'damaging wind', callout: 'Damaging winds possible' },
  { id: 'hail', label: 'Large hail', word: 'large hail', callout: 'Large hail possible' },
  // Day 3 has one combined outlook: the chance of any severe storm.
  { id: 'prob', label: 'Any severe (day 3)', word: 'severe storm', callout: 'Severe storms possible' },
];
// Which days SPC issues each: tornado, wind and hail on days 1-2; any severe on day 3.
export const threatDays = (kind) => (kind === 'prob' ? [3] : [1, 2]);

// SPC's hatched areas. Since March 2026 they're Conditional Intensity Groups (CIG1-3: how strong
// storms could be if they happen), in their own file next to the probabilities; before that, a
// "SIGN" area inside the probability file. Both come back as features of the one outlook.
export { hatchFor };
export const hatchLevel = (f) => {
  const l = String(f.properties?.LABEL || '');
  if (l === 'SIGN') return 1;
  const m = /^CIG(\d)$/.exec(l);
  return m ? +m[1] : 0;
};
export async function loadThreat(day, kind) {
  const direct = async () => {
    const r = await fetchBuffered(`${SPC}/day${day}otlk_${kind}.lyr.geojson`);
    if (!r.ok) throw new Error(`SPC returned ${r.status}`);
    return r.json();
  };
  // The probabilities through the data gateway when it serves them (tornado, wind, hail on days
  // 1-2); the intensity groups always straight from SPC.
  const viaGw = day <= 2 && ['torn', 'wind', 'hail'].includes(kind);
  const [geo, cig] = await Promise.all([
    viaGw ? viaGateway('spc-outlook', { day: String(day), kind }, direct).then((x) => x.data) : direct(),
    fetchBuffered(`${SPC}/day${day}otlk_cig${kind}.lyr.geojson`).then((x) => (x.ok ? x.json() : null)).catch(() => null),
  ]);
  // The intensity groups for this same issuance (an older file left on SPC's site is not used).
  const issue = geo.features?.[0]?.properties?.ISSUE;
  const groups = (cig?.features || []).filter((f) => f.geometry && hatchLevel(f) && (!issue || f.properties.ISSUE === issue));
  return { geo: { ...geo, features: [...(geo.features || []), ...groups] }, day, kind };
}
const hatch = () => hatchFor(1);

export function buildThreatBriefing({ geo, day, kind }, opts) {
  const t = THREATS.find((x) => x.id === kind);
  const feats = (geo.features || []).filter((f) => f.geometry && (f.geometry.coordinates?.length || 0) > 0);
  const probs = feats.filter((f) => /^0?\.\d+$/.test(String(f.properties.LABEL)));
  const sig = feats.filter((f) => hatchLevel(f)).sort((a, b) => hatchLevel(a) - hatchLevel(b));
  const p00 = feats[0]?.properties || {};
  const when = day === 1 ? 'Today' : day === 2 ? 'Tomorrow' : p00.VALID_ISO ? new Date(p00.VALID_ISO).toLocaleDateString('en-US', { timeZone: 'America/Chicago', weekday: 'long' }) : `Day ${day}`;
  if (!probs.length) throw new Error(`SPC shows no ${t.word} threat area for ${day <= 2 ? when.toLowerCase() : when}.`);
  const pct = (f) => Math.round(parseFloat(f.properties.LABEL) * 100);
  probs.sort((a, b) => pct(a) - pct(b));
  const p0 = geo.features[0].properties;
  const valid = p0.VALID_ISO ? new Date(p0.VALID_ISO) : null;
  const top = probs[probs.length - 1];
  const rings = probs.flatMap((f) => ringsOf(f.geometry));
  const topRings = ringsOf(top.geometry);
  const cam = camFor(rings, 5, 3.4);
  const colorOf = (f) => f.properties.fill || '#38bdf8';
  const accent = colorOf(top);
  const cities = citiesInside(topRings);
  const b = boxOf(topRings, 0, 0, [0, 0]);
  let at = [(b.w + b.e) / 2, (b.s + b.n) / 2];
  if (!inside(topRings, at[0], at[1])) at = topRings[0][Math.floor(topRings[0].length / 2)];
  // Your look for the outlook (opts.threatLook): how strong the area colors are (0.3-1; SPC's
  // own colors at 60% over the map by default) and how heavy the hatching is (hatch.js).
  const fillA = Math.max(0.3, Math.min(1, Number(opts.threatLook?.fill) || 0.6));
  const hw = opts.threatLook?.hatch || 'medium';
  const sigLayer = sig.length ? [{ id: 'sig', key: `sig|${hw}`, items: worldItems(sig, (f) => ({ level: hatchLevel(f) })), fill: (it) => hatchFor(it.level, hw), stroke: () => '#000000', lineWidth: hw === 'bold' ? 2 : hw === 'light' ? 1.25 : 1.6 }] : [];
  const cig = sig.some((f) => /^CIG/.test(f.properties.LABEL));
  const levels = [...new Set(sig.map(hatchLevel))];
  const spec = {
    title: `${when}'s ${t.word === 'tornado' ? 'tornado' : t.word} threat`,
    subtitle: valid ? valid.toLocaleDateString('en-US', { timeZone: 'America/Chicago', weekday: 'long', month: 'long', day: 'numeric' }) : '',
    color: accent,
    cam,
    rings,
    layers: [{ ...fillLayer('threat', worldItems(probs, (f) => ({ color: colorOf(f) })), (it) => hexA(it.color, fillA), (it) => it.color, 3), key: `threat|${fillA}` }, ...sigLayer],
    callouts: [{ text: `${t.callout}\nup to ${pct(top)}% chance`, at, color: accent }],
    legend: [
      ...[...new Set(probs.map(pct))].map((v) => ({ color: colorOf(probs.find((f) => pct(f) === v)), label: `${v}%` })),
      ...(cig
        ? levels.map((n) => ({ color: '#1f2937', label: `Intensity group ${n}`, hatch: n, hatchWeight: hw }))
        : sig.length
          ? [{ color: '#1f2937', label: kind === 'torn' ? 'EF2+ possible' : kind === 'hail' ? '2 in+ possible' : kind === 'wind' ? '75 mph+ possible' : 'Significant severe', hatch: 1, hatchWeight: hw }]
          : []),
    ],
    lines: [
      cig ? `Chance of ${t.word === 'severe storm' ? 'a severe storm' : t.word} within 25 miles; hatched: stronger storms possible` : `Chance of ${t.word === 'severe storm' ? 'a severe storm' : t.word} within 25 miles of a point`,
      cities.length ? `Highest: ${listNames(cities.slice(0, 4).map((c) => c.name))}` : null,
    ],
    credit: `Data: NOAA/NWS Storm Prediction Center day ${day} outlook.${p0.ISSUE_ISO ? ` Issued ${new Date(p0.ISSUE_ISO).toLocaleString('en-US', { timeZone: 'America/Chicago', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' })}.` : ''}`,
    fileBase: `${t.word.replace(/\s+/g, '-')}-threat-day${day}`,
  };
  const post = makeBriefing(spec, opts);
  // The hatch pattern needs a canvas to be made on.
  const draw = post.draw;
  post.draw = (ctx) => {
    hatch(ctx);
    draw(ctx);
  };
  return post;
}

// ---------- Satellite (GOES GeoColor via NASA GIBS)

export const SAT_REGIONS = [
  { id: 'us', label: 'Whole US', box: LOWER_48, sat: 'East' },
  { id: 'east', label: 'East', box: { w: -92, e: -66, s: 24, n: 48 }, sat: 'East' },
  { id: 'central', label: 'Central', box: { w: -106, e: -84, s: 25, n: 49 }, sat: 'East' },
  { id: 'west', label: 'West', box: { w: -126, e: -100, s: 30, n: 50 }, sat: 'West' },
];
// The newest picture GIBS has: tries every 10 minutes back from 30 minutes ago.
export async function loadSatellite(region) {
  const r = SAT_REGIONS.find((x) => x.id === region) || SAT_REGIONS[0];
  const layer = `GOES-${r.sat}_ABI_GeoColor`;
  let t = Math.floor((Date.now() - 30 * 60e3) / 600e3) * 600e3;
  for (let i = 0; i < 9; i++, t -= 600e3) {
    const iso = new Date(t).toISOString().slice(0, 19) + 'Z';
    const ok = await new Promise((res) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => res(img.naturalWidth > 0);
      img.onerror = () => res(false);
      img.src = `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/${layer}/default/${iso}/GoogleMapsCompatible_Level7/4/6/4.png`;
    });
    if (ok) return { region: r, layer, time: new Date(t) };
  }
  throw new Error("The latest GOES satellite picture couldn't be loaded.");
}

export function buildSatelliteBriefing({ region, layer, time }, opts) {
  const iso = time.toISOString().slice(0, 19) + 'Z';
  const key = registerBackdrop(`sat-${layer}-${iso}`, {
    label: 'Satellite',
    url: `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/${layer}/default/${iso}/GoogleMapsCompatible_Level7/{z}/{y}/{x}.png`,
    maxZoom: 7,
    credit: `NOAA GOES-${region.sat} GeoColor via NASA GIBS`,
    dim: 0, // the whole picture as the satellite saw it
  });
  const cam = cameraFor(region.box);
  const zone = region.id === 'west' ? 'America/Los_Angeles' : region.id === 'east' ? 'America/New_York' : 'America/Chicago';
  return makeBriefing(
    {
      title: 'Satellite view',
      subtitle: time.toLocaleString('en-US', { timeZone: zone, weekday: 'long', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }),
      color: '#38bdf8',
      cam,
      // The region the picture is of (lon/lat): what a starting point frames, inside the satellite's view.
      extent: region.box,
      rings: [],
      backdrop: key,
      callouts: [],
      legend: [],
      lines: [`True-color view from NOAA's GOES-${region.sat} satellite`],
      credit: 'Data: NOAA GOES satellite.',
      fileBase: `satellite-${region.id}-${iso.slice(0, 16).replace(/[^0-9]/g, '')}`,
    },
    opts
  );
}

// ---------- Tornado tracks (official record + NWS survey paths: tornadoTracks.js)

const ratingWidth = (mag) => [4, 4.5, 5.5, 6.5, 8, 9.5][Math.max(0, mag)];
const mi1 = (v) => Math.round(v * 10) / 10;
const widthText = (yd) => (yd >= 880 ? `${mi1(yd / 1760)} mi` : `${yd} yd`);

// data: loadTornadoDays(); wide: the whole lower 48 instead of the busiest area.
// busiestOnly: just the area with the most tornadoes (else all of them).
export function buildTracksBriefing(data, opts, busiestOnly = false) {
  const { tornadoes, official, start, days } = data;
  if (!tornadoes.length)
    throw new Error(official ? 'No tornadoes in the official record for this date.' : 'No surveyed tornadoes for this date yet. Surveys can take a few days to appear.');
  const shown = busiestOnly ? busiest(tornadoes) : tornadoes;
  const cam = cameraFor(boxOf(shown.map((t) => t.path), 2.2, 1.5, [0.45, 0.3]));
  const top = shown.slice().sort((a, b) => b.mag - a.mag || b.fat - a.fat || b.len - a.len)[0];
  const counts = new Map();
  for (const t of shown) counts.set(t.rating, (counts.get(t.rating) || 0) + 1);
  const deaths = shown.reduce((s, t) => s + t.fat, 0);
  const longest = shown.reduce((a, t) => (t.len > a.len ? t : a), shown[0]);
  const paths = shown
    .slice()
    .sort((a, b) => a.mag - b.mag)
    .map((t) => ({ pts: t.path.map(toWorld), color: ratingColor(t.mag), width: ratingWidth(t.mag) }));
  const fmtDay = (d, wd) => d.toLocaleDateString('en-US', { timeZone: 'UTC', weekday: wd ? 'long' : undefined, month: 'long', day: 'numeric', year: 'numeric' });
  const last = new Date(start.getTime() + (days - 1) * 86400e3);
  const label = (t) => trackName(t.name) || (nearestCity(t.path) ? `near ${nearestCity(t.path).name}` : '');
  const size = [top.len ? `${mi1(top.len)} mi path` : null, top.wid ? `${widthText(top.wid)} wide` : null].filter(Boolean).join(', ');
  const unsurveyed = shown.filter((t) => !t.surveyed).length;
  const post = makeBriefing(
    {
      title: 'Tornado tracks',
      subtitle: days === 1 ? fmtDay(start, true) : `${fmtDay(start).replace(/, \d{4}$/, '')} to ${fmtDay(last)}`,
      color: ratingColor(top.mag),
      cam,
      rings: shown.map((t) => t.path),
      paths,
      callouts: [{ text: `${trackName(top.name) ? `${trackName(top.name)} ${top.rating}` : `${top.rating}${label(top) ? ` ${label(top)}` : ''}`}${size ? `\n${size}` : ''}`, at: top.path[Math.floor(top.path.length / 2)], color: ratingColor(top.mag) }],
      legend: [...counts.entries()]
        .sort((a, b) => (shown.find((t) => t.rating === b[0]).mag) - (shown.find((t) => t.rating === a[0]).mag))
        .map(([r, n]) => ({ color: ratingColor(shown.find((t) => t.rating === r).mag), label: `${r} (${n})` })),
      lines: [
        `${shown.length}${shown.length < tornadoes.length ? ` of ${tornadoes.length}` : ''} ${tornadoes.length === 1 ? 'tornado' : 'tornadoes'}${official ? '' : ' in preliminary NWS surveys'}${deaths ? `, ${deaths} ${deaths === 1 ? 'death' : 'deaths'}${shown.length < tornadoes.length ? ' in this area' : ''}` : ''}`,
        longest.len ? `Longest path: ${mi1(longest.len)} miles${label(longest) ? ` (${label(longest)})` : ''}` : null,
      ],
      credit: official
        ? `Data: NOAA/NWS SPC tornado record; paths from NWS damage surveys${unsurveyed ? ` (${unsurveyed} drawn start to end)` : ''}.`
        : 'Data: NWS Damage Assessment Toolkit (preliminary surveys).',
      fileBase: `tornado-tracks-${start.toISOString().slice(0, 10)}`,
    },
    opts
  );
  post.warnings = data.warnings;
  return post;
}
