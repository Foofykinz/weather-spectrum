// Large (2x) images: for several kinds of graphic, saves the standard and the large image and checks
// that the large one is exactly twice the size, matches the standard one when shrunk back (nothing
// moved, nothing changed scale), and holds real extra detail (sharper than the standard one scaled
// up: map imagery, lines and text are drawn at that size). The files are caught as they're made
// (canvas toBlob) and compared in the page.
// node scripts/e2e/hires-export.mjs <scratch>   (dev server on 5199, or BASE)
import { launch } from './cdp.mjs';
import { mkdirSync, rmSync } from 'node:fs';

const OUT = process.argv[2] || 'tmp-e2e';
const BASE = process.env.BASE || 'http://127.0.0.1:5199';
const DL = `${OUT}/downloads-hires`;
rmSync(DL, { recursive: true, force: true });
mkdirSync(DL, { recursive: true });
const profile = `${OUT}/profile-hires`;
rmSync(profile, { recursive: true, force: true });
let pass = 0;
let fail = 0;
const ok = (name, cond, detail = '') => {
  if (cond) pass++;
  else fail++;
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${cond || !detail ? '' : ` (${detail})`}`);
};

// Kinds of graphic: statistics (state map and chart), an SPC outlook map, satellite imagery, a forecast map.
const CASES = [
  ['sHail', 'statistics state map', '4x5'],
  ['sMonths', 'statistics chart', '1x1'],
  ['pSevere', 'SPC outlook on map imagery', '4x5'],
  ['pTemps', 'NWS highs and lows on a map', '16x9'],
  ['bThreat', 'SPC threat briefing', '4x5'],
  ['bSat', 'GOES satellite image', '1x1'],
];

const b = await launch({ profile, port: 9447, width: 1500, height: 950 });
try {
  await b.goto(`${BASE}/studio`);
  await b.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: (process.platform === 'win32' ? DL.replace(/\//g, '\\') : DL) });
  // Every file made is kept in the page for the checks.
  await b.eval(`(() => { const t = HTMLCanvasElement.prototype.toBlob; window.__blobs = []; HTMLCanvasElement.prototype.toBlob = function (cb, ...a) { return t.call(this, (bl) => { if (bl && this.closest?.('[aria-label="Preview"]')) window.__blobs.push(bl); cb(bl); }, ...a); }; return 1; })()`);
  const save = async (scale) => {
    await b.eval(`(() => { const s = document.querySelector('select[aria-label="Image size"]'); const set = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set; set.call(s, '${scale}'); s.dispatchEvent(new Event('change', { bubbles: true })); return 1; })()`);
    await b.sleep(300);
    const n = await b.eval(`window.__blobs.length`);
    await b.eval(`[...document.querySelectorAll('[data-export] button')].find((x) => x.textContent.trim() === 'Save image').click()`);
    await b.waitFor(`window.__blobs.length > ${n}`, 60000);
    await b.sleep(400);
  };
  let lastMade = null;
  for (const [tpl, what, shape] of CASES) {
    await b.eval(`__studio.recipe(${JSON.stringify({ template: tpl, format: shape })})`);
    await b.sleep(500);
    // (A statistics piece counts as work: the unsaved-work guard asks first. Nothing here is kept.)
    await b.eval(`(() => { const x = [...document.querySelectorAll('[role=alertdialog] button')].find((e) => e.textContent.trim() === 'Discard changes'); x?.click(); return !!x; })()`);
    // Live data: on a day SPC draws no risk or threat area the piece says so and offers nothing to save.
    // That's the honest result, not a failure of large images: the case is skipped, said aloud.
    const ready = `[...document.querySelectorAll('[data-export] button')].some((x) => x.textContent.trim() === 'Save image' && !x.disabled)`;
    const none = `/SPC shows no [a-z]+ threat area|No severe risk in this outlook/.test(document.body.innerText)`;
    await b.waitFor(`${ready} || ${none}`, 90000);
    if (!(await b.eval(ready)) && (await b.eval(none))) {
      console.log(`(skipped: ${what}: today's live SPC outlook has no area to show, so there is nothing to save)`);
      continue;
    }
    await b.sleep(3000);
    const made = await b.eval(`window.__studio.video?.fileBase || ''`);
    ok(`${what}: the graphic is the one asked for (${made})`, made && made !== lastMade, made);
    lastMade = made;
    const startN = await b.eval(`window.__blobs.length`);
    const t0 = Date.now();
    await save(1);
    await save(2);
    const secs = ((Date.now() - t0) / 1000).toFixed(1);
    const r = await b.eval(`(async () => {
      const [a, z] = await Promise.all(window.__blobs.slice(${startN}, ${startN} + 2).map((x) => createImageBitmap(x)));
      const W = a.width, H = a.height;
      const px = (img, w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(img, 0, 0, w, h); return x.getImageData(0, 0, w, h).data; };
      // The large one shrunk back against the standard one.
      const A = px(a, W, H), Z = px(z, W, H);
      let diff = 0; for (let i = 0; i < A.length; i += 4) diff += (Math.abs(A[i] - Z[i]) + Math.abs(A[i + 1] - Z[i + 1]) + Math.abs(A[i + 2] - Z[i + 2])) / 3;
      diff /= (A.length / 4) * 255;
      // Detail: the large one against the standard one scaled up (sum of neighbor differences).
      const energy = (d, w, h) => { let e = 0; for (let y = 0; y < h; y += 2) for (let x = 1; x < w; x += 2) { const i = (y * w + x) * 4; e += Math.abs(d[i] - d[i - 4]) + Math.abs(d[i + 1] - d[i - 3]); } return e; };
      const up = px(a, W * 2, H * 2), big = px(z, W * 2, H * 2);
      return { w: W, h: H, W2: z.width, H2: z.height, diff: +(diff * 100).toFixed(2), sharper: +(energy(big, W * 2, H * 2) / energy(up, W * 2, H * 2)).toFixed(2) };
    })()`);
    ok(`${what} (${tpl}, ${shape}): the large image is exactly twice the size`, r.W2 === r.w * 2 && r.H2 === r.h * 2, JSON.stringify(r));
    ok(`${what}: shrunk back, it matches the standard image (${r.diff}% average difference)`, r.diff < 2.5, JSON.stringify(r));
    ok(`${what}: it has real extra detail (${r.sharper}x the detail of the standard one scaled up), both saved in ${secs} s`, r.sharper > 1.12, JSON.stringify(r));
    if (process.env.KEEP) {
      const url = await b.eval(`new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(window.__blobs[window.__blobs.length - 1]); })`);
      (await import('node:fs')).writeFileSync(`${OUT}/hires-${tpl}.png`, Buffer.from(url.split(',')[1], 'base64'));
    }
    const after = await b.eval(`(() => { const c = document.querySelector('[aria-label="Preview"] canvas'); return [c.width, c.height]; })()`);
    ok(`${what}: the preview is back at its own size afterwards`, after[0] === r.w && after[1] === r.h, JSON.stringify(after));
  }
  // A shape too big for large (a custom canvas) offers only the standard size.
  ok('no page errors', b.errors.filter((e) => !String(e).includes('OneSignal')).length === 0, b.errors.slice(0, 2).join(' | '));
} catch (e) {
  ok(`ran without crashing: ${e.message}`, false);
} finally {
  await b.close();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
