import { launch } from './cdp.mjs';
import { readdirSync, readFileSync, mkdirSync, rmSync } from 'node:fs';
const OUT = process.argv[2];
const DL = `${OUT}/downloads-m5`;
rmSync(DL, { recursive: true, force: true });
mkdirSync(DL, { recursive: true });
const BASE = process.env.BASE || 'http://127.0.0.1:5199';
const results = [];
const ok = (name, cond, detail = '') => results.push(`${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ` (${detail})` : ''}`);
const profile = `${OUT}/profile-m5`;
rmSync(profile, { recursive: true, force: true });
const b = await launch({ profile, port: 9348 });
const clickText = (sel, text) => b.eval(`(() => { const el = [...document.querySelectorAll(${JSON.stringify(sel)})].find(x => x.textContent.trim().startsWith(${JSON.stringify(text)})); if (!el) throw new Error('no ' + ${JSON.stringify(text)}); el.click(); return true; })()`);
const doc = () => b.eval(`__fx.getDoc()`);
try {
  await b.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: (process.platform === 'win32' ? DL.replace(/\//g, '\\') : DL) });
  await b.goto(`${BASE}/studio`);
  await b.waitFor(`[...document.querySelectorAll('[role=tab]')].some(t => t.textContent.includes('Custom forecasts'))`);
  await clickText('[role=tab]', 'Custom forecasts');
  await b.waitFor(`!!window.__fx?.getDoc()`);
  await clickText('nav button', 'Ice accumulation');
  await b.waitFor(`__fx.getDoc()?.kind === 'fIce' && !!document.querySelector('canvas[aria-label^="Forecast map"]')`);
  // A forecast with a few shapes, made through the model (drawing is tested elsewhere).
  await b.eval(`(async () => {
    const M = await import('/src/studio/forecast/model.js');
    const d = __fx.getDoc();
    __fx.setDoc({ ...d, title: 'Ice storm totals', times: { issued: '2026-12-01T06:00', validFrom: '2026-12-01T06:00', validTo: '2026-12-02T18:00', tz: 'America/Chicago' },
      features: [
        M.newFeature('zone', { type: 'Polygon', coordinates: [[[-98, 34], [-94, 34], [-94, 37], [-98, 37], [-98, 34]]] }, { category: d.categories[1].id }),
        M.newFeature('zone', { type: 'Polygon', coordinates: [[[-97, 35], [-95, 35], [-95, 36], [-97, 36], [-97, 35]]] }, { category: d.categories[2].id, smooth: true }),
        M.newFeature('text', { type: 'Point', coordinates: [-96, 37.6] }, { text: 'Glaze', size: 40 }),
      ] });
  })()`);
  await b.sleep(400);
  // Export.
  await clickText('button', 'Export GeoJSON');
  for (let i = 0; i < 30 && !readdirSync(DL).some((f) => f.endsWith('.geojson')); i++) await b.sleep(200);
  const name = readdirSync(DL).find((f) => f.endsWith('.geojson'));
  const gj = name ? JSON.parse(readFileSync(`${DL}/${name}`, 'utf8')) : null;
  ok('Export GeoJSON saves a FeatureCollection marked independent, with times and categories', gj?.type === 'FeatureCollection' && gj.forecast.independent && gj.forecast.valid_to === '2026-12-02T18:00:00-06:00' && gj.forecast.valid_to_utc === '2026-12-03T00:00:00.000Z' && gj.features.length === 3 && gj.features[0].properties.category, name);
  // Import it into a blank forecast through the file picker.
  await clickText('nav button', 'Blank map');
  await b.waitFor(`__fx.getDoc()?.kind === 'fBlank'`);
  const { root } = await b.send('DOM.getDocument', { depth: -1 });
  const { nodeId } = await b.send('DOM.querySelector', { nodeId: root.nodeId, selector: 'input[aria-label="GeoJSON file"]' });
  await b.send('DOM.setFileInputFiles', { nodeId, files: [process.platform === 'win32' ? `${DL}/${name}`.replace(/\//g, '\\') : `${DL}/${name}`] });
  await b.waitFor(`__fx.getDoc().features.length === 3`, 10000).catch(() => {});
  let d = await doc();
  ok('Import GeoJSON adds the shapes and their categories', d.features.length === 3 && d.categories.length >= 2 && d.features[0].properties.category && d.categories.some((c) => c.id === d.features[0].properties.category), `${d.features.length} shapes, ${d.categories.length} categories`);
  ok('the import never brings in the file\'s times', d.times.issued === '' && d.times.validTo === '');
  ok('the import says what it did', await b.eval(`document.body.innerText.includes('Added 3 shapes') && document.body.innerText.includes('Times in a file are never imported')`));
  ok('the map moves to the imported shapes', d.view.w > -100 && d.view.e < -92, JSON.stringify(d.view));
  // My templates.
  await clickText('button', 'My forecast templates');
  await b.sleep(200);
  await b.eval(`(() => { const i = document.querySelector('input[aria-label="Template name"]'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(i, 'My ice map'); i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await clickText('button', 'Save as template');
  await b.sleep(300);
  const stored = await b.eval(`JSON.parse(localStorage.getItem('ws.studio.fcTemplates'))`);
  ok('a template keeps the look and categories, never shapes or times', stored?.[0]?.name === 'My ice map' && stored[0].doc.features.length === 0 && stored[0].doc.times.issued === '' && stored[0].doc.categories.length >= 2);
  await clickText('nav button', 'Snowfall accumulation');
  await b.waitFor(`__fx.getDoc()?.kind === 'fSnow'`);
  await clickText('button', 'Use');
  await b.sleep(500);
  d = await doc();
  ok('"Use" starts a new forecast from the template: its categories, nothing drawn, no times', d.kind === 'fBlank' && d.features.length === 0 && d.times.issued === '' && d.categories.length === stored[0].doc.categories.length, `${d.kind} ${d.features.length}`);
  ok('...in its own template in the library', await b.eval(`document.querySelector('nav [aria-current=true]')?.textContent.startsWith('Blank map')`));
  // The next forecast period.
  await clickText('nav button', 'Ice accumulation');
  await b.waitFor(`__fx.getDoc()?.kind === 'fIce'`);
  await clickText('button', 'Save project');
  await b.waitFor(`document.body.innerText.includes('Saved')`);
  await b.sleep(1500);
  await clickText('button', 'Start the next forecast');
  await b.sleep(500);
  d = await doc();
  ok('"Start the next forecast": same drawing, times cleared, marked as based on the last one', d.features.length === 3 && d.times.issued === '' && d.basedOn?.issued === '2026-12-01T06:00');
  ok('...as a new, unsaved project (the saved one is untouched)', await b.eval(`document.body.innerText.includes('Untitled') && document.body.innerText.includes('Not saved')`));
  const saved = await b.eval(`import('/src/studio/projects.js').then(m => m.listProjects().then(l => Promise.all(l.map(p => m.getProject(p.id))))).then(l => l[0].state.forecast.times.issued)`);
  ok('the saved project still has its own issue time', saved === '2026-12-01T06:00', saved);
  // Shortcuts list.
  ok('the toolbar lists the keyboard shortcuts', await b.eval(`[...document.querySelectorAll('[role=toolbar] summary')].some(s => s.textContent === 'Shortcuts') && document.querySelector('[role=toolbar] dl').textContent.includes('Esc')`));
  const errs = b.errors.filter((e) => !String(e).includes('OneSignal'));
  ok('no page errors', errs.length === 0, errs.slice(0, 3).join(' | '));
} catch (err) {
  results.push(`FAIL crashed: ${err.message}`);
} finally {
  b.close();
}
console.log(results.join('\n'));
