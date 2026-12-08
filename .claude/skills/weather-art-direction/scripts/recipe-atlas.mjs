// An atlas of Studio's layout recipes: every recipe in every frame class, as diagrams, drawn
// from the live recipe data (src/studio/composition/remix/recipes.js), so it never goes stale.
// Look at it before proposing a layout: a "new" design that matches one of these is not new.
//
// Usage (from the repository root):
//   node .claude/skills/weather-art-direction/scripts/recipe-atlas.mjs <out.svg>
// Then view the SVG, or render it to PNG with headless Chrome to inspect it.
// Read-only: imports Studio's recipes, changes nothing.

import { writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, resolve } from 'node:path';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');
const { RECIPES } = await import(pathToFileURL(resolve(ROOT, 'src/studio/composition/remix/recipes.js')).href);
const { regionChar } = await import(pathToFileURL(resolve(dirname(fileURLToPath(import.meta.url)), 'wireframes.mjs')).href);

const CLASSES = [
  ['portrait', '4:5', 4, 5],
  ['square', '1:1', 1, 1],
  ['tall', '9:16', 9, 16],
  ['wide', '16:9', 16, 9],
];
// Wireframe categories (wireframe.js): one quiet, distinguishable tone each.
const TONE = { M: '#3d6f8e', T: '#e8e2d4', N: '#c9963b', I: '#8a8f98', '.': 'none' };
const LABEL = { M: 'map / photo', T: 'headline', N: 'numbers', I: 'information', '.': '' };

const H = 150; // diagram height
const PAD = 28;
const COLW = 300;
const ROWH = H + 64;
const W = PAD * 2 + 220 + COLW * CLASSES.length;
const HT = PAD * 2 + 90 + ROWH * RECIPES.length;
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');

let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${HT}" viewBox="0 0 ${W} ${HT}">
<style>text{font-family:"IBM Plex Mono","DejaVu Sans Mono",Consolas,monospace;fill:#d8dde6}.t{font-size:22px;letter-spacing:4px}.h{font-size:15px;fill:#ffffff}.s{font-size:11px;fill:#8a93a3}.r{font-size:10px;fill:#0b0f16}</style>
<rect width="100%" height="100%" fill="#0b0f16"/>
<text class="t" x="${PAD}" y="${PAD + 18}">STUDIO LAYOUT RECIPES</text>
<text class="s" x="${PAD}" y="${PAD + 40}">Drawn from src/studio/composition/remix/recipes.js. Regions as recipes declare them; dashed: decor.</text>`;
let lx = PAD;
for (const k of ['M', 'T', 'N', 'I']) {
  svg += `<rect x="${lx}" y="${PAD + 54}" width="12" height="12" fill="${TONE[k]}"/><text class="s" x="${lx + 18}" y="${PAD + 64}">${k} ${LABEL[k]}</text>`;
  lx += 150;
}
CLASSES.forEach(([, lab], i) => (svg += `<text class="s" x="${PAD + 220 + i * COLW}" y="${PAD + 92}">${lab}</text>`));

RECIPES.forEach((rc, ri) => {
  const y0 = PAD + 104 + ri * ROWH;
  svg += `<text class="h" x="${PAD}" y="${y0 + 16}">${esc(rc.label)}</text><text class="s" x="${PAD}" y="${y0 + 34}">${esc(rc.id)} · ${esc(rc.group)}</text>`;
  const words = String(rc.purpose || '').split(' ');
  let line = '';
  let ly = y0 + 54;
  for (const w of words) {
    if ((line + ' ' + w).length > 30) {
      svg += `<text class="s" x="${PAD}" y="${ly}">${esc(line.trim())}</text>`;
      ly += 14;
      line = '';
    }
    line += ' ' + w;
  }
  if (line.trim()) svg += `<text class="s" x="${PAD}" y="${ly}">${esc(line.trim())}</text>`;
  CLASSES.forEach(([cls, , aw, ah], ci) => {
    const spec = rc.classes[cls];
    const dh = H;
    const dw = Math.min(COLW - 40, (H * aw) / ah);
    const sx = PAD + 220 + ci * COLW;
    svg += `<rect x="${sx}" y="${y0}" width="${dw}" height="${dh}" fill="#161c26" stroke="#2a3342"/>`;
    if (!spec) {
      svg += `<text class="s" x="${sx + 8}" y="${y0 + 20}">(borrows nearest)</text>`;
      return;
    }
    for (const d of spec.decor || []) {
      if (!Array.isArray(d.at)) continue;
      const [x, y, w, h] = d.at;
      svg += `<rect x="${sx + x * dw}" y="${y0 + y * dh}" width="${Math.max(1, w * dw)}" height="${Math.max(1, h * dh)}" fill="none" stroke="#56627a" stroke-dasharray="3 2"/>`;
    }
    for (const [name, reg] of Object.entries(spec.regions)) {
      const [x, y, w, h] = reg.at;
      const isHero = name === 'hero';
      const c = regionChar(name, reg, rc);
      svg += `<rect x="${sx + x * dw}" y="${y0 + y * dh}" width="${w * dw}" height="${h * dh}" fill="${TONE[c]}" fill-opacity="${isHero ? 0.55 : 0.85}" stroke="#0b0f16" stroke-width="1"/>`;
      if (w * dw > 34 && h * dh > 12) svg += `<text class="r" x="${sx + x * dw + 3}" y="${y0 + y * dh + 11}">${esc(name)}</text>`;
    }
  });
});
svg += '</svg>\n';

const out = process.argv[2];
if (!out) {
  console.error('usage: node recipe-atlas.mjs <out.svg>');
  process.exit(2);
}
writeFileSync(out, svg);
console.log(`${RECIPES.length} recipes x ${CLASSES.length} frame classes -> ${out}`);
