// The tornado warnings post's stats box options, in the page: tapping the box opens its tab, each
// option changes the picture, Reset gives the original back pixel for pixel, a draft brings back the
// look and not the wording, and the tabs all fit on a phone.
// The warnings are real ones saved from December 5-6, 2026 (no live archive).
// node scripts/e2e/warning-post.mjs <scratch>   (dev server on 5199, or BASE= a build)
import { launch } from './cdp.mjs';
import { mkdirSync, readFileSync, rmSync } from 'node:fs';

const OUT = process.argv[2] || 'scratch';
const BASE = process.env.BASE || 'http://127.0.0.1:5199';
mkdirSync(OUT, { recursive: true });
const WARNINGS = readFileSync(new URL('../fixtures/tornado-warnings-2026-12-05.json', import.meta.url)).toString('base64');
let passed = 0;
let failed = 0;
const ok = (name, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${cond || !detail ? '' : ` (${detail})`}`);
};

async function run(name, mobile, port) {
  const profile = `${OUT}/profile-warning-post-${name}`;
  rmSync(profile, { recursive: true, force: true });
  const b = await launch({ profile, port, mobile, width: 1300, height: 900 });
  await b.send('Fetch.enable', { patterns: [{ urlPattern: '*sbw_interval.geojson*' }] });
  b.on((m) => {
    if (m.method === 'Fetch.requestPaused') b.send('Fetch.fulfillRequest', { requestId: m.params.requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'application/json' }, { name: 'Access-Control-Allow-Origin', value: '*' }], body: WARNINGS });
  });
  const D = `document.querySelector('[role=dialog][aria-label="Make a post"]')`;
  const click = (text, sel = 'button') => b.eval(`(() => { const x = [...${D}.querySelectorAll(${JSON.stringify(sel)})].find((e) => e.textContent.trim() === ${JSON.stringify(text)}); x?.click(); return !!x; })()`);
  const type = (label, v) => b.eval(`(() => { const x = [...${D}.querySelectorAll('input')].find((e) => (e.getAttribute('aria-label') || e.closest('label')?.textContent || '').trim() === ${JSON.stringify(label)}); if (!x) return false; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(x, ${JSON.stringify(v)}); x.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
  // The picture, once it has stopped changing (the map behind may be drawn again for a new box size).
  const picture = async () => {
    let was = null;
    for (let i = 0; i < 60; i++) {
      await b.sleep(400);
      const now = await b.eval(`/Drawing the map/.test(${D}.textContent) ? null : (() => { const c = ${D}.querySelector('canvas'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let h = 7; for (let i = 0; i < d.length; i += 4) h = (Math.imul(h, 31) + d[i] * 65536 + d[i + 1] * 256 + d[i + 2]) | 0; return h; })()`);
      if (now != null && now === was) return now;
      was = now;
    }
    throw new Error('the picture never settled');
  };
  const openPost = async () => {
    await b.goto(`${BASE}/tornado-warnings?month=2026-12`);
    await b.eval(`localStorage.setItem('cookieConsent', 'declined')`);
    await b.waitFor(`[...document.querySelectorAll('button')].some((x) => /Make a post/.test(x.textContent) && !x.disabled)`, 30000);
    await b.eval(`[...document.querySelectorAll('button')].find((x) => /Make a post/.test(x.textContent)).click()`);
    await b.waitFor(`!!${D}?.querySelector('canvas')`, 30000);
  };
  try {
    await openPost();
    const first = await picture();
    // A tap on the box (its usual place: bottom left of the map).
    const at = await b.eval(`(() => { const c = ${D}.querySelector('canvas'); const r = c.getBoundingClientRect(); return [r.left + r.width * 0.2, r.top + r.height * 0.85]; })()`);
    for (const type of ['mousePressed', 'mouseReleased']) await b.send('Input.dispatchMouseEvent', { type, x: at[0], y: at[1], button: 'left', clickCount: 1 });
    await b.sleep(300);
    ok(`${name}: tapping the box opens its tab`, await b.eval(`!!${D}.querySelector('[data-stats-editor]')`));
    await click('Stats box', '[role=tab]');
    await b.sleep(200);

    ok(`${name}: the line under the number can be edited`, await type('Under the number', 'warnings in December'));
    const worded = await picture();
    ok(`${name}: ...and the picture shows it`, worded !== first);
    await b.shot(`${OUT}/warning-post-${name}-words.png`);
    ok(`${name}: a look: Light`, await click('Light'));
    const light = await picture();
    ok(`${name}: ...changes the picture`, light !== worded);
    await b.eval(`${D}.querySelector('[aria-label="Show States"]').click()`);
    const hidden = await picture();
    ok(`${name}: a line can be left out`, hidden !== light);
    await b.shot(`${OUT}/warning-post-${name}-light.png`);
    for (const s of ['Background', 'Text colors and font', 'Side stripe']) {
      await click(s);
      await b.sleep(150);
      ok(`${name}: "${s}" opens, inside the window`, await b.eval(`(() => { const e = ${D}.querySelector('[data-stats-editor]'); return e.scrollWidth <= e.clientWidth + 1; })()`));
    }
    ok(`${name}: every tab is in view, in one row`, await b.eval(`(() => { const t = ${D}.querySelector('[role=tablist]'); const box = t.getBoundingClientRect(); const rs = [...t.children].map((x) => x.getBoundingClientRect()); return rs.length === 5 && t.scrollWidth <= t.clientWidth && rs.every((r) => r.right <= box.right + 1 && Math.abs(r.top - rs[0].top) < 2); })()`));

    // The draft: the look comes back, the wording doesn't.
    await b.sleep(1000);
    const draft = await b.eval(`localStorage.getItem('ws-post-draft-tornado')`);
    ok(`${name}: the draft holds the look and no wording`, /"bgColor":"#ffffff"/.test(draft) && !/warnings in December|boxText/.test(draft), draft);
    await click('Reset box');
    ok(`${name}: Reset gives the original picture back`, (await picture()) === first);
    ok(`${name}: no page errors`, !b.errors.filter((e) => !/OneSignal/.test(e)).length, b.errors.join(' | ').slice(0, 300));
  } catch (e) {
    ok(`${name}: ran without crashing`, false, e.stack?.slice(0, 300));
    await b.shot(`${OUT}/warning-post-${name}-crash.png`).catch(() => {});
  } finally {
    b.close();
  }
}
await Promise.all([run('desktop', false, 9491), run('phone', true, 9492)]);
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
