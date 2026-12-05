// Makes the inspiration gallery's preview pictures (src/studio/gallery.js) by opening each
// statistics recipe in Studio itself and saving what its canvas draws, once "Save image" is ready
// (records, fonts and map outlines loaded). So every preview is real Studio output.
// node scripts/e2e/make-gallery.mjs <scratch> [only-id]   (dev server on 5199, or BASE)
import { launch } from './cdp.mjs';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { GALLERY, INTRO_EXTRA } from '../../src/studio/gallery.js';

const OUT = process.argv[2] || 'tmp-e2e';
const ONLY = process.argv[3] || '';
const BASE = process.env.BASE || 'http://127.0.0.1:5199';
const DEST = 'public/studio/gallery';
mkdirSync(DEST, { recursive: true });
const jobs = [...GALLERY.filter((g) => g.kind === 'stats').map((g) => ({ id: g.id, recipe: g.recipe })), ...INTRO_EXTRA].filter((j) => !ONLY || j.id === ONLY);
const profile = `${OUT}/profile-gallery`;
rmSync(profile, { recursive: true, force: true });
const b = await launch({ profile, port: 9441 });
let made = 0;
try {
  for (const j of jobs) {
    const q = new URLSearchParams(Object.entries(j.recipe).map(([k, v]) => [k, String(v)])).toString();
    await b.goto(`${BASE}/studio?${q}`);
    await b.waitFor(`window.__studio?.comp?.().statsTemplate?.id === ${JSON.stringify(j.recipe.template)}`, 30000);
    await b.waitFor(`[...document.querySelectorAll('[data-export] button')].some((x) => x.textContent.trim() === 'Save image' && !x.disabled)`, 90000);
    await b.sleep(2500); // the last records and outlines drawn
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
    writeFileSync(`${DEST}/${j.id}.webp`, Buffer.from(url.split(',')[1], 'base64'));
    made++;
    console.log(`made ${j.id}`);
  }
} finally {
  await b.close();
}
console.log(`${made} of ${jobs.length} pictures in ${DEST}`);
