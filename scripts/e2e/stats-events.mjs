// Storm records on map panels in Studio: tornado tracks, hail and wind
// reports, their key and credit, the checks before saving, undo, and saving.
// node scripts/e2e/stats-events.mjs <out dir>   (dev server on 5199)
import { launch } from './cdp.mjs';
import { mkdirSync, rmSync, writeFileSync, readdirSync } from 'node:fs';

const OUT = process.argv[2];
if (!OUT) throw new Error('Usage: node scripts/e2e/stats-events.mjs <out dir>');
const BASE = process.env.BASE || 'http://127.0.0.1:5199';
mkdirSync(OUT, { recursive: true });
const DL = `${OUT}/downloads-events`;
rmSync(DL, { recursive: true, force: true });
mkdirSync(DL, { recursive: true });
const results = [];
const ok = (name, cond, detail = '') => results.push(`${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ` (${detail})` : ''}`);
const profile = `${OUT}/profile-stats-events`;
rmSync(profile, { recursive: true, force: true });
const b = await launch({ profile, port: 9445 });
const clickText = (sel, text) => b.eval(`(() => { const el = [...document.querySelectorAll(${JSON.stringify(sel)})].find(x => x.textContent.trim().startsWith(${JSON.stringify(text)})); if (!el) throw new Error('no ' + ${JSON.stringify(text)}); el.click(); return true; })()`);
const setSelect = (label, value, nth = 0) => b.eval(`(() => { const s = document.querySelectorAll('select[aria-label=${JSON.stringify(label)}]')[${nth}]; if (!s) throw new Error('no select ' + ${JSON.stringify(label)}); const set = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set; set.call(s, ${JSON.stringify(value)}); s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
const setInput = (label, value, nth = 0) => b.eval(`(() => { const s = document.querySelectorAll('input[aria-label=${JSON.stringify(label)}]')[${nth}]; const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(s, ${JSON.stringify(value)}); s.dispatchEvent(new Event('input', { bubbles: true })); s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
const issues = () => b.eval(`document.querySelector('[aria-label="Before saving"]')?.innerText || ''`);
const els = () => b.eval(`__studio.comp().elements`);
const mapEl = async () => (await els()).find((e) => e.type === 'map');
const status = () => b.eval(`[...document.querySelectorAll('[aria-label="Storm records on this map"] [role=status]')].map(x => x.textContent)`);
const shot = async (name) => {
  const url = await b.eval(`(() => { __studio.drawAt(0, true); return document.querySelector('[aria-label=Preview] canvas').toDataURL('image/png'); })()`);
  writeFileSync(`${OUT}/${name}.png`, Buffer.from(url.split(',')[1], 'base64'));
};
// Distinct colors inside the map panel (records drawn over it add the ramp's colors).
const colorsInMap = () =>
  b.eval(`(() => { __studio.drawAt(0, true); const c = document.querySelector('[aria-label=Preview] canvas'); const m = __studio.comp().elements.find(e => e.type === 'map'); const sx = c.width / __studio.comp().canvas.w; const d = c.getContext('2d').getImageData(m.box.x * sx, m.box.y * sx, m.box.w * sx, m.box.h * sx).data; const seen = new Set(); for (let i = 0; i < d.length; i += 4 * 5) seen.add(d[i] >> 4 << 8 | d[i + 1] >> 4 << 4 | d[i + 2] >> 4); return seen.size; })()`);
const waitStatus = () => b.waitFor(`[...document.querySelectorAll('[aria-label="Storm records on this map"] [role=status]')].every(x => !/Loading/.test(x.textContent))`, 30000).catch(() => {});
const files = () => readdirSync(DL).filter((f) => !f.endsWith('.crdownload'));

try {
  await b.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: (process.platform === 'win32' ? DL.replace(/\//g, '\\') : DL) });
  await b.goto(`${BASE}/studio`);
  await b.waitFor(`!!window.__studio?.compEditor`);
  await clickText('[role=tab]', 'Graphics');
  await b.waitFor(`[...document.querySelectorAll('nav h2')].some(x => x.textContent === 'Statistics')`, 10000).catch(() => {});
  await b.eval(`[...document.querySelectorAll('nav button')].find(x => x.querySelector('span')?.textContent === 'Blank statistics graphic').click()`);
  await b.waitFor(`!!window.__studio?.video?.draw`, 30000).catch(() => {});
  await b.sleep(500);
  await clickText('[role=tab]', 'Elements');
  await b.waitFor(`[...document.querySelectorAll('button')].some(x => x.title === 'Add: Map')`, 10000).catch(() => {});
  await b.eval(`[...document.querySelectorAll('button')].find(x => x.title === 'Add: Map').click()`);
  await b.sleep(800);
  const m0 = await mapEl();
  ok('a map panel to work on', !!m0);
  await b.eval(`__studio.compEditor.actions.select([${JSON.stringify(m0.id)}])`);
  await b.sleep(400);
  ok('the inspector offers storm records', await b.eval(`!!document.querySelector('select[aria-label="Add storm records"]')`));
  await b.sleep(2500); // the map's outlines
  const before = await colorsInMap();

  // ---------- Tornado tracks for the April 2011 outbreak.
  await setSelect('Add storm records', 'tornado');
  await b.sleep(300);
  let m = await mapEl();
  ok('adds a layer of tornado tracks for the latest year', m.map.layers.length === 1 && m.map.layers[0].events?.hazard === 'tornado' && m.map.layers[0].events.from === '2025-01-01', JSON.stringify(m.map.layers));
  await setInput('Records from', '2011-04-25');
  await b.sleep(200);
  await setInput('Records to', '2011-04-28');
  await b.sleep(200);
  await waitStatus();
  let st = await status();
  ok('says what it shows: how many, and that tracks are straight lines, not surveyed paths', /tornadoes, by (\(E\))?E?F rating/.test(st[0]) && /not surveyed paths/.test(st[0]), st[0]);
  const after = await colorsInMap();
  ok('the tracks are drawn on the map', after > before + 6, `${before} -> ${after}`);
  await shot('events-tornado-2011');
  const credit = await b.eval(`__studio.creditWords?.() || ''`);
  const words = await b.eval(`(() => { const c = __studio.comp().elements.find(e => e.type === 'credit' && e.source?.map); return c ? __studio.creditWords?.(c.id) ?? null : null; })()`);
  ok("the map's credit says how the tracks are drawn and names the records", /straight lines/.test(String(words || credit)) && /Storm Prediction Center/.test(String(words || credit)), String(words || credit).slice(0, 260));
  ok('nothing to fix before saving', !(await issues()), (await issues()).slice(0, 200));

  // ---------- Narrower: Alabama, EF3 or stronger.
  const n1 = Number(/^([\d,]+)/.exec(st[0])?.[1].replace(/,/g, ''));
  await setSelect('Records in', 'AL');
  await b.sleep(200);
  await setSelect('Smallest shown', '3');
  await waitStatus();
  await b.sleep(900); // undo steps: changes within 0.6 s without a click are one step
  st = await status();
  const n2 = Number(/^([\d,]+)/.exec(st[0])?.[1].replace(/,/g, ''));
  ok('a state and a minimum rating narrow it', n2 > 0 && n2 < n1, `${n1} -> ${n2}`);

  // ---------- Settings that can't be drawn say why, and hold the save.
  await setInput('Records from', '1980-01-01');
  await waitStatus();
  await b.sleep(900);
  st = await status();
  ok('too many years at once: says so', /up to 30 years/.test(st[0]), st[0]);
  ok('...and it is listed before saving (said, not blocking: 2026-12-08)', /storm records can't be shown/.test(await issues()), (await issues()).slice(0, 200));
  await b.eval(`__studio.undo()`);
  await b.sleep(400);
  await waitStatus();
  const mu = await mapEl();
  ok('undo brings the last good dates back', mu.map.layers[0]?.events.from === '2011-04-25' && !(await issues()), JSON.stringify(mu.map.layers));

  // ---------- Hail reports on top, then removed.
  await b.eval(`__studio.compEditor.actions.select([${JSON.stringify(m0.id)}])`);
  await b.sleep(400);
  await setSelect('Add storm records', 'hail');
  await b.sleep(200);
  await waitStatus();
  st = await status();
  ok('hail: one dot per report, counted', /hail reports?, by size/.test(st[1]) && /one storm can have many/i.test(st[1]), st[1]);
  m = await mapEl();
  ok('two layers on the map', m.map.layers.length === 2);
  await shot('events-hail-2025');
  await b.eval(`[...document.querySelectorAll('[aria-label="Storm records on this map"] button')].filter(x => x.textContent.trim() === 'Remove')[1].click()`);
  await b.sleep(300);
  ok('removing one keeps the other', (await mapEl()).map.layers.length === 1 && (await mapEl()).map.layers[0].events.hazard === 'tornado');

  // ---------- Saving: the records are in the picture.
  await b.waitFor(`[...document.querySelectorAll('button')].some(x => x.textContent.trim() === 'Save image' && !x.disabled)`, 10000).catch(() => {});
  await clickText('button', 'Save image');
  for (let i = 0; i < 60 && !files().some((f) => f.endsWith('.png')); i++) await b.sleep(250);
  ok('saves an image', files().some((f) => f.endsWith('.png')), files().join(', '));
  // ---------- Leaving the statistics template: its layout goes, the map you added stays.
  const mine = new Set((await els()).filter((e) => e.type === 'map' || (e.type === 'credit' && e.source?.map)).map((e) => e.id));
  await clickText('[role=tab]', 'Templates');
  await b.sleep(300);
  await b.eval(`[...document.querySelectorAll('nav button')].find(x => x.querySelector('span')?.textContent === 'Satellite').click()`);
  await b.sleep(1500);
  const left = await els();
  ok("another template: the statistics layout goes with its template, your map stays", left.filter((e) => e.type !== 'template').every((e) => mine.has(e.id)) && [...mine].every((id) => left.some((e) => e.id === id)) && left.find((e) => e.type === 'template')?.hidden === false, left.map((e) => e.type).join(', '));
  await b.eval(`__studio.undo()`);
  await b.sleep(800);
  ok('undo brings the statistics layout back', (await els()).some((e) => e.statRole), (await els()).map((e) => e.type).join(', '));
} catch (err) {
  ok('ran without errors', false, err.message);
} finally {
  console.log(results.join('\n'));
  if (b.errors?.length) console.log('page errors', b.errors.filter((e) => !/OneSignal/.test(e)).slice(0, 5));
  console.log(`${results.filter((r) => r.startsWith('PASS')).length} passed, ${results.filter((r) => r.startsWith('FAIL')).length} failed`);
  await b.close();
}
