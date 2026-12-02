import { launch } from './cdp.mjs';
import { rmSync, writeFileSync } from 'node:fs';
const OUT = process.argv[2];
const BASE = process.env.BASE || 'http://127.0.0.1:5199';
const results = [];
const ok = (name, cond, detail = '') => results.push(`${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ` (${detail})` : ''}`);
const profile = `${OUT}/profile-m4`;
rmSync(profile, { recursive: true, force: true });
const b = await launch({ profile, port: 9346 });
const clickText = (sel, text) => b.eval(`(() => { const el = [...document.querySelectorAll(${JSON.stringify(sel)})].find(x => x.textContent.trim().startsWith(${JSON.stringify(text)})); if (!el) throw new Error('no ' + ${JSON.stringify(text)}); el.click(); return true; })()`);
const lp = (lon, lat) => b.eval(`lp(${lon}, ${lat})`);
const doc = () => b.eval(`__fx.getDoc()`);
const last = async () => (await doc()).features.at(-1);
const saveCanvas = async (name) => {
  const png = await b.eval(`document.querySelector('canvas[aria-label^="Forecast map"]').toDataURL('image/png')`);
  writeFileSync(`${OUT}/${name}`, Buffer.from(png.split(',')[1], 'base64'));
};
async function clicks(tool, pts, finish = 'Enter') {
  await b.eval(`__fx.editor.setTool('${tool}')`);
  for (const [lon, lat] of pts) {
    const [x, y] = await lp(lon, lat);
    await b.click(x, y);
    await b.sleep(110);
  }
  if (finish) await b.key(finish);
  await b.sleep(200);
}
async function place(tool, lon, lat) {
  await b.eval(`__fx.editor.setTool('${tool}')`);
  const [x, y] = await lp(lon, lat);
  await b.click(x, y);
  await b.sleep(250);
  await b.eval(`document.activeElement?.blur()`);
}
try {
  await b.goto(`${BASE}/studio`);
  await b.waitFor(`[...document.querySelectorAll('[role=tab]')].some(t => t.textContent.includes('Custom forecasts'))`);
  await clickText('[role=tab]', 'Custom forecasts');
  await b.waitFor(`!!window.__fx?.getDoc()`);
  await clickText('nav button', 'Surface analysis');
  await b.waitFor(`__fx.getDoc()?.kind === 'fSurface' && !!document.querySelector('canvas[aria-label^="Forecast map"]')`);
  await b.eval(`window.lp = async (lon, lat) => { const P = await import('/src/studio/projection.js'); const { M, cam } = __fx.view(); const f = P.lonLatToFrame([lon, lat], cam, M); const c = document.querySelector('canvas[aria-label^="Forecast map"]'); const r = c.getBoundingClientRect(); return [r.left + f[0] / c.width * r.width, r.top + f[1] / c.height * r.height]; }`);
  await b.eval(`__fx.setDoc({ ...__fx.getDoc(), view: { w: -112, e: -78, s: 26, n: 49 } })`);
  await b.sleep(500);
  ok('the analysis tools show for a surface map', await b.eval(`[...document.querySelectorAll('[role=toolbar] button')].some(x => x.getAttribute('aria-label') === 'Cold front')`));
  await clicks('cold', [[-104, 45], [-100, 41], [-97, 37], [-96, 33]]);
  ok('cold front', (await last()).properties.front === 'cold');
  await clicks('warm', [[-96, 41], [-92, 40.5], [-88, 39.5]]);
  ok('warm front', (await last()).properties.front === 'warm');
  await clicks('stationary', [[-88, 39.5], [-84, 40], [-80, 40.5]]);
  await clicks('occluded', [[-100, 41], [-98, 42.5], [-96, 41.5]]);
  await clicks('dryline', [[-101, 37], [-101.5, 33], [-102, 29]]);
  await clicks('trough', [[-92, 34], [-90, 30], [-89, 27.5]]);
  await clicks('isobar', [[-108, 32], [-104, 35], [-106, 39], [-109, 42]]);
  const iso = await last();
  ok('isobar is smooth and asks for its pressure', iso.properties.front === 'isobar' && iso.properties.smooth && (await b.eval(`document.activeElement?.getAttribute('aria-label')`)) === 'Isobar pressure (mb)');
  await b.send('Input.insertText', { text: '1008' });
  await b.sleep(200);
  ok('isobar pressure typed', (await last()).properties.label === '1008');
  await b.eval(`document.activeElement?.blur()`);
  await place('low', -99, 41.5);
  await b.send('Input.insertText', { text: '996' });
  await b.sleep(150);
  ok('low pressure center with its value', (await last()).properties.symbol === 'L' && (await last()).properties.value === '996');
  await b.eval(`document.activeElement?.blur()`);
  await place('high', -84, 45);
  await place('temp', -95, 30.5);
  await b.send('Input.insertText', { text: '72' });
  await b.sleep(150);
  ok('temperature marker', (await last()).properties.symbol === 'temp' && (await last()).properties.value === '72');
  await b.eval(`document.activeElement?.blur()`);
  // Storm motion: drag.
  await b.eval(`__fx.editor.setTool('motion')`);
  {
    const a1 = await lp(-94, 36);
    const a2 = await lp(-91, 37.5);
    await b.drag([a1, [(a1[0] + a2[0]) / 2, (a1[1] + a2[1]) / 2], a2]);
  }
  await b.sleep(250);
  await b.send('Input.insertText', { text: 'NE 40 mph' });
  await b.sleep(150);
  ok('storm motion arrow with its speed', (await last()).properties.kind === 'motion' && (await last()).properties.label === 'NE 40 mph');
  await b.eval(`document.activeElement?.blur()`);
  // Flip the cold front's triangles.
  const cold = (await doc()).features.find((f) => f.properties.front === 'cold');
  await b.eval(`__fx.editor.select('${cold.id}')`);
  await b.sleep(200);
  await clickText('button', 'Flip symbols');
  await b.sleep(200);
  ok('flip puts the symbols on the other side', (await doc()).features.find((f) => f.id === cold.id).properties.flip === true);
  await b.eval(`__fx.editor.select(null)`);
  const items = await b.eval(`import('/src/studio/forecast/render.js').then(m => m.legendItems(__fx.getDoc()).map(i => i.label))`);
  ok('the legend keys the analysis lines drawn', ['Cold front', 'Warm front', 'Stationary front', 'Occluded front', 'Dryline', 'Trough', 'Isobar'].every((x) => items.includes(x)), items.join(', '));
  await b.sleep(400);
  await saveCanvas('m4-surface.png');

  // ---------- official reference layers
  await clickText('nav button', 'Rainfall accumulation');
  await b.waitFor(`__fx.getDoc()?.kind === 'fRain'`);
  await b.eval(`(() => { const d = __fx.getDoc(); __fx.setDoc({ ...d, refs: [{ id: 'wpc-qpf-9', on: true, opacity: 0.6, inExport: true }] }); })()`);
  await b.waitFor(`__fx.refData.length > 0 || (__fx.refStatus['wpc-qpf-9'] && __fx.refStatus['wpc-qpf-9'] !== 'loading')`, 30000).catch(() => {});
  const refText = await b.eval(`__fx.refData[0]?.credit || __fx.refStatus['wpc-qpf-9'] || ''`);
  ok('a WPC rainfall forecast loads as a reference, with its source and issue time', /issued/.test(refText) && /official/.test(refText), refText);
  if (/issued/.test(refText)) {
    // A spot inside the reference areas: compare the preview with the saved image (in it, then left out).
    const spot = await b.eval(`(async () => {
      const P = await import('/src/studio/projection.js');
      const R = await import('/src/studio/forecast/references.js');
      const d = await R.loadReference('wpc-qpf-9');
      const { M, cam } = __fx.view();
      // A spot inside an area and not under a white label (city names and dots sit on top of the data).
      __studio.drawAt(0, false);
      const g = document.querySelector('canvas[aria-label^="Forecast map"]').getContext('2d');
      const light = ([x, y]) => { const d = g.getImageData(x, y, 1, 1).data; return d[0] > 225 && d[1] > 225 && d[2] > 225; };
      for (const it of d.items) for (const r of it.rings) {
        const cx = r.reduce((s, p) => s + p[0], 0) / r.length, cy = r.reduce((s, p) => s + p[1], 0) / r.length;
        const f = P.worldToFrame([cx, cy], cam, M).map(Math.round);
        if (f[0] > M.x + 40 && f[0] < M.x + M.w - 40 && f[1] > M.y + 40 && f[1] < M.y + M.h - 120 && !light(f)) return f;
      }
      return null; })()`);
    const pix = () => b.eval(`(() => { const d = document.querySelector('canvas[aria-label^="Forecast map"]').getContext('2d').getImageData(${spot?.[0]}, ${spot?.[1]}, 1, 1).data; return [d[0], d[1], d[2]]; })()`);
    await b.sleep(500);
    await b.eval(`__studio.drawAt(0, true)`);
    const exportOn = await pix();
    await b.eval(`(() => { const d = __fx.getDoc(); __fx.setDoc({ ...d, refs: d.refs.map(r => ({ ...r, inExport: false })) }); })()`);
    await b.sleep(400);
    await b.eval(`__studio.drawAt(0, false)`);
    const preview = await pix();
    await b.eval(`__studio.drawAt(0, true)`);
    const exportOff = await pix();
    await b.eval(`__studio.drawAt(0, false)`);
    const same = (a, c) => a.every((v, i) => Math.abs(v - c[i]) < 6);
    ok('reference shows in the preview and the image when "in the saved image" is on', spot && same(preview, exportOn), `${preview} / ${exportOn} at ${spot}`);
    ok('left out of the image when that is off (still shown while drawing)', spot && !same(preview, exportOff), `${preview} vs ${exportOff}`);
    await b.eval(`(() => { const d = __fx.getDoc(); __fx.setDoc({ ...d, refs: d.refs.map(r => ({ ...r, inExport: true })) }); })()`);
  }
  ok('reference data is never stored in the forecast', !JSON.stringify(await doc()).includes('rings') && (await doc()).features.length === 0);
  // Radar and satellite (network; may be unavailable).
  await b.eval(`(() => { const d = __fx.getDoc(); __fx.setDoc({ ...d, view: { w: -100, e: -94, s: 33, n: 38 }, refs: [{ id: 'radar', on: true, opacity: 0.85, inExport: true }, { id: 'satellite', on: true, opacity: 0.8, inExport: true }, { id: 'spc-cat-1', on: true, opacity: 0.5, inExport: true }] }); })()`);
  await b.waitFor(`['radar', 'satellite', 'spc-cat-1'].every(id => __fx.refData.some(d => d.id === id) || (__fx.refStatus[id] && __fx.refStatus[id] !== 'loading'))`, 60000).catch(() => {});
  const txt = await b.eval(`[...__fx.refData.map(d => d.credit), ...Object.values(__fx.refStatus).filter(Boolean)].join(' || ')`);
  console.log(txt);
  ok('radar reference: the nearest radar loads (or says why not)', /NEXRAD [A-Z]{4} Level III reflectivity, scan/.test(txt) || /No recent scans|No radar/.test(txt), (txt.match(/NEXRAD[^\n]*/) || [''])[0]);
  ok('satellite reference: loads (or says why not)', /GOES-(East|West) GeoColor image/.test(txt) || /satellite picture couldn't/.test(txt), (txt.match(/GOES-[^\n]*/) || [''])[0]);
  ok('SPC outlook reference: loads (or says why not)', /Storm Prediction Center day 1 convective outlook/.test(txt) || /no areas|couldn't/.test(txt), (txt.match(/Storm Prediction Center day 1[^\n]*/) || txt.match(/day 1 outlook has[^\n]*/) || [''])[0]);
  await b.waitFor(`(() => { const g = document.querySelector('canvas[aria-label^="Forecast map"]').getContext('2d'); let t = 0; for (let x = 100; x < 1000; x += 90) for (let y = 300; y < 900; y += 60) { const d = g.getImageData(x, y, 1, 1).data; t += d[0] + d[1] + d[2]; } return t / 100; })() > 150`, 25000).catch(() => {});
  await b.sleep(1000);
  const lum = await b.eval(`(() => { const g = document.querySelector('canvas[aria-label^="Forecast map"]').getContext('2d'); let t = 0; for (let x = 100; x < 1000; x += 90) for (let y = 300; y < 900; y += 60) { const d = g.getImageData(x, y, 1, 1).data; t += d[0] + d[1] + d[2]; } return t / 100; })()`);
  ok('satellite imagery shows under the forecast', lum > 150, `mean brightness ${lum.toFixed(0)}`);
  await saveCanvas('m4-refs.png');
  // A forecast works with every reference failing: nothing depends on them.
  await b.eval(`(() => { const d = __fx.getDoc(); __fx.setDoc({ ...d, refs: [{ id: 'nope', on: true, opacity: 0.5, inExport: true }] }); })()`);
  await b.sleep(500);
  ok('an unknown or failed reference never blocks the forecast', (await b.eval(`!!document.querySelector('canvas[aria-label^="Forecast map"]')`)) && !(await b.eval(`document.querySelector('[aria-label=Preview]').innerText.includes('rror')`)));
  const errs = b.errors.filter((e) => !String(e).includes('OneSignal'));
  ok('no page errors', errs.length === 0, errs.slice(0, 3).join(' | '));
} catch (err) {
  results.push(`FAIL crashed: ${err.message}`);
} finally {
  b.close();
}
console.log(results.join('\n'));
