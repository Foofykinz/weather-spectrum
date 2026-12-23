// Animation Corner in Studio (src/studio/animation): every template opens from its records and
// draws; what is shown at a moment does not depend on how the playhead got there (scrubbing
// back and forth, playing); the tornado reveal steps through every rating, F/EF eras named; a
// day the lightning archive does not hold is reported, never drawn as no lightning; the piece
// is laid out for every shape; a look change is one undo step; and an MP4 saved through
// Studio's own encoder has every frame, its size, and frames matching the preview.
//
// Data: the storm records in public/data/stats (in the repo), and the local archive under
// archive/ (lightning: scripts/animation/glm-archive.mjs; hail swaths: mesh-derive.mjs). With
// no local archive the lightning and hail-swath checks are reported as skipped, not passed.
//
// node scripts/e2e/animation.mjs <scratch>   (dev server on 5199, or BASE; ffmpeg on PATH for the file checks)
import { launch } from './cdp.mjs';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
import { resolve } from 'node:path';

const OUT = resolve(process.argv[2] || 'tmp-e2e');
const BASE = process.env.BASE || 'http://127.0.0.1:5199';
const DL = `${OUT}/downloads-animation`;
const profile = `${OUT}/profile-animation`;
rmSync(profile, { recursive: true, force: true });
let pass = 0;
let fail = 0;
let skip = 0;
const ok = (name, cond, detail = '') => {
  if (cond) pass++;
  else fail++;
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${cond || !detail ? '' : ` (${detail})`}`);
};
const skipped = (name, why) => {
  skip++;
  console.log(`skip ${name} (${why})`);
};
let ffmpeg = true;
try {
  execFileSync('ffprobe', ['-version']);
} catch {
  ffmpeg = false;
}
const archived = (rel) => existsSync(resolve(process.env.WS_ARCHIVE_DIR || 'archive', rel));
const haveLightning = archived('lightning/glm/v1/days/2025/05/2025-05-19.json');
const haveMesh = archived('hail/mesh/v1/days/2025/05/2025-05-19.json');

const b = await launch({ profile, port: 9471, width: 1500, height: 950 });
const errors = [];
b.on((m) => {
  if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails?.exception?.description || m.params.exceptionDetails?.text || 'exception');
});
const status = () => b.eval(`document.querySelector('[data-anim-status]')?.dataset.animStatus || ''`);
const open = async (template, format = '16x9') => {
  await b.eval(`__studio.recipe({ template: ${JSON.stringify(template)}, format: ${JSON.stringify(format)} })`);
  // After edits Studio asks before replacing them (its own guard): this test's edits can go.
  await b.sleep(300);
  await click('button', 'Discard changes');
  const t0 = Date.now();
  // This template's own composition, loaded (not the one open before it).
  await b.waitFor(`__studio.comp().anim?.template === ${JSON.stringify(template)} && ['ok','error'].includes(document.querySelector('[data-anim-status]')?.dataset.animStatus) && __studio.video?.parts?.replay?.spec?.template === ${JSON.stringify(template)}`, 180000).catch(async (e) => {
    throw new Error(`${template} did not open: status ${await status()}, ${await b.eval(`document.querySelector('[data-anim-panel] [role=alert]')?.textContent || ''`)}; comp ${await b.eval(`__studio.comp().anim?.template`)}; replay ${await b.eval(`__studio.video?.parts?.replay?.spec?.template`)}`);
  });
  await b.sleep(300);
  return Date.now() - t0;
};
const words = (name, t) => b.eval(`(() => { __studio.drawAt(${t}); const e = __studio.comp().elements.find((x) => x.name === ${JSON.stringify(name)}); return e ? __studio.creditWords(e.id) : null; })()`);
const click = (sel, text) => b.eval(`(() => { const x = [...document.querySelectorAll(${JSON.stringify(sel)})].find((e) => e.textContent.trim() === ${JSON.stringify(text)}); x?.click(); return !!x; })()`);
// A date input in the Animation panel, set the way a person types into it.
const setDate = (label, value) =>
  b.eval(`(() => { const l = [...document.querySelectorAll('[data-anim-panel] label')].find((x) => x.textContent.trim().startsWith(${JSON.stringify(label)})); const i = l?.querySelector('input'); if (!i) return false; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, ${JSON.stringify(value)}); i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
const setNum = (label, value) =>
  b.eval(`(() => { const l = [...document.querySelectorAll('[data-anim-panel] label')].find((x) => x.textContent.trim().startsWith(${JSON.stringify(label)})); const i = l?.querySelector('input[type=number]'); if (!i) return false; i.focus(); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, ${JSON.stringify(String(value))}); i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new FocusEvent('focusout', { bubbles: true })); return true; })()`);

try {
  await b.goto(`${BASE}/studio`);
  await b.waitFor(`!!window.__studio?.recipe`, 60000);

  // ---------- The tornado reveal (Kansas, 1950-2025): records in the repo.
  let ms = await open('animTornadoReveal');
  ok(`the Kansas tornado reveal opens from the records (${ms} ms)`, (await status()) === 'ok', await status());
  let c = await b.eval(`__studio.comp()`);
  ok('it is an Animation Corner composition laid out for every shape', c.anim?.template === 'animTornadoReveal' && ['9x16', '4x5', '1x1'].every((f) => c.variants?.[f]), JSON.stringify({ t: c.anim?.template, v: Object.keys(c.variants || {}) }));
  const len = await b.eval(`__studio.video.duration`);
  ok(`its length follows its stages (${len} s)`, len > 20 && len < 60, String(len));
  const total = await words('Closing count', len - 0.2);
  ok(`the closing count is every Kansas tornado on record (${total})`, Number(String(total).replace(/,/g, '')) > 4000, String(total));
  // Stage by stage: the rating named and its count; F before Feb 2007, EF after.
  const seen = [];
  for (let t = 0.2; t < len - 5.2; t += 0.5) {
    const d = await words('Date', t);
    if (d && seen[seen.length - 1] !== d) seen.push(d);
  }
  ok(`the reveal steps through every rating in order: ${seen.join(' > ')}`, ['F/EF0', 'F/EF1', 'F/EF2', 'F/EF3', 'F/EF4', 'F/EF5'].every((s, i, a) => seen.indexOf(s) >= 0 && (i === 0 || seen.indexOf(s) > seen.indexOf(a[i - 1]))), seen.join('|'));
  ok('unknown ratings are their own step (never folded into F0/EF0)', seen.includes('Unknown rating'));
  ok('the closing is over once the stages are (not during them)', !(await b.eval(`(() => { const e = __studio.comp().elements.find((x) => x.name === 'Closing count'); return e.time.from < ${len} - 6; })()`)));
  // Sum of the rating counts = the total (stages read from the bars' words).
  const per = [];
  for (const s of ['F/EF0', 'F/EF1', 'F/EF2', 'F/EF3', 'F/EF4', 'F/EF5', 'Unknown rating']) {
    for (let t = 0.2; t < len - 5.2; t += 0.25) {
      if ((await words('Date', t)) === s) {
        per.push(Number(String(await words('Count', t)).replace(/,/g, '')));
        break;
      }
    }
  }
  const sum = per.reduce((a, x) => a + x, 0);
  ok(`the ratings add up to the total (${per.join(' + ')} = ${sum})`, sum === Number(String(total).replace(/,/g, '')), `${sum} vs ${total}`);

  // ---------- Deterministic: a moment shows the same whatever came before.
  await open('animTornadoYear');
  const L2 = await b.eval(`__studio.video.duration`);
  const at = L2 * 0.55;
  const first = [await words('Count', at), await words('Date', at)];
  for (const t of [L2 - 1, 0.5, at + 3, at - 3, L2 * 0.2]) await words('Count', t);
  await b.eval(`__studio.seek(${at})`);
  const again = [await words('Count', at), await words('Date', at)];
  ok(`scrubbing away and back shows the same moment (${first.join(', ')})`, JSON.stringify(first) === JSON.stringify(again), `${first} vs ${again}`);
  // Counts never go down as time goes on.
  let last = -1;
  let mono = true;
  for (let t = 0; t <= L2; t += L2 / 40) {
    const n = Number(String(await words('Count', t)).replace(/,/g, '')) || 0;
    if (n < last) mono = false;
    last = n;
  }
  ok('the running count only grows through the year', mono);

  // ---------- Hail and wind reports: reports, not storms; days, not times.
  for (const [tpl, noun] of [['animHailReports', 'hail reports'], ['animWindReports', 'wind reports']]) {
    ms = await open(tpl);
    const n = await words('Closing count', (await b.eval(`__studio.video.duration`)) - 0.2);
    ok(`${tpl} opens (${ms} ms) and closes on its count (${n})`, (await status()) === 'ok' && Number(String(n).replace(/,/g, '')) > 1000, String(n));
    const note = await words('Closing note', (await b.eval(`__studio.video.duration`)) - 0.2);
    ok(`${noun}: the closing says reports are not storms`, /Reports, not storms/.test(note || ''), note);
  }

  // ---------- Preliminary 2026 reports (Hail Spectrum's, through the hail plugin; locally, the
  // copies scripts/animation/report-months.mjs writes for testing).
  const prelimDir = resolve('archive/hail/reports/v1/hail/2026');
  if (!existsSync(prelimDir)) skipped('preliminary 2026 report checks', 'no local copies: node scripts/animation/report-months.mjs --year 2026');
  else {
    const { readFileSync } = await import('node:fs');
    // The template's smallest-report filter applies (hail: size, column 4; wind: speed, column 4).
    const want = (h, min) => Array.from({ length: 11 }, (_, i) => JSON.parse(readFileSync(resolve(`archive/hail/reports/v1/${h}/2026/2026-${String(i + 1).padStart(2, '0')}.json`), 'utf8')).rows.filter((r) => min == null || r[4] >= min).length).reduce((x, y) => x + y, 0);
    for (const [tpl, h] of [['animHailReports', 'hail'], ['animWindReports', 'wind']]) {
      await open(tpl);
      await setDate('To', '2026-11-30');
      await b.waitFor(`__studio.comp().anim?.data?.to === '2026-11-30' && ['ok','error'].includes(document.querySelector('[data-anim-status]')?.dataset.animStatus)`, 120000).catch(() => {});
      await b.sleep(400);
      const mixed = await b.eval(`document.querySelector('[data-anim-panel] [role=alert]')?.textContent || ''`);
      ok(`${h}: final and preliminary years are never mixed: "${mixed.slice(0, 90)}"`, /can't be combined with final years/.test(mixed), mixed);
      await setDate('From', '2026-01-01');
      await b.waitFor(`__studio.comp().anim?.data?.from === '2026-01-01' && document.querySelector('[data-anim-status]')?.dataset.animStatus === 'ok'`, 120000).catch(() => {});
      await b.sleep(600);
      const n = Number(String(await words('Closing count', (await b.eval(`__studio.video.duration`)) - 0.2)).replace(/,/g, ''));
      const min = await b.eval(`__studio.comp().anim?.data?.min ?? null`);
      const w = want(h, min);
      ok(`${h}: Jan-Nov 2026 opens (${await status()}) and closes on every preliminary report in the months at or above ${min ?? 'any size'} (${n} = ${w})`, (await status()) === 'ok' && n === w, `${n} vs ${w}`);
      const credit = await b.eval(`__studio.video.parts.replay.credit()`);
      ok(`${h}: the credit says preliminary and names NCEI and SPC: "${credit.slice(0, 110)}..."`, /preliminary/i.test(credit) && /NCEI/.test(credit) && /Storm Prediction Center/.test(credit), credit);
    }
  }

  // ---------- Lightning (the local GLM archive).
  if (!haveLightning) skipped('lightning checks', 'no local lightning archive: node scripts/animation/glm-archive.mjs --start 2025-05-15 --end 2025-05-21 --out archive');
  else {
    ms = await open('animLightning');
    ok(`the lightning week opens from the archive (${ms} ms)`, (await status()) === 'ok', await status());
    const LL = await b.eval(`__studio.video.duration`);
    const end = Number(String(await words('Count', LL - 5.6)).replace(/,/g, ''));
    ok(`the count at the end of the run is the week's flashes over the Lower 48 (${end.toLocaleString('en-US')})`, end > 1e6, String(end));
    ok('it is labeled as satellite-detected', /SATELLITE/i.test((await words('Kicker', 3)) || '') || /GOES|satellite/i.test(await b.eval(`__studio.video.parts.replay.credit()`)));
    ok('the closing says GLM counts are not comparable with ground networks', /not comparable with ground-based networks/.test((await words('Closing note', LL - 0.2)) || ''));
    const credit = await b.eval(`__studio.video.parts.replay.credit()`);
    ok(`the credit names the satellites and the grid: "${credit.slice(0, 90)}..."`, /GOES-19/.test(credit) && /5 km equal-area/.test(credit));
    // A day not in the archive: reported, not drawn as zero.
    await setDate('To', '2025-06-03');
    await b.waitFor(`document.querySelector('[data-anim-status]')?.dataset.animStatus === 'ok' && __studio.comp().anim?.data?.to === '2025-06-03'`, 120000).catch(() => {});
    await b.sleep(800);
    const LG = await b.eval(`__studio.video.duration`);
    const cov = await words('Data note', LG - 5.6);
    ok(`days not yet in the archive are named, not counted as no lightning: "${cov}"`, /missing|not in the archive|not counted/i.test(cov || ''), cov);
    await setDate('To', '2025-05-21');
    await b.waitFor(`document.querySelector('[data-anim-status]')?.dataset.animStatus === 'ok' && __studio.comp().anim?.data?.to === '2025-05-21'`, 120000).catch(() => {});
    await b.sleep(500);

    // ---------- A day at a time (the daily rollup): the same flashes as hourly.
    await click('[data-anim-panel] button', 'Daily');
    await b.waitFor(`document.querySelector('[data-anim-status]')?.dataset.animStatus === 'ok' && __studio.comp().anim?.data?.step === 1440 && __studio.video?.parts?.replay?.spec?.data?.step === 1440`, 120000).catch(() => {});
    await b.sleep(600);
    const LD = await b.eval(`__studio.video.duration`);
    const endDaily = Number(String(await words('Count', LD - 5.6)).replace(/,/g, ''));
    ok(`a day at a time ends on the same count as hourly (${endDaily.toLocaleString('en-US')} = ${end.toLocaleString('en-US')})`, endDaily === end, String(endDaily));
    // More than 62 days: a day at a time, the shorter steps off.
    await click('[data-anim-panel] button', 'Hourly');
    await b.waitFor(`__studio.comp().anim?.data?.step === 60 && document.querySelector('[data-anim-status]')?.dataset.animStatus === 'ok'`, 120000).catch(() => {});
    await setDate('From', '2025-03-01');
    await b.waitFor(`__studio.comp().anim?.data?.from === '2025-03-01' && ['ok','error'].includes(document.querySelector('[data-anim-status]')?.dataset.animStatus)`, 120000).catch(() => {});
    await b.sleep(600);
    const long = await b.eval(`({ step: __studio.comp().anim?.data?.step, status: document.querySelector('[data-anim-status]')?.dataset.animStatus, hourlyOff: [...document.querySelectorAll('[data-anim-panel] button')].find((x) => x.textContent.trim() === 'Hourly')?.disabled })`);
    ok(`82 days of lightning go a day at a time, hourly is off (${JSON.stringify(long)})`, long.step === 1440 && long.status === 'ok' && long.hourlyOff === true);
    const longNote = await words('Data note', (await b.eval(`__studio.video.duration`)) - 5.6);
    ok(`the days not in the archive are named, not counted: "${longNote}"`, /missing|not counted/i.test(longNote || ''), longNote);
    await setDate('From', '2025-05-15');
    await b.waitFor(`__studio.comp().anim?.data?.from === '2025-05-15' && document.querySelector('[data-anim-status]')?.dataset.animStatus === 'ok'`, 120000).catch(() => {});
    await click('[data-anim-panel] button', 'Hourly');
    await b.waitFor(`__studio.comp().anim?.data?.step === 60 && document.querySelector('[data-anim-status]')?.dataset.animStatus === 'ok'`, 120000).catch(() => {});
    await b.sleep(500);

    // ---------- A look change is one undo step.
    const before = await b.eval(`__studio.comp().animTemplate?.preset`);
    await click('[data-anim-panel] button', 'Neon density');
    await b.sleep(600);
    const mid = await b.eval(`__studio.comp().animTemplate?.preset`);
    await b.eval(`__studio.undo()`);
    await b.sleep(600);
    const after = await b.eval(`__studio.comp().animTemplate?.preset`);
    ok(`a new look is one undo step (${before} > ${mid} > ${after})`, mid === 'neon' && after === before, `${before}/${mid}/${after}`);

    // ---------- A short MP4 through Studio's own encoder.
    if (!ffmpeg) skipped('video file checks', 'ffmpeg not on PATH');
    else {
      await setNum('Main part', 6);
      await setNum('Opening', 1);
      await setNum('Closing', 2);
      await b.sleep(900);
      const dur = await b.eval(`__studio.video.duration`);
      rmSync(DL, { recursive: true, force: true });
      mkdirSync(DL, { recursive: true });
      await b.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: process.platform === 'win32' ? DL.replace(/\//g, '\\') : DL });
      const t0 = Date.now();
      const clicked = await click('button', 'Save video');
      let file = null;
      for (let i = 0; i < 1200 && !file; i++) {
        await b.sleep(500);
        file = readdirSync(DL).find((f) => /\.mp4$/.test(f));
      }
      const secs = (Date.now() - t0) / 1000;
      ok(`a ${dur} s video is saved (${file}, in ${secs.toFixed(0)} s)`, clicked && !!file, `clicked ${clicked}`);
      if (file) {
        await b.sleep(1500);
        const path = `${DL}/${file}`;
        const pr = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-count_frames', '-show_entries', 'stream=width,height,nb_read_frames,r_frame_rate:format=duration', '-of', 'json', path]).toString());
        const st = pr.streams[0];
        const want = Math.round(dur * 30);
        ok(`every frame is there (${st.nb_read_frames} of ${want}, ${st.width} x ${st.height}, ${st.r_frame_rate} fps, ${(statSync(path).size / 1e6).toFixed(1)} MB)`, Math.abs(st.nb_read_frames - want) <= 2 && st.width === 1920 && st.height === 1080, JSON.stringify(st));
        const W = 480;
        const H = 270;
        for (const t of [0.4, dur * 0.5, dur - 0.4]) {
          const fr = execFileSync('ffmpeg', ['-v', 'error', '-ss', String(t), '-i', path, '-frames:v', '1', '-vf', `scale=${W}:${H}:flags=area`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 1 << 26 });
          await b.eval(`__studio.seek(${t})`);
          await b.eval(`__studio.drawAt(${t})`);
          await b.sleep(400);
          await b.eval(`__studio.drawAt(${t})`);
          const png = Buffer.from((await b.eval(`document.querySelector('[aria-label="Preview"] canvas').toDataURL('image/png')`)).split(',')[1], 'base64');
          const pv = execFileSync('ffmpeg', ['-v', 'error', '-i', '-', '-vf', `scale=${W}:${H}:flags=area`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { input: png, maxBuffer: 1 << 26 });
          let d = 0;
          for (let i = 0; i < fr.length; i += 3) d += (Math.abs(fr[i] - pv[i]) + Math.abs(fr[i + 1] - pv[i + 1]) + Math.abs(fr[i + 2] - pv[i + 2])) / 3;
          d = (d / (W * H) / 255) * 100;
          ok(`the file's frame matches the preview at ${t.toFixed(1)} s (${d.toFixed(2)}% average difference)`, d < 3, String(d));
        }
      }
    }
  }

  // ---------- A month of lightning (the daily rollup; May 2025 as far as the local archive has it).
  if (!haveLightning) skipped('month of lightning', 'no local lightning archive');
  else {
    ms = await open('animLightningMonth');
    ok(`a month of lightning opens a day at a time (${ms} ms)`, (await status()) === 'ok' && (await b.eval(`__studio.comp().anim?.data?.step`)) === 1440, await status());
    const held = Array.from({ length: 31 }, (_, i) => `lightning/glm/v1/days/2025/05/2025-05-${String(i + 1).padStart(2, '0')}.json`).filter(archived).length;
    const LM = await b.eval(`__studio.video.duration`);
    const note = (await words('Data note', LM - 5.6)) || '';
    ok(`${held} of 31 May days are archived here; the note says so: "${note}"`, held === 31 ? !/missing/i.test(note) : /missing|not counted/i.test(note), note);
    const n = Number(String(await words('Count', LM - 5.6)).replace(/,/g, ''));
    ok(`the month's count is at least the week's (${n.toLocaleString('en-US')})`, n >= 2655603, String(n));
  }

  // ---------- Hail swaths (Hail Spectrum's MESH, derived locally, read-only).
  if (!haveMesh) skipped('hail swath checks', 'no local MESH archive: node scripts/animation/mesh-derive.mjs --start 2025-05-15 --end 2025-05-21 --out archive');
  else {
    ms = await open('animHailSwaths');
    ok(`the hail-swath week opens (${ms} ms)`, (await status()) === 'ok', await status());
    const LH = await b.eval(`__studio.video.duration`);
    const area = await words('Count', LH - 5.6);
    ok(`the area is a union of grid cells, stated as "at least" (${area}; ${await words('Count words', LH - 5.6)})`, /km²/.test(area || '') && /at least/.test((await words('Count words', LH - 5.6)) || ''));
    ok('it is labeled radar-estimated', /RADAR-ESTIMATED/i.test((await words('Kicker', 3)) || ''));
  }

  // ---------- Shapes: each opens laid out for itself.
  for (const f of ['9x16', '4x5', '1x1']) {
    await open('animTornadoReveal', f);
    // (The composition keeps its base canvas; a shape draws its own variant's layout.)
    await b.sleep(500);
    const size = await b.eval(`(() => { const c = document.querySelector('[aria-label="Preview"] canvas'); return [c.width, c.height]; })()`);
    const want = { '9x16': 9 / 16, '4x5': 4 / 5, '1x1': 1 }[f];
    ok(`the reveal opens in ${f} (${size.join(' x ')}, its own layout)`, (await status()) === 'ok' && Math.abs(size[0] / size[1] - want) < 0.01 && !!(await b.eval(`__studio.comp().variants?.[${JSON.stringify(f)}] || __studio.comp().canvas.w / __studio.comp().canvas.h`)), JSON.stringify(size));
  }
  ok(`no uncaught errors (${errors.length})`, errors.length === 0, errors.slice(0, 3).join(' | '));
} catch (e) {
  fail++;
  console.log(`FAIL ${e.stack || e.message}`);
  await b.shot(`${OUT}/animation-error.png`).catch(() => {});
} finally {
  b.close();
  console.log(`\n${pass} passed, ${fail} failed${skip ? `, ${skip} skipped` : ''}`);
  process.exit(fail ? 1 : 0);
}
