// Statistics in Studio (docs/studio-stats-plan.md, milestone 3): added from
// the element library, drawn from the real records, explained in the
// inspector, credited, kept ("pinned") with their data version, required
// legends, presets over the piece, every shape, saved and reopened, and
// nothing saved while a statistic is loading or unavailable.
// node scripts/e2e/stats-studio.mjs <scratch>   (dev server on 5199)
import { launch } from './cdp.mjs';
import { rmSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';

const OUT = process.argv[2];
const BASE = process.env.BASE || 'http://127.0.0.1:5199';
const DL = `${OUT}/downloads-stats`;
rmSync(DL, { recursive: true, force: true });
mkdirSync(DL, { recursive: true });
const results = [];
const ok = (name, cond, detail = '') => results.push(`${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ` (${detail})` : ''}`);
const profile = `${OUT}/profile-stats-studio`;
rmSync(profile, { recursive: true, force: true });
const b = await launch({ profile, port: 9441 });
const clickText = (sel, text) => b.eval(`(() => { const el = [...document.querySelectorAll(${JSON.stringify(sel)})].find(x => x.textContent.trim().startsWith(${JSON.stringify(text)})); if (!el) throw new Error('no ' + ${JSON.stringify(text)}); el.click(); return true; })()`);
const setSelect = (label, value) => b.eval(`(() => { const s = document.querySelector('select[aria-label=${JSON.stringify(label)}]'); if (!s) throw new Error('no select ' + ${JSON.stringify(label)}); const set = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set; set.call(s, ${JSON.stringify(value)}); s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
const issues = () => b.eval(`document.querySelector('[aria-label="Before saving"]')?.innerText || ''`);
const els = () => b.eval(`__studio.comp().elements`);
const shot = async (name) => {
  const url = await b.eval(`(() => { __studio.drawAt(0, true); return document.querySelector('[aria-label=Preview] canvas').toDataURL('image/png'); })()`);
  writeFileSync(`${OUT}/${name}.png`, Buffer.from(url.split(',')[1], 'base64'));
  return url.length;
};
const files = () => readdirSync(DL).filter((f) => !f.endsWith('.crdownload'));
const clearDl = () => files().forEach((f) => rmSync(`${DL}/${f}`));
const ready = (ms = 40000) => b.waitFor(`!/still loading/.test(document.querySelector('[aria-label="Before saving"]')?.innerText || '')`, ms).catch(() => {});
const saveImage = async () => {
  clearDl();
  await b.waitFor(`[...document.querySelectorAll('button')].some(x => x.textContent.trim() === 'Save image' && !x.disabled)`, 10000).catch(() => {});
  await clickText('button', 'Save image');
  for (let i = 0; i < 60 && !files().some((f) => f.endsWith('.png')); i++) await b.sleep(250);
  return files().find((f) => f.endsWith('.png')) || null;
};

try {
  await b.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: (process.platform === 'win32' ? DL.replace(/\//g, '\\') : DL) });
  await b.goto(`${BASE}/studio`);
  await b.waitFor(`!!window.__studio?.compEditor`);
  // A statistics graphic to work on (the blank one: nothing live to load).
  await clickText('[role=tab]', 'Graphics');
  await b.waitFor(`[...document.querySelectorAll('nav h2')].some(x => x.textContent === 'Statistics')`, 10000).catch(() => {});
  ok('Graphics has a Statistics group of ten templates', await b.eval(`(() => { const h = [...document.querySelectorAll('nav h2')].find(x => x.textContent === 'Statistics'); return h ? h.parentElement.querySelectorAll('button').length : 0; })()`) === 10);
  await b.eval(`[...document.querySelectorAll('nav button')].find(x => x.querySelector('span')?.textContent === 'Blank statistics graphic').click()`);
  await b.waitFor(`!!window.__studio?.video?.draw`, 30000).catch(() => {});
  await b.sleep(500);
  const blank = await els();
  ok('the blank statistics graphic: a headline, a second line, a kicker and your name, the template layer hidden', blank.filter((e) => e.type === 'text').length === 4 && blank.find((e) => e.type === 'template')?.hidden === true, blank.map((e) => e.type).join(', '));
  // (Its words, to make room for a map.)
  await b.eval(`__studio.compEditor.actions.select(__studio.comp().elements.filter(e => e.type === 'text' && e.statRole !== 'brand' && e.statRole).map(e => e.id)); __studio.compEditor.actions.remove()`);
  await b.sleep(300);
  // ---------- The library's statistics pieces, drawn from the records.
  await clickText('[role=tab]', 'Elements');
  await b.waitFor(`[...document.querySelectorAll('h3')].some(x => x.textContent === 'Statistics')`, 10000).catch(() => {});
  // (Counted under the group's heading, by their pictures: since L5 each tile has its own wrapper, for its
  // Replace button, and since L5a a map's three parts wait, titled with why, until a map is added.)
  const n0 = await b.eval(`(() => { const h = [...document.querySelectorAll('h3')].find(x => x.textContent === 'Statistics'); return h ? h.parentElement.querySelectorAll('button canvas').length : 0; })()`);
  ok('the element library has a Statistics group of eighteen pieces (fourteen, and since L5a a state county by county with its three parts)', n0 === 18, String(n0));
  await b.sleep(6000);
  const thumbs = await b.eval(`[...document.querySelectorAll('button')].filter(x => x.title === 'Add: Map by state' || x.title === 'Add: Column chart').map(x => { const c = x.querySelector('canvas'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; const seen = new Set(); for (let i = 0; i < d.length; i += 4 * 7) seen.add(d[i] >> 4 << 8 | d[i + 1] >> 4 << 4 | d[i + 2] >> 4); return seen.size; })`);
  ok('their pictures are drawn from the records (many colors, not an empty box)', thumbs.length === 2 && thumbs.every((n) => n > 12), JSON.stringify(thumbs));

  // ---------- A map by state: the map, its required legend and the Data sources credit.
  await b.eval(`[...document.querySelectorAll('button')].find(x => x.title === 'Add: Map by state').click()`);
  await b.sleep(400);
  let list = await els();
  const map = list.find((e) => e.type === 'statmap');
  const legend = list.find((e) => e.type === 'legend' && e.source?.stat);
  const credit = list.find((e) => e.type === 'credit' && e.source?.data);
  ok('adds a statistics map, its legend and the Data sources credit', !!map && legend?.source.map === map?.id && !!credit, list.map((e) => e.type).join(', '));
  await ready();
  ok('once loaded, nothing to fix before saving', !(await issues()), (await issues()).slice(0, 200));
  // Its look over the whole piece, background too.
  await b.eval(`__studio.compEditor.actions.select(['${map.id}'])`);
  await b.sleep(400);
  const insp = await b.eval(`document.querySelector('[aria-label="Statistics map properties"]')?.innerText || ''`);
  ok('the inspector says what it is and where it comes from', /Highest EF rating/.test(insp) && /Storm Prediction Center/.test(insp) && /individual records|monthly summaries/.test(insp), insp.match(/Highest[^\n]*/)?.[0]);
  await clickText('button', 'Method and limits');
  await b.sleep(200);
  ok('with the method and the limits', /counts in each state it touched/.test(await b.eval(`document.querySelector('[aria-label="Statistics map properties"]').innerText`)));
  await setSelect('Design preset', 'editorial');
  await b.sleep(200);
  await clickText('button', 'Use on the whole piece');
  await b.sleep(600);
  list = await els();
  const bg = await b.eval(`__studio.comp().canvas.background`);
  ok('a design preset goes over the whole piece, background too', list.find((e) => e.id === map.id).style.theme === 'editorial' && list.find((e) => e.id === legend.id).style.mode === 'light' && bg.color === '#f5efe4', JSON.stringify(bg));
  await b.eval(`__studio.compEditor.actions.select([])`);
  await b.sleep(300);
  await shot('stats-studio-map-editorial');
  const file = await saveImage();
  ok('the piece saves as an image', !!file, file || (await b.eval(`document.body.innerText.match(/Not saved:[^\\n]*/)?.[0] || ''`)));

  // ---------- The credit names the records (and later, kept values with their version).
  // The credit's words, as drawn (the renderer's text resource, through a test hook).
  const creditWords = await b.eval(`window.__studio.creditWords?.() || ''`);
  ok('the Data sources credit names the records and their status', /Storm Prediction Center Severe Weather Database \(final, updated \d{4}-\d{2}-\d{2}\)/.test(creditWords), creditWords);

  // ---------- The statistic changes in the inspector: hail, largest.
  await b.eval(`__studio.compEditor.actions.select(['${map.id}'])`);
  await b.sleep(300);
  await b.eval(`[...document.querySelectorAll('[aria-label="Of"] button')].find(x => x.textContent === 'Hail').click()`);
  await b.sleep(300);
  await setSelect('Measure', 'max');
  await ready();
  await b.sleep(500);
  const q1 = (await els()).find((e) => e.id === map.id).data.q;
  ok('choosing Hail and Strongest or largest changes the query', q1.hazard === 'hail' && q1.measure === 'max', JSON.stringify(q1));
  await b.eval(`__studio.compEditor.actions.select([])`);
  await b.sleep(300);
  await shot('stats-studio-map-hail');

  // ---------- Kept values: their data version in the credit; the records needn't load again.
  await b.eval(`__studio.compEditor.actions.select(['${map.id}'])`);
  await b.sleep(300);
  await b.eval(`[...document.querySelectorAll('[aria-label="Values"] button')].find(x => x.textContent === 'Keep these').click()`);
  await b.sleep(500);
  const pinned = (await els()).find((e) => e.id === map.id).data;
  ok('Keep these keeps the values with the data version', pinned.mode === 'pinned' && /^spc-/.test(pinned.pinned.version) && pinned.pinned.result.rows.length > 40, `${pinned.mode} ${pinned.pinned?.version}`);
  ok('and the credit says so', /values kept \d{4}-\d{2}-\d{2}, data version spc-/.test(await b.eval(`window.__studio.creditWords?.() || ''`)));
  ok('controls are locked while kept', await b.eval(`document.querySelector('select[aria-label="Measure"]').disabled`));
  await b.eval(`__studio.undo()`);
  await b.sleep(400);
  ok('undo goes back to live', (await els()).find((e) => e.id === map.id).data.mode === 'live');
  await b.eval(`__studio.redo()`);
  await b.sleep(400);
  ok('redo keeps them again', (await els()).find((e) => e.id === map.id).data.mode === 'pinned');

  // ---------- The legend is yours to delete (owner, 2026-12-08); a copy of the map brings its own; deleting a map takes its legend.
  await b.eval(`__studio.compEditor.actions.select(['${legend.id}'])`);
  await b.key('Delete');
  await b.sleep(300);
  ok("the map's legend can be deleted on its own", !(await els()).some((e) => e.id === legend.id));
  await b.eval(`__studio.undo()`);
  await b.sleep(300);
  ok('and Undo brings it back', (await els()).some((e) => e.id === legend.id));
  await b.eval(`__studio.compEditor.actions.select(['${map.id}'])`);
  await b.eval(`__studio.compEditor.actions.duplicate()`);
  await b.sleep(400);
  list = await els();
  const maps = list.filter((e) => e.type === 'statmap');
  ok('a copy of the map brings its own legend, bound to it', maps.length === 2 && maps.every((m) => list.some((e) => e.type === 'legend' && e.source?.map === m.id)));
  const copyId = maps.find((m) => m.id !== map.id).id;
  await b.eval(`__studio.compEditor.actions.select(['${copyId}'])`);
  await b.key('Delete');
  await b.sleep(300);
  list = await els();
  ok('deleting the copy takes its legend', list.filter((e) => e.type === 'statmap').length === 1 && list.filter((e) => e.type === 'legend' && e.source?.stat).length === 1);

  // ---------- A chart, a card: drawn, and their own refusals.
  await b.eval(`__studio.compEditor.actions.select([])`);
  await clickText('[role=tab]', 'Elements');
  await b.eval(`[...document.querySelectorAll('button')].find(x => x.title === 'Add: Top 10').click()`);
  await b.sleep(300);
  const card = await b.eval(`__studio.compEditor.state.sel[0]`);
  await ready();
  ok('a ranking card loads with nothing to fix', !(await issues()), (await issues()).slice(0, 200));
  await b.eval(`[...document.querySelectorAll('button')].find(x => x.title === 'Add: Column chart').click()`);
  await b.sleep(300);
  const chart = await b.eval(`__studio.compEditor.state.sel[0]`);
  await ready();
  await setSelect('Chart kind', 'pie');
  await b.sleep(400);
  ok('a pie of tornadoes by month is fine (parts of a whole)', !(await issues()), (await issues()).slice(0, 200));
  await setSelect('Grouped', 'state');
  await ready();
  await b.sleep(400);
  ok('a pie of tornadoes by state (more than the whole: a tornado counts in each state) is listed before saving', /Column chart:.*more than the whole/.test(await issues()), (await issues()).slice(0, 200));
  ok('and saving goes ahead (said, not blocked: 2026-12-08)', !!(await saveImage()));
  await setSelect('Grouped', 'month');
  await setSelect('Chart kind', 'stacked');
  await ready();
  await b.sleep(400);
  ok('back to stacked columns: nothing to fix', !(await issues()), (await issues()).slice(0, 200));
  await b.eval(`__studio.compEditor.actions.remove()`);
  await b.eval(`__studio.compEditor.actions.select(['${card}'])`);
  await b.eval(`__studio.compEditor.actions.remove()`);
  await b.sleep(300);

  // ---------- Every shape: the map, its legend and the credit on the canvas, nothing to fix.
  for (const [i, f] of ['4x5', '1x1', '9x16', '16x9'].entries()) {
    await b.eval(`document.querySelectorAll('[aria-label="Graphic shape"] button')[${i}].click()`);
    await b.sleep(900);
    await ready();
    const why = await issues();
    ok(`${f}: nothing to fix`, !why, why.slice(0, 200));
    await shot(`stats-studio-shape-${f}`);
  }
  await b.eval(`document.querySelectorAll('[aria-label="Graphic shape"] button')[0].click()`);
  await b.sleep(600);

  // ---------- Loading or unavailable: listed, and not saved.
  await b.send('Fetch.enable', { patterns: [{ urlPattern: '*data/stats/ev/*' }] });
  b.on((m) => m.method === 'Fetch.requestPaused' && b.send('Fetch.failRequest', { requestId: m.params.requestId, errorReason: 'ConnectionRefused' }).catch(() => {}));
  await b.eval(`[...document.querySelectorAll('button')].find(x => x.title === 'Add: Map by county').click()`);
  await b.sleep(300);
  // (Years nothing has loaded yet: the library's picture loaded the last ten.)
  await b.eval(`(() => { const id = __studio.compEditor.state.sel[0]; const e = __studio.comp().elements.find(x => x.id === id); __studio.compEditor.actions.update(id, { data: { ...e.data, q: { ...e.data.q, from: '1990-01-01', to: '1994-12-31' } } }); })()`);
  await b.waitFor(`/can't be shown/.test(document.querySelector('[aria-label="Before saving"]')?.innerText || '')`, 20000).catch(() => {});
  ok('records that fail to load: the element is unavailable and listed', /County map can't be shown/.test(await issues()), (await issues()).slice(0, 200));
  ok('and saving goes ahead (said, not blocked: 2026-12-08)', !!(await saveImage()));
  await b.eval(`__studio.compEditor.actions.select([__studio.comp().elements.find(e => e.type === 'statmap' && e.smap?.level === 'county').id])`);
  await b.sleep(400);
  ok('the inspector offers to try again', await b.eval(`[...document.querySelectorAll('button')].some(x => x.textContent.trim() === 'Try again')`));
  await b.send('Fetch.disable', {});
  await clickText('button', 'Try again');
  await ready();
  await b.sleep(800);
  ok('once they load, the map is shown (only its place, over the other map, is left to fix)', !/can't be shown|still loading/.test(await issues()), (await issues()).slice(0, 200));
  await b.eval(`__studio.compEditor.actions.remove()`);
  await b.sleep(300);

  // ---------- Saved and reopened exactly; kept values draw without the records.
  await clickText('button', 'Save project');
  await b.waitFor(`document.body.innerText.includes('Saved')`, 10000).catch(() => {});
  await b.sleep(1800);
  const before = await b.eval(`JSON.stringify(__studio.comp().elements)`);
  await b.goto(`${BASE}/studio`);
  await b.send('Fetch.enable', { patterns: [{ urlPattern: '*data/stats/*' }] });
  await b.waitFor(`[...document.querySelectorAll('button')].some(x => x.textContent.trim() === 'Projects')`);
  await clickText('button', 'Projects');
  await b.waitFor(`!!document.querySelector('[aria-label^="Open "]')`);
  await b.eval(`document.querySelector('[aria-label^="Open "]').click()`);
  await b.sleep(3000);
  ok('reopened with every element exactly as saved', (await b.eval(`JSON.stringify(__studio.comp().elements)`)) === before);
  await b.sleep(1500);
  const issuesOffline = await issues();
  ok('kept values draw with the records unreachable (only the outlines are missing, and said so)', !/County|Data card/.test(issuesOffline), issuesOffline.slice(0, 200));
  await b.send('Fetch.disable', {});
  await shot('stats-studio-reopened');
} catch (err) {
  results.push(`FAIL crashed: ${err.stack || err.message}`);
} finally {
  console.log(results.join('\n'));
  if (b.errors?.length) console.log('page errors', b.errors.filter((e) => !/OneSignal/.test(e)).slice(0, 5));
  console.log(`${results.filter((r) => r.startsWith('PASS')).length} passed, ${results.filter((r) => r.startsWith('FAIL')).length} failed`);
  await b.close();
}
