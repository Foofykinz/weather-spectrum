// A state's counties shaded by the data you choose (plan L5a: src/studio/stats/county.js, the
// statistics map's "Data" choice): inserted from the element library, framed on a state, switched
// between your own values (no network) and NWS tornado warnings for a past storm day (the IEM's
// archive, live), its parts (count banner, county table) following the map's data, the credit
// naming each source honestly, and the piece saved as an image.
// node scripts/e2e/state-map.mjs <scratch>   (dev server on 5199, or BASE)
import { launch } from './cdp.mjs';
import { rmSync, mkdirSync, readdirSync } from 'node:fs';

const OUT = process.argv[2] || 'tmp-e2e';
const BASE = process.env.BASE || 'http://127.0.0.1:5199';
const DL = `${OUT}/downloads-state-map`;
rmSync(DL, { recursive: true, force: true });
mkdirSync(DL, { recursive: true });
const profile = `${OUT}/profile-state-map`;
rmSync(profile, { recursive: true, force: true });
let pass = 0;
let fail = 0;
const ok = (name, cond, detail = '') => {
  if (cond) pass++;
  else fail++;
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${cond || !detail ? '' : ` (${detail})`}`);
};
const J = JSON.stringify;
const b = await launch({ profile, port: 9463, width: 1500, height: 1000 });
const clickText = (sel, text) => b.eval(`(() => { const el = [...document.querySelectorAll(${J(sel)})].find(x => x.textContent.trim().startsWith(${J(text)})); if (!el) return false; el.click(); return true; })()`);
const setSelect = (label, value) => b.eval(`(() => { const s = document.querySelector('select[aria-label=${J(label)}]'); if (!s) return false; Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, ${J(value)}); s.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
const setInput = (label, value) => b.eval(`(() => { const s = document.querySelector('input[aria-label=${J(label)}]'); if (!s) return false; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(s, ${J(value)}); s.dispatchEvent(new Event('input', { bubbles: true })); s.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
const addPiece = (part) => b.eval(`(() => { const x = [...document.querySelectorAll('button')].find(x => x.title.startsWith('Add: ') && x.title.includes(${J(part)})); if (!x || x.disabled) return false; x.click(); return true; })()`);
const els = () => b.eval(`__studio.comp().elements`);
const statOf = (id) => b.eval(`__studio.statOf(${J(id)})`);
const settled = async (id, ms = 90000) => {
  const t0 = Date.now();
  for (;;) {
    const s = await statOf(id);
    if (s && s.status !== 'loading') return s;
    if (Date.now() - t0 > ms) return s;
    await b.sleep(400);
  }
};
const files = () => readdirSync(DL).filter((f) => !f.endsWith('.crdownload'));
try {
  await b.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: process.platform === 'win32' ? DL.replace(/\//g, '\\') : DL });
  await b.goto(`${BASE}/studio`);
  await b.waitFor(`!!window.__studio?.compEditor`, 60000);
  await clickText('[role=tab]', 'Graphics');
  await b.sleep(800);
  await b.eval(`[...document.querySelectorAll('nav button')].find(x => x.querySelector('span')?.textContent === 'Blank statistics graphic').click()`);
  await b.waitFor(`!!window.__studio?.video?.draw`, 30000).catch(() => {});
  await b.sleep(800);
  await clickText('[role=tab]', 'Elements');
  await b.sleep(800);
  ok("a map's parts wait for a map", await b.eval(`[...document.querySelectorAll('button')].find(x => /county table/.test(x.title))?.disabled === true`));
  ok('"A state, county by county" inserts', await addPiece('A state, county by county'));
  await b.sleep(800);
  const map = (await els()).find((e) => e.type === 'statmap');
  ok('it is a county map framed on one state', map?.smap?.level === 'county' && map.data.q.states?.length === 1, J(map?.data?.q));
  ok('with its legend bound to it', (await els()).some((e) => e.type === 'legend' && e.source?.map === map.id));
  await b.eval(`__studio.compEditor.actions.select([${J(map.id)}])`);
  await b.sleep(500);
  let s = await settled(map.id);
  ok('by default it reads the storm records (no network)', s.status === 'ready' && !s.source && s.rows.length === 77, J({ ...s, rows: s.rows.length }));

  // ---------- Your own values: a category, pending, and not set.
  ok('the Data choice is there', await setSelect('Data', 'own'));
  await b.sleep(800);
  await b.waitFor(`[...document.querySelectorAll('select[aria-label=County] option')].length > 70`, 30000).catch(() => {});
  ok("the counties of the state are listed to set", (await b.eval(`document.querySelectorAll('select[aria-label=County] option').length`)) === 78);
  await setSelect('County', 'OK099');
  await b.sleep(150);
  await setSelect('Its value', '2');
  await b.sleep(150);
  await setSelect('County', 'OK019');
  await b.sleep(150);
  await setSelect('Its value', 'pending');
  await b.sleep(400);
  s = await settled(map.id);
  const st = (key) => s.rows.find((r) => r[0] === key);
  ok('a county set has its category', st('OK099')?.[1] === 'ok' && st('OK099')?.[2] === 'Category 3', J(st('OK099')));
  ok('a county marked pending is pending', st('OK019')?.[1] === 'pending', J(st('OK019')));
  ok('the rest are not set (not zero)', st('OK001')?.[1] === 'nodata', J(st('OK001')));
  let credit = await b.eval(`__studio.creditWords?.() || ''`);
  ok('the credit says the values are yours, not an official product', /Values set by you, not an official product/.test(credit), credit);
  // ---------- Its parts follow the map.
  ok("a map's count banner inserts", await addPiece('count banner'));
  await b.sleep(400);
  ok("a map's county table inserts", await addPiece('county table'));
  await b.sleep(400);
  const parts = (await els()).filter((e) => e.data?.from === map.id);
  ok('both are bound to the map', parts.length === 2, J(parts.map((p) => p.name)));
  const banner = parts.find((p) => p.card?.kind === 'tally');
  ok('the banner shows the map\'s data', (await settled(banner.id)).source === 'own');

  // ---------- NWS tornado warnings for a past storm day (the IEM's archive).
  await b.eval(`__studio.compEditor.actions.select([${J(map.id)}])`);
  await b.sleep(400);
  ok('switch to NWS warnings', await setSelect('Data', 'warnings'));
  await b.sleep(400);
  await setInput('From', '2024-04-27');
  await b.sleep(200);
  await setInput('To', '2024-04-28');
  s = await settled(map.id);
  ok('the warnings load', s.status === 'ready' && s.source === 'warnings', J({ status: s.status, why: s.why }));
  ok('every county has a value or a real zero', s.rows.length === 77 && s.rows.every((r) => r[1] === 'ok' || r[1] === 'zero'));
  ok('Murray County was warned (Sulphur tornado, Apr 27-28, 2024)', Number(s.rows.find((r) => r[0] === 'OK099')?.[2]) > 0, J(s.rows.find((r) => r[0] === 'OK099')));
  ok('Cimarron County had none: zero', s.rows.find((r) => r[0] === 'OK025')?.[1] === 'zero');
  const b2 = await settled(banner.id);
  ok('the banner followed the map to the warnings', b2.source === 'warnings' && b2.total === s.total, J({ b2: b2.total, s: s.total }));
  credit = await b.eval(`__studio.creditWords?.() || ''`);
  ok('the credit names the NWS warnings and where they were read', /NWS warnings and watches \(VTEC\) via Iowa Environmental Mesonet \(read /.test(credit), credit);
  // ---------- Saved.
  await b.waitFor(`[...document.querySelectorAll('button')].some(x => x.textContent.trim() === 'Save image' && !x.disabled)`, 20000).catch(() => {});
  await clickText('button', 'Save image');
  for (let i = 0; i < 80 && !files().some((f) => f.endsWith('.png')); i++) await b.sleep(250);
  ok('the piece saves as an image', files().some((f) => f.endsWith('.png')), (await b.eval(`document.body.innerText.match(/Not saved:[^\\n]*/)?.[0] || ''`)) || files().join(', '));
  // ---------- A part whose map is gone says so.
  await b.eval(`__studio.compEditor.actions.select([${J(map.id)}]); __studio.compEditor.actions.remove()`);
  await b.sleep(400);
  const gone = await statOf(banner.id);
  ok("a part whose map was removed says so (not blank)", gone?.status === 'unavailable' && /map it was made for is gone/.test(gone.why || ''), J(gone));
} catch (e) {
  ok('ran without error', false, e?.message || String(e));
} finally {
  await b.close();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
