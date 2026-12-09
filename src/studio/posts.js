import { hatchFor } from './hatch';
import { STATES } from '../warnings/history';
import { CATEGORIES, DEFAULT_FILL, fetchOutlook } from '../broadcast/spc';
import {
  W, MAP, LOWER_48, toWorld, ringsOf, cameraFor, boxOf, worldStates, createMapRenderer, drawBackground, drawFooter,
  preloadBackdrop, withImagery, cityList, loadCities, font, S, wrapText, viewCam, absolute, BELOW_Y,
} from './canvas';
import { spreadTowns } from './spreadTowns.js';
import { ownFacts, factRoom } from './postText.js';
import { listNames, inside } from './live';
import { fetchBuffered } from '../utils/fetchTimeout.js';

// Static forecast posts (1080 x 1350, for Facebook and Instagram feeds), all
// from official forecasts, drawn as issued:
//   Severe risk: Storm Prediction Center convective outlooks, days 1-8.
//   Rain totals: Weather Prediction Center precipitation forecast (QPF).
//   Flooding rain: WPC excessive rainfall outlook, days 1-5.
//   Snow: WPC probability of at least 4, 8 or 12 inches of snow (or 0.25 in of ice), days 1-3.
//   Highs and lows: NWS point forecasts (api.weather.gov) for major cities.
// The WPC layers come from NOAA's map services (mapservices.weather.noaa.gov).
// Colors that NOAA doesn't define (rain amounts, temperatures) are ours, and
// every color on a post is labeled in its legend.

const MS = 'https://mapservices.weather.noaa.gov/vector/rest/services';
const CT = 'America/Chicago';
const CAT = Object.fromEntries(CATEGORIES.map((c) => [c.id, c]));

// Coordinates come back to 5 decimal places (about 1 m), not the service's
// default 15 or so: far finer than the forecast grids these areas are drawn
// from (2.5 km and up), and less than half the download (WPC rainfall, days
// 1-5: 8.1 MB down to 3.5 MB).
async function queryLayer(service, id) {
  const url = `${MS}/${service}/MapServer/${id}/query?where=1%3D1&outFields=*&outSR=4326&geometryPrecision=5&f=geojson`;
  const res = await fetchBuffered(url);
  if (!res.ok) throw new Error(`NOAA map service returned ${res.status}`);
  const j = await res.json();
  if (j.error) throw new Error(j.error.message || 'NOAA map service error');
  return (j.features || []).filter((f) => f.geometry);
}
// "2026-11-28 12:00:00" (UTC) -> Date
export const utc = (s) => (s ? new Date(`${String(s).replace(' ', 'T')}Z`) : null);
const dayName = (d) => d.toLocaleDateString('en-US', { timeZone: CT, weekday: 'long' });
const shortWhen = (d) => d.toLocaleString('en-US', { timeZone: CT, weekday: 'short', hour: 'numeric' });
const dateWhen = (d) => d.toLocaleString('en-US', { timeZone: CT, month: 'short', day: 'numeric', hour: 'numeric' });
export const issuedAt = (d) => d.toLocaleString('en-US', { timeZone: CT, month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' });

// Cities (public/data/cities.json) inside a set of features, each with the
// highest `rank(feature)` covering it, largest first. Lists of names spread them
// across the area (spreadTowns), so one metro doesn't fill the list.
function citiesIn(features, rank) {
  const out = [];
  for (const [name, st, lon, lat, pop] of cityList() || []) {
    let best = null;
    for (const f of features) {
      const r = rank(f);
      if ((best == null || r > best) && inside(ringsOf(f.geometry), lon, lat)) best = r;
    }
    if (best != null) out.push({ name, st, lon, lat, pop, r: best });
  }
  return out;
}
const ringsAll = (features) => features.flatMap((f) => ringsOf(f.geometry));
const statesIn = (cities) => {
  const c = new Map();
  for (const x of cities) c.set(x.st, (c.get(x.st) || 0) + 1);
  return [...c.entries()].sort((a, b) => b[1] - a[1]).map(([st]) => STATES[st] || st);
};

// ---------- drawing pieces

function postHeader(ctx, title, subtitle) {
  ctx.textAlign = 'center';
  ctx.fillStyle = S.title;
  let k = S.titleScale;
  let lines;
  for (;;) {
    ctx.font = `${S.headWeight || 800} ${Math.round(62 * k)}px ${S.head}`;
    lines = wrapText(ctx, title, 980);
    if ((lines.length <= 2 && lines.length * 72 * k <= 150) || k < 0.55) break;
    k *= 0.93;
  }
  const top = lines.length === 1 ? 128 : 96;
  lines.slice(0, 2).forEach((l, i) => ctx.fillText(l, W / 2, top + i * 72 * k));
  if (subtitle) {
    ctx.fillStyle = S.muted;
    ctx.font = font(600, 32);
    ctx.fillText(subtitle, W / 2, 222, 1000);
  }
}

// items: [{ color, label }] in one or two centered rows under the map.
// The legend's rows at maxW: how many, and the widest one's drawn width (as legend() lays them out).
function legendLayout(ctx, items, maxW = 1000) {
  ctx.font = font(600, 28);
  const widths = items.map((it) => 36 + ctx.measureText(it.label).width + 26);
  const rows = [[]];
  let w = 0;
  items.forEach((it, i) => {
    if (w + widths[i] > maxW && rows[rows.length - 1].length) {
      rows.push([]);
      w = 0;
    }
    rows[rows.length - 1].push(i);
    w += widths[i];
  });
  return { rows: rows.length, widest: Math.max(0, ...rows.map((row) => row.reduce((a, i) => a + widths[i], 0) - 26)) };
}
function legend(ctx, items, y = BELOW_Y + 46, maxW = 1000) {
  ctx.font = font(600, 28);
  const widths = items.map((it) => 36 + ctx.measureText(it.label).width + 26);
  const rows = [[]];
  let w = 0;
  items.forEach((it, i) => {
    if (w + widths[i] > maxW && rows[rows.length - 1].length) {
      rows.push([]);
      w = 0;
    }
    rows[rows.length - 1].push(i);
    w += widths[i];
  });
  rows.forEach((row, r) => {
    const total = row.reduce((s, i) => s + widths[i], 0) - 26;
    let x = W / 2 - total / 2;
    const yy = y + r * 44;
    for (const i of row) {
      ctx.fillStyle = items[i].hatch ? '#e5e7eb' : items[i].color;
      ctx.beginPath();
      ctx.roundRect(x, yy - 22, 28, 28, 6);
      ctx.fill();
      if (items[i].hatch) {
        // An SPC hatched area: the hatching itself.
        ctx.fillStyle = hatchFor(items[i].hatch);
        ctx.fill();
      }
      ctx.strokeStyle = 'rgba(0,0,0,0.35)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = S.text;
      ctx.textAlign = 'left';
      ctx.fillText(items[i].label, x + 36, yy);
      x += widths[i];
    }
  });
  ctx.textAlign = 'center';
  return y + (rows.length - 1) * 44;
}

// Up to 3 short lines of facts, centered.
function facts(ctx, lines, y) {
  ctx.textAlign = 'center';
  lines.slice(0, 3).forEach((l, i) => {
    ctx.fillStyle = i === 0 ? S.text : S.sub;
    ctx.font = font(i === 0 ? 700 : 600, i === 0 ? 40 : 34);
    ctx.fillText(l, W / 2, y + i * 52, 1000);
  });
}

// "Parts of Colorado and Utah", from the towns inside the areas; null when no
// town is inside (a small area in the mountains), and the line is left out.
function partsOf(feats, rank) {
  const states = statesIn(citiesIn(feats, rank)).slice(0, 3);
  return states.length ? `Parts of ${listNames(states)}` : null;
}

// The graphic, and its parts (for "Customize layout": composition/convert.js postParts).
function makePost({ title, subtitle, layers = [], points = [], cityLabels = true, cam, extent = null, legendItems, factLines, credit, opts, fileBase, extra }) {
  const drawMap = createMapRenderer(worldStates(opts.states), opts.accent || '#38bdf8', opts.backdrop);
  const lines = factLines?.filter(Boolean);
  function draw(ctx) {
    drawBackground(ctx);
    // Your own title and second line when you've typed them (opts.brief, read at each draw).
    const b = (typeof opts.brief === 'function' ? opts.brief() : opts.brief) || {};
    postHeader(ctx, b.title || title, b.subtitle || subtitle);
    drawMap(ctx, cam, { layers, points, cityLabels });
    if (extra) absolute(ctx, () => extra(ctx, viewCam(cam))); // on the map, in your framing
    const after = legendItems?.length ? legend(ctx, legendItems) : BELOW_Y;
    const own = ownFacts(b.facts); // your facts, when you've typed them (as many lines as the template has room for)
    const shown = own.length && lines?.length ? own.slice(0, factRoom(lines)) : lines;
    if (shown?.length) facts(ctx, shown, after + 70);
    drawFooter(ctx, opts, withImagery(credit, opts.backdrop));
  }
  return {
    still: true,
    duration: 0,
    draw,
    cam,
    fileBase,
    preload: () => preloadBackdrop(opts.backdrop, [cam]),
    // The same parts, for "Customize layout": words, the map's layers and camera, legend, facts, credit.
    // extent: the lon/lat box of the weather the map is about (starting points frame it), when known.
    parts: { kind: 'post', title, subtitle, layers, points, cityLabels, cam, extent, legendItems: legendItems || [], factLines: lines || [], credit, extra },
  };
}
// The post legend (rows of swatches, centered) drawn in a box (canvas pixels): for a customized layout.
export function drawPostLegend(ctx, items, box, scale = 1) {
  // A key that wraps to more rows than its box holds comes down in size to fit (one row: as set).
  ctx.save();
  // The rows are as wide as the box: a smaller key fits more on each row.
  // ...and to the box's width: a row wider than a narrow box (a key panel beside the map) would run
  // out of it (2026-12-08). A key that fits draws as it always has.
  const fits = (k) => {
    const L = legendLayout(ctx, items, Math.max(1000, box.w / k));
    return (8 + L.rows * 44) * k <= box.h && L.widest * k <= box.w + 0.5;
  };
  if (box.h > 0 && box.w > 0) while (scale > 0.3 && !fits(scale)) scale *= 0.95;
  ctx.restore();
  ctx.save();
  ctx.translate(box.x + box.w / 2 - (W / 2) * scale, box.y + 22 * scale);
  ctx.scale(scale, scale);
  legend(ctx, items, 0, Math.max(1000, box.w / scale));
  ctx.restore();
}

// The lon/lat box of features' outlines, or null.
export function extentOf(features) {
  let w = Infinity, e = -Infinity, s = Infinity, n = -Infinity;
  for (const f of features) for (const ring of ringsOf(f.geometry)) for (const [x, y] of ring) {
    w = Math.min(w, x); e = Math.max(e, x); s = Math.min(s, y); n = Math.max(n, y);
  }
  return Number.isFinite(w) ? { w, e, s, n } : null;
}
const usCam = () => cameraFor(LOWER_48);
// The weather's own extent, for starting points and Remix to frame (no margin: they add their
// own), grown to the same smallest area the post's camera shows.
const areaExtent = (features, minW = 8, minH = 5) => (features.length ? boxOf(features.flatMap((f) => ringsOf(f.geometry)), minW, minH, [0, 0]) : { ...LOWER_48 });
const areaCam = (features, minW = 8, minH = 5) => (features.length ? cameraFor(boxOf(features.flatMap((f) => ringsOf(f.geometry)), minW, minH, [0.8, 0.6])) : usCam());
const hex = (c, a) => `${c}${Math.round(a * 255).toString(16).padStart(2, '0')}`;
const fillLayer = (id, feats, colorOf, alpha = 0.55) => ({
  id,
  key: id,
  items: feats.map((f) => ({ color: colorOf(f), rings: ringsOf(f.geometry).map((r) => r.map(toWorld)) })),
  fill: (it) => hex(it.color, alpha),
  stroke: (it) => it.color,
  lineWidth: 2,
});

// ---------- Severe risk (SPC), days 1-8

const D48 = 'https://www.spc.noaa.gov/products/exper/day4-8';
export async function loadSevere(day) {
  if (day <= 3) return { day, outlook: await fetchOutlook(day) };
  const res = await fetchBuffered(`${D48}/day${day}prob.lyr.geojson`);
  if (!res.ok) throw new Error(`SPC returned ${res.status}`);
  const j = await res.json();
  return { day, d48: j };
}

export function buildSeverePost({ day, outlook, d48 }, opts) {
  if (day >= 4) {
    const feats = (d48.features || []).filter((f) => f.geometry?.coordinates?.length && /^0?\.\d+$/.test(String(f.properties.LABEL)));
    const p = d48.features?.[0]?.properties || {};
    const valid = p.VALID_ISO ? new Date(p.VALID_ISO) : null;
    const when = valid ? dayName(valid) : `Day ${day}`;
    if (!feats.length) throw new Error(`SPC has no severe risk areas for day ${day}${/Predictability/i.test(p.LABEL || '') ? ' (predictability too low)' : ''}.`);
    const pct = (f) => Math.round(parseFloat(f.properties.LABEL) * 100);
    const colorOf = (f) => f.properties.fill || (pct(f) >= 30 ? '#FF9900' : '#FFD700');
    const sorted = feats.slice().sort((a, b) => pct(a) - pct(b));
    const cities = spreadTowns(citiesIn(feats, pct), ringsAll(feats), 4);
    const top = Math.max(...feats.map(pct));
    return makePost({
      title: `Severe storms possible ${when}`,
      subtitle: `Day ${day} outlook${valid ? `, ${valid.toLocaleDateString('en-US', { timeZone: CT, month: 'long', day: 'numeric' })}` : ''}`,
      layers: [fillLayer('d48', sorted, colorOf)],
      cam: areaCam(feats),
      extent: extentOf(feats),
      legendItems: [...new Set(sorted.map(pct))].map((v) => ({ color: colorOf(sorted.find((f) => pct(f) === v)), label: `${v}% chance of severe storms` })),
      factLines: [`Up to a ${top}% chance within 25 miles`, cities.length ? `Including ${listNames(cities.map((c) => c.name))}` : partsOf(feats, pct)],
      credit: `Data: NOAA/NWS Storm Prediction Center day ${day} outlook.${p.ISSUE_ISO ? ` Issued ${issuedAt(new Date(p.ISSUE_ISO))}.` : ''}`,
      opts,
      fileBase: `severe-risk-day${day}`,
    });
  }
  if (!outlook?.features?.length) throw new Error("The Storm Prediction Center's outlook couldn't be loaded.");
  const top = outlook.top;
  if (!top || top.level < 1) throw new Error('No severe risk in this outlook (general thunderstorms only).');
  const level = (f) => CAT[f.properties.LABEL].level;
  const feats = outlook.features.slice().sort((a, b) => level(a) - level(b));
  const severe = feats.filter((f) => level(f) >= 1);
  const colorOf = (f) => f.properties.fill || DEFAULT_FILL[f.properties.LABEL];
  const inTop = spreadTowns(citiesIn(severe, level).filter((c) => c.r === top.level), ringsAll(severe.filter((f) => level(f) === top.level)), 3);
  const when = day === 1 ? 'today' : day === 2 ? 'tomorrow' : outlook.valid ? dayName(outlook.valid) : `day ${day}`;
  const probs = day === 1 ? outlook.probs : null;
  const probLine = probs
    ? [probs.tornado.pct ? `tornado ${probs.tornado.pct}%` : null, probs.wind.pct ? `wind ${probs.wind.pct}%` : null, probs.hail.pct ? `hail ${probs.hail.pct}%` : null].filter(Boolean)
    : [];
  return makePost({
    title: `${top.name} for severe storms ${when}`,
    subtitle: `Level ${top.level} of 5${outlook.valid ? `, ${new Date(outlook.valid).toLocaleDateString('en-US', { timeZone: CT, weekday: 'long', month: 'long', day: 'numeric' })}` : ''}`,
    layers: [fillLayer('spc', feats, colorOf, 0.5)],
    cam: areaCam(severe),
    extent: extentOf(severe),
    legendItems: CATEGORIES.filter((c) => c.level >= 1 && feats.some((f) => f.properties.LABEL === c.id)).map((c) => ({ color: DEFAULT_FILL[c.id], label: `${c.level} ${c.short}` })),
    factLines: [
      inTop.length ? `${top.name}: ${listNames(inTop.slice(0, 3).map((c) => c.name))}` : `${top.name}: parts of ${listNames(statesIn(citiesIn(severe, level)).slice(0, 3))}`,
      probLine.length ? `Highest chances within 25 miles: ${probLine.join(', ')}` : null,
    ].filter(Boolean),
    credit: `Data: NOAA/NWS Storm Prediction Center convective outlook.${outlook.issued ? ` Issued ${issuedAt(outlook.issued)}.` : ''}`,
    opts,
    fileBase: `severe-risk-day${day}`,
  });
}

// ---------- Rain totals (WPC QPF)

export const RAIN_PERIODS = [
  { id: 1, label: 'Day 1' },
  { id: 2, label: 'Day 2' },
  { id: 3, label: 'Day 3' },
  { id: 9, label: 'Days 1-3' },
  { id: 10, label: 'Days 1-5' },
  { id: 11, label: 'Days 1-7' },
];
// Our colors for WPC's contour values (inches).
const RAIN_COLORS = [
  [0.01, '#c8f0c0'], [0.1, '#8fd88a'], [0.25, '#45b85a'], [0.5, '#1d8f4e'], [0.75, '#16736f'], [1, '#2563eb'], [1.5, '#4f46e5'],
  [2, '#7c3aed'], [2.5, '#a21caf'], [3, '#db2777'], [4, '#e11d48'], [5, '#f97316'], [7, '#f59e0b'], [10, '#facc15'], [15, '#fef08a'], [20, '#ffffff'],
];
export const rainColor = (v) => RAIN_COLORS.reduce((c, [t, col]) => (v >= t - 1e-6 ? col : c), RAIN_COLORS[0][1]);
const inches = (v) => `${v} ${v === 1 ? 'inch' : 'inches'}`;

export const loadRain = (layer) => queryLayer('precip/wpc_qpf', layer).then((features) => ({ features, layer }));

export function buildRainPost({ features, layer }, opts, zoom = false) {
  const feats = features.filter((f) => f.properties.qpf > 0).sort((a, b) => a.properties.qpf - b.properties.qpf);
  if (!feats.length) throw new Error('No rain in this WPC forecast.');
  const p = feats[0].properties;
  const start = utc(p.start_time);
  const end = utc(p.end_time);
  const max = Math.max(...feats.map((f) => f.properties.qpf));
  const single = [1, 2, 3].includes(layer);
  const title = single ? `Rain forecast for ${dayName(new Date(start.getTime() + 12 * 3600e3))}` : `Rain totals through ${dayName(new Date(end.getTime() - 3600e3))}`;
  const wet = spreadTowns(citiesIn(feats, (f) => f.properties.qpf).filter((c) => c.r >= 1), ringsAll(feats.filter((f) => f.properties.qpf >= 1)), 3); // largest cities, spread out
  const values = [...new Set(feats.map((f) => f.properties.qpf))].sort((a, b) => a - b);
  // Legend: at most 8 steps, always including the top one.
  const step = Math.ceil(values.length / 8);
  const shown = values.filter((v, i) => i % step === 0 || v === max);
  return makePost({
    title,
    subtitle: single ? `${shortWhen(start)} to ${shortWhen(end)} Central` : `${dateWhen(start)} to ${dateWhen(end)} Central`,
    layers: [fillLayer('qpf', feats, (f) => rainColor(f.properties.qpf), 0.62)],
    cam: zoom ? areaCam(feats.filter((f) => f.properties.qpf >= Math.min(1, max)), 6, 4) : usCam(),
    extent: zoom ? areaExtent(feats.filter((f) => f.properties.qpf >= Math.min(1, max)), 6, 4) : { ...LOWER_48 },
    legendItems: shown.map((v) => ({ color: rainColor(v), label: `${v}"` })),
    factLines: [
      `Up to ${inches(max)} in the wettest spots`,
      wet.length ? `1 inch or more: ${listNames(wet.slice(0, 3).map((c) => c.name))}` : null,
    ].filter(Boolean),
    credit: `Data: NOAA/NWS Weather Prediction Center precipitation forecast. Issued ${issuedAt(utc(p.issue_time))}.`,
    opts,
    fileBase: `rain-forecast-${RAIN_PERIODS.find((x) => x.id === layer).label.toLowerCase().replace(/\s+/g, '-')}`,
  });
}

// ---------- Flooding rain (WPC excessive rainfall outlook)

const ERO = [
  { key: 'Marginal', level: 1, color: '#5fbf5f', name: 'Marginal Risk' },
  { key: 'Slight', level: 2, color: '#f2d649', name: 'Slight Risk' },
  { key: 'Moderate', level: 3, color: '#e5484d', name: 'Moderate Risk' },
  { key: 'High', level: 4, color: '#d946ef', name: 'High Risk' },
];
export const eroOf = (f) => ERO.find((e) => String(f.properties.outlook || '').startsWith(e.key));

export const loadFlood = (day) => queryLayer('hazards/wpc_precip_hazards', day - 1).then((features) => ({ features, day }));

export function buildFloodPost({ features, day }, opts) {
  const feats = features.filter(eroOf).sort((a, b) => eroOf(a).level - eroOf(b).level);
  if (!feats.length) throw new Error(`WPC has no flooding rain risk areas for day ${day}.`);
  const top = eroOf(feats[feats.length - 1]);
  const p = feats[0].properties;
  const start = utc(p.start_time);
  const when = day === 1 ? 'today' : day === 2 ? 'tomorrow' : dayName(new Date(start.getTime() + 12 * 3600e3));
  const inTop = spreadTowns(citiesIn(feats, (f) => eroOf(f).level).filter((c) => c.r === top.level), ringsAll(feats.filter((f) => eroOf(f).level === top.level)), 3);
  return makePost({
    title: `Flooding rain risk ${when}`,
    subtitle: `${top.name}, level ${top.level} of 4`,
    layers: [fillLayer('ero', feats, (f) => eroOf(f).color, 0.55)],
    cam: areaCam(feats),
    extent: areaExtent(feats),
    legendItems: ERO.filter((e) => feats.some((f) => eroOf(f) === e)).map((e) => ({ color: e.color, label: `${e.level} ${e.key}` })),
    factLines: [
      `${top.name} of rain heavy enough to cause flash flooding`,
      inTop.length ? `Including ${listNames(inTop.slice(0, 3).map((c) => c.name))}` : partsOf(feats, () => 1),
    ],
    credit: `Data: NOAA/NWS Weather Prediction Center excessive rainfall outlook. Issued ${issuedAt(utc(p.issue_time))}.`,
    opts,
    fileBase: `flooding-rain-risk-day${day}`,
  });
}

// ---------- Snow and ice chances (WPC winter probabilities)

export const SNOW_KINDS = [
  { id: 4, label: '4+ in snow', offset: 1, what: 'at least 4 inches of snow' },
  { id: 8, label: '8+ in snow', offset: 2, what: 'at least 8 inches of snow' },
  { id: 12, label: '12+ in snow', offset: 3, what: 'at least 12 inches of snow' },
  { id: 'ice', label: 'Ice', offset: 4, what: 'at least 0.25 inch of ice' },
];
const CHANCE = [
  { key: 'Slight', label: 'Slight (10-39%)', level: 1, color: '#93c5fd' },
  { key: 'Moderate', label: 'Moderate (40-69%)', level: 2, color: '#3b82f6' },
  { key: 'High', label: 'High (70% or more)', level: 3, color: '#7c3aed' },
];
export const chanceOf = (f) => CHANCE.find((c) => String(f.properties.outlook || '').startsWith(c.key));

export const loadSnow = (day, kind) =>
  queryLayer('precip/wpc_prob_winter_precip', (day - 1) * 5 + SNOW_KINDS.find((k) => k.id === kind).offset).then((features) => ({ features, day, kind }));

export function buildSnowPost({ features, day, kind }, opts) {
  const k = SNOW_KINDS.find((x) => x.id === kind);
  const feats = features.filter(chanceOf).sort((a, b) => chanceOf(a).level - chanceOf(b).level);
  if (!feats.length) throw new Error(`WPC shows no areas with a 10% or higher chance of ${k.what} on day ${day}.`);
  const p = feats[0].properties;
  const start = utc(p.start_time);
  const end = utc(p.end_time);
  const top = chanceOf(feats[feats.length - 1]);
  const inTop = spreadTowns(citiesIn(feats, (f) => chanceOf(f).level).filter((c) => c.r === top.level), ringsAll(feats.filter((f) => chanceOf(f).level === top.level)), 3);
  return makePost({
    title: kind === 'ice' ? `Chance of a quarter inch of ice` : `Chance of ${kind}+ inches of snow`,
    subtitle: `${shortWhen(start)} to ${shortWhen(end)} Central`,
    layers: [fillLayer('snow', feats, (f) => chanceOf(f).color, 0.6)],
    cam: areaCam(feats, 7, 4.5),
    extent: areaExtent(feats, 7, 4.5),
    legendItems: CHANCE.filter((c) => feats.some((f) => chanceOf(f) === c)).map((c) => ({ color: c.color, label: c.label })),
    factLines: [
      `Highest chance: ${top.label.toLowerCase()}`,
      inTop.length ? `Including ${listNames(inTop.slice(0, 3).map((c) => c.name))}` : partsOf(feats, () => 1),
    ],
    credit: `Data: NOAA/NWS Weather Prediction Center winter weather probabilities. Issued ${issuedAt(utc(p.issue_time))}.`,
    opts,
    fileBase: `${kind === 'ice' ? 'ice' : `snow-${kind}in`}-chance-day${day}`,
  });
}

// ---------- Highs and lows (NWS point forecasts for major cities)

// Big cities spread across the map: largest first, none closer than `gap` degrees to one already picked.
function spreadCities(n = 24, gap = 4.4) {
  const out = [];
  for (const [name, st, lon, lat, pop] of cityList() || []) {
    if (out.length >= n) break;
    if (out.every((c) => Math.abs(c.lon - lon) > gap || Math.abs(c.lat - lat) > gap * 0.75)) out.push({ name, st, lon, lat, pop });
  }
  return out;
}
const pointCache = new Map();
async function cityForecast(c) {
  const key = `${c.lat.toFixed(3)},${c.lon.toFixed(3)}`;
  if (!pointCache.has(key)) {
    pointCache.set(
      key,
      fetchBuffered(`https://api.weather.gov/points/${key}`, { headers: { Accept: 'application/geo+json' } })
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`NWS ${r.status}`))))
        .then((j) => j.properties.forecast)
    );
  }
  const url = await pointCache.get(key);
  const r = await fetchBuffered(url, { headers: { Accept: 'application/geo+json' } });
  if (!r.ok) throw new Error(`NWS ${r.status}`);
  return (await r.json()).properties.periods || [];
}

export async function loadTemps() {
  await loadCities(); // the cities to forecast for come from the city list
  const cities = spreadCities();
  const results = [];
  // A few at a time, to be gentle on the NWS API.
  for (let i = 0; i < cities.length; i += 6) {
    const batch = await Promise.all(cities.slice(i, i + 6).map((c) => cityForecast(c).then((periods) => ({ ...c, periods })).catch(() => null)));
    results.push(...batch.filter(Boolean));
  }
  if (!results.length) throw new Error("The NWS forecasts couldn't be loaded.");
  return { cities: results, asOf: new Date() };
}

// [from °F, color, legend label]
const TEMP_COLORS = [
  [-99, '#c4b5fd', 'Below 0'], [0, '#a78bfa', '0-9'], [10, '#818cf8', '10s'], [20, '#60a5fa', '20-31'], [32, '#38bdf8', '32-39'],
  [40, '#2dd4bf', '40s'], [50, '#4ade80', '50s'], [60, '#a3e635', '60s'], [70, '#facc15', '70s'], [80, '#fb923c', '80s'],
  [90, '#f87171', '90s'], [100, '#dc2626', '100s'], [110, '#9f1239', '110+'],
];
const tempColor = (v) => TEMP_COLORS.reduce((c, [t, col]) => (v >= t ? col : c), TEMP_COLORS[0][1]);

// which: 'high' or 'low'; offset: 0 = today/tonight, 1 = tomorrow, 2 = the day after.
export function buildTempsPost({ cities, asOf }, which, offset, opts) {
  const target = new Date(asOf.getTime() + offset * 86400e3).toLocaleDateString('en-CA', { timeZone: CT });
  const picked = [];
  for (const c of cities) {
    // The period that starts on the target date (each period's own local date) and is day (highs) or night (lows).
    const p = c.periods.find((x) => x.isDaytime === (which === 'high') && x.startTime.slice(0, 10) === target);
    if (p && Number.isFinite(p.temperature)) picked.push({ ...c, temp: p.temperature, unit: p.temperatureUnit, period: p.name });
  }
  if (picked.length < 5) throw new Error(which === 'high' && offset === 0 ? "Today's highs are past; try Tomorrow." : 'Not enough NWS forecasts for that day.');
  const label = picked[0].period;
  const warm = picked.reduce((a, b) => (b.temp > a.temp ? b : a));
  const cold = picked.reduce((a, b) => (b.temp < a.temp ? b : a));
  const present = TEMP_COLORS.filter(([t], i) => picked.some((c) => c.temp >= t && (i === TEMP_COLORS.length - 1 || c.temp < TEMP_COLORS[i + 1][0])));
  const world = picked.map((c) => ({ ...c, at: toWorld([c.lon, c.lat]) }));
  const cam = usCam();
  // The cities' own box, with room for their badges and names: what a design frames the map on.
  const lons = picked.map((c) => c.lon);
  const lats = picked.map((c) => c.lat);
  const extent = { w: Math.min(...lons) - 1.5, e: Math.max(...lons) + 1.5, s: Math.min(...lats) - 1.5, n: Math.max(...lats) + 1.2 };
  return makePost({
    extent,
    title: which === 'high' ? `Forecast highs ${/^(today|this afternoon)$/i.test(label) ? 'today' : label}` : `Forecast lows ${/tonight/i.test(label) ? 'tonight' : label.replace(/ Night$/, ' night')}`,
    subtitle: new Date(`${target}T12:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'long', month: 'long', day: 'numeric' }),
    cityLabels: false,
    cam,
    // M: the map area (the template's own, or a customized layout's map panel).
    extra: (ctx, c, M = MAP) => {
      const px = (p) => [M.x + M.w / 2 + (p[0] - c.cx) * c.k, M.y + M.h / 2 - (p[1] - c.cy) * c.k];
      ctx.save();
      ctx.beginPath();
      ctx.rect(M.x, M.y, M.w, M.h);
      ctx.clip();
      for (const x of world) {
        const [X, Y] = px(x.at);
        ctx.beginPath();
        ctx.arc(X, Y, 29, 0, Math.PI * 2);
        ctx.fillStyle = tempColor(x.temp);
        ctx.fill();
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(0,0,0,0.6)';
        ctx.stroke();
        ctx.fillStyle = '#0b1220';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `800 28px ${S.body}`;
        ctx.fillText(`${x.temp}°`, X, Y + 1);
        ctx.textBaseline = 'alphabetic';
      }
      // Names after all the bubbles, so none is hidden under a neighbor.
      ctx.font = `700 20px ${S.body}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (const x of world) {
        const [X, Y] = px(x.at);
        ctx.lineWidth = 4;
        ctx.strokeStyle = 'rgba(0,0,0,0.85)';
        ctx.strokeText(x.name, X, Y + 44);
        ctx.fillStyle = '#ffffff';
        ctx.fillText(x.name, X, Y + 44);
      }
      ctx.textBaseline = 'alphabetic';
      ctx.restore();
    },
    legendItems: present.map(([, color, label]) => ({ color, label: `${label}°` })),
    factLines: [`Warmest: ${warm.name} ${warm.temp}°`, `Coldest: ${cold.name} ${cold.temp}°`],
    credit: `Data: NOAA/NWS forecasts (api.weather.gov) for ${picked.length} cities. As of ${issuedAt(asOf)}.`,
    opts,
    fileBase: `forecast-${which}s-${target}`,
  });
}
