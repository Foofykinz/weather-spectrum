// Makes the inspiration gallery's video examples (src/studio/gallery.js, kind 'video') by opening
// each recipe in Studio and saving the video with Studio's own "Save video" (so every example is
// real Studio output), then shrinking it for the web with ffmpeg (a tool on this machine only; the
// site gains no dependency): 360 px wide, H.264, no change to timing or content. A still from the
// video becomes the card's picture.
// node scripts/e2e/make-gallery-video.mjs <scratch> [only-id]   (dev server on 5199, or BASE; ffmpeg on PATH)
import { launch } from './cdp.mjs';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
import { GALLERY } from '../../src/studio/gallery.js';

const OUT = process.argv[2] || 'tmp-e2e';
const ONLY = process.argv[3] || '';
const BASE = process.env.BASE || 'http://127.0.0.1:5199';
const DEST = 'public/studio/gallery';
mkdirSync(DEST, { recursive: true });
const jobs = GALLERY.filter((g) => g.kind === 'video' && (!ONLY || g.id === ONLY));
const DL = `${OUT}/gallery-video-dl`;
const profile = `${OUT}/profile-gallery-video`;
rmSync(profile, { recursive: true, force: true });
const b = await launch({ profile, port: 9443, width: 1500, height: 950 });
let made = 0;
try {
  for (const j of jobs) {
    rmSync(DL, { recursive: true, force: true });
    mkdirSync(DL, { recursive: true });
    await b.goto(`${BASE}/studio`);
    await b.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: (process.platform === 'win32' ? DL.replace(/\//g, '\\') : DL) });
    await b.waitFor(`!!window.__studio?.recipe`, 30000);
    await b.eval(`__studio.recipe(${JSON.stringify(j.recipe)})`);
    await b.waitFor(`[...document.querySelectorAll('button')].some((x) => x.textContent.trim() === 'Save video' && !x.disabled)`, 120000);
    await b.sleep(4000); // the last imagery and outlines drawn
    const want = await b.eval(`__studio.timeline()?.duration || 0`);
    const t0 = Date.now();
    await b.eval(`[...document.querySelectorAll('button')].find((x) => x.textContent.trim() === 'Save video').click()`);
    let file = null;
    for (let i = 0; i < 1200 && !file; i++) {
      await b.sleep(500);
      file = readdirSync(DL).find((f) => /\.mp4$/.test(f));
    }
    if (!file) throw new Error(`${j.id}: no MP4 saved`);
    const src = `${DL}/${file}`;
    const mp4 = `${DEST}/${j.id}.mp4`;
    const still = `${DEST}/${j.id}.webp`;
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', src, '-vf', 'scale=360:-2', '-c:v', 'libx264', '-preset', 'slow', '-crf', '30', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-c:a', 'aac', '-b:a', '64k', mp4]);
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-ss', String(Math.max(0, (j.still ?? 0.5) * want)), '-i', src, '-frames:v', '1', '-vf', 'scale=480:-2', '-quality', '82', still]);
    made++;
    console.log(`made ${j.id}: ${want.toFixed(1)} s, saved in ${Math.round((Date.now() - t0) / 1000)} s; ${Math.round(statSync(mp4).size / 1024)} KB video, ${Math.round(statSync(still).size / 1024)} KB still`);
  }
} finally {
  await b.close();
}
console.log(`${made} of ${jobs.length} videos in ${DEST}`);
