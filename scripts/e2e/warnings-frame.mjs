// Tornado warnings in a time frame (Studio's still graphic), December 5, 2026 (live archive: the
// IEM): the warnings found from the archive for the day in its zone, the counts bound to them, a
// state, a custom time frame, the presets and shapes, colors by type or by time (one undo step),
// saved and reopened exactly (the data kept with the project), and the image file.
// node scripts/e2e/warnings-frame.mjs <scratch>   (dev server on 5199, or BASE)
import { launch } from './cdp.mjs';
import { mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs';

const OUT = process.argv[2] || 'tmp-e2e';
const BASE = process.env.BASE || 'http://127.0.0.1:5199';
const DL = `${OUT}/downloads-frame`;
const profile = `${OUT}/profile-frame-e2e`;
rmSync(profile, { recursive: true, force: true });
let pass = 0;
let fail = 0;
const ok = (name, cond, detail = '') => {
  if (cond) pass++;
  else fail++;
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${cond || !detail ? '' : ` (${detail})`}`);
};
const b = await launch({ profile, port: 9465, width: 1500, height: 950 });
const comp = () => b.eval(`__studio.comp()`);
// Drawn and read in one step.
const wordsOf = (name) => b.eval(`(() => { __studio.drawAt(0, true); const e = __studio.comp().elements.find((x) => x.name === ${JSON.stringify(name)}); return e ? __studio.creditWords(e.id) : null; })()`);
const click = (sel, text) => b.eval(`(() => { const x = [...document.querySelectorAll(${JSON.stringify(sel)})].find((e) => e.textContent.trim() === ${JSON.stringify(text)}); x?.click(); return !!x; })()`);
const setInput = (sel, v) => b.eval(`(() => { const r = document.querySelector(${JSON.stringify(sel)}); const proto = r.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype; Object.getOwnPropertyDescriptor(proto, 'value').set.call(r, ${JSON.stringify(v)}); r.dispatchEvent(new Event('input', { bubbles: true })); r.dispatchEvent(new Event('change', { bubbles: true })); })()`);
const found = async (prev = null) => {
  await b.waitFor(`(() => { const x = document.querySelector('[data-replay-found]'); return !!x && x.textContent !== ${JSON.stringify(prev)}; })()`, 180000);
  await b.sleep(1200);
  const t = await b.eval(`document.querySelector('[data-replay-found]').textContent`);
  return { text: t, n: Number(/(\d+) tornado warnings? issued/.exec(t)?.[1]) };
};
try {
  await b.goto(`${BASE}/studio`);
  await b.waitFor(`!!window.__studio?.recipe`, 30000);
  await b.eval(`__studio.recipe({ template: 'warnFrame', format: '4x5' })`);
  let f = await found();
  ok(`the day is found from the archive: ${f.text.slice(0, 140)}`, f.n >= 70 && /Dec 5, 12:00 AM CST to Dec 6, 12:00 AM CST/.test(f.text) && /Georgia/.test(f.text), f.text);
  let c = await comp();
  ok('a still composition with the frame and a layout for every shape', c.replay?.frame === true && ['1x1', '9x16', '16x9'].every((x) => c.variants?.[x]));
  ok(`the total is the archive's count (${await wordsOf('Total')})`, (await wordsOf('Total')) === String(f.n));
  ok(`the time frame under the title: "${await wordsOf('Time frame')}"`, (await wordsOf('Time frame')) === 'Saturday, midnight to midnight CST');
  ok(`the busiest hour: "${await wordsOf('Busiest hour')}"`, /^Busiest hour: \d{1,2}( [AP]M)? to \d{1,2} [AP]M CST, \d+ warnings issued/.test(await wordsOf('Busiest hour')));
  ok('the counts of significant warnings come from the statements (4 PDS on December 5)', (await wordsOf('Count: PDS warnings')) === '4');
  const credit = await b.eval(`(() => { const e = __studio.comp().elements.find((x) => x.type === 'credit'); return __studio.creditWords(e.id); })()`);
  ok('the credit names the warnings source and says they are not tornado paths', /IEM VTEC archive/.test(credit) && /not tornado paths/.test(credit) && !/Radar/.test(credit), credit);
  await b.waitFor(`!!document.querySelector('[data-replay-kept]')`, 30000).catch(() => {});
  ok('the data as loaded is kept with the piece', !!(await comp()).replay?.kept);

  // ---------- Presets.
  for (const [label, has, hasNot] of [['Full breakdown', ['Warnings by hour', 'Warnings by state'], []], ['Map and total', ['Total', 'Legend'], ['Busiest hour', 'Warnings by hour']], ['Map and numbers', ['Busiest hour', 'Count: PDS warnings'], ['Warnings by hour']]]) {
    const hit = await click('[aria-label="Graphic preset"] button', label);
    await b.sleep(900);
    const els = (await comp()).elements.map((e) => e.name);
    ok(`preset "${label}" lays out its own piece`, hit && has.every((x) => els.includes(x)) && hasNot.every((x) => !els.includes(x)), els.join(', '));
  }
  // ---------- Shapes.
  for (const fmt of ['1x1', '9x16', '16x9', '4x5']) {
    await b.eval(`[...document.querySelectorAll('[aria-label="Graphic shape"] [role=radio]')].find((x) => x.textContent.includes(${JSON.stringify(fmt.replace('x', ':'))}))?.click()`);
    await b.sleep(900);
    const size = await b.eval(`(() => { __studio.drawAt(0, true); const c = document.querySelector('[aria-label="Preview"] canvas'); return [c.width, c.height]; })()`);
    const want = { '9x16': [1080, 1920], '1x1': [1080, 1080], '4x5': [1080, 1350], '16x9': [1920, 1080] }[fmt];
    ok(`shape ${fmt}: drawn at ${size.join(' x ')}`, size[0] === want[0] && size[1] === want[1], JSON.stringify(size));
  }
  // ---------- Colors: by time of issue, one undo step.
  await click('[aria-label="Color the warned areas"] button', 'Color by time issued');
  await b.sleep(600);
  ok('colored by time of issue', (await comp()).replay.look.warnings.colorBy === 'time');
  await b.eval(`__studio.undo()`);
  await b.sleep(600);
  ok('undo puts the colors by type back', (await comp()).replay.look.warnings.colorBy === 'kind');

  // ---------- One state: only its warnings; the title says which. Your piece stays as you made it.
  await b.eval(`(() => { const c = __studio.comp(); const t = c.elements.find((e) => e.name === 'Title'); const n = c.elements.find((e) => e.name === 'Total'); __studio.compEditor.actions.update(t.id, { text: 'My own title' }); __studio.compEditor.actions.update(n.id, { box: { ...n.box, x: n.box.x + 40 } }); })()`);
  await b.sleep(500);
  const mine = await comp();
  await setInput('select[aria-label="State"]', 'OK');
  const fo = await found(f.text);
  const afterState = await comp();
  const el = (d, n) => d.elements.find((e) => e.name === n);
  ok('a new state keeps your piece: your title, your move, every element', el(afterState, 'Title').text === 'My own title' && el(afterState, 'Total').box.x === el(mine, 'Total').box.x && afterState.elements.length === mine.elements.length && afterState.replayTemplate.preset === mine.replayTemplate.preset, JSON.stringify([el(afterState, 'Title').text, el(afterState, 'Total').box, el(mine, 'Total').box]));
  ok(`Oklahoma alone: ${fo.n} warnings`, fo.n > 0 && fo.n < f.n && !/Georgia/.test(fo.text), fo.text);
  ok('its total and the kicker you left alone follow the data', (await wordsOf('Total')) === String(fo.n) && /OKLAHOMA/.test(el(afterState, 'Kicker').text));
  await b.waitFor(`!!document.querySelector('[data-replay-kept]')`, 30000).catch(() => {});
  ok("the new data is kept with the piece (not the old data's copy)", !!(await comp()).replay.kept && (await comp()).replay.kept !== mine.replay.kept);
  await setInput('select[aria-label="State"]', '');
  f = await found(fo.text);

  // ---------- A custom time frame (UTC): 00Z to 06Z December 6.
  await click('[aria-label="Time frame kind"] button', 'Time frame');
  await b.sleep(300);
  await setInput('select[aria-label="Time zone"]', 'UTC');
  await setInput('input[aria-label="Start"]', '2026-12-06T00:00');
  await setInput('input[aria-label="End"]', '2026-12-06T06:00');
  const fr = await found(f.text);
  ok(`a time frame: ${fr.text.slice(0, 120)}`, fr.n > 0 && /Dec 6, 12:00 AM UTC to Dec 6, 6:00 AM UTC/.test(fr.text), fr.text);
  ok(`its line: "${await wordsOf('Time frame')}"`, (await wordsOf('Time frame')) === 'Dec 6, 2026, 12:00 AM to 6:00 AM UTC');
  await setInput('input[aria-label="End"]', '2026-12-05T06:00');
  await b.sleep(500);
  ok('an end before the start is refused, said plainly', await b.eval(`document.body.innerText.includes('The time frame ends before it starts.')`));
  await setInput('input[aria-label="End"]', '2026-12-06T06:00');
  await found();

  // ---------- Saved and reopened exactly.
  await b.eval(`document.querySelector('button[aria-label="Save project"]').click()`);
  await b.waitFor(`document.body.innerText.includes('Saved')`, 30000).catch(() => {});
  await b.sleep(1800);
  const before = await comp();
  const total = await wordsOf('Total');
  await b.goto(`${BASE}/studio`);
  await b.waitFor(`[...document.querySelectorAll('button')].some((x) => x.textContent.trim() === 'Projects')`, 30000);
  await click('button', 'Projects');
  await b.waitFor(`!!document.querySelector('[aria-label^="Open "]')`, 20000);
  await b.eval(`document.querySelector('[aria-label^="Open "]').click()`);
  await b.waitFor(`!!document.querySelector('[data-replay-kept]')`, 60000).catch(() => {});
  await b.sleep(1500);
  const after = await comp();
  ok('reopened with the same elements and settings', JSON.stringify(after.elements) === JSON.stringify(before.elements) && JSON.stringify(after.replay) === JSON.stringify(before.replay));
  ok('the same time frame and total (the kept data)', (await wordsOf('Total')) === total && (await b.eval(`document.querySelector('input[aria-label="End"]')?.value`)) === '2026-12-06T06:00');

  // ---------- The image file.
  rmSync(DL, { recursive: true, force: true });
  mkdirSync(DL, { recursive: true });
  await b.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: (process.platform === 'win32' ? DL.replace(/\//g, '\\') : DL) });
  await b.waitFor(`[...document.querySelectorAll('button')].some((x) => x.textContent.trim() === 'Save image' && !x.disabled)`, 30000).catch(() => {});
  await click('button', 'Save image');
  let file = null;
  for (let i = 0; i < 120 && !file; i++) {
    await b.sleep(250);
    file = readdirSync(DL).find((x) => x.endsWith('.png'));
  }
  await b.sleep(500);
  const png = file ? readFileSync(`${DL}/${file}`) : null;
  const dims = png ? [png.readUInt32BE(16), png.readUInt32BE(20)] : null;
  ok(`the image is saved (${file}, ${dims?.join(' x ')})`, !!file && /^tornado-warnings-2026-12-06-0000-to-2026-12-06-0600/.test(file) && dims[0] === 1080 && dims[1] === 1350, String(file));
  ok('no page errors', b.errors.filter((e) => !String(e).includes('OneSignal')).length === 0, b.errors.filter((e) => !String(e).includes('OneSignal')).slice(0, 2).join(' | '));
} catch (e) {
  ok(`ran without crashing: ${e.message}`, false);
} finally {
  await b.close();
}

// ---------- On a phone: the map's view moves with one finger and zooms with a pinch or the buttons.
rmSync(`${OUT}/profile-frame-mobile`, { recursive: true, force: true });
const m = await launch({ profile: `${OUT}/profile-frame-mobile`, port: 9466, mobile: true });
try {
  await m.goto(`${BASE}/studio`);
  await m.waitFor(`!!window.__studio?.recipe`, 30000);
  await m.eval(`__studio.recipe({ template: 'warnFrame', format: '4x5' })`);
  await m.waitFor(`!!document.querySelector('[data-replay-found]')`, 180000);
  await m.sleep(1500);
  const mapView = () => m.eval(`(() => { const e = __studio.comp().elements.find((x) => x.type === 'map'); return e.map.view; })()`);
  // A point of the map on screen (fx, fy: fractions of its box).
  const at = (fx, fy) => m.eval(`(() => { const c = document.querySelector('[aria-label="Preview"] canvas'); c.scrollIntoView({ block: 'center' }); const r = c.getBoundingClientRect(); const e = __studio.comp().elements.find((x) => x.type === 'map'); const k = r.width / c.width; return [r.left + (e.box.x + e.box.w * ${fx}) * k, r.top + (e.box.y + e.box.h * ${fy}) * k]; })()`);
  const [cx, cy] = await at(0.5, 0.5);
  await m.eval(`document.querySelector('[aria-label="Preview"] canvas').dispatchEvent(new MouseEvent('dblclick', { clientX: ${cx}, clientY: ${cy}, bubbles: true }))`);
  await m.sleep(500);
  ok('double-tapping the map starts editing its view, with zoom buttons', await m.eval(`[...document.querySelectorAll('[data-mode-bar] button')].some((x) => x.textContent.trim() === 'Zoom in')`));
  const v0 = await mapView();
  const w0 = v0.e - v0.w;
  const [px, py] = await at(0.5, 0.5);
  const scroll0 = await m.eval(`window.scrollY`);
  await m.touch('touchStart', [[px - 20, py], [px + 20, py]]);
  for (let i = 1; i <= 8; i++) await m.touch('touchMove', [[px - 20 - i * 10, py], [px + 20 + i * 10, py]]);
  await m.touch('touchEnd', []);
  await m.sleep(500);
  const v1 = await mapView();
  const ratio = w0 / (v1.e - v1.w);
  ok(`a pinch zooms the map in as far as the fingers spread (40 to 200 px: ${ratio.toFixed(2)}x), around them`, ratio > 4.5 && ratio < 5.5 && Math.abs((v1.w + v1.e) / 2 - (v0.w + v0.e) / 2) < w0 * 0.1, JSON.stringify([v0, v1]));
  await m.eval(`[...document.querySelectorAll('[data-mode-bar] button')].find((x) => x.textContent.trim() === 'Zoom out').click()`);
  await m.sleep(400);
  const v2 = await mapView();
  ok('Zoom out zooms out', v2.e - v2.w > (v1.e - v1.w) * 1.2, JSON.stringify([v1, v2]));
  const [qx, qy] = await at(0.5, 0.5);
  await m.touch('touchStart', [[qx, qy]]);
  for (let i = 1; i <= 6; i++) await m.touch('touchMove', [[qx - i * 12, qy]]);
  await m.touch('touchEnd', []);
  await m.sleep(400);
  const v3 = await mapView();
  ok('one finger moves the map (east), at the same zoom, and the page does not scroll', v3.w > v2.w && Math.abs(v3.e - v3.w - (v2.e - v2.w)) < 1e-3 && (await m.eval(`window.scrollY`)) === scroll0, JSON.stringify([v2, v3, scroll0]));
  ok('no page errors on the phone', m.errors.filter((e) => !String(e).includes('OneSignal')).length === 0, m.errors.slice(0, 2).join(' | '));
} catch (e) {
  ok(`the phone part ran without crashing: ${e.message}`, false);
} finally {
  await m.close();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
