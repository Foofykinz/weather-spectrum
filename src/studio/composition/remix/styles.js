// Style families: a coherent look (type, palette, surfaces, map frame,
// background) that can go on a whole piece or on part of it (typography,
// palette, background or cards only; one element). A family never changes
// what's shown: words, values, map geometry, data colors (an alert's color,
// product colors, legend swatches) and anything locked stay as they are.
//
// FAMILIES, familyStyle(family, role, el) -> a style patch for one element
// No DOM: tested in Node (scripts/test-remix.mjs).

import { contrast, rgbaOf } from '../integrity.js';

// Fonts are Studio's own (radar/post.js FONTS, stats/fonts.js): loaded from Google Fonts when used.
export const FAMILIES = {
  broadcast: {
    label: 'Broadcast',
    note: 'Navy, bright accent, condensed capitals',
    mode: 'dark',
    display: 'barlow', body: 'inter', displayWeight: 800, displayCase: 'upper', tracking: 1,
    bg: { type: 'gradient', angle: 90, stops: [[0, '#0b1a3a'], [0.6, '#081229'], [1, '#050b1a']] },
    surface: 'rgba(12,26,58,0.9)', surface2: 'rgba(255,255,255,0.06)', line: 'rgba(120,150,210,0.3)',
    text: '#ffffff', sub: '#b6c2dc', faint: '#8d9bbb', accent: '#ff7a18', accent2: '#ffc93c',
    radius: 14, shadow: true, mapRadius: 10, mapLine: 'rgba(255,255,255,0.18)', mapLineW: 2, stat: 'broadcast',
  },
  cinematic: {
    label: 'Cinematic',
    note: 'Near black, warm light, wide spacing',
    mode: 'dark',
    display: 'bebas', body: 'inter', displayWeight: 400, displayCase: 'upper', tracking: 5,
    bg: { type: 'gradient', angle: 115, stops: [[0, '#15110f'], [0.5, '#0a0908'], [1, '#030303']] },
    surface: 'rgba(20,17,15,0.82)', surface2: 'rgba(245,181,68,0.08)', line: 'rgba(245,181,68,0.3)',
    text: '#f6efe6', sub: '#c7b9a8', faint: '#9b8f84', accent: '#f5b544', accent2: '#ff6a3d',
    radius: 4, shadow: true, mapRadius: 0, mapLine: null, mapLineW: 0, stat: 'cinematic',
  },
  editorial: {
    label: 'Editorial',
    note: 'Paper, serif headlines, ink and red',
    mode: 'light',
    display: 'playfair', body: 'plex', displayWeight: 800, displayCase: 'none', tracking: 0,
    bg: { type: 'solid', color: '#f5efe4' },
    surface: '#fffaf1', surface2: 'rgba(28,25,23,0.05)', line: 'rgba(28,25,23,0.8)',
    text: '#1c1917', sub: '#4a4540', faint: '#6f6760', accent: '#b4232a', accent2: '#e08e45',
    radius: 0, shadow: false, mapRadius: 0, mapLine: '#1c1917', mapLineW: 2, stat: 'editorial',
  },
  minimal: {
    label: 'Minimalist',
    note: 'White space, one accent, quiet lines',
    mode: 'light',
    display: 'inter', body: 'inter', displayWeight: 800, displayCase: 'none', tracking: -0.5,
    bg: { type: 'solid', color: '#fafaf9' },
    surface: '#ffffff', surface2: 'rgba(0,0,0,0.04)', line: 'rgba(0,0,0,0.12)',
    text: '#111111', sub: '#4f4f4f', faint: '#6e6e6e', accent: '#2563eb', accent2: '#93c5fd',
    radius: 18, shadow: false, mapRadius: 18, mapLine: null, mapLineW: 0, stat: 'minimal',
  },
  scientific: {
    label: 'Scientific',
    note: 'White, precise rules, plain sans, blue and orange',
    mode: 'light',
    display: 'plex', body: 'plex', displayWeight: 700, displayCase: 'none', tracking: 0,
    bg: { type: 'solid', color: '#ffffff' },
    surface: '#f4f6f9', surface2: 'rgba(0,0,0,0.04)', line: 'rgba(0,0,0,0.2)',
    text: '#191919', sub: '#454545', faint: '#666666', accent: '#257de0', accent2: '#f47230',
    radius: 6, shadow: false, mapRadius: 2, mapLine: 'rgba(0,0,0,0.35)', mapLineW: 1.5, stat: 'analytical',
  },
  social: {
    label: 'Bold social',
    note: 'Big type, punchy color, heavy weights',
    mode: 'dark',
    display: 'anton', body: 'poppins', displayWeight: 400, displayCase: 'upper', tracking: 0.5,
    bg: { type: 'gradient', angle: 135, stops: [[0, '#2a0845'], [0.5, '#4a0d4f'], [1, '#86103f']] },
    surface: 'rgba(0,0,0,0.42)', surface2: 'rgba(255,212,0,0.12)', line: 'rgba(255,212,0,0.6)',
    text: '#ffffff', sub: '#f3d6ea', faint: '#d9b3cf', accent: '#ffd400', accent2: '#ff4d6d',
    radius: 26, shadow: true, mapRadius: 28, mapLine: '#ffd400', mapLineW: 5, stat: 'social',
  },
  documentary: {
    label: 'Documentary',
    note: 'Slate and stone, serif body, restrained',
    mode: 'dark',
    display: 'merriweather', body: 'plex', displayWeight: 700, displayCase: 'none', tracking: 0,
    bg: { type: 'gradient', angle: 90, stops: [[0, '#1d2326'], [1, '#121618']] },
    surface: 'rgba(30,36,39,0.9)', surface2: 'rgba(255,255,255,0.05)', line: 'rgba(214,204,186,0.35)',
    text: '#ece6da', sub: '#c2baa9', faint: '#9d968a', accent: '#d6a25b', accent2: '#8fb0a6',
    radius: 2, shadow: false, mapRadius: 0, mapLine: 'rgba(236,230,218,0.5)', mapLineW: 1.5, stat: 'cinematic',
  },
  photographic: {
    label: 'Photographic',
    note: 'Full-bleed imagery, white type on deep shade',
    mode: 'dark',
    display: 'montserrat', body: 'inter', displayWeight: 800, displayCase: 'none', tracking: -0.3,
    bg: { type: 'solid', color: '#06080c' },
    surface: 'rgba(6,8,12,0.72)', surface2: 'rgba(255,255,255,0.08)', line: 'rgba(255,255,255,0.4)',
    text: '#ffffff', sub: '#dfe4ea', faint: '#b9c0c9', accent: '#7dd3fc', accent2: '#fde68a',
    radius: 10, shadow: true, mapRadius: 0, mapLine: null, mapLineW: 0, stat: 'cinematic',
  },
  vintage: {
    label: 'Vintage',
    note: 'Cream, slab type, faded red and teal',
    mode: 'light',
    display: 'slab', body: 'lora', displayWeight: 700, displayCase: 'upper', tracking: 2,
    bg: { type: 'gradient', angle: 90, stops: [[0, '#efe3c8'], [1, '#e4d3ae']] },
    surface: '#f7efdc', surface2: 'rgba(70,48,28,0.06)', line: 'rgba(70,48,28,0.7)',
    text: '#3b2a1a', sub: '#5c4630', faint: '#6e5a44', accent: '#a63d2f', accent2: '#2f6f6a',
    radius: 4, shadow: false, mapRadius: 2, mapLine: '#3b2a1a', mapLineW: 3, stat: 'editorial',
  },
  analytical: {
    label: 'Modern analytical',
    note: 'Graphite dashboard, cyan and lime, tabular',
    mode: 'dark',
    display: 'rubik', body: 'robotocond', displayWeight: 700, displayCase: 'none', tracking: 0,
    bg: { type: 'gradient', angle: 90, stops: [[0, '#12161c'], [1, '#0b0e12']] },
    surface: 'rgba(28,33,41,0.95)', surface2: 'rgba(94,234,212,0.07)', line: 'rgba(148,163,184,0.28)',
    text: '#f1f5f9', sub: '#b8c2cf', faint: '#93a0b0', accent: '#22d3ee', accent2: '#a3e635',
    radius: 8, shadow: false, mapRadius: 8, mapLine: 'rgba(148,163,184,0.35)', mapLineW: 1.5, stat: 'analytical',
  },
};
export const FAMILY_IDS = Object.keys(FAMILIES);

// rgba() of a #rrggbb at a see-through level.
export const fade = (hex, a) => {
  const n = parseInt(String(hex || '#ffffff').replace('#', ''), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
};
// Whether a color reads on a background (WCAG contrast 3:1, large type).
const readable = (c, bg, min = 3) => { const a = rgbaOf(c), b = rgbaOf(bg); return !a || !b || contrast(a, b) >= min; };

// The background's main color (what words sit on, where nothing else is behind them).
export const bgColor = (f) => (f.bg.type === 'solid' ? f.bg.color : f.bg.stops[Math.floor(f.bg.stops.length / 2)][1]);

// Which style fields are colors (the Colors lock keeps them) and which are type (the Fonts lock).
export const COLOR_FIELDS = ['color', 'fill', 'gradient', 'stroke', 'border', 'accent', 'accent2', 'sub', 'faint', 'grid', 'surface', 'line', 'zero', 'unknown', 'nodata', 'ramp', 'barFill', 'glow', 'ownColor'];
export const FONT_FIELDS = ['font', 'titleFont', 'weight', 'titleWeight', 'case', 'titleCase', 'letterSpacing', 'tracking'];

// A statistics element's look in a family (stats/themes.js themeStyle's fields; sizes kept).
function statLook(f, type) {
  const light = f.mode === 'light';
  const base = {
    mode: f.mode, font: f.body, titleFont: f.display, titleWeight: f.displayWeight, titleCase: f.displayCase, tracking: f.tracking,
    color: f.text, sub: f.sub, faint: f.faint, grid: light ? 'rgba(0,0,0,0.1)' : 'rgba(255,255,255,0.12)', accent: f.accent, accent2: f.accent2,
    fill: f.surface, stroke: f.line, strokeW: f.radius ? 1.5 : 1, radius: f.radius, shadow: f.shadow, surface: bgColor(f),
  };
  if (type === 'statmap') return { ...base, fill: null, strokeW: 0, shadow: false, line: bgColor(f), zero: light ? '#ebe7df' : '#1c2433', unknown: light ? '#cfcac1' : '#3a4356', nodata: bgColor(f) };
  return base;
}

// The style a role takes in a family. el: the element (its own sizes, its data colors kept).
// onMap: it sits over a map (words get a surface of their own so they stay readable).
export function familyStyle(f, role, el, { onMap = false, accent = null } = {}) {
  const st = el.style || {};
  const acc = accent || f.accent;
  const words = { font: f.body, color: f.text };
  const surface = onMap ? { fill: f.surface } : {};
  switch (role) {
    case 'background':
      return { fill: null, gradient: f.bg.type === 'gradient' ? { angle: f.bg.angle, stops: f.bg.stops.map((s) => [...s]) } : { angle: 90, stops: [[0, f.bg.color], [1, f.bg.color]] } };
    case 'title':
      return { font: f.display, weight: f.displayWeight, case: f.displayCase, letterSpacing: f.tracking, color: f.text, shadow: f.mode === 'dark' && onMap };
    case 'subtitle':
      // (A briefing's second line in the alert's color keeps it: el.dataColor.)
      // Only while it stays readable on the family's background (contrast 4.5:1 or more), and never
      // over a map (alert-colored words on radar returns can't be read, and read as data).
      return { font: f.body, weight: 600, color: !onMap && el.dataColor && st.color && readable(st.color, bgColor(f), 4.5) ? st.color : onMap ? f.text : f.sub, case: 'none', letterSpacing: 0, shadow: f.mode === 'dark' && onMap };
    case 'kicker':
      return { font: f.body, weight: 800, color: acc, case: 'upper', letterSpacing: 3 * Math.max(0.5, (st.size || 26) / 26), shadow: false };
    case 'fact':
      return { ...words, weight: 600, shadow: false };
    case 'brand':
      return el.type === 'image' ? {} : { font: f.display, weight: Math.max(600, f.displayWeight), color: f.text, shadow: false };
    case 'credit':
      return { font: f.body, weight: 500, color: f.faint, ...surface };
    case 'validity':
      return { font: f.body, weight: 700, color: f.text, ...(onMap ? { fill: f.surface } : {}) };
    case 'designation':
      return { font: f.body, weight: 800, color: f.mode === 'light' ? '#ffffff' : f.text, fill: f.mode === 'light' ? f.text : f.surface, border: acc };
    case 'legend':
      if (el.type === 'replay') return { color: f.sub };
      if (el.source?.stat) return { color: f.text, sub: f.sub, font: f.body, mode: f.mode, fill: onMap ? f.surface : null };
      // ownColor: its words are drawn in this color (older projects' stored legend colors are not).
      return { color: f.text, sub: f.sub, font: f.body, ownColor: true, ...(onMap || st.fill ? { fill: f.surface } : { fill: null }) };
    case 'callout':
      // Its accent is the data's (an alert's color): kept.
      return { fill: f.surface, color: f.text, font: f.body };
    case 'card':
      if (el.type === 'stat') return statLook(f, 'stat');
      if (el.type === 'value') return { font: f.display, color: acc };
      if (el.type === 'table') return { font: f.body, color: f.text, accent: acc, fill: f.surface };
      return {};
    case 'chart':
      if (el.type === 'chart') return statLook(f, 'chart');
      if (el.type === 'replay') return { color: f.text, accent: acc };
      return {};
    case 'map':
      if (el.type === 'statmap') return statLook(f, 'statmap');
      return { radius: f.mapRadius, stroke: f.mapLine, strokeW: f.mapLineW };
    case 'clock':
      return { font: f.display, weight: Math.max(700, f.displayWeight), color: el.source?.replay === 'scan' ? f.faint : f.text };
    case 'count':
      // "In effect now" keeps its warning red; the other counts take the family's type.
      return { font: f.display, weight: Math.max(700, f.displayWeight), ...(el.source?.replay === 'active' ? {} : { color: f.text }) };
    case 'countLabel':
    case 'chartLabel':
      return { font: f.body, color: f.sub };
    case 'ticker':
      return { font: f.body, weight: 800, color: f.text, ...(onMap ? { fill: fade('#000000', 0.45) } : {}) };
    case 'timeline':
      return { color: f.text, accent: acc };
    case 'overlay':
      return el.type === 'text' ? { font: el.name?.includes('count') ? f.display : f.body } : {};
    default:
      return {};
  }
}

// Only the fields a lock allows: colors kept (Colors locked), type kept (Fonts locked).
export function lockStyle(patch, { colors = false, fonts = false } = {}) {
  const out = { ...patch };
  if (colors) for (const k of COLOR_FIELDS) delete out[k];
  if (fonts) for (const k of FONT_FIELDS) delete out[k];
  return out;
}

// Which part of a family to apply (selective application): all, typography, palette, background, cards.
export function partOf(patch, part, role) {
  if (part === 'all' || !part) return patch;
  const pick = (keys) => Object.fromEntries(Object.entries(patch).filter(([k]) => keys.includes(k)));
  if (part === 'type') return pick(FONT_FIELDS);
  if (part === 'palette') return role === 'background' ? {} : pick(COLOR_FIELDS);
  if (part === 'background') return role === 'background' ? patch : {};
  if (part === 'cards') return ['card', 'chart', 'legend', 'callout'].includes(role) ? patch : {};
  return patch;
}
