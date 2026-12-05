// Milestone B (docs/studio-platform-plan.md): your elements in Studio as a
// composition. Old projects' layers look the same as elements (drawn by the
// old code and by the new renderer, compared pixel by pixel in every shape);
// adding, moving, resizing, rotating, marquee, group, typed numbers, keys,
// undo as one step per drag, saving and reopening.
// node scripts/e2e/composition-b.mjs <scratch>   (dev server on 5199)
import { launch } from './cdp.mjs';
import { rmSync, writeFileSync } from 'node:fs';

const OUT = process.argv[2];
const BASE = process.env.BASE || 'http://127.0.0.1:5199';
const results = [];
const ok = (name, cond, detail = '') => results.push(`${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ` (${detail})` : ''}`);
const profile = `${OUT}/profile-comp-b`;
rmSync(profile, { recursive: true, force: true });
const b = await launch({ profile, port: 9399 });
const clickText = (sel, text) => b.eval(`(() => { const el = [...document.querySelectorAll(${JSON.stringify(sel)})].find(x => x.textContent.trim().startsWith(${JSON.stringify(text)})); if (!el) throw new Error('no ' + ${JSON.stringify(text)}); el.click(); return true; })()`);
const pick = (label) => b.eval(`[...document.querySelectorAll('nav button')].find(x => x.querySelector('span')?.textContent === ${JSON.stringify(label)}).click()`);
const els = () => b.eval(`__studio.comp().elements.filter(e => e.type !== 'template')`);
const sel = () => b.eval(`__studio.compEditor.state.sel.slice()`);
// Canvas pixels -> screen points of the preview canvas.
await (async () => {})();
try {
  await b.goto(`${BASE}/studio`);
  await b.waitFor(`!!window.__studio?.compEditor`);

  // ---------- Old layers and their elements look the same, in every shape.
  const legacy = await b.eval(`(async () => {
    const [Ly, M, D, R, K] = await Promise.all(['/src/studio/layers.js', '/src/studio/composition/migrate.js', '/src/studio/composition/document.js', '/src/studio/composition/render.js', '/src/studio/canvas.js'].map((m) => import(m)));
    const img = await new Promise((r) => { const c = document.createElement('canvas'); c.width = 300; c.height = 150; const g = c.getContext('2d'); g.fillStyle = '#f97316'; g.fillRect(0, 0, 300, 150); g.fillStyle = '#1e3a8a'; g.fillRect(40, 30, 120, 60); const i = new Image(); i.onload = () => r(i); i.src = c.toDataURL(); });
    const layers = [
      { id: 'L1', type: 'text', anchor: 'frame', x: 0.1, y: 0.06, w: 0.8, h: 0.08, text: 'Severe storms tonight', size: 64, weight: 800, color: '#ffffff', align: 'center', opacity: 1, shadow: true },
      { id: 'L2', type: 'text', anchor: 'map', x: 0.05, y: 0.7, w: 0.5, h: 0.1, text: 'Left aligned\\nTwo lines', size: 40, weight: 600, color: '#fde047', align: 'left', fill: 'rgba(8,12,22,0.8)', radius: 12, opacity: 0.9, shadow: true },
      { id: 'L3', type: 'box', anchor: 'map', x: 0.3, y: 0.2, w: 0.35, h: 0.25, fill: 'rgba(8,12,22,0.6)', stroke: '#38bdf8', strokeW: 6, radius: 18, opacity: 1, shadow: true },
      { id: 'L4', type: 'circle', anchor: 'frame', x: 0.6, y: 0.5, w: 0.25, h: 0.14, fill: null, stroke: '#f43f5e', strokeW: 8, opacity: 1, shadow: true, ratio: 1 },
      { id: 'L5', type: 'arrow', anchor: 'frame', x: 0.2, y: 0.85, x2: 0.55, y2: 0.62, stroke: '#22c55e', strokeW: 12, w: 0, h: 0, opacity: 1, shadow: true },
      { id: 'L6', type: 'image', anchor: 'frame', x: 0.62, y: 0.12, w: 0.3, h: 0.1, mediaId: 'img', opacity: 1, shadow: true, ratio: 2 },
    ];
    const out = {};
    for (const f of ['9x16', '16x9', '1x1', '4x5']) {
      const [w, h] = K.FORMATS[f].size;
      const areas = (kind, fmt) => { const [fw, fh] = K.FORMATS[fmt].size; return { frame: { x: 0, y: 0, w: fw, h: fh }, map: K.videoLayout(fmt).map }; };
      const snap = { v: 2, template: 'top3', data: {}, words: {}, layers, design: { format: '9x16' } };
      const doc = M.compositionFromSnapshot(snap, { groupOf: () => 'content', areasFor: areas });
      const draw = (fn) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.fillStyle = '#0b1220'; g.fillRect(0, 0, w, h); fn(g); return c; };
      const old = draw((g) => Ly.drawLayers(g, layers, null, { img }, areas('video', f)));
      const now = draw((g) => R.renderComposition(R.createRenderContext({ ctx: g, mode: 'export', format: f, resources: { images: (id) => (id === 'img' ? img : null) } }), { ...doc, elements: doc.elements.filter((e) => e.type !== 'template') }));
      const A = old.getContext('2d').getImageData(0, 0, w, h).data, B = now.getContext('2d').getImageData(0, 0, w, h).data;
      let differ = 0;
      for (let i = 0; i < A.length; i += 4) if (Math.max(Math.abs(A[i] - B[i]), Math.abs(A[i + 1] - B[i + 1]), Math.abs(A[i + 2] - B[i + 2])) > 24) differ++;
      out[f] = { pct: (100 * differ) / (w * h), old: old.toDataURL('image/png'), now: now.toDataURL('image/png') };
    }
    return out;
  })()`);
  for (const [f, r] of Object.entries(legacy)) {
    if (r.pct > 0.2) {
      writeFileSync(`${OUT}/legacy-${f}-old.png`, Buffer.from(r.old.split(',')[1], 'base64'));
      writeFileSync(`${OUT}/legacy-${f}-new.png`, Buffer.from(r.now.split(',')[1], 'base64'));
    }
    ok(`an old project's layers look the same as elements (${f})`, r.pct <= 0.2, `${r.pct.toFixed(3)}% of pixels differ`);
  }

  // ---------- Editing in Studio with the mouse.
  await clickText('[role=tab]', 'Graphics');
  await pick('Highs and lows');
  await b.waitFor(`(() => { const bar = [...document.querySelectorAll('span')].find(s => s.textContent === 'Add')?.parentElement; return bar && !bar.querySelector('button').disabled; })()`, 90000);
  await b.sleep(1200);
  await b.eval(`window.cp = (x, y) => { const c = document.querySelector('[aria-label=Preview] canvas') || document.querySelector('canvas'); c.scrollIntoView({ block: 'center' }); const r = c.getBoundingClientRect(); return [r.left + x / c.width * r.width, r.top + y / c.height * r.height]; }`);
  // (With an element selected the panel shows only its settings: back to the list first.)
  const add = (label) => b.eval(`(() => { __studio.compEditor.actions.select([]); return 1; })()`).then(() => b.sleep(200)).then(() => b.eval(`(() => { const bar = [...document.querySelectorAll('span')].find(s => s.textContent === 'Add').parentElement; [...bar.querySelectorAll('button')].find(x => x.textContent.trim() === ${JSON.stringify(label)}).click(); })()`));
  await add('Box');
  await b.sleep(400);
  let list = await els();
  const box = list[list.length - 1];
  ok('Add > Box adds a box in the middle, selected', box.type === 'rect' && (await sel())[0] === box.id && Math.abs(box.box.x + box.box.w / 2 - 540) < 2);
  const steps0 = await b.eval(`__studio.hist().past.length`);
  // Drag it 200 px right with real mouse moves (Alt: no snapping).
  const c = box.box;
  const from = await b.eval(`cp(${c.x + c.w / 2}, ${c.y + c.h / 2})`);
  const to = await b.eval(`cp(${c.x + c.w / 2 + 200}, ${c.y + c.h / 2 + 50})`);
  await b.mouse('mouseMoved', from[0], from[1], { buttons: 0 });
  await b.mouse('mousePressed', from[0], from[1], { modifiers: 1 });
  for (let i = 1; i <= 12; i++) await b.mouse('mouseMoved', from[0] + ((to[0] - from[0]) * i) / 12, from[1] + ((to[1] - from[1]) * i) / 12, { buttons: 1, modifiers: 1 });
  await b.mouse('mouseReleased', to[0], to[1], { modifiers: 1 });
  await b.sleep(900);
  let moved = (await els()).find((e) => e.id === box.id).box;
  ok('dragging moves it with the pointer', Math.abs(moved.x - (c.x + 200)) <= 3 && Math.abs(moved.y - (c.y + 50)) <= 3, `${moved.x - c.x}, ${moved.y - c.y}`);
  const steps1 = await b.eval(`__studio.hist().past.length`);
  ok('the whole drag is one undo step', steps1 - steps0 === 2, `${steps1 - steps0} steps (add + drag)`); // add, then the drag
  await b.key('z', { modifiers: 2 });
  await b.sleep(400);
  moved = (await els()).find((e) => e.id === box.id)?.box;
  ok('Ctrl+Z puts it back where it was', moved && Math.abs(moved.x - c.x) < 1 && Math.abs(moved.y - c.y) < 1);
  await b.key('z', { modifiers: 2 | 8 });
  await b.sleep(400);
  // Resize from the se corner handle.
  await b.eval(`__studio.compEditor.actions.select(['${box.id}'])`);
  await b.sleep(200);
  const bb = (await els()).find((e) => e.id === box.id).box;
  const se = await b.eval(`cp(${bb.x + bb.w}, ${bb.y + bb.h})`);
  await b.drag([se, [se[0] + 30, se[1] + 20], [se[0] + 60, se[1] + 40]], { modifiers: 1 });
  await b.sleep(500);
  const rb = (await els()).find((e) => e.id === box.id).box;
  ok('dragging a corner handle resizes it, the opposite corner fixed', rb.w > bb.w + 50 && rb.h > bb.h + 30 && Math.abs(rb.x - bb.x) < 1 && Math.abs(rb.y - bb.y) < 1, JSON.stringify(rb));
  // Typed numbers.
  await b.eval(`(() => { const i = document.querySelector('input[aria-label="Left edge (pixels)"]'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(i, '120'); i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); })()`);
  await b.sleep(400);
  ok('typing X in the inspector moves it exactly', (await els()).find((e) => e.id === box.id).box.x === 120);
  // Rotate with the round handle.
  const rbx = (await els()).find((e) => e.id === box.id).box;
  const top = await b.eval(`cp(${rbx.x + rbx.w / 2}, ${rbx.y} - 34 * (document.querySelector('canvas').width / document.querySelector('canvas').getBoundingClientRect().width))`);
  const right = await b.eval(`cp(${rbx.x + rbx.w + 300}, ${rbx.y + rbx.h / 2})`);
  await b.drag([top, [top[0] + 100, top[1] + 20], right]);
  await b.sleep(400);
  ok('the round handle rotates it (15° steps)', (await els()).find((e) => e.id === box.id).rotation === 90, String((await els()).find((e) => e.id === box.id).rotation));
  // Add text and an arrow, marquee all, group, move the group.
  await add('Text');
  await b.sleep(300);
  await add('Arrow');
  await b.sleep(300);
  await b.eval(`__studio.compEditor.actions.clear()`);
  const a0 = await b.eval(`cp(5, 5)`);
  const a1 = await b.eval(`cp(1075, 1345)`);
  await b.drag([a0, [(a0[0] + a1[0]) / 2, (a0[1] + a1[1]) / 2], a1]);
  await b.sleep(300);
  ok('dragging on an empty spot selects everything it surrounds', (await sel()).length === 3, `${(await sel()).length}`);
  await b.key('g', { modifiers: 2 });
  await b.sleep(300);
  list = await els();
  const g = list.find((e) => e.type === 'group');
  ok('Ctrl+G groups them', !!g && list.filter((e) => e.parent === g.id).length === 3);
  await b.key('ArrowRight', { modifiers: 8 });
  await b.sleep(300);
  const after = await els();
  ok('Shift+Arrow nudges the whole group 10 px', after.filter((e) => e.parent === g.id).every((e) => e.box.x === list.find((x) => x.id === e.id).box.x + 10));
  // Delete a member through the list and undo it.
  await b.eval(`__studio.compEditor.actions.select(['${box.id}'])`);
  await b.key('Delete');
  await b.sleep(300);
  ok('Delete removes the selected element', !(await els()).some((e) => e.id === box.id));
  await b.key('z', { modifiers: 2 });
  await b.sleep(400);
  ok('and Ctrl+Z brings it back', (await els()).some((e) => e.id === box.id));

  // ---------- The workspace: view zoom, the element menu, the library.
  await b.eval(`[...document.querySelectorAll('button')].find(x => x.textContent.trim() === '100%').click()`);
  await b.sleep(300);
  await b.eval(`[...document.querySelectorAll('button')].find(x => x.getAttribute('aria-label') === 'Zoom in the view').click()`);
  await b.sleep(600);
  const zoomInfo = await b.eval(`(() => { const c = document.querySelector('[aria-label=Preview] canvas'); const r = c.getBoundingClientRect(); const d = c.getContext('2d').getImageData(540, 120, 1, 1).data; return { shown: r.width / c.width, drawn: d[3] > 0 && (d[0] + d[1] + d[2]) > 0 }; })()`);
  ok('zooming the view to 150% shows the canvas bigger and still drawn', Math.abs(zoomInfo.shown - 1.5) < 0.02 && zoomInfo.drawn, JSON.stringify(zoomInfo));
  const mapBefore = await b.eval(`JSON.stringify(window.__studio.video?.cam || null)`);
  // A drag while zoomed lands exactly (pointer maps through the zoom).
  await b.eval(`__studio.compEditor.actions.select(['${box.id}'])`);
  await b.eval(`__studio.compEditor.actions.update('${box.id}', { rotation: 0 })`);
  await b.eval(`__studio.compEditor.actions.setBox('${box.id}', { x: 300, y: 300, w: 200, h: 100 })`);
  await b.sleep(300);
  // Scroll so the spot is in the middle of the viewport, then measure both points without scrolling again.
  await b.eval(`(() => { const v = document.querySelector('[aria-label="Canvas viewport"]'); v.scrollIntoView({ block: 'center' }); const c = v.querySelector('canvas'); const r = c.getBoundingClientRect(), vr = v.getBoundingClientRect(); const k = r.width / c.width; v.scrollLeft += r.left + 430 * k - (vr.left + vr.width / 2); v.scrollTop += r.top + 365 * k - (vr.top + vr.height / 2); })()`);
  await b.sleep(300);
  const at = (x, y) => b.eval(`(() => { const c = document.querySelector('[aria-label="Canvas viewport"] canvas'); const r = c.getBoundingClientRect(); return [r.left + ${x} / c.width * r.width, r.top + ${y} / c.height * r.height]; })()`);
  const z0 = await at(400, 350);
  const z1 = await at(460, 380);
  const under = await b.eval(`(() => { const e = document.elementFromPoint(${z0[0]}, ${z0[1]}); return e ? e.tagName + ' ' + (e.getAttribute('aria-label') || e.className).toString().slice(0, 60) : 'nothing'; })()`);
  await b.mouse('mouseMoved', z0[0], z0[1], { buttons: 0 });
  await b.mouse('mousePressed', z0[0], z0[1], { modifiers: 1 });
  for (let i = 1; i <= 6; i++) await b.mouse('mouseMoved', z0[0] + ((z1[0] - z0[0]) * i) / 6, z0[1] + ((z1[1] - z0[1]) * i) / 6, { buttons: 1, modifiers: 1 });
  await b.mouse('mouseReleased', z1[0], z1[1], { modifiers: 1 });
  await b.sleep(500);
  const zb = (await els()).find((e) => e.id === box.id).box;
  ok('dragging while zoomed in moves it by canvas pixels, exactly', Math.abs(zb.x - 360) < 1 && Math.abs(zb.y - 330) < 1, `${zb.x}, ${zb.y}; under the pointer: ${under}; from ${z0}`);
  ok("zooming the view never changes the map's own framing", (await b.eval(`JSON.stringify(window.__studio.video?.cam || null)`)) === mapBefore);
  await b.eval(`[...document.querySelectorAll('button')].find(x => x.textContent.trim() === 'Fit').click()`);
  await b.sleep(500);
  // Right-click menu on the element.
  const mid = await b.eval(`cp(${360 + 100}, ${330 + 50})`);
  await b.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: mid[0], y: mid[1], button: 'right', buttons: 2, clickCount: 1 });
  await b.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: mid[0], y: mid[1], button: 'right', buttons: 0, clickCount: 1 });
  await b.sleep(400);
  const menuOpen = await b.eval(`!!document.querySelector('[role=menu][aria-label="Element menu"]')`);
  ok('right-clicking an element opens its menu', menuOpen);
  const nBefore = (await els()).length;
  if (menuOpen) await b.eval(`[...document.querySelectorAll('[role=menuitem]')].find(x => x.textContent.startsWith('Duplicate')).click()`);
  await b.sleep(400);
  ok('the menu acts (Duplicate adds a copy, and closes)', (await els()).length === nBefore + 1 && !(await b.eval(`!!document.querySelector('[role=menu]')`)));
  // The library: a lower third from Elements.
  await b.eval(`[...document.querySelectorAll('[role=tab]')].find(x => x.textContent === 'Elements').click()`);
  await b.sleep(500);
  const n2 = (await els()).length;
  await b.eval(`[...document.querySelectorAll('button')].find(x => x.title === 'Add: Lower third').click()`);
  await b.sleep(500);
  const lt = await els();
  const ltg = lt.find((e) => e.type === 'group' && e.name === 'Lower third');
  ok('Library > Elements > Lower third adds an editable group of four, selected', !!ltg && lt.length === n2 + 5 && (await sel())[0] === ltg.id);
  ok('library tiles are drawn previews', await b.eval(`[...document.querySelectorAll('button[title^="Add: "] canvas')].length >= 10`));
  await b.eval(`[...document.querySelectorAll('[role=tab]')].find(x => x.textContent === 'Templates').click()`);
  await b.sleep(300);

  // ---------- Saved and reopened exactly.
  await clickText('button', 'Save project');
  await b.waitFor(`document.body.innerText.includes('Saved')`);
  await b.sleep(1800);
  const before = await b.eval(`JSON.stringify(__studio.comp().elements)`);
  const stored = await b.eval(`import('/src/studio/projects.js').then(m => m.listProjects().then(l => Promise.all(l.map(p => m.getProject(p.id))))).then(l => ({ v: l[0].state.v, layers: 'layers' in l[0].state, n: l[0].state.composition.elements.length }))`);
  ok('saved as version 3 with the composition (no separate layer list)', stored.v === 3 && !stored.layers && stored.n === JSON.parse(before).length, JSON.stringify(stored));
  await b.goto(`${BASE}/studio`);
  await b.waitFor(`[...document.querySelectorAll('button')].some(x => x.textContent.trim() === 'Projects')`);
  await clickText('button', 'Projects');
  await b.waitFor(`!!document.querySelector('[aria-label^="Open "]')`);
  await b.eval(`document.querySelector('[aria-label^="Open "]').click()`);
  await b.sleep(2500);
  ok('reopened with every element exactly as saved', (await b.eval(`JSON.stringify(__studio.comp().elements)`)) === before);

  // ---------- An old (version 2) project with layers opens with them as elements.
  await b.eval(`import('/src/studio/projects.js').then(m => m.putProject({ id: 'old-v2-layers', name: 'Old layers', created: 1, updated: 3, template: 'pTemps', label: 'Highs and lows', state: { v: 2, template: 'pTemps', thumbMode: false, data: {}, words: { hook: '', edits: { key: '', list: {} }, title: '', subtitle: '', thumb: null, callouts: null }, media: null, view: null, forecast: null, layers: [{ id: 'OLD1', type: 'text', anchor: 'frame', x: 0.1, y: 0.1, w: 0.8, h: 0.1, text: 'From an old project', size: 64, weight: 800, color: '#ffffff', align: 'center', opacity: 1, shadow: true }], design: { gFormat: '4x5', format: '9x16' } } }))`);
  await b.goto(`${BASE}/studio`);
  await clickText('button', 'Projects');
  await b.waitFor(`!!document.querySelector('[aria-label="Open Old layers"]')`);
  await b.eval(`document.querySelector('[aria-label="Open Old layers"]').click()`);
  await b.sleep(2500);
  const old = await els();
  ok('an old project opens with its layer as an element, in place', old.length === 1 && old[0].id === 'OLD1' && old[0].text === 'From an old project' && Math.abs(old[0].box.x - 108) < 1 && Math.abs(old[0].box.y - 135) < 1, JSON.stringify(old[0]?.box));
  await b.sleep(1800); // autosave
  const stored2 = await b.eval(`import('/src/studio/projects.js').then(m => m.getProject('old-v2-layers')).then(p => ({ v: p.state.v, ids: p.state.composition?.elements.map(e => e.id) }))`);
  ok('once migrated, autosave stores it as version 3 with the layer kept as an element', stored2.v === 3 && stored2.ids.includes('OLD1'), JSON.stringify(stored2));
} catch (err) {
  results.push(`FAIL crashed: ${err.stack || err.message}`);
} finally {
  const errs = b.errors.filter((e) => !String(e).includes('OneSignal'));
  ok('no page errors', errs.length === 0, errs.slice(0, 3).join(' | '));
  b.close();
}
// ---------- A phone: the canvas stays in view; library and properties open as drawers.
const m = await launch({ profile: `${OUT}/profile-comp-bm`, port: 9400, mobile: true });
try {
  await m.goto(`${BASE}/studio`);
  await m.waitFor(`!!window.__studio?.compEditor`);
  const hiddenAtFirst = await m.eval(`getComputedStyle(document.querySelector('aside[aria-label=Properties]')).display === 'none'`);
  await m.eval(`[...document.querySelectorAll('nav[aria-label=Workspace] button')].find(x => x.textContent === 'Properties').click()`);
  await m.sleep(400);
  const sheet = await m.eval(`(() => { const r = document.querySelector('aside[aria-label=Properties]').getBoundingClientRect(); return { h: r.height, bottom: r.bottom, vh: innerHeight }; })()`);
  ok('phone: properties start closed and open as a drawer over the bottom of the screen (half height: the design stays in view above it)', hiddenAtFirst && sheet.h > sheet.vh * 0.4 && sheet.bottom <= sheet.vh, JSON.stringify(sheet));
  await m.eval(`[...document.querySelectorAll('nav[aria-label=Workspace] button')].find(x => x.textContent === 'Library').click()`);
  await m.sleep(400);
  ok('phone: the library drawer replaces it', await m.eval(`getComputedStyle(document.querySelector('aside[aria-label=Templates]')).display !== 'none' && getComputedStyle(document.querySelector('aside[aria-label=Properties]')).display === 'none'`));
  ok('phone: no sideways scrolling', await m.eval(`document.documentElement.scrollWidth <= innerWidth + 1`));
} catch (err) {
  results.push(`FAIL phone crashed: ${err.stack || err.message}`);
} finally {
  m.close();
}
console.log(results.join('\n'));
