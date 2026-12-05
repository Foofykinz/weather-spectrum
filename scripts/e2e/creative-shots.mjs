// Screenshots of the creative experience for docs/studio-creative-experience-report.md (JPEG, small).
// node scripts/e2e/creative-shots.mjs <scratch> [docs/studio-creative-experience]   (dev server on 5199)
import { launch } from './cdp.mjs';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';

const OUT = process.argv[2] || 'tmp-e2e';
const DEST = process.argv[3] || 'docs/studio-creative-experience';
const BASE = process.env.BASE || 'http://127.0.0.1:5199';
mkdirSync(DEST, { recursive: true });
const snap = async (b, name) => {
  const r = await b.send('Page.captureScreenshot', { format: 'jpeg', quality: 72 });
  writeFileSync(`${DEST}/${name}.jpg`, Buffer.from(r.data, 'base64'));
  console.log(`shot ${name}`);
};
const clickText = (b, sel, t) => b.eval(`(() => { const x = [...document.querySelectorAll(${JSON.stringify(sel)})].find((e) => e.textContent.trim().includes(${JSON.stringify(t)}) && !e.disabled); x?.click(); return !!x; })()`);
const ready = (b) => b.waitFor(`[...document.querySelectorAll('[data-export] button')].some((x) => x.textContent.trim() === 'Save image' && !x.disabled)`, 90000).catch(() => {});

for (const mobile of [false, true]) {
  const tag = mobile ? 'phone' : 'desktop';
  const profile = `${OUT}/profile-shots-${tag}`;
  rmSync(profile, { recursive: true, force: true });
  const b = await launch({ profile, port: mobile ? 9462 : 9461, home: true, mobile, ...(mobile ? {} : { width: 1500, height: 950 }) });
  try {
    await b.goto(`${BASE}/studio`);
    await b.waitFor(`!!document.querySelector('[data-studio-home]')`, 20000);
    await b.sleep(1500);
    await snap(b, `home-${tag}`);
    if (!mobile) {
      await b.eval(`document.querySelector('#home-gallery').scrollIntoView()`);
      await b.sleep(1200);
      await snap(b, 'gallery-desktop');
    }
    // The intro.
    await b.eval(`[...document.querySelectorAll('button')].find((x) => x.textContent.includes('hands-on intro')).click()`);
    await b.waitFor(`document.querySelector('[data-intro]')?.dataset.intro === 'possible'`, 30000);
    await ready(b);
    await b.sleep(1500);
    await snap(b, `intro-1-${tag}`);
    await clickText(b, '[data-intro] button', 'Try it yourself');
    await b.sleep(400);
    await clickText(b, '[data-intro] button', 'Dark cinematic');
    await b.sleep(900);
    await snap(b, `intro-2-style-${tag}`);
    await b.waitFor(`document.querySelector('[data-intro]')?.dataset.intro === 'move'`, 6000).catch(() => {});
    await b.eval(`document.querySelector('[data-intro] button[aria-label="Move right the headline"]')?.click()`);
    await b.waitFor(`document.querySelector('[data-intro]')?.dataset.intro === 'add'`, 6000).catch(() => {});
    await clickText(b, '[data-intro] button', '+ Number badge');
    await b.waitFor(`document.querySelector('[data-intro]')?.dataset.intro === 'brand'`, 6000).catch(() => {});
    await clickText(b, '[data-intro] button', 'Bold');
    await b.sleep(1200);
    await clickText(b, '[data-intro] button', 'Next');
    await b.sleep(600);
    await snap(b, `intro-6-done-${tag}`);
    await clickText(b, '[data-intro] button', 'Keep creating');
    if (!mobile) {
      await b.eval(`document.querySelector('button[aria-label="Learn"]').click()`);
      await b.sleep(800);
      await snap(b, 'learn-desktop');
      await b.key('Escape');
      // A forecast: the floating mode bar and the one-time tip.
      await b.goto(`${BASE}/studio?forecast=fSevere`);
      await b.waitFor(`!!document.querySelector('[data-mode-bar]')`, 30000).catch(() => {});
      await b.sleep(2500);
      await snap(b, 'forecast-mode-desktop');
      // Warning on radar from a link (whatever is in effect, or what Studio says when nothing is).
      await b.goto(`${BASE}/studio?template=bRadar`);
      await ready(b);
      await b.sleep(1500);
      await snap(b, 'radar-graphic-desktop');
    }
  } catch (e) {
    console.log(`FAIL ${tag}: ${e.message}`);
  } finally {
    await b.close();
  }
}
