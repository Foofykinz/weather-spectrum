// Large (4K) videos: for a few video templates, saves the standard and the large video and checks
// that the large one is exactly twice the size each way with the same length and frame count, that
// a frame from it shrunk back matches the standard video's frame (nothing moved or rescaled), and
// that it holds real extra detail (drawn at that size, not scaled up). Frames are read with ffmpeg
// (on the test machine only; the site doesn't use it).
// node scripts/e2e/video-large.mjs <scratch>   (dev server on 5199, or BASE; ffmpeg on PATH)
import { launch } from './cdp.mjs';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';

const OUT = process.argv[2] || 'tmp-e2e';
const BASE = process.env.BASE || 'http://127.0.0.1:5199';
const DL = `${OUT}/downloads-video-large`;
const profile = `${OUT}/profile-video-large`;
rmSync(profile, { recursive: true, force: true });
let pass = 0;
let fail = 0;
const ok = (name, cond, detail = '') => {
  if (cond) pass++;
  else fail++;
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${cond || !detail ? '' : ` (${detail})`}`);
};
const probe = (f) => JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-count_frames', '-show_entries', 'stream=width,height,nb_read_frames,codec_name,profile,level:format=duration,bit_rate', '-of', 'json', f]).toString());
// One frame at t seconds as RGB bytes, at w x h.
const frame = (f, t, w, h) => execFileSync('ffmpeg', ['-v', 'error', '-ss', String(t), '-i', f, '-frames:v', '1', '-vf', `scale=${w}:${h}:flags=area`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 1 << 28 });
const energy = (d, w, h) => {
  let e = 0;
  for (let y = 0; y < h; y += 2) for (let x = 1; x < w; x += 2) { const i = (y * w + x) * 3; e += Math.abs(d[i] - d[i - 3]) + Math.abs(d[i + 1] - d[i - 2]); }
  return e;
};

// [id, what, recipe, where in the video to compare, least extra detail]. The tracks Reel's
// close-ups are on satellite imagery already at its finest level (USGS, level 11) in the standard
// video, so there the gain is the text, tracks and lines only.
const CASES = [
  ['tracks-reel', 'tornado tracks Reel (map imagery)', { template: 'tracksReel', format: '9x16', data: { trackDay: '2024-05-06', trackDays: 1 } }, 0.5, 1.05],
  ['top3', 'top three (statistics)', { template: 'top3', format: '9x16', data: { kind: 'year', year: 2025 } }, 0.5, 1.12],
  ['sweep', 'tornado sweep, 16:9', { template: 'sweep', format: '16x9', data: { hazard: 'tornado' } }, 0.6, 1.12],
];
const ONLY = process.argv[3] || '';
// Frames are read with ffmpeg: without it on this machine there's nothing to measure with.
try {
  execFileSync('ffprobe', ['-version']);
} catch {
  console.log('Skipped: ffmpeg (ffprobe) is not on this machine.');
  console.log('0 passed, 0 failed');
  process.exit(0);
}
const b = await launch({ profile, port: 9449, width: 1500, height: 950 });
try {
  for (const [id, what, recipe, at, least] of CASES.filter((c) => !ONLY || c[0] === ONLY)) {
    const files = {};
    for (const scale of [1, 2]) {
      rmSync(DL, { recursive: true, force: true });
      mkdirSync(DL, { recursive: true });
      await b.goto(`${BASE}/studio`);
      await b.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: (process.platform === 'win32' ? DL.replace(/\//g, '\\') : DL) });
      await b.waitFor(`!!window.__studio?.recipe`, 30000);
      await b.eval(`__studio.recipe(${JSON.stringify(recipe)})`);
      await b.waitFor(`[...document.querySelectorAll('button')].some((x) => x.textContent.trim() === 'Save video' && !x.disabled) && !!document.querySelector('select[aria-label="Video size"]')`, 120000);
      await b.sleep(3000);
      const offered = await b.eval(`(() => { const s = document.querySelector('select[aria-label="Video size"]'); return [...s.options].map((o) => [o.value, o.disabled, o.textContent]); })()`);
      if (scale === 2) ok(`${what}: the large size is offered (${offered[1]?.[2]})`, offered[1] && !offered[1][1], JSON.stringify(offered));
      await b.eval(`(() => { const s = document.querySelector('select[aria-label="Video size"]'); const set = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set; set.call(s, '${scale}'); s.dispatchEvent(new Event('change', { bubbles: true })); return 1; })()`);
      await b.sleep(300);
      const t0 = Date.now();
      await b.eval(`[...document.querySelectorAll('button')].find((x) => x.textContent.trim() === 'Save video').click()`);
      let file = null;
      for (let i = 0; i < 1800 && !file; i++) {
        await b.sleep(500);
        file = readdirSync(DL).find((f) => /\.mp4$/.test(f));
        if (!file && i % 20 === 0) {
          const err = await b.eval(`[...document.querySelectorAll('[role=alert]')].map((x) => x.textContent).join(' | ')`);
          if (/can't|loading|failed/i.test(err)) throw new Error(err);
        }
      }
      if (!file) throw new Error(`${id}: no MP4 saved at scale ${scale}`);
      await b.sleep(1500);
      const dest = `${OUT}/video-large-${id}-${scale}.mp4`;
      rmSync(dest, { force: true });
      execFileSync(process.platform === 'win32' ? 'cmd' : 'cp', process.platform === 'win32' ? ['/c', 'copy', '/y', `${DL}/${file}`.replace(/\//g, '\\'), dest.replace(/\//g, '\\')] : [`${DL}/${file}`, dest]);
      files[scale] = { path: dest, name: file, secs: (Date.now() - t0) / 1000 };
      const after = await b.eval(`(() => { const c = document.querySelector('[aria-label="Preview"] canvas'); return [c.width, c.height]; })()`);
      if (scale === 2) ok(`${what}: the preview is back at its own size afterwards`, after[0] * 2 === probe(dest).streams[0].width, JSON.stringify(after));
    }
    const A = probe(files[1].path);
    const Z = probe(files[2].path);
    const a = A.streams[0];
    const z = Z.streams[0];
    ok(`${what}: the large video is exactly twice the size (${a.width} x ${a.height} to ${z.width} x ${z.height}), named ${files[2].name}`, z.width === a.width * 2 && z.height === a.height * 2 && /-(4k|large)\.mp4$/.test(files[2].name), JSON.stringify({ a, z }));
    ok(`${what}: same length and every frame (${a.nb_read_frames} frames)`, a.nb_read_frames === z.nb_read_frames && Math.abs(A.format.duration - Z.format.duration) < 0.05, JSON.stringify([a.nb_read_frames, z.nb_read_frames]));
    ok(`${what}: H.264 at level ${z.level} for the large one`, z.codec_name === 'h264' && z.level >= 51, JSON.stringify(z));
    const t = Number(A.format.duration) * at;
    const W = a.width;
    const H = a.height;
    const sa = frame(files[1].path, t, W, H);
    const sz = frame(files[2].path, t, W, H);
    let diff = 0;
    for (let i = 0; i < sa.length; i++) diff += Math.abs(sa[i] - sz[i]);
    diff = (diff / sa.length / 255) * 100;
    ok(`${what}: a frame shrunk back matches the standard video's (${diff.toFixed(2)}% average difference)`, diff < 3, String(diff));
    const up = frame(files[1].path, t, W * 2, H * 2);
    const big = frame(files[2].path, t, W * 2, H * 2);
    const sharper = energy(big, W * 2, H * 2) / energy(up, W * 2, H * 2);
    ok(`${what}: real extra detail (${sharper.toFixed(2)}x the standard one scaled up); saved in ${files[1].secs.toFixed(0)} s and ${files[2].secs.toFixed(0)} s, ${(statSync(files[1].path).size / 1e6).toFixed(1)} and ${(statSync(files[2].path).size / 1e6).toFixed(1)} MB`, sharper > least, String(sharper));
  }
  // Your scenes at the large size: an intro card and its crossfade into the template are drawn
  // the same, only sharper (drawn in the page at both sizes, the large one shrunk back).
  if (!ONLY || ONLY === 'cards') {
    await b.goto(`${BASE}/studio`);
    await b.waitFor(`!!window.__studio?.recipe`, 30000);
    await b.eval(`__studio.recipe(${JSON.stringify(CASES[1][2])})`);
    await b.waitFor(`[...document.querySelectorAll('button')].some((x) => x.textContent.trim() === 'Save video' && !x.disabled)`, 120000);
    await b.sleep(2000);
    const added = await b.eval(`(() => { const x = [...document.querySelectorAll('button')].find((e) => e.textContent.trim() === 'Add intro'); x?.click(); return !!x; })()`);
    await b.sleep(1200);
    const r = await b.eval(`(async () => {
      const K = { setPixelRatio: __studio.setPixelRatio }; // (the app's own module, not a second copy)
      const c = document.querySelector('[aria-label="Preview"] canvas');
      const items = __studio.timeline()?.items || [];
      const card = items.find((x) => x.type === 'card');
      if (!card) return { error: 'no card' };
      const [w, h] = [c.width, c.height];
      const grab = (scale) => { const o = document.createElement('canvas'); o.width = w; o.height = h; const g = o.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(c, 0, 0, w, h); return g.getImageData(0, 0, w, h).data; };
      const out = [];
      for (const t of [card.start + 1.5, card.start + card.len + 0.2]) {
        __studio.drawAt(t, true); const A = grab(1);
        K.setPixelRatio(2); c.width = w * 2; c.height = h * 2;
        try { __studio.drawAt(t, true); await new Promise((r) => setTimeout(r, 50)); __studio.drawAt(t, true); } finally { var Z = grab(2); K.setPixelRatio(1); c.width = w; c.height = h; __studio.drawAt(t, true); }
        let d = 0; for (let i = 0; i < A.length; i += 4) d += (Math.abs(A[i] - Z[i]) + Math.abs(A[i + 1] - Z[i + 1]) + Math.abs(A[i + 2] - Z[i + 2])) / 3;
        out.push(+((d / (A.length / 4) / 255) * 100).toFixed(2));
      }
      return { out };
    })()`);
    ok('an intro card is added', added && !r.error, r.error);
    ok(`an intro card at the large size looks the same, shrunk back (${r.out?.[0]}% difference)`, r.out?.[0] < 3, JSON.stringify(r));
    ok(`its crossfade into the template too (${r.out?.[1]}% difference)`, r.out?.[1] < 3, JSON.stringify(r));
  }
  ok('no page errors', b.errors.filter((e) => !String(e).includes('OneSignal')).length === 0, b.errors.slice(0, 2).join(' | '));
} catch (e) {
  ok(`ran without crashing: ${e.message}`, false);
} finally {
  await b.close();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
