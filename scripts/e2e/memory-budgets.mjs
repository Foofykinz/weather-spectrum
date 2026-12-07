// Memory budgets measured (production hardening M9): the Outbreak Replay of December 5-6, 2026, moved
// through from start to end the way someone scrubbing the timeline would, then the radar tile store's
// own counts and the page's JavaScript heap (after garbage collection). Run once as the computer it
// runs on, and once with the browser saying the device has 2 GB (navigator.deviceMemory, as a
// 2 GB Android phone's Chrome reports): the same work, the budgets scaled. Live data (IEM tiles).
// Desktop Chrome with a different memory figure is not a phone: this measures our caches, not a
// phone's limits.
// node scripts/e2e/memory-budgets.mjs <scratch> [deviceMemoryGB] [--json out.json]
import { launch } from './cdp.mjs';
import { writeFileSync } from 'node:fs';

const OUT = process.argv[2] || 'scratch';
const gb = Number(process.argv[3]) || null;
const jsonAt = process.argv.indexOf('--json');
const BASE = process.env.BASE || 'http://127.0.0.1:5199';
const b = await launch({ profile: `${OUT}/profile-membudget-${gb || 'default'}`, port: 9471 });
const res = { deviceMemory: gb };
try {
  if (gb) await b.send('Page.addScriptToEvaluateOnNewDocument', { source: `Object.defineProperty(Navigator.prototype, 'deviceMemory', { get: () => ${gb}, configurable: true });` });
  await b.send('Performance.enable', {});
  await b.goto(`${BASE}/studio`);
  await b.waitFor(`!!window.__studio?.recipe`, 30000);
  res.scale = await b.eval(`import('/src/studio/budget.js').then((m) => m.MEMORY_SCALE)`);
  res.budgets = await b.eval(`import('/src/studio/budget.js').then((m) => ({ tiles: m.OUTBREAK_TILE_BUDGET, decoded: m.OUTBREAK_DECODED, images: m.IMAGE_BUDGET, audio: m.AUDIO_BUDGET }))`);
  await b.eval(`__studio.recipe({ template: 'outbreakReplay', format: '16x9' })`);
  await b.waitFor(`!!document.querySelector('[data-replay-found]')`, 120000);
  await b.waitFor(`!!document.querySelector('[data-replay-kept]')`, 30000).catch(() => {});
  const stats = () => b.eval(`JSON.stringify(__studio.video?.parts?.replay?.radar?.stats?.() || null)`).then(JSON.parse);
  const len = await b.eval(`__studio.video.duration`);
  const t0 = Date.now();
  let peakBlobs = 0;
  let peakBitmaps = 0;
  const steps = 72;
  for (let i = 0; i <= steps; i++) {
    const at = 3 + ((len - 9) * i) / steps;
    await b.eval(`__studio.seek(${at})`);
    const until = Date.now() + 20000;
    let s;
    do {
      await b.sleep(250);
      s = await stats();
    } while (s && (s.queued || s.running) && Date.now() < until);
    peakBlobs = Math.max(peakBlobs, s?.blobBytes || 0);
    peakBitmaps = Math.max(peakBitmaps, s?.bitmaps || 0);
  }
  res.seconds = Math.round((Date.now() - t0) / 1000);
  const s = await stats();
  res.store = { requests: s.requests, blobs: s.blobs, blobMB: +(s.blobBytes / 1e6).toFixed(1), bitmaps: s.bitmaps, peakBlobMB: +(peakBlobs / 1e6).toFixed(1), peakBitmaps, failed: s.failed };
  await b.send('HeapProfiler.collectGarbage', {});
  const m = Object.fromEntries((await b.send('Performance.getMetrics', {})).metrics.map((x) => [x.name, x.value]));
  res.heapMB = +(m.JSHeapUsedSize / 1e6).toFixed(1);
  // Decoded tiles are ImageBitmaps (outside the JS heap): about 256 KB each.
  res.bitmapMB = +((s.bitmaps * 256 * 256 * 4) / 1e6).toFixed(1);
} catch (err) {
  res.error = err.stack || err.message;
} finally {
  console.log(JSON.stringify(res, null, 1));
  if (jsonAt > 0) writeFileSync(process.argv[jsonAt + 1], JSON.stringify(res, null, 1));
  await b.close();
}
