import { launch } from './cdp.mjs';
import { rmSync, writeFileSync } from 'node:fs';
const OUT = process.argv[2];
const BASE = process.env.BASE || 'http://127.0.0.1:5199';
const results = [];
const ok = (name, cond, detail = '') => results.push(`${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ` (${detail})` : ''}`);
const profile = `${OUT}/profile-m3`;
rmSync(profile, { recursive: true, force: true });
const b = await launch({ profile, port: 9344 });
const clickText = (sel, text) => b.eval(`(() => { const el = [...document.querySelectorAll(${JSON.stringify(sel)})].find(x => x.textContent.trim().startsWith(${JSON.stringify(text)})); if (!el) throw new Error('no ' + ${JSON.stringify(text)}); el.click(); return true; })()`);
const lp = (lon, lat) => b.eval(`lp(${lon}, ${lat})`);
const doc = () => b.eval(`__fx.getDoc()`);
const last = async () => (await doc()).features.at(-1);
async function setup() {
  await b.eval(`window.lp = async (lon, lat) => { const P = await import('/src/studio/projection.js'); const { M, cam } = __fx.view(); const f = P.lonLatToFrame([lon, lat], cam, M); const c = document.querySelector('canvas[aria-label^="Forecast map"]'); const r = c.getBoundingClientRect(); return [r.left + f[0] / c.width * r.width, r.top + f[1] / c.height * r.height]; }`);
}
// A wobbly circle of client points around a lon/lat.
async function ring(lon, lat, rDeg, n, wobble = 0) {
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * 2 * Math.PI;
    const r = rDeg * (1 + (i % 2 ? wobble : -wobble));
    pts.push(await lp(lon + Math.cos(a) * r * 1.3, lat + Math.sin(a) * r));
  }
  return pts;
}
const shoelace = (pts) => Math.abs(pts.reduce((s, p, i) => { const q = pts[(i + 1) % pts.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2);

try {
  await b.goto(`${BASE}/studio`);
  await b.waitFor(`[...document.querySelectorAll('[role=tab]')].some(t => t.textContent.includes('Custom forecasts'))`);
  await clickText('[role=tab]', 'Custom forecasts');
  await b.waitFor(`!!window.__fx?.getDoc()`);
  await clickText('nav button', 'Rainfall accumulation');
  await b.waitFor(`__fx.getDoc()?.kind === 'fRain'`);
  await b.eval(`__fx.setDoc({ ...__fx.getDoc(), view: { w: -100, e: -86, s: 33, n: 43 } })`);
  await b.waitFor(`!!document.querySelector('canvas[aria-label^="Forecast map"]')`);
  await setup();
  await b.sleep(500);
  const P = `import('/src/studio/projection.js')`;
  // Freehand area: drawn area kept, fewer points.
  await b.eval(`__fx.setSettings({ category: __fx.getDoc().categories[2].id, smoothing: 2, detail: 1.5 })`);
  await b.key('f');
  const stroke = await ring(-93, 38, 2, 90, 0.015);
  await b.drag(stroke);
  await b.sleep(300);
  let f = await last();
  ok('freehand area becomes an area', f?.properties.role === 'zone' && f.geometry.type === 'Polygon', f?.geometry.type);
  ok('freehand area takes the chosen category', f.properties.category === (await doc()).categories[2].id);
  const nPts = f.geometry.coordinates[0].length;
  ok('freehand area is simplified', nPts < 70, `${nPts} points from ${stroke.length}`);
  // Compare areas on screen: the stroke's vs the stored shape's.
  const drawnArea = shoelace(stroke);
  const storedClient = await b.eval(`Promise.all(__fx.getDoc().features.at(-1).geometry.coordinates[0].map(p => lp(p[0], p[1])))`);
  const ratio = shoelace(storedClient) / drawnArea;
  ok('freehand area keeps the drawn area (within 3%)', Math.abs(ratio - 1) < 0.03, ratio.toFixed(4));
  // Freehand line.
  await b.key('d');
  const line = [];
  for (let i = 0; i <= 40; i++) line.push(await lp(-98 + i * 0.1, 41 + Math.sin(i / 6) * 0.4));
  await b.drag(line);
  await b.sleep(250);
  f = await last();
  ok('freehand line becomes a line', f.properties.role === 'line' && f.geometry.type === 'LineString' && f.geometry.coordinates.length < 41, `${f.geometry.coordinates.length} points`);
  // Smooth contour: closed -> area, open -> line, both smooth.
  await b.key('c');
  await b.drag(await ring(-89.5, 36, 1.2, 50, 0));
  await b.sleep(250);
  f = await last();
  ok('a contour that comes back to its start is a smooth area', f.properties.role === 'zone' && f.properties.smooth === true);
  const open = [];
  for (let i = 0; i <= 30; i++) open.push(await lp(-99 + i * 0.15, 35 + Math.cos(i / 5) * 0.5));
  await b.drag(open);
  await b.sleep(250);
  f = await last();
  ok('an open contour is a smooth line', f.properties.role === 'line' && f.properties.smooth === true);
  // Label: placed, its words field takes focus, typing changes it.
  await b.key('t');
  {
    const [x, y] = await lp(-92, 42);
    await b.click(x, y);
  }
  await b.sleep(400);
  f = await last();
  ok('label placed at the click', f.properties.role === 'text' && Math.abs(f.geometry.coordinates[0] + 92) < 0.05 && Math.abs(f.geometry.coordinates[1] - 42) < 0.05, JSON.stringify(f.geometry.coordinates));
  ok('its words field is ready to type in', await b.eval(`document.activeElement?.getAttribute('aria-label') === 'Label words'`));
  await b.send('Input.insertText', { text: 'Heaviest rain' });
  await b.sleep(300);
  ok('typing sets the label', (await last()).properties.text === 'Heaviest rain', (await last()).properties.text);
  await b.eval(`document.activeElement.blur()`);
  // Point.
  await b.key('m');
  {
    const [x, y] = await lp(-87.6, 41.9);
    await b.click(x, y);
  }
  await b.sleep(250);
  ok('point placed', (await last()).properties.role === 'point');
  await b.eval(`document.activeElement?.blur()`);
  // Arrow: tail to tip.
  await b.key('a');
  {
    const a1 = await lp(-97, 36);
    const a2 = await lp(-94, 37.5);
    await b.drag([a1, [(a1[0] + a2[0]) / 2, (a1[1] + a2[1]) / 2], a2]);
  }
  await b.sleep(250);
  f = await last();
  ok('arrow from tail to tip', f.properties.role === 'arrow' && Math.abs(f.geometry.coordinates[0][0] + 97) < 0.05 && Math.abs(f.geometry.coordinates[1][0] + 94) < 0.05, JSON.stringify(f.geometry.coordinates));
  // Circle: radius is the ground distance to where you let go.
  await b.key('o');
  {
    const c1 = await lp(-91, 35);
    const c2 = await lp(-90, 35);
    await b.drag([c1, [(c1[0] + c2[0]) / 2, c1[1]], c2]);
  }
  await b.sleep(250);
  f = await last();
  const want = await b.eval(`import('/src/studio/forecast/geo.js').then(G => G.distance([-91, 35], [-90, 35]))`);
  ok('circle radius is the distance on the ground (1 degree of longitude at 35N)', f.properties.role === 'circle' && Math.abs(f.properties.radius - want) / want < 0.01, `${f.properties.radius} m vs ${Math.round(want)} m`);
  // Lock: can't be picked on the map. Hide: not drawn or picked.
  const circleId = f.id;
  await b.eval(`__fx.setDoc({ ...__fx.getDoc(), features: __fx.getDoc().features.map(x => x.id === '${circleId}' ? { ...x, properties: { ...x.properties, locked: true } } : x) })`);
  await b.key('v');
  await b.eval(`__fx.editor.select(null)`);
  {
    const [x, y] = await lp(-91, 35);
    await b.click(x, y);
  }
  await b.sleep(200);
  ok('a locked shape is not picked on the map', (await b.eval(`__fx.editor.state.sel`)) !== circleId);
  // Duplicate and delete with keys.
  await b.eval(`__fx.editor.select(__fx.getDoc().features[0].id)`);
  const n0 = (await doc()).features.length;
  await b.key('d', { modifiers: 2 });
  await b.sleep(200);
  ok('Ctrl+D duplicates the selected shape', (await doc()).features.length === n0 + 1);
  await b.key('Delete');
  await b.sleep(200);
  ok('Delete removes it', (await doc()).features.length === n0);
  // Arrow keys nudge.
  {
    const id = (await doc()).features[0].id;
    await b.eval(`__fx.editor.select('${id}')`);
    const before = (await doc()).features[0].geometry.coordinates[0][0][0];
    await b.key('ArrowRight', { modifiers: 8 });
    await b.sleep(150);
    const after = (await doc()).features[0].geometry.coordinates[0][0][0];
    ok('Shift+Arrow nudges the selection', after > before, `${before} -> ${after}`);
  }
  await b.eval(`__fx.editor.select(null)`);
  await b.sleep(300);
  const png = await b.eval(`document.querySelector('canvas[aria-label^="Forecast map"]').toDataURL('image/png')`);
  writeFileSync(`${OUT}/m3-tools.png`, Buffer.from(png.split(',')[1], 'base64'));
  // Every template opens and draws.
  const tpls = await b.eval(`import('/src/studio/forecast/model.js').then(m => m.FORECAST_TEMPLATES.map(t => [t.id, t.label]))`);
  for (const [id, label] of tpls) {
    await clickText('nav button', label);
    await b.waitFor(`__fx.getDoc()?.kind === '${id}' && !!document.querySelector('canvas[aria-label^="Forecast map"]')`);
    await b.sleep(250);
    const st = await b.eval(`({ title: __fx.getDoc().title, cats: __fx.getDoc().categories.length, tool: __fx.editor.state.tool, n: __fx.getDoc().features.length, err: document.querySelector('[aria-label=Preview]').innerText.includes('rror') })`);
    ok(`template "${label}" ${id === 'fRain' ? 'keeps what was drawn there this session' : 'opens empty with its categories'}`, (id === 'fRain' ? st.n > 0 : st.n === 0) && !st.err && (id === 'fBlank' || id === 'fSurface' || st.cats > 0), JSON.stringify(st));
  }
  ok('Highs and lows starts on the temperature tool', await b.eval(`(async () => { [...document.querySelectorAll('nav button')].find(x => x.textContent.startsWith('Highs and lows')).click(); await new Promise(r => setTimeout(r, 400)); return __fx.editor.state.tool === 'temp'; })()`));
  ok('switching back to Rainfall keeps the forecast you drew there', await b.eval(`(async () => { [...document.querySelectorAll('nav button')].find(x => x.textContent.startsWith('Rainfall accumulation')).click(); await new Promise(r => setTimeout(r, 400)); return __fx.getDoc().features.length > 5; })()`));
  const errs = b.errors.filter((e) => !String(e).includes('OneSignal'));
  ok('no page errors', errs.length === 0, errs.slice(0, 3).join(' | '));
} catch (err) {
  results.push(`FAIL crashed: ${err.message}`);
} finally {
  b.close();
}

// ---------- a phone: touch drawing and two-finger zoom
const m = await launch({ profile: `${OUT}/profile-m3m`, port: 9345, mobile: true });
try {
  await m.goto(`${BASE}/studio`);
  await m.waitFor(`[...document.querySelectorAll('[role=tab]')].some(t => t.textContent.includes('Custom forecasts'))`);
  await m.eval(`[...document.querySelectorAll('[role=tab]')].find(t => t.textContent.includes('Custom forecasts')).click()`);
  await m.waitFor(`!!window.__fx?.getDoc() && !!document.querySelector('canvas[aria-label^="Forecast map"]')`);
  await m.eval(`__fx.setDoc({ ...__fx.getDoc(), view: { w: -100, e: -86, s: 33, n: 43 } })`);
  await m.eval(`window.lp = async (lon, lat) => { const P = await import('/src/studio/projection.js'); const { M, cam } = __fx.view(); const f = P.lonLatToFrame([lon, lat], cam, M); const c = document.querySelector('canvas[aria-label^="Forecast map"]'); c.scrollIntoView({ block: 'center' }); const r = c.getBoundingClientRect(); return [r.left + f[0] / c.width * r.width, r.top + f[1] / c.height * r.height]; }`);
  await m.sleep(500);
  const mlp = (lon, lat) => m.eval(`lp(${lon}, ${lat})`);
  const layout = await m.eval(`(() => { const c = document.querySelector('canvas[aria-label^="Forecast map"]').getBoundingClientRect(); const tb = document.querySelector('[role=toolbar]').getBoundingClientRect(); return { canvasW: c.width, toolbarW: tb.width, pageW: document.documentElement.scrollWidth }; })()`);
  ok('phone: the map and toolbar fit the screen width', layout.canvasW <= 390 && layout.toolbarW <= 390 && layout.pageW <= 392, JSON.stringify(layout));
  await m.eval(`__fx.editor.setTool('freehand')`);
  const pts = [];
  for (let i = 0; i <= 40; i++) {
    const a = (i / 40) * Math.PI * 2;
    pts.push(await mlp(-93 + Math.cos(a) * 2.5, 38 + Math.sin(a) * 2));
  }
  await m.touch('touchStart', [pts[0]]);
  for (const p of pts.slice(1)) await m.touch('touchMove', [p]);
  await m.touch('touchEnd', []);
  await m.sleep(400);
  const n1 = (await m.eval(`__fx.getDoc()`)).features.length;
  ok('phone: drawing an area with a finger', n1 === 1 && (await m.eval(`__fx.getDoc().features[0].properties.role`)) === 'zone');
  // Two fingers: the map zooms, nothing is drawn.
  const k0 = await m.eval(`__fx.view().cam.k`);
  const c = await mlp(-93, 38);
  await m.touch('touchStart', [[c[0] - 30, c[1]]]);
  await m.touch('touchStart', [[c[0] - 30, c[1]], [c[0] + 30, c[1]]]);
  for (let i = 1; i <= 8; i++) await m.touch('touchMove', [[c[0] - 30 - i * 8, c[1]], [c[0] + 30 + i * 8, c[1]]]);
  await m.touch('touchEnd', []);
  await m.sleep(400);
  const k1 = await m.eval(`__fx.view().cam.k`);
  ok('phone: pinching zooms the map', k1 > k0 * 1.5, `${k0.toFixed(1)} -> ${k1.toFixed(1)}`);
  ok('phone: pinching draws nothing', (await m.eval(`__fx.getDoc()`)).features.length === 1);
  await m.shot(`${OUT}/m3-phone.png`);
  const errs = m.errors.filter((e) => !String(e).includes('OneSignal'));
  ok('phone: no page errors', errs.length === 0, errs.slice(0, 3).join(' | '));
} catch (err) {
  results.push(`FAIL phone crashed: ${err.message}`);
} finally {
  m.close();
}
console.log(results.join('\n'));
