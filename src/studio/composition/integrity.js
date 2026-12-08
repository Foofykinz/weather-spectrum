// Checks on the final frame before anything is exported: required
// information (valid times, the independent forecast designation and
// legends; not source credits, which never stop a save) has to be fully on the canvas,
// big enough to read, opaque enough, in enough contrast with what's behind
// it, and not covered by anything you added. Problems block the export and
// say what to change; nothing is fixed silently. Each problem also carries the
// change that would fix it (fix), which Studio applies only when you ask
// ("Fix it and save"): the checks stay the same, the way past them is one tap.
//
// frameProblems({ doc, size: [w, h], elements (boxes in this shape),
//   hasWords(el), background(el) -> [r, g, b] | null })
//   -> [{ id, message, fix?: { box?, style?, opacity?, what } }]
//   (box: the element's box in this shape; what: the change, in words.)
// No DOM: tested in Node (scripts/test-composition.mjs).

import { REQUIRED_TYPES } from './document.js';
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

export function frameProblems({ doc, size, elements, hasWords = () => true, background = () => null, format = null }) {
  const out = [];
  const [w, h] = size;
  const k = (format && doc.variants?.[format]?.k) ?? w / doc.canvas.w; // sizes follow the shape (its own scale, or its width)
  // Readable size follows the image's shorter side (how small it is on a screen).
  const minPx = MIN_TEXT_PX * (Math.min(w, h) / 1080);
  const hidden = hiddenSet(elements);
  for (const el of elements) {
    if (!REQUIRED_TYPES.has(el.type) || !hasWords(el)) continue;
    const name = el.name || NAMES[el.type];
    const b = elementBounds(el);
    if (b.x < -1 || b.y < -1 || b.x + b.w > w + 1 || b.y + b.h > h + 1) out.push({ id: el.id, message: `${name} runs off the edge of the image. Move it fully inside.`, fix: insideFix(el, b, w, h, name) });
    const px = (el.style?.size || 24) * k;
    if (px < minPx) out.push({ id: el.id, message: `${name} is too small to read (${Math.round(px)} px; at least ${Math.round(minPx)} px in this shape).`, fix: { style: { size: Math.ceil(minPx / k) }, what: `${name} made ${Math.ceil(minPx)} px` } });
    if ((el.opacity ?? 1) < MIN_OPACITY) out.push({ id: el.id, message: `${name} is too faint. Make it at least ${MIN_OPACITY * 100}% opaque.`, fix: { opacity: MIN_OPACITY, what: `${name} made ${MIN_OPACITY * 100}% opaque` } });
    const text = rgbaOf(el.style?.color || '#ffffff');
    const behind = el.style?.fill ? (() => {
      const f = rgbaOf(el.style.fill);
      const bg = background(el) || [0, 0, 0];
      return f ? over(f, bg) : bg;
    })() : background(el);
    if (text && behind) {
      const ratio = contrast(over(text, behind), behind);
      // The fix: white words on a dark band of their own (over 15:1 whatever is behind).
      if (ratio < MIN_CONTRAST) out.push({ id: el.id, message: `${name} doesn't stand out from what's behind it (contrast ${ratio.toFixed(1)}:1; at least ${MIN_CONTRAST}:1). Change its color or give it a background.`, fix: { style: { color: '#ffffff', fill: 'rgba(8,12,22,0.88)' }, what: `${name} given white words on a dark background` } });
    }
  }
  // Times shown in two parts (style.part 'valid' / 'issued', a design's): both parts are shown.
  const timed = elements.filter((el) => el.type === 'validity' && !hidden.has(el.id) && hasWords(el));
  const parts = new Set(timed.map((el) => el.style?.part || 'both'));
  if (timed.length && !parts.has('both') && !(parts.has('valid') && parts.has('issued'))) {
    const el = timed[0];
    const lacking = parts.has('valid') ? 'when it was issued' : 'when it is valid';
    out.push({ id: el.id, message: `${el.name || NAMES.validity} shows only part of the times: the image must also say ${lacking}. Show both parts.`, fix: { style: { part: 'both' }, what: `${el.name || NAMES.validity} shows both the issue and the valid times` } });
  }
  // Required pieces may not cover one another either (a designation on top of the times hides both).
  const req = elements.filter((el) => REQUIRED_TYPES.has(el.type) && !hidden.has(el.id) && hasWords(el));
  for (let i = 0; i < req.length; i++)
    for (let j = i + 1; j < req.length; j++)
      if (intersects(elementBounds(req[i]), elementBounds(req[j]))) out.push({ id: req[j].id, message: `${req[j].name || NAMES[req[j].type] || 'Required information'} overlaps ${req[i].name || NAMES[req[i].type] || 'other required information'}. Move one so both can be read.`, fix: apartFix(req[j], req[i], h, req[j].name || NAMES[req[j].type] || 'Required information') });
  return out;
}

// Moved (and, if it's wider or taller than the image, narrowed) to sit fully inside.
function insideFix(el, b, w, h, name) {
  const box = { ...el.box };
  if (b.w > w) box.w = Math.max(40, box.w - (b.w - w) - 8);
  if (b.h > h) box.h = Math.max(20, box.h - (b.h - h) - 8);
  const nb = elementBounds({ ...el, box });
  const dx = nb.x < 0 ? -nb.x + 4 : nb.x + nb.w > w ? w - (nb.x + nb.w) - 4 : 0;
  const dy = nb.y < 0 ? -nb.y + 4 : nb.y + nb.h > h ? h - (nb.y + nb.h) - 4 : 0;
  return { box: { ...box, x: box.x + dx, y: box.y + dy }, what: `${name} moved inside the image` };
}
// One moved just below the other (or just above, when there's no room below); none when neither fits.
function apartFix(el, other, h, name) {
  const a = elementBounds(el);
  const o = elementBounds(other);
  const below = o.y + o.h + 6;
  const above = o.y - a.h - 6;
  const y = below + a.h <= h ? below : above >= 0 ? above : null;
  if (y == null) return undefined;
  return { box: { ...el.box, y: el.box.y + (y - a.y) }, what: `${name} moved clear of the other required information` };
}
