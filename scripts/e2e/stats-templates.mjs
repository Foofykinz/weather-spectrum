// The ten statistics templates in Studio, in each shape and design preset
// asked for, saved as PNG for review (full size, and at phone size), with
// anything listed "Before saving" reported.
// node scripts/e2e/stats-templates.mjs <out dir> [template filter] [shapes, e.g. 4x5,16x9] [preset]
//   (dev server on 5199)
import { launch } from './cdp.mjs';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';

const OUT = process.argv[2];
const ONLY = process.argv[3] || '';
const SHAPES = (process.argv[4] || '4x5').split(',');
const PRESET = process.argv[5] || '';
const BASE = process.env.BASE || 'http://127.0.0.1:5199';
mkdirSync(OUT, { recursive: true });
const profile = `${OUT}/profile-stats-templates`;
rmSync(profile, { recursive: true, force: true });
const b = await launch({ profile, port: 9443 });
const SHAPE_I = { '4x5': 0, '1x1': 1, '9x16': 2, '16x9': 3 };
const lines = [];
try {
  await b.goto(`${BASE}/studio`);
  await b.waitFor(`!!window.__studio?.compEditor`);
  await b.eval(`[...document.querySelectorAll('[role=tab]')].find(x => x.textContent.trim().startsWith('Graphics')).click()`);
  await b.waitFor(`[...document.querySelectorAll('nav h2')].some(x => x.textContent === 'Statistics')`, 15000);
  const names = await b.eval(`[...[...document.querySelectorAll('nav h2')].find(x => x.textContent === 'Statistics').parentElement.querySelectorAll('button')].map(x => x.querySelector('span').textContent)`);
  for (const name of names) {
    if (ONLY && !name.toLowerCase().includes(ONLY.toLowerCase())) continue;
    await b.eval(`[...document.querySelectorAll('nav button')].find(x => x.querySelector('span')?.textContent === ${JSON.stringify(name)}).click()`);
    await b.sleep(800);
    if (PRESET) {
      await b.eval(`(() => { const s = document.querySelector('select[aria-label="Design preset for the piece"]'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, ${JSON.stringify(PRESET)}); s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
      await b.sleep(400);
    }
    for (const shape of SHAPES) {
      await b.eval(`document.querySelectorAll('[aria-label="Graphic shape"] button')[${SHAPE_I[shape]}].click()`);
      await b.sleep(600);
      const t0 = Date.now();
      await b.waitFor(`!/still loading/.test(document.querySelector('[aria-label="Before saving"]')?.innerText || '') && !window.__statsBusy`, 60000).catch(() => {});
      await b.sleep(1200); // outlines, record details, fonts
      const ms = Date.now() - t0;
      const issues = await b.eval(`document.querySelector('[aria-label="Before saving"]')?.innerText || ''`);
      const url = await b.eval(`(() => { __studio.drawAt(0, true); return document.querySelector('[aria-label=Preview] canvas').toDataURL('image/png'); })()`);
      const file = `tpl-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${shape}${PRESET ? `-${PRESET}` : ''}`;
      writeFileSync(`${OUT}/${file}.png`, Buffer.from(url.split(',')[1], 'base64'));
      lines.push(`${file}: ${ms} ms${issues ? `  ISSUES: ${issues.replace(/\s+/g, ' ').slice(0, 300)}` : ''}`);
    }
  }
} finally {
  console.log(lines.join('\n'));
  if (b.errors?.length) console.log('page errors', b.errors.filter((e) => !/OneSignal/.test(e)).slice(0, 5));
  await b.close();
}
