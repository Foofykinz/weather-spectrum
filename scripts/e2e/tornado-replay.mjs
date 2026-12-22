// Tornado replay in Studio (docs/tornado-replay.md), from an event page's "Make a video" link:
// the event's own radar (KINX, Level III) scan by scan, the NWS's words at their issued times, the
// facts at the close; the four presets (identical element lists in every shape, a debris switch to
// correlation coefficient at the NWS's "tornado observed"); another event (Level II); and a video
// file whose frames match the preview (each frame waits for its own scan).
// node scripts/e2e/tornado-replay.mjs <scratch>   (dev server on 5199, or BASE; ffmpeg on PATH for the file checks)
import { launch } from './cdp.mjs';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, rmSync } from 'node:fs';

const OUT = process.argv[2] || 'tmp-e2e';
const BASE = process.env.BASE || 'http://127.0.0.1:5199';
const DL = `${OUT}/downloads-tornado`;
const profile = `${OUT}/profile-tornado`;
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
const b = await launch({ profile, port: 9464, width: 1500, height: 950 });
const comp = () => b.eval(`__studio.comp()`);
const wordsAt = (name, t) => b.eval(`(() => { __studio.drawAt(${t}); const e = __studio.comp().elements.find((x) => x.name === ${JSON.stringify(name)}); return e ? __studio.creditWords(e.id) : null; })()`);
const drawn = async (t) => {
  await b.eval(`__studio.drawAt(${t})`);
  await b.sleep(150);
};
const click = (sel, text) => b.eval(`(() => { const x = [...document.querySelectorAll(${JSON.stringify(sel)})].find((e) => e.textContent.trim() === ${JSON.stringify(text)}); x?.click(); return !!x; })()`);
const preset = (label) => b.eval(`(() => { const x = [...document.querySelectorAll('[aria-label="Tornado preset"] button')].find((e) => e.textContent.trim().startsWith(${JSON.stringify(label)})); x?.click(); return !!x; })()`);
const found = () => b.eval(`document.querySelector('[data-replay-found]')?.textContent || ''`);
const names = (c) => c.elements.filter((e) => e.type !== 'template').map((e) => e.name);
// The event loaded, or the preview's own error (e.g. an archive that didn't answer) as the failure,
// with how the IEM answered: never only "timed out".
const iem = [];
const iemIds = new Set();
b.on((m) => {
  if (m.method === 'Network.requestWillBeSent' && /mesonet\.agron\.iastate\.edu/.test(m.params.request.url)) iemIds.add(m.params.requestId);
  if (m.method === 'Network.responseReceived' && iemIds.has(m.params.requestId)) iem.push(m.params.response.status);
  if (m.method === 'Network.loadingFailed' && iemIds.has(m.params.requestId)) iem.push(m.params.errorText);
});
await b.send('Network.enable', {});
const previewError = `[...document.querySelectorAll('.text-red-300')].map((e) => e.textContent.trim()).filter(Boolean).join(' | ')`;
async function loaded(cond = `!!document.querySelector('[data-replay-found]')`) {
  await b.waitFor(`(${cond}) || !!(${previewError})`, 240000).catch(() => {});
  if (await b.eval(cond)) return;
  const err = await b.eval(previewError);
  const tally = Object.entries(iem.reduce((a, s) => ((a[s] = (a[s] || 0) + 1), a), {})).map(([s, n]) => `${s}×${n}`).join(', ');
  throw new Error(`the event didn't load: ${err || 'no error shown after 4 minutes'} (IEM answers: ${tally || 'none'})`);
}
try {
  // ---------- From the event page.
  await b.goto(`${BASE}/events/siloam-springs-tornado-2026`);
  await b.waitFor(`[...document.querySelectorAll('a')].some((a) => a.textContent.trim() === 'Make a video')`, 30000);
  const href = await b.eval(`[...document.querySelectorAll('a')].find((a) => a.textContent.trim() === 'Make a video').getAttribute('href')`);
  ok(`the event page links to its video (${href})`, href === '/studio?template=tornadoReplay&event=siloam-springs-tornado-2026');
  await b.eval(`[...document.querySelectorAll('a')].find((a) => a.textContent.trim() === 'Make a video').click()`);
  await loaded();
  await b.waitFor(`/Reflectivity: \\d+ scans/.test(document.querySelector('[data-replay-found]').textContent)`, 240000).catch(() => {});
  const f = await found();
  ok('Studio opens that event', (await b.eval(`document.querySelector('[aria-label="Tornado event"]')?.value`)) === 'siloam-springs-tornado-2026');
  ok(`what was found is said, from the archive (${f.slice(0, 120)}...)`, /1 tornado warning over the path/.test(f) && /KINX radar \(Level III/.test(f) && /Reflectivity: 13 scans/.test(f), f);
  let c = await comp();
  ok('a tornado replay, cinematic, the place and rating from the event page', c.replay?.tornado === true && c.replay.preset === 'cinematic' && c.elements.find((e) => e.name === 'Title')?.text === 'Siloam Springs, Arkansas' && c.elements.find((e) => e.name === 'Kicker')?.text === 'EF3 TORNADO');
  ok(`laid out for every other shape (${Object.keys(c.variants || {}).join(', ')})`, Object.keys(c.variants || {}).length === 3);
  const len = await b.eval(`__studio.video.duration`);
  ok(`the video's length: opening, replay, closing (${len} s)`, len === 41);

  // ---------- Scan by scan, each at its own time; the NWS's words at their issued times.
  const scan = await wordsAt('Radar time', 18);
  const clock = await wordsAt('Clock', 18);
  ok(`each frame names its scan (${scan}, clock ${clock})`, /^KINX reflectivity \d{1,2}:\d\d AM CST$/.test(scan || '') && /AM CST$/.test(clock || ''), String(scan));
  const caps = new Set();
  for (let t = 3; t <= 33; t += 0.5) {
    const w = await wordsAt('Caption', t);
    if (w) caps.add(w);
  }
  ok(`the NWS's words as they came (${[...caps].join(' | ')})`, caps.has('Tornado warning issued over Siloam Springs · 12:28 AM CST') && caps.has('Tornado observed near Siloam Springs · 12:31 AM CST'), [...caps].join(' | '));
  await drawn(len - 1);
  c = await comp();
  const facts = c.elements.filter((e) => /^Fact \d+$/.test(e.name)).map((e) => e.text);
  ok(`the facts card at the close: the event page's own (${facts.length})`, facts.length >= 4 && facts[0].startsWith('EF3'), facts.join(' | '));

  // ---------- The presets.
  const base = names(c);
  ok('Reflectivity and velocity', await preset('Reflectivity and velocity'));
  await b.sleep(1500);
  c = await comp();
  const mapsOf = (x) => x.elements.filter((e) => e.type === 'map');
  const two = mapsOf(c);
  ok('two maps: reflectivity and velocity, framed on the same ground', two.length === 2 && two[0].map.replay.product === 'ref' && two[1].map.replay.product === 'vel' && JSON.stringify(two[0].map.view) === JSON.stringify(two[1].map.view));
  ok('the same ground in every shape too', Object.values(c.variants).every((v) => JSON.stringify(v.views[two[0].id]) === JSON.stringify(v.views[two[1].id])));
  await b.waitFor(`/Velocity: \\d+ scans/.test(document.querySelector('[data-replay-found]').textContent)`, 240000).catch(() => {});
  ok(`velocity loaded on demand (${(await found()).match(/Velocity: [^·]+/)?.[0]})`, /Velocity: 13 scans/.test(await found()));
  ok('Debris signature', await preset('Debris signature'));
  await b.sleep(1500);
  c = await comp();
  const sw = mapsOf(c)[0].map.replay.switch;
  ok(`the debris map switches to correlation coefficient when the NWS said "observed" (${sw && new Date(sw.at).toISOString()})`, sw?.to === 'cc' && sw.at === Date.parse('2026-12-06T06:31:00Z'), JSON.stringify(sw));
  await b.waitFor(`/Correlation coefficient: \\d+ scans/.test(document.querySelector('[data-replay-found]').textContent)`, 240000).catch(() => {});
  const early = await wordsAt('Radar time', 5);
  // (Each scan is fetched when first shown: wait for it.)
  let late = await wordsAt('Radar time', 30);
  for (let i = 0; i < 120 && /loading/.test(late || ''); i++) {
    await b.sleep(500);
    late = await wordsAt('Radar time', 30);
  }
  ok(`reflectivity before, correlation coefficient after (${early} / ${late})`, /reflectivity/.test(early || '') && /correlation coefficient/.test(late || ''), `${early} / ${late}`);
  ok('Facts alongside', await preset('Facts alongside'));
  await b.sleep(1500);
  c = await comp();
  ok('the facts beside the loop all along, and on the closing card', c.elements.some((e) => e.name === 'Fact 1') && c.elements.some((e) => e.name === 'Closing fact 1'));
  ok('Cinematic again: the same pieces as before', (await preset('Cinematic')) && (await b.sleep(1500), JSON.stringify(names(await comp())) === JSON.stringify(base)));

  // ---------- The video file: a short replay, frame by frame, matching the preview.
  if (ffmpeg) {
    await b.eval(`(() => { const r = document.querySelector('input[aria-label="Replay length (seconds)"]'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(r, '10'); r.dispatchEvent(new Event('input', { bubbles: true })); r.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    await b.sleep(500);
    await click('button', 'Opening');
    await click('button', 'Closing');
    await b.sleep(900);
    const dur = await b.eval(`__studio.video.duration`);
    c = await comp();
    ok('without an opening, the title is there from the start', c.elements.find((e) => e.name === 'Title')?.time?.from === 0);
    rmSync(DL, { recursive: true, force: true });
    mkdirSync(DL, { recursive: true });
    await b.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: (process.platform === 'win32' ? DL.replace(/\//g, '\\') : DL) });
    const t0 = Date.now();
    await click('button', 'Save video');
    let file = null;
    for (let i = 0; i < 1200 && !file; i++) {
      await b.sleep(500);
      file = readdirSync(DL).find((x) => /\.mp4$/.test(x));
    }
    ok(`a ${dur} s video is saved (${file}, in ${((Date.now() - t0) / 1000).toFixed(0)} s)`, !!file && dur === 10 && /^tornado-replay-siloam-springs-tornado-2026/.test(file || ''));
    if (file) {
      await b.sleep(1500);
      const path = `${DL}/${file}`;
      const pr = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-count_frames', '-show_entries', 'stream=width,height,nb_read_frames', '-of', 'json', path]).toString()).streams[0];
      ok(`every frame is there (${pr.nb_read_frames} frames, ${pr.width} x ${pr.height})`, pr.nb_read_frames >= 295);
      const at = 6.5;
      const W = 270;
      const H = 480;
      const fr = execFileSync('ffmpeg', ['-v', 'error', '-ss', String(at), '-i', path, '-frames:v', '1', '-vf', `scale=${W}:${H}:flags=area`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 1 << 26 });
      // The timeline itself moves there (Studio's own redraws paint the timeline's time), as in outbreak-replay.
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
    }
  } else console.log('(ffmpeg not on this machine: the video file checks are skipped)');

  // ---------- Another event (Level II): the layout kept, the event's own words and radar.
  await b.eval(`(() => { const s = document.querySelector('[aria-label="Tornado event"]'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, 'moore-tornado-2013'); s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await b.waitFor(`/KTLX/.test(document.querySelector('[data-replay-found]')?.textContent || '') && /Reflectivity: \\d+ scans/.test(document.querySelector('[data-replay-found]').textContent)`, 240000).catch(() => {});
  const f2 = await found();
  ok(`Moore, 2013: the KTLX radar, Level II (${f2.slice(0, 160)}...)`, /KTLX radar \(Level II/.test(f2) && /Reflectivity: \d+ scans/.test(f2), f2);
  await b.sleep(1500);
  c = await comp();
  ok('its own place and rating', c.elements.find((e) => e.name === 'Title')?.text === 'Moore, Oklahoma' && c.elements.find((e) => e.name === 'Kicker')?.text === 'EF5 TORNADO');
  ok('the playback kept (10 s, no opening or closing)', (await b.eval(`__studio.video.duration`)) === 10);
  ok(`its scans named (${await wordsAt('Radar time', 5)})`, /^KTLX reflectivity \d{1,2}:\d\d PM CDT$/.test((await wordsAt('Radar time', 5)) || ''));
  ok('no page errors', b.errors.filter((e) => !String(e).includes('OneSignal')).length === 0, b.errors.filter((e) => !String(e).includes('OneSignal')).slice(0, 2).join(' | '));
} catch (e) {
  ok(`ran without crashing: ${e.message}`, false);
} finally {
  await b.close();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
