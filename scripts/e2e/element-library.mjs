// The element library (Library.jsx "Elements", presets.js; plan L5): every piece has a real
// picture, the groups come in a fixed order, a piece inserts as editable elements, Replace swaps
// a selected design piece in place keeping its words (one undo step), the key pieces read the
// graphic's own key, and a piece in a web font is drawn in that font (picture and canvas).
// node scripts/e2e/element-library.mjs <scratch>   (dev server on 5199, or BASE)
import { launch } from './cdp.mjs';
import { rmSync } from 'node:fs';

const OUT = process.argv[2] || 'tmp-e2e';
const BASE = process.env.BASE || 'http://127.0.0.1:5199';
const profile = `${OUT}/profile-element-library`;
rmSync(profile, { recursive: true, force: true });
let pass = 0;
let fail = 0;
const ok = (name, cond, detail = '') => {
  if (cond) pass++;
  else fail++;
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${cond || !detail ? '' : ` (${detail})`}`);
};
const J = JSON.stringify;
const b = await launch({ profile, port: 9461, width: 1500, height: 1000 });
const press = `(x) => { x.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); x.dispatchEvent(new PointerEvent('pointerup', { bubbles: true })); x.click(); }`;
const clickSel = (sel) => b.eval(`(() => { const x = document.querySelector(${J(sel)}); if (!x || x.disabled) return false; (${press})(x); return true; })()`);
const view = () => b.eval(`(() => { const d = __studio.comp(); return { selected: __studio.compEditor.state.sel.slice(), elements: d.elements.map(e => ({ id: e.id, type: e.type, parent: e.parent || null, text: e.text, source: e.source || null, style: { font: e.style?.font, fill: e.style?.fill } })) }; })()`);
// How many distinct colors a tile's picture has (a blank or invisible picture has one or two).
const tileColors = (label) =>
  b.eval(`(() => { const btn = document.querySelector('button[title="Add: ' + ${J(label)} + '"]'); const c = btn?.querySelector('canvas'); if (!c) return -1; const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; const s = new Set(); for (let i = 0; i < d.length; i += 4) s.add((d[i] >> 3) + ',' + (d[i+1] >> 3) + ',' + (d[i+2] >> 3)); return s.size; })()`);
try {
  await b.goto(`${BASE}/studio`);
  await b.waitFor(`!!window.__studio?.recipe`, 60000);
  await b.eval(`__studio.recipe(${J({ template: 'pTemps', format: '4x5' })})`);
  await b.waitFor(`[...document.querySelectorAll('[data-export] button')].some((x) => x.textContent.trim() === 'Save image' && !x.disabled)`, 120000);
  await b.waitFor(`document.querySelectorAll('[data-start]').length > 0`, 60000);
  await b.sleep(1500);
  await b.eval(`document.querySelector('[data-start=clean]').click()`);
  await b.sleep(1200);
  ok('the Elements tab opens', await b.eval(`(() => { const x = [...document.querySelectorAll('button')].find(e => e.textContent.trim() === 'Elements'); if (!x) return false; x.click(); return true; })()`));
  await b.sleep(800);
  const groups = await b.eval(`[...document.querySelectorAll('h3')].map(h => h.textContent.trim())`);
  const want = ['Text', 'Headlines', 'Shapes', 'Gradients', 'Annotations', 'Broadcast', 'Cards', 'Keys', 'Weather data', 'Maps'];
  ok('the groups come words first, data and maps last', want.every((g, i) => groups.indexOf(g) >= 0 && (i === 0 || groups.indexOf(g) > groups.indexOf(want[i - 1]))), J(groups));
  await b.sleep(2500); // web fonts in
  for (const label of ['Shade from the top', 'Shade from the bottom', 'Shade from the side', 'Accent wash', 'Kicker and headline', 'Ticker bar', 'Key in a card']) {
    const n = await tileColors(label);
    ok(`"${label}" has a picture you can see`, n >= 4, `${n} colors`);
  }
  // (Waited for, up to 15 s: under load the font can arrive after the fixed pause above.)
  await b.waitFor(`document.fonts.check('400 40px "Anton"')`, 15000).catch(() => {});
  ok('the Impact headline\'s picture is drawn in Anton (font loaded)', await b.eval(`document.fonts.check('400 40px "Anton"')`));

  // Insert: a group of editable pieces, selected.
  const before = (await view()).elements.length;
  ok('Kicker and headline inserts', await clickSel('button[title="Add: Kicker and headline"]'));
  await b.sleep(500);
  let v = await view();
  const added = v.elements.slice(before);
  const top = added.filter((e) => !added.some((p) => p.id === e.parent));
  ok('it arrives as one selected group of text pieces', top.length === 1 && top[0].type === 'group' && v.selected.length === 1 && v.selected[0] === top[0].id && added.filter((e) => e.type === 'text').length === 2, J({ top, sel: v.selected }));
  ok('Replace is offered for the selected piece', await b.eval(`!!document.querySelector('[data-replace=headlineBand]')`));
  ok('Replace is not offered for maps or keys', await b.eval(`!document.querySelector('[data-replace=map]') && !document.querySelector('[data-replace=keyCard]')`));
  // Type words into the headline, then replace with the band: the words carry over.
  const head = added.filter((e) => e.type === 'text').sort((a, b) => (b.text || '').length - (a.text || '').length)[0];
  await b.eval(`__studio.compEditor.actions.update(${J(head.id)}, { text: 'Storms this evening' })`);
  await b.eval(`__studio.compEditor.actions.select([${J(top[0].id)}])`);
  await b.sleep(400);
  const past0 = await b.eval(`__studio.hist().past.length`);
  ok('Replace with "Headline on a band"', await clickSel('[data-replace=headlineBand]'));
  await b.sleep(500);
  v = await view();
  ok('the old piece is gone', !v.elements.some((e) => e.id === top[0].id));
  ok('the new piece keeps your words', v.elements.some((e) => e.type === 'text' && e.text === 'Storms this evening'), J(v.elements.filter((e) => e.type === 'text').map((e) => e.text)));
  ok('Replace is one undo step', (await b.eval(`__studio.hist().past.length`)) === past0 + 1);
  await b.key('z', { modifiers: 2 });
  await b.sleep(400);
  v = await view();
  ok('Undo brings the old piece back', v.elements.some((e) => e.id === top[0].id) && v.elements.some((e) => e.id === head.id && e.text === 'Storms this evening'));

  // A piece in a web font: the canvas draws it in that font.
  ok('Impact headline inserts', await clickSel('button[title="Add: Impact headline"]'));
  await b.sleep(2500);
  v = await view();
  ok('it is set in Anton', v.elements.some((e) => e.type === 'text' && e.style.font === 'anton'));
  ok('Anton is loaded for the canvas', await b.eval(`document.fonts.check('400 40px "Anton"')`));

  // The key pieces: the graphic's own key, in a card.
  ok('Key in a card is available on a graphic with a key', await b.eval(`!document.querySelector('button[title="Add: Key in a card"]')?.disabled`));
  const n0 = (await view()).elements.length;
  ok('Key in a card inserts', await clickSel('button[title="Add: Key in a card"]'));
  await b.sleep(600);
  v = await view();
  const key = v.elements.slice(n0).find((e) => e.type === 'legend');
  ok('it holds a key that reads the graphic\'s own key', !!key && !!(key.source?.template || key.source?.forecast || key.source?.map), J(key));
} catch (e) {
  ok('ran without error', false, e?.message || String(e));
} finally {
  await b.close();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
