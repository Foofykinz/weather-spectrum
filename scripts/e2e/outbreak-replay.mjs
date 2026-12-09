// Outbreak Replay in Studio, December 5, 2026 (live archive: the IEM): the event found from the
// data, the clock and counts bound to it, the presets and shapes, the settings (one undo step
// each), the cameras, key moments, saved and reopened exactly (the event kept with the project),
// and a video file whose frames match the preview (each frame waits for its own radar scan).
// node scripts/e2e/outbreak-replay.mjs <scratch>   (dev server on 5199, or BASE; ffmpeg on PATH for the file checks)
import { launch } from './cdp.mjs';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';

const OUT = process.argv[2] || 'tmp-e2e';
const BASE = process.env.BASE || 'http://127.0.0.1:5199';
const DL = `${OUT}/downloads-outbreak`;
const profile = `${OUT}/profile-outbreak`;
rmSync(profile, { recursive: true, force: true });
let pass = 0;
let fail = 0;
const ok = (name, cond, detail = '') => {
  if (cond) pass++;
  else fail++;
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${cond || !detail ? '' : ` (${detail})`}`);
};
let ffmpeg = true;
try {
  execFileSync('ffprobe', ['-version']);
} catch {
  ffmpeg = false;
}
const b = await launch({ profile, port: 9463, width: 1500, height: 950 });
const comp = () => b.eval(`__studio.comp()`);
const words = (name) => b.eval(`(() => { const e = __studio.comp().elements.find((x) => x.name === ${JSON.stringify(name)}); return e ? __studio.creditWords(e.id) : null; })()`);
// Drawn and read in one step (a radar tile arriving redraws the preview at the playhead).
const wordsAt = (name, t) => b.eval(`(() => { __studio.drawAt(${t}); const e = __studio.comp().elements.find((x) => x.name === ${JSON.stringify(name)}); return e ? __studio.creditWords(e.id) : null; })()`);
const drawn = async (t) => {
  await b.eval(`__studio.drawAt(${t})`);
  await b.sleep(150);
};
const click = (sel, text) => b.eval(`(() => { const x = [...document.querySelectorAll(${JSON.stringify(sel)})].find((e) => e.textContent.trim() === ${JSON.stringify(text)}); x?.click(); return !!x; })()`);
try {
  await b.goto(`${BASE}/studio`);
  await b.waitFor(`!!window.__studio?.recipe`, 30000);
  await b.eval(`__studio.recipe({ template: 'outbreakReplay', format: '16x9' })`);
  await b.waitFor(`!!document.querySelector('[data-replay-found]')`, 120000);
  const found = await b.eval(`document.querySelector('[data-replay-found]').textContent`);
  const n = Number(/(\d+) tornado warnings/.exec(found)?.[1]);
  ok(`the event is found from the archive: ${found.slice(0, 120)}...`, n >= 77 && /1:52 PM CST/.test(found) && /KFFC/.test(found), found);
  let c = await comp();
  ok('the piece is a replay composition with its settings, laid out for every shape', c.replay?.date === '2026-12-05' && c.replayTemplate?.preset === 'cinematic' && ['1x1', '4x5', '9x16'].every((f) => c.variants?.[f]));
  await b.waitFor(`!!document.querySelector('[data-replay-kept]')`, 30000).catch(() => {});
  c = await comp();
  ok('the event as loaded is kept with the piece', !!c.replay?.kept && (await b.eval(`!!document.querySelector('[data-replay-kept]')`)));

  // ---------- Bound words follow the moment drawn.
  const len = await b.eval(`__studio.video.duration`);
  ok(`the video is the opening, the replay and the closing (${len} s)`, len === 45, String(len));
  await drawn(3);
  ok(`the clock at the start of the replay: "${await words('Clock')}"`, (await words('Clock')) === 'Dec 5 · 1:52 PM CST');
  ok('the counts at the start: one warning issued, one in effect', (await words('Count: Tornado warnings')) === '1' && (await words('Count: In effect now')) === '1');
  await drawn(len - 0.5);
  ok(`the closing's total is the event's own count (${n})`, (await words('Closing count')) === String(n));
  ok(`the closing summary: "${await words('Closing summary')}"`, /PDS warnings/.test(await words('Closing summary')) && /in effect at once/.test(await words('Closing summary')));
  ok('the closing says warned areas are not tornado paths', /not the paths of tornadoes/.test(await words('Closing note')));
  const credit = await b.eval(`(() => { const e = __studio.comp().elements.find((x) => x.type === 'credit'); return __studio.creditWords(e.id); })()`);
  ok('the credit names exactly the sources drawn', /NEXRAD/.test(credit) && /VTEC/.test(credit) && /preliminary/.test(credit) && /not tornado paths/.test(credit), credit);
  // A callout at the first PDS warning, in the warning's own words.
  const pdsV = await b.eval(`(() => { const rp = __studio.video.parts.replay; const l = rp.tornado.find((x) => x.key === 'KOUN.TO.W.0106.2026'); return rp.vOf(l.steps.find((x) => x.damage === 'CONSIDERABLE').at) + 0.02; })()`);
  const co = await wordsAt('Callout', pdsV);
  ok(`a callout names the PDS warning where its statement placed the storm: "${co}"`, co === 'PDS tornado warning 4 miles north of Sulphur, OK · 6:36 PM CST');
  const co2 = await wordsAt('Callout', pdsV + 4);
  ok('the callout clears after its few seconds', co2 === '' || !/Sulphur/.test(co2), co2);

  // ---------- Presets: each lays out again (the date, timing and look stay).
  for (const [label, metric, absent] of [['Broadcast Coverage', 'Count: PDS warnings', null], ['Minimalist', null, 'Timeline'], ['Detailed Analysis', 'Count: Tornado emergencies', null], ['Vertical', 'Count: Tornado-observed warnings', null], ['Cinematic', 'Callout', null]]) {
    const hit = await b.eval(`(() => { const x = [...document.querySelectorAll('[aria-label="Replay preset"] button')].find((e) => e.textContent.trim() === ${JSON.stringify(label)}); x?.click(); return !!x; })()`);
    await b.sleep(900);
    const els = (await comp()).elements.map((e) => e.name);
    ok(`preset "${label}" lays out its own piece`, hit && (!metric || els.includes(metric)) && (!absent || !els.includes(absent)), els.join(', '));
  }
  // ---------- Shapes: each its own layout (the map framed for it), drawn without problems.
  for (const f of ['9x16', '1x1', '4x5', '16x9']) {
    await b.eval(`[...document.querySelectorAll('[aria-label="Video shape"] [role=radio]')].find((x) => x.textContent.includes(${JSON.stringify(f.replace('x', ':'))}) || x.textContent.includes(${JSON.stringify(f)}))?.click()`);
    await b.sleep(900);
    await drawn(20);
    const size = await b.eval(`(() => { const c = document.querySelector('[aria-label="Preview"] canvas'); return [c.width, c.height]; })()`);
    const want = { '9x16': [1080, 1920], '1x1': [1080, 1080], '4x5': [1080, 1350], '16x9': [1920, 1080] }[f];
    ok(`shape ${f}: drawn at ${size.join(' x ')}`, size[0] === want[0] && size[1] === want[1], JSON.stringify(size));
  }

  // ---------- Settings: one undo step each; the closing follows the length.
  await b.eval(`(() => { const r = document.querySelector('input[aria-label="Replay length (seconds)"]'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(r, '20'); r.dispatchEvent(new Event('input', { bubbles: true })); r.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await b.sleep(900);
  c = await comp();
  const closeEl = c.elements.find((e) => e.name === 'Closing count');
  ok('a 20 second replay: the video is 29 s and the closing starts at 23 s', c.replay.playback.replay === 20 && (await b.eval(`__studio.video.duration`)) === 29 && closeEl.time.from === 23, JSON.stringify([c.replay.playback, closeEl.time]));
  await b.eval(`__studio.undo()`);
  await b.sleep(900);
  ok('undo puts the 36 seconds back', (await comp()).replay.playback.replay === 36 && (await b.eval(`__studio.video.duration`)) === 45);
  await b.eval(`(() => { const s = document.querySelector('select[aria-label="Camera"]'); const set = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set; set.call(s, 'follow'); s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await b.sleep(600);
  ok('the camera: Follow the warnings', (await comp()).elements.find((e) => e.type === 'map').map.replay.camera.mode === 'follow');
  await click('button', 'Pause at key moments');
  await b.sleep(600);
  c = await comp();
  // (The event follows the outbreak into December 6, so as the archive fills in, later PDS warnings
  // join it: JAN 62 at 13:18Z was in it by December 7. The four of December 5's evening are always there.)
  const holdAt = c.replay.playback.holds.map((h) => new Date(h.at).toISOString().slice(0, 16));
  const dec5 = ['2026-12-06T00:36', '2026-12-06T00:39', '2026-12-06T01:07', '2026-12-06T01:52'];
  ok(`key moments: a hold at each significant warning (${holdAt.length}), the video longer by none (the replay keeps its length)`, dec5.every((t) => holdAt.includes(t)) && holdAt.length <= 6 && (await b.eval(`__studio.video.duration`)) === 45, JSON.stringify(holdAt));
  await drawn(pdsV);
  await b.sleep(200);

  // ---------- Saved and reopened exactly: the kept event, not today's archive.
  await b.eval(`document.querySelector('button[aria-label="Save project"]').click()`);
  await b.waitFor(`document.body.innerText.includes('Saved')`, 30000).catch(() => {});
  await b.sleep(1800);
  const stored = await b.eval(`import('/src/studio/projects.js').then((m) => m.listProjects()).then((l) => l.length)`);
  ok(`the project is saved (${stored})`, stored >= 1, (await b.eval(`document.body.innerText`)).split('\n').filter((x) => /save/i.test(x)).slice(0, 6).join(' | '));
  // ...with where its data came from (docs/data-provenance.md): the warnings and the products read.
  const pv = await b.eval(`import('/src/studio/projects.js').then(async (m) => { const l = await m.listProjects(); const p = await m.getProject(l.sort((a, b) => b.updated - a.updated)[0].id); const w = p.provenance?.sources?.find((s) => s.id === 'warnings'); return JSON.stringify({ format: p.provenance?.format, n: w?.warnings?.length || 0, pds: w?.warnings?.find((x) => x.key === 'KOUN.TO.W.0106.2026')?.products?.length || 0, ids: p.provenance?.sources?.map((s) => s.id) }); })`);
  const pvj = JSON.parse(pv);
  ok(`the saved project records its data's provenance (${pvj.n} warnings, ${pvj.ids})`, pvj.format === 'ws-provenance' && pvj.n > 50 && pvj.pds >= 2 && pvj.ids.includes('radar'), pv);
  const before = await comp();
  await b.goto(`${BASE}/studio`);
  await b.waitFor(`[...document.querySelectorAll('button')].some((x) => x.textContent.trim() === 'Projects')`, 30000);
  await click('button', 'Projects');
  await b.waitFor(`!!document.querySelector('[aria-label^="Open "]')`, 20000);
  await b.eval(`document.querySelector('[aria-label^="Open "]').click()`);
  await b.waitFor(`!!document.querySelector('[data-replay-kept]')`, 60000).catch(() => {});
  const after = await comp();
  ok('reopened with the same elements and settings', JSON.stringify(after.elements) === JSON.stringify(before.elements) && JSON.stringify(after.replay) === JSON.stringify(before.replay));
  const found2 = await b.eval(`document.querySelector('[data-replay-found]')?.textContent || ''`);
  ok('the kept event is the one shown (the same count and times)', found2 === found, `${found2.slice(0, 80)} | ${found.slice(0, 80)}`);

  // ---------- The video file: a short replay, frame by frame, matching the preview.
  if (ffmpeg) {
    await b.eval(`(() => { const r = document.querySelector('input[aria-label="Replay length (seconds)"]'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(r, '10'); r.dispatchEvent(new Event('input', { bubbles: true })); r.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    await b.sleep(500);
    await click('button', 'Opening');
    await click('button', 'Closing');
    await b.sleep(900);
    const dur = await b.eval(`__studio.video.duration`);
    rmSync(DL, { recursive: true, force: true });
    mkdirSync(DL, { recursive: true });
    await b.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: (process.platform === 'win32' ? DL.replace(/\//g, '\\') : DL) });
    const t0 = Date.now();
    await click('button', 'Save video');
    let file = null;
    for (let i = 0; i < 1200 && !file; i++) {
      await b.sleep(500);
      file = readdirSync(DL).find((f) => /\.mp4$/.test(f));
    }
    ok(`a ${dur} s video is saved (${file}, in ${((Date.now() - t0) / 1000).toFixed(0)} s)`, !!file && dur === 10);
    // Where the time went (ms per part, summed over frames).
    console.log(`export time: ${await b.eval(`JSON.stringify(Object.fromEntries(Object.entries(window.__studioPerf?.export || {}).filter(([k]) => k !== 'last').map(([k, v]) => [k, Math.round(v)])))`)}`);
    // The radar tiles it took (the store's own counts; the browser's resource list stops at 250).
    console.log(`radar tiles: ${await b.eval(`(() => { const s = __studio.video?.parts?.replay?.radar?.stats?.(); return JSON.stringify(s && { requests: s.requests, retries: s.retries, timeouts: s.timeouts, rateLimited: s.rateLimited, failed: s.failed }); })()`)}`);
    if (file) {
      await b.sleep(1500);
      const path = `${DL}/${file}`;
      const pr = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-count_frames', '-show_entries', 'stream=width,height,nb_read_frames', '-of', 'json', path]).toString()).streams[0];
      ok(`every frame is there (${pr.nb_read_frames} frames, ${pr.width} x ${pr.height})`, pr.nb_read_frames >= 295 && pr.width === 1920);
      // A frame of the file against the preview at the same moment (once its radar is all here).
      const at = 6.5;
      const W = 480;
      const H = 270;
      const fr = execFileSync('ffmpeg', ['-v', 'error', '-ss', String(at), '-i', path, '-frames:v', '1', '-vf', `scale=${W}:${H}:flags=area`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 1 << 26 });
      // The timeline itself moves there: drawAt alone paints once, and Studio's own redraws
      // (when sharp tiles arrive) paint the timeline's time, which would leave another moment showing.
      await b.eval(`__studio.seek(${at})`);
      for (let i = 0; i < 10; i++) {
        await drawn(at);
        await b.sleep(500);
      }
      // Both pictures shrunk by the same filter (ffmpeg's area average). Shrinking the preview with
      // the browser's drawImage measured Chrome's resampler instead: its path changes with how the
      // canvas is backed, and read 3.3% apart on frames 0.9% apart (2026-12-09, as remix-proof found).
      const png = Buffer.from((await b.eval(`document.querySelector('[aria-label="Preview"] canvas').toDataURL('image/png')`)).split(',')[1], 'base64');
      const pv = execFileSync('ffmpeg', ['-v', 'error', '-i', '-', '-vf', `scale=${W}:${H}:flags=area`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { input: png, maxBuffer: 1 << 26 });
      let d = 0;
      for (let i = 0; i < fr.length; i += 3) d += (Math.abs(fr[i] - pv[i]) + Math.abs(fr[i + 1] - pv[i + 1]) + Math.abs(fr[i + 2] - pv[i + 2])) / 3;
      d = (d / (W * H) / 255) * 100;
      ok(`the file's frame matches the preview at ${at} s (${d.toFixed(2)}% average difference)`, d < 3, String(d));
      // Both pictures kept when they differ, to see why (CI uploads the scratch folder's PNGs).
      if (d >= 3) {
        const toPng = (rgb, name) => execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${W}x${H}`, '-i', '-', `${OUT}/${name}.png`], { input: rgb });
        toPng(fr, 'frame-file');
        toPng(pv, 'frame-preview');
        writeFileSync(`${OUT}/frame-diff.txt`, `${d}\n`);
      }
    }
  } else console.log('(ffmpeg not on this machine: the video file checks are skipped)');

  // ---------- One storm: the Siloam Springs, AR warning (TSA 72, 12:28 AM CST December 6), from the same data.
  const keptBefore = (await comp()).replay?.kept;
  const picked = await b.eval(`(() => { const s = document.querySelector('[aria-label="Storm"]'); const o = s && [...s.options].find((x) => x.value === 'KTSA.TO.W.0072.2026'); if (!o) return null; Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, o.value); s.dispatchEvent(new Event('change', { bubbles: true })); return o.textContent; })()`);
  ok(`a storm is chosen from the day's warnings: "${picked}"`, /12:28 AM CST · TSA #72 · over Siloam Springs/.test(picked || ''), String(picked));
  await b.waitFor(`!!document.querySelector('[data-replay-storm]')`, 20000).catch(() => {});
  await b.sleep(1500);
  c = await comp();
  ok('the storm is laid out with its place and kept data', c.replay?.storm === 'KTSA.TO.W.0072.2026' && c.elements.find((e) => e.name === 'Kicker')?.text === 'TORNADO WARNING · SILOAM SPRINGS, AR' && c.replay.kept === keptBefore, JSON.stringify({ storm: c.replay?.storm, kept: c.replay?.kept, keptBefore }));
  const sLen = await b.eval(`__studio.video.duration`);
  await drawn(sLen - 0.5);
  ok(`the storm's closing counts its one warning (${await words('Closing count')})`, (await words('Closing count')) === '1');
  ok('the storm replay starts 20 minutes before its warning', /12:08 AM CST/.test(await b.eval(`document.querySelector('[data-replay-found]').textContent`)));
  ok('no page errors', b.errors.filter((e) => !String(e).includes('OneSignal')).length === 0, b.errors.filter((e) => !String(e).includes('OneSignal')).slice(0, 2).join(' | '));
} catch (e) {
  ok(`ran without crashing: ${e.message}`, false);
} finally {
  await b.close();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
