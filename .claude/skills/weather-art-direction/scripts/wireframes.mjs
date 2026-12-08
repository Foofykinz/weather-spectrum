// Are these wireframes structurally different, from each other and from Studio's recipes?
//
// Uses Studio's own wireframe vocabulary and threshold (src/studio/composition/remix/wireframe.js):
// a 10 x 10 grid, row-major, one character per cell:
//   M map or photo   T headline (kicker, title, second line)   N numbers (counts, cards, charts)
//   I other information (legend, facts, times, credits, brand)   . nothing
// Two layouts whose cells differ by less than DISTINCT (0.3) are the same composition dressed
// differently.
//
// Input JSON:
//   { "shape": "4x5" | "9x16" | "1x1" | "16x9",
//     "candidates": { "name": ["MMMMMMMMMM", ... 10 rows of 10], ... } }
// Usage (from the repository root):
//   node .claude/skills/weather-art-direction/scripts/wireframes.mjs <file.json> [--no-recipes]
// Prints each grid, the distance between every pair, groups that share a wireframe, and each
// candidate's nearest existing recipe (recipes rasterized from their regions: an approximation of
// wireframe(doc), which reads real element boxes). Exit code 1 when any pair is not distinct.
// Read-only: imports Studio's modules, changes nothing.

import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, resolve } from 'node:path';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');
const mod = (p) => import(pathToFileURL(resolve(ROOT, p)).href);
const { GRID, DISTINCT, wireDistance, wireGroups } = await mod('src/studio/composition/remix/wireframe.js');
const { RECIPES, frameClass } = await mod('src/studio/composition/remix/recipes.js');

const SIZES = { '4x5': [1080, 1350], '9x16': [1080, 1920], '1x1': [1080, 1080], '16x9': [1920, 1080] };
const HEAD = new Set(['kicker', 'title', 'subtitle']);
const NUM = new Set(['count', 'countLabel', 'card', 'chart', 'chartLabel']);
const PIC = new Set(['map', 'photo']);

// One region of a recipe -> a wireframe character.
export function regionChar(name, region, recipe) {
  const roles = region.roles || [];
  if (name === 'hero') {
    const lead = recipe.lead?.[0];
    return lead && !PIC.has(lead) ? (NUM.has(lead) ? 'N' : 'I') : 'M';
  }
  if (roles.some((x) => PIC.has(x))) return 'M';
  if (roles.some((x) => HEAD.has(x))) return 'T';
  if (roles.some((x) => NUM.has(x))) return 'N';
  return roles.length ? 'I' : '.';
}

export function recipeWireframe(recipe, shape) {
  const [w, h] = SIZES[shape];
  const spec = recipe.classes[frameClass(w, h)];
  if (!spec) return null;
  const regions = Object.entries(spec.regions).map(([n, r]) => ({ c: regionChar(n, r, recipe), at: r.at }));
  let out = '';
  for (let r = 0; r < GRID; r++)
    for (let c = 0; c < GRID; c++) {
      const x = (c + 0.5) / GRID;
      const y = (r + 0.5) / GRID;
      let cell = '.';
      for (const g of regions) if (x >= g.at[0] && x <= g.at[0] + g.at[2] && y >= g.at[1] && y <= g.at[1] + g.at[3]) cell = g.c;
      out += cell;
    }
  return out;
}

function readCandidates(file) {
  const j = JSON.parse(readFileSync(file, 'utf8'));
  if (!SIZES[j.shape]) throw new Error(`shape must be one of ${Object.keys(SIZES).join(', ')}`);
  const out = [];
  for (const [name, rows] of Object.entries(j.candidates || {})) {
    const s = Array.isArray(rows) ? rows.join('') : String(rows).replace(/\s+/g, '');
    if (s.length !== GRID * GRID) throw new Error(`${name}: ${s.length} cells, needs ${GRID * GRID}`);
    if (/[^MTNI.]/.test(s)) throw new Error(`${name}: only M T N I . are allowed`);
    out.push([name, s]);
  }
  if (out.length < 2) throw new Error('give at least two candidates');
  return { shape: j.shape, cands: out };
}

const show = (s) => Array.from({ length: GRID }, (_, r) => s.slice(r * GRID, r * GRID + GRID));

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const file = process.argv[2];
  if (!file) {
    console.error('usage: node wireframes.mjs <file.json> [--no-recipes]');
    process.exit(2);
  }
  const { shape, cands } = readCandidates(file);
  console.log(`Shape ${shape}; distinct means at least ${DISTINCT * 100}% of cells differ.\n`);
  const cols = cands.map(([n, s]) => ({ n, rows: show(s) }));
  console.log(cols.map((c) => c.n.slice(0, 12).padEnd(12)).join('  '));
  for (let r = 0; r < GRID; r++) console.log(cols.map((c) => c.rows[r].padEnd(12)).join('  '));
  console.log('\nPairs:');
  let bad = 0;
  for (let i = 0; i < cands.length; i++)
    for (let k = i + 1; k < cands.length; k++) {
      const d = wireDistance(cands[i][1], cands[k][1]);
      const ok = d >= DISTINCT;
      if (!ok) bad++;
      console.log(`  ${ok ? 'ok  ' : 'SAME'} ${cands[i][0]} / ${cands[k][0]}: ${(d * 100).toFixed(0)}% differ`);
    }
  const groups = wireGroups(cands);
  console.log(`\n${groups.length} structurally distinct of ${cands.length}: ${groups.map((g) => `[${g.ids.join(', ')}]`).join(' ')}`);
  if (!process.argv.includes('--no-recipes')) {
    console.log('\nNearest existing recipe (approximate, from recipe regions):');
    for (const [n, s] of cands) {
      let best = null;
      for (const rc of RECIPES) {
        const f = recipeWireframe(rc, shape);
        if (!f) continue;
        const d = wireDistance(s, f);
        if (!best || d < best.d) best = { id: rc.id, d };
      }
      const dup = best && best.d < DISTINCT;
      console.log(`  ${dup ? 'DUP ' : 'new '} ${n}: ${best.id} (${(best.d * 100).toFixed(0)}% differ)${dup ? ': already a Studio recipe; restyling it is not a new design' : ''}`);
    }
  }
  process.exit(bad ? 1 : 0);
}
