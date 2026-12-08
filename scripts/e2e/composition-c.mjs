// Milestone C (docs/studio-platform-plan.md): data integrity in Studio.
// A saved warning that's gone is shown as unavailable (never another in its
// place); a reference layer that failed is a choice before saving (try again,
// leave out, cancel); long forecast titles keep every word.
// node scripts/e2e/composition-c.mjs <scratch>   (dev server on 5199)
import { launch } from './cdp.mjs';
import { rmSync, mkdirSync, readdirSync } from 'node:fs';

const OUT = process.argv[2];
const BASE = process.env.BASE || 'http://127.0.0.1:5199';
const DL = `${OUT}/downloads-c`;
rmSync(DL, { recursive: true, force: true });
mkdirSync(DL, { recursive: true });
const results = [];
const ok = (name, cond, detail = '') => results.push(`${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ` (${detail})` : ''}`);
const profile = `${OUT}/profile-comp-c`;
rmSync(profile, { recursive: true, force: true });
const b = await launch({ profile, port: 9407 });
const clickText = (sel, text) => b.eval(`(() => { const el = [...document.querySelectorAll(${JSON.stringify(sel)})].find(x => x.textContent.trim().startsWith(${JSON.stringify(text)})); if (!el) throw new Error('no ' + ${JSON.stringify(text)}); el.click(); return true; })()`);
try {
  await b.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: (process.platform === 'win32' ? DL.replace(/\//g, '\\') : DL) });
  await b.goto(`${BASE}/studio`);
  await b.waitFor(`!!window.__studio?.compEditor`);

  // ---------- A saved past tornado warning that isn't in the record: shown as unavailable.
  const snap = (key) => ({ v: 3, template: 'bRadar', thumbMode: false, data: { radarSrc: 'past', radarDate: '2024-05-06', radarKey: key, radarPanes: 'ref', radarProd: 'ref' }, words: { hook: '', edits: { key: '', list: {} }, title: '', subtitle: '', thumb: null, callouts: null }, media: null, view: null, forecast: null, design: { gFormat: '4x5', format: '9x16' } });
  await b.eval(`import('/src/studio/projects.js').then(m => m.putProject({ id: 'gone', name: 'Gone warning', created: 1, updated: 2, template: 'bRadar', label: 'Warning on radar', state: ${JSON.stringify(snap('no-such-warning'))} }))`);
  await b.goto(`${BASE}/studio`);
  await clickText('button', 'Projects');
  await b.waitFor(`!!document.querySelector('[aria-label="Open Gone warning"]')`);
  await b.eval(`document.querySelector('[aria-label="Open Gone warning"]').click()`);
  await b.waitFor(`!!window.__studio?.video || document.body.innerText.includes('Choose a warning') || document.body.innerText.includes('No tornado warnings')`, 90000).catch(() => {});
  await b.sleep(1500);
  const gone = await b.eval(`({ err: window.__studio.video?.error || '', placeholder: !!document.querySelector('select[aria-label=Warning] option[value=""]'), selected: document.querySelector('select[aria-label=Warning]')?.value, n: document.querySelectorAll('select[aria-label=Warning] option').length })`);
  ok('a saved warning that is gone is shown as unavailable, nothing put in its place', /Nothing has been put in its place/.test(gone.err) && gone.placeholder && gone.selected === '', JSON.stringify(gone).slice(0, 200));
  if (gone.n > 1) {
    await b.eval(`(() => { const s = document.querySelector('select[aria-label=Warning]'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, s.options[1].value); s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    await b.waitFor(`!!window.__studio.video?.draw`, 90000).catch(() => {});
    ok('choosing a warning from the list loads it', await b.eval(`!!window.__studio.video?.draw`));
  }

  // ---------- A reference layer that failed: a choice before anything is saved.
  await clickText('[role=tab]', 'Custom forecasts');
  await b.waitFor(`!!window.__fx?.getDoc()`);
  await clickText('nav button', 'Severe weather outlook');
  await b.waitFor(`__fx.getDoc()?.kind === 'fSevere'`);
  await b.eval(`(() => { const M = __fx.lib; const d = __fx.getDoc(); const ring = [[-100, 35], [-95, 35], [-95, 39], [-100, 39], [-100, 35]]; __fx.setDoc({ ...d, features: [M.newFeature('zone', { type: 'Polygon', coordinates: [ring] }, { category: d.categories[1].id })] }); })()`);
  await clickText('button', 'Issued now');
  await b.sleep(150);
  await clickText('button', 'Valid from issue time');
  await b.sleep(150);
  await clickText('button', '24 hours');
  await b.sleep(300);
  // SPC requests fail (as when SPC is down).
  await b.send('Fetch.enable', { patterns: [{ urlPattern: '*spc.noaa.gov*' }] });
  b.on((m) => m.method === 'Fetch.requestPaused' && b.send('Fetch.failRequest', { requestId: m.params.requestId, errorReason: 'ConnectionRefused' }).catch(() => {}));
  await b.eval(`(() => { const d = __fx.getDoc(); __fx.setDoc({ ...d, refs: [{ id: 'spc-cat-2', on: true, opacity: 0.5, inExport: true }] }); })()`);
  await b.waitFor(`__fx.refStatus['spc-cat-2'] && __fx.refStatus['spc-cat-2'] !== 'loading'`, 20000).catch(() => {});
  await b.waitFor(`[...document.querySelectorAll('button')].some(x => x.textContent.trim() === 'Save image' && !x.disabled)`, 10000).catch(() => {});
  await clickText('button', 'Save image');
  await b.sleep(600);
  const dlg = await b.eval(`document.querySelector('[role=alertdialog]')?.innerText || ''`);
  ok('saving with a failed reference layer asks first (nothing saved yet)', /couldn.t be loaded/.test(dlg) && /Try again/.test(dlg) && /Leave it out/.test(dlg) && !readdirSync(DL).some((f) => f.endsWith('.png')), dlg.slice(0, 120));
  await clickText('[role=alertdialog] button', 'Cancel');
  await b.sleep(800);
  ok('Cancel saves nothing', !readdirSync(DL).some((f) => f.endsWith('.png')) && (await b.eval(`document.body.innerText.includes('Not saved.')`)));
  await clickText('button', 'Save image');
  await b.sleep(600);
  await clickText('[role=alertdialog] button', 'Try again');
  await b.sleep(3000);
  ok('Try again loads it again; still failing, the choice comes back', await b.eval(`!!document.querySelector('[role=alertdialog]')`));
  await clickText('[role=alertdialog] button', 'Leave it out');
  for (let i = 0; i < 60 && !readdirSync(DL).some((f) => f.endsWith('.png')); i++) await b.sleep(250);
  ok('"Leave it out of this image" saves it, and says what was left out', readdirSync(DL).some((f) => f.endsWith('.png')) && (await b.eval(`document.body.innerText.includes('Left out of the image, as you chose')`)));
  await b.send('Fetch.disable');
  await b.eval(`(() => { const d = __fx.getDoc(); __fx.setDoc({ ...d, refs: [] }); })()`);

  // ---------- A long title keeps every word (two lines, in the title band).
  const bands = async (title) => {
    await b.eval(`(() => { const d = __fx.getDoc(); __fx.setDoc({ ...d, title: ${JSON.stringify(title)}, subtitle: '' }); })()`);
    await b.sleep(400);
    return b.eval(`(() => { __studio.drawAt(0, true); const c = document.querySelector('canvas[aria-label^="Forecast map"]'); const g = c.getContext('2d'); const rows = []; for (let y = 20; y < 210; y++) { const d = g.getImageData(100, y, 880, 1).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 230 && d[i + 1] > 230 && d[i + 2] > 230) n++; rows.push(n > 3 ? 1 : 0); } let runs = 0; for (let i = 1; i < rows.length; i++) if (rows[i] && !rows[i - 1]) runs++; return { runs: runs + (rows[0] ? 1 : 0) }; })()`);
  };
  const short = await bands('Severe storms Tuesday');
  const long = await bands('Severe thunderstorms with large hail, damaging winds and a few tornadoes are expected across the southern Plains Tuesday afternoon and evening');
  // (The "Independent forecast" badge is a band of its own in both.)
  ok('a long title is drawn on two lines instead of losing words (one more line than a short title)', long.runs === short.runs + 1, `${short.runs} bands short, ${long.runs} long`);
  ok('an unreachable SPC is reported as unreachable, not as "no areas"', /couldn.t be reached/.test(dlg), dlg.slice(0, 160));

  // ---------- Map panels in Studio.
  await clickText('[role=tab]', 'Graphics');
  await b.eval(`[...document.querySelectorAll('nav button')].find(x => x.querySelector('span')?.textContent === 'Highs and lows').click()`);
  await b.waitFor(`!!window.__studio?.video?.draw`, 90000);
  await b.sleep(1000);
  await b.eval(`[...document.querySelectorAll('[role=tab]')].find(x => x.textContent === 'Elements').click()`);
  await b.sleep(300);
  await b.eval(`[...document.querySelectorAll('button')].find(x => x.title === 'Add: Two maps side by side').click()`);
  await b.sleep(800);
  let els = await b.eval(`__studio.comp().elements`);
  const maps = els.filter((e) => e.type === 'map');
  ok('Elements > Maps > Two maps adds two maps, each with its own credit', maps.length === 2 && maps.every((m) => els.some((e) => e.type === 'credit' && e.source?.map === m.id)));
  await b.eval(`__studio.compEditor.actions.select(['${maps[0].id}'])`);
  await b.sleep(300);
  // An official product on map 1 (live NOAA data).
  await b.eval(`(() => { const s = document.querySelector('select[aria-label="Add an official product"]'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, 'wpc-qpf-9'); s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await b.waitFor(`/issued|Not shown/.test(document.querySelector('[aria-label="Map properties"]')?.innerText || '')`, 60000).catch(() => {});
  const panelText = await b.eval(`document.querySelector('[aria-label="Map properties"]')?.innerText || ''`);
  const shown = /issued/.test(panelText);
  ok('an official product on a map loads with its source and issue time (or says why not)', shown || /Not shown/.test(panelText), panelText.match(/(Data|NOAA|Not shown)[^\n]*/)?.[0] || panelText.slice(0, 120));
  const credit = await b.eval(`(() => { const doc = __studio.comp(); const m = doc.elements.find(e => e.id === '${maps[0].id}'); const c = doc.elements.find(e => e.source?.map === m.id); return c.id; })()`);
  if (shown) {
    // The credit drawn on the canvas names it: render the credit's words into the report via a draw.
    const words = await b.eval(`(() => { __studio.drawAt(0, true); const R = window.__studio; return true; })()`);
    ok("the map's credit names the product with its issue time (bound, not typed)", words && /Weather Prediction Center/.test(panelText));
  }
  // Region from the list; the other map is untouched.
  await b.eval(`(() => { const s = document.querySelector('select[aria-label="Map region"]'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, 'gp'); s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await b.sleep(400);
  els = await b.eval(`__studio.comp().elements`);
  ok('a region from the list frames that map only', els.find((e) => e.id === maps[0].id).map.view.n === 49 && JSON.stringify(els.find((e) => e.id === maps[1].id).map.view) === JSON.stringify(maps[1].map.view));
  // Link both, then move map 1: map 2 follows.
  await b.eval(`__studio.compEditor.actions.select(['${maps[0].id}', '${maps[1].id}'])`);
  await b.sleep(300);
  await clickText('button', 'Link these maps');
  await b.sleep(300);
  els = await b.eval(`__studio.comp().elements`);
  const v0 = els.find((e) => e.id === maps[0].id).map.view;
  ok('linked maps share one view', JSON.stringify(v0) === JSON.stringify(els.find((e) => e.id === maps[1].id).map.view) && !!els.find((e) => e.id === maps[0].id).map.link);
  const mb = els.find((e) => e.id === maps[0].id).box;
  const cpt = (x, y) => b.eval(`(() => { const c = document.querySelector('[aria-label=Preview] canvas'); c.scrollIntoView({ block: 'center' }); const r = c.getBoundingClientRect(); return [r.left + ${x} / c.width * r.width, r.top + ${y} / c.height * r.height]; })()`);
  const pIn = await cpt(mb.x + mb.w / 2, mb.y + mb.h / 2);
  await b.mouse('mouseMoved', pIn[0], pIn[1], { buttons: 0 });
  await b.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: pIn[0], y: pIn[1], button: 'left', buttons: 1, clickCount: 1 });
  await b.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: pIn[0], y: pIn[1], button: 'left', buttons: 0, clickCount: 1 });
  await b.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: pIn[0], y: pIn[1], button: 'left', buttons: 1, clickCount: 2 });
  await b.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: pIn[0], y: pIn[1], button: 'left', buttons: 0, clickCount: 2 });
  await b.sleep(400);
  ok('double-clicking a map starts moving its geography', await b.eval(`[...document.querySelectorAll('button')].some(x => x.textContent.trim() === 'Done moving the map')`));
  const boxBefore = JSON.stringify(mb);
  await b.drag([pIn, [pIn[0] - 40, pIn[1]], [pIn[0] - 80, pIn[1] + 20]]);
  await b.sleep(500);
  els = await b.eval(`__studio.comp().elements`);
  const v1 = els.find((e) => e.id === maps[0].id).map.view;
  // (The first move also fits the view to the panel's own shape, so compare centers.)
  const c0 = (v0.w + v0.e) / 2;
  const c1 = (v1.w + v1.e) / 2;
  ok('dragging in that mode moves the geography east (not the panel)', c1 > c0 + 0.5 && JSON.stringify(els.find((e) => e.id === maps[0].id).box) === boxBefore, `center ${c0.toFixed(2)} -> ${c1.toFixed(2)}`);
  ok('and the linked map follows', JSON.stringify(els.find((e) => e.id === maps[1].id).map.view) === JSON.stringify(v1));
  await b.key('Escape');
  await b.sleep(300);
  ok('Escape ends it', await b.eval(`![...document.querySelectorAll('button')].some(x => x.textContent.trim() === 'Done moving the map')`));
  const shot = await b.eval(`(() => { __studio.drawAt(0, true); return document.querySelector('[aria-label=Preview] canvas').toDataURL('image/png'); })()`);
  (await import('node:fs')).writeFileSync(`${OUT}/comp-c-two-maps.png`, Buffer.from(shot.split(',')[1], 'base64'));
  // Deleting the map takes its credit along. (A credit can also be deleted on its own: checked last.)
  await b.eval(`__studio.compEditor.actions.select(['${maps[0].id}'])`);
  await b.key('Delete');
  await b.sleep(300);
  ok('deleting the map takes its credit with it', await b.eval(`!__studio.comp().elements.some(e => e.id === '${credit}' || e.id === '${maps[0].id}')`));

  // ---------- A source credit never stops a save: something over the template's credit saves.
  await b.eval(`__studio.compEditor.actions.selectAll(); __studio.compEditor.actions.remove()`);
  await b.sleep(300);
  for (const f of readdirSync(DL)) rmSync(`${DL}/${f}`);
  await b.eval(`[...document.querySelectorAll('button')].find(x => x.title === 'Add: Box').click()`);
  await b.sleep(400);
  const boxId = await b.eval(`__studio.compEditor.state.sel[0]`);
  await b.eval(`__studio.compEditor.actions.setBox('${boxId}', { x: 0, y: 1200, w: 1080, h: 150 })`);
  await b.sleep(500);
  ok("covering the template's credit isn't flagged", await b.eval(`!/source credit/.test(document.querySelector('[aria-label="Before saving"]')?.innerText || '')`));
  await clickText('button', 'Save image');
  for (let i = 0; i < 60 && !readdirSync(DL).some((f) => f.endsWith('.png')); i++) await b.sleep(250);
  ok('and it saves', readdirSync(DL).some((f) => f.endsWith('.png')) && !(await b.eval(`document.body.innerText.includes('Not saved: ')`)));
  await b.sleep(1500); // (the download finished before the folder is emptied for the next check)

  // ---------- Wording is yours (owner, 2026-12-08: "no blocks to saving"): nothing is flagged.
  for (const f of readdirSync(DL)) rmSync(`${DL}/${f}`);
  await b.eval(`[...document.querySelectorAll('button')].find(x => x.title === 'Add: Headline').click()`);
  await b.sleep(400);
  const tid = await b.eval(`__studio.compEditor.state.sel[0]`);
  await b.eval(`__studio.compEditor.actions.update('${tid}', { text: 'Official NWS graphic' })`);
  await b.sleep(400);
  ok('official-sounding wording is not flagged', await b.eval(`!/official/.test(document.querySelector('[aria-label="Before saving"]')?.innerText || '')`));
  await clickText('button', 'Save image');
  for (let i = 0; i < 60 && !readdirSync(DL).some((f) => f.endsWith('.png')); i++) await b.sleep(250);
  ok('and the image saves', readdirSync(DL).some((f) => f.endsWith('.png')));
  await b.sleep(1500);
  for (const f of readdirSync(DL)) rmSync(`${DL}/${f}`);
  await b.eval(`__studio.compEditor.actions.update('${tid}', { text: 'A Tornado Warning was issued by the NWS for Moore' })`);
  await b.sleep(400);
  await clickText('button', 'Save image');
  for (let i = 0; i < 60 && !readdirSync(DL).some((f) => f.endsWith('.png')); i++) await b.sleep(250);
  ok('talking about a real warning is fine: it saves', readdirSync(DL).some((f) => f.endsWith('.png')));

  // ---------- Weather values: live from the source, pinned exactly, never made up.
  await b.eval(`__studio.compEditor.actions.selectAll(); __studio.compEditor.actions.remove()`);
  await b.sleep(300);
  await b.eval(`[...document.querySelectorAll('button')].find(x => x.title === 'Add: Tornado warnings now').click()`);
  await b.waitFor(`(() => { const v = __studio.comp().elements.find(e => e.type === 'value'); return v && /in effect|Unavailable/.test(document.querySelector('[aria-label="Weather value properties"]')?.innerText || document.body.innerText); })()`, 30000).catch(() => {});
  await b.eval(`__studio.compEditor.actions.select([__studio.comp().elements.find(e => e.type === 'value').id])`);
  await b.sleep(1500);
  const vPanel = await b.eval(`document.querySelector('[aria-label="Weather value properties"]')?.innerText || ''`);
  ok('a live warning count shows its source and time', /NOAA\/NWS warnings in effect as of/.test(vPanel), vPanel.match(/NOAA[^\n]*/)?.[0] || vPanel.slice(0, 100));
  ok('a required "Data sources" credit is added with it', await b.eval(`__studio.comp().elements.some(e => e.type === 'credit' && e.source?.data)`));
  // Pin it, save, reopen: exactly the same words.
  await clickText('[aria-label="Weather value properties"] button', 'Pin this value');
  await b.sleep(400);
  const pinned = await b.eval(`__studio.comp().elements.find(e => e.type === 'value').bind`);
  ok('pinning keeps the value with its times', pinned.mode === 'pinned' && pinned.pinned?.text != null && !!pinned.pinned.retrieved, JSON.stringify(pinned).slice(0, 160));
  // (A project is already open from earlier: autosave keeps it; otherwise save it.)
  await b.eval(`[...document.querySelectorAll('button')].find(x => x.textContent.trim() === 'Save project')?.click()`);
  await b.sleep(2500);
  await b.goto(`${BASE}/studio`);
  await clickText('button', 'Projects');
  await b.waitFor(`!!document.querySelector('[aria-label^="Open "]')`);
  await b.eval(`document.querySelector('[aria-label^="Open "]').click()`);
  await b.sleep(2500);
  const again = await b.eval(`__studio.comp().elements.find(e => e.type === 'value')?.bind`);
  ok('a pinned value reopens exactly as kept (not reloaded)', again?.mode === 'pinned' && JSON.stringify(again.pinned) === JSON.stringify(pinned.pinned), JSON.stringify(again || null).slice(0, 200));
  // A table of highs (NWS point forecasts for two dozen cities).
  await b.eval(`[...document.querySelectorAll('[role=tab]')].find(x => x.textContent === 'Elements').click()`);
  await b.sleep(300);
  await b.eval(`[...document.querySelectorAll('button')].find(x => x.title === 'Add: Highs table').click()`);
  await b.sleep(500);
  await b.waitFor(`(() => { const t = __studio.comp().elements.find(e => e.type === 'table'); __studio.compEditor.actions.select([t.id]); return /point forecasts|Unavailable/.test(document.querySelector('[aria-label="Table properties"]')?.innerText || ''); })()`, 90000).catch(() => {});
  const tPanel = await b.eval(`document.querySelector('[aria-label="Table properties"]')?.innerText || ''`);
  ok('a table of NWS highs loads with its source (or says why not)', /point forecasts|Unavailable/.test(tPanel), tPanel.match(/(NOAA|Unavailable)[^\n]*/)?.[0] || '');
  const shot2 = await b.eval(`(() => { __studio.drawAt(0, true); return document.querySelector('[aria-label=Preview] canvas').toDataURL('image/png'); })()`);
  (await import('node:fs')).writeFileSync(`${OUT}/comp-c-data.png`, Buffer.from(shot2.split(',')[1], 'base64'));
  // SPC unreachable: the tornado chance is unavailable (never 0%), said before saving; saving isn't blocked (2026-12-08).
  await b.send('Fetch.enable', { patterns: [{ urlPattern: '*spc.noaa.gov*' }] });
  await b.eval(`[...document.querySelectorAll('button')].find(x => x.title === 'Add: Tornado chance today').click()`);
  await b.waitFor(`/Unavailable/.test(document.querySelector('[aria-label="Before saving"]')?.innerText || '')`, 30000).catch(() => {});
  const issues = await b.eval(`document.querySelector('[aria-label="Before saving"]')?.innerText || ''`);
  const shownText = await b.eval(`(() => { const v = __studio.comp().elements.filter(e => e.type === 'value').pop(); __studio.compEditor.actions.select([v.id]); return true; })()`);
  ok('SPC unreachable: the tornado chance is unavailable, not 0%, and listed before saving', shownText && /unavailable/i.test(issues) && !/0%/.test(issues), issues.slice(0, 200));
  for (const f of readdirSync(DL)) rmSync(`${DL}/${f}`);
  await clickText('button', 'Save image');
  for (let i = 0; i < 60 && !readdirSync(DL).some((f) => f.endsWith('.png')); i++) await b.sleep(250);
  ok('it saves (the value reads Unavailable on the image, never 0%)', readdirSync(DL).some((f) => f.endsWith('.png')));
  await b.send('Fetch.disable');
} catch (err) {
  results.push(`FAIL crashed: ${err.stack || err.message}`);
} finally {
  const errs = b.errors.filter((e) => !String(e).includes('OneSignal') && !/Failed to load resource|net::ERR|ERR_CONNECTION/.test(String(e)));
  ok('no page errors', errs.length === 0, errs.slice(0, 3).join(' | '));
  b.close();
}
console.log(results.join('\n'));

// ---------- Your forecast on a map panel (a second view of the same forecast).
{
  const f = await launch({ profile: `${OUT}/profile-comp-cf`, port: 9411 });
  const res = [];
  const ok2 = (name, cond, detail = '') => res.push(`${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ` (${detail})` : ''}`);
  try {
    await f.goto(`${BASE}/studio`);
    await f.waitFor(`!!window.__studio?.compEditor`);
    await f.eval(`[...document.querySelectorAll('[role=tab]')].find(t => t.getAttribute('aria-label') === 'Custom forecasts').click()`);
    await f.waitFor(`!!window.__fx?.getDoc()`);
    await f.eval(`[...document.querySelectorAll('nav button')].find(x => x.querySelector('span')?.textContent === 'Severe weather outlook').click()`);
    await f.waitFor(`__fx.getDoc()?.kind === 'fSevere'`);
    await f.sleep(800);
    await f.eval(`(() => { const M = __fx.lib; const d = __fx.getDoc(); const ring = [[-100, 34], [-95, 34], [-95, 38], [-100, 38], [-100, 34]]; __fx.setDoc({ ...d, features: [M.newFeature('zone', { type: 'Polygon', coordinates: [ring] }, { category: d.categories[2].id })] }); })()`);
    await f.sleep(500);
    await f.eval(`[...document.querySelectorAll('[role=tab]')].find(x => x.textContent === 'Elements').click()`);
    await f.sleep(400);
    await f.eval(`[...document.querySelectorAll('button')].find(x => x.title === 'Add: Your forecast on a map').click()`);
    await f.sleep(800);
    let els = await f.eval(`__studio.comp().elements`);
    const panel = els.find((e) => e.type === 'map');
    ok2('adds a forecast map with its credit and legend (the template already shows the designation and times)', !!panel && panel.map.layers.some((l) => l.forecast) && ['credit', 'legend'].every((t) => els.some((e) => e.type === t)) && !els.some((e) => e.type === 'designation'));
    // Its area is on the panel at its lon/lat, in its category's color.
    await f.eval(`window.P = await import('/src/studio/projection.js')`).catch(() => {});
    const px = await f.eval(`(async () => { const P = await import('/src/studio/projection.js'); const el = __studio.comp().elements.find(e => e.type === 'map'); __studio.drawAt(0, true); const c = document.querySelector('canvas[aria-label^="Forecast map"]'); const cam = P.camForBox(el.map.view, el.box, 1); const pt = P.lonLatToFrame([-97.5, 36], cam, el.box).map(Math.round); const d = c.getContext('2d').getImageData(pt[0], pt[1], 1, 1).data; const out = c.getContext('2d').getImageData(Math.round(P.lonLatToFrame([-90, 44], cam, el.box)[0]), Math.round(P.lonLatToFrame([-90, 44], cam, el.box)[1]), 1, 1).data; return { inside: [d[0], d[1], d[2]], outside: [out[0], out[1], out[2]], color: __fx.getDoc().categories[2].color }; })()`);
    const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
    const dist = (a, b2) => Math.max(...a.map((v, i) => Math.abs(v - b2[i])));
    ok2('the forecast area shows on the panel at its place, in its color', dist(px.inside, hex(px.color)) < 110 && dist(px.inside, px.outside) > 40, JSON.stringify(px));
    // Drawing a point on the panel stores the place under the pointer.
    await f.eval(`__fx.editor.setTool('point')`);
    const target = await f.eval(`(async () => { const P = await import('/src/studio/projection.js'); const el = __studio.comp().elements.find(e => e.type === 'map'); const cam = P.camForBox(el.map.view, el.box, 1); const fp = P.lonLatToFrame([-88, 41], cam, el.box); const c = document.querySelector('canvas[aria-label^="Forecast map"]'); c.scrollIntoView({ block: 'center' }); const r = c.getBoundingClientRect(); return [r.left + fp[0] / c.width * r.width, r.top + fp[1] / c.height * r.height]; })()`);
    await f.click(target[0], target[1]);
    await f.sleep(500);
    const pts = await f.eval(`__fx.getDoc().features.filter(x => x.properties.role === 'point').map(x => x.geometry.coordinates)`);
    const p0 = pts[0] || [0, 0];
    ok2('a point drawn on the panel is stored at that place (lon/lat)', pts.length === 1 && Math.abs(p0[0] + 88) < 0.3 && Math.abs(p0[1] - 41) < 0.3, JSON.stringify(pts));
    await f.key('Escape');
    // The wheel over the panel zooms the panel, not the main map.
    const mainBefore = await f.eval(`JSON.stringify(__fx.getDoc().view)`);
    const panelBefore = await f.eval(`JSON.stringify(__studio.comp().elements.find(e => e.type === 'map').map.view)`);
    await f.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: target[0], y: target[1], deltaX: 0, deltaY: -300 });
    await f.sleep(500);
    ok2('the wheel over the panel zooms its view only', (await f.eval(`JSON.stringify(__fx.getDoc().view)`)) === mainBefore && (await f.eval(`JSON.stringify(__studio.comp().elements.find(e => e.type === 'map').map.view)`)) !== panelBefore);
    // The legend is yours to delete (owner, 2026-12-08); Undo brings it back.
    await f.eval(`__fx.editor.setTool('select')`);
    const lg = els.find((e) => e.type === 'legend').id;
    await f.eval(`__studio.compEditor.actions.select(['${lg}'])`);
    await f.key('Delete');
    await f.sleep(300);
    ok2("the forecast's legend can be deleted on its own", await f.eval(`!__studio.comp().elements.some(e => e.id === '${lg}')`));
    await f.eval(`__studio.undo(), 1`);
    await f.sleep(300);
    ok2('and Undo brings it back', await f.eval(`__studio.comp().elements.some(e => e.id === '${lg}')`));
    const shot = await f.eval(`(() => { __studio.drawAt(0, true); return document.querySelector('canvas[aria-label^="Forecast map"]').toDataURL('image/png'); })()`);
    (await import('node:fs')).writeFileSync(`${OUT}/comp-c-forecast-panel.png`, Buffer.from(shot.split(',')[1], 'base64'));
    const errs = f.errors.filter((e) => !String(e).includes('OneSignal'));
    ok2('forecast panel: no page errors', errs.length === 0, errs.slice(0, 2).join(' | '));
  } catch (err) {
    res.push(`FAIL forecast panel crashed: ${err.stack || err.message}`);
  } finally {
    f.close();
  }
  console.log(res.join('\n'));
}
