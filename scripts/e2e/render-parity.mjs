// Render parity: draws Studio pieces whose data doesn't change (this site's
// own data files, and custom forecasts) in every shape on the plain map, and
// either saves them as the reference or compares new renders with it pixel by
// pixel. Used to prove a renderer change leaves existing output unchanged.
//
// node scripts/e2e/render-parity.mjs <scratch> capture <refDir>
// node scripts/e2e/render-parity.mjs <scratch> compare <refDir>
import { launch } from './cdp.mjs';
import { mkdirSync, readFileSync, writeFileSync, existsSync, rmSync } from 'node:fs';

const [OUT, mode = 'compare', REF = `${process.argv[2]}/parity-ref`] = process.argv.slice(2);
const BASE = process.env.BASE || 'http://127.0.0.1:5199';
mkdirSync(REF, { recursive: true });
const profile = `${OUT}/profile-parity`;
rmSync(profile, { recursive: true, force: true });
const b = await launch({ profile, port: 9391 });
const clickText = (sel, text) => b.eval(`(() => { const el = [...document.querySelectorAll(${JSON.stringify(sel)})].find(x => x.textContent.trim().startsWith(${JSON.stringify(text)})); if (!el) throw new Error('no ' + ${JSON.stringify(text)}); el.click(); return true; })()`);

// [tab, library label, times to draw (videos), kind]
const PIECES = [
  ['Video', 'Where they happen in a month', [0.5, 6, 12], 'video'],
  ['Video', 'Season month by month', [0.5, 8, 20], 'video'],
  ['Video', 'This day in weather history', [0.5, 7, 14], 'video'],
  ['Custom forecasts', 'Severe weather outlook', null, 'forecast'],
  ['Custom forecasts', 'Snowfall accumulation', null, 'forecast'],
  ['Custom forecasts', 'Surface analysis', null, 'forecast'],
];
const SHAPES = ['9x16', '16x9', '1x1', '4x5'];
const results = [];
let worst = 0;
try {
  // Plain map (no tiles from the network), no roads, the default look, fixed date for history.
  await b.goto(`${BASE}/studio`);
  await b.eval(`localStorage.setItem('ws.studio.backdrop', 'plain'); localStorage.setItem('ws.studio.roads', 'false'); localStorage.removeItem('ws.studio.style'); localStorage.setItem('ws.studio.captions', 'false'); localStorage.removeItem('ws.studio.kit')`);
  await b.goto(`${BASE}/studio`);
  await b.waitFor(`!!window.__studio?.hist`);
  for (const [tab, label, times, kind] of PIECES) {
    await clickText('[role=tab]', tab);
    await b.sleep(300);
    const ok = await b.eval(`(() => { const el = [...document.querySelectorAll('nav button')].find(x => x.querySelector('span')?.textContent.startsWith(${JSON.stringify(label)})); if (!el) return false; el.click(); return true; })()`);
    if (!ok) {
      results.push(`SKIP ${label}: not in the library`);
      continue;
    }
    if (kind === 'forecast') {
      // The same drawing every run: two areas, a cold front, a label and a high.
      await b.waitFor(`!!window.__fx?.getDoc()`);
      await b.eval(`(() => { const M = __fx.lib; const d = __fx.getDoc(); const c = d.categories; const ring = (w, s, e, n) => [[w, s], [e, s], [e, n], [w, n], [w, s]];
        const f = [M.newFeature('zone', { type: 'Polygon', coordinates: [ring(-102, 31, -88, 41)] }, { category: c[Math.min(1, c.length - 1)]?.id }),
          M.newFeature('zone', { type: 'Polygon', coordinates: [ring(-98, 34, -92, 38.5)] }, { category: c[Math.min(2, c.length - 1)]?.id }),
          M.newFeature('line', { type: 'LineString', coordinates: [[-104, 44], [-97, 38], [-93, 32]] }, { front: 'cold' }),
          M.newFeature('text', { type: 'Point', coordinates: [-95, 42.5] }, { text: 'Parity check' }),
          M.newFeature('point', { type: 'Point', coordinates: [-84, 40] }, { symbol: 'H' })];
        __fx.setDoc({ ...d, features: f }); })()`);
    }
    // A fixed month (and day), so the piece doesn't change with today's date.
    await b.eval(`(() => { const set = (lab, v) => { const s = [...document.querySelectorAll('select')].find(x => x.getAttribute('aria-label') === lab); if (s && s.value !== v) { Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, v); s.dispatchEvent(new Event('change', { bubbles: true })); } }; set('Month', '5'); set('Day', '3'); })()`);
    if (false) {
      // A fixed date, so the piece is the same every run.
      await b.eval(`(() => { const s = [...document.querySelectorAll('select')].find(x => x.getAttribute('aria-label') === 'Month'); if (s) { const set = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set; set.call(s, '5'); s.dispatchEvent(new Event('change', { bubbles: true })); } const d = [...document.querySelectorAll('select')].find(x => x.getAttribute('aria-label') === 'Day'); if (d) { const set = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set; set.call(d, '3'); d.dispatchEvent(new Event('change', { bubbles: true })); } })()`);
    }
    for (const shape of SHAPES) {
      await b.eval(`(() => { const btn = [...document.querySelectorAll('button')].find(x => x.textContent.trim().startsWith(${JSON.stringify({ '9x16': 'Vertical 9:16', '16x9': 'Landscape 16:9', '1x1': 'Square 1:1', '4x5': 'Portrait 4:5' }[shape])})); btn?.click(); })()`);
      await b.waitFor(`!!window.__studio?.video?.draw`, 90000).catch(() => {});
      await b.sleep(1800);
      for (const t of times || [0]) {
        const name = `${label.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}-${shape}-t${t}`;
        const png = await b.eval(`(async () => { const v = window.__studio.video; if (!v?.draw) return null; __studio.drawAt(${t}, true); await new Promise(r => setTimeout(r, 400)); __studio.drawAt(${t}, true); const c = document.querySelector('[aria-label=Preview] canvas') || document.querySelector('canvas'); return c.toDataURL('image/png'); })()`);
        if (!png) {
          results.push(`SKIP ${name}: nothing drawn`);
          continue;
        }
        const file = `${REF}/${name}.png`;
        if (mode === 'capture') {
          writeFileSync(file, Buffer.from(png.split(',')[1], 'base64'));
          results.push(`SAVED ${name}`);
        } else {
          if (!existsSync(file)) {
            results.push(`SKIP ${name}: no reference`);
            continue;
          }
          const ref = `data:image/png;base64,${readFileSync(file).toString('base64')}`;
          const d = await b.eval(`(async () => {
            const load = (u) => new Promise((r) => { const i = new Image(); i.onload = () => r(i); i.src = u; });
            const [a, c] = await Promise.all([load(${JSON.stringify(ref)}), load(${JSON.stringify(png)})]);
            if (a.width !== c.width || a.height !== c.height) return { size: [a.width, a.height, c.width, c.height] };
            const px = (img) => { const k = document.createElement('canvas'); k.width = img.width; k.height = img.height; const g = k.getContext('2d'); g.drawImage(img, 0, 0); return g.getImageData(0, 0, img.width, img.height).data; };
            const A = px(a), C = px(c); let differ = 0, max = 0;
            for (let i = 0; i < A.length; i += 4) { const m = Math.max(Math.abs(A[i] - C[i]), Math.abs(A[i + 1] - C[i + 1]), Math.abs(A[i + 2] - C[i + 2])); if (m > 2) differ++; if (m > max) max = m; }
            return { differ, max, total: A.length / 4 };
          })()`);
          if (d.size) {
            results.push(`FAIL ${name}: size ${d.size}`);
            worst = Infinity;
            continue;
          }
          const pct = (100 * d.differ) / d.total;
          worst = Math.max(worst, pct);
          if (pct > 0.05) writeFileSync(`${OUT}/parity-now-${name}.png`, Buffer.from(png.split(',')[1], 'base64'));
          results.push(`${pct <= 0.05 ? 'PASS' : 'FAIL'} ${name}: ${pct.toFixed(3)}% of pixels differ (largest ${d.max})`);
        }
      }
    }
  }
} catch (err) {
  results.push(`FAIL crashed: ${err.stack || err.message}`);
} finally {
  const errs = b.errors.filter((e) => !String(e).includes('OneSignal'));
  if (errs.length) results.push(`page errors: ${errs.slice(0, 3).join(' | ')}`);
  b.close();
}
console.log(results.join('\n'));
if (mode === 'compare') console.log(`largest difference: ${worst.toFixed(3)}% of pixels`);
