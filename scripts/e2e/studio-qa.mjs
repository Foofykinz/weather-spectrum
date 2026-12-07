// The production QA audit of December 4, 2026 and its December 5 retest (docs/studio-qa-resolution.md):
// one section per confirmed issue (ST-...), each checking what the user sees
// and, where a file is involved, the file Studio actually saved.
// node scripts/e2e/studio-qa.mjs <scratch>   (dev server: BASE, default 5199)
import { launch } from './cdp.mjs';
import { rmSync, mkdirSync, readdirSync, readFileSync, unlinkSync } from 'node:fs';

const OUT = process.argv[2];
const BASE = process.env.BASE || 'http://127.0.0.1:5199';
const DL = `${OUT}/downloads-qa`;
rmSync(DL, { recursive: true, force: true });
mkdirSync(DL, { recursive: true });
const results = [];
const ok = (name, cond, detail = '') => results.push(`${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ` (${detail})` : ''}`);
const profile = `${OUT}/profile-studio-qa`;
rmSync(profile, { recursive: true, force: true });
const b = await launch({ profile, port: 9481, width: 1400, height: 950 });

// ---------- helpers (win: 'window', or 'window.__b' for the second tab)
const inTab = (win, js) => b.eval(`(() => { const w = ${win}; const d = w.document; return (${js})(w, d); })()`);
const clickText = (sel, text, win = 'window') =>
  inTab(win, `(w, d) => { const el = [...d.querySelectorAll(${JSON.stringify(sel)})].find(x => x.getAttribute('aria-label') === ${JSON.stringify(text)} || x.textContent.trim() === ${JSON.stringify(text)}) || [...d.querySelectorAll(${JSON.stringify(sel)})].find(x => x.textContent.trim().startsWith(${JSON.stringify(text)})); if (!el) throw new Error('no ' + ${JSON.stringify(text)}); el.click(); return true; }`);
const has = (sel, text, win = 'window') => inTab(win, `(w, d) => [...d.querySelectorAll(${JSON.stringify(sel)})].some(x => x.textContent.trim() === ${JSON.stringify(text)} || x.getAttribute('aria-label') === ${JSON.stringify(text)})`);
const bodyHas = (re, win = 'window') => inTab(win, `(w, d) => ${re}.test(d.body.innerText)`);
const setTitle = (win, text) =>
  inTab(win, `(w, d) => { const el = [...d.querySelectorAll('input[aria-label="Title"]')].find(x => x.offsetParent); if (!el) throw new Error('no title'); el.focus(); const set = Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype, 'value').set; set.call(el, ${JSON.stringify(text)}); el.dispatchEvent(new w.Event('input', { bubbles: true })); return true; }`);
const titleOf = (win) => inTab(win, `(w, d) => [...d.querySelectorAll('input[aria-label="Title"]')].find(x => x.offsetParent)?.value`);
const setSelect = (label, value) => b.eval(`(() => { const s = document.querySelector('select[aria-label=${JSON.stringify(label)}]'); if (!s) throw new Error('no select ' + ${JSON.stringify(label)}); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, ${JSON.stringify(String(value))}); s.dispatchEvent(new Event('change', { bubbles: true })); return 1; })()`);
const projects = () => b.eval(`import('/src/studio/projects.js').then(async m => Promise.all((await m.listProjects()).map(p => m.getProject(p.id).then(x => ({ id: x.id, name: x.name, title: x.state?.words?.title })))))`);
const saveText = (win) => inTab(win, `(w, d) => [...d.querySelectorAll('span')].map(s => s.textContent.trim()).find(t => t === 'Saved' || t === 'Saving...' || t === 'Not saved') || ''`);
const waitSaved = async (win) => {
  await b.sleep(300);
  for (let i = 0; i < 80; i++) {
    if ((await saveText(win)) === 'Saved') return true;
    await b.sleep(250);
  }
  return false;
};
const tab = (name) => clickText('[role=tab]', name);
const pickTemplate = async (label) => {
  await b.eval(`(() => { const el = [...document.querySelectorAll('nav button')].find(x => x.querySelector('span')?.textContent === ${JSON.stringify(label)}); if (!el) throw new Error('no template ' + ${JSON.stringify(label)}); el.click(); return 1; })()`);
  await b.sleep(800);
};
const files = () => readdirSync(DL).filter((f) => /\.(png|jpe?g|zip|mp4|webm)$/i.test(f)); // finished files only (Chrome names a download in progress otherwise)
const waitNewFile = async (before, ms = 60000) => {
  for (let i = 0; i < ms / 250; i++) {
    const f = files().find((x) => !before.includes(x));
    if (f) {
      await b.sleep(300);
      return f;
    }
    await b.sleep(250);
  }
  return null;
};
const saveImageFile = async () => {
  const before = files();
  await b.waitFor(`[...document.querySelectorAll('button')].some(x => x.textContent.trim() === 'Save image' && !x.disabled)`, 60000);
  await clickText('button', 'Save image');
  const f = await waitNewFile(before);
  if (!f) throw new Error(`no file saved: ${await b.eval(`[...document.querySelectorAll('[role=status]')].map(x => x.innerText).join(' | ').slice(0, 300)`)}`);
  // Read, then removed: headless Chrome mangles a second download of the same name.
  const buf = readFileSync(`${DL}/${f}`);
  unlinkSync(`${DL}/${f}`);
  return { name: f, buf };
};
// A saved PNG's pixels in a box (in the browser), as a short fingerprint.
const regionPrint = (file, box) =>
  b.eval(`(async () => {
    const r = await fetch('data:image/png;base64,${file.buf.toString('base64')}');
    const bm = await createImageBitmap(await r.blob());
    const c = new OffscreenCanvas(bm.width, bm.height); const g = c.getContext('2d'); g.drawImage(bm, 0, 0);
    const d = g.getImageData(${box.x}, ${box.y}, ${box.w}, ${box.h}).data; let h = 0, ink = 0;
    for (let i = 0; i < d.length; i += 4) { h = (h * 31 + d[i] + d[i + 1] * 3 + d[i + 2] * 7) % 1000000007; if (d[i] > 200) ink++; }
    return { h, ink, w: bm.width, hgt: bm.height };
  })()`);
const addText = (props) =>
  b.eval(`import('/src/studio/composition/document.js').then(m => { const el = m.newElement('text', ${JSON.stringify(props)}); __studio.markUser(); __studio.compEditor.actions.add([el]); return el.id; })`);
const el = (id) => b.eval(`(() => { const e = __studio.comp().elements.find(x => x.id === ${JSON.stringify(id)}); return e ? JSON.parse(JSON.stringify(e)) : null; })()`);
const freshStudio = async () => {
  await b.goto(`${BASE}/studio`);
  await b.waitFor(`!!window.__studio?.compEditor`, 60000);
};

try {
  await b.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: (process.platform === 'win32' ? DL.replace(/\//g, '\\') : DL) });
  await freshStudio();

  // QA_FROM=stats: start at the statistics sections (for working on them).
  if (!process.env.QA_FROM) {
  // ================= ST-001: a stale tab never overwrites newer saved work.
  await tab('Graphics');
  await pickTemplate('Warnings & advisories');
  await b.waitFor(`!!window.__studio?.video?.draw`, 90000);
  await setTitle('window', 'ORIGINAL TITLE');
  await b.sleep(400);
  await clickText('button', 'Save project');
  ok('ST-001 setup: tab A saved a project', await waitSaved('window'));
  let list = await projects();
  const P = list[0];
  await b.eval(`(() => { const f = document.createElement('iframe'); f.src = '/studio'; f.style.cssText = 'position:fixed;left:0;top:0;width:1400px;height:950px;z-index:99999;opacity:0.01'; document.body.appendChild(f); window.__bf = f; return 1; })()`);
  await b.waitFor(`!!window.__bf.contentWindow?.__studio?.compEditor && !!window.__bf.contentWindow.__studio?.video?.draw`, 90000);
  await b.eval(`window.__b = window.__bf.contentWindow; 1`);
  await clickText('button', 'Projects', 'window.__b');
  await b.waitFor(`!!window.__b.document.querySelector('[aria-label="Open ${P.name}"]')`, 20000);
  await clickText('button', `Open ${P.name}`, 'window.__b');
  await b.sleep(2500);
  ok('ST-001: tab B opened the same project without asking (opening is not a change)', (await titleOf('window.__b')) === 'ORIGINAL TITLE' && !(await has('[role=alertdialog]', 'Unsaved changes', 'window.__b')));
  await setTitle('window', 'TAB A ONLY NEW HEADLINE');
  ok('ST-001: tab A saved its change', await waitSaved('window'));
  await setTitle('window.__b', 'TAB B CHANGE');
  await waitSaved('window.__b');
  await b.sleep(800);
  list = await projects();
  ok("ST-001: tab A's newer save is not overwritten by stale tab B", list.find((p) => p.id === P.id)?.title === 'TAB A ONLY NEW HEADLINE', JSON.stringify(list));
  const copy = list.find((p) => p.id !== P.id);
  ok("ST-001: tab B's change is kept as a copy, and B is told", copy?.title === 'TAB B CHANGE' && /changes from this tab/.test(copy?.name) && (await bodyHas('/also changed in another tab/', 'window.__b')), JSON.stringify(copy));
  await setTitle('window.__b', 'TAB B AGAIN');
  await waitSaved('window.__b');
  await setTitle('window', 'TAB A SECOND EDIT');
  await waitSaved('window');
  await b.sleep(600);
  list = await projects();
  ok('ST-001: both tabs carry on saving, each to its own project', list.length === 2 && list.find((p) => p.id === P.id)?.title === 'TAB A SECOND EDIT' && list.find((p) => p.id === copy?.id)?.title === 'TAB B AGAIN', JSON.stringify(list));
  await b.eval(`window.__bf.remove(); 1`);

  // ================= ST-002: unsaved work is never replaced without asking.
  await setTitle('window', 'LAST SECOND EDIT');
  await clickText('button', 'Projects');
  await b.waitFor(`[...document.querySelectorAll('button')].some(x => x.textContent.trim() === 'New project')`);
  await clickText('button', 'New project');
  await b.sleep(1500);
  list = await projects();
  ok('ST-002: a saved project: its pending change is saved before New project, no question', !(await has('[role=alertdialog]', 'Unsaved changes')) && list.find((p) => p.id === P.id)?.title === 'LAST SECOND EDIT');
  await setTitle('window', 'UNSAVED DRAFT ONE');
  await b.sleep(500);
  await clickText('button', 'Projects');
  await b.waitFor(`[...document.querySelectorAll('button')].some(x => x.textContent.trim() === 'New project')`);
  await clickText('button', 'New project');
  await b.sleep(300);
  ok('ST-002: an unsaved draft: asked before New project', await has('[role=alertdialog]', 'Unsaved changes'));
  await clickText('button', 'Keep editing');
  await b.sleep(300);
  ok('ST-002: Keep editing keeps the draft', (await titleOf('window')) === 'UNSAVED DRAFT ONE');
  await clickText('button', 'New project');
  await b.sleep(300);
  await clickText('button', 'Discard changes');
  await b.sleep(1200);
  ok('ST-002: Discard replaces it and saves nothing', (await titleOf('window')) === '' && (await projects()).length === 2);
  await clickText('button', 'Close').catch(() => {});
  await setTitle('window', 'UNSAVED DRAFT TWO');
  await b.sleep(500);
  await clickText('button', 'Projects');
  await b.waitFor(`!!document.querySelector('[aria-label="Open ${P.name}"]')`, 20000);
  await clickText('button', `Open ${P.name}`);
  await b.sleep(300);
  ok('ST-002: an unsaved draft: asked before Open', await has('[role=alertdialog]', 'Unsaved changes'));
  await clickText('button', 'Save, then continue');
  await b.sleep(3000);
  ok('ST-002: Save, then continue saves the draft, then opens the project', (await projects()).some((p) => p.title === 'UNSAVED DRAFT TWO') && (await titleOf('window')) === 'LAST SECOND EDIT');

  // ================= ST-004: This year vs last year -> Warning on radar.
  await freshStudio();
  await tab('Video');
  b.errors.length = 0;
  let crashes = 0;
  for (let round = 0; round < 2; round++) {
    await pickTemplate('This year vs last year');
    await b.waitFor(`!!window.__studio?.video?.draw && /year/i.test(window.__studio.video.title || '')`, 90000).catch(() => {});
    await b.sleep(1500);
    await pickTemplate('Warning on radar');
    for (let i = 0; i < 60; i++) {
      await b.sleep(1000);
      if (await bodyHas('/Check your connection/')) break;
      if (await b.eval(`!!window.__studio?.video?.draw && !/year/i.test(window.__studio.video.title || '')`)) break;
    }
    if (await bodyHas('/Check your connection/')) crashes++;
  }
  const typeErrors = b.errors.filter((e) => /TypeError/.test(e || ''));
  ok('ST-004: switching templates twice never takes the editor down, and nothing throws', crashes === 0 && !typeErrors.length && (await b.eval(`!!window.__studio?.compEditor`)), `${crashes} crashes; ${typeErrors[0] || ''}`.slice(0, 200));

  // ================= ST-010: hail years start where the records do.
  await freshStudio();
  await tab('Graphics');
  await pickTemplate('Largest hail in each state');
  await b.waitFor(`!!document.querySelector('select[aria-label="Year"]')`, 60000);
  const hailYears = await b.eval(`[...document.querySelector('select[aria-label="Year"]').options].filter(o => !o.disabled).map(o => parseInt(o.value, 10))`);
  ok('ST-010: the hail year list starts at 1955 (no years without records)', Math.min(...hailYears) === 1955, `first ${Math.min(...hailYears)}`);

  // ================= ST-003 (decision: credits optional): hidden Data sources still saves.
  await b.waitFor(`!!window.__studio?.video?.draw`, 90000);
  const dataCredit = await b.eval(`__studio.comp().elements.find(e => e.type === 'credit' && e.source?.data)?.id || null`);
  if (dataCredit) {
    await b.eval(`(() => { __studio.compEditor.actions.select([${JSON.stringify(dataCredit)}]); __studio.markUser(); __studio.compEditor.actions.hide(true); __studio.compEditor.actions.select([]); return 1; })()`);
    await b.sleep(600);
  }
  const hailFile = await saveImageFile().catch(() => null);
  ok('ST-003: with its credit hidden the graphic still saves (credits are optional by decision)', !!hailFile, hailFile?.name);
  ok('ST-003/ST-005: nothing claims a credit is in place', !(await bodyHas('/credit are all in place/')));

  // ================= ST-113: State profile says it's loading before Save is pressed.
  await pickTemplate('State profile');
  const samples = [];
  for (let i = 0; i < 40; i++) {
    samples.push(await b.eval(`(() => { const x = [...document.querySelectorAll('button')].find(x => /^(Save image|Loading data\\.\\.\\.|Loading map imagery\\.\\.\\.|Loading font\\.\\.\\.)$/.test(x.textContent.trim())); return x ? { t: x.textContent.trim(), dis: x.disabled, loadingNote: /still loading its records/.test(document.body.innerText) } : null; })()`));
    if (samples[samples.length - 1]?.t === 'Save image' && !samples[samples.length - 1].loadingNote) break;
    await b.sleep(250);
  }
  const lied = samples.filter(Boolean).some((s) => s.t === 'Save image' && !s.dis && s.loadingNote);
  ok('ST-113: while records load the button never offers "Save image"', !lied, JSON.stringify(samples.filter(Boolean).slice(0, 3)));
  const stateFile = await saveImageFile().catch(() => null);
  ok('ST-113: once loaded, State profile saves a PNG', !!stateFile);

  } else {
    await tab('Graphics');
  }

  // ================= ST-115: another year keeps the elements you added and your changes.
  await pickTemplate('Largest hail in each state');
  await b.waitFor(`!!window.__studio?.video?.draw && !!document.querySelector('select[aria-label="Year"]')`, 90000);
  await b.sleep(800);
  const yid = await addText({ name: 'QA YEAR SWITCH', text: 'QA YEAR SWITCH 17d', box: { x: 120, y: 600, w: 700, h: 90 }, style: { font: 'inter', size: 60, weight: 800, color: '#ffffff' } });
  const hailTitle = await b.eval(`__studio.comp().elements.find(e => e.statRole === 'title')?.id`);
  await b.eval(`(() => { __studio.markUser(); __studio.compEditor.actions.update(${JSON.stringify(hailTitle)}, { style: { color: '#ff3366' } }); __studio.compEditor.actions.select([]); return 1; })()`);
  await b.sleep(1700);
  await setSelect('Year', 2024);
  await b.sleep(1500);
  const afterYear = await b.eval(`(() => { const c = __studio.comp(); const mine = c.elements.find(e => e.id === ${JSON.stringify(yid)}); const t = c.elements.find(e => e.statRole === 'title'); const k = c.elements.find(e => e.statRole === 'kicker'); return { mine: mine && { text: mine.text, box: mine.box }, color: t?.style.color, kicker: k?.text, year: c.statsTemplate?.year }; })()`);
  ok('ST-115: changing the year keeps your text where it was', afterYear.mine?.text === 'QA YEAR SWITCH 17d' && afterYear.mine.box.x === 120 && afterYear.mine.box.y === 600, JSON.stringify(afterYear));
  ok('ST-115: your change to a template piece stays, and the piece shows the new year', afterYear.color === '#ff3366' && /2024/.test(afterYear.kicker || '') && afterYear.year === 2024, JSON.stringify(afterYear));
  ok('ST-115: the settings say your work stays', (await bodyHas('/the elements you added and the changes you made stay/')) && !(await bodyHas('/took the place of your elements/')));
  await b.eval(`(() => { __studio.undo(); return 1; })()`);
  await b.sleep(800);
  ok('ST-115: Undo goes back to the earlier year (one step)', (await b.eval(`__studio.comp().statsTemplate?.year`)) !== 2024);

  // ================= ST-012: a newly picked font is in the first file.
  await pickTemplate('Blank statistics graphic');
  await b.waitFor(`!!window.__studio?.video?.draw`, 90000);
  const fid = await addText({ name: 'Font probe', text: 'STORM 2026', box: { x: 140, y: 380, w: 800, h: 220 }, style: { font: 'inter', size: 120, weight: 800, color: '#ffffff', align: 'center', valign: 'middle', fit: 'none', shadow: false } });
  await b.sleep(800);
  const fbox = { x: 140, y: 380, w: 800, h: 220 };
  const interFile = await saveImageFile();
  const inter = await regionPrint(interFile, fbox);
  await b.eval(`(() => { __studio.compEditor.actions.select([${JSON.stringify(fid)}]); __studio.markUser(); __studio.compEditor.actions.update(${JSON.stringify(fid)}, { style: { font: 'orbitron' } }); return 1; })()`);
  const first = await regionPrint(await saveImageFile(), fbox); // right away, while Orbitron is new
  const second = await regionPrint(await saveImageFile(), fbox);
  ok('ST-012: the first save after picking Orbitron is drawn in Orbitron (not Inter), same as the second', first.h !== inter.h && first.h === second.h, `inter ${inter.h}, first ${first.h}, second ${second.h}`);

  // ================= ST-011: a locked element can't be edited from the inspector.
  await b.eval(`(() => { __studio.compEditor.actions.select([${JSON.stringify(fid)}]); __studio.compEditor.actions.lock(true); return 1; })()`);
  await b.sleep(500);
  const lockUi = await b.eval(`(() => { const fs = document.querySelector('fieldset[aria-label="Settings"]'); return { disabled: !!fs?.disabled, note: /Locked/.test(document.body.innerText) }; })()`);
  await b.eval(`(() => { __studio.markUser(); __studio.compEditor.actions.setBox(${JSON.stringify(fid)}, { w: 811 }); __studio.compEditor.actions.update(${JSON.stringify(fid)}, { text: 'CHANGED' }); return 1; })()`);
  await b.sleep(300);
  const locked = await el(fid);
  ok('ST-011: locked: the inspector shows it and its fields are disabled', lockUi.disabled && lockUi.note, JSON.stringify(lockUi));
  ok('ST-011: locked: width and text edits are refused', locked.box.w === 800 && locked.text === 'STORM 2026', `${locked.box.w} ${locked.text}`);
  await b.eval(`(() => { __studio.compEditor.actions.lock(false); return 1; })()`);

  // ================= ST-114: each typed value is its own undo step; the selection stays.
  await b.eval(`(() => { __studio.compEditor.actions.select([${JSON.stringify(fid)}]); return 1; })()`);
  await b.sleep(1700); // past the grouping window of the lock change
  await b.eval(`(() => { __studio.markUser(); __studio.compEditor.actions.setBox(${JSON.stringify(fid)}, { x: 150 }); return 1; })()`);
  await b.sleep(60);
  await b.eval(`(() => { __studio.markUser(); __studio.compEditor.actions.setBox(${JSON.stringify(fid)}, { y: 390 }); return 1; })()`);
  await b.sleep(900);
  await b.eval(`(() => { __studio.undo(); return 1; })()`);
  await b.sleep(600);
  const undone = await el(fid);
  const selAfter = await b.eval(`__studio.compEditor.state.sel.slice()`);
  ok('ST-114: one Undo takes back only the last typed value', undone.box.x === 150 && undone.box.y === 380, `${undone.box.x},${undone.box.y}`);
  ok('ST-114: the element stays selected after Undo', selAfter.includes(fid), JSON.stringify(selAfter));

  // ================= ST-013: text past the edge of the image is said to be cut off.
  const eid = await addText({ name: 'Edge text', text: 'LINE ONE\nLINE TWO\nLINE THREE\nLINE FOUR', box: { x: 875, y: 1240, w: 205, h: 64 }, style: { font: 'inter', size: 65, weight: 800, color: '#ffffff', align: 'center', valign: 'top', fit: 'wrap', shadow: false } });
  await b.eval(`(() => { __studio.compEditor.actions.select([${JSON.stringify(eid)}]); return 1; })()`);
  await b.sleep(900);
  ok('ST-013: the inspector says the text runs off the edge of the image (no "Nothing is cut off")', (await bodyHas('/runs off the edge of the image, so that part isn/')) && !(await bodyHas('/Nothing is cut off/')));
  const edgeFile = await saveImageFile();
  ok('ST-013: after saving, the message says part of it is cut off in the file', !!edgeFile && (await bodyHas('/Edge text runs off the edge of the image/')));
  await b.eval(`(() => { __studio.compEditor.actions.select([${JSON.stringify(eid)}]); __studio.markUser(); __studio.compEditor.actions.remove(); return 1; })()`);

  // ================= ST-009: a whole Graphics layout is reusable.
  await b.eval(`(() => { __studio.compEditor.actions.select([]); return 1; })()`);
  await b.sleep(400);
  await clickText('button', 'Save layout as my design');
  await b.sleep(800);
  await clickText('[role=tab]', 'Elements');
  await b.sleep(400);
  const applyState = () => b.eval(`(() => { const li = [...document.querySelectorAll('li')].find(x => /Whole layout/.test(x.innerText) && /layout,/.test(x.innerText)); const btn = li && [...li.querySelectorAll('button')].find(x => x.textContent.trim() === 'Apply'); return btn ? { disabled: btn.disabled, why: li.innerText } : null; })()`);
  const sameTpl = await applyState();
  ok('ST-009: the saved layout can be applied in the same template', sameTpl && !sameTpl.disabled, JSON.stringify(sameTpl));
  await clickText('[role=tab]', 'Templates');
  await pickTemplate('Tornadoes by month');
  await b.sleep(1500);
  await clickText('[role=tab]', 'Elements');
  await b.sleep(400);
  const otherTpl = await applyState();
  ok('ST-009: and in another statistics graphic', otherTpl && !otherTpl.disabled, JSON.stringify(otherTpl));
  await b.eval(`(() => { const li = [...document.querySelectorAll('li')].find(x => /Whole layout/.test(x.innerText) && /layout,/.test(x.innerText)); [...li.querySelectorAll('button')].find(x => x.textContent.trim() === 'Apply').click(); return 1; })()`);
  await b.sleep(1200);
  ok('ST-009: Apply brings the layout (its own text element) into the other graphic', await b.eval(`__studio.comp().elements.some(e => e.name === 'Font probe')`));
  // ================= ST-014: a saved match is never "nothing matches".
  await b.eval(`(() => { const i = document.querySelector('input[aria-label="Search elements"]'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, 'layout,'); i.dispatchEvent(new Event('input', { bubbles: true })); return 1; })()`);
  await b.sleep(400);
  ok('ST-014: searching a saved layout by name shows it, without "No elements match"', !!(await applyState()) && !(await bodyHas('/No elements match/')));
  await b.eval(`(() => { const i = document.querySelector('input[aria-label="Search elements"]'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, 'zzqqxx'); i.dispatchEvent(new Event('input', { bubbles: true })); return 1; })()`);
  await b.sleep(300);
  ok('ST-014: a search with no results says so', await bodyHas('/No elements match "zzqqxx"/'));
  await clickText('button', 'Clear search');
  // ================= ST-015: templates search with no results.
  await clickText('[role=tab]', 'Templates');
  await b.eval(`(() => { const i = document.querySelector('input[aria-label="Search templates"]'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, 'zzqqxx'); i.dispatchEvent(new Event('input', { bubbles: true })); return 1; })()`);
  await b.sleep(300);
  ok('ST-015: no matching template: said, with Clear search', (await bodyHas('/No templates match "zzqqxx"/')) && (await has('button', 'Clear search')));
  await clickText('button', 'Clear search');
  await b.sleep(300);
  ok('ST-015: Clear search brings the templates back', await b.eval(`[...document.querySelectorAll('nav button')].some(x => x.querySelector('span')?.textContent === 'Tornadoes by month')`));

  // ================= Custom forecasts.
  await tab('Custom forecasts');
  await b.waitFor(`!!window.__fx?.getDoc()`, 60000);
  await b.sleep(600);
  // ST-118: a whole Graphics layout stays in Graphics.
  ok('ST-118: the applied Graphics layout does not come into Custom forecasts', !(await b.eval(`__studio.comp().elements.some(e => e.name === 'Font probe')`)));
  ok('ST-118: and Studio says it was taken off (Undo puts it back)', await bodyHas('/was made for Graphics, so it was taken off here/'));
  await clickText('[role=tab]', 'Elements');
  await b.sleep(400);
  const inForecast = await applyState();
  ok('ST-009: in Custom forecasts the Graphics layout says where it can be used (not "custom forecast")', inForecast && inForecast.disabled && /open Graphics/.test(inForecast.why) && !/Made from a custom forecast/.test(inForecast.why), JSON.stringify(inForecast));
  await clickText('[role=tab]', 'Templates');
  // ST-007: a category picked on another forecast is "No category" on Blank map.
  await pickTemplate('Severe weather outlook');
  await b.waitFor(`__fx.getDoc()?.kind === 'fSevere'`, 30000);
  await b.eval(`(() => { __fx.setSettings({ category: __fx.getDoc().categories[1].id }); return 1; })()`);
  await pickTemplate('Blank map');
  await b.waitFor(`__fx.getDoc()?.kind === 'fBlank'`, 30000);
  await b.sleep(800);
  // ST-006: the map stays put when the first point of an area goes down.
  await b.eval(`(() => { __fx.editor.setTool('polygon'); return 1; })()`);
  await b.sleep(400);
  const rect = () => b.eval(`(() => { const r = document.querySelector('canvas[aria-label^="Forecast map"]').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })()`);
  const r0 = await rect();
  const pts = [[0.35, 0.35], [0.6, 0.38], [0.55, 0.62]].map(([fx, fy]) => [Math.round(r0.x + r0.w * fx), Math.round(r0.y + r0.h * fy)]);
  await b.click(pts[0][0], pts[0][1]);
  await b.sleep(400);
  const r1 = await rect();
  ok('ST-006: the map does not move when the first point is placed', Math.abs(r1.y - r0.y) < 0.5 && Math.abs(r1.x - r0.x) < 0.5, `y ${r0.y} -> ${r1.y}`);
  await b.click(pts[1][0], pts[1][1]);
  await b.sleep(250);
  await b.click(pts[2][0], pts[2][1]);
  await b.sleep(250);
  await clickText('button', 'Close area');
  await b.sleep(600);
  const zone = await b.eval(`__fx.getDoc().features.filter(f => f.kind === 'zone' || f.properties?.kind === 'zone' || f.geometry?.type === 'Polygon').map(f => f.properties.category ?? null)`);
  ok('ST-007: an area drawn with "No category" showing has no category (not a leftover one)', zone.length === 1 && zone[0] === null, JSON.stringify(zone));
  await clickText('button', 'Issued now');
  await b.sleep(150);
  await clickText('button', 'Valid from issue time');
  await b.sleep(150);
  await clickText('button', '24 hours');
  await b.sleep(600);
  ok('ST-007: nothing about a removed category blocks saving', !(await bodyHas('/category that was removed|category isn.t in this forecast/')));
  const blankFile = await saveImageFile().catch(() => null);
  ok('ST-007: the uncategorized blank map saves', !!blankFile);

  // ST-005 / ST-008: readiness and the export decision are one list.
  await pickTemplate('Severe weather outlook');
  await b.waitFor(`__fx.getDoc()?.kind === 'fSevere'`, 30000);
  await b.eval(`(() => { const M = __fx.lib; const d = __fx.getDoc(); const ring = [[-100, 35], [-95, 35], [-95, 39], [-100, 39], [-100, 35]]; __fx.setDoc({ ...d, features: [M.newFeature('zone', { type: 'Polygon', coordinates: [ring] }, { category: d.categories[1].id })] }); return 1; })()`);
  await clickText('button', 'Issued now');
  await b.sleep(150);
  await clickText('button', 'Valid from issue time');
  await b.sleep(150);
  await clickText('button', '24 hours');
  await b.sleep(600);
  await clickText('button', 'Landscape 16:9');
  await b.waitFor(`[...document.querySelectorAll('button')].some(x => x.textContent.trim() === 'Edit full design')`, 30000).catch(() => {});
  await clickText('button', 'Edit full design');
  await b.sleep(1200);
  const credit = await b.eval(`__studio.comp().elements.find(e => e.type === 'credit')?.id || null`);
  await b.eval(`(() => { __studio.compEditor.actions.select([${JSON.stringify(credit)}]); __studio.markUser(); __studio.compEditor.actions.hide(true); __studio.compEditor.actions.select([]); return 1; })()`);
  await b.sleep(600);
  ok('ST-005: with the credit hidden, the ready line never claims a credit', (await bodyHas('/Ready to save: valid times, designation and legend are in place/')) && !(await bodyHas('/credit are all in place/')));
  ok('ST-005: and it says what hiding the credit leaves out (the "Independent forecast" label stays)', await bodyHas(`/The source credit is hidden, so this image won't say it is not a National Weather Service product/`));
  ok('ST-005: the forecast panel no longer promises a disclaimer that can be hidden', !(await bodyHas(`/not a National Weather Service product; that can't be turned off/`)));
  const desig = await b.eval(`__studio.comp().elements.find(e => e.type === 'designation')?.id || null`);
  await b.eval(`(() => { __studio.markUser(); __studio.compEditor.actions.setBox(${JSON.stringify(desig)}, { x: 2400 }); return 1; })()`);
  await b.sleep(800);
  const readyNow = await bodyHas('/Ready to save/');
  const offEdge = await bodyHas('/runs off the edge of the image/');
  ok('ST-008: designation off the image: the problem shows and "Ready to save" does not', offEdge && !readyNow, `ready ${readyNow}, offEdge ${offEdge}`);
  const n0 = files().length;
  const before0 = files();
  await clickText('button', 'Save image').catch(() => {});
  await b.sleep(2500);
  ok('ST-008: Save reports the same problem and saves nothing', files().length === n0 && (await bodyHas('/Not saved: .*runs off the edge/')));
  // The way past it is one tap: "Fix it and save" moves it inside and saves (the checks run again).
  ok('Fix it: offered with the refusal, saying what it will change', await bodyHas('/Fix it and save/') && (await bodyHas('/moved inside the image/')));
  await clickText('button', 'Fix it and save');
  for (let i = 0; i < 40 && files().length === n0; i++) await b.sleep(250);
  const fixedBox = await b.eval(`(() => { const e = __studio.compEditor.view(__studio.comp()).find((x) => x.id === ${JSON.stringify(desig)}); const c = document.querySelector('[aria-label=Preview] canvas'); return e.box.x >= 0 && e.box.x + e.box.w <= c.width; })()`);
  ok('Fix it: the designation is moved inside and the image saves, saying what was fixed', files().length === n0 + 1 && fixedBox && (await bodyHas('/Fixed: .*moved inside the image/')), `${files().length - n0} files, inside ${fixedBox}`);
  // (The next save has the same name: this file is cleared so that one is seen as new.)
  for (const f of files().filter((x) => !before0.includes(x))) rmSync(`${DL}/${f}`, { force: true });
  await b.eval(`__studio.undo(), 1`);
  await b.sleep(600);
  ok('Fix it: Undo puts it back where it was', await bodyHas('/runs off the edge of the image/'), await b.eval(`JSON.stringify(__studio.compEditor.view(__studio.comp()).find((x) => x.id === ${JSON.stringify(desig)})?.box)`));
  await b.eval(`(() => { __studio.markUser(); __studio.compEditor.actions.setBox(${JSON.stringify(desig)}, { x: 760 }); return 1; })()`);
  await b.sleep(900);
  ok('ST-008: put back, "Ready to save" returns and the old "Not saved" goes', (await bodyHas('/Ready to save/')) && !(await bodyHas('/Not saved: .*runs off the edge/')));

  // ================= ST-117: reference layers: the panel, the maps and readiness agree.
  // WPC answers with no risk areas (as on a quiet day).
  await b.send('Fetch.enable', { patterns: [{ urlPattern: '*wpc_precip_hazards*' }] });
  b.on((m) => m.method === 'Fetch.requestPaused' && b.send('Fetch.fulfillRequest', { requestId: m.params.requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'application/json' }, { name: 'Access-Control-Allow-Origin', value: '*' }], body: Buffer.from('{"type":"FeatureCollection","features":[]}').toString('base64') }).catch(() => {}));
  await clickText('button', 'Official reference layers');
  await b.sleep(400);
  const eroBox = `[...document.querySelectorAll('label')].find(l => l.textContent.trim() === 'Excessive rainfall outlook, day 1')?.querySelector('input')`;
  await b.eval(`(${eroBox}).click(), 1`);
  const mapRefs = () => b.eval(`__studio.comp().elements.filter(e => e.type === 'map' && (e.map.layers || []).some(l => l.forecast)).map(e => e.map.layers.filter(l => l.ref).map(l => l.ref))`);
  ok('ST-117: in a customized layout, checking a layer puts it on the forecast map', JSON.stringify(await mapRefs()) === JSON.stringify([['wpc-ero-1']]), JSON.stringify(await mapRefs()));
  await b.waitFor(`/Not in the image: Excessive rainfall outlook, day 1/.test(document.body.innerText)`, 30000).catch(() => {});
  ok('ST-117: no risk areas is "nothing to show", said before Save (not a failure)', (await bodyHas('/Not in the image: Excessive rainfall outlook, day 1.*WPC has no excessive rainfall risk areas/')) && !(await bodyHas(`/Couldn't load Excessive rainfall/`)));
  const before117 = files();
  await clickText('button', 'Save image');
  const f117 = await waitNewFile(before117, 30000);
  ok('ST-117: Save goes ahead without asking about a layer that has nothing to draw', !!f117 && !(await b.eval(`!!document.querySelector('[role=alertdialog]')`)), f117 || `no file; ${(await b.eval(`document.querySelector('[data-export]')?.innerText || ''`)).slice(-300)}`);
  if (f117) unlinkSync(`${DL}/${f117}`);
  await b.eval(`(${eroBox}).click(), 1`);
  await b.sleep(500);
  ok('ST-117: unchecking it takes it off the map too (the panel and the map never disagree)', JSON.stringify(await mapRefs()) === JSON.stringify([[]]) && !(await b.eval(`(${eroBox}).checked`)), JSON.stringify(await mapRefs()));
  await b.send('Fetch.disable');

  // ================= ST-116: a time the clocks skip is refused; a repeated one is chosen, and every output agrees.
  await b.eval(`(() => { const d = __fx.getDoc(); __fx.setDoc({ ...d, times: { issued: '2026-03-08T02:30', validFrom: '2026-03-08T02:30', validTo: '2026-03-08T14:30', tz: 'America/New_York' } }); return 1; })()`);
  await b.sleep(600);
  ok(`ST-116: 2:30 AM on the spring-forward night is named as a time that doesn't exist`, await bodyHas(`/2:30 AM doesn't exist on Sun, Mar 8 in Eastern time/`));
  ok('ST-116: and the forecast cannot be saved with it', await b.eval(`[...document.querySelectorAll('button')].some(x => /Finish the forecast to save/.test(x.textContent) && x.disabled)`));
  await b.eval(`(() => { const d = __fx.getDoc(); __fx.setDoc({ ...d, times: { issued: '2026-11-01T01:30', validFrom: '2026-11-01T01:30', validTo: '2026-11-01T12:30', tz: 'America/New_York' } }); return 1; })()`);
  await b.sleep(600);
  ok('ST-116: 1:30 AM on the fall-back night says it happens twice and which one is used', await bodyHas('/This time happens twice that night. Using the first one \\(EDT\\)/'));
  await b.eval(`(() => { const g = document.querySelector('[role=group][aria-label="Which issued time"]'); [...g.querySelectorAll('button')].find(x => /Second/.test(x.textContent)).click(); return 1; })()`);
  await b.sleep(500);
  const validityId = await b.eval(`__studio.comp().elements.find(e => e.type === 'validity')?.id`);
  const shown = await b.eval(`__studio.creditWords(${JSON.stringify(validityId)})`);
  const gj = await b.eval(`import('/src/studio/forecast/geojson.js').then(m => m.toGeoJSON(__fx.getDoc()).forecast)`);
  ok('ST-116: picking the second one: the image says EST and the GeoJSON names the same instant', /Issued Sun, Nov 1, 1:30 AM EST/.test(shown || '') && gj.issued === '2026-11-01T01:30:00-05:00' && gj.issued_utc === '2026-11-01T06:30:00.000Z', `${shown} | ${gj.issued} ${gj.issued_utc}`);

  // ================= ST-119: the video file type is said before saving.
  await tab('Video');
  await pickTemplate('Top 3 tornado-warned states');
  await b.waitFor(`!!window.__studio?.video?.draw`, 90000).catch(() => {});
  await b.waitFor(`!!document.querySelector('[aria-label="Video file type"]')`, 20000).catch(() => {});
  const vnote = await b.eval(`document.querySelector('[aria-label="Video file type"]')?.innerText || ''`);
  ok('ST-119: Save video says what file it makes (no sound: MP4)', /^Saves as (MP4 \(H\.264 video\)\.|WebM.*not MP4: )/.test(vnote), vnote);
  const label = await b.eval(`import('/src/studio/record.js').then(m => [m.describeType('video/webm;codecs=vp9,opus').label, m.describeType('video/mp4;codecs=avc1.640028,mp4a.40.2').label])`);
  ok('ST-119: a recorded file is named by its real container and codecs', label[0] === 'WebM (VP9 video, Opus audio)' && label[1] === 'MP4 (H.264 video, AAC audio)', JSON.stringify(label));
} catch (err) {
  results.push(`FAIL crashed: ${err.message.split('\n')[0]}`);
} finally {
  b.close();
}
const failed = results.filter((r) => r.startsWith('FAIL'));
console.log(results.join('\n'));
console.log(`\n${results.length - failed.length} passed, ${failed.length} failed`);
process.exit(failed.length ? 1 : 0);
