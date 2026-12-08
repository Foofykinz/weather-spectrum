// A map's layers and transparency (src/studio/mapLayering.js, Inspector "Layers and
// transparency"), in Studio: the map's mode chosen with the real controls, a layer hidden with its
// eye, Undo taking each change back; and true transparency: with a gradient under a transparent,
// arch-masked, edge-faded map, the gradient shows through the map, in the preview and in the saved
// image (standard and large), at the same places.
// node scripts/e2e/map-layers.mjs <scratch>   (dev server on 5199, or BASE)
import { launch } from './cdp.mjs';
import { rmSync } from 'node:fs';

const OUT = process.argv[2] || 'tmp-e2e';
const BASE = process.env.BASE || 'http://127.0.0.1:5199';
const profile = `${OUT}/profile-map-layers`;
rmSync(profile, { recursive: true, force: true });
let pass = 0;
let fail = 0;
const ok = (name, cond, detail = '') => {
  if (cond) pass++;
  else fail++;
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${cond || !detail ? '' : ` (${detail})`}`);
};
const J = JSON.stringify;
const b = await launch({ profile, port: 9452, width: 1500, height: 1000 });
const mapEl = () => b.eval(`__studio.comp().elements.find(e => e.type === 'map')`);
// (As a real click: a pointer down first, so each click is its own undo step.)
const press = `(x) => { x.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); x.dispatchEvent(new PointerEvent('pointerup', { bubbles: true })); x.click(); }`;
const click = (sel, text) => b.eval(`(() => { const x = [...document.querySelectorAll(${J(sel)})].find(e => e.textContent.trim() === ${J(text)}); if (x) (${press})(x); return !!x; })()`);
const settle = async () => {
  for (let i = 0; i < 2; i++) {
    await b.eval(`__studio.drawAt(0, true)`);
    await b.eval(`import('/src/studio/canvas.js').then(C => Promise.race([C.tilesSettled(), new Promise(r => setTimeout(r, 15000))]))`);
    await b.sleep(300);
  }
};
try {
  await b.goto(`${BASE}/studio`);
  await b.eval(`(() => { const t = HTMLCanvasElement.prototype.toBlob; window.__blobs = []; HTMLCanvasElement.prototype.toBlob = function (cb, ...a) { return t.call(this, (bl) => { if (bl && this.closest?.('[aria-label="Preview"]')) window.__blobs.push(bl); cb(bl); }, ...a); }; return 1; })()`);
  await b.waitFor(`!!window.__studio?.recipe`, 60000);
  await b.eval(`__studio.recipe(${J({ template: 'pTemps', format: '4x5' })})`);
  await b.waitFor(`[...document.querySelectorAll('[data-export] button')].some((x) => x.textContent.trim() === 'Save image' && !x.disabled)`, 120000);
  await b.waitFor(`document.querySelectorAll('[data-start]').length > 0`, 60000);
  await b.sleep(1500);
  await b.eval(`document.querySelector('[data-start=clean]').click()`);
  await b.sleep(1200);
  const m0 = await mapEl();
  ok('a starting point gives the graphic a map', !!m0, '');
  ok('a map starts with no layering (drawn as always)', m0 && !m0.map.layering, J(m0?.map?.layering));
  // A gradient under everything (the start's background, unlocked).
  const bgSet = await b.eval(`(() => { const d = __studio.comp(); const bg = d.elements.find(e => e.role === 'background') || d.elements.find(e => e.type === 'rect'); if (!bg) return false; __studio.compEditor.actions.update(bg.id, { locked: false }); __studio.compEditor.actions.update(bg.id, { style: { ...bg.style, fill: '#00ff00', gradient: { angle: 0, stops: [[0, '#00ff00'], [1, '#00ff00']] } } }); return true; })()`);
  ok('a flat green background under the map', bgSet);
  // Select the map: the section shows.
  await b.eval(`__studio.compEditor.actions.select([${J(m0.id)}])`);
  await b.sleep(500);
  ok('the map\'s settings show "Layers and transparency"', await b.eval(`[...document.querySelectorAll('h4')].some(h => h.textContent.trim() === 'Layers and transparency')`));
  const past0 = await b.eval(`__studio.hist().past.length`);
  ok('"Transparent" is a choice and picks it', await click('[aria-label="Map"] button', 'Transparent'));
  await b.sleep(500);
  let m = await mapEl();
  ok('the map is transparent', m.map.layering?.mode === 'transparent', J(m.map.layering));
  ok('one undo step for it', (await b.eval(`__studio.hist().past.length`)) === past0 + 1);
  // Hide the state lines with their eye.
  ok('each layer has its eye', await b.eval(`!!document.querySelector('[data-map-layer=states] button[aria-label="Hide State lines"]')`));
  await b.eval(`(${press})(document.querySelector('[data-map-layer=states] button[aria-label="Hide State lines"]'))`);
  await b.sleep(400);
  m = await mapEl();
  ok('the state lines are hidden, the mode kept', m.map.layering?.states?.show === false && m.map.layering.mode === 'transparent', J(m.map.layering));
  // Undo twice: back to the standard map.
  await b.key('z', { modifiers: 2 });
  await b.sleep(300);
  ok('Undo shows the state lines again, still transparent', (await mapEl())?.map.layering?.mode === 'transparent' && (await mapEl()).map.layering.states?.show !== false, J((await mapEl())?.map?.layering));
  await b.key('z', { modifiers: 2 });
  await b.sleep(300);
  ok('Undo again: the standard map', !!(await mapEl()) && !(await mapEl()).map.layering);
  // Transparent, weather only on an arch with soft edges: the green shows through.
  await b.eval(`(() => { const m = __studio.comp().elements.find(e => e.type === 'map'); __studio.compEditor.actions.update(m.id, { map: { ...m.map, layering: { mode: 'transparent', mask: 'arch', fade: { sides: 'bottom', size: 0.25 } } } }); })()`);
  await settle();
  m = await mapEl();
  const box = m.box;
  // Points (canvas units at 1080): the arch's top corner (outside the arch), the map's middle
  // (ground: none, so green unless a line or label is there: several points), the faded foot.
  const pts = {
    corner: [box.x + 8, box.y + 8],
    middle: [[box.x + box.w * 0.3, box.y + box.h * 0.55], [box.x + box.w * 0.62, box.y + box.h * 0.48], [box.x + box.w * 0.45, box.y + box.h * 0.7]],
    foot: [box.x + box.w / 2, box.y + box.h - 3],
  };
  const sample = (src) =>
    b.eval(`(async () => {
      const img = ${src === 'preview' ? `document.querySelector('[aria-label="Preview"] canvas')` : `await createImageBitmap(window.__blobs[${src}])`};
      const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
      const x = c.getContext('2d'); x.drawImage(img, 0, 0);
      const k = img.width / 1080;
      const at = ([px, py]) => [...x.getImageData(Math.round(px * k), Math.round(py * k), 1, 1).data].slice(0, 3);
      const P = ${J(pts)};
      return { w: img.width, corner: at(P.corner), middle: P.middle.map(at), foot: at(P.foot) };
    })()`);
  const green = (p) => p[1] > 200 && p[0] < 60 && p[2] < 60;
  const check = (what, s) => {
    ok(`${what}: outside the arch, the background shows`, green(s.corner), J(s.corner));
    ok(`${what}: through the map's ground, the background shows`, s.middle.filter(green).length >= 2, J(s.middle));
    ok(`${what}: the faded foot is the background`, green(s.foot), J(s.foot));
  };
  check('preview', await sample('preview'));
  // Saved images, standard and large.
  for (const scale of [1, 2]) {
    await b.eval(`(() => { const s = document.querySelector('select[aria-label="Image size"]'); if (!s) return 0; const set = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set; set.call(s, '${scale}'); s.dispatchEvent(new Event('change', { bubbles: true })); return 1; })()`);
    await b.sleep(300);
    const n = await b.eval(`window.__blobs.length`);
    await b.eval(`[...document.querySelectorAll('[data-export] button')].find((x) => x.textContent.trim() === 'Save image').click()`);
    await b.waitFor(`window.__blobs.length > ${n}`, 60000);
    await b.sleep(400);
    const s = await sample(n);
    ok(`saved image (${scale}x) is ${1080 * scale} wide`, s.w === 1080 * scale, String(s.w));
    check(`saved image (${scale}x)`, s);
  }
  ok('no page errors', b.errors.filter((e) => !String(e).includes('OneSignal')).length === 0, b.errors.slice(0, 2).join(' | '));
} catch (e) {
  ok(`ran without crashing: ${e.message}`, false);
} finally {
  await b.close();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
