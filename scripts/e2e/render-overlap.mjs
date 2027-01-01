// Renders that overlap (production hardening M11): while a video is being saved, the preview keeps
// working (you can scrub the timeline, edit, and clips you add load). The saved video must not be
// affected by any of that. Here: a video clip in the piece, the video saved while the timeline is
// scrubbed back and forth at another moment; at the instant each frame of the file is captured,
// the clip's player must be on that frame's moment, not the preview's.
// Then a large (2x) image saved while the thumbnail is being edited: the thumbnail is drawn at its
// own size, not at the image's doubled pixel ratio.
// node scripts/e2e/render-overlap.mjs <scratch>   (dev server on 5199, or BASE= a VITE_E2E build)
import { launch } from './cdp.mjs';
import { rmSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';

const OUT = process.argv[2] || 'scratch';
const BASE = process.env.BASE || 'http://127.0.0.1:5199';
const DL = `${OUT}/downloads-overlap`;
rmSync(DL, { recursive: true, force: true });
mkdirSync(DL, { recursive: true });
const results = [];
const ok = (name, cond, detail = '') => results.push(`${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ` (${detail})` : ''}`);
const profile = `${OUT}/profile-overlap`;
rmSync(profile, { recursive: true, force: true });
const b = await launch({ profile, port: 9473 });
const clickText = (sel, text) => b.eval(`(() => { const el = [...document.querySelectorAll(${JSON.stringify(sel)})].find(x => x.textContent.trim().startsWith(${JSON.stringify(text)})); if (!el) throw new Error('no ' + ${JSON.stringify(text)}); el.click(); return true; })()`);

// The template's year of tornado warnings is answered here from real ones (December 5-6, 2026),
// so this suite never waits on the live archive (a whole year's request can take minutes).
const WARNINGS = Buffer.from(readFileSync(new URL('../fixtures/tornado-warnings-2026-12-05.json', import.meta.url))).toString('base64');
await b.send('Fetch.enable', { patterns: [{ urlPattern: '*sbw_interval.geojson*' }] });
b.on((m) => {
  if (m.method !== 'Fetch.requestPaused') return;
  b.send('Fetch.fulfillRequest', { requestId: m.params.requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'application/json' }, { name: 'Access-Control-Allow-Origin', value: '*' }], body: WARNINGS }).catch(() => {});
});

// The saved warnings are from December 2026, and Studio opens on the current year: 2026 is chosen.
const chooseYear = async () => {
  await b.waitFor(`!!document.querySelector('select[aria-label="Year"]')`, 30000);
  await b.eval(`(() => { const s = document.querySelector('select[aria-label="Year"]'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, '2026'); s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
};

try {
  await b.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: process.platform === 'win32' ? DL.replace(/\//g, '\\') : DL });
  await b.goto(`${BASE}/studio`);
  await b.eval(`localStorage.setItem('ws.studio.backdrop', 'plain'); localStorage.setItem('ws.studio.roads', 'false')`);
  await b.goto(`${BASE}/studio`);
  await b.waitFor(`!!window.__studio?.compEditor`);
  await clickText('[role=tab]', 'Video');
  await b.eval(`[...document.querySelectorAll('nav button')].find(x => x.querySelector('span')?.textContent === 'Top 3 tornado-warned states').click()`);
  await chooseYear();
  await b.waitFor(`!!window.__studio?.video?.draw && !!window.__studio.timeline()`, 90000);
  await b.sleep(1500);

  // A 2-second clip whose color changes every frame.
  const clip = await b.eval(`(async () => {
    const { putMedia } = await import('/src/studio/audio.js');
    const c = document.createElement('canvas'); c.width = 320; c.height = 180; const g = c.getContext('2d');
    const rec = new MediaRecorder(c.captureStream(30), { mimeType: 'video/webm' }); const parts = []; rec.ondataavailable = (e) => parts.push(e.data);
    rec.start(); let f = 0; const id = setInterval(() => { g.fillStyle = 'hsl(' + (f++ * 13) + ',80%,50%)'; g.fillRect(0, 0, 320, 180); }, 33);
    await new Promise(r => setTimeout(r, 2200)); clearInterval(id); rec.stop(); await new Promise(r => rec.onstop = r);
    return putMedia(new Blob(parts, { type: 'video/webm' }), 'clip.webm');
  })()`);
  const layer = `{ id: 'Lc', type: 'clip', anchor: 'frame', mediaId: '${clip}', name: 'c', clipDur: 2, trimIn: 0, x: 0.5, y: 0.3, w: 0.4, h: 0.2, from: 0, to: 2, stroke: '#ffffff', strokeW: 5, shadow: true }`;
  await b.eval(`__studio.markUser({ type: 'pointerdown' }); __studio.setUserLayers((ls) => [...ls, ${layer}])`);
  await b.waitFor(`__studio.clipEls().get('${clip}')?.readyState >= 2`, 10000).catch(() => {});
  ok('the clip is in the piece, playable', await b.eval(`__studio.clipEls().get('${clip}')?.readyState >= 2`));

  // Where the export's clip player is at the instant each frame is captured.
  await b.eval(`(() => {
    window.__frames = [];
    const VF = window.VideoFrame;
    window.VideoFrame = class extends VF {
      constructor(src, init) {
        const els = window.__studio.exportEls?.();
        if (els && init && typeof init.timestamp === 'number') for (const v of els.values()) window.__frames.push({ t: init.timestamp / 1e6, at: v.currentTime, seeking: v.seeking });
        super(src, init);
      }
    };
    return true;
  })()`);
  await b.eval(`__studio.seek(1.0)`);
  await b.sleep(500);
  await b.waitFor(`[...document.querySelectorAll('button')].some(x => x.textContent.trim() === 'Save video' && !x.disabled)`, 30000);
  await clickText('button', 'Save video');
  // Scrub between 1.0 and 1.5 s while it's being made.
  let n = 0;
  const t0 = Date.now();
  while (Date.now() - t0 < 240000) {
    const busy = await b.eval(`[...document.querySelectorAll('button')].some(x => /^Making video/.test(x.textContent.trim()))`);
    if (!busy && n > 4) break;
    await b.eval(`__studio.seek(${n++ % 2 ? 1.0 : 1.5})`);
    await b.sleep(60);
  }
  await b.sleep(1500);
  const frames = await b.eval(`window.__frames`);
  const inClip = frames.filter((f) => f.t < 1.95);
  const wrong = inClip.filter((f) => f.seeking || Math.abs(f.at - f.t) > 0.01);
  const files = readdirSync(DL).filter((f) => /\.(mp4|webm)$/.test(f));
  ok(`while the timeline was scrubbed ${n} times, each frame's clip is at that frame's moment (${inClip.length - wrong.length} of ${inClip.length})`, inClip.length >= 50 && wrong.length === 0, wrong.slice(0, 4).map((f) => `frame ${f.t.toFixed(3)} s: clip at ${f.at.toFixed(3)}${f.seeking ? ' (seeking)' : ''}`).join('; '));
  ok('the video was saved', files.length === 1, files.join(', '));
  await b.eval(`window.VideoFrame = Object.getPrototypeOf(window.VideoFrame)`);

  // ---------- A thumbnail made while a large (2x) video is being saved: drawn at its own size.
  await b.eval(`localStorage.setItem('ws.studio.videoScale', '2')`);
  await b.goto(`${BASE}/studio`);
  await b.waitFor(`!!window.__studio?.compEditor`);
  await clickText('[role=tab]', 'Video');
  await b.eval(`[...document.querySelectorAll('nav button')].find(x => x.querySelector('span')?.textContent === 'Top 3 tornado-warned states').click()`);
  await chooseYear();
  await b.waitFor(`!!window.__studio?.video?.draw && !!window.__studio.timeline()`, 90000);
  await b.sleep(1500);
  const thumbNow = async (headline) => {
    await b.eval(`__studio.setThumb((t) => ({ ...(t || {}), headline: ${JSON.stringify(headline)}, stat: '', sub: '' }))`);
    await b.sleep(700);
    return b.eval(`__studio.thumbUrl()`);
  };
  const refA = await thumbNow('Reference');
  const refB = await thumbNow('Overlap');
  await b.waitFor(`[...document.querySelectorAll('button')].some(x => x.textContent.trim() === 'Save video' && !x.disabled)`, 30000);
  const large = await b.eval(`[...document.querySelectorAll('select')].some(s => s.value === '2' && !s.disabled)`);
  await clickText('button', 'Save video');
  const making = await b.waitFor(`[...document.querySelectorAll('button')].some(x => /^Making video... [1-9]/.test(x.textContent.trim()))`, 120000).catch(() => false);
  const ratio = await b.eval(`__studio.pixelRatio?.() ?? null`);
  // The headline changed while it's being made: nothing drawn at the export's ratio meanwhile...
  const during = await thumbNow('Reference');
  const stillMaking = await b.eval(`[...document.querySelectorAll('button')].some(x => /^Making video/.test(x.textContent.trim()))`);
  await b.eval(`document.querySelector('[aria-label="Cancel saving"]')?.click()`);
  await b.waitFor(`![...document.querySelectorAll('button')].some(x => /^Making video/.test(x.textContent.trim()))`, 60000).catch(() => {});
  await b.sleep(1500);
  // ...and once it's done, the thumbnail is drawn with the new headline, the same as one made at the normal ratio.
  const after = await b.eval(`__studio.thumbUrl()`);
  const ratioAfter = await b.eval(`__studio.pixelRatio()`);
  ok(`a thumbnail edited while a large video is made (pixel ratio ${ratio}) is drawn when it's done, as at the normal ratio`, large && making && stillMaking && ratio === 2 && refA !== refB && during === refB && after === refA && ratioAfter === 1, JSON.stringify({ large, making, stillMaking, ratio, ratioAfter, untouchedDuring: during === refB, rightAfter: after === refA }));
} catch (err) {
  results.push(`FAIL crashed: ${err.stack || err.message}`);
} finally {
  console.log(results.join('\n'));
  const errs = (b.errors || []).filter((e) => !/OneSignal|Failed to load resource|ERR_CONNECTION_REFUSED|net::/.test(e));
  if (errs.length) console.log('page errors', errs.slice(0, 5));
  console.log(`${results.filter((r) => r.startsWith('PASS')).length} passed, ${results.filter((r) => r.startsWith('FAIL')).length} failed`);
  await b.close();
}
