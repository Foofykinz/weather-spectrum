// Studio's Text style (font, title and text sizes, colors, background) on a
// customized layout. Once a layout is customized, each element carries its own
// font, size and color, so changing the Text style alone would change nothing
// you can see. These patches carry the change to the elements: every text
// element takes the font, sizes scale by the same step, colors keep each
// element's own see-through level (a faded second line stays faded), and the
// background takes the new color. One element can still be set on its own
// afterwards. No DOM: tested in Node (scripts/test-composition.mjs).

// Elements that show words (their style has a font and a color).
const WORDS = new Set(['text', 'credit', 'legend', 'table', 'designation', 'validity', 'value']);
const isTitle = (e) => e.source?.template === 'title' || e.source?.forecast === 'title' || e.statRole === 'title';

export const lighter = (hex) => {
  const n = parseInt(String(hex || '#0b1220').replace('#', ''), 16);
  return `rgb(${[(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.min(255, Math.round(v * 1.12 + 6))).join(',')})`;
};
const rgbOf = (hex) => {
  const n = parseInt(String(hex).replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
// A color's see-through level: rgba(...,a) -> a; anything else -> 1.
const alphaOf = (c) => {
  const m = /^rgba\([^)]*,\s*([\d.]+)\s*\)$/.exec(String(c || '').trim());
  return m ? Number(m[1]) : 1;
};
const withAlpha = (hex, a) => (a >= 1 ? hex : `rgba(${rgbOf(hex).join(',')},${a})`);

// doc: the composition; before: the Text style now; change: what's being set
// ({ font, titleScale, textScale, title, text, accent, bg }). -> { id: patch }.
export function textStylePatches(doc, before, change) {
  const patches = {};
  const add = (id, style) => {
    patches[id] = { style: { ...(patches[id]?.style || {}), ...style } };
  };
  for (const e of doc.elements || []) {
    const st = e.style || {};
    const words = WORDS.has(e.type) || st.font != null;
    if (!words && e.role !== 'background') continue;
    if (e.role === 'background') {
      if (change.bg) add(e.id, { fill: null, gradient: { angle: st.gradient?.angle ?? 90, stops: [[0, change.bg], [1, lighter(change.bg)]] } });
      continue;
    }
    if (change.font) add(e.id, { font: change.font, ...(st.titleFont != null ? { titleFont: change.font } : {}) });
    const title = isTitle(e);
    const scaleKey = title ? 'titleScale' : 'textScale';
    if (change[scaleKey] && st.size && before[scaleKey]) add(e.id, { size: Math.round(((st.size * change[scaleKey]) / before[scaleKey]) * 10) / 10 });
    if (e.type === 'value') {
      if (change.accent && st.color) add(e.id, { color: withAlpha(change.accent, alphaOf(st.color)) });
    } else {
      const c = title ? change.title : change.text;
      if (c && st.color) add(e.id, { color: withAlpha(c, alphaOf(st.color)) });
    }
  }
  return patches;
}
