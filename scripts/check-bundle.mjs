// Bundle size budget (CI): after `npm run build`, every JavaScript chunk in dist/assets is held to
// its budget in scripts/bundle-budget.json (minified bytes). A chunk the budget doesn't name may be
// up to `otherMax` (a new large chunk is a decision, not an accident), and all JavaScript together
// up to `totalMax`. Raising a budget is a reviewed change to the JSON file, with the reason.
//
//   node scripts/check-bundle.mjs [distDir]
import { readdirSync, statSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const dir = join(process.argv[2] || 'dist', 'assets');
const budget = JSON.parse(readFileSync(new URL('./bundle-budget.json', import.meta.url), 'utf8'));
// (Vite 4 names chunks name-<8 hex>.js; Vite 8 (Rolldown) name-<8 base64url, - and _ included>.js.)
const nameOf = (file) => file.replace(/-[A-Za-z0-9_-]{8}\.js$/, '');
const sizes = new Map();
for (const f of readdirSync(dir).filter((x) => x.endsWith('.js'))) {
  const n = nameOf(f);
  sizes.set(n, (sizes.get(n) || 0) + statSync(join(dir, f)).size);
}
const kb = (b) => `${(b / 1000).toFixed(1)} KB`;
const fails = [];
let total = 0;
for (const [n, b] of [...sizes].sort((a, b) => b[1] - a[1])) {
  total += b;
  const max = budget.chunks[n] ?? budget.otherMax;
  const over = b > max;
  if (over) fails.push(`${n}: ${kb(b)} over its budget of ${kb(max)}${budget.chunks[n] == null ? ' (a chunk the budget does not name)' : ''}`);
  if (budget.chunks[n] != null || over) console.log(`${over ? 'FAIL' : 'ok  '} ${n.padEnd(22)} ${kb(b).padStart(10)}  of ${kb(max)}`);
}
for (const n of Object.keys(budget.chunks)) if (!sizes.has(n)) console.log(`note ${n}: in the budget but not built (renamed or removed?)`);
if (total > budget.totalMax) fails.push(`all JavaScript: ${kb(total)} over ${kb(budget.totalMax)}`);
console.log(`\nAll JavaScript: ${kb(total)} of ${kb(budget.totalMax)} (${sizes.size} chunks).`);
for (const f of fails) console.log(`FAIL ${f}`);
console.log(`\n${fails.length ? 0 : 1} passed, ${fails.length} failed`);
process.exit(fails.length ? 1 : 0);
