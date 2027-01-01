// The tornado warnings post (src/warnings/post.js): the stats box's own look and wording.
// - A post with no stats box settings draws exactly as it did before they existed: every canvas
//   command, compared with a baseline recorded from that code
//   (scripts/fixtures/warning-post-baseline.json; node scripts/test-warning-post.mjs --record).
// - The numbers and the "not confirmed tornadoes" note stay whatever the settings.
// Run: node scripts/test-warning-post.mjs
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';

// The module as the site builds it (its imports have no file extensions, which Node alone can't follow).
const dir = mkdtempSync(join(tmpdir(), 'ws-warning-post-'));
const load = async (entry) => {
  const out = join(dir, `${entry.replace(/\W/g, '_')}.mjs`);
  await build({ entryPoints: [entry], bundle: true, format: 'esm', platform: 'node', outfile: out, logLevel: 'error', banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" } });
  return import(pathToFileURL(out).href);
};
const post = await load('src/warnings/post.js');

// A canvas that writes down every command and setting; text is as wide as its letters times its size.
function recorder() {
  const log = [];
  const state = {};
  const ctx = new Proxy(state, {
    get(t, k) {
      if (k === 'measureText') return (s) => ({ width: String(s).length * parseFloat(/([\d.]+)px/.exec(t.font || '10px')[1]) * 0.5 });
      if (k === 'createLinearGradient') return (...a) => { log.push(['gradient', ...a]); return { addColorStop: (...b) => log.push(['stop', ...b]) }; };
      if (k in t) return t[k];
      return (...a) => { log.push([k, ...a]); };
    },
    set(t, k, v) { t[k] = v; log.push(['=', k, typeof v === 'object' ? 'gradient' : v]); return true; },
  });
  return { canvas: { width: 0, height: 0, getContext: () => ctx }, log };
}
const NOW = new Date(2027, 0, 1, 12);
const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const nation = {
  period: { kind: 'year', year: 2026 }, now: NOW, state: '', count: 3226, officeName: (x) => x,
  stats: { byState: [['IL', 338], ['MO', 257], ['OK', 197], ['IA', 150]], byOffice: [['ILX', 142]], busiestDay: { day: '2026-04-17', count: 150 }, bars: months.map((m, i) => ({ label: m, count: i * 40 })) },
};
const state = { ...nation, state: 'IL', count: 338, stats: { ...nation.stats, byState: [['IL', 338]] } };
const quiet = { ...nation, count: 1, stats: { byState: [], byOffice: [], busiestDay: null, bars: nation.stats.bars } };
const SIZES = [{ id: 'square', w: 1080, h: 1080 }, { id: 'wide', w: 1200, h: 675 }, { id: 'tall', w: 1080, h: 1350 }, { id: 'vertical', w: 1080, h: 1920 }];
const FONT = { head: 'Head', body: 'Body' };
const RED = { enabled: true, name: 'A Name', link: '', primary: '#0b1220', accent: '#ff0000' };
const draw = (info, over = {}) => {
  const r = recorder();
  const boxes = post.drawPost(r.canvas, null, info, { size: SIZES[0], style: post.STYLES[0], font: FONT, headline: 'H', subline: 'S', stats: true, chart: true, brand: null, logoImg: null, moves: {}, header: {}, ...over });
  return { ...r, boxes, words: r.log.filter((c) => c[0] === 'fillText').map((c) => c[1]) };
};

// ---------- As before.
const cases = {};
for (const size of SIZES) for (const style of post.STYLES) for (const [who, info] of Object.entries({ nation, state, quiet })) for (const [b, brand] of [['plain', null], ['red', RED]]) for (const [o, on] of [['both', {}], ['stats', { chart: false }], ['chart', { stats: false }], ['moved', { moves: { stats: { px: 0.3, py: 0.3, s: 1.4 } } }]]) {
  const r = draw(info, { size, style, brand, ...on });
  const edges = post.coveredEdges(info, size, style.id, { stats: on.stats !== false, chart: on.chart !== false }, {});
  cases[`${size.id} ${style.id} ${who} ${b} ${o}`] = createHash('sha256').update(JSON.stringify([r.log, r.boxes, edges])).digest('hex').slice(0, 16);
}
const FILE = new URL('./fixtures/warning-post-baseline.json', import.meta.url);
if (process.argv.includes('--record')) {
  writeFileSync(FILE, `${JSON.stringify(cases, null, 1)}\n`);
  console.log(`${Object.keys(cases).length} drawings recorded`);
  rmSync(dir, { recursive: true, force: true });
  process.exit(0);
}

let passed = 0;
const failures = [];
const test = async (name, fn) => {
  try {
    await fn();
    passed++;
  } catch (e) {
    failures.push([name, e]);
  }
};
const box = await load('src/warnings/statsBox.js');
const { contrast } = await load('src/brand/brand.js');
const drafts = await load('src/posts/drafts.js');
const NOTE = 'Warnings issued, not confirmed tornadoes.';

await test('with no box settings, every post draws exactly as before', () => {
  const was = JSON.parse(readFileSync(FILE, 'utf8'));
  assert.deepEqual(Object.keys(cases), Object.keys(was));
  assert.deepEqual(Object.keys(was).filter((k) => was[k] !== cases[k]), []);
});
await test('empty settings are the same as none', () => {
  assert.deepEqual(draw(nation, { box: {}, boxText: {} }).log, draw(nation).log);
});
await test('the viewer\'s words are drawn, and the numbers stay the page\'s', () => {
  const { words } = draw(nation, { boxText: { line: 'warnings this year', busiest: 'Worst day', most: 'Top states' } });
  for (const w of ['warnings this year', 'Worst day', 'Top states', '3,226', 'Apr 17 (150)', '43', 'IL 338 · MO 257 · OK 197', NOTE].filter((x) => x !== '43')) assert.ok(words.includes(w), w);
  assert.ok(!words.includes('tornado warnings issued') && !words.includes('Busiest day'));
});
await test('a hidden line is gone and the box is shorter by it; the map is framed for that', () => {
  const a = draw(nation);
  const b = draw(nation, { box: { hide: { states: true } } });
  assert.ok(a.words.includes('States') && !b.words.includes('States'));
  assert.equal(a.boxes.stats.h - b.boxes.stats.h, 30);
  const e = (o) => post.coveredEdges(nation, { w: 1080, h: 1920 }, 'spectrum', { stats: true, chart: false, ...o }, {}).bottom;
  assert.equal(e({}) - e({ box: { hide: { states: true } } }), 53 - 23);
});
await test('the line under the number can be left empty, without a gap', () => {
  const a = draw(nation);
  const b = draw(nation, { boxText: { line: '  ' } });
  assert.equal(a.boxes.stats.h - b.boxes.stats.h, 24);
});
await test('the note stays and can be read, whatever the settings', () => {
  for (const bgColor of ['#0b1220', '#ffffff', '#facc15', '#94a3b8', '#7f1d1d']) for (const labelColor of ['', bgColor]) {
    const c = box.statsColors(box.statsStyle({ bgColor, labelColor }), { number: '#38bdf8' });
    assert.ok(contrast(c.note, bgColor) >= 2.5, `${c.note} on ${bgColor}: ${contrast(c.note, bgColor)}`);
  }
  const hideAll = draw(nation, { box: { hide: { busiest: true, states: true, most: true }, bgOpacity: 0 }, boxText: { line: '' } });
  assert.ok(hideAll.words.includes(NOTE) && hideAll.words.includes('3,226'));
});
await test('a shadow behind the words on a see-through box ends with the box', () => {
  const { log } = draw(nation, { box: { bgOpacity: 0.3 } });
  const dark = (c) => c[1] === 'shadowColor' && c[2] === 'rgba(0,0,0,0.9)'; // (the header sets its own, clear one)
  const at = log.findIndex(dark);
  assert.ok(at > 0);
  const since = log.slice(at);
  assert.ok(since.findIndex((c) => c[0] === 'restore') < since.findIndex((c) => c[1] === 'By month'));
  assert.ok(!draw(nation).log.some(dark));
});
await test('the longest words stay inside the box, in every size', () => {
  const W = 'W'.repeat(box.LABEL_MAX);
  for (const size of SIZES) {
    const r = draw(nation, { size, boxText: { line: 'W'.repeat(box.LINE_MAX), busiest: W, states: W, most: W } });
    const u = Math.min(size.w, size.h * 1.15) / 1080;
    const w = Math.round(Math.min(470 * u, size.w * 0.48));
    let font = '';
    let inBox = false;
    for (const c of r.log) {
      if (c[0] === '=' && c[1] === 'font') font = c[2];
      if (c[0] === 'translate') inBox = !inBox && Math.abs(c[1] - r.boxes.stats.x) < 1e-6 && Math.abs(c[2] - r.boxes.stats.y) < 1e-6;
      if (c[0] === 'restore') inBox = false;
      if (inBox && c[0] === 'fillText') assert.ok(c[2] + c[1].length * parseFloat(/([\d.]+)px/.exec(font)[1]) * 0.5 <= w + 1, `${size.id}: ${c[1]}`);
    }
  }
});
await test('drafts and templates keep the look of the box, never its wording', () => {
  const kept = drafts.designOnly({ box: { bgColor: '#ffffff' }, boxText: { line: 'x' }, styleId: 'clean' });
  assert.deepEqual(kept, { box: { bgColor: '#ffffff' }, styleId: 'clean' });
});

rmSync(dir, { recursive: true, force: true });
for (const [name, e] of failures) console.log(`FAIL ${name}\n  ${e.message.split('\n').slice(0, 8).join('\n  ')}`);
console.log(`\n${passed} passed, ${failures.length} failed`);
process.exit(failures.length ? 1 : 0);
