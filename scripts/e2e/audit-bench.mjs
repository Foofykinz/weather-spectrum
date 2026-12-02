// Studio performance and memory benchmarks (the December 2026 audit,
// docs/studio-audit.md). Prints numbers, not pass/fail, so a change can be
// measured before and after on the same machine.
//
// node scripts/e2e/audit-bench.mjs <scratch folder> [history|render|media|all] [--json out.json]
// Needs the dev server (see README.md) or BASE= a VITE_E2E build.
import { launch } from './cdp.mjs';
import { rmSync, writeFileSync } from 'node:fs';

const OUT = process.argv[2];
const only = process.argv[3] || 'all';
const jsonAt = process.argv.indexOf('--json');
const BASE = process.env.BASE || 'http://127.0.0.1:5199';
const profile = `${OUT}/profile-bench`;
rmSync(profile, { recursive: true, force: true });
const b = await launch({ profile, port: 9361 });
const clickText = (sel, text) => b.eval(`(() => { const el = [...document.querySelectorAll(${JSON.stringify(sel)})].find(x => x.textContent.trim().startsWith(${JSON.stringify(text)})); if (!el) throw new Error('no ' + ${JSON.stringify(text)}); el.click(); return true; })()`);
const results = {};
const put = (k, v) => {
  results[k] = v;
  console.log(`${k}: ${typeof v === 'number' ? Math.round(v * 100) / 100 : JSON.stringify(v)}`);
};
const median = (a) => {
  const s = a.slice().sort((x, y) => x - y);
  return s.length ? s[Math.floor(s.length / 2)] : NaN;
};
const p95 = (a) => {
  const s = a.slice().sort((x, y) => x - y);
  return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * 0.95))] : NaN;
};
// JS heap after a full garbage collection, in MB.
const heapMB = async () => {
  await b.send('HeapProfiler.enable');
  await b.send('HeapProfiler.collectGarbage');
  await b.sleep(200);
  await b.send('HeapProfiler.collectGarbage');
  await b.send('Performance.enable');
  const m = await b.send('Performance.getMetrics');
  return m.metrics.find((x) => x.name === 'JSHeapUsedSize').value / 1048576;
};
// Bytes the undo history holds (a step is either a whole snapshot string or a diff).
const histStats = () =>
  // Each string counted once: steps that share a string share its memory.
  b.eval(`(() => { const h = __studio.hist(); const seen = new Set(); let bytes = 0; const add = (s) => { if (!seen.has(s)) { seen.add(s); bytes += s.length; } };
    for (const e of [...h.past, ...h.future]) { if (typeof e === 'string') add(e); else { add(e.skel); (e.f || []).forEach(add); e.l.forEach(add); } }
    return { steps: h.past.length, future: h.future.length, bytes }; })()`);

const heavyForecast = `(async () => {
  const M = __fx.lib;
  const d = __fx.getDoc();
  const features = [];
  for (let i = 0; i < 300; i++) {
    const cx = -120 + (i % 20) * 2.7, cy = 28 + Math.floor(i / 20) * 1.3, ring = [];
    for (let j = 0; j < 300; j++) { const a = j / 300 * Math.PI * 2; const r = 0.5 + 0.08 * Math.sin(a * 7); ring.push([+(cx + Math.cos(a) * r).toFixed(6), +(cy + Math.sin(a) * r * 0.8).toFixed(6)]); }
    ring.push(ring[0].slice());
    features.push(M.newFeature('zone', { type: 'Polygon', coordinates: [ring] }, { category: d.categories[i % 5].id, smooth: i % 3 === 0 }));
  }
  __fx.setDoc({ ...d, features });
  return JSON.stringify(features).length;
})()`;

try {
  await b.goto(`${BASE}/studio`);
  await b.waitFor(`!!document.querySelector('canvas') && !!window.__studio?.hist`);

  if (only === 'all' || only === 'history' || only === 'render') {
    await clickText('[role=tab]', 'Custom forecasts');
    await b.waitFor(`!!window.__fx?.getDoc()`);
    await clickText('nav button', 'Snowfall accumulation');
    await b.waitFor(`__fx.getDoc()?.kind === 'fSnow' && !!document.querySelector('canvas[aria-label^="Forecast map"]')`);
    await b.sleep(1500);
    const heap0 = await heapMB();
    const geo = await b.eval(heavyForecast);
    await b.sleep(1500);
    put('forecast geometry (KB of JSON)', geo / 1024);
    const heap1 = await heapMB();
    put('heap: empty forecast (MB)', heap0);
    put('heap: with 300 areas, 90,000 points (MB)', heap1);

    if (only !== 'render') {
      // 40 separate edits of yours (each a click): one area moved a little each time.
      const before = await histStats();
      const t0 = Date.now();
      for (let i = 0; i < 40; i++) {
        await b.eval(`(() => { __studio.markUser({ type: 'pointerdown' }); const d = __fx.getDoc(); const k = ${i} % d.features.length; const f = d.features[k]; const ring = f.geometry.coordinates[0].map(([x, y]) => [x + 0.01, y]); __fx.setDoc({ ...d, features: d.features.map((g, j) => j === k ? { ...f, geometry: { ...f.geometry, coordinates: [ring] } } : g) }); })()`);
        await b.sleep(80);
      }
      await b.sleep(900); // the last step commits
      const editMs = Date.now() - t0 - 900;
      const after = await histStats();
      put('undo history: steps after 40 edits', after.steps);
      put('undo history: MB held (40 edits, heavy forecast)', after.bytes / 1048576);
      put('undo history: KB per step', (after.bytes - before.bytes) / Math.max(1, after.steps - before.steps) / 1024);
      put('40 edits wall time (ms, incl. 80 ms pauses)', editMs);
      const heap2 = await heapMB();
      put('heap: after 40 edits (MB)', heap2);
      put('heap growth from 40 edits (MB)', heap2 - heap1);
      // Undo: one step, then 20 in a row.
      const u1 = await b.eval(`(() => { const t = performance.now(); __studio.undo(); return performance.now() - t; })()`);
      await b.sleep(300);
      put('undo one step (ms, handler only)', u1);
      const u20 = await b.eval(`(async () => { const t = []; for (let i = 0; i < 20; i++) { const a = performance.now(); __studio.undo(); await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); t.push(performance.now() - a); } t.sort((a, b) => a - b); return { med: t[10], max: t[19] }; })()`);
      put('undo to painted frame (ms, median of 20)', u20.med);
      put('undo to painted frame (ms, slowest of 20)', u20.max);
      const ok = await b.eval(`(() => { const h = __studio.hist(); return h.past.length + ' back, ' + h.future.length + ' forward'; })()`);
      put('history after 21 undos', ok);
      const r20 = await b.eval(`(async () => { for (let i = 0; i < 21; i++) { __studio.redo(); await new Promise(r => setTimeout(r, 0)); } await new Promise(r => setTimeout(r, 300)); const d = __fx.getDoc(); return d.features.slice(0, 40).map(f => f.geometry.coordinates[0][0][0]).join(','); })()`);
      const expect = await b.eval(`(() => { const out = []; for (let k = 0; k < 40; k++) out.push(+((-120 + (k % 20) * 2.7 + Math.cos(0) * (0.5)) .toFixed(6)) + 0.01); return out; })()`);
      const got = r20.split(',').map(Number);
      put('redo restores every edit exactly', got.every((x, i) => Math.abs(x - expect[i]) < 1e-9));
    }

    // Updates that don't change the forecast (settings, panels): how long a whole Studio update takes.
    await b.eval(`window.__studioPerf.renders.length = 0`);
    for (let i = 0; i < 30; i++) {
      await b.eval(`__fx.setSettings({ smoothing: ${i % 2 ? 2 : 3} })`);
      await b.sleep(40);
    }
    const r = await b.eval(`window.__studioPerf.renders.slice()`);
    put('Studio update with heavy forecast (ms, median)', median(r));
    put('Studio update with heavy forecast (ms, p95)', p95(r));
    // Dragging a point (as forecast-m6).
    await b.eval(`window.lp = async (lon, lat) => { const { M, cam } = __fx.view(); const f = __fx.lib.lonLatToFrame([lon, lat], cam, M); const c = document.querySelector('canvas[aria-label^="Forecast map"]'); const r = c.getBoundingClientRect(); return [r.left + f[0] / c.width * r.width, r.top + f[1] / c.height * r.height]; }`);
    const f0 = await b.eval(`__fx.getDoc().features[45]`);
    await b.eval(`__fx.editor.select('${f0.id}')`);
    await b.sleep(300);
    const v = f0.geometry.coordinates[0][0];
    const start = await b.eval(`lp(${v[0]}, ${v[1]})`);
    await b.mouse('mouseMoved', start[0], start[1], { buttons: 0 });
    await b.mouse('mousePressed', start[0], start[1]);
    const times = [];
    for (let i = 1; i <= 30; i++) {
      const t0 = performance.now();
      await b.mouse('mouseMoved', start[0] + i * 2, start[1] + i, { buttons: 1 });
      await b.eval(`new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))`);
      times.push(performance.now() - t0);
    }
    await b.mouse('mouseReleased', start[0] + 60, start[1] + 30);
    put('drag a point, heavy forecast (ms per move incl. 2 frames, median)', median(times));
    put('drag a point, heavy forecast (ms, p95)', p95(times));
    await b.sleep(1000);
  }

  if (only === 'all' || only === 'render') {
    // Video playback: frames painted and time per Studio update.
    await b.goto(`${BASE}/studio`);
    await b.waitFor(`!!window.__studio?.hist`);
    await clickText('[role=tab]', 'Video');
    await b.eval(`[...document.querySelectorAll('nav button')].find(x => x.querySelector('span')?.textContent === 'Top 3 tornado-warned states').click()`);
    await b.waitFor(`!!window.__studio?.video?.draw`, 90000);
    await b.sleep(2500);
    await b.eval(`window.__studioPerf.renders.length = 0`);
    const fps = await b.eval(`(async () => {
      const btn = [...document.querySelectorAll('button')].find(x => /^Play/.test(x.textContent.trim()) || x.getAttribute('aria-label') === 'Play');
      if (!btn) return { error: 'no play button' };
      let frames = 0, last = performance.now(); const gaps = [];
      let on = true;
      const loop = (t) => { frames++; gaps.push(t - last); last = t; if (on) requestAnimationFrame(loop); };
      btn.click();
      requestAnimationFrame(loop);
      await new Promise(r => setTimeout(r, 5000));
      on = false;
      const stop = [...document.querySelectorAll('button')].find(x => /^Pause|^Stop/.test(x.textContent.trim()) || x.getAttribute('aria-label') === 'Pause');
      stop?.click();
      gaps.sort((a, b) => a - b);
      return { fps: frames / 5, p95gap: gaps[Math.floor(gaps.length * 0.95)] };
    })()`);
    const r = await b.eval(`window.__studioPerf.renders.slice()`);
    put('video playback: frames per second (5 s)', fps.fps ?? fps.error);
    put('video playback: slowest 5% frame gap (ms)', fps.p95gap);
    put('video playback: Studio update (ms, median)', median(r));
    put('video playback: Studio update (ms, p95)', p95(r));
    put('video playback: updates in 5 s', r.length);
  }

  if (only === 'all' || only === 'media') {
    await b.goto(`${BASE}/studio`);
    await b.waitFor(`!!window.__studio?.hist`);
    await clickText('[role=tab]', 'Video');
    await b.eval(`[...document.querySelectorAll('nav button')].find(x => x.querySelector('span')?.textContent === 'Top 3 tornado-warned states').click()`);
    await b.waitFor(`!!window.__studio?.video?.draw`, 90000);
    await b.sleep(1500);
    // Five different 90-second songs, one after another (each replaces the last).
    const ids = await b.eval(`(async () => {
      const { putMedia } = await import('/src/studio/audio.js');
      const wav = (secs, f) => { const sr = 44100, n = sr * secs, ch = 2; const buf = new ArrayBuffer(44 + n * ch * 2); const v = new DataView(buf);
        const s = (o, t) => [...t].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
        s(0, 'RIFF'); v.setUint32(4, 36 + n * ch * 2, true); s(8, 'WAVE'); s(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, ch, true); v.setUint32(24, sr, true); v.setUint32(28, sr * ch * 2, true); v.setUint16(32, ch * 2, true); v.setUint16(34, 16, true); s(36, 'data'); v.setUint32(40, n * ch * 2, true);
        for (let i = 0; i < n; i++) { const x = Math.round(Math.sin(i * f / sr * 2 * Math.PI) * 8000); v.setInt16(44 + i * 4, x, true); v.setInt16(46 + i * 4, x, true); }
        return new Blob([buf], { type: 'audio/wav' }); };
      const out = [];
      for (let k = 0; k < 5; k++) out.push(await putMedia(wav(90, 220 + k * 50), 'bench-' + k + '.wav'));
      return out;
    })()`);
    for (const id of ids) {
      await b.eval(`__studio.setAudio({ music: { mediaId: '${id}', name: 'bench', volume: 0.6, fadeIn: 0, fadeOut: 0, trim: 0, loop: false, duck: true } })`);
      await b.waitFor(`!!__studio.bufs()['${id}']?.buffer`, 30000);
    }
    await b.sleep(500);
    const held = await b.eval(`(() => { const all = Object.values(__studio.bufs()); return { buffers: all.filter(x => x?.buffer).length, mb: all.reduce((n, x) => n + (x?.buffer ? x.buffer.length * x.buffer.numberOfChannels * 4 : 0), 0) / 1048576 }; })()`);
    put('decoded audio kept after trying 5 songs (buffers)', held.buffers);
    put('decoded audio kept after trying 5 songs (MB)', held.mb);
    // Clip layers: add one, remove it, five times (different clips).
    const clipIds = await b.eval(`(async () => {
      const { putMedia } = await import('/src/studio/audio.js');
      const c = document.createElement('canvas'); c.width = 320; c.height = 180; const g = c.getContext('2d');
      const rec = new MediaRecorder(c.captureStream(15), { mimeType: 'video/webm' }); const parts = []; rec.ondataavailable = (e) => parts.push(e.data);
      rec.start(); let f = 0; const id = setInterval(() => { g.fillStyle = 'hsl(' + (f++ * 20) + ',80%,50%)'; g.fillRect(0, 0, 320, 180); }, 60);
      await new Promise(r => setTimeout(r, 1500)); clearInterval(id); rec.stop(); await new Promise(r => rec.onstop = r);
      const blob = new Blob(parts, { type: 'video/webm' });
      const out = []; for (let k = 0; k < 5; k++) out.push(await putMedia(blob, 'clip-' + k + '.webm')); return out;
    })()`);
    for (const id of clipIds) {
      await b.eval(`__studio.markUser({ type: 'pointerdown' }); __studio.setUserLayers((ls) => [...ls, { id: 'L-${id}', type: 'clip', anchor: 'frame', mediaId: '${id}', name: 'c', clipDur: 1.4, trimIn: 0, x: 0.5, y: 0.3, w: 0.4, h: 0.2, from: 0, to: 1.4, stroke: '#ffffff', strokeW: 5, shadow: true }])`);
      await b.sleep(600);
      await b.eval(`__studio.markUser({ type: 'pointerdown' }); __studio.setUserLayers((ls) => ls.filter((l) => l.id !== 'L-${id}'))`);
      await b.sleep(400);
    }
    await b.sleep(800);
    const players = await b.eval(`(() => { const m = __studio.clipEls(); return { players: m.size, withSource: [...m.values()].filter(v => v.src).length }; })()`);
    put('clip players kept after adding and removing 5 clips', players.players);
    put('clip players still holding a file after removal', players.withSource);
  }
} catch (err) {
  console.log(`crashed: ${err.stack || err.message}`);
  results.crashed = err.message;
} finally {
  const errs = b.errors.filter((e) => !String(e).includes('OneSignal'));
  if (errs.length) console.log('page errors:', errs.slice(0, 3));
  b.close();
}
if (jsonAt > 0) writeFileSync(process.argv[jsonAt + 1], JSON.stringify(results, null, 2));
