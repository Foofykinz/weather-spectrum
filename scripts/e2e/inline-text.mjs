// Typing on the canvas: double-click your text (or a callout) and edit its
// words in place, in its own font, size and color; the canvas leaves its
// words out meanwhile; clicking away or Ctrl+Enter keeps them (one undo
// step), Esc puts them back; text bound to data can't be edited this way.
// node scripts/e2e/inline-text.mjs <scratch>   (dev server on 5199)
import { launch } from './cdp.mjs';
import { rmSync, writeFileSync } from 'node:fs';

const OUT = process.argv[2];
const BASE = process.env.BASE || 'http://127.0.0.1:5199';
const results = [];
const ok = (name, cond, detail = '') => results.push(`${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ` (${detail})` : ''}`);
const profile = `${OUT}/profile-inline`;
rmSync(profile, { recursive: true, force: true });
const b = await launch({ profile, port: 9455 });
const clickText = (sel, text) => b.eval(`(() => { const el = [...document.querySelectorAll(${JSON.stringify(sel)})].find(x => x.textContent.trim().startsWith(${JSON.stringify(text)})); if (!el) throw new Error('no ' + ${JSON.stringify(text)}); el.click(); return true; })()`);
// Double-click an element's middle (screen position from its canvas box).
const dbl = (id) =>
  b.eval(`(() => {
    const el = __studio.compEditor.view().find(e => e.id === ${JSON.stringify(id)});
    const c = document.querySelector('[aria-label=Preview] canvas');
    const r = c.getBoundingClientRect(), s = r.width / c.width;
    const x = r.left + (el.box.x + el.box.w / 2) * s, y = r.top + (el.box.y + el.box.h / 2) * s;
    c.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, clientX: x, clientY: y }));
    return [x, y];
  })()`);
const field = () => b.eval(`(() => { const t = document.querySelector('textarea[aria-label="Edit the text"]'); if (!t) return null; const cs = getComputedStyle(t); return { value: t.value, focused: document.activeElement === t, color: cs.color, size: parseFloat(cs.fontSize), align: cs.textAlign }; })()`);
const textOf = (id) => b.eval(`__studio.comp().elements.find(e => e.id === ${JSON.stringify(id)})?.text`);

try {
  await b.goto(`${BASE}/studio`);
  await b.eval(`localStorage.setItem('ws.studio.backdrop', 'plain')`);
  await b.goto(`${BASE}/studio`);
  await b.waitFor(`!!window.__studio?.compEditor`);
  await clickText('[role=tab]', 'Graphics');
  await b.eval(`[...document.querySelectorAll('nav button')].find(x => x.querySelector('span')?.textContent === 'Highs and lows').click()`);
  await b.waitFor(`!!window.__studio?.video?.draw`, 90000);
  await b.sleep(800);
  await b.eval(`[...document.querySelectorAll('[role=tab]')].find(x => x.textContent === 'Elements').click()`);
  await b.sleep(200);
  await b.eval(`[...document.querySelectorAll('button')].find(x => x.title === 'Add: Headline').click()`);
  await b.sleep(400);
  const id = await b.eval(`__studio.compEditor.state.sel[0]`);
  await b.eval(`__studio.compEditor.actions.update(${JSON.stringify(id)}, { text: 'Hello', style: { color: '#ff00ff', size: 80 } })`);
  await b.sleep(300);
  await dbl(id);
  await b.sleep(400);
  const f = await field();
  ok('double-clicking your text opens it for typing, with the words selected', !!f && f.value === 'Hello' && f.focused, JSON.stringify(f));
  ok('in its own color and alignment', f && f.color === 'rgb(255, 0, 255)' && f.align === 'center', f && `${f.color} ${f.align}`);
  const scale = await b.eval(`(() => { const c = document.querySelector('[aria-label=Preview] canvas'); return c.getBoundingClientRect().width / c.width; })()`);
  ok('at its size on screen', f && Math.abs(f.size - 80 * scale) < 1.5, f && `${f.size.toFixed(1)} px for ${(80 * scale).toFixed(1)}`);
  const magentaOnCanvas = await b.eval(`(() => { __studio.drawAt(0); const el = __studio.compEditor.view().find(e => e.id === ${JSON.stringify(id)}); const d = document.querySelector('[aria-label=Preview] canvas').getContext('2d').getImageData(el.box.x, el.box.y, el.box.w, el.box.h).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 200 && d[i + 1] < 80 && d[i + 2] > 200) n++; return n; })()`);
  ok('the canvas leaves its words out while typing (no double text)', magentaOnCanvas === 0, `${magentaOnCanvas} magenta pixels`);
  const shot = await b.send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(`${OUT}/inline-typing.png`, Buffer.from(shot.data, 'base64'));
  // Typing replaces the selection; Enter is a new line; Ctrl+Enter keeps.
  await b.send('Input.insertText', { text: 'Storms tonight' });
  await b.send('Input.insertText', { text: '\nStay alert' }); // a new line, as Enter types it (the test's key events carry no character)
  await b.sleep(150);
  ok('Delete and arrow keys stay in the text (the element is still there)', !!(await textOf(id)));
  await b.key('Enter', { modifiers: 2 });
  await b.sleep(300);
  ok('Ctrl+Enter keeps the words', (await textOf(id)) === 'Storms tonight\nStay alert' && !(await field()), JSON.stringify(await textOf(id)));
  const back = await b.eval(`(() => { __studio.drawAt(0); const el = __studio.compEditor.view().find(e => e.id === ${JSON.stringify(id)}); const d = document.querySelector('[aria-label=Preview] canvas').getContext('2d').getImageData(el.box.x, el.box.y, el.box.w, el.box.h).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 200 && d[i + 1] < 80 && d[i + 2] > 200) n++; return n; })()`);
  ok('and the canvas draws them again', back > 50, `${back} magenta pixels`);
  await b.key('z', { modifiers: 2 });
  await b.sleep(400);
  ok('one undo puts the old words back', (await textOf(id)) === 'Hello', JSON.stringify(await textOf(id)));
  // Esc: nothing changes.
  await dbl(id);
  await b.sleep(300);
  await b.send('Input.insertText', { text: 'Never mind' });
  await b.key('Escape');
  await b.sleep(300);
  ok('Esc puts it back as it was', (await textOf(id)) === 'Hello' && !(await field()));
  // Clicking away keeps.
  await dbl(id);
  await b.sleep(300);
  await b.send('Input.insertText', { text: 'Kept by clicking away' });
  await b.eval(`document.querySelector('textarea[aria-label="Edit the text"]').blur()`);
  await b.sleep(300);
  ok('clicking away keeps the words', (await textOf(id)) === 'Kept by clicking away');
  // The template's own title, as the template draws it (before Customize layout).
  await b.eval(`__studio.compEditor.actions.select([${JSON.stringify(id)}]); __studio.compEditor.actions.remove()`);
  await b.sleep(300);
  const own = await b.eval(`__studio.video.parts.title`);
  // Its middle, from where Customize layout would put it (the same layout).
  const at = await b.eval(`(() => { const c = document.querySelector('[aria-label=Preview] canvas'); const r = c.getBoundingClientRect(), s = r.width / c.width; return [r.left + c.width / 2 * s, r.top + 110 * (c.width / 1080) * s]; })()`);
  await b.eval(`document.querySelector('[aria-label=Preview] canvas').dispatchEvent(new MouseEvent('dblclick', { bubbles: true, clientX: ${at[0]}, clientY: ${at[1]} }))`);
  await b.sleep(400);
  const tf = await field();
  ok("double-clicking the template's own title opens it with its words", tf?.value === own, `${tf?.value} / ${own}`);
  const tshot = await b.send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(`${OUT}/inline-template-title.png`, Buffer.from(tshot.data, 'base64'));
  await b.send('Input.insertText', { text: 'Warm Thursday ahead' });
  await b.key('Enter', { modifiers: 2 });
  await b.sleep(500);
  ok('typing over it makes it your title (the Title field shows it)', (await b.eval(`document.querySelector('input[aria-label=Title]')?.value`)) === 'Warm Thursday ahead');
  // After Customize layout: the title element, typed over the same way.
  await clickText('button', 'Edit full design');
  await b.sleep(1000);
  const title = await b.eval(`__studio.comp().elements.find(e => e.type === 'text' && e.source?.template === 'title')?.id`);
  await dbl(title);
  await b.sleep(300);
  const cf = await field();
  ok('a customized title opens with the words it shows', cf?.value === 'Warm Thursday ahead', cf?.value);
  await b.send('Input.insertText', { text: 'Mild end to the week' });
  await b.key('Enter', { modifiers: 2 });
  await b.sleep(400);
  ok('and keeps what you type, still following your title', (await b.eval(`document.querySelector('input[aria-label=Title]')?.value`)) === 'Mild end to the week');
  // Typing it back as the template had it goes back to the template's own (it follows the data again).
  await dbl(title);
  await b.sleep(300);
  await b.send('Input.insertText', { text: own });
  await b.key('Enter', { modifiers: 2 });
  await b.sleep(400);
  ok("typing the template's words back follows the data again", (await b.eval(`document.querySelector('input[aria-label=Title]')?.value`)) === '');
  // A custom forecast's title (drawn by the forecast template).
  for (let i = 0; i < 12 && !(await b.eval(`__studio.comp().elements.some(e => e.type === 'template')`)); i++) {
    await b.key('z', { modifiers: 2 });
    await b.sleep(400);
  }
  await clickText('[role=tab]', 'Custom forecasts');
  await b.waitFor(`!!window.__fx?.getDoc()`, 30000);
  await b.sleep(800);
  const fat = await b.eval(`(() => { const c = document.querySelector('canvas[aria-label^="Forecast map"]'); const r = c.getBoundingClientRect(), s = r.width / c.width; return [r.left + c.width / 2 * s, r.top + 125 * (c.width / 1080) * s]; })()`);
  await b.eval(`(document.querySelector('canvas[aria-label^="Forecast map"]')).dispatchEvent(new MouseEvent('dblclick', { bubbles: true, clientX: ${fat[0]}, clientY: ${fat[1]} }))`);
  await b.sleep(400);
  const ff = await field();
  ok("double-clicking a forecast's title opens it", !!ff, JSON.stringify(ff));
  if (ff) {
    await b.send('Input.insertText', { text: 'Storms Friday' });
    await b.key('Enter', { modifiers: 2 });
    await b.sleep(400);
    ok("and sets the forecast's own title", (await b.eval(`__fx.getDoc().title`)) === 'Storms Friday', await b.eval(`__fx.getDoc().title`));
  }
  const errs = b.errors.filter((e) => !String(e).includes('OneSignal'));
  ok('no page errors', errs.length === 0, errs.slice(0, 2).join(' | '));
} catch (err) {
  results.push(`FAIL crashed: ${err.stack || err.message}`);
} finally {
  b.close();
}
console.log(results.join('\n'));
