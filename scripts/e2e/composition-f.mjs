// Milestone F (docs/studio-platform-plan.md): storage and exports. Projects
// saved by the previous version are indexed on upgrade and the list reads
// only the index; backups restore what's missing (and never replace);
// files open in another tab are never cleaned up; JPEG and transparent PNG;
// batches locked, cancellable and summarized; a video can be cancelled; a
// map product kept as it was comes back as that version.
// node scripts/e2e/composition-f.mjs <scratch>   (dev server on 5199)
import { launch } from './cdp.mjs';
import { rmSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';

const OUT = process.argv[2];
const BASE = process.env.BASE || 'http://127.0.0.1:5199';
const DL = `${OUT}/downloads-f`;
rmSync(DL, { recursive: true, force: true });
mkdirSync(DL, { recursive: true });
const results = [];
const ok = (name, cond, detail = '') => results.push(`${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ` (${detail})` : ''}`);
const profile = `${OUT}/profile-comp-f`;
rmSync(profile, { recursive: true, force: true });
const b = await launch({ profile, port: 9433 });
const clickText = (sel, text) => b.eval(`(() => { const el = [...document.querySelectorAll(${JSON.stringify(sel)})].find(x => x.textContent.trim().startsWith(${JSON.stringify(text)})); if (!el) throw new Error('no ' + ${JSON.stringify(text)}); el.click(); return true; })()`);
const setSelect = (label, value) => b.eval(`(() => { const s = document.querySelector('select[aria-label=${JSON.stringify(label)}]'); if (!s) throw new Error('no select ' + ${JSON.stringify(label)}); const set = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set; set.call(s, ${JSON.stringify(value)}); s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
const status = () => b.eval(`[...document.querySelectorAll('[role=status]')].map(x => x.innerText).join(' | ')`);
const files = () => readdirSync(DL).filter((f) => !f.endsWith('.crdownload'));
const waitFile = async (re, ms = 60000) => {
  for (let i = 0; i < ms / 250; i++) {
    const f = files().find((x) => re.test(x));
    if (f) return f;
    await b.sleep(250);
  }
  return null;
};
const pickGraphic = async (label) => {
  await clickText('[role=tab]', 'Graphics');
  await b.eval(`[...document.querySelectorAll('nav button')].find(x => x.querySelector('span')?.textContent === ${JSON.stringify(label)}).click()`);
  await b.waitFor(`!!window.__studio?.video?.draw || !!window.__studio?.video?.error`, 90000).catch(() => {});
};

try {
  await b.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: (process.platform === 'win32' ? DL.replace(/\//g, '\\') : DL) });
  // ---------- Projects saved by the previous version (database version 4, no index).
  await b.goto(`${BASE}/`);
  const made = await b.eval(`new Promise((res, rej) => {
    const req = indexedDB.open('ws-studio', 4);
    req.onupgradeneeded = () => { for (const s of ['projects', 'brandKits', 'media', 'designs']) req.result.createObjectStore(s, { keyPath: 'id' }); };
    req.onsuccess = () => {
      const db = req.result;
      const tx = db.transaction('projects', 'readwrite');
      const big = 'x'.repeat(200000);
      tx.objectStore('projects').put({ id: 'old-a', name: 'Old graphic', label: 'Highs and lows', template: 'pTemps', created: 1, updated: 1000, preview: null, state: { v: 2, template: 'pTemps', data: {}, padding: big } });
      tx.objectStore('projects').put({ id: 'old-b', name: 'Old forecast', label: 'Severe weather outlook', template: 'fSevere', created: 2, updated: 2000, preview: null, state: { v: 2, forecast: { kind: 'fSevere' }, padding: big } });
      tx.oncomplete = () => { db.close(); res(2); };
      tx.onerror = () => rej(tx.error);
    };
    req.onerror = () => rej(req.error);
  })`);
  await b.goto(`${BASE}/studio`);
  await b.waitFor(`!!window.__studio?.compEditor`);
  const list = await b.eval(`import('/src/studio/projects.js').then(m => m.listProjects())`);
  ok('projects saved by the previous version are indexed when the storage is upgraded', made === 2 && list.length === 2 && list[0].id === 'old-b' && list[0].forecast === true, list.map((p) => p.name).join(', '));
  ok('the project list holds no project bodies', list.every((p) => !('state' in p)) && JSON.stringify(list).length < 2000, `${JSON.stringify(list).length} characters`);
  const body = await b.eval(`import('/src/studio/projects.js').then(m => m.getProject('old-a')).then(p => p.state.padding.length)`);
  ok('a body loads when asked for', body === 200000);
  await clickText('button', 'Projects');
  await b.waitFor(`!!document.querySelector('[aria-label="Open Old graphic"]')`, 10000).catch(() => {});
  ok('My projects lists them', await b.eval(`!!document.querySelector('[aria-label="Open Old graphic"]') && !!document.querySelector('[aria-label="Storage and backups"]')`));
  await b.eval(`[...document.querySelectorAll('[role=dialog] button')].find(x => x.textContent.trim() === 'Close').click()`);

  // ---------- Backups.
  const r1 = await b.eval(`(async () => {
    const B = await import('/src/studio/backup.js');
    const A = await import('/src/studio/audio.js');
    const P = await import('/src/studio/projects.js');
    const c = document.createElement('canvas'); c.width = 64; c.height = 64; c.getContext('2d').fillRect(0, 0, 64, 64);
    const blob = await new Promise(r => c.toBlob(r, 'image/png'));
    const mid = await A.putMedia(blob, 'logo.png');
    const { blob: file, counts } = await B.makeBackup({ media: true });
    window.__backup = file;
    await P.deleteProject('old-a');
    const { run } = await import('/src/studio/db.js');
    await run('media', 'readwrite', s => s.delete(mid));
    const back = await B.restoreBackup(file);
    const again = await B.restoreBackup(file);
    const names = (await P.listProjects()).map(p => p.name);
    const media = await A.getMedia(mid);
    return { counts, back, again, names, mediaBack: !!media && media.blob.size === blob.size };
  })()`);
  ok('a backup has everything', r1.counts.projects === 2 && r1.counts.media === 1, JSON.stringify(r1.counts));
  ok('restoring brings back what was deleted (projects and files)', r1.back.added.projects === 2 && r1.back.added.media === 1 && r1.mediaBack && r1.names.includes('Old graphic'), JSON.stringify(r1.back));
  ok('restoring again replaces nothing: projects already here come back as copies, files are left as they are', r1.again.added.media === 0 && r1.again.kept >= 1 && r1.names.filter((n) => n.endsWith('(restored)')).length === 3, r1.names.join(', '));
  const bad = await b.eval(`import('/src/studio/backup.js').then(B => B.restoreBackup(new Blob(['{"format":"something else"}']))).then(() => 'restored', (e) => e.message)`);
  ok('a file that is not a Studio backup is refused, saying why', /isn't a Weather Spectrum Studio backup|can't be read as a Studio backup/.test(bad), bad);

  // Format 2 in the browser: binary, an old format 1 file still restores, and a restore that fails half way adds nothing.
  const r1b = await b.eval(`(async () => {
    const B = await import('/src/studio/backup.js');
    const P = await import('/src/studio/projects.js');
    const head = new TextDecoder().decode(await window.__backup.slice(0, 16).arrayBuffer());
    const comp = (await P.getProject('old-b')).state;
    const old = { format: B.BACKUP_FORMAT, version: 1, created: 1, projects: [{ id: 'from-v1', name: 'From an old backup', state: comp }], designs: [], brandKits: [], snapshots: [], media: [{ id: 'v1-file', name: 'v1.png', type: 'image/png', created: 1, data: 'AAEC' }] };
    const v1 = await B.restoreBackup(new Blob([JSON.stringify(old)]));
    const A = await import('/src/studio/audio.js');
    const v1media = await A.getMedia('v1-file');
    // Fail on the third write inside the restore's transaction.
    const before = (await P.listProjects()).length;
    const proto = IDBObjectStore.prototype;
    const put = proto.put;
    let n = 0;
    proto.put = function (...a) { if (++n === 3) throw new DOMException('simulated', 'DataCloneError'); return put.apply(this, a); };
    let err = '';
    try { await B.restoreBackup(window.__backup); } catch (e) { err = e.message; } finally { proto.put = put; }
    const after = (await P.listProjects()).length;
    return { head, v1: v1.added, v1media: v1media && v1media.blob.size, err, before, after };
  })()`);
  ok('backups are saved in format 2 (binary)', r1b.head === 'WS-STUDIO-BACKUP', r1b.head);
  ok('a format 1 backup made before still restores, files included', r1b.v1.projects === 1 && r1b.v1.media === 1 && r1b.v1media === 3, JSON.stringify(r1b));
  ok('a restore that fails half way adds nothing', !!r1b.err && r1b.before === r1b.after, JSON.stringify(r1b));
  const revs = await b.eval(`(async () => {
    const P = await import('/src/studio/projects.js');
    const p = await P.getProject('old-b');
    const a = await P.putProject({ ...p, name: 'Rev test' });
    const c = await P.putProject({ ...p, name: 'Rev test 2' }); // a caller that never saw a's rev (as the autosave)
    const stored = await P.getProject('old-b');
    const listed = (await P.listProjects()).find((x) => x.id === 'old-b');
    return { a: [a.rev, a.baseRev], c: [c.rev, c.baseRev], stored: stored.rev, listed: listed.rev };
  })()`);
  ok('every save records a new revision and the one it replaced (read from storage, not from the caller)', !!revs.a[0] && revs.c[1] === revs.a[0] && revs.c[0] !== revs.a[0] && revs.stored === revs.c[0] && revs.listed === revs.c[0], JSON.stringify(revs));

  // ---------- Files open in another tab.
  const r2 = await b.eval(`(async () => {
    const A = await import('/src/studio/audio.js');
    const { run } = await import('/src/studio/db.js');
    const c = document.createElement('canvas'); c.width = 8; c.height = 8;
    const blob = await new Promise(r => c.toBlob(r, 'image/png'));
    const id = await A.putMedia(blob, 'unsaved.png');
    const rec = await A.getMedia(id);
    await run('media', 'readwrite', s => s.put({ ...rec, created: Date.now() - 2 * 3600e3 })); // added two hours ago, never saved
    localStorage.setItem('ws.studio.inuse.othertab', JSON.stringify({ at: Date.now(), ids: [id] }));
    await A.sweepMedia();
    const kept = !!(await A.getMedia(id));
    const why = await A.deleteMediaSafely(id);
    localStorage.setItem('ws.studio.inuse.othertab', JSON.stringify({ at: Date.now() - 5 * 60e3, ids: [id] })); // that tab has gone
    await A.sweepMedia();
    const gone = !(await A.getMedia(id));
    return { kept, why, gone, cleared: localStorage.getItem('ws.studio.inuse.othertab') === null };
  })()`);
  ok("an unsaved file another open tab uses isn't cleaned up", r2.kept);
  ok('and Delete says why it is kept', /another Studio tab/.test(r2.why || ''), r2.why);
  ok('once that tab is gone, the cleanup works as before', r2.gone && r2.cleared);
  ok('this tab says which files it uses', await b.eval(`Object.keys(localStorage).some(k => k.startsWith('ws.studio.inuse.') && k !== 'ws.studio.inuse.othertab')`));

  // ---------- JPEG, transparent PNG.
  await b.eval(`localStorage.setItem('ws.studio.backdrop', 'plain'); localStorage.setItem('ws.studio.roads', 'false')`);
  await pickGraphic('Highs and lows');
  await b.waitFor(`[...document.querySelectorAll('button')].some(x => x.textContent.trim() === 'Save image' && !x.disabled)`, 90000);
  ok('transparent PNG is offered only once the piece is all your elements', await b.eval(`document.querySelector('select[aria-label="Image file type"] option[value=transparent]').disabled`));
  await setSelect('Image file type', 'jpeg');
  await clickText('button', 'Save image');
  const jpg = await waitFile(/\.jpg$/);
  const jb = jpg ? readFileSync(`${DL}/${jpg}`) : null;
  ok('saved as JPEG', !!jb && jb[0] === 0xff && jb[1] === 0xd8, jpg || 'none');
  await clickText('button', 'Edit full design');
  await b.sleep(1200);
  ok('after Customize layout, transparent PNG can be chosen', !(await b.eval(`document.querySelector('select[aria-label="Image file type"] option[value=transparent]').disabled`)));
  await setSelect('Image file type', 'transparent');
  await clickText('button', 'Save image');
  const tp = await waitFile(/-transparent\.png$/);
  let alpha = null;
  if (tp) {
    const data = readFileSync(`${DL}/${tp}`).toString('base64');
    alpha = await b.eval(`new Promise(r => { const i = new Image(); i.onload = () => { const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d'); g.drawImage(i, 0, 0); const corner = g.getImageData(2, 2, 1, 1).data[3]; const credit = g.getImageData(0, i.height - 60, i.width, 40).data; let solid = 0; for (let k = 3; k < credit.length; k += 4) if (credit[k] > 120) solid++; r({ corner, solid }); }; i.src = 'data:image/png;base64,${data}'; })`);
  }
  ok('the transparent PNG has no background, and its words are kept (the credit at its own 60% opacity)', alpha && alpha.corner === 0 && alpha.solid > 200, JSON.stringify(alpha));
  const shown = await b.eval(`(() => { __studio.drawAt(0); const d = document.querySelector('[aria-label=Preview] canvas').getContext('2d').getImageData(2, 2, 1, 1).data; return d[3]; })()`);
  ok('the preview keeps its background', shown === 255);
  await setSelect('Image file type', 'png');
  for (let i = 0; i < 12 && !(await b.eval(`__studio.comp().elements.some(e => e.type === 'template')`)); i++) {
    await b.key('z', { modifiers: 2 });
    await b.sleep(400);
  }

  // ---------- Batches: locked, cancellable, summarized.
  const before = files().length;
  await clickText('button', 'This graphic in every shape');
  await b.waitFor(`!!document.querySelector('[role=dialog][aria-label=Saving]')`, 10000).catch(() => {});
  const locked = await b.eval(`!!document.querySelector('[role=dialog][aria-label=Saving]')`);
  await b.eval(`[...document.querySelectorAll('[role=dialog][aria-label=Saving] button')].find(x => x.textContent.trim() === 'Cancel').click()`);
  await b.waitFor(`!document.querySelector('[role=dialog][aria-label=Saving]')`, 60000).catch(() => {});
  await b.sleep(800);
  const said = await b.eval(`document.body.innerText.includes('Cancelled. Nothing was saved')`);
  ok('a batch locks Studio while it runs, and Cancel stops it with nothing saved', locked && said && files().length === before, `locked ${locked}, message ${said}`);
  await clickText('button', 'This graphic in every shape');
  await b.waitFor(`!document.querySelector('[role=dialog][aria-label=Saving]') && document.body.innerText.includes('of 4 made')`, 180000).catch(() => {});
  const zip = await waitFile(/every-shape\.zip$/, 30000);
  ok('a whole batch ends with a summary', !!zip && (await b.eval(`document.body.innerText.includes('4 of 4 made')`)), `${zip}; ${await status()}`.slice(0, 200));

  // ---------- A map product kept as it was.
  await b.eval(`[...document.querySelectorAll('[role=tab]')].find(x => x.textContent === 'Elements').click()`);
  await b.sleep(200);
  await b.eval(`[...document.querySelectorAll('button')].find(x => x.title === 'Add: Map').click()`);
  await b.sleep(500);
  const mapId = await b.eval(`__studio.comp().elements.filter(e => e.type === 'map').pop().id`);
  await b.eval(`__studio.compEditor.actions.select([${JSON.stringify(mapId)}])`);
  await b.sleep(300);
  await setSelect('Add an official product', 'spc-cat-1');
  await b.waitFor(`[...document.querySelectorAll('button')].some(x => x.textContent.trim() === 'Keep this version' && !x.disabled)`, 60000).catch(() => {});
  const canKeep = await b.eval(`[...document.querySelectorAll('button')].some(x => x.textContent.trim() === 'Keep this version' && !x.disabled)`);
  if (!canKeep) results.push(`SKIP keeping a product: the SPC outlook didn't load (${await status()})`.slice(0, 200));
  else {
    const creditLive = await b.eval(`[...document.querySelectorAll('[role=status]')].map(x => x.innerText).find(t => /Storm Prediction Center/.test(t)) || ''`);
    await clickText('button', 'Keep this version');
    await b.waitFor(`!!__studio.comp().elements.find(e => e.id === ${JSON.stringify(mapId)})?.map.layers[0].pin`, 10000).catch(() => {});
    const pin = await b.eval(`__studio.comp().elements.find(e => e.id === ${JSON.stringify(mapId)}).map.layers[0].pin`);
    const rec = pin ? await b.eval(`import('/src/studio/snapshots.js').then(m => m.getSnapshot(${JSON.stringify(pin)})).then(r => ({ items: r.items.length, refId: r.refId }))`) : null;
    ok('"Keep this version" keeps the product as it is now', !!rec && rec.refId === 'spc-cat-1' && rec.items > 0, JSON.stringify(rec));
    await b.waitFor(`document.body.innerText.includes('Kept as it was')`, 30000).catch(() => {});
    const creditKept = await b.eval(`[...document.querySelectorAll('[role=status]')].map(x => x.innerText).find(t => /Storm Prediction Center/.test(t)) || ''`);
    ok('the kept version shows, with the same issue time in its credit', creditKept === creditLive && (await b.eval(`document.body.innerText.includes('Kept as it was')`)), creditKept.slice(0, 120));
    // It comes from the kept copy, not the source: no network needed.
    const fromStore = await b.eval(`import('/src/studio/snapshots.js').then(m => m.loadSnapshot(${JSON.stringify(pin)})).then(d => d.items.length + ' ' + (d.pinnedAt > 0))`);
    ok('loaded from the kept copy', /^\d+ true$/.test(fromStore) && fromStore.split(' ')[0] === String(rec.items), fromStore);
    await clickText('button', 'Use the newest');
    await b.sleep(400);
    ok('"Use the newest" goes back to live', !(await b.eval(`__studio.comp().elements.find(e => e.id === ${JSON.stringify(mapId)}).map.layers[0].pin`)));
  }

  // ---------- A video can be cancelled.
  await b.eval(`(() => { const E = __studio.compEditor; E.actions.select(__studio.comp().elements.filter(e => e.type === 'map').map(e => e.id)); E.actions.remove(); })()`);
  await b.sleep(300);
  await b.eval(`[...document.querySelectorAll('[role=tab]')].find(x => x.textContent === 'Templates').click()`);
  await b.sleep(300);
  await clickText('[role=tab]', 'Video');
  await b.eval(`[...document.querySelectorAll('nav button')].find(x => x.querySelector('span')?.textContent === 'Top 3 tornado-warned states').click()`);
  await b.waitFor(`[...document.querySelectorAll('button')].some(x => x.textContent.trim() === 'Save video' && !x.disabled)`, 90000);
  const vBefore = files().length;
  await clickText('button', 'Save video');
  await b.waitFor(`[...document.querySelectorAll('button')].some(x => /Making video/.test(x.textContent))`, 20000).catch(() => {});
  await b.sleep(1500);
  const making = await b.eval(`!!document.querySelector('[aria-label="Cancel saving"]')`);
  if (!making) results.push(`FAIL the video didn't start: ${(await status()).slice(0, 300)}`);
  else await b.eval(`document.querySelector('[aria-label="Cancel saving"]').click()`);
  await b.waitFor(`document.body.innerText.includes('Cancelled. Nothing was saved.')`, 30000).catch(() => {});
  await b.sleep(1000);
  ok('Cancel stops a video being made, with nothing saved', (await b.eval(`document.body.innerText.includes('Cancelled. Nothing was saved.')`)) && files().length === vBefore);

  const errs = b.errors.filter((e) => !String(e).includes('OneSignal'));
  ok('no page errors', errs.length === 0, errs.slice(0, 2).join(' | '));
} catch (err) {
  results.push(`FAIL crashed: ${err.stack || err.message}`);
} finally {
  b.close();
}
console.log(results.join('\n'));
