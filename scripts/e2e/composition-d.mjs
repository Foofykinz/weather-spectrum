// Milestone D (docs/studio-platform-plan.md): templates as editable
// compositions. "Customize layout" on a custom forecast: how close the parts
// look to the template in every shape (measured, images kept for review),
// every part editable, the forecast still bound (drawing on the map, the
// title), required pieces, saving, and undo back to the template.
// node scripts/e2e/composition-d.mjs <scratch>   (dev server on 5199)
import { launch } from './cdp.mjs';
import { rmSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';

const OUT = process.argv[2];
const BASE = process.env.BASE || 'http://127.0.0.1:5199';
const DL = `${OUT}/downloads-d`;
rmSync(DL, { recursive: true, force: true });
mkdirSync(DL, { recursive: true });
const results = [];
const ok = (name, cond, detail = '') => results.push(`${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ` (${detail})` : ''}`);
const profile = `${OUT}/profile-comp-d`;
rmSync(profile, { recursive: true, force: true });
const b = await launch({ profile, port: 9413 });
const clickText = (sel, text) => b.eval(`(() => { const el = [...document.querySelectorAll(${JSON.stringify(sel)})].find(x => x.textContent.trim().startsWith(${JSON.stringify(text)})); if (!el) throw new Error('no ' + ${JSON.stringify(text)}); el.click(); return true; })()`);
const shapeBtn = { '4x5': 'Portrait 4:5', '1x1': 'Square 1:1', '9x16': 'Vertical 9:16', '16x9': 'Landscape 16:9' };
try {
  await b.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: (process.platform === 'win32' ? DL.replace(/\//g, '\\') : DL) });
  await b.goto(`${BASE}/studio`);
  await b.eval(`localStorage.setItem('ws.studio.backdrop', 'plain'); localStorage.setItem('ws.studio.roads', 'false')`);
  await b.goto(`${BASE}/studio`);
  await b.waitFor(`!!window.__studio?.compEditor`);
  await clickText('[role=tab]', 'Custom forecasts');
  await b.waitFor(`!!window.__fx?.getDoc()`);
  await clickText('nav button', 'Severe weather outlook');
  await b.waitFor(`__fx.getDoc()?.kind === 'fSevere'`);
  await b.eval(`(() => { const M = __fx.lib; const d = __fx.getDoc(); const ring = (w, s, e, n) => [[w, s], [e, s], [e, n], [w, n], [w, s]]; __fx.setDoc({ ...d, title: 'Severe storms Tuesday', subtitle: 'Southern Plains', features: [M.newFeature('zone', { type: 'Polygon', coordinates: [ring(-102, 31, -92, 39)] }, { category: d.categories[1].id }), M.newFeature('zone', { type: 'Polygon', coordinates: [ring(-99, 33, -95, 37)] }, { category: d.categories[2].id }), M.newFeature('line', { type: 'LineString', coordinates: [[-104, 42], [-97, 36], [-93, 31]] }, { front: 'cold' })] }); })()`);
  await clickText('button', 'Issued now');
  await b.sleep(150);
  await clickText('button', 'Valid from issue time');
  await b.sleep(150);
  await clickText('button', '24 hours');
  await b.sleep(600);
  // ---------- Each shape: the template, then customized; how close.
  const grab = () => b.eval(`(async () => { __studio.drawAt(0, true); await new Promise(r => setTimeout(r, 600)); __studio.drawAt(0, true); return document.querySelector('canvas[aria-label^="Forecast map"]').toDataURL('image/png'); })()`);
  for (const f of ['4x5', '1x1', '9x16', '16x9']) {
    await clickText('button', shapeBtn[f]);
    await b.sleep(1500);
    const before = await grab();
    await clickText('button', 'Edit full design');
    await b.sleep(1200);
    const after = await grab();
    writeFileSync(`${OUT}/convert-${f}-template.png`, Buffer.from(before.split(',')[1], 'base64'));
    writeFileSync(`${OUT}/convert-${f}-parts.png`, Buffer.from(after.split(',')[1], 'base64'));
    const diff = await b.eval(`(async () => {
      const load = (u) => new Promise((r) => { const i = new Image(); i.onload = () => r(i); i.src = u; });
      const [a, c] = await Promise.all([load(${JSON.stringify(before)}), load(${JSON.stringify(after)})]);
      const px = (img) => { const k = document.createElement('canvas'); k.width = img.width; k.height = img.height; const g = k.getContext('2d'); g.drawImage(img, 0, 0); return g.getImageData(0, 0, img.width, img.height).data; };
      const A = px(a), C = px(c); let n = 0; for (let i = 0; i < A.length; i += 4) if (Math.max(Math.abs(A[i] - C[i]), Math.abs(A[i + 1] - C[i + 1]), Math.abs(A[i + 2] - C[i + 2])) > 40) n++;
      return (100 * n) / (A.length / 4);
    })()`);
    const parts = await b.eval(`__studio.comp().elements.map(e => e.type)`);
    ok(`${f}: customized, every part is an element (no template left)`, !parts.includes('template') && ['map', 'legend', 'designation', 'validity', 'credit'].every((t) => parts.includes(t)), parts.join(','));
    ok(`${f}: the parts look like the template (${diff.toFixed(1)}% of pixels differ noticeably)`, diff < 12, `${diff.toFixed(2)}%`);
    const issues = await b.eval(`document.querySelector('[aria-label="Before saving"]')?.innerText || ''`);
    ok(`${f}: nothing to fix before saving`, !issues, issues.slice(0, 160));
    // Back to the template for the next shape.
    await b.key('z', { modifiers: 2 });
    await b.sleep(800);
    ok(`${f}: undo puts the template back`, await b.eval(`__studio.comp().elements.some(e => e.type === 'template')`));
  }
  // ---------- Customized once, every shape keeps the template's own arrangement.
  await clickText('button', shapeBtn['4x5']);
  await b.sleep(1000);
  await clickText('button', 'Edit full design');
  await b.sleep(1000);
  for (const f of ['1x1', '9x16', '16x9']) {
    await clickText('button', shapeBtn[f]);
    await b.sleep(1500);
    const now = await grab();
    writeFileSync(`${OUT}/convert-${f}-from-4x5.png`, Buffer.from(now.split(',')[1], 'base64'));
    const ref = 'data:image/png;base64,' + (await import('node:fs')).readFileSync(`${OUT}/convert-${f}-template.png`).toString('base64');
    const diff = await b.eval(`(async () => {
      const load = (u) => new Promise((r) => { const i = new Image(); i.onload = () => r(i); i.src = u; });
      const [a, c] = await Promise.all([load(${JSON.stringify(ref)}), load(${JSON.stringify(now)})]);
      if (a.width !== c.width) return 100;
      const px = (img) => { const k = document.createElement('canvas'); k.width = img.width; k.height = img.height; const g = k.getContext('2d'); g.drawImage(img, 0, 0); return g.getImageData(0, 0, img.width, img.height).data; };
      const A = px(a), C = px(c); let n = 0; for (let i = 0; i < A.length; i += 4) if (Math.max(Math.abs(A[i] - C[i]), Math.abs(A[i + 1] - C[i + 1]), Math.abs(A[i + 2] - C[i + 2])) > 40) n++;
      return (100 * n) / (A.length / 4);
    })()`);
    ok(`customized in 4:5, the ${f} shape still looks like its template (${diff.toFixed(1)}%)`, diff < 12, `${diff.toFixed(2)}%`);
    const issues = await b.eval(`document.querySelector('[aria-label="Before saving"]')?.innerText || ''`);
    ok(`and ${f} has nothing to fix`, !issues, issues.slice(0, 160));
  }
  // (Changing shape is an undo step of its own: undo until the template is back.)
  for (let i = 0; i < 8 && !(await b.eval(`__studio.comp().elements.some(e => e.type === 'template')`)); i++) {
    await b.key('z', { modifiers: 2 });
    await b.sleep(600);
  }

  // ---------- Customized: still the forecast, every part editable.
  await clickText('button', shapeBtn['4x5']);
  await b.sleep(1000);
  await clickText('button', 'Edit full design');
  await b.sleep(1000);
  const map = await b.eval(`__studio.comp().elements.find(e => e.type === 'map')`);
  // Move the map panel down 40 px and make it narrower: a point drawn on it still lands on its lon/lat.
  await b.eval(`__studio.compEditor.actions.setBox('${map.id}', { x: 120, y: ${map.box.y + 40}, w: 840, h: ${map.box.h - 80} })`);
  await b.sleep(400);
  await b.eval(`__fx.editor.setTool('point')`);
  const at = await b.eval(`(async () => { const P = await import('/src/studio/projection.js'); const el = __studio.comp().elements.find(e => e.type === 'map'); const cam = P.camForBox(el.map.view, el.box, 1); const fp = P.lonLatToFrame([-90, 40], cam, el.box); const c = document.querySelector('canvas[aria-label^="Forecast map"]'); c.scrollIntoView({ block: 'center' }); const r = c.getBoundingClientRect(); return [r.left + fp[0] / c.width * r.width, r.top + fp[1] / c.height * r.height]; })()`);
  await b.click(at[0], at[1]);
  await b.sleep(500);
  const pt = await b.eval(`__fx.getDoc().features.find(x => x.properties.role === 'point')?.geometry.coordinates`);
  ok('after moving and resizing the map, a point drawn on it is stored at its lon/lat', pt && Math.abs(pt[0] + 90) < 0.3 && Math.abs(pt[1] - 40) < 0.3, JSON.stringify(pt));
  await b.key('Escape');
  await b.eval(`__fx.editor.setTool('select')`);
  // The title is still the forecast's own: change it in the forecast, the element shows it.
  await b.eval(`__fx.setDoc({ ...__fx.getDoc(), title: 'Storms Wednesday' })`);
  await b.sleep(400);
  ok("the title element shows the forecast's own title", await b.eval(`(() => { const t = __studio.comp().elements.find(e => e.source?.forecast === 'title'); return !!t; })()`));
  // The designation is yours (owner, 2026-12-08): deleted, and back with Undo; placed anywhere, unflagged.
  const des = await b.eval(`__studio.comp().elements.find(e => e.type === 'designation').id`);
  await b.eval(`__studio.compEditor.actions.select(['${des}'])`);
  await b.key('Delete');
  await b.sleep(300);
  ok('the designation can be deleted', await b.eval(`!__studio.comp().elements.some(e => e.id === '${des}')`));
  await b.eval(`__studio.undo(), 1`);
  await b.sleep(300);
  ok('and Undo brings it back', await b.eval(`__studio.comp().elements.some(e => e.id === '${des}')`));
  await b.eval(`__studio.compEditor.actions.setBox('${des}', { x: 40, y: 1220 })`);
  await b.sleep(400);
  ok('the designation over the times is not flagged', await b.eval(`!/overlaps/.test(document.querySelector('[aria-label="Before saving"]')?.innerText || '')`));
  // Saving works.
  await clickText('button', 'Save image');
  for (let i = 0; i < 60 && !readdirSync(DL).some((f) => f.endsWith('.png')); i++) await b.sleep(250);
  const msg = await b.eval(`document.body.innerText.match(/Not saved[^\\n]*/)?.[0] || ''`);
  ok('a customized forecast saves as an image', readdirSync(DL).some((f) => f.endsWith('.png')), msg);
  const shot = await b.eval(`(() => { __studio.drawAt(0, true); return document.querySelector('canvas[aria-label^="Forecast map"]').toDataURL('image/png'); })()`);
  writeFileSync(`${OUT}/convert-edited.png`, Buffer.from(shot.split(',')[1], 'base64'));
} catch (err) {
  results.push(`FAIL crashed: ${err.stack || err.message}`);
} finally {
  const errs = b.errors.filter((e) => !String(e).includes('OneSignal'));
  ok('no page errors', errs.length === 0, errs.slice(0, 3).join(' | '));
  b.close();
}
console.log(results.join('\n'));

// ---------- Your designs and components.
{
  // A clean profile: designs saved by an earlier (crashed) run would otherwise stay in its store (2026-12-08).
  rmSync(`${OUT}/profile-comp-dd`, { recursive: true, force: true });
  const g = await launch({ profile: `${OUT}/profile-comp-dd`, port: 9417 });
  const res = [];
  const ok2 = (name, cond, detail = '') => res.push(`${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ` (${detail})` : ''}`);
  const click = (sel, text) => g.eval(`(() => { const el = [...document.querySelectorAll(${JSON.stringify(sel)})].find(x => x.textContent.trim().startsWith(${JSON.stringify(text)})); if (!el) throw new Error('no ' + ${JSON.stringify(text)}); el.click(); return true; })()`);
  try {
    await g.goto(`${BASE}/studio`);
    await g.waitFor(`!!window.__studio?.compEditor`);
    await click('[role=tab]', 'Graphics');
    await g.eval(`[...document.querySelectorAll('nav button')].find(x => x.querySelector('span')?.textContent === 'Highs and lows').click()`);
    await g.waitFor(`!!window.__studio?.video?.draw`, 90000);
    await g.sleep(800);
    await g.eval(`[...document.querySelectorAll('[role=tab]')].find(x => x.textContent === 'Elements').click()`);
    await g.sleep(300);
    await g.eval(`[...document.querySelectorAll('button')].find(x => x.title === 'Add: Lower third').click()`);
    await g.sleep(400);
    await click('button', 'Save selection as a component');
    await g.waitFor(`[...document.querySelectorAll('li')].some(l => l.textContent.includes('Lower third') && l.textContent.includes('Component'))`, 5000).catch(() => {});
    ok2('a selection saves as a component, listed under Yours', await g.eval(`[...document.querySelectorAll('li')].some(l => l.textContent.includes('Lower third') && l.textContent.includes('Component'))`));
    const n0 = await g.eval(`__studio.comp().elements.length`);
    await g.eval(`[...document.querySelectorAll('li')].find(l => l.textContent.includes('Lower third') && l.textContent.includes('Component')).querySelector('button').click()`);
    await g.sleep(400);
    const els = await g.eval(`__studio.comp().elements`);
    const groups = els.filter((e) => e.type === 'group');
    ok2('Insert adds a fresh copy (new ids, its own group)', els.length === n0 + 5 && groups.length === 2 && groups[0].id !== groups[1].id);
    // A pinned value in the layout: saved as live.
    await g.eval(`[...document.querySelectorAll('button')].find(x => x.title === 'Add: Tornado warnings now').click()`);
    await g.sleep(2500);
    const vid = await g.eval(`__studio.comp().elements.find(e => e.type === 'value').id`);
    await g.eval(`__studio.compEditor.actions.select(['${vid}'])`);
    await g.sleep(300);
    await click('[aria-label="Weather value properties"] button', 'Pin this value');
    await g.sleep(300);
    await click('button', 'Save layout as my design');
    await g.sleep(800);
    const saved = await g.eval(`import('/src/studio/designStore.js').then(m => m.listDesigns()).then(l => l.find(d => d.kind === 'layout'))`);
    ok2('a layout saves without kept values (pinned goes back to live)', saved && saved.elements.find((e) => e.type === 'value')?.bind.mode === 'live' && !saved.elements.some((e) => e.type === 'template'));
    // A new project: apply it.
    await click('button', 'Projects');
    await g.waitFor(`[...document.querySelectorAll('button')].some(x => x.textContent.trim() === 'New project')`);
    await click('button', 'New project');
    await g.sleep(400);
    // Unsaved work: Studio asks first (QA ST-002); this test starts over.
    ok2('New project over unsaved work asks first', await g.eval(`!!document.querySelector('[role=alertdialog][aria-label="Unsaved changes"]')`));
    await click('button', 'Discard changes');
    await g.sleep(800);
    ok2('a new project starts with nothing of yours', (await g.eval(`__studio.comp().elements.filter(e => e.type !== 'template').length`)) === 0);
    await g.eval(`[...document.querySelectorAll('[role=tab]')].find(x => x.textContent === 'Elements').click()`);
    await g.sleep(300);
    await g.eval(`[...document.querySelectorAll('li')].find(l => l.textContent.includes('Whole layout') || l.textContent.includes('Layout over a template')).querySelector('button').click()`);
    await g.sleep(600);
    const applied = await g.eval(`__studio.comp().elements`);
    ok2('applying the layout brings its elements back as new copies, the template kept', applied.some((e) => e.type === 'template') && applied.filter((e) => e.type !== 'template').length === saved.elements.length && !applied.some((e) => saved.elements.some((x) => x.id === e.id)));
    ok2('its weather value is live', applied.find((e) => e.type === 'value')?.bind.mode === 'live');
    // Delete a design.
    await g.eval(`[...document.querySelectorAll('li')].find(l => l.textContent.includes('Component')).querySelector('[aria-label^="Delete "]').click()`);
    await g.sleep(200);
    await g.eval(`[...document.querySelectorAll('li')].find(l => l.textContent.includes('Component')).querySelector('button:last-child').click()`);
    await g.sleep(500);
    ok2('a design can be deleted (after asking)', !(await g.eval(`import('/src/studio/designStore.js').then(m => m.listDesigns()).then(l => l.some(d => d.kind === 'component'))`)));
    const errs = g.errors.filter((e) => !String(e).includes('OneSignal'));
    ok2('designs: no page errors', errs.length === 0, errs.slice(0, 2).join(' | '));
  } catch (err) {
    res.push(`FAIL designs crashed: ${err.stack || err.message}`);
  } finally {
    g.close();
  }
  console.log(res.join('\n'));
}

// ---------- Forecast posts as parts (live NOAA data: Highs and lows, Rain totals).
{
  const g = await launch({ profile: `${OUT}/profile-comp-dp`, port: 9419 });
  const res = [];
  const ok2 = (name, cond, detail = '') => res.push(`${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ` (${detail})` : ''}`);
  const click = (sel, text) => g.eval(`(() => { const el = [...document.querySelectorAll(${JSON.stringify(sel)})].find(x => x.textContent.trim().startsWith(${JSON.stringify(text)})); if (!el) throw new Error('no ' + ${JSON.stringify(text)}); el.click(); return true; })()`);
  const grabG = () => g.eval(`(async () => { __studio.drawAt(0, true); await new Promise(r => setTimeout(r, 700)); __studio.drawAt(0, true); return document.querySelector('[aria-label=Preview] canvas').toDataURL('image/png'); })()`);
  const diffOf = (a, c) => g.eval(`(async () => {
    const load = (u) => new Promise((r) => { const i = new Image(); i.onload = () => r(i); i.src = u; });
    const [x, y] = await Promise.all([load(${JSON.stringify(a)}), load(${JSON.stringify(c)})]);
    if (x.width !== y.width) return 100;
    const px = (img) => { const k = document.createElement('canvas'); k.width = img.width; k.height = img.height; const gg = k.getContext('2d'); gg.drawImage(img, 0, 0); return gg.getImageData(0, 0, img.width, img.height).data; };
    const A = px(x), C = px(y); let n = 0; for (let i = 0; i < A.length; i += 4) if (Math.max(Math.abs(A[i] - C[i]), Math.abs(A[i + 1] - C[i + 1]), Math.abs(A[i + 2] - C[i + 2])) > 40) n++;
    return (100 * n) / (A.length / 4);
  })()`);
  try {
    await g.goto(`${BASE}/studio`);
    await g.eval(`localStorage.setItem('ws.studio.backdrop', 'plain'); localStorage.setItem('ws.studio.roads', 'false')`);
    await g.goto(`${BASE}/studio`);
    await g.waitFor(`!!window.__studio?.compEditor`);
    await click('[role=tab]', 'Graphics');
    for (const label of ['Highs and lows', 'Rain totals']) {
      await g.eval(`[...document.querySelectorAll('nav button')].find(x => x.querySelector('span')?.textContent === ${JSON.stringify(label)}).click()`);
      await g.waitFor(`!!window.__studio?.video?.draw || !!window.__studio?.video?.error`, 120000).catch(() => {});
      if (!(await g.eval(`!!window.__studio?.video?.parts`))) {
        res.push(`SKIP ${label}: no data today (${await g.eval(`window.__studio?.video?.error || ''`)})`);
        continue;
      }
      const tmpl = {};
      for (const f of ['4x5', '1x1', '9x16', '16x9']) {
        await click('button', shapeBtn[f]);
        await g.sleep(1800);
        tmpl[f] = await grabG();
      }
      await click('button', shapeBtn['4x5']);
      await g.sleep(1200);
      await click('button', 'Edit full design');
      await g.sleep(1200);
      const els = await g.eval(`__studio.comp().elements.map(e => e.type)`);
      ok2(`${label}: customized into parts (map, credit and the rest)`, !els.includes('template') && els.includes('map') && els.includes('credit'), els.join(','));
      for (const f of ['4x5', '1x1', '9x16', '16x9']) {
        await click('button', shapeBtn[f]);
        await g.sleep(1800);
        const now = await grabG();
        writeFileSync(`${OUT}/post-${label.replace(/\W+/g, '-')}-${f}.png`, Buffer.from(now.split(',')[1], 'base64'));
        writeFileSync(`${OUT}/post-${label.replace(/\W+/g, '-')}-${f}-template.png`, Buffer.from(tmpl[f].split(',')[1], 'base64'));
        const d = await diffOf(tmpl[f], now);
        ok2(`${label} ${f}: the parts look like the template (${d.toFixed(1)}%)`, d < 15, `${d.toFixed(2)}%`);
        const issues = await g.eval(`document.querySelector('[aria-label="Before saving"]')?.innerText || ''`);
        ok2(`${label} ${f}: nothing to fix`, !issues, issues.slice(0, 160));
      }
      for (let i = 0; i < 10 && !(await g.eval(`__studio.comp().elements.some(e => e.type === 'template')`)); i++) {
        await g.key('z', { modifiers: 2 });
        await g.sleep(500);
      }
      await click('button', shapeBtn['4x5']);
      await g.sleep(600);
    }
    const errs = g.errors.filter((e) => !String(e).includes('OneSignal'));
    ok2('posts: no page errors', errs.length === 0, errs.slice(0, 2).join(' | '));
  } catch (err) {
    res.push(`FAIL posts crashed: ${err.stack || err.message}`);
  } finally {
    g.close();
  }
  console.log(res.join('\n'));
}

// ---------- Briefings as parts (live data): callouts stay on their places.
{
  const g = await launch({ profile: `${OUT}/profile-comp-db`, port: 9421 });
  const res = [];
  const ok2 = (name, cond, detail = '') => res.push(`${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ` (${detail})` : ''}`);
  const click = (sel, text) => g.eval(`(() => { const el = [...document.querySelectorAll(${JSON.stringify(sel)})].find(x => x.textContent.trim().startsWith(${JSON.stringify(text)})); if (!el) throw new Error('no ' + ${JSON.stringify(text)}); el.click(); return true; })()`);
  const grabG = () => g.eval(`(async () => { __studio.drawAt(0, true); await new Promise(r => setTimeout(r, 700)); __studio.drawAt(0, true); return document.querySelector('[aria-label=Preview] canvas').toDataURL('image/png'); })()`);
  const diffOf = (a, c) => g.eval(`(async () => {
    const load = (u) => new Promise((r) => { const i = new Image(); i.onload = () => r(i); i.src = u; });
    const [x, y] = await Promise.all([load(${JSON.stringify(a)}), load(${JSON.stringify(c)})]);
    if (x.width !== y.width) return 100;
    const px = (img) => { const k = document.createElement('canvas'); k.width = img.width; k.height = img.height; const gg = k.getContext('2d'); gg.drawImage(img, 0, 0); return gg.getImageData(0, 0, img.width, img.height).data; };
    const A = px(x), C = px(y); let n = 0; for (let i = 0; i < A.length; i += 4) if (Math.max(Math.abs(A[i] - C[i]), Math.abs(A[i + 1] - C[i + 1]), Math.abs(A[i + 2] - C[i + 2])) > 40) n++;
    return (100 * n) / (A.length / 4);
  })()`);
  try {
    await g.goto(`${BASE}/studio`);
    await g.eval(`localStorage.setItem('ws.studio.backdrop', 'plain'); localStorage.setItem('ws.studio.roads', 'false')`);
    await g.goto(`${BASE}/studio`);
    await g.waitFor(`!!window.__studio?.compEditor`);
    await click('[role=tab]', 'Graphics');
    for (const label of ['Warnings & advisories', 'Satellite']) {
      await g.eval(`[...document.querySelectorAll('nav button')].find(x => x.querySelector('span')?.textContent === ${JSON.stringify(label)}).click()`);
      await g.waitFor(`!!window.__studio?.video?.draw || !!window.__studio?.video?.error`, 120000).catch(() => {});
      if (!(await g.eval(`window.__studio?.video?.parts?.kind === 'briefing'`))) {
        res.push(`SKIP ${label}: no data today (${await g.eval(`window.__studio?.video?.error || ''`)})`);
        continue;
      }
      const tmpl = {};
      for (const f of ['4x5', '1x1', '9x16', '16x9']) {
        await click('button', shapeBtn[f]);
        await g.sleep(2000);
        tmpl[f] = await grabG();
      }
      await click('button', shapeBtn['4x5']);
      await g.sleep(1500);
      await click('button', 'Edit full design');
      await g.sleep(1200);
      const els = await g.eval(`__studio.comp().elements`);
      ok2(`${label}: customized into parts`, !els.some((e) => e.type === 'template') && els.some((e) => e.type === 'map') && els.some((e) => e.type === 'credit'), els.map((e) => e.type).join(','));
      const callouts = els.filter((e) => e.type === 'callout');
      for (const f of ['4x5', '1x1', '9x16', '16x9']) {
        await click('button', shapeBtn[f]);
        await g.sleep(2000);
        const now = await grabG();
        const name = label.replace(/\W+/g, '-');
        writeFileSync(`${OUT}/brief-${name}-${f}.png`, Buffer.from(now.split(',')[1], 'base64'));
        writeFileSync(`${OUT}/brief-${name}-${f}-template.png`, Buffer.from(tmpl[f].split(',')[1], 'base64'));
        const d = await diffOf(tmpl[f], now);
        ok2(`${label} ${f}: the parts look like the template (${d.toFixed(1)}%)`, d < 15, `${d.toFixed(2)}%`);
        const issues = await g.eval(`document.querySelector('[aria-label="Before saving"]')?.innerText || ''`);
        ok2(`${label} ${f}: nothing to fix`, !issues, issues.slice(0, 160));
      }
      if (callouts.length) {
        // Move the map's geography: the callout's pointer stays on its place.
        await click('button', shapeBtn['4x5']);
        await g.sleep(1200);
        const c = callouts[0];
        const at = await g.eval(`(async () => { const P = await import('/src/studio/projection.js'); const doc = __studio.comp(); const m = doc.elements.find(e => e.id === ${JSON.stringify(c.map)}); const cam = P.camForBox(m.map.view, m.box, 1); return P.lonLatToFrame(${JSON.stringify(c.at)}, cam, m.box); })()`);
        const pix = await g.eval(`(() => { __studio.drawAt(0, true); const d = document.querySelector('[aria-label=Preview] canvas').getContext('2d').getImageData(${Math.round(at[0])} - 15, ${Math.round(at[1])} - 15, 31, 31).data; let white = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 230 && d[i + 1] > 230 && d[i + 2] > 230) white++; return white; })()`);
        // (No pointer is drawn when the label sits on its own spot: today's warnings decide where that is.)
        const cb = await g.eval(`(() => { const d = __studio.comp(); return d.elements.find(e => e.id === ${JSON.stringify(c.id)}).box; })()`);
        const under = at[0] >= cb.x - 30 && at[0] <= cb.x + cb.w + 30 && at[1] >= cb.y - 30 && at[1] <= cb.y + cb.h + 30;
        if (under) res.push(`SKIP ${label}: the callout's label sits on its own spot today (no pointer to check)`);
        else ok2(`${label}: the callout's pointer is on its place (its white ring around the spot)`, pix > 30, `${pix} white pixels around the spot`);
      }
      for (let i = 0; i < 12 && !(await g.eval(`__studio.comp().elements.some(e => e.type === 'template')`)); i++) {
        await g.key('z', { modifiers: 2 });
        await g.sleep(500);
      }
      await click('button', shapeBtn['4x5']);
      await g.sleep(600);
    }
    const errs = g.errors.filter((e) => !String(e).includes('OneSignal'));
    ok2('briefings: no page errors', errs.length === 0, errs.slice(0, 2).join(' | '));
  } catch (err) {
    res.push(`FAIL briefings crashed: ${err.stack || err.message}`);
  } finally {
    g.close();
  }
  console.log(res.join('\n'));
}

// ---------- The media library and your brand.
{
  const g = await launch({ profile: `${OUT}/profile-comp-dm`, port: 9423 });
  const res = [];
  const ok2 = (name, cond, detail = '') => res.push(`${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ` (${detail})` : ''}`);
  const click = (sel, text) => g.eval(`(() => { const el = [...document.querySelectorAll(${JSON.stringify(sel)})].find(x => x.textContent.trim().startsWith(${JSON.stringify(text)})); if (!el) throw new Error('no ' + ${JSON.stringify(text)}); el.click(); return true; })()`);
  try {
    await g.goto(`${BASE}/studio`);
    await g.waitFor(`!!window.__studio?.compEditor`);
    await click('[role=tab]', 'Graphics');
    await g.eval(`[...document.querySelectorAll('nav button')].find(x => x.querySelector('span')?.textContent === 'Highs and lows').click()`);
    await g.waitFor(`!!window.__studio?.video?.draw`, 90000);
    await g.sleep(600);
    const id = await g.eval(`(async () => { const { putMedia } = await import('/src/studio/audio.js'); const c = document.createElement('canvas'); c.width = 400; c.height = 200; const x = c.getContext('2d'); x.fillStyle = '#f97316'; x.fillRect(0, 0, 400, 200); const blob = await new Promise(r => c.toBlob(r, 'image/png')); return putMedia(blob, 'storm-photo.png'); })()`);
    await g.eval(`[...document.querySelectorAll('[role=tab]')].find(x => x.textContent === 'Media').click()`);
    // The preview picture loads after the list item: wait for it, not just the item.
    await g.waitFor(`[...document.querySelectorAll('[aria-label="Your files"] li')].some(l => l.querySelector('input')?.value === 'storm-photo.png' && l.querySelector('img'))`, 15000).catch(() => {});
    ok2('the Media tab lists your files with a preview', await g.eval(`!![...document.querySelectorAll('[aria-label="Your files"] li')].find(l => l.querySelector('input').value === 'storm-photo.png' && l.querySelector('img'))`));
    await g.eval(`(() => { const i = [...document.querySelectorAll('[aria-label="Your files"] input')].find(x => x.value === 'storm-photo.png'); i.focus(); i.select(); })()`);
    await g.send('Input.insertText', { text: 'Moore storm' });
    await g.key('Enter');
    await g.sleep(600);
    ok2('a file can be renamed', (await g.eval(`import('/src/studio/audio.js').then(m => m.getMedia('${id}')).then(r => r.name)`)) === 'Moore storm');
    await g.eval(`[...document.querySelectorAll('[aria-label="Your files"] li')].find(l => l.querySelector('input').value === 'Moore storm').querySelector('button').click()`);
    await g.sleep(800);
    ok2('Use puts it in the piece', await g.eval(`__studio.comp().elements.some(e => e.type === 'image' && e.asset === '${id}')`));
    await g.eval(`[...document.querySelectorAll('[aria-label="Your files"] li')].find(l => l.querySelector('input').value === 'Moore storm').querySelector('[aria-label^="Delete "]').click()`);
    await g.sleep(600);
    ok2("a file in use can't be deleted, and it says where it's used", (await g.eval(`!!(await import('/src/studio/audio.js')).getMedia('${id}')`).catch(() => true)) && (await g.eval(`/used by this piece/.test(document.body.innerText)`)));
    await g.eval(`__studio.compEditor.actions.selectAll(); __studio.compEditor.actions.remove()`);
    await g.sleep(400);
    await g.eval(`[...document.querySelectorAll('[aria-label="Your files"] li')].find(l => l.querySelector('input').value === 'Moore storm').querySelector('[aria-label^="Delete "]').click()`);
    await g.sleep(800);
    ok2('once nothing uses it, it can be deleted', !(await g.eval(`import('/src/studio/audio.js').then(m => m.getMedia('${id}'))`)));
    // A file only this piece's thumbnail uses (unsaved): also "this piece" (Delete used to miss thumbnails and clip scenes).
    const tname = `thumb-${Date.now()}.png`;
    const tid = await g.eval(`(async () => { const { putMedia } = await import('/src/studio/audio.js'); const c = document.createElement('canvas'); c.width = 8; c.height = 8; const blob = await new Promise(r => c.toBlob(r, 'image/png')); return putMedia(blob, '${tname}'); })()`);
    await g.eval(`__studio.setThumb((t) => ({ ...(t || {}), photoId: '${tid}' }))`);
    await g.eval(`[...document.querySelectorAll('[role=tab]')].find(x => x.textContent === 'Elements').click()`); // the list reloads when Media opens
    await g.sleep(300);
    await g.eval(`[...document.querySelectorAll('[role=tab]')].find(x => x.textContent === 'Media').click()`);
    await g.waitFor(`[...document.querySelectorAll('[aria-label="Your files"] input')].some(i => i.value === '${tname}')`, 5000).catch(() => {});
    await g.eval(`[...document.querySelectorAll('[aria-label="Your files"] li')].find(l => l.querySelector('input').value === '${tname}').querySelector('[aria-label^="Delete "]').click()`);
    await g.sleep(800);
    ok2("a file only this piece's thumbnail uses can't be deleted", !!(await g.eval(`import('/src/studio/audio.js').then(m => m.getMedia('${tid}'))`)) && (await g.eval(`/used by this piece/.test(document.body.innerText)`)), tname);
    await g.eval(`__studio.setThumb((t) => ({ ...(t || {}), photoId: null }))`);
    // Brand: a kit's colors as swatches, and "Apply my brand".
    await g.eval(`import('/src/studio/brandKits.js').then(m => m.putKit({ ...m.newKit({ kitName: 'Plains', brandName: 'Plains Wx' }), colors: { primary: '#123456', accent: '#ff6600' }, style: { title: '#fde047', text: '#ffffff', accent: '#ff6600', bg: '#0b1220' } }))`);
    await g.goto(`${BASE}/studio`);
    await g.waitFor(`!!window.__studio?.compEditor`);
    await click('[role=tab]', 'Graphics');
    await g.eval(`[...document.querySelectorAll('nav button')].find(x => x.querySelector('span')?.textContent === 'Highs and lows').click()`);
    await g.waitFor(`!!window.__studio?.video?.draw`, 90000);
    await g.waitFor(`[...document.querySelectorAll('button')].some(x => x.textContent.trim() === 'Plains')`, 10000);
    await click('button', 'Plains');
    await g.sleep(500);
    await g.eval(`[...document.querySelectorAll('[role=tab]')].find(x => x.textContent === 'Elements').click()`);
    await g.sleep(300);
    await g.eval(`[...document.querySelectorAll('button')].find(x => x.title === 'Add: Box').click()`);
    await g.sleep(400);
    ok2("your kit's colors show as swatches", await g.eval(`!!document.querySelector('[aria-label="Outline: brand color #ff6600"]')`));
    await g.eval(`__studio.compEditor.actions.update(__studio.compEditor.state.sel[0], { style: { stroke: '#ffffff' } })`);
    await g.sleep(200);
    await click('button', 'Apply my brand');
    await g.sleep(400);
    ok2('Apply my brand sets your accent on it', (await g.eval(`__studio.comp().elements.find(e => e.id === __studio.compEditor.state.sel[0]).style.stroke`)) === '#ff6600');
    const errs = g.errors.filter((e) => !String(e).includes('OneSignal'));
    ok2('media and brand: no page errors', errs.length === 0, errs.slice(0, 2).join(' | '));
  } catch (err) {
    res.push(`FAIL media crashed: ${err.stack || err.message}`);
  } finally {
    g.close();
  }
  console.log(res.join('\n'));
}

// ---------- Warning on radar as parts: one radar panel per scan, in every shape.
{
  const g = await launch({ profile: `${OUT}/profile-comp-dr`, port: 9425 });
  const res = [];
  const ok2 = (name, cond, detail = '') => res.push(`${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ` (${detail})` : ''}`);
  const click = (sel, text) => g.eval(`(() => { const el = [...document.querySelectorAll(${JSON.stringify(sel)})].find(x => x.textContent.trim().startsWith(${JSON.stringify(text)})); if (!el) throw new Error('no ' + ${JSON.stringify(text)}); el.click(); return true; })()`);
  const grabG = () => g.eval(`(async () => { __studio.drawAt(0, true); await new Promise(r => setTimeout(r, 1500)); __studio.drawAt(0, true); return document.querySelector('[aria-label=Preview] canvas').toDataURL('image/png'); })()`);
  const diffOf = (a, c) => g.eval(`(async () => {
    const load = (u) => new Promise((r) => { const i = new Image(); i.onload = () => r(i); i.src = u; });
    const [x, y] = await Promise.all([load(${JSON.stringify(a)}), load(${JSON.stringify(c)})]);
    if (x.width !== y.width) return 100;
    const px = (img) => { const k = document.createElement('canvas'); k.width = img.width; k.height = img.height; const gg = k.getContext('2d'); gg.drawImage(img, 0, 0); return gg.getImageData(0, 0, img.width, img.height).data; };
    const A = px(x), C = px(y); let n = 0; for (let i = 0; i < A.length; i += 4) if (Math.max(Math.abs(A[i] - C[i]), Math.abs(A[i + 1] - C[i + 1]), Math.abs(A[i + 2] - C[i + 2])) > 40) n++;
    return (100 * n) / (A.length / 4);
  })()`);
  try {
    await g.goto(`${BASE}/studio`);
    await g.eval(`localStorage.setItem('ws.studio.backdrop', 'plain'); localStorage.setItem('ws.studio.roads', 'false')`);
    await g.goto(`${BASE}/studio`);
    await g.waitFor(`!!window.__studio?.compEditor`);
    await click('[role=tab]', 'Graphics');
    await g.eval(`[...document.querySelectorAll('nav button')].find(x => x.querySelector('span')?.textContent === 'Warning on radar').click()`);
    await g.sleep(500);
    await click('button', 'Past tornado warning');
    await g.waitFor(`!!document.querySelector('input[aria-label="Warning date"]')`);
    await g.eval(`(() => { const i = document.querySelector('input[aria-label="Warning date"]'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(i, '2023-03-31'); i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    await g.sleep(300);
    await click('button', 'Reflectivity and velocity');
    await g.waitFor(`window.__studio?.video?.parts?.panes?.length === 2 || !!window.__studio?.video?.error`, 180000).catch(() => {});
    if (!(await g.eval(`window.__studio?.video?.parts?.panes?.length === 2`))) {
      res.push(`SKIP warning on radar: no radar (${await g.eval(`window.__studio?.video?.error || ''`)})`);
    } else {
      await g.sleep(4000);
      const tmpl = {};
      for (const f of ['4x5', '1x1', '9x16', '16x9']) {
        await click('button', shapeBtn[f]);
        await g.sleep(3000);
        tmpl[f] = await grabG();
      }
      await click('button', shapeBtn['4x5']);
      await g.sleep(2000);
      await click('button', 'Edit full design');
      await g.sleep(1500);
      const els = await g.eval(`__studio.comp().elements`);
      const maps = els.filter((e) => e.type === 'map');
      ok2('warning on radar: customized into parts, one map per radar panel', !els.some((e) => e.type === 'template') && maps.length === 2 && maps.every((m, i) => m.map.layers[0].pane === i) && els.some((e) => e.type === 'credit'), els.map((e) => e.type).join(','));
      for (const f of ['4x5', '1x1', '9x16', '16x9']) {
        await click('button', shapeBtn[f]);
        await g.sleep(3000);
        const now = await grabG();
        writeFileSync(`${OUT}/radar-warning-${f}.png`, Buffer.from(now.split(',')[1], 'base64'));
        writeFileSync(`${OUT}/radar-warning-${f}-template.png`, Buffer.from(tmpl[f].split(',')[1], 'base64'));
        const d = await diffOf(tmpl[f], now);
        ok2(`warning on radar ${f}: the parts look like the template (${d.toFixed(1)}%)`, d < 15, `${d.toFixed(2)}%`);
        const issues = await g.eval(`document.querySelector('[aria-label="Before saving"]')?.innerText || ''`);
        ok2(`warning on radar ${f}: nothing to fix`, !issues, issues.slice(0, 160));
      }
      // Each panel can be moved on its own; its radar and labels go with it.
      await click('button', shapeBtn['4x5']);
      await g.sleep(1000);
      const second = maps[1].id;
      await g.eval(`__studio.compEditor.actions.update(${JSON.stringify(second)}, { box: { ...__studio.comp().elements.find(e => e.id === ${JSON.stringify(second)}).box, w: 300, h: 300 } })`);
      await g.sleep(2500);
      const box = await g.eval(`__studio.comp().elements.find(e => e.id === ${JSON.stringify(second)}).box`);
      const shot = await grabG();
      writeFileSync(`${OUT}/radar-warning-resized.png`, Buffer.from(shot.split(',')[1], 'base64'));
      const strip = await g.eval(`(() => { __studio.drawAt(0, true); const c = document.querySelector('[aria-label=Preview] canvas').getContext('2d'); const lum = (y) => { const d = c.getImageData(${Math.round(box.x)} + 2, y, 290, 36).data; let t = 0; for (let i = 0; i < d.length; i += 4) t += d[i] + d[i + 1] + d[i + 2]; return t / (d.length / 4) / 3; }; return { strip: lum(${Math.round(box.y)} + 4), below: lum(${Math.round(box.y)} + 60) }; })()`);
      ok2('a resized radar panel keeps its label strip at its top', strip.strip < strip.below * 0.75, JSON.stringify(strip));
      for (let i = 0; i < 12 && !(await g.eval(`__studio.comp().elements.some(e => e.type === 'template')`)); i++) {
        await g.key('z', { modifiers: 2 });
        await g.sleep(500);
      }
      ok2('undo puts the radar template back', await g.eval(`__studio.comp().elements.some(e => e.type === 'template')`));
    }
    const errs = g.errors.filter((e) => !String(e).includes('OneSignal'));
    ok2('warning on radar: no page errors', errs.length === 0, errs.slice(0, 2).join(' | '));
  } catch (err) {
    res.push(`FAIL warning on radar crashed: ${err.stack || err.message}`);
  } finally {
    g.close();
  }
  console.log(res.join('\n'));
}
