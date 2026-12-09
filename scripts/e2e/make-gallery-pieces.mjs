// Makes the gallery's finished designs (src/studio/gallery.js kind 'piece', plan L6): each one built
// in Studio itself, from archived data on fixed past dates, then saved as a file the gallery opens as
// a new untitled piece (src/studio/galleryPiece.js), with its preview picture. Nothing is typed in
// but the headline words, and those only say what the data is and when.
//   - Starting points on SPC's tornado tracks of a past storm day.
//   - A state's counties from a past outbreak (plan L5a), its values kept (the services change).
// node scripts/e2e/make-gallery-pieces.mjs <scratch> [only-id]   (dev server on 5199, or BASE)
import { launch } from './cdp.mjs';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { galleryPieceFile } from '../../src/studio/galleryPiece.js';
import { PIECES } from './gallery-pieces.mjs';

const OUT = process.argv[2] || 'tmp-e2e';
const ONLY = process.argv[3] || '';
const BASE = process.env.BASE || 'http://127.0.0.1:5199';
const DEST = 'public/studio/gallery';
mkdirSync(DEST, { recursive: true });
const profile = `${OUT}/profile-gallery-pieces`;
rmSync(profile, { recursive: true, force: true });
const b = await launch({ profile, port: 9464, width: 1500, height: 1000 });
const J = JSON.stringify;
const press = `(x) => { x.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); x.dispatchEvent(new PointerEvent('pointerup', { bubbles: true })); x.click(); }`;
const clickText = (sel, text) => b.eval(`(() => { const x = [...document.querySelectorAll(${J(sel)})].find(e => e.textContent.trim() === ${J(text)}); if (!x) return false; (${press})(x); return true; })()`);
const els = () => b.eval(`__studio.comp().elements`);
const A = (call) => b.eval(`__studio.compEditor.actions.${call}`);
const saveReady = (ms = 120000) => b.waitFor(`[...document.querySelectorAll('[data-export] button')].some((x) => x.textContent.trim() === 'Save image' && !x.disabled)`, ms);
// The words: each placeholder (or a blank statistics graphic's own words) replaced, matched without case.
const setWords = (words) =>
  b.eval(`(() => {
    const W = ${J(words)};
    const d = __studio.comp();
    let n = 0;
    for (const e of d.elements) {
      if (e.type !== 'text') continue;
      const t = String(e.text || '').trim().toLowerCase();
      for (const [from, to] of Object.entries(W)) if (t === from.toLowerCase()) { __studio.compEditor.actions.update(e.id, { text: to }); n++; }
    }
    return n;
  })()`);
const statReady = async (id, ms = 120000) => {
  const t0 = Date.now();
  for (;;) {
    const s = await b.eval(`__studio.statOf(${J(id)})`);
    if (s?.status === 'ready') return s;
    if (s?.status === 'unavailable' || Date.now() - t0 > ms) throw new Error(`statistic not ready: ${J(s)}`);
    await b.sleep(500);
  }
};
const settleMaps = async () => {
  for (let i = 0; i < 2; i++) {
    await b.eval(`__studio.drawAt(0, true)`);
    await b.eval(`import('/src/studio/canvas.js').then(C => Promise.race([C.tilesSettled(), new Promise(r => setTimeout(r, 15000))]))`);
    await b.sleep(800);
  }
};

let made = 0;
const todo = PIECES.filter((p) => !ONLY || p.id === ONLY);
try {
  for (const p of todo) {
    await b.goto(`${BASE}/studio`);
    await b.waitFor(`!!window.__studio?.recipe`, 60000);
    await b.eval(`__studio.recipe(${J(p.recipe)})`);
    await saveReady();
    await b.sleep(1500);
    if (p.start) {
      await b.waitFor(`!!document.querySelector('[data-start=${p.start}]') && !document.querySelector('[data-start=${p.start}]').disabled`, 60000);
      await b.eval(`document.querySelector('[data-start=${p.start}]').click()`);
      await b.sleep(1500);
    }
    if (p.county) {
      // The state map from the element library, its data chosen, its values kept, its parts placed.
      await clickText('[role=tab]', 'Elements');
      await b.sleep(600);
      await b.eval(`[...document.querySelectorAll('button')].find(x => x.title === 'Add: A state, county by county').click()`);
      await b.sleep(800);
      const map = (await els()).find((e) => e.type === 'statmap');
      const legend = (await els()).find((e) => e.type === 'legend' && e.source?.map === map.id);
      await A(`update(${J(map.id)}, { data: { q: ${J(p.county.q)}, mode: 'live', pinned: null }, smap: { ...__studio.comp().elements.find(e => e.id === ${J(map.id)}).smap, level: 'county', labels: 'none', ...${J(p.county.smap || {})} } })`);
      // setBox, not update: in a shape other than the project's first, boxes live in that shape's own layout.
      await A(`setBox(${J(map.id)}, ${J(p.county.map)})`);
      await A(`setBox(${J(legend.id)}, ${J(p.county.legend)})`);
      await statReady(map.id);
      await A(`select([${J(map.id)}])`);
      await b.sleep(600);
      if (!(await clickText('[aria-label="Values"] button', 'Keep these'))) throw new Error('no Keep these');
      await b.sleep(600);
      for (const part of p.county.parts || []) {
        await A(`select([${J(map.id)}])`);
        await b.sleep(200);
        await b.eval(`[...document.querySelectorAll('button')].find(x => x.title === ${J(`Add: ${part.preset}`)}).click()`);
        await b.sleep(600);
        const el = (await els()).filter((e) => e.data?.from === map.id).pop();
        if (part.patch) await A(`update(${J(el.id)}, ${J(part.patch)})`);
        await A(`setBox(${J(el.id)}, ${J(part.box)})`);
      }
      await A('clear()');
    }
    const n = await setWords(p.words || {});
    if (Object.keys(p.words || {}).length && !n) throw new Error(`${p.id}: no words placed`);
    await saveReady();
    await settleMaps();
    // Nothing left to say before saving (the gallery shows finished work).
    const issues = await b.eval(`document.querySelector('[aria-label="Before saving"]')?.innerText || ''`);
    if (/still loading|can't be shown/i.test(issues)) throw new Error(`${p.id}: ${issues}`);
    // The piece's own credit, as drawn (a statistic's, else the template's credit element).
    const credit = await b.eval(`__studio.creditWords?.() || (() => { const c = __studio.comp().elements.find(e => e.type === 'credit' && !e.hidden); return c ? __studio.creditWords(c.id) : ''; })() || ''`);
    if (!credit) throw new Error(`${p.id}: no credit`);
    const state = await b.eval(`__studio.snapshot()`);
    writeFileSync(`${DEST}/${p.id}.json`, JSON.stringify(galleryPieceFile(p.id, state, credit)));
    const url = await b.eval(`(() => {
      const c = document.querySelector('[aria-label="Preview"] canvas');
      const w = 480, h = Math.round(480 * c.height / c.width);
      const o = document.createElement('canvas');
      o.width = w; o.height = h;
      const x = o.getContext('2d');
      x.imageSmoothingQuality = 'high';
      x.drawImage(c, 0, 0, w, h);
      return o.toDataURL('image/webp', 0.84);
    })()`);
    writeFileSync(`${DEST}/${p.id}.webp`, Buffer.from(url.split(',')[1], 'base64'));
    // A full-size look for checking (scratch only).
    const big = await b.eval(`document.querySelector('[aria-label="Preview"] canvas').toDataURL('image/jpeg', 0.85)`);
    writeFileSync(`${OUT}/piece-${p.id}.jpg`, Buffer.from(big.split(',')[1], 'base64'));
    made++;
    console.log(`made ${p.id} (${credit})`);
  }
} finally {
  await b.close();
}
console.log(`${made} of ${todo.length} pieces in ${DEST}`);
