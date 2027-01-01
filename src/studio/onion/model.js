// The onion command center's posts (docs/onion-command-center.md): what a post is, the words and
// arrows it starts with, and where everything sits. Pure: no DOM, tested in Node
// (scripts/test-onion.mjs). Drawing is draw.js and map.js; loading is data.js.
//
// The look is fixed by Alex's own posts, measured at 1080 wide:
//   - a picture 1080 x 1220;
//   - the headline box flush with the top edge, about 80% of the width, soft edges;
//   - smaller boxes for what matters, each with red arrows to the weather;
//   - white heavy condensed letters (League Spartan Black at 80% width), two centered lines.
//
// A post: { v, kind, shape, view (lon/lat box, or null: framed on the weather), map: { base, spc,
//   day, alerts, nhc, labels }, texts, arrows, circles, source (the small source line on or off) }.
//   text:   { id, text, box (yellow box or plain glowing letters), color, size (1 = normal), role,
//             x, y (its middle, fractions of the frame; null: placed for you) }
//   arrow:  { id, text (the text it comes from) | null, from: [x, y] | null, to: [lon, lat] }
//   circle: { id, at: [lon, lat], rx, ry (world degrees), tilt (degrees), color }

import { lonLatToWorld, worldToLonLat, camForBox, boxOfCam, worldToFrame } from '../projection.js';

export const POST_VERSION = 1;
export const SHAPES = {
  alex: { label: 'Alex', w: 1080, h: 1220, use: 'Your usual' },
  '4x5': { label: '4:5', w: 1080, h: 1350, use: 'Feed' },
  '1x1': { label: '1:1', w: 1080, h: 1080, use: 'Square' },
  '9x16': { label: '9:16', w: 1080, h: 1920, use: 'Story' },
  '16x9': { label: '16:9', w: 1920, h: 1080, use: 'Wide' },
};
export const YELLOW = '#fdf100';
export const KINDS = [
  { id: 'tornado', title: 'Tornado threat', blurb: "Today's SPC tornado chances, a headline and red arrows." },
  { id: 'winter', title: 'Winter storm', blurb: 'NWS winter warnings in their own colors, each one labeled.' },
  { id: 'tropical', title: 'Tropical outlook', blurb: 'Color satellite with the Hurricane Center’s areas circled.' },
  { id: 'closeup', title: 'Close-up risk', blurb: 'Zoomed in on one area, with a big box of threats below.' },
  { id: 'blank', title: 'Blank map', blurb: 'The map and a headline. Put anything on it.' },
];
export const LOWER_48 = { w: -125, e: -66.9, s: 24.4, n: 49.4 };
export const ATLANTIC = { w: -82, e: -14, s: 4, n: 50 };
export const WINTER_ALERTS = ['Blizzard Warning', 'Ice Storm Warning', 'Winter Storm Warning'];

let seq = 0;
export const newId = (p) => `${p}${Date.now().toString(36)}${(seq++).toString(36)}`;

// ---------- words

const CT = 'America/Chicago';
const th = (n) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'TH' : { 1: 'ST', 2: 'ND', 3: 'RD' }[n % 10] || 'TH'}`;
const partsIn = (d, timeZone = CT) => Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: 'long', day: 'numeric' }).formatToParts(d).map((p) => [p.type, p.value]));
export const dayKey = (d) => {
  const p = partsIn(d);
  return `${p.year} ${p.month} ${p.day}`;
};
export const dateWords = (d, ordinal = false) => {
  const p = partsIn(d);
  return `${p.month.toUpperCase()} ${ordinal ? th(+p.day) : p.day}`;
};
// The holidays people name a forecast after.
export function holidayOf(d) {
  const p = partsIn(d);
  const fixed = { 'January 1': "NEW YEAR'S", 'July 4': '4TH OF JULY', 'October 31': 'HALLOWEEN', 'December 24': 'CHRISTMAS EVE', 'December 25': 'CHRISTMAS', 'December 31': "NEW YEAR'S EVE" }[`${p.month} ${p.day}`];
  if (fixed) return fixed;
  if (p.month === 'November' && +p.day >= 22 && +p.day <= 28) {
    const wd = new Intl.DateTimeFormat('en-US', { timeZone: CT, weekday: 'short' }).format(d);
    if (wd === 'Thu') return 'THANKSGIVING';
  }
  return null;
}
// "TODAY'S", "TOMORROW'S" or "FRIDAY'S" for the day a forecast is for.
export function whoseDay(valid, now) {
  const a = dayKey(valid);
  if (a === dayKey(now)) return "TODAY'S";
  if (a === dayKey(new Date(now.getTime() + 864e5))) return "TOMORROW'S";
  return `${new Intl.DateTimeFormat('en-US', { timeZone: CT, weekday: 'long' }).format(valid).toUpperCase()}'S`;
}
const HAZARD = { torn: 'TORNADO', wind: 'WIND', hail: 'HAIL', cat: 'SEVERE', prob: 'SEVERE' };

// What SPC's numbers support saying about a day, strongest first. Each is offered as a one-tap
// line; the first is what a new post starts with. Nothing here goes past the outlook: a "strong"
// tornado only inside a hatched area, which is SPC's own meaning of it (EF2 or stronger).
export function spcLines(spc) {
  if (!spc?.areas?.length) return [];
  const { kind, max, hatched } = spc;
  const out = [];
  if (kind === 'torn') {
    if (hatched) out.push('A STRONG TORNADO\nPOSSIBLE');
    if (max <= 2) out.push('LOW END TORNADO RISK');
    else if (max <= 5) out.push('ISOLATED TORNADO\nPOSSIBLE', 'ISOLATED TORNADO OR TWO');
    else if (max < 15) out.push('A FEW TORNADOES\nPOSSIBLE');
    else out.push('SEVERAL TORNADOES\nPOSSIBLE');
    out.push(`${max}% TORNADO CHANCE\nWITHIN 25 MILES`);
  } else if (kind === 'wind' || kind === 'hail') {
    const big = kind === 'wind' ? 'DAMAGING WINDS' : 'LARGE HAIL';
    if (hatched) out.push(kind === 'wind' ? '75+ MPH WINDS\nPOSSIBLE' : '2"+ HAIL\nPOSSIBLE');
    out.push(`${big}\nPOSSIBLE`, `${max}% ${kind.toUpperCase()} CHANCE\nWITHIN 25 MILES`);
  } else if (kind === 'cat') out.push(`${spc.top.toUpperCase()} RISK`, 'SEVERE STORMS\nPOSSIBLE');
  else out.push('SEVERE STORMS\nPOSSIBLE');
  return out;
}

const text = (role, words, more = {}) => ({ id: newId('t'), role, text: words, box: true, color: null, size: 1, x: null, y: null, ...more });
const headline = (words) => text('headline', words);
const plural = (ev) => ev.toUpperCase().replace(/(WARNING|WATCH)$/, (w) => (w === 'WATCH' ? 'WATCHES' : `${w}S`)).replace(/ADVISORY$/, 'ADVISORIES');

export function newPost(kind, { shape = 'alex', source = true } = {}) {
  const map = { base: 'terrain', spc: null, day: 1, alerts: [], nhc: false, labels: true };
  if (kind === 'tornado' || kind === 'closeup') map.spc = 'torn';
  if (kind === 'winter') Object.assign(map, { alerts: [...WINTER_ALERTS], spc: 'torn' });
  if (kind === 'tropical') Object.assign(map, { base: 'infrared', nhc: true, labels: false });
  return { v: POST_VERSION, kind, shape, view: null, map, texts: [], arrows: [], circles: [], images: [], source, written: false };
}

// The words, labels and arrows a post starts with, from what actually loaded (scene: data.js).
// scene.spc / .alerts[event] / .nhc are null or empty where there's nothing (or it failed): then
// the post says nothing about it.
export function writePost(post, scene, now = new Date()) {
  const { kind } = post;
  const spc = scene.spc?.areas?.length ? scene.spc : null;
  const valid = scene.spc?.valid || now;
  const texts = [];
  const arrows = [];
  const point = (t, targets) => targets.forEach((to) => arrows.push({ id: newId('a'), text: t.id, from: null, to }));
  if (kind === 'tornado') {
    texts.push(headline(`${whoseDay(valid, now)} TORNADO THREAT\n${dateWords(valid)}`));
    if (spc) {
      const t = text('callout', spcLines(spc)[0]);
      texts.push(t);
      point(t, spc.targets.slice(0, 2));
    }
  } else if (kind === 'closeup') {
    const hol = holidayOf(valid);
    texts.push(headline(`${hol || whoseDay(valid, now)} TORNADO RISK\n${dateWords(valid, true)}`));
    if (spc) {
      const t = text('callout', [scene.wind?.areas?.length ? 'DAMAGING WINDS' : null, spcLines(spc)[0].replace('\n', ' ')].filter(Boolean).join('\n'), { size: 1.7 });
      texts.push(t);
      point(t, spc.targets.slice(0, 1));
    }
  } else if (kind === 'winter') {
    const near = clusterOf(post, scene);
    const on = near ? post.map.alerts.map((ev) => scene.alerts?.[ev]).filter((a) => a && near.targets[a.event]) : [];
    const where = near?.state;
    texts.push(headline(`${where ? `${where.toUpperCase()} ` : ''}WINTER STORM\n${dateWords(now, true)}`));
    for (const a of on) texts.push(text('label', plural(a.event), { box: false, color: letterColor(a.color, a.event), near: near.targets[a.event] }));
    if (spc && spc.kind === 'torn') texts.push(text('label', spc.max <= 2 ? 'LOW END TORNADO RISK' : 'TORNADO RISK', { box: false, color: '#19f04b', near: spc.targets[0], only: 'inView' }));
  } else if (kind === 'tropical') {
    // (The Hurricane Center issues outlooks daily in season, May 15 to November 30; outside it, special ones.)
    const m = +new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', month: 'numeric' }).format(now);
    const d = +new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', day: 'numeric' }).format(now);
    const season = m * 100 + d >= 515 && m <= 11;
    texts.push(headline(`${season ? '' : 'SPECIAL '}TROPICAL\nOUTLOOK`));
    const area = scene.nhc?.current ? scene.nhc.areas[0] : null;
    if (area) {
      const t = text('callout', nhcLine(area), { size: 1.15 });
      texts.push(t);
      point(t, [area.target]);
    }
  } else texts.push(headline(`YOUR HEADLINE\n${dateWords(now)}`));
  return { ...post, texts, arrows, written: true };
}
export const nhcLine = (a) => `${{ low: 'Low', medium: 'Medium', high: 'High' }[a.level]}: ${a.prob} Chance Of Development`;

// A label's letters: the colors Alex uses for the two warnings he posts most, otherwise the
// warning's own color, a little brighter where it would be lost on the map. (Letters only: the
// areas on the map are always the NWS's exact colors.)
const HIS = { 'Winter Storm Warning': '#f22fe8', 'Blizzard Warning': '#ff1a1a' };
export function letterColor(hex, event = null) {
  if (HIS[event]) return HIS[event];
  const n = parseInt(hex.slice(1), 16);
  const rgb = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  const lum = (0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]) / 255;
  const mix = lum < 0.3 ? 0.35 : 0;
  return `#${rgb.map((c) => Math.round(c + (255 - c) * mix).toString(16).padStart(2, '0')).join('')}`;
}

// ---------- geometry (rings in world coordinates: projection.js)

export const ringArea = (r) => {
  let a = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += r[j][0] * r[i][1] - r[i][0] * r[j][1];
  return Math.abs(a / 2);
};
export function insideRing(r, x, y) {
  let hit = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, yi] = r[i];
    const [xj, yj] = r[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}
export const boundsOf = (rings) => {
  let b = null;
  for (const r of rings)
    for (const [x, y] of r) {
      if (!b) b = { x0: x, x1: x, y0: y, y1: y };
      else {
        if (x < b.x0) b.x0 = x;
        if (x > b.x1) b.x1 = x;
        if (y < b.y0) b.y0 = y;
        if (y > b.y1) b.y1 = y;
      }
    }
  return b;
};
// A point well inside a ring: the middle of its widest stretch near its middle.
export function pointIn(ring) {
  const b = boundsOf([ring]);
  let best = null;
  for (const f of [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8]) {
    const y = b.y0 + (b.y1 - b.y0) * f + 1e-9;
    const xs = [];
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i];
      const [xj, yj] = ring[j];
      if (yi > y !== yj > y) xs.push(((xj - xi) * (y - yi)) / (yj - yi) + xi);
    }
    xs.sort((p, q) => p - q);
    for (let i = 0; i + 1 < xs.length; i += 2) {
      const w = (xs[i + 1] - xs[i]) * (1 - Math.abs(f - 0.5) * 0.5);
      if (!best || w > best.w) best = { w, at: [(xs[i] + xs[i + 1]) / 2, y] };
    }
  }
  return best ? best.at : ring[0];
}
// Where arrows go: inside the separate areas of a level, largest first, leaving out specks.
// outers: each area's outer ring (world). -> [[lon, lat]]
export function targetsOf(outers) {
  const list = outers.map((r) => ({ r, a: ringArea(r) })).sort((p, q) => q.a - p.a);
  return list.filter((x) => x.a >= list[0].a * 0.25).map((x) => worldToLonLat(pointIn(x.r)));
}

// Where the chosen alerts are thickest (they're often on in several corners of the country at once):
// the area with the most others near it. -> { bounds, state (when most of it is in one), targets:
// { event: [lon, lat] inside its largest piece there } } or null with none.
export function clusterOf(post, scene) {
  const all = post.map.alerts.flatMap((ev) => (scene.alerts?.[ev]?.areas || []).map((a) => ({ ...a, ev, b: boundsOf(a.outers) }))).filter((a) => a.b);
  if (!all.length) return null;
  const mid = (a) => [(a.b.x0 + a.b.x1) / 2, (a.b.y0 + a.b.y1) / 2];
  const mids = all.map(mid);
  const near = (p, q) => Math.abs(p[0] - q[0]) < 5 && Math.abs(p[1] - q[1]) < 6;
  let best = [0, -1];
  mids.forEach((m, i) => {
    const n = mids.reduce((k, o) => k + (near(m, o) ? 1 : 0), 0);
    if (n > best[1]) best = [i, n];
  });
  const own = all.filter((_, i) => near(mids[best[0]], mids[i]));
  const by = new Map();
  for (const a of own) if (a.state) by.set(a.state, (by.get(a.state) || 0) + 1);
  const top = [...by].sort((p, q) => q[1] - p[1])[0];
  const targets = {};
  for (const ev of post.map.alerts) {
    const outers = own.filter((a) => a.ev === ev).flatMap((a) => a.outers);
    if (outers.length) [targets[ev]] = targetsOf(outers);
  }
  return { bounds: boundsOf(own.flatMap((a) => a.outers)), state: top && top[1] >= own.length * 0.55 ? top[0] : null, targets };
}

// ---------- framing

// The camera for a post in its shape: your view, or one framed on the weather below the headline.
export function cameraOf(post, scene, size) {
  const frame = { x: 0, y: 0, w: size.w, h: size.h };
  if (post.view) return camForBox(post.view, frame);
  const b = focusOf(post, scene);
  const tall = size.h > size.w;
  // The weather's room: under the headline, and over the big box of a close-up.
  const room = {
    x: size.w * (tall ? 0.06 : 0.16),
    y: size.h * (post.kind === 'closeup' ? 0.26 : tall ? 0.19 : 0.24),
    w: size.w * (tall ? 0.88 : 0.68),
    h: size.h * (post.kind === 'closeup' ? 0.48 : 0.75),
  };
  if (size.h > size.w * 1.6) Object.assign(room, { y: size.h * 0.2, h: size.h * 0.58 });
  const k = Math.min(room.w / (b.x1 - b.x0), room.h / (b.y1 - b.y0));
  const cx = (b.x0 + b.x1) / 2 + (size.w / 2 - (room.x + room.w / 2)) / k;
  const cy = (b.y0 + b.y1) / 2 - (size.h / 2 - (room.y + room.h / 2)) / k;
  return { cx, cy, k };
}
const worldBox = (b) => {
  const [x0, y0] = lonLatToWorld([b.w, b.s]);
  const [x1, y1] = lonLatToWorld([b.e, b.n]);
  return { x0, x1, y0, y1 };
};
const grow = (b, minW, minH, pad) => {
  const w = Math.max(minW, (b.x1 - b.x0) * (1 + pad));
  const h = Math.max(minH, (b.y1 - b.y0) * (1 + pad));
  const cx = (b.x0 + b.x1) / 2;
  const cy = (b.y0 + b.y1) / 2;
  return { x0: cx - w / 2, x1: cx + w / 2, y0: cy - h / 2, y1: cy + h / 2 };
};
function focusOf(post, scene) {
  if (post.kind === 'tropical') {
    const a = scene.nhc?.current ? scene.nhc.areas[0] : null;
    return a ? grow(boundsOf(a.rings), 42, 42, 0.8) : worldBox(ATLANTIC);
  }
  if (post.kind === 'winter') {
    const near = clusterOf(post, scene);
    if (near) return grow(near.bounds, 9, 10, 0.12);
  }
  if (scene.spc?.areas?.length && post.map.spc) {
    const top = scene.spc.areas;
    if (post.kind === 'closeup') {
      const t = lonLatToWorld(scene.spc.targets[0]);
      // (The one area around the first target, not every area in the country.)
      const own = top.flatMap((a) => a.outers).filter((r) => insideRing(r, t[0], t[1]));
      return grow(boundsOf(own.length ? own : top.flatMap((a) => a.outers)), 5, 3.6, 0.4);
    }
    return grow(boundsOf(top.flatMap((a) => a.outers)), 14, 13, 0.06);
  }
  return worldBox(LOWER_48);
}
export const viewOf = (cam, size) => boxOfCam(cam, { x: 0, y: 0, w: size.w, h: size.h });

// ---------- where everything sits

// Sizes follow the frame's narrower side, so a wide picture's words aren't huge.
export const unitOf = (size) => Math.min(size.w, size.h) / 1080;
const PX = { headline: 78, callout: 45, label: 46, extra: 52 };
export const PITCH = 0.92; // from line to line, as a part of the letter size

// A text's letters and box at its size. measure(line, px) -> width.
export function blockOf(t, size, measure) {
  const u = unitOf(size);
  let px = (PX[t.role] || PX.extra) * u * t.size;
  const lines = String(t.text || '').split('\n');
  const widest = (p) => Math.max(1, ...lines.map((l) => measure(l, p)));
  // A line never runs past the picture: the letters come down to fit.
  const room = size.w * (t.role === 'headline' ? (size.w > size.h ? 0.62 : 0.8) : 0.92) - (t.box ? px * 0.5 : 0);
  const w = widest(px);
  if (w > room) px *= room / w;
  // (A short headline's letters grow to fill its box a little, as his do.)
  else if (t.role === 'headline' && t.size === 1) px *= Math.min(1.18, room / w);
  const textW = Math.min(widest(px), room);
  const textH = (lines.length - 1) * px * PITCH + px * 0.68;
  const head = t.role === 'headline';
  const box = (k) => textW + px * k;
  const least = head && t.box ? size.w * (size.w > size.h ? 0.42 : 0.78) : 0; // his wide headline box
  const wide = (t.box ? Math.max(least, box(head ? 0.3 : 0.45)) : textW) * (t.box ? t.wide || 1 : 1);
  const tall = (textH + px * (t.box ? (head ? 1.02 : 0.95) : 0.1)) * (t.box ? t.tall || 1 : 1);
  // (Stretched or squeezed by hand, a box still holds its words and stays on the picture.)
  return { px, lines, w: Math.min(size.w, Math.max(textW, wide)), h: Math.min(size.h, Math.max(textH, tall)), textW, textH };
}
const overlap = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
const clamp = (v, lo, hi) => Math.max(lo, Math.min(Math.max(lo, hi), v));

// Everything on the picture with its place: -> { texts: [{ ...t, rect, block }], arrows: [{ id, from, to }], circles }
// in frame pixels. A text without a place of its own gets one: the headline at the top, labels by
// their weather, boxes near what they point at but off the weather and off each other.
export function layoutPost(post, scene, size, cam, measure) {
  const M = { x: 0, y: 0, w: size.w, h: size.h };
  const at = (p) => worldToFrame(lonLatToWorld(p), cam, M);
  const onFrame = ([x, y]) => x > 0 && y > 0 && x < size.w && y < size.h;
  const areas = weatherRings(post, scene).map((r) => r.map((p) => worldToFrame(p, cam, M)));
  const bounds = areas.map((r) => boundsOf([r]));
  // (A few dozen points of each are plenty for that, and quick enough to redo while he drags.)
  const rough = areas.map((r) => r.filter((_, i) => i % Math.max(1, Math.floor(r.length / 40)) === 0));
  const wet = (x, y) => rough.some((r, i) => x >= bounds[i].x0 && x <= bounds[i].x1 && y >= bounds[i].y0 && y <= bounds[i].y1 && insideRing(r, x, y));
  const taken = [];
  const out = new Map();
  const rectAt = (b, cx, cy) => ({ x: cx - b.w / 2, y: cy - b.h / 2, w: b.w, h: b.h });
  // The piece of weather a place is in, thinned to a few dozen points: how far a box is from it.
  const pieceOf = (g) => areas.find((r, i) => g[0] >= bounds[i].x0 && g[0] <= bounds[i].x1 && g[1] >= bounds[i].y0 && g[1] <= bounds[i].y1 && ringArea(r) < 1e7 && insideRing(r, g[0], g[1]) && smallest(r, g)) || null;
  const smallest = (r, g) => !areas.some((o, i) => o !== r && ringArea(o) < ringArea(r) && g[0] >= bounds[i].x0 && g[0] <= bounds[i].x1 && insideRing(o, g[0], g[1]));
  const u = unitOf(size);
  // Where an arrow leaves its box for a place: the side that faces it, and along the top or bottom
  // far enough over that the arrow slants, as his do. null when the place is under the box.
  const leave = (r, [tx, ty]) => {
    const cx = r.x + r.w / 2;
    const cy = r.y + r.h / 2;
    const dx = tx - cx;
    const dy = ty - cy;
    const s = Math.min(r.w / 2 / Math.max(1e-6, Math.abs(dx)), r.h / 2 / Math.max(1e-6, Math.abs(dy)));
    if (s >= 1) return null;
    const p = [cx + dx * s, cy + dy * s];
    if (Math.abs(dy) * s >= r.h / 2 - 0.5) {
      const over = Math.abs(ty - p[1]) * 0.65;
      if (Math.abs(tx - p[0]) < over) p[0] = clamp(tx + (dx < -r.w * 0.1 ? over : -over), r.x + r.w * 0.12, r.x + r.w * 0.88);
    }
    return p;
  };
  // The arrow from a box to a piece of weather: its tip just inside the near edge, where his stop.
  const reach = (r, g, ring, own = null, step = 6 * u) => {
    const from = own || leave(r, g);
    if (!from) return null;
    const len = Math.hypot(from[0] - g[0], from[1] - g[1]);
    const ux = (from[0] - g[0]) / len;
    const uy = (from[1] - g[1]) / len;
    let d = 0;
    while (ring?.length > 2 && d < len && insideRing(ring, g[0] + ux * d, g[1] + uy * d)) d += step;
    d = Math.max(0, d - (post.kind === 'tropical' ? 6 * u : 34 * u));
    return { from, tip: [g[0] + ux * d, g[1] + uy * d], len: len - d };
  };
  const thin = (r) => (r ? r.filter((_, i) => i % Math.max(1, Math.floor(r.length / 40)) === 0) : null);
  const blocks = new Map(post.texts.map((t) => [t.id, blockOf(t, size, measure)]));
  const put = (t, rect) => {
    taken.push(rect);
    out.set(t.id, { ...t, rect, block: blocks.get(t.id) });
  };
  // Yours first, so what's placed for you keeps clear of them; then the headline.
  for (const t of post.texts) if (t.x != null) put(t, rectAt(blocks.get(t.id), t.x * size.w, t.y * size.h));
  for (const t of post.texts)
    if (t.x == null && t.role === 'headline') {
      const b = blocks.get(t.id);
      const { w } = b;
      // Flush with the top edge (a story keeps clear of the app's own bar).
      put(t, { x: (size.w - w) / 2, y: size.h > size.w * 1.6 ? size.h * 0.07 : 0, w, h: b.h });
    }
  for (const t of post.texts) {
    if (out.has(t.id)) continue;
    const b = blocks.get(t.id);
    const goals = (t.near ? [t.near] : post.arrows.filter((a) => a.text === t.id).map((a) => a.to)).map(at);
    const edges = goals.map((g) => thin(pieceOf(g)) || [g]);
    const seen = goals.filter(onFrame);
    if (t.only === 'inView' && !seen.length) continue; // (its weather isn't on this picture)
    const label = t.role === 'label';
    const m = label ? size.w * 0.02 : 0;
    const diag = Math.hypot(size.w, size.h);
    let best = null;
    const N = 24;
    for (let i = 0; i <= N; i++)
      for (let j = 0; j <= N; j++) {
        const x = m + ((size.w - b.w - 2 * m) * i) / N;
        const y = m + ((size.h - b.h - 2 * m - size.h * 0.035) * j) / N;
        const r = { x, y, w: b.w, h: b.h };
        let cost = 0;
        for (const o of taken) cost += (overlap({ x: r.x - 12, y: r.y - 12, w: r.w + 24, h: r.h + 24 }, o) / (b.w * b.h)) * 60;
        let hits = 0;
        for (let a = 0; a <= 6; a++) for (let c = 0; c <= 3; c++) if (wet(x + (b.w * a) / 6, y + (b.h * c) / 3)) hits++;
        cost += (hits / 28) * (label ? 1.2 : 5);
        if (label) for (const edge of edges) {
          let d = Infinity;
          for (const g of edge) d = Math.min(d, Math.hypot(Math.max(x - g[0], 0, g[0] - x - b.w), Math.max(y - g[1], 0, g[1] - y - b.h)));
          cost += ((d / diag) * 6) / edges.length; // right by its weather
        }
        else {
          // Its arrows about as long as his: long enough to read as one, never across the map.
          let stub = 0;
          for (let g = 0; g < goals.length; g++) {
            const way = reach(r, goals[g], edges[g], null, 24 * u);
            const len = way ? way.len / u : 0;
            cost += Math.abs(len - 230) / 110 / goals.length;
            stub = Math.max(stub, 150 - len);
            // Never on the very area it points at.
            if (edges[g].length > 2) for (let q = 0; q <= 8; q++) if (insideRing(edges[g], x + (b.w * (q % 3)) / 2, y + (b.h * Math.floor(q / 3)) / 2)) cost += 0.8;
          }
          // Low and to the left when it's otherwise a toss-up, where his boxes go.
          cost += (1 - y / size.h) * (post.kind === 'tropical' ? 2.5 : 0.4) + (x / size.w) * (post.kind === 'tornado' ? 0.9 : 4) + stub / 12;
        }
        // A close-up's big box belongs along the foot of the picture, as in Alex's.
        if (post.kind === 'closeup' && t.role === 'callout') cost += (1 - (y + b.h) / size.h) * 14;
        if (!best || cost < best.cost) best = { cost, r };
      }
    put(t, best.r);
  }
  const arrows = post.arrows
    .map((a) => {
      let tip = at(a.to);
      const t = a.text ? out.get(a.text) : null;
      let from = a.from ? [a.from[0] * size.w, a.from[1] * size.h] : null;
      if (t) {
        if (a.exact) from = from || leave(t.rect, tip);
        else {
          const way = reach(t.rect, tip, pieceOf(tip), from);
          from = way?.from || null;
          if (way) tip = way.tip;
        }
      }
      if (!from && !t) from = [clamp(tip[0] - size.w * 0.2, 20, size.w - 20), clamp(tip[1] + size.h * 0.18, 20, size.h - 20)];
      return from ? { id: a.id, color: a.color, thick: a.thick, from, to: tip } : null;
    })
    .filter((a) => a && Math.hypot(a.to[0] - a.from[0], a.to[1] - a.from[1]) > 40 * unitOf(size) && onFrame(a.to));
  const circles = post.circles.map((c) => {
    const [x, y] = at(c.at);
    return { ...c, x, y, px: c.rx * cam.k, py: c.ry * cam.k };
  });
  const images = (post.images || []).map((p) => {
    const w = p.w * size.w;
    const h = w / p.ratio;
    return { ...p, rect: { x: p.x * size.w - w / 2, y: p.y * size.h - h / 2, w, h } };
  });
  return { texts: post.texts.map((t) => out.get(t.id)).filter(Boolean), arrows, circles, images };
}
// The outer rings of the weather on the map (world), what boxes keep off.
export function weatherRings(post, scene) {
  const out = [];
  if (post.map.spc && scene.spc) out.push(...scene.spc.areas.flatMap((a) => a.outers));
  for (const ev of post.map.alerts) if (scene.alerts?.[ev]) out.push(...scene.alerts[ev].areas.flatMap((a) => a.outers));
  if (post.map.nhc && scene.nhc?.show) out.push(...scene.nhc.areas.flatMap((a) => a.rings));
  return out;
}

// ---------- the source line and the words to post with it

export function sourceLine(post, scene) {
  const out = [];
  if (post.map.spc && scene.spc?.areas?.length) out.push('NOAA/NWS Storm Prediction Center');
  if (post.map.alerts.some((ev) => scene.alerts?.[ev]?.areas?.length)) out.push('National Weather Service');
  if (post.map.nhc && scene.nhc?.show && scene.nhc.areas.length) out.push(`National Hurricane Center${scene.nhc.current ? '' : ` (${scene.nhc.issuedText})`}`);
  const sat = post.map.base === 'infrared' && scene.satTime ? `NOAA GOES-East infrared ${scene.satTime.toLocaleString('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' })}` : null;
  const data = out.length ? `Data: ${out.join(', ')}` : '';
  return [data, sat || (post.map.base === 'terrain' ? 'Imagery: USGS' : '')].filter(Boolean).join('  |  ');
}
export function captionOf(post) {
  const say = (s) => String(s || '').split('\n').map((l) => l.trim()).filter(Boolean).join(' ');
  return post.texts.map((t) => say(t.text)).filter(Boolean).join('\n');
}

// A post kept in this browser, checked before it's used (an old or damaged one is left alone).
export function readPost(p) {
  if (!p || p.v !== POST_VERSION || !KINDS.some((k) => k.id === p.kind) || !SHAPES[p.shape] || !p.map) return null;
  const nums = (a, n) => Array.isArray(a) && a.length === n && a.every(Number.isFinite);
  const viewOk = p.view === null || (p.view && ['w', 'e', 's', 'n'].every((k) => Number.isFinite(p.view[k])));
  if (!viewOk || ![p.texts, p.arrows, p.circles, p.map.alerts].every(Array.isArray)) return null;
  if (!p.texts.every((t) => t && typeof t.text === 'string' && t.size > 0) || !p.arrows.every((a) => nums(a.to, 2)) || !p.circles.every((c) => nums(c.at, 2) && c.rx > 0 && c.ry > 0)) return null;
  // (Drafts from before these existed have none of them.)
  const color = (c) => c == null || /^#[0-9a-f]{6}$/i.test(c);
  const times = (n) => n == null || (Number.isFinite(n) && n >= 0.2 && n <= 6);
  if (!p.texts.every((t) => color(t.color) && color(t.ink) && times(t.wide) && times(t.tall)) || !p.arrows.every((a) => color(a.color) && times(a.thick))) return null;
  const images = p.images ?? [];
  if (!Array.isArray(images) || !images.every((m) => m && typeof m.id === 'string' && typeof m.pic === 'string' && nums([m.x, m.y, m.w, m.ratio, m.alpha], 5) && m.w > 0 && m.ratio > 0)) return null;
  return { ...p, images };
}
