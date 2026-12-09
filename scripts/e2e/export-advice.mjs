// What saving says could mislead (plan L7: composition/advice.js, the save panel's "Check before
// sharing"): sample words left in, a statistics map with no key, a piece that doesn't say when.
// Each said while it's true, gone once fixed, its line selecting the element, and never a block:
// the piece saves as an image with every warning showing.
// node scripts/e2e/export-advice.mjs <scratch>   (dev server on 5199, or BASE)
import { launch } from './cdp.mjs';
import { rmSync, mkdirSync, readdirSync } from 'node:fs';

const OUT = process.argv[2] || 'tmp-e2e';
const BASE = process.env.BASE || 'http://127.0.0.1:5199';
const DL = `${OUT}/downloads-export-advice`;
rmSync(DL, { recursive: true, force: true });
mkdirSync(DL, { recursive: true });
const profile = `${OUT}/profile-export-advice`;
rmSync(profile, { recursive: true, force: true });
let pass = 0;
let fail = 0;
const ok = (name, cond, detail = '') => {
  if (cond) pass++;
  else fail++;
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${cond || !detail ? '' : ` (${detail})`}`);
};
const J = JSON.stringify;
const b = await launch({ profile, port: 9470, width: 1500, height: 1000 });
const crashes = () => b.errors.filter((e) => /TypeError|ReferenceError|SyntaxError|RangeError/.test(String(e)));
const files = () => readdirSync(DL).filter((f) => !f.endsWith('.crdownload'));
const A = (call) => b.eval(`__studio.compEditor.actions.${call}`);
const els = () => b.eval(`__studio.comp().elements`);
const advice = async () => {
  await b.sleep(400);
  return b.eval(`[...document.querySelectorAll('[data-advice]')].map((x) => ({ kind: x.dataset.advice, text: x.textContent.trim() }))`);
};
const kinds = async () => (await advice()).map((a) => a.kind).sort().join(',');
const clickText = (sel, text) => b.eval(`(() => { const el = [...document.querySelectorAll(${J(sel)})].find(x => x.textContent.trim().startsWith(${J(text)})); if (!el) return false; el.click(); return true; })()`);
const saveReady = () => b.waitFor(`[...document.querySelectorAll('button')].some(x => x.textContent.trim() === 'Save image' && !x.disabled)`, 60000);

try {
  await b.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: process.platform === 'win32' ? DL.replace(/\//g, '\\') : DL });
  await b.goto(`${BASE}/studio?template=sBlank`);
  await b.waitFor(`!!window.__studio?.comp && __studio.comp().elements.some(e => e.statRole === 'title')`, 60000);
  await saveReady();
  // ---------- Sample words.
  let a = await advice();
  ok('a blank statistics graphic: its three sample lines are said', a.filter((x) => x.kind === 'placeholder').length === 3 && a.some((x) => /"Your headline" is sample wording/.test(x.text)), J(a));
  ok('nothing else (no weather on it yet, so no time or key)', (await kinds()) === 'placeholder,placeholder,placeholder', await kinds());
  ok('the panel says saving still works', await b.eval(`document.querySelector('[aria-label="Check before sharing"]')?.textContent.includes('Saving still works')`));
  // ---------- Never a block.
  await clickText('button', 'Save image');
  for (let i = 0; i < 80 && !files().some((f) => f.endsWith('.png')); i++) await b.sleep(250);
  ok('saves with the warnings showing (never a block)', files().some((f) => f.endsWith('.png')), (await b.eval(`document.body.innerText.match(/Not saved:[^\\n]*/)?.[0] || ''`)) || files().join(', '));
  // ---------- Fixed: gone.
  const header = (await els()).filter((e) => ['kicker', 'title', 'sub'].includes(e.statRole));
  const words = { kicker: 'Oklahoma', title: 'Where the warnings were', sub: 'Tornado warnings by county' };
  for (const e of header) await A(`update(${J(e.id)}, { text: ${J(words[e.statRole])} })`);
  ok('real words in their place: the sample warnings go', (await kinds()) === '', await kinds());
  // ---------- An element's own sample: the number badge's "42".
  await clickText('[role=tab]', 'Elements');
  await b.sleep(500);
  await b.eval(`[...document.querySelectorAll('button')].find(x => x.title === 'Add: Number badge').click()`);
  await b.sleep(500);
  a = await advice();
  ok("the number badge's sample number is said (a plausible fake value)", a.some((x) => x.kind === 'placeholder' && /"42"/.test(x.text)), J(a));
  const badge = (await els()).find((e) => e.text === '42');
  await A(`update(${J(badge.id)}, { text: '17' })`);
  ok('typed over: gone', !(await advice()).some((x) => /"42"/.test(x.text)));
  await A(`remove([${J(badge.id)}])`).catch(() => {});
  for (const e of (await els()).filter((x) => x.parent && !['template'].includes(x.type) && x.placeholder != null)) await A(`remove([${J(e.id)}])`).catch(() => {});
  // ---------- A statistics map: its key and its time.
  await b.eval(`[...document.querySelectorAll('button')].find(x => x.title === 'Add: A state, county by county').click()`);
  await b.sleep(800);
  const map = (await els()).find((e) => e.type === 'statmap');
  const legend = (await els()).find((e) => e.type === 'legend' && e.source?.map === map.id);
  ok('the county map arrives with its key and its period: nothing to say', !(await advice()).some((x) => x.kind === 'legend' || x.kind === 'time'), J(await advice()));
  await A(`select([${J(legend.id)}])`);
  await A(`remove()`);
  a = await advice();
  ok('its key removed: said', a.some((x) => x.kind === 'legend'), J(a));
  await A(`clear()`);
  await b.eval(`document.querySelector('[data-advice="legend"] button').click()`);
  await b.sleep(300);
  ok("the warning's line selects the map", J(await b.eval(`__studio.compEditor.state.sel`)) === J([map.id]));
  await A(`update(${J(map.id)}, { note: 'off' })`);
  a = await advice();
  ok("the map's period line turned off, nothing else dated: said", a.some((x) => x.kind === 'time'), J(a));
  const kicker = header.find((e) => e.statRole === 'kicker');
  await A(`update(${J(kicker.id)}, { text: 'Oklahoma · April 27-28, 2024' })`);
  ok('a date in the words: the time warning goes', !(await advice()).some((x) => x.kind === 'time'), J(await advice()));
  ok('no script errors', crashes().length === 0, crashes().slice(0, 3).join(' | '));
} catch (e) {
  ok('ran without error', false, e?.message || String(e));
} finally {
  await b.close();
}
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
