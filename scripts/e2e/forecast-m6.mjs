import { launch } from './cdp.mjs';
import { readdirSync, readFileSync, mkdirSync, rmSync, statSync } from 'node:fs';
const OUT = process.argv[2];
const only = process.argv[3] || 'all';
const DL = `${OUT}/downloads-m6`;
rmSync(DL, { recursive: true, force: true });
mkdirSync(DL, { recursive: true });
const BASE = process.env.BASE || 'http://127.0.0.1:5199';
const results = [];
const ok = (name, cond, detail = '') => results.push(`${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ` (${detail})` : ''}`);
const profile = `${OUT}/profile-m6`;
rmSync(profile, { recursive: true, force: true });
const b = await launch({ profile, port: 9349 });
const clickText = (sel, text) => b.eval(`(() => { const el = [...document.querySelectorAll(${JSON.stringify(sel)})].find(x => x.textContent.trim().startsWith(${JSON.stringify(text)})); if (!el) throw new Error('no ' + ${JSON.stringify(text)}); el.click(); return true; })()`);
try {
  await b.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: (process.platform === 'win32' ? DL.replace(/\//g, '\\') : DL) });
  await b.goto(`${BASE}/studio`);
  await b.waitFor(`!!document.querySelector('canvas')`);
  if (only === 'all' || only === 'sweep') {
    // Every existing template, video and graphics: it loads and draws, or says honestly why not.
    const tpls = await b.eval(`import('/src/studio/registry.js').then(m => m.TEMPLATES.filter(t => t.group !== 'forecast').map(t => [t.id, t.label, t.group]))`);
    for (const [id, label, group] of tpls) {
      await clickText('[role=tab]', group === 'posts' ? 'Graphics' : 'Video');
      await b.sleep(300);
      const before = b.errors.length;
      await b.eval(`(() => { const el = [...document.querySelectorAll('nav button')].find(x => x.querySelector('span')?.textContent === ${JSON.stringify(label)}); el.click(); })()`);
      let state = 'timeout';
      for (let i = 0; i < 120; i++) {
        await b.sleep(500);
        state = await b.eval(`(() => { const p = document.querySelector('[aria-label=Preview]').innerText; if (/Loading/.test(p)) return 'loading'; const v = window.__studio?.video; if (v?.error) return 'error: ' + v.error; if (v?.draw) return 'ok'; const m = p.match(/[^\\n]*(couldn|No |returned|isn)[^\\n]*/); return m ? 'error: ' + m[0] : 'loading'; })()`);
        if (state !== 'loading') break;
      }
      const errs = b.errors.slice(before).filter((e) => !String(e).includes('OneSignal'));
      ok(`${group === 'posts' ? 'graphic' : 'video'} "${label}": ${state.slice(0, 90)}`, state !== 'timeout' && state !== 'loading' && !errs.length, errs[0] || '');
    }
    // A graphic saved as PNG (warnings and advisories; if none today, satellite).
    await clickText('[role=tab]', 'Graphics');
    for (const label of ['Satellite', 'Warnings & advisories']) {
      await b.eval(`[...document.querySelectorAll('nav button')].find(x => x.querySelector('span')?.textContent === ${JSON.stringify(label)}).click()`);
      await b.waitFor(`!!window.__studio?.video?.draw || !!window.__studio?.video?.error`, 60000).catch(() => {});
      if (await b.eval(`!!window.__studio?.video?.draw`)) break;
    }
    await b.waitFor(`[...document.querySelectorAll('button')].some(x => x.textContent.trim() === 'Save image' && !x.disabled)`, 60000).catch(() => {});
    await clickText('button', 'Save image');
    for (let i = 0; i < 60 && !readdirSync(DL).some((f) => f.endsWith('.png')); i++) await b.sleep(250);
    const png = readdirSync(DL).find((f) => f.endsWith('.png'));
    ok('an existing graphic still saves as PNG', !!png && readFileSync(`${DL}/${png}`).readUInt32BE(16) === 1080, png || 'none');
  }
  if (only === 'all' || only === 'video') {
    // A real MP4 from a history video (data in this site's files).
    await clickText('[role=tab]', 'Video');
    await b.eval(`[...document.querySelectorAll('nav button')].find(x => x.querySelector('span')?.textContent === 'Top 3 tornado-warned states').click()`);
    await b.waitFor(`[...document.querySelectorAll('button')].some(x => x.textContent.trim() === 'Save video' && !x.disabled)`, 90000);
    await clickText('button', 'Save video');
    const t0 = Date.now();
    for (let i = 0; i < 600 && !readdirSync(DL).some((f) => /\.(mp4|webm)$/.test(f)); i++) await b.sleep(500);
    const vid = readdirSync(DL).find((f) => /\.(mp4|webm)$/.test(f));
    ok('an existing video still saves (MP4)', !!vid && statSync(`${DL}/${vid}`).size > 100000, `${vid || 'none'} ${vid ? Math.round(statSync(`${DL}/${vid}`).size / 1024) + ' KB' : ''} in ${Math.round((Date.now() - t0) / 1000)} s`);
  }
  if (only === 'all' || only === 'perf') {
    // Heavy geometry: 300 areas of 300 points (90,000 points).
    await clickText('[role=tab]', 'Custom forecasts');
    await b.waitFor(`!!window.__fx?.getDoc()`);
    await clickText('nav button', 'Snowfall accumulation');
    await b.waitFor(`__fx.getDoc()?.kind === 'fSnow' && !!document.querySelector('canvas[aria-label^="Forecast map"]')`);
    const made = await b.eval(`(async () => {
      const M = __fx.lib;
      const d = __fx.getDoc();
      const features = [];
      for (let i = 0; i < 300; i++) {
        const cx = -120 + (i % 20) * 2.7, cy = 28 + Math.floor(i / 20) * 1.3, ring = [];
        for (let j = 0; j < 300; j++) { const a = j / 300 * Math.PI * 2; const r = 0.5 + 0.08 * Math.sin(a * 7); ring.push([+(cx + Math.cos(a) * r).toFixed(6), +(cy + Math.sin(a) * r * 0.8).toFixed(6)]); }
        ring.push(ring[0].slice());
        features.push(M.newFeature('zone', { type: 'Polygon', coordinates: [ring] }, { category: d.categories[i % 5].id, smooth: i % 3 === 0 }));
      }
      __fx.setDoc({ ...d, features });
      return JSON.stringify(features).length;
    })()`);
    await b.sleep(1500);
    const drawMs = await b.eval(`(() => { const t = []; for (let i = 0; i < 10; i++) { const d = __fx.getDoc(); __fx.setDoc({ ...d, features: d.features.slice() }); const t0 = performance.now(); __studio.drawAt(0); t.push(performance.now() - t0); } t.sort((a, b) => a - b); return t[5]; })()`);
    ok('300 areas, 90,000 points: a full redraw of the forecast', drawMs < 120, `${drawMs.toFixed(1)} ms median, ${Math.round(made / 1024)} KB of geometry`);
    // Dragging a point: time from pointer move to the next painted frame.
    await b.eval(`window.lp = async (lon, lat) => { const { M, cam } = __fx.view(); const f = __fx.lib.lonLatToFrame([lon, lat], cam, M); const c = document.querySelector('canvas[aria-label^="Forecast map"]'); const r = c.getBoundingClientRect(); return [r.left + f[0] / c.width * r.width, r.top + f[1] / c.height * r.height]; }`);
    const f0 = await b.eval(`__fx.getDoc().features[45]`);
    await b.eval(`__fx.editor.select('${f0.id}')`);
    await b.sleep(300);
    const v = f0.geometry.coordinates[0][0];
    const start = await b.eval(`lp(${v[0]}, ${v[1]})`);
    await b.mouse('mouseMoved', start[0], start[1], { buttons: 0 });
    await b.mouse('mousePressed', start[0], start[1]);
    const times = [];
    for (let i = 1; i <= 20; i++) {
      const t0 = Date.now();
      await b.mouse('mouseMoved', start[0] + i * 2, start[1] + i, { buttons: 1 });
      await b.eval(`new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))`);
      times.push(Date.now() - t0);
    }
    await b.mouse('mouseReleased', start[0] + 40, start[1] + 20);
    times.sort((a, b) => a - b);
    const moved = await b.eval(`__fx.getDoc().features[45].geometry.coordinates[0][0][0] !== ${v[0]}`);
    ok('dragging a point with 90,000 points on the map stays responsive', moved && times[10] < 100, `${times[10]} ms median per move (incl. 2 frames), slowest ${times[19]} ms`);
    // Undo of a big document.
    const t0 = Date.now();
    await b.key('z', { modifiers: 2 });
    await b.sleep(50);
    ok('undo with a big forecast', Date.now() - t0 < 1500 && (await b.eval(`__fx.getDoc().features[45].geometry.coordinates[0][0][0] === ${v[0]}`)), `${Date.now() - t0} ms`);
  }
  const errs = b.errors.filter((e) => !String(e).includes('OneSignal'));
  ok('no page errors overall', errs.length === 0, errs.slice(0, 3).join(' | '));
} catch (err) {
  results.push(`FAIL crashed: ${err.message}`);
} finally {
  b.close();
}
console.log(results.join('\n'));
