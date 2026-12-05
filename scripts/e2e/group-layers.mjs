// Groups as one thing and the layers list kept in view (QA ST-E01, ST-E02), in Studio with a
// real mouse: a selected group's corner handle resizes it in proportion (text size with it),
// its round handle turns it, its box is typed in; "Layers" keeps the list beside an element's
// settings and follows the selection; "Keep proportions" and typed text sizes.
// node scripts/e2e/group-layers.mjs <scratch>   (dev server on 5199, or BASE)
import { launch } from './cdp.mjs';
import { rmSync } from 'node:fs';

const OUT = process.argv[2] || 'tmp-e2e';
const BASE = process.env.BASE || 'http://127.0.0.1:5199';
const profile = `${OUT}/profile-group-layers`;
rmSync(profile, { recursive: true, force: true });
let pass = 0;
let fail = 0;
const ok = (name, cond, detail = '') => {
  if (cond) pass++;
  else fail++;
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${cond || !detail ? '' : ` (${detail})`}`);
};
const b = await launch({ profile, port: 9448, width: 1500, height: 950 });
const els = () => b.eval(`__studio.comp().elements.filter(e => e.type !== 'template')`);
const sel = () => b.eval(`__studio.compEditor.state.sel.slice()`);
const typeInto = (selector, v) =>
  b.eval(`(() => { const i = document.querySelector(${JSON.stringify(selector)}); if (!i) return false; const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(i, ${JSON.stringify(String(v))}); i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); return true; })()`);
try {
  await b.goto(`${BASE}/studio`);
  await b.waitFor(`!!window.__studio?.compEditor`);
  await b.eval(`[...document.querySelectorAll('[role=tab]')].find(x => x.textContent.trim().startsWith('Graphics')).click()`);
  await b.eval(`[...document.querySelectorAll('nav button')].find(x => x.querySelector('span')?.textContent === 'Highs and lows').click()`);
  await b.waitFor(`(() => { const bar = [...document.querySelectorAll('span')].find(s => s.textContent === 'Add')?.parentElement; return bar && !bar.querySelector('button').disabled; })()`, 90000);
  await b.sleep(1200);
  await b.eval(`window.cp = (x, y) => { const c = document.querySelector('[aria-label=Preview] canvas'); c.scrollIntoView({ block: 'center' }); const r = c.getBoundingClientRect(); return [r.left + x / c.width * r.width, r.top + y / c.height * r.height]; }; window.px = () => { const c = document.querySelector('[aria-label=Preview] canvas'); return c.width / c.getBoundingClientRect().width; }`);
  const add = async (label) => {
    await b.eval(`__studio.compEditor.actions.select([])`);
    await b.sleep(200);
    await b.eval(`(() => { const bar = [...document.querySelectorAll('span')].find(s => s.textContent === 'Add').parentElement; [...bar.querySelectorAll('button')].find(x => x.textContent.trim() === ${JSON.stringify(label)}).click(); })()`);
    await b.sleep(400);
    const l = await els();
    return l[l.length - 1];
  };
  const box = await add('Box');
  const text = await add('Text');
  // Box and text side by side, then grouped.
  await b.eval(`__studio.compEditor.actions.setBox('${box.id}', { x: 200, y: 300, w: 200, h: 100 })`);
  await b.eval(`__studio.compEditor.actions.setBox('${text.id}', { x: 500, y: 300, w: 300, h: 100 })`);
  await b.eval(`__studio.compEditor.actions.select(['${box.id}', '${text.id}'])`);
  await b.key('g', { modifiers: 2 });
  await b.sleep(400);
  const g = (await els()).find((e) => e.type === 'group');
  ok('Ctrl+G groups them, the group selected', !!g && (await sel())[0] === g.id);
  const size0 = (await els()).find((e) => e.id === text.id).style.size;
  ok('a selected group has resize and turn handles', await b.eval(`(() => { const h = __studio.compEditor.overlay().handles; return !!(h && h.at && h.rotate); })()`));
  ok('its settings show the group box to type in', await b.eval(`!!document.querySelector('[data-group-geometry] input[aria-label="Group width (pixels; the height follows)"]')`));
  // Drag the bottom right corner (group box 200..800 x 300..400) to twice the size.
  const steps0 = await b.eval(`__studio.hist().past.length`);
  const se = await b.eval(`cp(800, 400)`);
  const to = await b.eval(`cp(1400, 500)`);
  await b.drag([se, [(se[0] + to[0]) / 2, (se[1] + to[1]) / 2], to]);
  await b.sleep(500);
  let l = await els();
  const bx = l.find((e) => e.id === box.id).box;
  const tx = l.find((e) => e.id === text.id);
  ok('dragging its corner resizes the whole group in proportion, from the opposite corner', Math.abs(bx.x - 200) < 1 && Math.abs(bx.y - 300) < 1 && Math.abs(bx.w / bx.h - 2) < 0.01 && bx.w > 300, JSON.stringify(bx));
  const k = bx.w / 200;
  ok(`the text grows with it (size ${size0} to ${tx.style.size}, ${k.toFixed(2)}x)`, Math.abs(tx.style.size - size0 * k) < 0.6 && Math.abs(tx.box.x - (200 + 300 * k)) < 1, JSON.stringify(tx.box));
  ok('the whole drag is one undo step', (await b.eval(`__studio.hist().past.length`)) - steps0 === 1);
  // Typed: the width brings the height with it.
  await typeInto('[data-group-geometry] input[aria-label="Group width (pixels; the height follows)"]', 300);
  await b.sleep(400);
  l = await els();
  const gb = await b.eval(`__studio.compEditor.actions.groupInfo('${g.id}').box`);
  ok('typing the group width resizes it in proportion', Math.abs(gb.w - 300) < 0.5 && Math.abs(gb.h - 50) < 0.5, JSON.stringify(gb));
  // Turn with the round handle, a quarter turn.
  const mid = [gb.x + gb.w / 2, gb.y + gb.h / 2];
  const top = await b.eval(`cp(${mid[0]}, ${gb.y} - 34 * px())`);
  const right = await b.eval(`cp(${mid[0] + 400}, ${mid[1]})`);
  await b.drag([top, [top[0] + 60, top[1] + 10], right]);
  await b.sleep(400);
  l = await els();
  ok('its round handle turns every member a quarter turn', l.find((e) => e.id === box.id).rotation === 90 && l.find((e) => e.id === text.id).rotation === 90, l.map((e) => e.rotation).join(','));
  await b.key('z', { modifiers: 2 });
  await b.sleep(300);
  ok('Ctrl+Z undoes the turn in one step', ((await els()).find((e) => e.id === box.id).rotation || 0) === 0);

  // ---------- Layers kept beside the settings.
  ok('the element settings offer "Layers"', await b.eval(`!!document.querySelector('[data-layers-pin]')`));
  await b.eval(`document.querySelector('[data-layers-pin]').click()`);
  await b.sleep(300);
  ok('"Layers" shows the list of elements with the settings', await b.eval(`!!document.querySelector('[data-layers-pinned] ol[aria-label=Layers]') && !!document.querySelector('[data-group-geometry]')`));
  // Pick the text in the list: its settings replace the group's, the list stays.
  await b.eval(`[...document.querySelectorAll('[data-layers-pinned] li button[aria-pressed]')].find(x => x.textContent.includes('Your text') || x.textContent.includes('Text')).click()`);
  await b.sleep(400);
  ok('picking an element in the list keeps the list in view and opens its settings', (await sel())[0] === text.id && (await b.eval(`!!document.querySelector('[data-layers-pinned]') && !!document.querySelector('[data-typed="Size"]')`)));
  ok('the list marks what is selected', await b.eval(`[...document.querySelectorAll('[data-layers-pinned] li button[aria-pressed=true]')].length === 1`));
  // Typed text size beyond the slider's range.
  await typeInto('[data-typed="Size"]', 300);
  await b.sleep(400);
  ok('a text size can be typed exactly, past the slider', (await els()).find((e) => e.id === text.id).style.size === 300);
  await typeInto('[data-typed="Line height"]', 1.4);
  await b.sleep(300);
  ok('so can the line height', (await els()).find((e) => e.id === text.id).style.lineHeight === 1.4);
  // Keep proportions on the box, then a typed width.
  await b.eval(`__studio.compEditor.actions.select(['${box.id}'])`);
  await b.sleep(300);
  const kp = await b.eval(`(() => { const x = [...document.querySelectorAll('label')].find(l => l.textContent.trim() === 'Keep proportions')?.querySelector('input'); if (!x) return null; x.click(); return x.checked; })()`);
  await b.sleep(300);
  const b0 = (await els()).find((e) => e.id === box.id).box;
  await typeInto('input[aria-label="Width (pixels)"]', Math.round(b0.w * 2));
  await b.sleep(400);
  const b1 = (await els()).find((e) => e.id === box.id).box;
  ok('"Keep proportions": a typed width brings the height with it', kp === true && Math.abs(b1.h - b0.h * (Math.round(b0.w * 2) / b0.w)) < 0.6, JSON.stringify({ kp, b0, b1 }));
  // Stays pinned after reload of the editor state (remembered).
  ok('the choice is remembered', await b.eval(`localStorage.getItem('ws.studio.layersPinned') === 'true'`));
  await b.shot?.(`${OUT}/group-layers.png`);
  ok('no page errors', b.errors.filter((e) => !String(e).includes('OneSignal')).length === 0, b.errors.slice(0, 2).join(' | '));
} catch (e) {
  ok(`ran without crashing: ${e.message}`, false);
} finally {
  await b.close();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
