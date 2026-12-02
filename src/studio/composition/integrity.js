// Checks on the final frame before anything is exported: required
// information (source credits, valid times, the independent forecast
// designation, and a template's own credit) has to be fully on the canvas,
// big enough to read, opaque enough, in enough contrast with what's behind
// it, and not covered by anything you added. Problems block the export and
// say what to change; nothing is fixed silently.
//
// frameProblems({ doc, size: [w, h], elements (boxes in this shape),
//   templateCredit: box | null, hasWords(el), background(el) -> [r, g, b] | null })
//   -> [{ id, message }]
// No DOM: tested in Node (scripts/test-composition.mjs).

import { PROTECTED_TYPES } from './document.js';
import { elementBounds, hiddenSet } from './geometry.js';

export const MIN_TEXT_PX = 16; // at 1080 wide
export const MIN_CONTRAST = 3; // WCAG's minimum for large text
export const MIN_OPACITY = 0.6;

// #rrggbb or rgb(a)() -> [r, g, b, a]
export function rgbaOf(c) {
  if (!c) return null;
  const m = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)$/i.exec(c);
  if (m) return [+m[1], +m[2], +m[3], m[4] != null ? +m[4] : 1];
  const h = /^#([0-9a-f]{6})$/i.exec(c);
  if (h) {
    const n = parseInt(h[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255, 1];
  }
  return null;
}
const lin = (v) => {
  const x = v / 255;
  return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
};
export const luminance = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
export function contrast(a, b) {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}
// A color with opacity over a background.
export const over = ([r, g, b, a = 1], [br, bg, bb]) => [r * a + br * (1 - a), g * a + bg * (1 - a), b * a + bb * (1 - a)];

const intersects = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const NAMES = { credit: 'The source credit', validity: 'The valid times', designation: 'The "Independent forecast" designation' };

export function frameProblems({ doc, size, elements, templateCredit = null, hasWords = () => true, background = () => null, format = null }) {
  const out = [];
  const [w, h] = size;
  const k = (format && doc.variants?.[format]?.k) ?? w / doc.canvas.w; // sizes follow the shape (its own scale, or its width)
  // Readable size follows the image's shorter side (how small it is on a screen).
  const minPx = MIN_TEXT_PX * (Math.min(w, h) / 1080);
  const hidden = hiddenSet(elements);
  for (const el of elements) {
    if (!PROTECTED_TYPES.has(el.type) || !hasWords(el)) continue;
    const name = el.name || NAMES[el.type];
    const b = elementBounds(el);
    if (b.x < -1 || b.y < -1 || b.x + b.w > w + 1 || b.y + b.h > h + 1) out.push({ id: el.id, message: `${name} runs off the edge of the image. Move it fully inside.` });
    const px = (el.style?.size || 24) * k;
    if (px < minPx) out.push({ id: el.id, message: `${name} is too small to read (${Math.round(px)} px; at least ${Math.round(minPx)} px in this shape).` });
    if ((el.opacity ?? 1) < MIN_OPACITY) out.push({ id: el.id, message: `${name} is too faint. Make it at least ${MIN_OPACITY * 100}% opaque.` });
    const text = rgbaOf(el.style?.color || '#ffffff');
    const behind = el.style?.fill ? (() => {
      const f = rgbaOf(el.style.fill);
      const bg = background(el) || [0, 0, 0];
      return f ? over(f, bg) : bg;
    })() : background(el);
    if (text && behind) {
      const ratio = contrast(over(text, behind), behind);
      if (ratio < MIN_CONTRAST) out.push({ id: el.id, message: `${name} doesn't stand out from what's behind it (contrast ${ratio.toFixed(1)}:1; at least ${MIN_CONTRAST}:1). Change its color or give it a background.` });
    }
  }
  // Required pieces may not cover one another either (a designation on top of the times hides both).
  const req = elements.filter((el) => PROTECTED_TYPES.has(el.type) && !hidden.has(el.id) && hasWords(el));
  for (let i = 0; i < req.length; i++)
    for (let j = i + 1; j < req.length; j++)
      if (intersects(elementBounds(req[i]), elementBounds(req[j]))) out.push({ id: req[j].id, message: `${req[j].name || NAMES[req[j].type] || 'Required information'} overlaps ${req[i].name || NAMES[req[i].type] || 'other required information'}. Move one so both can be read.` });
  if (templateCredit) {
    for (const el of elements) {
      // Your own credits too: one credit on top of another hides it just the same.
      if (el.type === 'template' || el.type === 'group' || hidden.has(el.id) || (PROTECTED_TYPES.has(el.type) && !hasWords(el))) continue;
      if (intersects(elementBounds(el), templateCredit)) out.push({ id: el.id, message: `${el.name || 'An element you added'} covers the source credit at the bottom. Move it or make it smaller so the credit shows.` });
    }
  }
  return out;
}
