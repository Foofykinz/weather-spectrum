// The Radar -> warning PNG path, timed (docs/studio-creative-engine-plan.md, R3): a live warning
// opened as the radar opens it (/studio?warning=<key>), its quick bar's Save image, the PNG made.
// Timed from navigation to the file, with a fresh browser profile (nothing cached) and then warm.
// Remix must not be part of it: the panel never opens and its code is never loaded.
// node scripts/e2e/warning-png-timing.mjs <scratch>   (dev server on 5199, or BASE; live NWS warnings needed)
import { launch } from './cdp.mjs';
import { rmSync } from 'node:fs';

const OUT = process.argv[2] || 'tmp-e2e';
const BASE = process.env.BASE || 'http://127.0.0.1:5199';
const RUNS = Number(process.env.RUNS || 3);
const LIMIT = Number(process.env.LIMIT || 20); // seconds: "roughly 15"
const profile = `${OUT}/profile-warning-timing`;
rmSync(profile, { recursive: true, force: true });
let pass = 0;
let fail = 0;
const ok = (name, cond, detail = '') => {
  if (cond) pass++;
  else fail++;
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${cond || !detail ? '' : ` (${detail})`}`);
};
const b = await launch({ profile, port: 9472, width: 1500, height: 950 });
try {
  // Every PNG made is caught (installed before any page script runs).
  await b.send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => { const t = HTMLCanvasElement.prototype.toBlob; window.__blobs = []; HTMLCanvasElement.prototype.toBlob = function (cb, ...a) { return t.call(this, (bl) => { if (bl) window.__blobs.push({ at: performance.now(), type: bl.type, size: bl.size }); cb(bl); }, ...a); }; })();` });
  await b.goto(`${BASE}/`);
  const live = await b.eval(`import('/src/radar/providers/warnings.js').then((m) => m.fetchLiveWarnings()).then((l) => l.filter((w) => w.key && w.geometry).map((w) => ({ key: w.key, title: (w.type?.label || w.type?.event || 'warning') + ', ' + w.office }))).catch((e) => ({ error: String(e) }))`);
  if (live.error || !live.length) {
    console.log(`(no live warnings with an area right now${live.error ? `: ${live.error}` : ''}: the path can't be timed; run again when warnings are in effect)`);
    ok('a live warning to time', false, 'none in effect');
  } else {
    const w = live[0];
    console.log(`warning: ${w.title} (${w.key}); ${live.length} in effect`);
    const times = [];
    for (let i = 0; i < RUNS; i++) {
      const t0 = Date.now();
      await b.goto(`${BASE}/studio?warning=${encodeURIComponent(w.key)}`);
      await b.waitFor(`!!document.querySelector('[data-quick-bar]')`, 60000);
      await b.waitFor(`[...document.querySelectorAll('[data-quick-bar] button')].some((x) => x.textContent.trim() === 'Save image' && !x.disabled)`, 90000);
      const ready = Date.now() - t0;
      await b.eval(`[...document.querySelectorAll('[data-quick-bar] button')].find((x) => x.textContent.trim() === 'Save image').click()`);
      await b.waitFor(`window.__blobs.some((x) => x.type === 'image/png')`, 60000);
      const secs = (Date.now() - t0) / 1000;
      const png = await b.eval(`window.__blobs.find((x) => x.type === 'image/png')`);
      times.push(secs);
      const remix = await b.eval(`({ panel: !!document.querySelector('[data-remix]'), code: performance.getEntriesByType('resource').some((e) => /RemixPanel|composition\\/remix\\//.test(e.name)) })`);
      ok(`${i ? 'warm' : 'cold (fresh profile)'} run: the PNG (${Math.round(png.size / 1024)} KB) in ${secs.toFixed(1)} s (Save image ready at ${(ready / 1000).toFixed(1)} s)`, secs <= LIMIT, `over ${LIMIT} s`);
      ok(`  Remix not opened and its code not loaded`, !remix.panel && !remix.code, JSON.stringify(remix));
    }
    console.log(`times: ${times.map((t) => t.toFixed(1)).join(', ')} s`);
  }
  ok('no page errors', b.errors.filter((e) => !String(e).includes('OneSignal')).length === 0, b.errors.slice(0, 3).join(' | '));
} catch (e) {
  ok(`ran without crashing: ${e.message}`, false);
  await b.shot(`${OUT}/warning-timing-error.png`).catch(() => {});
} finally {
  await b.close();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
