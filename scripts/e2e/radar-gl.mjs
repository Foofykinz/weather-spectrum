// The GPU radar layer when its graphics context is lost (production hardening M9): it comes back
// drawing the same picture when the browser restores the context, and when the context doesn't
// come back, the scan is drawn on the CPU instead of disappearing. Live NOAA data (needs the
// internet). The loss is made with the browser's WEBGL_lose_context extension, the standard way
// to simulate it; a real GPU reset or a phone reclaiming memory was not tried.
// node scripts/e2e/radar-gl.mjs <scratch>
import { launch } from './cdp.mjs';

const OUT = process.argv[2] || 'scratch';
const BASE = process.env.BASE || 'http://127.0.0.1:5199';
const b = await launch({ profile: `${OUT}/profile-radar-gl`, port: 9467 });
const results = [];
const ok = (name, cond, detail = '') => results.push(`${cond ? 'PASS' : 'FAIL'} ${name}${cond || !detail ? '' : ` (${detail})`}`);
const settled = `/\\(\\d{4}Z\\)|\\d{2}:\\d{2}Z/.test(document.body.innerText) && !/Checking for the latest scan/.test(document.body.innerText)`;
// Pixels with radar drawn on the GPU canvas (it keeps its drawing buffer, so it can be read).
const glPixels = `(() => {
  const c = document.querySelector('canvas.ws-radar-gl');
  if (!c) return -1;
  const t = document.createElement('canvas');
  t.width = c.width; t.height = c.height;
  const x = t.getContext('2d');
  x.drawImage(c, 0, 0);
  const d = x.getImageData(0, 0, t.width, t.height).data;
  let n = 0;
  for (let i = 3; i < d.length; i += 4) if (d[i]) n++;
  return n;
})()`;
const lose = (restore) => `(() => {
  const c = document.querySelector('canvas.ws-radar-gl');
  const ext = c.getContext('webgl2').getExtension('WEBGL_lose_context');
  window.__glExt = ext;
  ext.loseContext();
  ${restore ? 'setTimeout(() => window.__glExt.restoreContext(), 500);' : ''}
  return true;
})()`;
// What the radar pane shows: the GPU canvas, or the CPU drawing (a scan canvas with colored pixels).
const pane = `(() => {
  const p = document.querySelector('.leaflet-radar-pane');
  const cpu = [...(p?.querySelectorAll('svg.ws-radar-crisp, .ws-radar-crisp canvas, canvas:not(.ws-radar-gl)') || [])];
  let colored = 0;
  for (const el of p?.querySelectorAll('canvas:not(.ws-radar-gl)') || []) {
    try {
      const d = el.getContext('2d').getImageData(0, 0, el.width, el.height).data;
      for (let i = 3; i < d.length; i += 4) if (d[i]) colored++;
    } catch {}
  }
  return { gl: !!p?.querySelector('canvas.ws-radar-gl'), cpu: cpu.length, colored };
})()`;

try {
  await b.goto(`${BASE}/radar?product=site-cc&site=TLX`);
  const ready = await b.waitFor(settled, 90000).catch(() => false);
  await b.waitFor(`document.querySelector('canvas.ws-radar-gl')`, 20000).catch(() => false);
  await new Promise((r) => setTimeout(r, 1500));
  const before = await b.eval(glPixels);
  ok(`a scan is drawn on the GPU (${before} pixels with radar)`, ready && before > 1000, before === -1 ? 'no GPU canvas (WebGL2 unavailable here?)' : `${before} pixels`);

  // 1. Lost, then restored by the browser: the same picture again.
  await b.eval(lose(true));
  await new Promise((r) => setTimeout(r, 100));
  const during = await b.eval(glPixels);
  await new Promise((r) => setTimeout(r, 2000));
  const after = await b.eval(glPixels);
  ok(`lost: nothing drawn (${during}); restored: the same picture (${after} vs ${before} pixels)`, during <= 0 && after === before, `${during} / ${after}`);

  // 2. Lost and not restored: after 5 s the scan is drawn on the CPU.
  await b.eval(lose(false));
  const fell = await b.waitFor(`(${pane}).gl === false && (${pane}).cpu > 0`, 15000).catch(() => false);
  await new Promise((r) => setTimeout(r, 1000));
  const p = await b.eval(pane);
  ok(`not restored: drawn on the CPU instead (${p.colored} colored pixels)`, fell && p.colored > 1000, JSON.stringify(p));
  const text = await b.eval('document.body.innerText');
  ok('the page still shows the scan time, no error', /\(\d{4}Z\)|\d{2}:\d{2}Z/.test(text) && !/Something went wrong/i.test(text));

  // 3. The fallback lasts for the page session only.
  await b.goto(`${BASE}/radar?product=site-cc&site=TLX`); // a new page load: GPU again
  await b.waitFor(settled, 90000).catch(() => false);
  const fresh = await b.waitFor(`document.querySelector('canvas.ws-radar-gl')`, 20000).catch(() => false);
  ok('a new page load uses the GPU again', !!fresh);
} catch (err) {
  results.push(`FAIL crashed: ${err.stack || err.message}`);
} finally {
  console.log(results.join('\n'));
  const errs = (b.errors || []).filter((e) => !/OneSignal|Failed to load resource|ERR_CONNECTION_REFUSED|net::/.test(e));
  if (errs.length) console.log('page errors', errs.slice(0, 5));
  console.log(`${results.filter((r) => r.startsWith('PASS')).length} passed, ${results.filter((r) => r.startsWith('FAIL')).length} failed`);
  await b.close();
}
