// The inspiration gallery's finished designs (plan L6: gallery.js kind 'piece', galleryPiece.js):
// each opened from Studio's home, under "Finished designs", as a person would. Each must open as
// a new, untitled piece in the shape it was made in, with every element of the file, its data
// read (county maps from their kept values, tornado paths from the archive), its source credit
// drawn, nothing left loading, and every part editable without changing the example itself.
// One is saved as an image.
// node scripts/e2e/gallery-open.mjs <scratch>   (dev server on 5199, or BASE)
import { launch } from './cdp.mjs';
import { rmSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { GALLERY } from '../../src/studio/gallery.js';
import { PIECES } from './gallery-pieces.mjs';

const OUT = process.argv[2] || 'tmp-e2e';
const BASE = process.env.BASE || 'http://127.0.0.1:5199';
const DL = `${OUT}/downloads-gallery-open`;
rmSync(DL, { recursive: true, force: true });
mkdirSync(DL, { recursive: true });
const profile = `${OUT}/profile-gallery-open`;
rmSync(profile, { recursive: true, force: true });
let pass = 0;
let fail = 0;
const ok = (name, cond, detail = '') => {
  if (cond) pass++;
  else fail++;
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${cond || !detail ? '' : ` (${detail})`}`);
};
const J = JSON.stringify;
const SIZES = { '1x1': [1080, 1080], '4x5': [1080, 1350], '9x16': [1080, 1920], '16x9': [1920, 1080] };
const b = await launch({ profile, port: 9465, width: 1500, height: 1000, home: true });
const crashes = () => b.errors.filter((e) => /TypeError|ReferenceError|SyntaxError|RangeError/.test(String(e)));
const files = () => readdirSync(DL).filter((f) => !f.endsWith('.crdownload'));
const pieces = GALLERY.filter((g) => g.kind === 'piece');
const settled = async (id, ms = 90000) => {
  const t0 = Date.now();
  for (;;) {
    const s = await b.eval(`__studio.statOf(${J(id)})`);
    if (s && s.status !== 'loading') return s;
    if (Date.now() - t0 > ms) return s;
    await b.sleep(400);
  }
};
const toFinished = async () => {
  await b.goto(`${BASE}/studio`);
  await b.waitFor(`!!document.querySelector('[data-studio-home]')`, 30000);
  await b.eval(`[...document.querySelectorAll('[role=radio]')].find((x) => x.textContent.trim() === 'Finished designs').click()`);
  await b.sleep(250);
};

try {
  await b.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: process.platform === 'win32' ? DL.replace(/\//g, '\\') : DL });
  await toFinished();
  const shown = await b.eval(`[...document.querySelectorAll('[data-gallery]')].map((x) => ({ id: x.dataset.gallery, data: /Data: .*\\d{4}/.test(x.textContent), pic: !!x.querySelector('img') }))`);
  ok('home: "Finished designs" lists every finished design', shown.length === pieces.length && pieces.every((g) => shown.some((s) => s.id === g.id)), J(shown.map((s) => s.id)));
  ok('home: each card states its data and date, with its picture', shown.every((s) => s.data && s.pic), J(shown));

  for (const g of pieces) {
    const made = PIECES.find((p) => p.id === g.id);
    const file = JSON.parse(readFileSync(`public${g.recipe.piece}`, 'utf8'));
    const want = file.state.composition.elements.length;
    await toFinished();
    await b.eval(`[...document.querySelectorAll('[data-gallery=${J(g.id)}] button')].find((x) => x.textContent.trim() === 'Open editable design').click()`);
    await b.waitFor(`!!document.querySelector('[aria-label="Preview"] canvas') && window.__studio?.comp?.().elements.length === ${want}`, 30000).catch(() => {});
    const els = await b.eval(`__studio.comp().elements`);
    ok(`${g.id}: opens with every element of the example`, els.length === want && els.every((e, i) => e.id === file.state.composition.elements[i].id), `${els.length} of ${want}`);
    ok(`${g.id}: a new, untitled piece`, await b.eval(`document.body.textContent.includes('Untitled')`));
    const [w, h] = SIZES[made.recipe.format];
    const size = await b.eval(`(() => { const c = document.querySelector('[aria-label="Preview"] canvas'); return [c.width, c.height]; })()`);
    ok(`${g.id}: in the shape it was made in (${made.recipe.format})`, size[0] === w && size[1] === h, J(size));
    // Its data, read: county maps from their kept values; parts made for a map follow it.
    for (const m of els.filter((e) => e.type === 'statmap')) {
      const s = await settled(m.id);
      ok(`${g.id}: the county map shows its kept values`, s?.status === 'ready' && s.rows.length > 0, J(s && { status: s.status, why: s.why }));
    }
    for (const p of els.filter((e) => e.data?.from)) {
      const s = await settled(p.id);
      ok(`${g.id}: a part made for the map follows it`, s?.status === 'ready', J(s && { status: s.status, why: s.why }));
    }
    // Saving would not be refused, and nothing is still loading.
    await b.waitFor(`[...document.querySelectorAll('button')].some(x => x.textContent.trim() === 'Save image' && !x.disabled)`, 90000).catch(() => {});
    const before = await b.eval(`document.querySelector('[aria-label="Before saving"]')?.innerText || ''`);
    ok(`${g.id}: ready to save, nothing still loading`, !/still loading|can't be shown/i.test(before) && (await b.eval(`[...document.querySelectorAll('button')].some(x => x.textContent.trim() === 'Save image' && !x.disabled)`)), before.slice(0, 160));
    const advice = await b.eval(`[...document.querySelectorAll('[data-advice]')].map((x) => x.textContent.trim())`);
    ok(`${g.id}: nothing that could mislead (its time, its keys, no sample words)`, advice.length === 0, J(advice));
    const credit = await b.eval(`(() => { const c = __studio.comp().elements.find(e => e.type === 'credit' && !e.hidden); return c ? __studio.creditWords(c.id) : ''; })()`);
    ok(`${g.id}: its source credit is drawn`, /^Data: /.test(credit || '') && (credit || '').length > 30, credit);
    // Editable: a headline changes in the piece; the example file is untouched.
    const t = els.find((e) => e.type === 'text' && typeof e.text === 'string' && e.text.length > 4);
    await b.eval(`__studio.compEditor.actions.update(${J(t.id)}, { text: 'Edited here' })`);
    await b.sleep(200);
    const edited = await b.eval(`__studio.comp().elements.find(e => e.id === ${J(t.id)}).text`);
    const again = await b.eval(`fetch(${J(g.recipe.piece)}).then(r => r.json()).then(j => j.state.composition.elements.find(e => e.id === ${J(t.id)}).text)`);
    ok(`${g.id}: its words are yours to edit; the example is unchanged`, edited === 'Edited here' && again === t.text, J({ edited, again }));
    if (g.id === 'county-surveys-ok') {
      await b.eval(`[...document.querySelectorAll('button')].find(x => x.textContent.trim() === 'Save image').click()`);
      for (let i = 0; i < 80 && !files().some((f) => f.endsWith('.png')); i++) await b.sleep(250);
      ok(`${g.id}: saves as an image`, files().some((f) => f.endsWith('.png')), (await b.eval(`document.body.innerText.match(/Not saved:[^\\n]*/)?.[0] || ''`)) || files().join(', '));
    }
  }

  // A file that isn't one is refused with a reason, and the editor is left as it was.
  const n0 = await b.eval(`__studio.comp().elements.length`);
  await b.eval(`__studio.recipe({ piece: '/studio/gallery/tracks-editorial.webp', template: 'bTracks' })`);
  await b.waitFor(`document.body.textContent.includes("couldn't be read")`, 15000).catch(() => {});
  ok('a file that is not an example is refused with a reason, the piece left alone', (await b.eval(`document.body.textContent.includes("couldn't be read")`)) && (await b.eval(`__studio.comp().elements.length`)) === n0);
  ok('no script errors', crashes().length === 0, crashes().slice(0, 3).join(' | '));
} catch (e) {
  ok('ran without error', false, e?.message || String(e));
} finally {
  await b.close();
}
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
