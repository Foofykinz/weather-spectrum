// Milestone A (docs/studio-platform-plan.md): the composition renderer in the
// browser. Independent map panels (two and four in one composition) drawn
// with correct geography and clipping, never disturbing one another or the
// shared template layout; deterministic output; protected information drawn
// last; text never dropped; panel memory let go.
// node scripts/e2e/composition-a.mjs <scratch>   (dev server on 5199)
import { launch } from './cdp.mjs';
import { rmSync, writeFileSync } from 'node:fs';

const OUT = process.argv[2];
const BASE = process.env.BASE || 'http://127.0.0.1:5199';
const results = [];
const ok = (name, cond, detail = '') => results.push(`${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ` (${detail})` : ''}`);
const profile = `${OUT}/profile-comp-a`;
rmSync(profile, { recursive: true, force: true });
const b = await launch({ profile, port: 9395 });
try {
  await b.goto(`${BASE}/studio`);
  await b.waitFor(`!!document.querySelector('canvas')`);
  // The modules, the state outlines and helpers, in the page.
  await b.eval(`(async () => {
    const [D, C, R, P, K] = await Promise.all(['/src/studio/composition/document.js', '/src/studio/composition/commands.js', '/src/studio/composition/render.js', '/src/studio/projection.js', '/src/studio/canvas.js'].map((m) => import(m)));
    const states = K.worldStates(await (await fetch('/data/states.json')).json());
    await R.createMapPanels({ states: () => states }).ready(); // city names, in the renderer's own module
    // A red square of lon/lat on a panel (a stand-in for a weather layer).
    const square = (w, s, e, n, color) => ({ id: 'sq' + color, key: color, items: [{ rings: [[[w, s], [e, s], [e, n], [w, n], [w, s]].map(P.lonLatToWorld)] }], fill: () => color });
    window.T = { D, C, R, P, K, states, square, data: {} };
    T.make = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
    T.maps = () => R.createMapPanels({ states: () => states, data: (el) => T.data[el.id] || null });
    T.draw = (doc, maps = T.maps(), extra = {}) => { const c = T.make(doc.canvas.w, doc.canvas.h); const rc = R.createRenderContext({ ctx: c.getContext('2d'), mode: 'export', resources: { maps, ...extra } }); const rep = R.renderComposition(rc, doc); return { c, rep, maps }; };
    T.px = (c, x, y) => Array.from(c.getContext('2d').getImageData(Math.round(x), Math.round(y), 1, 1).data);
    T.at = (el, lonlat) => P.lonLatToFrame(lonlat, P.camForBox(el.map.view, el.box, 1), el.box);
    T.same = (a, b2) => { const A = a.getContext('2d').getImageData(0, 0, a.width, a.height).data, B = b2.getContext('2d').getImageData(0, 0, a.width, a.height).data; let n = 0; for (let i = 0; i < A.length; i++) if (A[i] !== B[i]) n++; return n; };
    return true;
  })()`);

  // ---------- Two panels: different regions and sizes side by side.
  const two = await b.eval(`(() => {
    const { D, C } = T;
    let doc = D.newComposition({ format: '16x9' });
    const left = D.newElement('map', { id: 'left', box: { x: 40, y: 140, w: 900, h: 880 }, map: { view: { w: -104, e: -92, s: 32, n: 41 }, basemap: 'plain', labels: true, roads: false, layers: [] }, style: { radius: 24, stroke: '#38bdf8', strokeW: 4 } });
    const right = D.newElement('map', { id: 'right', box: { x: 980, y: 140, w: 900, h: 600 }, map: { view: { w: -91, e: -80, s: 37, n: 44 }, basemap: 'plain', labels: true, roads: false, layers: [] }, style: { radius: 24, stroke: '#f97316', strokeW: 4 } });
    doc = C.applyCommand(doc, { type: 'add', elements: [left, right, D.newElement('text', { id: 'title', text: 'Reflectivity and velocity', box: { x: 40, y: 20, w: 1840, h: 100 }, style: { size: 64, align: 'left' } }), D.newElement('credit', { id: 'credit', text: 'Data: test pattern, not weather data.', box: { x: 980, y: 1000, w: 900, h: 50 } })] });
    T.data.left = { layers: [T.square(-99, 35, -97, 37, '#ff0000')] };
    T.data.right = { layers: [T.square(-86, 40, -84, 41.5, '#00ff00')] };
    window.TWO = doc;
    const { c, rep, maps } = T.draw(doc);
    window.TWOC = c;
    const L = doc.elements.find((e) => e.id === 'left'), Rt = doc.elements.find((e) => e.id === 'right');
    const inL = T.at(L, [-98, 36]), inR = T.at(Rt, [-85, 40.75]);
    // Where the left square would fall if the right panel used the left one's camera: not red there.
    return { red: T.px(c, ...inL), green: T.px(c, ...inR), gap: T.px(c, 960, 500), panels: maps.count(), overflow: rep.overflow.length, url: c.toDataURL('image/png') };
  })()`);
  writeFileSync(`${OUT}/comp-a-two-panels.png`, Buffer.from(two.url.split(',')[1], 'base64'));
  ok('panel 1 draws its own region: the red area lands on its lon/lat', two.red[0] > 200 && two.red[1] < 60, String(two.red));
  ok('panel 2 draws a different region at a different size: the green area lands on its lon/lat', two.green[1] > 200 && two.green[0] < 60, String(two.green));
  ok('the gap between panels stays background (panels are clipped to their boxes)', two.gap[0] === 11 && two.gap[1] === 18 && two.gap[2] === 32, String(two.gap));
  ok('one isolated renderer per panel', two.panels === 2);
  ok('panels label their own cities', await b.eval(`(() => { const L = TWO.elements.find((e) => e.id === 'left'); const p = T.at(L, [-97.52, 35.47]); const d = TWOC.getContext('2d').getImageData(p[0] - 4, p[1] - 4, 8, 8).data; let w = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 240 && d[i + 1] > 240 && d[i + 2] > 240) w++; return w > 3; })()`));

  // ---------- Clipping: a square half outside the panel is cut at its edge.
  const clip = await b.eval(`(() => {
    const L = TWO.elements.find((e) => e.id === 'left');
    T.data.left = { layers: [T.square(-110, 35, -99, 37, '#ff0000')] };
    const { c } = T.draw(TWO);
    const y = T.at(L, [-100, 36])[1];
    return { inside: T.px(c, L.box.x + 10, y), outside: T.px(c, L.box.x - 10, y) };
  })()`);
  ok('a layer reaching past a panel is cut at the panel edge', clip.inside[0] > 200 && clip.outside[0] < 40, `${clip.inside} / ${clip.outside}`);

  // ---------- Isolation: the shared template layout doesn't move panels; drawing order doesn't matter.
  const iso = await b.eval(`(() => {
    T.data.left = { layers: [T.square(-99, 35, -97, 37, '#ff0000')] };
    const maps = T.maps();
    T.K.setFrame('video');
    const a = T.draw(TWO, maps).c;
    T.K.setFrame('forecast'); T.K.setGraphicFormat('16x9'); T.K.setFrame('forecast');
    T.K.setCamAdjust((cam) => ({ ...cam, k: cam.k * 3 })); // a template's framing, as Studio sets it around a template draw
    const b2 = T.draw(TWO, maps).c;
    T.K.setCamAdjust(null);
    T.K.setGraphicFormat('4x5');
    // Only the right panel, then both: the left panel's pixels are the same either way.
    const onlyLeft = { ...TWO, elements: TWO.elements.filter((e) => e.id !== 'right') };
    const c3 = T.draw(onlyLeft).c;
    const L = TWO.elements.find((e) => e.id === 'left').box;
    const crop = (c) => c.getContext('2d').getImageData(L.x, L.y, L.w, L.h).data;
    const A = crop(a), B = crop(c3); let n = 0; for (let i = 0; i < A.length; i++) if (A[i] !== B[i]) n++;
    return { shared: T.same(a, b2), alone: n };
  })()`);
  ok('panels ignore the shared template layout and framing (same pixels whatever Studio last set)', iso.shared === 0, `${iso.shared} bytes differ`);
  ok('a panel draws the same with or without other panels', iso.alone === 0, `${iso.alone} bytes differ`);

  // ---------- Determinism: drawn twice, fresh resources each time.
  const det = await b.eval(`T.same(T.draw(TWO).c, T.draw(TWO).c)`);
  ok('the same composition draws the same pixels every time', det === 0, `${det} bytes differ`);

  // ---------- Resizing a panel keeps the geography: the square stays on its lon/lat.
  const resize = await b.eval(`(() => {
    const doc = T.C.applyCommand(TWO, { type: 'setBox', id: 'left', box: { x: 40, y: 140, w: 600, h: 880 } });
    const L = doc.elements.find((e) => e.id === 'left');
    const { c } = T.draw(doc);
    const p = T.at(L, [-98, 36]);
    const off = T.at(L, [-96.5, 36]);
    return { at: T.px(c, ...p), off: T.px(c, ...off), k: T.P.camForBox(L.map.view, L.box, 1).k };
  })()`);
  ok('a narrower panel still puts the area on its lon/lat (the camera refits, the geometry is unchanged)', resize.at[0] > 200 && resize.off[0] < 120, `${resize.at} / ${resize.off}`);

  // ---------- Four panels.
  const four = await b.eval(`(() => {
    const { D, C } = T;
    let doc = D.newComposition({ format: '1x1' });
    const views = [{ w: -104, e: -92, s: 32, n: 41 }, { w: -91, e: -80, s: 37, n: 44 }, { w: -125, e: -66.9, s: 24.4, n: 49.4 }, { w: -82, e: -70, s: 38, n: 46 }];
    const els = views.map((v, i) => D.newElement('map', { id: 'm' + i, box: { x: 20 + (i % 2) * 530, y: 120 + Math.floor(i / 2) * 470, w: 510, h: 450 }, map: { view: v, basemap: 'plain', labels: true, layers: [] }, style: { radius: 16, stroke: '#ffffff', strokeW: 2 } }));
    doc = C.applyCommand(doc, { type: 'add', elements: [...els, D.newElement('text', { text: 'Four regions', box: { x: 20, y: 20, w: 1040, h: 90 } })] });
    T.data.m2 = { layers: [T.square(-98, 35, -94, 39, '#ff0000')] }; // on the whole-US panel
    T.data.m0 = { layers: [T.square(-98, 35, -94, 39, '#ff0000')] }; // the same area on the Plains panel, bigger
    const { c, maps } = T.draw(doc);
    const P2 = T.at(els[2], [-96, 37]), P0 = T.at(els[0], [-96, 37]);
    // The same lon/lat area is bigger on the zoomed-in panel.
    const span = (el) => { const a = T.at(el, [-98, 37]), z = T.at(el, [-94, 37]); return z[0] - a[0]; };
    const out = { a: T.px(c, ...P2), b: T.px(c, ...P0), spanUS: span(els[2]), spanPlains: span(els[0]), count: maps.count(), mb: maps.bytes() / 1048576, url: c.toDataURL('image/png') };
    // Remove two panels: their renderers go at the next frame.
    const less = C.applyCommand(doc, { type: 'remove', ids: ['m1', 'm3'] });
    T.draw(less, maps);
    out.after = maps.count();
    out.mbAfter = maps.bytes() / 1048576;
    return out;
  })()`);
  writeFileSync(`${OUT}/comp-a-four-panels.png`, Buffer.from(four.url.split(',')[1], 'base64'));
  ok('four panels: the same area is in place on the US panel and on the zoomed-in panel', four.a[0] > 200 && four.b[0] > 200, `${four.a} / ${four.b}`);
  ok('four panels: zoomed-in panel shows it bigger', four.spanPlains > four.spanUS * 2, `${four.spanPlains.toFixed(0)} px vs ${four.spanUS.toFixed(0)} px`);
  ok('four panels: four renderers, their memory counted', four.count === 4 && four.mb > 5, `${four.count}, ${four.mb.toFixed(1)} MB`);
  ok('removed panels let go of their canvases', four.after === 2 && four.mbAfter < four.mb, `${four.after} left, ${four.mbAfter.toFixed(1)} MB`);

  // ---------- Protected information is drawn last: a box over the credit doesn't hide it.
  const prot = await b.eval(`(() => {
    const { D, C } = T;
    let doc = D.newComposition({ format: '4x5' });
    doc = C.applyCommand(doc, { type: 'add', elements: [D.newElement('credit', { id: 'cr', text: 'IIIIIIIIIIIIIIIIIIIIIIIIIIII', box: { x: 40, y: 1200, w: 1000, h: 80 }, style: { size: 60, color: '#ffffff' } }), D.newElement('rect', { id: 'cover', box: { x: 0, y: 1150, w: 1080, h: 200 }, style: { fill: '#ff0000', stroke: null, shadow: false } })] });
    const { c } = T.draw(doc);
    const d = c.getContext('2d').getImageData(40, 1200, 1000, 80).data; let white = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i] > 240 && d[i + 1] > 240 && d[i + 2] > 240) white++;
    return white;
  })()`);
  ok('a credit stays drawn over a box placed above it', prot > 500, `${prot} white pixels`);

  // ---------- Text: never dropped; overflow reported; shrink fits.
  const text = await b.eval(`(() => {
    const { D, C } = T;
    const long = 'A very long forecast headline that keeps going well past the width and height of its little box';
    let doc = D.newComposition({ format: '4x5' });
    doc = C.applyCommand(doc, { type: 'add', elements: [D.newElement('text', { id: 'w', text: long, box: { x: 40, y: 40, w: 400, h: 100 }, style: { size: 48, fit: 'wrap' } }), D.newElement('text', { id: 's', text: long, box: { x: 40, y: 400, w: 1000, h: 200 }, style: { size: 64, fit: 'shrink' } })] });
    const { c, rep } = T.draw(doc);
    const words = new Set(); const lines = rep.overflow.find((o) => o.id === 'w')?.lines || [];
    for (const l of lines) for (const w of l.split(' ')) words.add(w);
    // Ink below the wrap box: the overflow is drawn, not cut.
    const d = c.getContext('2d').getImageData(40, 160, 400, 300).data; let ink = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i] > 200) ink++;
    return { reported: rep.overflow.map((o) => o.id), allWords: long.split(' ').every((w) => words.has(w)), ink };
  })()`);
  ok('text too long for its box is reported, not dropped (every word laid out and drawn)', text.reported.includes('w') && text.allWords && text.ink > 200, JSON.stringify(text));
  ok('"shrink to fit" text fits without a report', !text.reported.includes('s'));

  // ---------- Rotation and groups render.
  const rot = await b.eval(`(() => {
    const { D, C } = T;
    let doc = D.newComposition({ format: '1x1' });
    doc = C.applyCommand(doc, { type: 'add', elements: [D.newElement('rect', { id: 'r', box: { x: 440, y: 140, w: 200, h: 800 }, rotation: 90, style: { fill: '#00ff00', stroke: null, shadow: false, radius: 0 } })] });
    const { c } = T.draw(doc);
    return { side: T.px(c, 200, 540), top: T.px(c, 540, 200) };
  })()`);
  ok('a rotated rectangle is drawn rotated (90°: a tall box becomes wide)', rot.side[1] > 200 && rot.top[1] < 60, `${rot.side} / ${rot.top}`);

  // ---------- Preview and export use the same pipeline: same pixels when nothing is missing.
  const parity = await b.eval(`(() => { const R = T.R; const mk = (mode) => { const c = T.make(1920, 1080); R.renderComposition(R.createRenderContext({ ctx: c.getContext('2d'), mode, resources: { maps: T.maps() } }), TWO); return c; }; return T.same(mk('preview'), mk('export')); })()`);
  ok('preview and export draw the same pixels', parity === 0, `${parity} bytes differ`);
} catch (err) {
  results.push(`FAIL crashed: ${err.stack || err.message}`);
} finally {
  const errs = b.errors.filter((e) => !String(e).includes('OneSignal'));
  ok('no page errors', errs.length === 0, errs.slice(0, 3).join(' | '));
  b.close();
}
console.log(results.join('\n'));
