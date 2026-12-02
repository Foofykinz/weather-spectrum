// Browser tests for what the December 2026 audit corrected (docs/studio-audit.md):
// incremental undo, radar choices in saved projects, media let go when
// unused, reference layers never saved half-loaded, lazily loaded parts.
// node scripts/e2e/studio-audit.mjs <scratch folder>   (dev server on 5199, see README.md)
import { launch } from './cdp.mjs';
import { rmSync } from 'node:fs';

const OUT = process.argv[2];
const BASE = process.env.BASE || 'http://127.0.0.1:5199';
const results = [];
const ok = (name, cond, detail = '') => results.push(`${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ` (${detail})` : ''}`);
const profile = `${OUT}/profile-audit`;
rmSync(profile, { recursive: true, force: true });
const b = await launch({ profile, port: 9371 });
const clickText = (sel, text) => b.eval(`(() => { const el = [...document.querySelectorAll(${JSON.stringify(sel)})].find(x => x.textContent.trim().startsWith(${JSON.stringify(text)})); if (!el) throw new Error('no ' + ${JSON.stringify(text)}); el.click(); return true; })()`);
const pickTemplate = (label) => b.eval(`[...document.querySelectorAll('nav button')].find(x => x.querySelector('span')?.textContent === ${JSON.stringify(label)}).click()`);
const setInput = (sel, value) => b.eval(`(() => { const i = document.querySelector(${JSON.stringify(sel)}); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(i, ${JSON.stringify(value)}); i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true })); })()`);
const histBytes = () =>
  b.eval(`(() => { const h = __studio.hist(); const seen = new Set(); let n = 0; const add = (s) => { if (!seen.has(s)) { seen.add(s); n += s.length; } }; for (const e of [...h.past, ...h.future, h.last]) if (e) { add(e.skel); (e.f || []).forEach(add); e.l.forEach(add); } return n; })()`);

try {
  await b.goto(`${BASE}/studio`);
  await b.waitFor(`!!document.querySelector('canvas') && !!window.__studio?.hist`);

  // ---------- Incremental undo with a big forecast.
  await clickText('[role=tab]', 'Custom forecasts');
  await b.waitFor(`!!window.__fx?.getDoc()`);
  await clickText('nav button', 'Snowfall accumulation');
  await b.waitFor(`__fx.getDoc()?.kind === 'fSnow'`);
  await b.sleep(800);
  await b.eval(`(() => { const M = __fx.lib; const d = __fx.getDoc(); const features = []; for (let i = 0; i < 200; i++) { const ring = []; for (let j = 0; j < 300; j++) { const a = j / 300 * Math.PI * 2; ring.push([+(-118 + (i % 20) * 2.5 + Math.cos(a) * 0.5).toFixed(6), +(29 + Math.floor(i / 20) * 1.5 + Math.sin(a) * 0.4).toFixed(6)]); } ring.push(ring[0].slice()); features.push(M.newFeature('zone', { type: 'Polygon', coordinates: [ring] }, { category: d.categories[i % 5].id })); } __studio.markUser({ type: 'pointerdown' }); __fx.setDoc({ ...d, features }); })()`);
  await b.sleep(1200);
  const start = await b.eval(`JSON.stringify(__fx.getDoc())`);
  const bytes0 = await histBytes();
  for (let i = 0; i < 12; i++) {
    await b.eval(`(() => { __studio.markUser({ type: 'pointerdown' }); const d = __fx.getDoc(); const f = d.features[${i}]; __fx.setDoc({ ...d, features: d.features.map((g, j) => j === ${i} ? { ...f, geometry: { ...f.geometry, coordinates: [f.geometry.coordinates[0].map(([x, y]) => [x + 0.02, y])] } } : g) }); })()`);
    await b.sleep(60);
  }
  await b.sleep(900);
  const end = await b.eval(`JSON.stringify(__fx.getDoc())`);
  const steps = await b.eval(`__studio.hist().past.length`);
  const grew = (await histBytes()) - bytes0;
  ok('12 edits are 12 undo steps', steps >= 12, `${steps}`);
  ok('each undo step holds only what changed (under 60 KB a step here)', grew < 12 * 60 * 1024, `${Math.round(grew / 1024)} KB for 12 steps; the forecast is ${Math.round(start.length / 1024)} KB`);
  for (let i = 0; i < 12; i++) {
    await b.eval(`__studio.undo()`);
    await b.sleep(30);
  }
  await b.sleep(300);
  ok('undoing all 12 gives back the forecast exactly', (await b.eval(`JSON.stringify(__fx.getDoc())`)) === start);
  for (let i = 0; i < 12; i++) {
    await b.eval(`__studio.redo()`);
    await b.sleep(30);
  }
  await b.sleep(300);
  ok('redoing all 12 gives back every edit exactly', (await b.eval(`JSON.stringify(__fx.getDoc())`)) === end);
  // Ctrl+Z from the keyboard still goes through the same history.
  await b.key('z', { modifiers: 2 });
  await b.sleep(300);
  ok('Ctrl+Z undoes the last edit', (await b.eval(`__fx.getDoc().features[11].geometry.coordinates[0][0][0]`)) < JSON.parse(end).features[11].geometry.coordinates[0][0][0]);

  // ---------- A reference layer in the saved image is never saved half-loaded.
  await b.eval(`(() => { const M = __fx.lib; const d = __fx.getDoc(); const ring = [[-100, 35], [-95, 35], [-95, 39], [-100, 39], [-100, 35]]; __fx.setDoc({ ...d, features: [M.newFeature('zone', { type: 'Polygon', coordinates: [ring] }, { category: d.categories[1].id })] }); })()`);
  await clickText('button', 'Issued now');
  await b.sleep(150);
  await clickText('button', 'Valid from issue time');
  await b.sleep(150);
  await clickText('button', '24 hours');
  await b.sleep(400);
  await b.send('Fetch.enable', { patterns: [{ urlPattern: '*spc.noaa.gov*' }, { urlPattern: '*otlk*' }] }); // held: never answered
  await b.eval(`(() => { const d = __fx.getDoc(); __fx.setDoc({ ...d, refs: [{ id: 'spc-cat-1', on: true, opacity: 0.5, inExport: true }] }); })()`);
  await b.waitFor(`__fx.refStatus['spc-cat-1'] === 'loading'`, 10000).catch(() => {});
  const loadingNow = await b.eval(`__fx.refStatus['spc-cat-1'] === 'loading'`);
  await b.waitFor(`[...document.querySelectorAll('button')].some(x => x.textContent.trim() === 'Save image' && !x.disabled)`, 10000).catch(() => {});
  await clickText('button', 'Save image');
  await b.sleep(800);
  const said = await b.eval(`document.body.innerText.includes('is still loading. Wait for it')`);
  ok('saving waits while a reference layer for the image is still loading, and says why', loadingNow && said, loadingNow ? '' : 'the layer never showed as loading');
  await b.send('Fetch.disable');
  await b.eval(`(() => { const d = __fx.getDoc(); __fx.setDoc({ ...d, refs: [] }); })()`);

  // ---------- Radar choices are part of a saved project.
  await clickText('[role=tab]', 'Graphics');
  await b.sleep(300);
  await pickTemplate('Warning on radar');
  await b.sleep(500);
  await clickText('button', 'Past tornado warning');
  await b.waitFor(`!!document.querySelector('input[aria-label="Warning date"]')`);
  await setInput('input[aria-label="Warning date"]', '2023-03-31');
  await b.sleep(300);
  await clickText('button', 'Reflectivity and velocity');
  await b.sleep(300);
  await clickText('button', 'Save project');
  await b.waitFor(`document.body.innerText.includes('Saved')`);
  await b.sleep(1800);
  const saved = await b.eval(`import('/src/studio/projects.js').then(m => m.listProjects().then(l => Promise.all(l.map(p => m.getProject(p.id))))).then(l => l[0].state.data)`);
  ok('a saved "Warning on radar" project keeps the source, date and panels', saved.radarSrc === 'past' && saved.radarDate === '2023-03-31' && saved.radarPanes === 'both', JSON.stringify({ src: saved.radarSrc, date: saved.radarDate, panes: saved.radarPanes, prod: saved.radarProd }));
  await b.goto(`${BASE}/studio`);
  await b.waitFor(`[...document.querySelectorAll('button')].some(x => x.textContent.trim() === 'Projects')`);
  await clickText('button', 'Projects');
  await b.waitFor(`!!document.querySelector('[aria-label^="Open "]')`);
  await b.eval(`document.querySelector('[aria-label^="Open "]').click()`);
  await b.waitFor(`!!document.querySelector('input[aria-label="Warning date"]')`, 15000).catch(() => {});
  const back = await b.eval(`({ date: document.querySelector('input[aria-label="Warning date"]')?.value, both: [...document.querySelectorAll('button')].find(x => x.textContent.trim() === 'Reflectivity and velocity')?.className.includes('sky-400') })`);
  ok('opening it brings them back', back.date === '2023-03-31' && back.both, JSON.stringify(back));

  // ---------- Media: clip players and decoded sound let go when unused.
  await clickText('[role=tab]', 'Video');
  await pickTemplate('Top 3 tornado-warned states');
  await b.waitFor(`!!window.__studio?.video?.draw`, 90000);
  await b.sleep(1200);
  const clip = await b.eval(`(async () => {
    const { putMedia } = await import('/src/studio/audio.js');
    const c = document.createElement('canvas'); c.width = 320; c.height = 180; const g = c.getContext('2d');
    const rec = new MediaRecorder(c.captureStream(15), { mimeType: 'video/webm' }); const parts = []; rec.ondataavailable = (e) => parts.push(e.data);
    rec.start(); let f = 0; const id = setInterval(() => { g.fillStyle = 'hsl(' + (f++ * 20) + ',80%,50%)'; g.fillRect(0, 0, 320, 180); }, 60);
    await new Promise(r => setTimeout(r, 1500)); clearInterval(id); rec.stop(); await new Promise(r => rec.onstop = r);
    return putMedia(new Blob(parts, { type: 'video/webm' }), 'clip.webm');
  })()`);
  const layer = `{ id: 'Lc', type: 'clip', anchor: 'frame', mediaId: '${clip}', name: 'c', clipDur: 1.4, trimIn: 0, x: 0.5, y: 0.3, w: 0.4, h: 0.2, from: 0, to: 1.4, stroke: '#ffffff', strokeW: 5, shadow: true }`;
  await b.eval(`__studio.markUser({ type: 'pointerdown' }); __studio.setUserLayers((ls) => [...ls, ${layer}])`);
  await b.waitFor(`__studio.clipEls().get('${clip}')?.readyState >= 2`, 10000).catch(() => {});
  ok('a clip layer gets its player', await b.eval(`__studio.clipEls().get('${clip}')?.readyState >= 2`));
  await b.sleep(900);
  await b.eval(`__studio.markUser({ type: 'pointerdown' }); __studio.setUserLayers((ls) => ls.filter((l) => l.id !== 'Lc'))`);
  await b.sleep(900);
  ok('removing it lets its player and file go', await b.eval(`!__studio.clipEls().has('${clip}')`));
  await b.eval(`__studio.undo()`);
  await b.waitFor(`__studio.clipEls().get('${clip}')?.readyState >= 2`, 10000).catch(() => {});
  ok('undo brings the clip back, playable', await b.eval(`__studio.clipEls().get('${clip}')?.readyState >= 2`));
  const sound = await b.eval(`(async () => {
    const { putMedia } = await import('/src/studio/audio.js');
    const wav = (secs, f) => { const sr = 44100, n = sr * secs; const buf = new ArrayBuffer(44 + n * 4); const v = new DataView(buf); const s = (o, t) => [...t].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
      s(0, 'RIFF'); v.setUint32(4, 36 + n * 4, true); s(8, 'WAVE'); s(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 2, true); v.setUint32(24, sr, true); v.setUint32(28, sr * 4, true); v.setUint16(32, 4, true); v.setUint16(34, 16, true); s(36, 'data'); v.setUint32(40, n * 4, true);
      for (let i = 0; i < n; i++) { const x = Math.round(Math.sin(i * f / sr * 2 * Math.PI) * 8000); v.setInt16(44 + i * 4, x, true); v.setInt16(46 + i * 4, x, true); }
      return new Blob([buf], { type: 'audio/wav' }); };
    const out = []; for (let k = 0; k < 5; k++) out.push(await putMedia(wav(90, 200 + k * 40), 'song-' + k + '.wav')); return out;
  })()`);
  for (const id of sound) {
    await b.eval(`__studio.markUser({ type: 'pointerdown' }); __studio.setAudio({ music: { mediaId: '${id}', name: 'song', volume: 0.6, fadeIn: 0, fadeOut: 0, trim: 0, loop: false, duck: true } })`);
    await b.waitFor(`!!__studio.bufs()['${id}']?.buffer`, 30000);
  }
  await b.sleep(600);
  const held = await b.eval(`(() => { const all = Object.entries(__studio.bufs()).filter(([, x]) => x?.buffer); return { n: all.length, mb: all.reduce((n, [, x]) => n + x.buffer.length * x.buffer.numberOfChannels * 4, 0) / 1048576, inUse: all.some(([id]) => id === '${sound[4]}') }; })()`);
  ok('decoded sound stays within its memory budget, the song in use kept', held.inUse && held.mb <= 96e6 / 1048576 + 32, `${held.n} kept, ${held.mb.toFixed(0)} MB`);
  await b.eval(`__studio.undo()`);
  await b.waitFor(`!!__studio.bufs()['${sound[3]}']?.buffer`, 30000).catch(() => {});
  ok('undo back to an earlier song decodes it again when needed', await b.eval(`!!__studio.bufs()['${sound[3]}']?.buffer`));

  // ---------- Parts loaded on demand still open.
  await clickText('button', 'New kit');
  await b.waitFor(`!!document.querySelector('[role=dialog]')`, 10000).catch(() => {});
  ok('the brand kit editor (loaded when first opened) opens', await b.eval(`!!document.querySelector('[role=dialog]')`));
  await b.key('Escape');
} catch (err) {
  results.push(`FAIL crashed: ${err.stack || err.message}`);
} finally {
  const errs = b.errors.filter((e) => !String(e).includes('OneSignal') && !/Failed to load resource|net::ERR/.test(String(e)));
  ok('no page errors', errs.length === 0, errs.slice(0, 3).join(' | '));
  b.close();
}
console.log(results.join('\n'));
