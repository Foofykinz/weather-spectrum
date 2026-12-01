import { launch } from './cdp.mjs';
const OUT = process.argv[2];
const BASE = process.env.BASE || 'http://127.0.0.1:5199';
const results = [];
const ok = (name, cond, detail = '') => results.push(`${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ` (${detail})` : ''}`);

const b = await launch({ profile: `${OUT}/profile-m1`, port: 9341 });
try {
  await b.goto(`${BASE}/studio`);
  await b.waitFor(`[...document.querySelectorAll('[role=tab]')].some(t => t.textContent.includes('Custom forecasts'))`);
  await b.eval(`[...document.querySelectorAll('[role=tab]')].find(t => t.textContent.includes('Custom forecasts')).click()`);
  await b.waitFor(`!!window.__fx && !!window.__fx.getDoc()`);
  await b.eval(`[...document.querySelectorAll('nav button')].find(x => x.textContent.startsWith('Severe weather outlook')).click()`);
  await b.waitFor(`__fx.getDoc()?.kind === 'fSevere'`);
  // Plain map, nothing over the areas we sample.
  await b.eval(`[...document.querySelectorAll('button')].find(x => x.textContent.trim() === 'Plain').click()`);
  await b.eval(`(() => { const d = __fx.getDoc(); __fx.setDoc({ ...d, map: { ...d.map, states: false, cities: false, stateLabels: false, interstates: false, highways: false, towns: false }, view: { w: -104, e: -92, s: 31, n: 40 } }); })()`);
  await b.waitFor(`!!document.querySelector('canvas[aria-label^="Forecast map"]')`);
  await b.sleep(800);
  // lon/lat -> client point (through the same projection the renderer uses).
  await b.eval(`window.lp = async (lon, lat) => { const P = await import('/src/studio/projection.js'); const { M, cam } = __fx.view(); const f = P.lonLatToFrame([lon, lat], cam, M); const c = document.querySelector('canvas[aria-label^="Forecast map"]'); const r = c.getBoundingClientRect(); return [r.left + f[0] / c.width * r.width, r.top + f[1] / c.height * r.height]; }`);
  await b.eval(`window.px = (x, y) => { const c = document.querySelector('canvas[aria-label^="Forecast map"]'); const r = c.getBoundingClientRect(); const d = c.getContext('2d').getImageData(Math.round((x - r.left) / r.width * c.width), Math.round((y - r.top) / r.height * c.height), 1, 1).data; return [d[0], d[1], d[2]]; }`);
  const lp = (lon, lat) => b.eval(`lp(${lon}, ${lat})`);
  const cat = await b.eval(`(() => { const d = __fx.getDoc(); const c = d.categories[1]; __fx.setSettings({ category: c.id }); return c; })()`);
  // Polygon tool, click 4 corners, close on the first.
  await b.key('p');
  const corners = [[-100, 34], [-96, 34], [-96, 37.5], [-100, 37.5]];
  for (const [lon, lat] of corners) {
    const [x, y] = await lp(lon, lat);
    await b.click(x, y);
    await b.sleep(120);
  }
  await b.sleep(420); // not a double click
  {
    const [x, y] = await lp(...corners[0]);
    await b.click(x, y);
  }
  await b.sleep(300);
  let doc = await b.eval(`__fx.getDoc()`);
  ok('a clicked polygon is created and closed', doc.features.length === 1 && doc.features[0].geometry.type === 'Polygon');
  const ring = doc.features[0].geometry.coordinates[0];
  ok('ring is closed (GeoJSON)', JSON.stringify(ring[0]) === JSON.stringify(ring[ring.length - 1]));
  const k = await b.eval(`__fx.view().cam.k`);
  const tolDeg = 1.5 / k; // 1.5 frame pixels in degrees of longitude
  const maxErr = Math.max(...corners.map((c) => Math.min(...ring.map((p) => Math.hypot(p[0] - c[0], p[1] - c[1])))));
  ok('vertices land where clicked (< 1.5 px)', maxErr < tolDeg * 1.5, `${maxErr.toFixed(5)} deg, 1 px = ${(1 / k).toFixed(5)} deg`);
  ok('new area takes the chosen category', doc.features[0].properties.category === cat.id);

  // Alignment: just inside and just outside the east edge, at several views and shapes.
  const probe = async (label) => {
    await b.sleep(250);
    const mid = await lp(-96, 35.75);
    const s = await b.eval(`(() => { const c = document.querySelector('canvas[aria-label^="Forecast map"]'); const r = c.getBoundingClientRect(); return c.width / r.width; })()`);
    const d = 5 / s; // 5 frame pixels
    const inside = await b.eval(`px(${mid[0] - d}, ${mid[1]})`);
    const outside = await b.eval(`px(${mid[0] + d}, ${mid[1]})`);
    const isFill = (c) => c[0] > 110 && c[1] > 90 && c[2] < 120;
    ok(`aligned: ${label}`, isFill(inside) && !isFill(outside), `in ${inside} out ${outside}`);
  };
  await b.eval(`__fx.editor.select(null)`);
  await probe('as drawn');
  // Zoom in around the edge with the wheel (zooms about the pointer).
  for (const [z, label] of [[-400, 'zoomed in'], [-500, 'zoomed in more'], [900, 'zoomed back out']]) {
    const at = await lp(-96, 35.75);
    await b.mouse('mouseWheel', at[0] + 30, at[1] + 20, { buttons: 0, deltaX: 0, deltaY: z });
    await probe(`${label} (k ${(await b.eval('__fx.view().cam.k')).toFixed(1)})`);
  }
  // Pan with the Move tool.
  await b.key('h');
  const from = await lp(-98, 35.75);
  await b.drag([from, [from[0] - 60, from[1] + 25], [from[0] - 120, from[1] + 40]]);
  await probe('after panning');
  await b.key('v');
  // Every shape.
  for (const [name, label] of [['Square 1:1', '1:1'], ['Vertical 9:16', '9:16'], ['Landscape 16:9', '16:9'], ['Portrait 4:5', '4:5']]) {
    await b.eval(`[...document.querySelectorAll('[role=radio]')].find(x => x.textContent.startsWith(${JSON.stringify(name)})).click()`);
    await b.sleep(700);
    const size = await b.eval(`(() => { const c = document.querySelector('canvas[aria-label^="Forecast map"]'); return c.width + 'x' + c.height; })()`);
    await probe(`shape ${label} ${size}`);
  }
  await b.shot(`${OUT}/m1-drawn.png`);

  // Vertex editing: select, drag a corner, insert a point, remove a point.
  {
    const c = await lp(-98, 35.75);
    await b.click(c[0], c[1]);
    await b.sleep(200);
    const sel = await b.eval(`__fx.editor.state.sel`);
    ok('clicking inside selects the area', sel === doc.features[0].id);
    const ne = await lp(-96, 37.5);
    const to = await lp(-95, 38.5);
    await b.drag([ne, [(ne[0] + to[0]) / 2, (ne[1] + to[1]) / 2], to]);
    await b.sleep(200);
    doc = await b.eval(`__fx.getDoc()`);
    const r2 = doc.features[0].geometry.coordinates[0];
    const kk = await b.eval('__fx.view().cam.k');
    const moved = r2.some((p) => Math.hypot(p[0] + 95, p[1] - 38.5) < 3 / kk);
    ok('dragging a point moves it to the pointer', moved, JSON.stringify(r2.slice(0, 4)));
    const n0 = r2.length;
    // The middle of the south edge.
    const sw = await lp(-100, 34);
    const se = await lp(-96, 34);
    const mid = [(sw[0] + se[0]) / 2, (sw[1] + se[1]) / 2];
    await b.drag([mid, [mid[0], mid[1] + 15], [mid[0], mid[1] + 30]]);
    await b.sleep(200);
    doc = await b.eval(`__fx.getDoc()`);
    ok('dragging an edge middle adds a point', doc.features[0].geometry.coordinates[0].length === n0 + 1);
    // Alt-click that new point removes it.
    const np = [mid[0], mid[1] + 30];
    await b.click(np[0], np[1], { modifiers: 1 });
    await b.sleep(200);
    doc = await b.eval(`__fx.getDoc()`);
    ok('alt-clicking a point removes it', doc.features[0].geometry.coordinates[0].length === n0);
    // Move the whole shape.
    const body = await lp(-98.5, 35);
    const before = doc.features[0].geometry.coordinates[0][0];
    await b.drag([body, [body[0] + 20, body[1]], [body[0] + 40, body[1]]]);
    await b.sleep(200);
    doc = await b.eval(`__fx.getDoc()`);
    const after = doc.features[0].geometry.coordinates[0][0];
    ok('dragging the body moves the whole area east', after[0] > before[0] && Math.abs(after[1] - before[1]) < 1e-6, `${before} -> ${after}`);
  }
  // Undo and redo (Studio's history).
  {
    const g1 = JSON.stringify((await b.eval(`__fx.getDoc()`)).features[0].geometry);
    await b.eval(`document.activeElement?.blur()`);
    await b.key('z', { modifiers: 2 });
    await b.sleep(400);
    const g0 = JSON.stringify((await b.eval(`__fx.getDoc()`)).features[0]?.geometry);
    ok('undo takes back the move', g0 !== g1);
    await b.key('z', { modifiers: 2 | 8 });
    await b.sleep(400);
    const g2 = JSON.stringify((await b.eval(`__fx.getDoc()`)).features[0]?.geometry);
    ok('redo puts it back', g2 === g1);
  }
  // Escape cancels a polygon in progress; Ctrl+Z inside a draft takes back a point.
  {
    await b.eval(`__fx.setDoc({ ...__fx.getDoc(), view: { w: -106, e: -92, s: 30, n: 41 } })`);
    await b.sleep(300);
    await b.key('p');
    for (const [lon, lat] of [[-103, 32], [-101, 32], [-101, 33]]) {
      const [x, y] = await lp(lon, lat);
      await b.click(x, y);
      await b.sleep(150);
    }
    let n = await b.eval(`__fx.editor.state.draft?.pts.length`);
    ok('draft has 3 points', n === 3, await b.eval(`JSON.stringify({ tool: __fx.editor.state.tool, d: __fx.editor.state.draft, n: __fx.getDoc().features.length, view: __fx.getDoc().view })`));
    await b.key('z', { modifiers: 2 });
    n = await b.eval(`__fx.editor.state.draft?.pts.length`);
    ok('Ctrl+Z while drawing removes the last point', n === 2);
    const count = (await b.eval(`__fx.getDoc()`)).features.length;
    await b.key('Escape');
    ok('Escape cancels the draft', (await b.eval(`__fx.editor.state.draft`)) === null && (await b.eval(`__fx.getDoc()`)).features.length === count);
  }
  // A bowtie becomes two areas.
  {
    for (const [lon, lat] of [[-103.5, 38], [-101.5, 39.5], [-101.5, 38], [-103.5, 39.5]]) {
      const [x, y] = await lp(lon, lat);
      await b.click(x, y);
      await b.sleep(150);
    }
    await b.key('Enter');
    await b.sleep(300);
    doc = await b.eval(`__fx.getDoc()`);
    const last = doc.features[doc.features.length - 1];
    ok('a crossing outline is split into separate areas', last.geometry.type === 'MultiPolygon' && last.geometry.coordinates.length === 2, last.geometry.type);
  }
  // Delete with the key.
  {
    const n = (await b.eval(`__fx.getDoc()`)).features.length;
    await b.key('v');
    await b.key('Delete');
    await b.sleep(200);
    ok('Delete removes the selected shape', (await b.eval(`__fx.getDoc()`)).features.length === n - 1);
  }
  await b.shot(`${OUT}/m1-final.png`);
  const errs = b.errors.filter((e) => !String(e).includes('OneSignal'));
  ok('no page errors', errs.length === 0, errs.slice(0, 3).join(' | '));
} catch (err) {
  results.push(`FAIL crashed: ${err.message}`);
} finally {
  b.close();
}
console.log(results.join('\n'));
