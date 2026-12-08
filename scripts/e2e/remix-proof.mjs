// Remix, proved end to end (docs/studio-creative-engine-plan.md, R3), on three real projects:
// a warning post (an archived tornado warning on radar), an independent forecast and an Outbreak
// Replay (live archive: the IEM). Each: saved, then Remix -> three different compositions of the same
// weather -> one saved as a new project -> reopened -> exported. Checked:
//   - the original project (saved and on screen) is unchanged
//   - a locked element of yours stays exactly as it was
//   - timestamps (validity, clock, credits) read the same words
//   - map layers and geometry are the same; a map's view may differ (framed on its weather,
//     owner-approved 2026-12-08: the validator keeps the weather whole), but a saved copy keeps it exactly
//   - nothing from another project comes along
//   - the export matches the preview
// Separately: the Radar -> warning PNG path is timed without Remix ever opening.
// A contact sheet of every alternative is written to <scratch>/remix-proof-sheet.png.
// node scripts/e2e/remix-proof.mjs <scratch>   (dev server on 5199, or BASE; ffmpeg on PATH for the video)
import { launch } from './cdp.mjs';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { MAP_LOOK } from '../../src/studio/composition/remix/validate.js';

const OUT = process.argv[2] || 'tmp-e2e';
const BASE = process.env.BASE || 'http://127.0.0.1:5199';
const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null;
const DL = `${OUT}/downloads-remix`;
const profile = `${OUT}/profile-remix`;
rmSync(profile, { recursive: true, force: true });
mkdirSync(DL, { recursive: true });
let pass = 0;
let fail = 0;
const ok = (name, cond, detail = '') => {
  if (cond) pass++;
  else fail++;
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${cond || !detail ? '' : ` (${detail})`}`);
};
const b = await launch({ profile, port: 9471, width: 1500, height: 950 });
const J = JSON.stringify;
const clickText = (sel, text) => b.eval(`(() => { const x = [...document.querySelectorAll(${J(sel)})].find((e) => e.textContent.trim() === ${J(text)} || e.getAttribute('aria-label') === ${J(text)}); x?.click(); return !!x; })()`);
const discard = () => b.eval(`(() => { const x = [...document.querySelectorAll('[role=alertdialog] button')].find((e) => /^(Discard changes|Don't save|Discard)$/.test(e.textContent.trim())); x?.click(); return !!x; })()`);
const saveReady = (ms = 120000) => b.waitFor(`[...document.querySelectorAll('[data-export] button, button')].some((x) => /^Save (image|video)$/.test(x.textContent.trim()) && !x.disabled)`, ms);
// The preview's pixels at w x h (smoothed down), as an array.
const previewPx = (w, h) => b.eval(`(() => { const c = document.querySelector('[aria-label="Preview"] canvas'); const o = document.createElement('canvas'); o.width = ${w}; o.height = ${h}; const g = o.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(c, 0, 0, ${w}, ${h}); return [...g.getImageData(0, 0, ${w}, ${h}).data]; })()`);
const previewUrl = () => b.eval(`(() => { const c = document.querySelector('[aria-label="Preview"] canvas'); const o = document.createElement('canvas'); o.width = 360; o.height = Math.round(c.height / c.width * 360); o.getContext('2d').drawImage(c, 0, 0, o.width, o.height); return o.toDataURL('image/jpeg', 0.85); })()`);
const diffPct = (a, z, stride = 4) => {
  let d = 0;
  for (let i = 0; i < a.length; i += stride) d += (Math.abs(a[i] - z[i]) + Math.abs(a[i + 1] - z[i + 1]) + Math.abs(a[i + 2] - z[i + 2])) / 3;
  return (d / (a.length / stride) / 255) * 100;
};
const sheet = []; // [{ label, url }]
// Where two sets of words part (for the failure message).
const where = (a, z) => {
  const x = J(a), y = J(z);
  let i = 0;
  while (i < x.length && x[i] === y[i]) i++;
  return `from char ${i}: "${x.slice(Math.max(0, i - 40), i + 120)}" vs "${y.slice(Math.max(0, i - 40), i + 120)}"`;
};

// What must survive any remix: every element's data, words, bindings and map layers; ids of
// the original's elements (decor aside, and the issue time a library design shows apart: the
// same bound times); the timestamps' words as drawn. A map's look (MAP_LOOK: basemap, places,
// area opacity...) is a design's to set, as Remix's validator allows; its layers and data are not.
// withViews: the maps' views too (a saved copy against the alternative it was saved from).
const facts = (doc, withViews = false) => {
  const keep = (e) => !e.decor && !e.libraryPart;
  const els = doc.elements.filter(keep);
  return {
    ids: els.map((e) => e.id).sort(),
    data: Object.fromEntries(els.map((e) => [e.id, J({ type: e.type, text: e.text ?? null, source: e.source ?? null, bind: e.bind ?? null, view: e.view ?? null, asset: e.asset ?? null, dataColor: e.dataColor ?? null })])),
    views: withViews ? { main: J(els.filter((e) => e.type === 'map').map((e) => e.map?.view)), ...Object.fromEntries(Object.entries(doc.variants || {}).map(([f, v]) => [f, J(v.views || {})])) } : {},
    maps: J(els.filter((e) => e.type === 'map').map((e) => Object.fromEntries(Object.entries(e.map || {}).filter(([k]) => k !== 'view' && (withViews || !MAP_LOOK.includes(k)))))),
    keys: J(Object.fromEntries(['replay', 'replayTemplate', 'forecast', 'stats', 'kind'].map((k) => [k, doc[k] ?? null]))),
  };
};
const sameFacts = (a, z) => {
  const bad = [];
  if (J(a.ids) !== J(z.ids)) bad.push(`ids ${a.ids.length} -> ${z.ids.length}: +${z.ids.filter((i) => !a.ids.includes(i))} -${a.ids.filter((i) => !z.ids.includes(i))}`);
  for (const id of a.ids) if (a.data[id] !== z.data[id]) bad.push(`data of ${id}`);
  for (const f of Object.keys(a.views)) if (a.views[f] !== z.views[f]) bad.push(`map views in ${f}`);
  if (a.maps !== z.maps) bad.push('map layers or settings');
  if (a.keys !== z.keys) bad.push('data settings');
  return bad;
};
// The words timestamps and credits read, drawn at time t.
// The preview at moment t, and kept there: the timeline itself moves to t (Studio's own redraws,
// as imagery arrives, paint the timeline's moment), then it's drawn until the imagery has settled.
const settle = async (t, video) => {
  if (video) await b.eval(`__studio.seek(${t})`);
  for (let i = 0; i < (video ? 6 : 1); i++) {
    await b.eval(`__studio.drawAt(${t})`);
    await b.sleep(video ? 500 : 200);
  }
};
// base: the piece Remix starts from (a template's own picture as parts), else what's shown.
const stampWords = async (t, base = false) => {
  // (A radar scan still arriving reads "(loading)": read again once it's here, up to 30 s.)
  for (let i = 0; ; i++) {
    const s = await stampsNow(t, base);
    if (!JSON.stringify(s).includes('(loading)') || i >= 60) return s;
    await b.sleep(500);
  }
};
const stampsNow = (t, base) =>
  b.eval(`(() => { __studio.drawAt(${t}); const c = ${base} ? __studio.remixBaseDoc() : __studio.remixDoc() || __studio.comp(); const out = {}; for (const e of c.elements) { const role = e.type === 'validity' || e.type === 'credit' || e.source?.replay === 'clock' || e.source?.replay === 'scan' || e.source?.template === 'validity' || e.source?.forecast === 'times'; if (role) { const k = e.type + '|' + (e.source?.template ?? e.source?.forecast ?? e.source?.replay ?? (e.source?.data ? 'data' : '')); (out[k] = out[k] || []).push(__studio.creditWords(e.id, c) ?? e.text ?? ''); } } return Object.fromEntries(Object.entries(out).sort()); })()`).then(normStamps);
// The words as a viewer reads them: times split over two elements (a library design shows the issue
// time apart) read as the same parts; a credit's sources follow what the map draws (a design's
// basemap and places: Studio writes them), so they're checked apart (sourcesOk) and the rest kept.
const SOURCE = /^(Imagery|Places|Basemap|Map data|Radar|Satellite|County lines|Counties)[^:]*:/i;
function normStamps(raw) {
  const out = {};
  for (const [k, list] of Object.entries(raw)) {
    if (k.startsWith('validity|')) out[k] = [...new Set(list.flatMap((w) => w.split(' · ').map((x) => x.trim()).filter(Boolean)))].sort();
    else if (k.startsWith('credit|')) out[k] = list.map((w) => w.split(/(?<=\.)\s+/).filter((x) => !SOURCE.test(x)).join(' '));
    else out[k] = list;
  }
  out.sources = Object.entries(raw).filter(([k]) => k.startsWith('credit|')).flatMap(([, l]) => l).join(' ');
  return out;
}
// A credit names what's drawn: the places (US Census) when a map or legend lists them.
const sourcesOk = (doc, words) => {
  const places = doc.elements.some((e) => !e.hidden && ((e.type === 'map' && e.map?.places === 'forecast') || (e.type === 'legend' && (e.style?.places || 0) > 0)));
  return places === /Places: US Census Bureau/.test(words);
};

async function prove({ name, load, t = 0, video = false, geo = false }) {
  console.log(`\n== ${name}`);
  await load();
  await saveReady();
  await b.sleep(3000);
  // A locked edit of yours: a note placed and locked before Remix.
  const noteId = await b.eval(`import('/src/studio/composition/document.js').then((m) => { const el = m.newElement('text', { text: 'LOCKED NOTE ${name.toUpperCase().slice(0, 12)}', box: { x: 40, y: 40, w: 320, h: 60 }, style: { size: 30, color: '#ff00ff' } }); __studio.markUser(); __studio.compEditor.actions.add([el]); __studio.compEditor.actions.select([el.id]); __studio.compEditor.actions.lock(true); __studio.compEditor.actions.select([]); return el.id; })`);
  await b.sleep(500);
  const noteEl = await b.eval(`__studio.comp().elements.find((e) => e.id === ${J(noteId)})`);
  ok(`${name}: a locked note of yours is on the piece`, !!noteEl?.locked, J(noteEl).slice(0, 160));
  // Saved as a project (the original).
  await clickText('button', 'Save project');
  await b.waitFor(`import('/src/studio/projects.js').then((m) => m.listProjects()).then((l) => l.length > 0)`, 20000).catch(() => {});
  await b.sleep(1500);
  const origRec = await b.eval(`import('/src/studio/projects.js').then((m) => m.listProjects()).then((l) => l.sort((x, y) => (y.updated || 0) - (x.updated || 0))[0]).then((p) => p && import('/src/studio/projects.js').then((m) => m.getProject(p.id)))`);
  ok(`${name}: the original is saved as a project ("${origRec?.name}")`, !!origRec?.state);
  const onScreen0 = J(await b.eval(`__studio.comp()`));
  const fxGeo = () => b.eval(`(() => { const d = window.__fx?.getDoc(); return d ? JSON.stringify({ features: d.features, times: d.times, categories: d.categories, view: d.view }) : null; })()`);
  const geo0 = geo ? await fxGeo() : null;
  await settle(t, video);
  await b.sleep(800);
  const stamps0 = await stampWords(t, true);
  // The note as drawn in this shape (a template keeps your layers on its own base canvas: drawn mapped).
  const noteShown = await b.eval(`import('/src/studio/composition/document.js').then((m) => { const base = __studio.remixBaseDoc(); const el = __studio.comp().elements.find((e) => e.id === ${J(noteId)}); return { ...el, box: m.boxIn(__studio.comp(), el, base.canvas.format) }; })`);
  console.log(`  stamps: ${J(stamps0).slice(0, 400)}`);
  ok(`${name}: the timestamps and credits are read (${Object.values(stamps0).filter(Boolean).length} of them)`, Object.values(stamps0).filter(Boolean).length >= 1, J(stamps0));
  sheet.push({ label: `${name}: original`, url: await previewUrl() });

  // ---------- Remix: transform, so the three are far apart.
  await b.eval(`document.querySelector('[data-remix-open]').click()`);
  await b.waitFor(`!!document.querySelector('[data-remix-go]')`, 20000);
  await b.eval(`(() => { const x = [...document.querySelectorAll('[data-remix] [role=radio]')].find((e) => e.textContent.trim() === 'Transform'); x?.click(); return !!x; })()`);
  await b.sleep(200);
  await b.eval(`document.querySelector('[data-remix-go]').click()`);
  await b.waitFor(`document.querySelectorAll('[data-remix-option]').length >= 3`, 90000).catch(async (err) => {
    // What the quality gate held back, and the panel's note (why there are fewer than three).
    console.log(`  held back: ${J(await b.eval(`(window.__remixHeld || []).map((h) => h.key + ' :: ' + h.problems.map((p) => p.check + ': ' + p.message).join(' | '))`), null, 1)}`);
    console.log(`  note: ${await b.eval(`document.querySelector('[data-remix] [role=status]')?.textContent || ''`)}`);
    throw err;
  });
  await b.sleep(2500);
  const nOpts = await b.eval(`document.querySelectorAll('[data-remix-option]').length`);
  const picks = [];
  for (let i = 0; i < 3; i++) {
    await b.eval(`document.querySelectorAll('[data-remix-option]')[${i}].click()`);
    await b.sleep(video ? 3000 : 2000);
    const doc = await b.eval(`__studio.remixDoc()`);
    await settle(t, video);
    await b.sleep(400);
    picks.push({ doc, stamps: await stampWords(t), url: await previewUrl(), px: await previewPx(240, Math.round((240 * doc.canvas.h) / doc.canvas.w)) });
    sheet.push({ label: `${name}: ${doc.remix?.library ? `design ${doc.remix.library}` : `${doc.remix?.recipe} / ${doc.remix?.family}`}`, url: picks[i].url });
  }
  ok(`${name}: Remix offers ${nOpts} alternatives`, nOpts >= 3);
  // (A piece with approved designs gets three of those; any other, three recipes in three looks.)
  const shapes = picks.map((p) => p.doc.remix?.library || `${p.doc.remix?.recipe}/${p.doc.remix?.family}`);
  const lib = picks.every((p) => p.doc.remix?.library);
  ok(`${name}: three different compositions (${shapes.join(', ')})`, lib ? new Set(shapes).size === 3 : new Set(picks.map((p) => p.doc.remix?.recipe)).size === 3 && new Set(picks.map((p) => p.doc.remix?.family)).size === 3);
  // Different on screen too, not only in name.
  const pd = [diffPct(picks[0].px, picks[1].px), diffPct(picks[1].px, picks[2].px), diffPct(picks[0].px, picks[2].px)];
  ok(`${name}: they look different (${pd.map((d) => d.toFixed(1)).join('%, ')}% apart)`, pd.every((d) => d > 4), pd.join());
  const f0 = facts(picks[0].doc);
  for (const [i, p] of picks.entries()) {
    const bad = sameFacts(f0, facts(p.doc));
    ok(`${name} #${i + 1}: the same weather data, words, bindings and map views as the others`, !bad.length, bad.slice(0, 4).join('; '));
    const n = p.doc.elements.find((e) => e.id === noteId);
    ok(`${name} #${i + 1}: your locked note is exactly as it was, where it was`, !!n && J(n) === J(noteShown), n ? J(n).slice(0, 160) : 'missing');
    const { sources: s1, ...st1 } = p.stamps;
    const { sources: s0, ...st0 } = stamps0;
    ok(`${name} #${i + 1}: the timestamps and credits read the same`, J(st1) === J(st0), where(st1, st0));
    ok(`${name} #${i + 1}: the credit names what is drawn`, sourcesOk(p.doc, s1) && (p.doc.remix?.library || s1 === s0), s1);
    // (A library design's issue time reads the piece's own times: the same binding as its valid times.)
    const own = (e) => e.libraryPart === 'issued' && p.doc.elements.some((v) => v.type === 'validity' && !v.libraryPart && J(v.source) === J(e.source));
    const foreign = p.doc.elements.filter((e) => !e.decor && !own(e) && !JSON.parse(onScreen0).elements.some((o) => o.id === e.id) && !f0.ids.includes(e.id));
    const decorOk = p.doc.elements.filter((e) => e.decor).every((e) => (p.doc.remix.library ? e.decor === true : e.decor.startsWith(`${p.doc.remix.recipe}:`)));
    ok(`${name} #${i + 1}: nothing from elsewhere (only its own elements and the design's decor)`, !foreign.length && decorOk, foreign.map((e) => e.name || e.type).join());
  }
  ok(`${name}: the piece on screen is unchanged while alternatives are shown`, J(await b.eval(`__studio.comp()`)) === onScreen0);

  // ---------- The third: saved as a new project, reopened, exported.
  const chosen = picks[2];
  await b.eval(`document.querySelectorAll('[data-remix-option]')[2].click()`);
  await b.sleep(1500);
  await clickText('[data-remix-actions] button', 'Save as a new project');
  await b.waitFor(`[...document.querySelectorAll('[data-remix-actions] button')].some((x) => x.textContent.trim() === 'Open the copy')`, 20000);
  const all = await b.eval(`import('/src/studio/projects.js').then((m) => m.listProjects())`);
  const copyIdx = all.find((p) => /\(remix: /.test(p.name) && p.id !== origRec.id && !sheet.some((s) => s.copy === p.id));
  ok(`${name}: saved as a new project ("${copyIdx?.name}")`, !!copyIdx);
  const origAfter = await b.eval(`import('/src/studio/projects.js').then((m) => m.getProject(${J(origRec.id)}))`);
  ok(`${name}: the original project is unchanged in storage`, J(origAfter.state) === J(origRec.state) && origAfter.rev === origRec.rev);
  await clickText('[data-remix-actions] button', 'Open the copy');
  await b.sleep(1000);
  await discard();
  await b.waitFor(`!document.querySelector('[data-remix]')`, 10000).catch(() => {});
  await saveReady();
  await b.sleep(video ? 6000 : 3500);
  const reopened = await b.eval(`__studio.comp()`);
  const bad = sameFacts(facts(chosen.doc, true), facts(reopened, true));
  ok(`${name}: the copy reopens with the alternative's data`, !bad.length, bad.slice(0, 4).join('; '));
  ok(`${name}: and its layout (${chosen.doc.remix?.recipe})`, reopened.remix?.recipe === chosen.doc.remix?.recipe && J(reopened.elements.map((e) => [e.id, e.box])) === J(chosen.doc.elements.map((e) => [e.id, e.box])));
  await settle(t, video);
  await b.sleep(400);
  const W = 240;
  const H = Math.round((W * chosen.doc.canvas.h) / chosen.doc.canvas.w);
  const reopenedPx = await previewPx(W, H);
  const rd = diffPct(reopenedPx, chosen.px);
  ok(`${name}: reopened, it looks as it did in Remix (${rd.toFixed(2)}% apart)`, rd < 3, String(rd));
  const stampsR = await stampWords(t);
  ok(`${name}: the reopened copy's timestamps read the same`, J(stampsR) === J(picks[2].stamps), where(stampsR, picks[2].stamps));
  if (geo) ok(`${name}: the reopened copy's forecast areas, categories, times and map extent are the same`, (await fxGeo()) === geo0 && !!geo0);

  // Export.
  if (!video) {
    const n0 = await b.eval(`window.__blobs.length`);
    await clickText('[data-export] button', 'Save image');
    await b.waitFor(`window.__blobs.length > ${n0}`, 90000);
    await b.sleep(400);
    await settle(t, video);
    await b.sleep(300);
    // Compared pixel for pixel at the export's own size, in the page. Comparing downscaled copies
    // measured Chrome's resampler instead: the GPU-backed preview canvas and the decoded PNG take
    // different high-quality downscale paths, which read 3% apart on identical pixels (2026-12-08).
    const ex = await b.eval(`(async () => {
      const bm = await createImageBitmap(window.__blobs[window.__blobs.length - 1]);
      const pv = document.querySelector('[aria-label="Preview"] canvas');
      const w = bm.width, h = bm.height;
      const read = (src) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(src, 0, 0, w, h); return g.getImageData(0, 0, w, h).data; };
      const a = read(bm), z = read(pv);
      let d = 0, n = 0;
      for (let i = 0; i < a.length; i += 16) { d += (Math.abs(a[i] - z[i]) + Math.abs(a[i + 1] - z[i + 1]) + Math.abs(a[i + 2] - z[i + 2])) / 3; n++; }
      return { w, h, pw: pv.width, ph: pv.height, d: (d / n / 255) * 100 };
    })()`);
    const d = ex.d;
    ok(`${name}: the PNG (${ex.w} x ${ex.h}) matches the preview (${d.toFixed(2)}% apart)`, d < 2.5, `${d} (preview ${ex.pw} x ${ex.ph})`);
    const url = await b.eval(`new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(window.__blobs[window.__blobs.length - 1]); })`);
    writeFileSync(`${OUT}/remix-proof-${name.replace(/\W+/g, '-')}.png`, Buffer.from(url.split(',')[1], 'base64'));
  } else {
    let ffmpeg = true;
    try {
      execFileSync('ffprobe', ['-version']);
    } catch {
      ffmpeg = false;
    }
    if (!ffmpeg) console.log('(ffmpeg not on this machine: the video export check is skipped)');
    else {
      rmSync(DL, { recursive: true, force: true });
      mkdirSync(DL, { recursive: true });
      await b.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: process.platform === 'win32' ? DL.replace(/\//g, '\\') : DL });
      const t0 = Date.now();
      await clickText('button', 'Save video');
      let file = null;
      for (let i = 0; i < 1500 && !file; i++) {
        await b.sleep(500);
        file = readdirSync(DL).find((f) => /\.mp4$/.test(f));
      }
      ok(`${name}: the video is saved (${file}, ${((Date.now() - t0) / 1000).toFixed(0)} s)`, !!file);
      if (file) {
        await b.sleep(1500);
        const vh = Math.round((480 * reopened.canvas.h) / reopened.canvas.w / 2) * 2;
        const fr = execFileSync('ffmpeg', ['-v', 'error', '-ss', String(t), '-i', `${DL}/${file}`, '-frames:v', '1', '-vf', `scale=480:${vh}:flags=area`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 1 << 26 });
        await b.eval(`__studio.seek(${t})`);
        for (let i = 0; i < 8; i++) {
          await b.eval(`__studio.drawAt(${t})`);
          await b.sleep(500);
        }
        const pv = await previewPx(480, vh);
        let d = 0;
        for (let i = 0, j = 0; i < fr.length; i += 3, j += 4) d += (Math.abs(fr[i] - pv[j]) + Math.abs(fr[i + 1] - pv[j + 1]) + Math.abs(fr[i + 2] - pv[j + 2])) / 3;
        d = (d / (480 * vh) / 255) * 100;
        ok(`${name}: the video's frame at ${t} s matches the preview (${d.toFixed(2)}% apart)`, d < 3, String(d));
        if (d >= 3) execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `480x${vh}`, '-i', '-', `${OUT}/remix-proof-video-frame.png`], { input: fr });
      }
    }
  }
  // Back to the original: exactly as it was saved.
  await clickText('button', 'Projects');
  await b.waitFor(`!!document.querySelector(${J(`[aria-label="Open ${origRec.name}"]`)})`, 20000);
  await b.eval(`document.querySelector(${J(`[aria-label="Open ${origRec.name}"]`)}).click()`);
  await b.sleep(800);
  await discard();
  await saveReady();
  await b.sleep(2500);
  const back = await b.eval(`__studio.comp()`);
  ok(`${name}: the original reopens as it was (no remix in it, the note where it was)`, !back.remix && J(back.elements.find((e) => e.id === noteId)) === J(noteEl));
  if (geo) ok(`${name}: and its forecast areas and times`, (await fxGeo()) === geo0);
}

try {
  await b.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: process.platform === 'win32' ? DL.replace(/\//g, '\\') : DL });
  await b.goto(`${BASE}/studio`);
  await b.waitFor(`!!window.__studio?.recipe && !!window.__studio?.compEditor`, 30000);
  await b.eval(`(() => { const t = HTMLCanvasElement.prototype.toBlob; window.__blobs = []; HTMLCanvasElement.prototype.toBlob = function (cb, ...a) { return t.call(this, (bl) => { if (bl && this.closest?.('[aria-label="Preview"]')) window.__blobs.push(bl); cb(bl); }, ...a); }; return 1; })()`);

  // ---------- 1. A warning post: a tornado warning on radar (May 6, 2024, archived).
  if (!ONLY || ONLY.includes('warning'))
    await prove({
      name: 'Warning post',
      load: async () => {
        await b.eval(`__studio.recipe({ template: 'bRadar', format: '4x5', data: { radarSrc: 'past', radarDate: '2024-05-06', radarPanes: 'ref', radarProd: 'ref' } })`);
        await b.sleep(800);
        await discard();
        // (The IEM can be slow: Refresh, as a person would, up to three times.)
        for (let i = 0; ; i++) {
          await b.waitFor(`!!window.__studio.video?.draw || !!window.__studio.video?.error`, 120000);
          if (await b.eval(`!!window.__studio.video?.draw`)) break;
          console.log(`  (the archive: ${await b.eval('window.__studio.video?.error')}; Refresh)`);
          if (i >= 3) throw new Error('the radar archive did not answer');
          await clickText('button', 'Refresh');
          await b.sleep(1500);
        }
      },
    });

  // ---------- 2. An independent forecast: a severe outlook with two areas and its times.
  if (!ONLY || ONLY.includes('forecast'))
    await prove({
      name: 'Independent forecast',
      geo: true,
      load: async () => {
        await b.eval(`__studio.recipe({ template: 'fSevere', format: '4x5' })`).catch(() => {});
        await b.sleep(800);
        await discard();
        if (!(await b.eval(`!!window.__fx?.getDoc()`))) {
          await clickText('[role=tab]', 'Custom forecasts');
          await b.waitFor(`!!window.__fx?.getDoc()`, 30000);
          await clickText('nav button', 'Severe weather outlook');
        }
        await b.waitFor(`__fx.getDoc()?.kind === 'fSevere'`, 30000);
        await b.eval(`(() => { const M = __fx.lib; const d = __fx.getDoc(); const ring = (w, s, e, n) => [[w, s], [e, s], [e, n], [w, n], [w, s]]; __fx.setDoc({ ...d, view: { w: -104, e: -86, s: 30, n: 44 }, features: [M.newFeature('zone', { type: 'Polygon', coordinates: [ring(-100, 33, -92, 40)] }, { category: d.categories[1].id }), M.newFeature('zone', { type: 'Polygon', coordinates: [ring(-98, 34.5, -94, 38)] }, { category: d.categories[3].id })] }); })()`);
        await clickText('button', 'Issued now');
        await b.sleep(150);
        await clickText('button', 'Valid from issue time');
        await b.sleep(150);
        await clickText('button', '24 hours');
        await b.sleep(600);
      },
    });

  // ---------- 3. An Outbreak Replay (December 5, 2026, the IEM archive): a 10 s replay.
  if (!ONLY || ONLY.includes('replay'))
    await prove({
      name: 'Outbreak Replay',
      video: true,
      t: 6.5,
      load: async () => {
        await b.eval(`__studio.recipe({ template: 'outbreakReplay', format: '16x9' })`);
        await b.sleep(800);
        await discard();
        await b.waitFor(`!!document.querySelector('[data-replay-found]')`, 180000);
        await b.eval(`(() => { const r = document.querySelector('input[aria-label="Replay length (seconds)"]'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(r, '10'); r.dispatchEvent(new Event('input', { bubbles: true })); r.dispatchEvent(new Event('change', { bubbles: true })); })()`);
        await b.sleep(500);
        await clickText('button', 'Opening');
        await clickText('button', 'Closing');
        await b.sleep(900);
      },
    });

  // ---------- The contact sheet (every alternative, labeled).
  const out = await b.eval(`(async () => {
    const items = ${J(sheet.map((s) => ({ label: s.label, url: s.url })))};
    const cols = 4, cw = 360, ch = 470;
    const c = document.createElement('canvas'); c.width = cols * cw; c.height = Math.ceil(items.length / cols) * ch;
    const g = c.getContext('2d'); g.fillStyle = '#0b0f17'; g.fillRect(0, 0, c.width, c.height);
    for (const [i, it] of items.entries()) {
      const img = new Image(); img.src = it.url; await img.decode();
      const x = (i % cols) * cw, y = Math.floor(i / cols) * ch;
      const s = Math.min((cw - 16) / img.width, (ch - 40) / img.height);
      g.drawImage(img, x + 8, y + 8, img.width * s, img.height * s);
      g.fillStyle = '#e2e8f0'; g.font = '600 14px system-ui'; g.fillText(it.label, x + 8, y + ch - 14);
    }
    return c.toDataURL('image/png');
  })()`);
  writeFileSync(`${OUT}/remix-proof-sheet.png`, Buffer.from(out.split(',')[1], 'base64'));
  console.log(`contact sheet: ${OUT}/remix-proof-sheet.png`);
  ok('no page errors', b.errors.filter((e) => !String(e).includes('OneSignal')).length === 0, b.errors.slice(0, 3).join(' | '));
} catch (e) {
  ok(`ran without crashing: ${e.message}`, false);
  await b.shot(`${OUT}/remix-proof-error.png`).catch(() => {});
} finally {
  await b.close();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
