import { launch } from './cdp.mjs';
import { readdirSync, readFileSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
const OUT = process.argv[2];
const DL = `${OUT}/downloads-m2`;
rmSync(DL, { recursive: true, force: true });
mkdirSync(DL, { recursive: true });
const BASE = process.env.BASE || 'http://127.0.0.1:5199';
const results = [];
const ok = (name, cond, detail = '') => results.push(`${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ` (${detail})` : ''}`);
const profile = `${OUT}/profile-m2`;
rmSync(profile, { recursive: true, force: true });

const b = await launch({ profile, port: 9343 });
const clickText = (sel, text) => b.eval(`(() => { const el = [...document.querySelectorAll(${JSON.stringify(sel)})].find(x => x.textContent.trim().startsWith(${JSON.stringify(text)})); if (!el) throw new Error('no ' + ${JSON.stringify(text)}); el.click(); return true; })()`);
const helpers = async () => {
  await b.eval(`window.lp = async (lon, lat) => { const P = await import('/src/studio/projection.js'); const { M, cam } = __fx.view(); const f = P.lonLatToFrame([lon, lat], cam, M); const c = document.querySelector('canvas[aria-label^="Forecast map"]'); const r = c.getBoundingClientRect(); return [r.left + f[0] / c.width * r.width, r.top + f[1] / c.height * r.height]; }`);
  await b.eval(`window.fpx = async (lon, lat) => { const P = await import('/src/studio/projection.js'); const { M, cam } = __fx.view(); const f = P.lonLatToFrame([lon, lat], cam, M); const d = document.querySelector('canvas[aria-label^="Forecast map"]').getContext('2d').getImageData(Math.round(f[0]), Math.round(f[1]), 1, 1).data; return [d[0], d[1], d[2]]; }`);
  await b.eval(`window.rawpx = (x, y) => { const d = document.querySelector('canvas[aria-label^="Forecast map"]').getContext('2d').getImageData(x, y, 1, 1).data; return [d[0], d[1], d[2]]; }`);
};
const lp = (lon, lat) => b.eval(`lp(${lon}, ${lat})`);
async function polygon(pts) {
  await b.key('p');
  for (const [lon, lat] of pts) {
    const [x, y] = await lp(lon, lat);
    await b.click(x, y);
    await b.sleep(120);
  }
  await b.key('Enter');
  await b.sleep(250);
}
const close = (a, e, tol) => a.every((v, i) => Math.abs(v - e[i]) <= tol);

try {
  await b.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: (process.platform === 'win32' ? DL.replace(/\//g, '\\') : DL) });
  await b.goto(`${BASE}/studio`);
  await b.waitFor(`[...document.querySelectorAll('[role=tab]')].some(t => t.textContent.includes('Custom forecasts'))`);
  await clickText('[role=tab]', 'Custom forecasts');
  await b.waitFor(`!!window.__fx && !!window.__fx.getDoc()`);
  await clickText('nav button', 'Snowfall accumulation');
  await b.waitFor(`__fx.getDoc()?.kind === 'fSnow'`);
  await clickText('button', 'Plain');
  await b.eval(`(() => { const d = __fx.getDoc(); __fx.setDoc({ ...d, map: { ...d.map, states: false, cities: false, stateLabels: false, interstates: false, highways: false, towns: false }, view: { w: -100, e: -86, s: 36, n: 46 } }); })()`);
  await b.waitFor(`!!document.querySelector('canvas[aria-label^="Forecast map"]')`);
  await helpers();
  await b.sleep(600);
  const cats = await b.eval(`__fx.getDoc().categories`);
  ok('snowfall template has its five categories', cats.length === 5 && cats[1].label === '1-3"', cats.map((c) => c.label).join(', '));
  // Nested areas: a big 1-3" and a 3-6" inside it.
  await b.eval(`__fx.setSettings({ category: __fx.getDoc().categories[1].id })`);
  await polygon([[-97, 38], [-89, 38], [-89, 44], [-97, 44]]);
  await b.eval(`__fx.setSettings({ category: __fx.getDoc().categories[2].id })`);
  await polygon([[-95, 40], [-91, 40], [-91, 42.5], [-95, 42.5]]);
  await b.eval(`__fx.editor.select(null)`);
  await b.sleep(400);
  let doc = await b.eval(`__fx.getDoc()`);
  ok('two areas drawn', doc.features.length === 2);
  const items = await b.eval(`import('/src/studio/forecast/render.js').then(m => m.legendItems(__fx.getDoc()).map(i => i.label))`);
  ok('legend lists exactly the categories on the map, in order', JSON.stringify(items) === JSON.stringify(['1-3"', '3-6"']), JSON.stringify(items));
  // Where they overlap: only the top category's color.
  const base = await b.eval(`fpx(-98.5, 37)`);
  const inner = await b.eval(`fpx(-93, 41.2)`);
  const outer = await b.eval(`fpx(-96, 39)`);
  const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const mix = (c, a, bg) => c.map((v, i) => Math.round(v * a + bg[i] * (1 - a)));
  const expInner = mix(hex(cats[2].color), cats[2].fillOpacity, base);
  const expOuter = mix(hex(cats[1].color), cats[1].fillOpacity, base);
  ok('outer area shows its own color', close(outer, expOuter, 14), `${outer} vs ${expOuter}`);
  ok('overlap shows only the higher category (matches its legend color)', close(inner, expInner, 14), `${inner} vs ${expInner}`);
  // Editing the category changes every area in it.
  await b.eval(`(() => { const d = __fx.getDoc(); __fx.setDoc({ ...d, categories: d.categories.map((c, i) => i === 2 ? { ...c, color: '#ff0000' } : c) }); })()`);
  await b.sleep(400);
  const red = await b.eval(`fpx(-93, 41.2)`);
  ok('changing a category recolors its areas', close(red, mix([255, 0, 0], cats[2].fillOpacity, base), 14), `${red}`);
  const sw = await b.eval(`import('/src/studio/forecast/render.js').then(m => m.legendItems(__fx.getDoc())[1].color)`);
  ok('and its legend swatch', sw === '#ff0000');
  // Times are optional (owner, 2026-12-08): Save is allowed before they're set.
  const btn = () => b.eval(`(() => { const x = [...document.querySelectorAll('button')].find(x => /Save image|Finish the forecast/.test(x.textContent)); return { text: x.textContent, disabled: x.disabled }; })()`);
  let s = await btn();
  ok('Save is allowed without times', !s.disabled && /Save image/.test(s.text), s.text);
  await clickText('button', 'Issued now');
  await b.sleep(150);
  await clickText('button', 'Valid from issue time');
  await b.sleep(150);
  await clickText('button', '24 hours');
  await b.sleep(400);
  doc = await b.eval(`__fx.getDoc()`);
  ok('times set through the panel', /T\d\d:\d\d$/.test(doc.times.issued) && doc.times.validFrom === doc.times.issued && doc.times.validTo > doc.times.validFrom, JSON.stringify(doc.times));
  s = await btn();
  ok('Save is allowed once the forecast is complete', !s.disabled && /Save image/.test(s.text), `${s.text} ${JSON.stringify(await b.eval('__fx.getDoc() && document.body.innerText.match(/Set when.*|legend leaves.*/g)'))}`);
  // Your wording is yours (owner, 2026-12-08: "no blocks to saving").
  await b.eval(`(() => { const i = document.querySelector('input[aria-label="Title"]'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(i, 'Winter Storm Warning'); i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await b.sleep(300);
  s = await btn();
  const msg = await b.eval(`document.body.innerText.includes('is the name of an official National Weather Service alert')`);
  ok('an official alert name in the title is not flagged and Save stays on', !s.disabled && !msg);
  await b.eval(`(() => { const i = document.querySelector('input[aria-label="Title"]'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(i, 'Snow totals through Wednesday'); i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await b.sleep(300);
  // The designation stays on top of your layers.
  await b.eval(`__studio.setUserLayers([{ id: 'red', type: 'box', anchor: 'frame', x: 0, y: 0, w: 1, h: 0.17, fill: '#ff0000', stroke: null, strokeW: 0, opacity: 1, radius: 0, shadow: false }])`);
  await b.sleep(500);
  const badgePx = await b.eval(`rawpx(380, 48)`);
  const titlePx = await b.eval(`rawpx(40, 150)`);
  ok('a layer can cover the title but not the "Independent forecast" designation', titlePx[0] > 200 && titlePx[1] < 40 && !(badgePx[0] > 200 && badgePx[1] < 60), `badge ${badgePx} title ${titlePx}`);
  await b.eval(`__studio.setUserLayers([])`);
  await b.sleep(300);
  // Export: the PNG.
  await clickText('button', 'Save image');
  for (let i = 0; i < 40 && !readdirSync(DL).some((f) => f.endsWith('.png')); i++) await b.sleep(250);
  const png = readdirSync(DL).find((f) => f.endsWith('.png'));
  if (png) {
    const buf = readFileSync(`${DL}/${png}`);
    ok('PNG saved at full size', buf.readUInt32BE(16) === 1080 && buf.readUInt32BE(20) === 1350, `${png} ${buf.readUInt32BE(16)}x${buf.readUInt32BE(20)}`);
    writeFileSync(`${OUT}/m2-export.png`, buf);
  } else ok('PNG saved', false, readdirSync(DL).join(','));
  // Every shape in one zip.
  await clickText('button', 'This graphic in every shape');
  for (let i = 0; i < 120 && !readdirSync(DL).some((f) => f.endsWith('.zip')); i++) await b.sleep(500);
  const zip = readdirSync(DL).find((f) => f.endsWith('.zip'));
  ok('every shape: a zip with four images', !!zip && (readFileSync(`${DL}/${zip}`).toString('latin1').match(/\.png/g) || []).length >= 4, zip || 'none');
  await b.sleep(500);
  ok('the shape you had is back after the batch', (await b.eval(`document.querySelector('canvas[aria-label^="Forecast map"]').width`)) === 1080);
  // Save the project, reload, open it.
  await clickText('button', 'Save project');
  await b.waitFor(`document.body.innerText.includes('Saved')`);
  await b.sleep(1800);
  const before = await b.eval(`JSON.stringify(__fx.getDoc())`);
  await b.goto(`${BASE}/studio`);
  await b.waitFor(`[...document.querySelectorAll('button')].some(x => x.textContent.trim() === 'Projects')`);
  await clickText('button', 'Projects');
  await b.waitFor(`!!document.querySelector('[aria-label^="Open "]')`);
  await b.eval(`document.querySelector('[aria-label^="Open "]').click()`);
  await b.waitFor(`__fx.getDoc()?.features?.length === 2`);
  await b.sleep(800);
  const after = await b.eval(`JSON.stringify(__fx.getDoc())`);
  ok('a saved forecast project restores exactly (shapes, categories, times, legend, map)', after === before, after === before ? '' : `${before.length} vs ${after.length}`);
  ok('restored in the forecast studio', await b.eval(`[...document.querySelectorAll('[role=tab]')].find(t => t.getAttribute('aria-selected') === 'true').getAttribute('aria-label') === 'Custom forecasts'`));
  // Duplicate for the next forecast period.
  await clickText('button', 'Projects');
  await b.waitFor(`[...document.querySelectorAll('button')].some(x => x.textContent.trim() === 'Next forecast')`);
  await clickText('button', 'Next forecast');
  await b.sleep(800);
  const list = await b.eval(`import('/src/studio/projects.js').then(m => m.listProjects().then(l => Promise.all(l.map(p => m.getProject(p.id))))).then(l => l.map(p => ({ name: p.name, times: p.state.forecast?.times, n: p.state.forecast?.features?.length })))`);
  const copy = list.find((p) => p.name.includes('next forecast'));
  ok('duplicate is a next forecast with the times cleared', copy && copy.times.issued === '' && copy.times.validTo === '' && copy.n === 2, JSON.stringify(list));
  await b.key('Escape');
  // Old projects (before forecasts existed) still open.
  await b.eval(`import('/src/studio/projects.js').then(m => m.putProject({ id: 'old-v1', name: 'Old video', created: 1, updated: 2, template: 'top3', label: 'Top 3', state: { v: 1, template: 'top3', thumbMode: false, data: { kind: 'year', year: 2024 }, words: { hook: 'Old hook', edits: { key: '', list: {} }, title: '', subtitle: '', thumb: null, callouts: null }, media: null, view: null, layers: [], design: { gFormat: '4x5', format: '9x16' } } }))`);
  await b.goto(`${BASE}/studio`);
  await clickText('button', 'Projects');
  await b.waitFor(`!!document.querySelector('[aria-label="Open Old video"]')`);
  await b.eval(`document.querySelector('[aria-label="Open Old video"]').click()`);
  await b.sleep(2500);
  ok('a project saved before custom forecasts opens in the video studio', await b.eval(`[...document.querySelectorAll('[role=tab]')].find(t => t.getAttribute('aria-selected') === 'true').textContent === 'Video'`));
  // Brand kit name as the byline.
  await b.eval(`import('/src/studio/brandKits.js').then(m => m.putKit(m.newKit({ kitName: 'Plains', brandName: 'Plains Wx' })))`);
  await b.goto(`${BASE}/studio`);
  await clickText('[role=tab]', 'Custom forecasts');
  await b.waitFor(`!!window.__fx?.getDoc()`);
  await b.waitFor(`[...document.querySelectorAll('button')].some(x => x.textContent.trim() === 'Plains')`);
  await clickText('button', 'Plains');
  await clickText('button', 'Forecast by your name');
  await b.sleep(400);
  const des = await b.eval(`import('/src/studio/forecast/integrity.js').then(m => m.designation(__fx.getDoc(), 'Plains Wx').main)`);
  ok('"Forecast by" uses the brand kit name', des === 'Forecast by Plains Wx' && (await b.eval(`document.body.innerText.includes('Forecast by Plains Wx')`)));
  await b.shot(`${OUT}/m2-final.png`);
  const errs = b.errors.filter((e) => !String(e).includes('OneSignal'));
  ok('no page errors', errs.length === 0, errs.slice(0, 3).join(' | '));
} catch (err) {
  results.push(`FAIL crashed: ${err.message}`);
} finally {
  b.close();
}
console.log(results.join('\n'));
