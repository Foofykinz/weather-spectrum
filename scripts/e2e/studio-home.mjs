// The creative experience (docs/studio-creative-experience-plan.md): the home screen, links that
// skip it, starting points (recipes), the hands-on intro, the learning center, the mode bar.
// node scripts/e2e/studio-home.mjs <scratch>   (dev server on 5199, or BASE)
import { launch } from './cdp.mjs';
import { mkdirSync, rmSync } from 'node:fs';

const OUT = process.argv[2] || 'tmp-e2e';
const BASE = process.env.BASE || 'http://127.0.0.1:5199';
mkdirSync(OUT, { recursive: true });
let pass = 0;
let fail = 0;
const ok = (name, cond, extra = '') => {
  if (cond) pass++;
  else fail++;
  console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${!cond && extra ? ` (${extra})` : ''}`);
};

const profile = `${OUT}/profile-studio-home`;
rmSync(profile, { recursive: true, force: true });
const b = await launch({ profile, port: 9431, home: true });
const crashes = () => b.errors.filter((e) => /TypeError|ReferenceError|SyntaxError|RangeError/.test(String(e)));
const has = (sel) => b.eval(`!!document.querySelector(${JSON.stringify(sel)})`);
const text = (t) => b.eval(`document.body.textContent.includes(${JSON.stringify(t)})`);
const clickText = (tag, t) => b.eval(`(() => { const x = [...document.querySelectorAll(${JSON.stringify(tag)})].find((e) => e.textContent.trim().includes(${JSON.stringify(t)}) && !e.disabled); if (!x) return false; x.click(); return true; })()`);
try {
  // Home on arrival.
  await b.goto(`${BASE}/studio`);
  await b.waitFor(`!!document.querySelector('[data-studio-home]')`, 20000).catch(() => {});
  ok('home: shown on arrival', await has('[data-studio-home]'));
  ok('home: the question and the promise', (await text('What will you create today?')) && (await text('Real weather data. Powerful creative tools. Your imagination.')));
  ok('home: breaking weather, official and your own forecasts kept apart', (await text('Breaking weather')) && (await text('Official forecasts')) && (await text('Your own forecast')));
  ok('home: path boxes start closed (title and purpose only)', (await b.eval(`document.querySelectorAll('[data-path] button[aria-expanded=false]').length`)) === 7 && /* six paths + Animation Corner (Dec 23) */ !(await text('Which months have the most tornadoes?')));
  await b.eval(`document.querySelector('[data-path="stats"] button[aria-expanded]').click()`);
  await b.sleep(150);
  ok('home: a box opens to its choices (questions the records can answer)', (await text('Which months have the most tornadoes?')) && (await b.eval(`document.querySelector('[data-path="stats"] button[aria-expanded]').getAttribute('aria-expanded')`)) === 'true');
  ok('home: no icons in the path boxes', (await b.eval(`document.querySelectorAll('[data-path] svg').length`)) === 0);
  ok('home: inspiration gallery with editable designs', (await b.eval(`document.querySelectorAll('[data-gallery]').length`)) >= 10);
  ok('home: no editor canvas behind it (nothing loads for a template)', !(await has('[aria-label="Preview"] canvas')));
  await b.shot(`${OUT}/home-desktop.png`);
  // Video examples: their own filter, and Watch plays the real file in the card.
  await b.eval(`[...document.querySelectorAll('[role=radio]')].find((x) => x.textContent.trim() === 'Videos').click()`);
  await b.sleep(200);
  const vids = await b.eval(`[...document.querySelectorAll('[data-gallery]')].map((x) => x.dataset.gallery)`);
  ok('gallery: a Videos filter with the video examples', vids.length === 3 && vids.includes('tracks-reel'), JSON.stringify(vids));
  await b.eval(`[...document.querySelectorAll('[data-gallery="top3-reel"] button')].find((x) => x.textContent.trim() === 'Watch').click()`);
  await b.waitFor(`(document.querySelector('[data-gallery-video]')?.readyState || 0) >= 2`, 15000).catch(() => {});
  const vv = await b.eval(`(() => { const v = document.querySelector('[data-gallery-video]'); return v ? { ready: v.readyState, dur: Math.round(v.duration), w: v.videoWidth, src: v.getAttribute('src') } : null; })()`);
  ok('gallery: Watch plays the example (a real MP4 made by Studio)', vv && vv.ready >= 2 && vv.dur > 20 && vv.w === 360, JSON.stringify(vv));
  await b.eval(`[...document.querySelectorAll('[role=radio]')].find((x) => x.textContent.trim() === 'Everything').click()`);
  await b.sleep(200);

  // A gallery design opens as a new, untitled piece with its style and shape.
  await b.eval(`document.querySelector('[data-gallery="months-cinematic"] button').click()`);
  await b.waitFor(`!!document.querySelector('[aria-label="Preview"] canvas') && window.__studio?.comp?.().statsTemplate?.id === 'sMonths'`, 30000).catch(() => {});
  const st = await b.eval(`(() => { const c = __studio.comp(); return { id: c.statsTemplate?.id, theme: c.statsTemplate?.theme, year: c.statsTemplate?.year }; })()`);
  ok('gallery: opens the design in the editor (sMonths, Dark cinematic, 2024)', st.id === 'sMonths' && st.theme === 'cinematic' && st.year === 2024, JSON.stringify(st));
  ok('gallery: untitled (no project written)', await text('Untitled'));
  ok('gallery: the shape it was made in (square... here 4:5)', await b.eval(`document.querySelector('[aria-label="Preview"] canvas').width === 1080 && document.querySelector('[aria-label="Preview"] canvas').height === 1350`));

  // Home from the editor: an overlay, and the editor's work stays.
  ok('editor: Home button', await has('button[aria-label="Studio home"]'));
  await b.eval(`document.querySelector('button[aria-label="Studio home"]').click()`);
  await b.waitFor(`!!document.querySelector('[data-studio-home][role=dialog]')`, 5000).catch(() => {});
  ok('editor: home opens over the editor', await has('[data-studio-home][role=dialog]'));
  await b.key('Escape');
  await b.sleep(200);
  ok('editor: Esc closes home, editor unchanged', !(await has('[data-studio-home]')) && (await b.eval(`__studio.comp().statsTemplate?.theme`)) === 'cinematic');

  // Learn: lessons, shortcuts, search.
  await b.eval(`document.querySelector('button[aria-label="Learn"]').click()`);
  await b.waitFor(`!!document.querySelector('[aria-label="Learn Studio"]')`, 5000).catch(() => {});
  ok('learn: opens with lessons and shortcuts', (await text('Make your first graphic')) && (await text('Keyboard shortcuts')));
  await b.eval(`(() => { const i = document.querySelector('[aria-label="Learn Studio"] input'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(i, 'group'); i.dispatchEvent(new Event('input', { bubbles: true })); return 1; })()`);
  await b.sleep(150);
  ok('learn: search finds the group shortcut', (await text('Ctrl+G / Ctrl+Shift+G')) && !(await text('Produce your first Reel')));

  // The intro, from Learn: a real sample, step by step.
  await clickText('button', 'Hands-on intro');
  await b.waitFor(`document.querySelector('[data-intro]')?.dataset.intro === 'possible'`, 20000).catch(() => {});
  ok('intro: starts with "Same weather. Endless possibilities."', await text('Same weather. Endless possibilities.'));
  await clickText('button', 'Try it yourself');
  await b.waitFor(`document.querySelector('[data-intro]')?.dataset.intro === 'style'`, 5000).catch(() => {});
  const before = await b.eval(`__studio.comp().statsTemplate?.theme`);
  await clickText('[data-intro] button', 'Clean minimalist');
  await b.waitFor(`document.querySelector('[data-intro]')?.dataset.intro === 'move'`, 6000).catch(() => {});
  ok('intro: a style change counts and moves on', (await b.eval(`document.querySelector('[data-intro]').dataset.intro`)) === 'move', before);
  await b.eval(`document.querySelector('[data-intro] button[aria-label="Move down the headline"]').click()`);
  await b.waitFor(`document.querySelector('[data-intro]')?.dataset.intro === 'add'`, 6000).catch(() => {});
  ok('intro: moving the headline (button alternative) counts', (await b.eval(`document.querySelector('[data-intro]').dataset.intro`)) === 'add');
  const n0 = await b.eval(`__studio.comp().elements.length`);
  await clickText('[data-intro] button', '+ Arrow');
  await b.waitFor(`document.querySelector('[data-intro]')?.dataset.intro === 'brand'`, 6000).catch(() => {});
  ok('intro: adding an element counts', (await b.eval(`__studio.comp().elements.length`)) > n0 && (await b.eval(`document.querySelector('[data-intro]').dataset.intro`)) === 'brand');
  const styleBefore = await b.eval(`localStorage.getItem('ws.studio.style')`);
  await clickText('[data-intro] button', 'Classic');
  await clickText('[data-intro] button', 'Next');
  await b.sleep(200);
  ok('intro: celebrates', await text('Look what you made.'));
  await clickText('[data-intro] button', 'Keep creating');
  await b.sleep(200);
  ok('intro: closes, your remembered text style is put back', !(await has('[data-intro]')) && (await b.eval(`localStorage.getItem('ws.studio.style')`)) === styleBefore, `${styleBefore}`);
  ok('intro: still untitled (nothing saved)', await text('Untitled'));

  // Links skip home.
  await b.goto(`${BASE}/studio?template=sHail&theme=editorial&format=1x1&year=2023`);
  await b.waitFor(`window.__studio?.comp?.().statsTemplate?.id === 'sHail'`, 30000).catch(() => {});
  const l = await b.eval(`(() => { const c = __studio.comp(); return { theme: c.statsTemplate?.theme, year: c.statsTemplate?.year, w: document.querySelector('[aria-label="Preview"] canvas').width, h: document.querySelector('[aria-label="Preview"] canvas').height, home: !!document.querySelector('[data-studio-home]') }; })()`);
  ok('link ?template=: skips home, opens with its style, year and shape', !l.home && l.theme === 'editorial' && l.year === 2023 && l.w === 1080 && l.h === 1080, JSON.stringify(l));
  await b.goto(`${BASE}/studio?warning=XXXX.TO.W.9999`);
  await b.waitFor(`!!document.querySelector('[data-quick-bar]')`, 30000).catch(() => {});
  await b.waitFor(`!/Loading the warning/.test(document.querySelector('[data-quick-bar]')?.innerText || 'Loading the warning')`, 30000).catch(() => {});
  ok('link ?warning=: skips home, quick bar shown', (await has('[data-quick-bar]')) && !(await has('[data-studio-home]')));
  const qb = await b.eval(`document.querySelector('[data-quick-bar]')?.innerText || ''`);
  ok('link ?warning= (ended or unknown): says so, nothing put in its place', /no longer in effect/.test(qb) || /No warnings with a drawn area/.test(await b.eval('document.body.innerText')), qb.slice(0, 120));

  // Skipping home: remembered.
  await b.goto(`${BASE}/studio`);
  await b.waitFor(`!!document.querySelector('[data-studio-home]')`, 20000).catch(() => {});
  await b.eval(`(() => { const x = [...document.querySelectorAll('label')].find((l) => l.textContent.includes('straight into the editor')); x.querySelector('input').click(); return 1; })()`);
  await b.goto(`${BASE}/studio`);
  await b.waitFor(`!!document.querySelector('[aria-label="Preview"] canvas')`, 20000).catch(() => {});
  ok('home: "straight into the editor" is remembered', !(await has('[data-studio-home]')) && (await has('[aria-label="Preview"] canvas')));

  // Mode bar: editing a map view says so, with a way out.
  await b.goto(`${BASE}/studio?template=sBlank&format=16x9`);
  await b.waitFor(`window.__studio?.comp?.().statsTemplate?.id === 'sBlank'`, 30000).catch(() => {});
  await b.eval(`(() => { const lib = [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === 'Elements'); lib?.click(); return 1; })()`);
  await b.sleep(300);
  await b.eval(`(() => { const x = [...document.querySelectorAll('aside button')].find((e) => e.textContent.includes('A map of the lower 48')); x?.click(); return !!x; })()`);
  await b.sleep(600);
  await clickText('button', 'Move the map');
  await b.sleep(300);
  ok('mode bar: "Editing map view" with Done', (await text('Editing map view')) && (await has('[data-mode-bar] button')));
  await b.eval(`[...document.querySelectorAll('[data-mode-bar] button')].find((x) => x.textContent.trim() === 'Done').click()`);
  await b.sleep(200);
  ok('mode bar: Done leaves the mode', !(await text('Editing map view')));

  // Video: the storyboard (each scene's picture, name and length; click to go there) and motion previews.
  await b.goto(`${BASE}/studio?template=onthisday&format=9x16`);
  await b.waitFor(`document.querySelectorAll('[data-storyboard] li').length > 1`, 60000).catch(() => {});
  await b.waitFor(`[...document.querySelectorAll('[data-storyboard] li')].every((li) => li.querySelector('img'))`, 30000).catch(() => {});
  const sb = await b.eval(`(() => { const lis = [...document.querySelectorAll('[data-storyboard] li')]; return { n: lis.length, pics: lis.filter((li) => li.querySelector('img')?.src.startsWith('data:image/jpeg')).length, scenes: __studio.timeline()?.items?.length }; })()`);
  ok('storyboard: one card per scene, each with a picture from the video', sb.n > 1 && sb.n === sb.scenes && sb.pics === sb.n, JSON.stringify(sb));
  const second = await b.eval(`__studio.timeline().items[1].start`);
  await b.eval(`document.querySelectorAll('[data-storyboard] li button')[1].click()`);
  await b.sleep(300);
  ok('storyboard: clicking a scene goes to it', Math.abs((await b.eval(`__studio.clock()`)) - second) < 0.2 && (await b.eval(`document.querySelectorAll('[data-storyboard] li button')[1].getAttribute('aria-current')`)) === 'true');
  await b.eval(`(() => { const t = [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === 'Elements'); t?.click(); return 1; })()`);
  await b.sleep(300);
  await b.eval(`(() => { const x = [...document.querySelectorAll('aside button')].find((e) => e.textContent.includes('Big, bold title')); x?.click(); return !!x; })()`);
  await b.waitFor(`!!document.querySelector('select[aria-label="Comes in"]')`, 8000).catch(() => {});
  await b.eval(`(() => { const s = document.querySelector('select[aria-label="Comes in"]'); const set = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set; set.call(s, 'rise'); s.dispatchEvent(new Event('change', { bubbles: true })); return 1; })()`);
  await b.sleep(300);
  const pv = await b.eval(`(() => { const x = [...document.querySelectorAll('button')].find((e) => e.textContent.trim() === 'Preview' && e.closest('label')?.textContent.includes('Comes in')); return x ? (x.disabled ? 'disabled' : (x.click(), 'clicked')) : 'missing'; })()`);
  await b.sleep(400);
  const playingNow = await b.eval(`[...document.querySelectorAll('button')].some((x) => x.textContent.trim() === 'Pause')`);
  ok('motion: an entrance has a sample and plays on the canvas with Preview', pv === 'clicked' && playingNow && (await b.eval(`!!document.querySelector('.ws-ms')`)), `${pv} ${playingNow}`);
  await b.sleep(2000);
  ok('motion: the preview stops by itself', await b.eval(`[...document.querySelectorAll('button')].some((x) => x.textContent.trim() === 'Play')`));
  // Video: a camera move's start and end views, footage wording, where captions come from.
  await b.goto(`${BASE}/studio?template=top3&format=9x16`);
  await b.waitFor(`document.querySelectorAll('[data-storyboard] li').length > 1`, 60000).catch(() => {});
  const camBtn = await b.eval(`(() => { const x = [...document.querySelectorAll('button')].find((e) => e.textContent.trim() === 'Start and end'); x?.click(); return !!x; })()`);
  await b.waitFor(`document.querySelectorAll('[data-cam-view] img').length === 2`, 20000).catch(() => {});
  const cv = await b.eval(`(() => ({ imgs: document.querySelectorAll('[data-cam-view] img').length, help: [...document.querySelectorAll('[data-cam-help]')].some((x) => x.textContent.includes('first and last view')), frame: [...document.querySelectorAll('[data-cam-move] button')].map((x) => x.textContent.trim()) }))()`);
  ok('camera: "Start and end" shows the start and end views with what it does', camBtn && cv.imgs === 2 && cv.help && cv.frame.includes('Frame the start') && cv.frame.includes('Frame the end'), JSON.stringify(cv));
  await b.eval(`[...document.querySelectorAll('[data-cam-move] button')].find((x) => x.textContent.trim() === 'Play the move').click()`);
  await b.sleep(400);
  ok('camera: "Play the move" plays it on the preview', await b.eval(`[...document.querySelectorAll('button')].some((x) => x.textContent.trim() === 'Pause')`));
  await b.eval(`(() => { const x = [...document.querySelectorAll('button')].find((e) => e.textContent.trim() === 'Pause'); x?.click(); return 1; })()`);
  ok('footage: a footage scene and footage in a box are told apart', await b.eval(`!!document.querySelector('[data-footage-help]') && [...document.querySelectorAll('button')].some((x) => x.textContent.trim() === 'Add footage scene')`));
  ok('captions: say where they come from (the script, not your voice)', await b.eval(`/Hook and script/.test(document.querySelector('[data-caption-source]')?.textContent || '')`));

  // Phone: home works touch-first.
  // My series: a new edition of a saved project (rules in scripts/test-studio.mjs).
  await b.goto(`${BASE}/studio?template=top3&format=9x16`);
  await b.waitFor(`!!document.querySelector('button[aria-label="Save project"]')`, 30000).catch(() => {});
  await b.sleep(1500);
  await b.eval(`document.querySelector('button[aria-label="Save project"]').click()`);
  await b.waitFor(`!!document.querySelector('input[aria-label="Project name"]')`, 10000).catch(() => {});
  const firstName = await b.eval(`document.querySelector('input[aria-label="Project name"]')?.value`);
  await b.eval(`document.querySelector('button[aria-label="Projects"]').click()`);
  await b.waitFor(`[...document.querySelectorAll('button')].some((x) => x.textContent.trim() === 'New edition')`, 10000).catch(() => {});
  await b.eval(`[...document.querySelectorAll('button')].find((x) => x.textContent.trim() === 'New edition').click()`);
  await b.waitFor(`/edition of/.test(document.querySelector('input[aria-label="Project name"]')?.value || '')`, 15000).catch(() => {});
  await b.sleep(500);
  const ed = await b.eval(`(async () => { const { listProjects } = await import('/src/studio/projects.js'); const l = await listProjects(); return { n: l.length, names: l.map((x) => x.name), now: document.querySelector('input[aria-label="Project name"]')?.value, msg: /New edition of/.test(document.body.innerText) }; })()`);
  ok('series: New edition makes and opens a new project, the first kept as it was', ed.n === 2 && ed.names.includes(firstName) && /, edition of \d{4}-\d\d-\d\d$/.test(ed.now) && ed.msg, JSON.stringify(ed));
  ok('no uncaught errors', crashes().length === 0, crashes().slice(0, 2).join(' | '));
} catch (e) {
  ok(`ran without crashing: ${e.message}`, false);
} finally {
  await b.close();
}
const m = await launch({ profile: `${OUT}/profile-studio-home-m`, port: 9432, home: true, mobile: true });
try {
  await m.goto(`${BASE}/studio`);
  await m.waitFor(`!!document.querySelector('[data-studio-home]')`, 20000).catch(() => {});
  const w = await m.eval(`document.documentElement.scrollWidth <= window.innerWidth + 1`);
  ok('phone: home fits the width (no sideways scroll)', w);
  // A video example opened straight from home: its own storm day, not the newest one.
  await m.eval(`[...document.querySelectorAll('[role=radio]')].find((x) => x.textContent.trim() === 'Videos').click()`);
  await m.sleep(200);
  await m.eval(`[...document.querySelectorAll('[data-gallery="tracks-reel"] button')].find((x) => x.textContent.trim() === 'Open editable design').click()`);
  await m.waitFor(`document.querySelector('input[aria-label="Storm day"]')?.value === '2024-05-06'`, 30000).catch(() => {});
  await m.sleep(1500);
  const day = await m.eval(`(() => ({ day: document.querySelector('input[aria-label="Storm day"]')?.value, w: document.querySelector('[aria-label="Preview"] canvas')?.width, h: document.querySelector('[aria-label="Preview"] canvas')?.height }))()`);
  ok('gallery video: opens Tornado tracks on its own day (May 6, 2024), vertical', day.day === '2024-05-06' && day.w === 1080 && day.h === 1920, JSON.stringify(day));
  await m.shot(`${OUT}/home-phone.png`);
  // The mode bar on a phone sits under the canvas, never over it (it covered the text being typed).
  await m.goto(`${BASE}/studio?forecast=fSevere`);
  await m.waitFor(`!!window.__fx?.getDoc()`, 30000).catch(() => {});
  await m.eval(`__fx.editor.setTool('polygon')`);
  await m.sleep(400);
  const r = await m.eval(`(() => { const bar = [...document.querySelectorAll('[data-mode-bar]')].find((x) => x.offsetParent); const c = document.querySelector('[aria-label="Preview"] canvas').getBoundingClientRect(); if (!bar) return null; const b = bar.getBoundingClientRect(); return { below: b.top >= c.bottom - 1, n: [...document.querySelectorAll('[data-mode-bar]')].filter((x) => x.offsetParent).length }; })()`);
  ok('phone: the mode bar shows once, under the canvas (not over your work)', r?.below && r.n === 1, JSON.stringify(r));
  // Phone editor (M8): words on buttons, half-height drawers with the design above, section jumps.
  await m.goto(`${BASE}/studio?template=sMonths&format=4x5`);
  await m.waitFor(`!!__studio?.comp?.().statsTemplate`, 30000).catch(() => {});
  await m.sleep(1500);
  const icons = await m.eval(`(() => { const top = ['Undo', 'Redo', 'Learn', 'Projects'].map((l) => document.querySelector('button[aria-label="' + l + '"]')); return { words: top.every((x) => x && x.textContent.trim() === x.getAttribute('aria-label') && !x.querySelector('svg')), nav: [...document.querySelectorAll('nav[aria-label=Workspace] button')].every((x) => !x.querySelector('svg')) }; })()`);
  ok('phone: top bar and bottom bar buttons are words, not icons', icons.words && icons.nav, JSON.stringify(icons));
  await m.eval(`[...document.querySelectorAll('nav[aria-label=Workspace] button')].find((x) => x.textContent === 'Properties').click()`);
  await m.sleep(800);
  const half = await m.eval(`(() => { const head = [...document.querySelectorAll('[data-sheet-head]')].find((x) => x.offsetParent); const c = document.querySelector('[aria-label="Preview"] canvas').getBoundingClientRect(); const sh = head.getBoundingClientRect(); return { above: c.bottom <= sh.top + 1, top: c.top >= 0, size: head.querySelector('[data-sheet-size]').textContent.trim() }; })()`);
  ok('phone: Properties opens at half height with the whole design above it', half.above && half.top && half.size === 'Taller', JSON.stringify(half));
  const chips = await m.eval(`[...document.querySelectorAll('[data-section-jump] button')].map((x) => x.textContent.trim())`);
  ok('phone: the panel lists its sections to jump to', chips.includes('Data') && chips.includes('Brand kit'), JSON.stringify(chips));
  // Jump to a closed section: it opens and comes into view.
  await m.eval(`(() => { const sec = document.querySelector('[data-section="style"]'); const h = sec.querySelector(':scope > button'); if (h.getAttribute('aria-expanded') === 'true') h.click(); return 1; })()`);
  await m.sleep(200);
  await m.eval(`[...document.querySelectorAll('[data-section-jump] button')].find((x) => x.textContent.trim() === 'Text style').click()`);
  await m.sleep(900);
  const jumped = await m.eval(`(() => { const sec = document.querySelector('[data-section="style"]'); const bar = document.querySelector('[data-section-jump]').getBoundingClientRect(); const r = sec.getBoundingClientRect(); return { open: sec.querySelector(':scope > button').getAttribute('aria-expanded') === 'true', near: Math.abs(r.top - bar.bottom) < 30 }; })()`);
  ok('phone: a section jump opens the section and scrolls to it', jumped.open && jumped.near, JSON.stringify(jumped));
  await m.eval(`[...document.querySelectorAll('[data-sheet-size]')].find((x) => x.offsetParent).click()`);
  await m.sleep(500);
  const tall = await m.eval(`(() => { const head = [...document.querySelectorAll('[data-sheet-head]')].find((x) => x.offsetParent); return { h: innerHeight - head.getBoundingClientRect().top, win: innerHeight, size: head.querySelector('[data-sheet-size]').textContent.trim() }; })()`);
  ok('phone: Taller makes the drawer taller (and says Shorter)', tall.h > tall.win * 0.8 && tall.size === 'Shorter', JSON.stringify(tall));
  ok('phone: the editor fits the width', await m.eval(`document.documentElement.scrollWidth <= window.innerWidth + 1`));
} finally {
  await m.close();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
