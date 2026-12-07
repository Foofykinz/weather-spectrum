// Milestone E (docs/studio-platform-plan.md): video compositions. Elements
// that come in, go out and move between keyframes (drawn where they should be
// at each moment, edited at the moment the preview is on); your own scenes in
// the scene list (blank, from a design, copied, removed, their elements their
// own); narration and captions kept in step; a real MP4 saved with them.
// node scripts/e2e/composition-e.mjs <scratch>   (dev server on 5199)
import { launch } from './cdp.mjs';
import { rmSync, mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs';

const OUT = process.argv[2];
const BASE = process.env.BASE || 'http://127.0.0.1:5199';
const DL = `${OUT}/downloads-e`;
rmSync(DL, { recursive: true, force: true });
mkdirSync(DL, { recursive: true });
const results = [];
const ok = (name, cond, detail = '') => results.push(`${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ` (${detail})` : ''}`);
const profile = `${OUT}/profile-comp-e`;
rmSync(profile, { recursive: true, force: true });
const b = await launch({ profile, port: 9431 });
const clickText = (sel, text) => b.eval(`(() => { const el = [...document.querySelectorAll(${JSON.stringify(sel)})].find(x => x.textContent.trim().startsWith(${JSON.stringify(text)})); if (!el) throw new Error('no ' + ${JSON.stringify(text)}); el.click(); return true; })()`);
const setSelect = (label, value) => b.eval(`(() => { const s = document.querySelector('select[aria-label=${JSON.stringify(label)}]'); if (!s) throw new Error('no select ' + ${JSON.stringify(label)}); const set = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set; set.call(s, ${JSON.stringify(value)}); s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
const seek = async (t) => {
  await b.eval(`__studio.seek(${t})`);
  await b.sleep(350);
  await b.eval(`__studio.drawAt(${t})`);
};
// The color at a canvas point after drawing that moment.
const pixel = (x, y) => b.eval(`(() => { const d = document.querySelector('[aria-label=Preview] canvas').getContext('2d').getImageData(${Math.round(x)}, ${Math.round(y)}, 1, 1).data; return [d[0], d[1], d[2]]; })()`);
const magenta = ([r, g, bl]) => r > 200 && g < 80 && bl > 200;
const els = () => b.eval(`__studio.comp().elements.filter(e => e.type !== 'template')`);
const addBox = async () => {
  await b.eval(`[...document.querySelectorAll('[role=tab]')].find(x => x.textContent === 'Elements').click()`);
  await b.sleep(200);
  await b.eval(`[...document.querySelectorAll('button')].find(x => x.title === 'Add: Box').click()`);
  await b.sleep(300);
  const id = await b.eval(`__studio.compEditor.state.sel[0]`);
  await b.eval(`__studio.compEditor.actions.update(${JSON.stringify(id)}, { style: { fill: '#ff00ff', stroke: null, strokeW: 0, shadow: false, gradient: null } })`);
  return id;
};
const viewBox = (id) => b.eval(`__studio.compEditor.view().find(e => e.id === ${JSON.stringify(id)})?.box || null`);
const mp4Seconds = (file) => {
  const buf = readFileSync(file);
  const i = buf.indexOf('mvhd');
  if (i < 0) return null;
  const v = buf[i + 4];
  return v === 1 ? Number(buf.readBigUInt64BE(i + 28)) / buf.readUInt32BE(i + 24) : buf.readUInt32BE(i + 20) / buf.readUInt32BE(i + 16);
};

try {
  await b.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: (process.platform === 'win32' ? DL.replace(/\//g, '\\') : DL) });
  await b.goto(`${BASE}/studio`);
  await b.eval(`localStorage.setItem('ws.studio.backdrop', 'plain'); localStorage.setItem('ws.studio.roads', 'false'); localStorage.setItem('ws.studio.sec.scenes', 'true')`);
  // A design to make a scene from: a box and a title tied to its own template (which can't come along).
  await b.eval(`(async () => {
    const D = await import('/src/studio/composition/document.js');
    const S = await import('/src/studio/designStore.js');
    const G = await import('/src/studio/composition/designs.js');
    let doc = D.newComposition({ format: '9x16', kind: 'video' });
    doc = { ...doc, elements: [
      D.newElement('rect', { name: 'Design box', box: { x: 100, y: 300, w: 500, h: 300 }, style: { fill: '#00ff00', stroke: null, strokeW: 0, shadow: false } }),
      D.newElement('text', { name: 'Design words', text: 'From my design', box: { x: 100, y: 700, w: 880, h: 140 } }),
      D.newElement('text', { name: 'Template title', source: { template: 'title' }, box: { x: 40, y: 40, w: 1000, h: 100 } }),
    ] };
    await S.putDesign(G.designFrom(doc, { name: 'Scene design', kind: 'layout' }));
  })()`);
  await b.goto(`${BASE}/studio`);
  await b.waitFor(`!!window.__studio?.compEditor`);
  await clickText('[role=tab]', 'Video');
  await b.eval(`[...document.querySelectorAll('nav button')].find(x => x.querySelector('span')?.textContent === 'Top 3 tornado-warned states').click()`);
  await b.waitFor(`!!window.__studio?.video?.draw && !!window.__studio.timeline()`, 90000);
  await b.sleep(1500);
  const dur0 = await b.eval(`__studio.timeline().duration`);

  // ---------- Coming in and going out.
  const box1 = await addBox();
  await b.eval(`__studio.compEditor.actions.update(${JSON.stringify(box1)}, { time: { from: 1, to: 5 } })`);
  await seek(2);
  await b.waitFor(`!!document.querySelector('select[aria-label="Comes in"]')`, 5000).catch(() => {});
  await setSelect('Comes in', 'rise');
  await setSelect('Goes out', 'fade');
  await b.sleep(200);
  const an = await b.eval(`__studio.comp().elements.find(e => e.id === ${JSON.stringify(box1)}).anim`);
  ok('Motion: an entrance and an exit are set from the inspector', an?.in?.kind === 'rise' && an?.out?.kind === 'fade', JSON.stringify(an));
  const base1 = await b.eval(`__studio.comp().elements.find(e => e.id === ${JSON.stringify(box1)}).box`);
  const cx = base1.x + base1.w / 2;
  const cy = base1.y + base1.h / 2;
  await seek(3);
  ok('in its time, fully in: drawn in its place', magenta(await pixel(cx, cy)));
  await seek(1.05);
  const early = await viewBox(box1);
  ok('just arriving: below its place, still faint', early && early.y > base1.y + 50 && !magenta(await pixel(cx, cy)), JSON.stringify(early));
  await seek(4.97);
  ok('leaving: fading out', !magenta(await pixel(cx, cy)));
  await seek(6);
  ok('after its time: not drawn and not selectable', !(await viewBox(box1)));

  // ---------- Keyframes: added, then recorded by moving it at another moment.
  const box2 = await addBox();
  await seek(1);
  await b.eval(`__studio.compEditor.actions.select([${JSON.stringify(box2)}])`);
  await b.sleep(300);
  await clickText('button', 'Add a keyframe at');
  await b.sleep(200);
  await seek(3);
  const at3 = await viewBox(box2);
  await b.eval(`(() => { const E = __studio.compEditor; E.down([${at3.x + at3.w / 2}, ${at3.y + at3.h / 2}]); E.move([${at3.x + at3.w / 2 + 300}, ${at3.y + at3.h / 2 + 200}]); E.up(); })()`);
  await b.sleep(300);
  const el2 = await b.eval(`__studio.comp().elements.find(e => e.id === ${JSON.stringify(box2)})`);
  const keys = el2.anim?.keys || [];
  ok('moving it at 3 s with a keyframe at 1 s records a second keyframe', keys.length === 2 && Math.abs(keys[1].t - 3) < 0.06 && Math.abs(keys[1].dx - 300) < 2 && Math.abs(keys[1].dy - 200) < 2, JSON.stringify(keys.map((k) => [k.t, Math.round(k.dx), Math.round(k.dy)])));
  ok('its own place is unchanged', JSON.stringify(el2.box) === JSON.stringify(at3), JSON.stringify(el2.box));
  await seek(2);
  const mid = await viewBox(box2);
  ok('halfway between the keys: halfway along', Math.abs(mid.x - (at3.x + 150)) < 3 && Math.abs(mid.y - (at3.y + 100)) < 3, JSON.stringify(mid));
  ok('drawn there', magenta(await pixel(mid.x + mid.w / 2, mid.y + mid.h / 2)));
  await b.eval(`__studio.compEditor.actions.remove()`);
  await b.eval(`__studio.compEditor.actions.select([${JSON.stringify(box1)}])`);
  await b.eval(`__studio.compEditor.actions.remove()`);

  // ---------- Your scene.
  const scriptBefore = await b.eval(`__studio.timeline().script.map(l => ({ key: l.key, at: l.at }))`);
  await seek(0.5);
  const firstEnd = await b.eval(`(() => { const it = __studio.timeline().items[0]; return it.start + it.len; })()`);
  await clickText('button', 'Add your scene');
  await b.waitFor(`__studio.timeline().items.some(x => x.type === 'layout')`, 5000);
  await b.sleep(800);
  const tl = await b.eval(`__studio.timeline()`);
  const mine = tl.items.find((x) => x.type === 'layout');
  ok('"Add your scene" puts a 5-second scene after the one the preview is on', !!mine && Math.abs(mine.start - firstEnd) < 0.01 && mine.len === 5, mine ? `${mine.start.toFixed(2)} + ${mine.len}` : 'none');
  ok('the video is that much longer', Math.abs(tl.duration - (dur0 + 5)) < 0.01, `${dur0.toFixed(2)} -> ${tl.duration.toFixed(2)}`);
  ok('the preview went to it', (await b.eval(`__studio.clock()`)) >= mine.start && (await b.eval(`__studio.clock()`)) < mine.start + mine.len);
  // Narration and captions: before the scene unchanged; after it, later by exactly its length.
  const scriptAfter = tl.script.map((l) => ({ key: l.key, at: l.at }));
  const shifted = scriptBefore.every((l, i) => {
    const a = scriptAfter[i];
    if (!a || a.key !== l.key) return false;
    const by = l.at[0] >= firstEnd - 1e-6 ? 5 : 0;
    return Math.abs(a.at[0] - (l.at[0] + by)) < 0.011 && Math.abs(a.at[1] - (l.at[1] + by)) < 0.011;
  });
  ok('narration and captions keep their timing (after your scene, later by its length)', shifted && scriptAfter.length === scriptBefore.length);
  // An element added while it's on screen belongs to it.
  await seek(mine.start + 1);
  const inScene = await addBox();
  const e1 = (await els()).find((e) => e.id === inScene);
  ok('an element added while your scene shows belongs to it', e1.scene === mine.uid, String(e1.scene));
  const bx = e1.box;
  ok('drawn on your scene (its own background, not the template)', magenta(await pixel(bx.x + bx.w / 2, bx.y + bx.h / 2)));
  const bg = await pixel(5, 5);
  ok("your scene's background fills the frame", Math.abs(bg[0] - 0x0b) < 12 && Math.abs(bg[1] - 0x12) < 12 && Math.abs(bg[2] - 0x20) < 12, JSON.stringify(bg));
  await b.eval(`__studio.compEditor.actions.setAnim(${JSON.stringify(inScene)}, { in: { kind: 'pop', dur: 0.8 } })`);
  await seek(mine.start + 0.1);
  const popping = await viewBox(inScene);
  ok("its motion counts from the scene's start (popping in at 0.1 s)", popping && popping.w < bx.w * 0.95, JSON.stringify(popping));
  await seek(0.5);
  ok('not shown or selectable outside its scene', !(await viewBox(inScene)));
  // Copy and remove (the Scenes list is in the panel when nothing is selected).
  await seek(mine.start + 1);
  await b.eval(`__studio.compEditor.actions.select([])`);
  await b.sleep(300);
  const row = `[...document.querySelectorAll('[aria-label=Scenes] li')].find(li => li.querySelector('input[aria-label$=" name"]'))`;
  await b.eval(`[...${row}.querySelectorAll('button')].find(x => x.textContent.trim() === 'Copy').click()`);
  await b.sleep(600);
  const layouts = await b.eval(`__studio.timeline().items.filter(x => x.type === 'layout').map(x => x.uid)`);
  const copyUid = layouts.find((u) => u !== mine.uid);
  const copied = (await els()).filter((e) => e.scene === copyUid);
  ok('copying your scene copies its elements (with their motion)', layouts.length === 2 && copied.length === 1 && copied[0].id !== inScene && copied[0].anim?.in?.kind === 'pop', `${layouts.length} scenes, ${copied.length} copied`);
  await b.eval(`(() => { const li = [...document.querySelectorAll('[aria-label=Scenes] li')].filter(li => li.querySelector('input[aria-label$=" name"]'))[1]; [...li.querySelectorAll('button')].find(x => x.textContent.trim() === 'Remove').click(); })()`);
  await b.sleep(600);
  ok('removing it removes its elements', !(await els()).some((e) => e.scene === copyUid) && (await b.eval(`__studio.timeline().items.filter(x => x.type === 'layout').length`)) === 1);
  // From a design: what's tied to its template stays out, and the message says so.
  await seek(0.5);
  await setSelect('Add a scene from one of your designs', await b.eval(`[...document.querySelector('select[aria-label="Add a scene from one of your designs"]').options].find(o => o.textContent === 'Scene design').value`));
  await b.sleep(800);
  const fromDesign = await b.eval(`__studio.timeline().items.find(x => x.type === 'layout' && x.name === 'Scene design')`);
  const dEls = fromDesign ? (await els()).filter((e) => e.scene === fromDesign.uid) : [];
  const msg = await b.eval(`document.body.innerText.includes('Left out (they belong to its own template): Template title')`);
  ok('a scene from your design: its own elements, without what belongs to its template', dEls.length === 2 && dEls.every((e) => !e.source?.template) && msg, `${dEls.map((e) => e.name).join(', ')}; message ${msg}`);
  if (fromDesign) {
    await seek(fromDesign.start + 2);
    const g = dEls.find((e) => e.type === 'rect').box;
    const px = await pixel(g.x + g.w / 2, g.y + g.h / 2);
    ok("the design's box is drawn in its scene", px[1] > 200 && px[0] < 80, JSON.stringify(px));
  }

  // ---------- A real MP4 with your scenes and motion.
  const want = await b.eval(`__studio.timeline().duration`);
  await b.waitFor(`[...document.querySelectorAll('button')].some(x => x.textContent.trim() === 'Save video' && !x.disabled)`, 30000);
  await clickText('button', 'Save video');
  const t0 = Date.now();
  for (let i = 0; i < 900 && !readdirSync(DL).some((f) => /\.(mp4|webm)$/.test(f) && !f.endsWith('.crdownload')); i++) await b.sleep(500);
  const vid = readdirSync(DL).find((f) => /\.(mp4|webm)$/.test(f));
  const secs = vid && vid.endsWith('.mp4') ? mp4Seconds(`${DL}/${vid}`) : null;
  ok('the video saves with your scenes in it (MP4, as long as the timeline)', !!vid && statSync(`${DL}/${vid}`).size > 100000 && (secs == null || Math.abs(secs - want) < 0.6), `${vid || 'none'}, ${secs?.toFixed(2)} s of ${want.toFixed(2)} s, in ${Math.round((Date.now() - t0) / 1000)} s; ${await b.eval(`document.querySelector('[role=status]')?.innerText || ''`)}`);

  const errs = b.errors.filter((e) => !String(e).includes('OneSignal'));
  ok('no page errors', errs.length === 0, errs.slice(0, 2).join(' | '));
} catch (err) {
  results.push(`FAIL crashed: ${err.stack || err.message}`);
} finally {
  b.close();
}
console.log(results.join('\n'));
