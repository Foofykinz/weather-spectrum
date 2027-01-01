// The onion command center's post logic (src/studio/onion/model.js): what a post says from the
// weather, where things go, and what's refused. No DOM, no network.   node scripts/test-onion.mjs
import assert from 'node:assert/strict';
import { newPost, writePost, spcLines, holidayOf, whoseDay, dateWords, targetsOf, pointIn, insideRing, cameraOf, layoutPost, clusterOf, sourceLine, captionOf, readPost, letterColor, SHAPES, KINDS } from '../src/studio/onion/model.js';
import { lonLatToWorld, worldToFrame, frameToWorld } from '../src/studio/projection.js';

let passed = 0;
let failed = 0;
const test = (name, fn) => {
  try {
    fn();
    passed++;
    console.log(`PASS ${name}`);
  } catch (e) {
    failed++;
    console.log(`FAIL ${name}: ${e.message}`);
  }
};
const NOW = new Date('2026-12-23T18:00:00Z');
const box = (w, s, e, n) => [[w, s], [e, s], [e, n], [w, n], [w, s]].map(lonLatToWorld);
const area = (...rings) => ({ rings, outers: rings, fill: '#c5a393', stroke: '#000', hatch: 0 });
const measure = (line, px) => line.length * px * 0.42;
const none = { spc: null, wind: null, alerts: {}, nhc: null };
const south = box(-93, 29, -83, 32);
const north = box(-90, 36, -85, 42);
const spc = (more = {}) => ({ kind: 'torn', day: 1, max: 10, hatched: true, valid: NOW, areas: [area(box(-94, 28.5, -82, 43)), area(south, north)], targets: targetsOf([south, north]), ...more });
const layout = (post, scene, shape = post.shape) => {
  const size = SHAPES[shape];
  const cam = cameraOf({ ...post, shape }, scene, size);
  return { ...layoutPost(post, scene, size, cam, measure), size, cam };
};

test('dates, days and holidays as Alex writes them, in Central time', () => {
  assert.equal(dateWords(NOW), 'DECEMBER 23');
  assert.deepEqual([1, 2, 3, 4, 11, 12, 13, 21, 22, 30].map((d) => dateWords(new Date(Date.UTC(2027, 0, d, 18)), true)), ['1ST', '2ND', '3RD', '4TH', '11TH', '12TH', '13TH', '21ST', '22ND', '30TH'].map((x) => `JANUARY ${x}`));
  assert.equal(dateWords(new Date('2027-01-01T03:00:00Z')), 'DECEMBER 31'); // 9 PM the evening before
  assert.equal(whoseDay(NOW, NOW), "TODAY'S");
  assert.equal(whoseDay(new Date('2026-12-24T13:00:00Z'), NOW), "TOMORROW'S");
  assert.equal(whoseDay(new Date('2026-12-25T13:00:00Z'), NOW), "FRIDAY'S");
  assert.equal(holidayOf(new Date('2027-01-01T18:00:00Z')), "NEW YEAR'S");
  assert.equal(holidayOf(new Date('2026-11-26T18:00:00Z')), 'THANKSGIVING');
  assert.equal(holidayOf(new Date('2026-11-25T18:00:00Z')), null);
});
test('words never go past the outlook: "strong" only with a hatched area', () => {
  for (const max of [2, 5, 10, 15, 30]) {
    assert.ok(!spcLines(spc({ max, hatched: false })).some((l) => /STRONG/.test(l)), `${max}`);
    assert.match(spcLines(spc({ max, hatched: true }))[0], /STRONG TORNADO/);
  }
  assert.ok(spcLines(spc({ max: 2, hatched: false }))[0].startsWith('LOW END'));
  assert.ok(!spcLines(spc({ max: 10 })).some((l) => l.startsWith('LOW END')));
  assert.deepEqual(spcLines({ ...spc(), areas: [] }), []);
});
test('tornado post: his headline, one box, an arrow into each area', () => {
  const p = writePost(newPost('tornado'), { ...none, spc: spc() }, NOW);
  assert.deepEqual(p.texts.map((t) => t.text), ["TODAY'S TORNADO THREAT\nDECEMBER 23", 'A STRONG TORNADO\nPOSSIBLE']);
  assert.equal(p.arrows.length, 2);
  for (const a of p.arrows) assert.ok([south, north].some((r) => insideRing(r, ...lonLatToWorld(a.to))));
});
test('with no outlook loaded, or an empty one, a post claims nothing about the weather', () => {
  for (const kind of KINDS.map((k) => k.id))
    for (const scene of [none, { ...none, spc: spc({ areas: [], targets: [], max: 0, hatched: false }) }]) {
      const p = writePost(newPost(kind), scene, NOW);
      assert.deepEqual(p.texts.map((t) => t.role), ['headline'], kind);
      assert.equal(p.arrows.length, 0);
    }
});
test('tropical: special only out of season; an old outlook is not used', () => {
  const nhc = { areas: [{ level: 'low', prob: '10%', rings: [box(-50, 20, -40, 30)], target: [-45, 25] }], current: true, show: true, issuedText: 'issued Dec 28' };
  const p = writePost(newPost('tropical'), { ...none, nhc }, NOW);
  assert.deepEqual(p.texts.map((t) => t.text), ['SPECIAL TROPICAL\nOUTLOOK', 'Low: 10% Chance Of Development']);
  assert.equal(writePost(newPost('tropical'), { ...none, nhc }, new Date('2026-08-20T12:00:00Z')).texts[0].text, 'TROPICAL\nOUTLOOK');
  assert.equal(writePost(newPost('tropical'), { ...none, nhc: { ...nhc, current: false } }, NOW).texts.length, 1);
});
test('winter: names the state most of it is in, labels each warning in its color, and only what is in effect', () => {
  const a = (event, color, x, state) => ({ event, color, areas: [area(box(x, 38, x + 1, 39)), area(box(x, 40, x + 1, 41))].map((q) => ({ ...q, state })) });
  const alerts = { 'Winter Storm Warning': a('Winter Storm Warning', '#FF69B4', -122, 'California'), 'Blizzard Warning': a('Blizzard Warning', '#FF4500', -120, 'California') };
  const p = writePost(newPost('winter'), { ...none, alerts }, NOW);
  assert.equal(p.texts[0].text, 'CALIFORNIA WINTER STORM\nDECEMBER 23RD');
  assert.deepEqual(p.texts.slice(1).map((t) => [t.text, t.color]), [['BLIZZARD WARNINGS', '#ff1a1a'], ['WINTER STORM WARNINGS', '#f22fe8']]);
  // Two storms far apart: framed on the one with more.
  alerts['Blizzard Warning'] = a('Blizzard Warning', '#FF4500', -70, 'Maine');
  alerts['Winter Storm Warning'].areas.push({ ...area(box(-121, 39, -120, 40)), state: 'California' });
  assert.equal(clusterOf(newPost('winter'), { alerts }).state, 'California');
  assert.ok(!clusterOf(newPost('winter'), { alerts }).targets['Blizzard Warning']);
});
test('layout: in every shape the headline is at the top, nothing overlaps or leaves the picture, arrows end on their place', () => {
  const scene = { ...none, spc: spc(), wind: spc({ kind: 'wind' }) };
  for (const kind of ['tornado', 'closeup'])
    for (const shape of Object.keys(SHAPES)) {
      const p = { ...writePost(newPost(kind), scene, NOW), shape };
      const L = layout(p, scene, shape);
      assert.equal(L.texts.length, 2);
      const [h, c] = L.texts.map((t) => t.rect);
      if (shape !== '9x16') assert.equal(h.y, 0, shape);
      assert.ok(Math.abs(h.x + h.w / 2 - L.size.w / 2) < 1);
      for (const r of [h, c]) assert.ok(r.x >= -1 && r.y >= -1 && r.x + r.w <= L.size.w + 1 && r.y + r.h <= L.size.h + 1, `${kind} ${shape}`);
      assert.ok(c.y >= h.y + h.h || c.x >= h.x + h.w || c.x + c.w <= h.x, `${kind} ${shape}: boxes apart`);
      assert.ok(L.arrows.length >= 1, `${kind} ${shape}: an arrow`);
      for (const a of L.arrows) {
        const M = { x: 0, y: 0, w: L.size.w, h: L.size.h };
        assert.ok([south, north].some((r) => insideRing(r, ...frameToWorld(a.to, L.cam, M))), `${kind} ${shape}: the tip is in the weather`);
        // Dragged by hand, a tip stays exactly there.
        const own = p.arrows.find((x) => x.id === a.id);
        const E = layout({ ...p, arrows: [{ ...own, exact: true }] }, scene, shape).arrows[0];
        const want = worldToFrame(lonLatToWorld(own.to), L.cam, M);
        assert.ok(Math.hypot(E.to[0] - want[0], E.to[1] - want[1]) < 0.01);
      }
    }
});
test('layout: a very long line comes down to fit; a text you placed stays where you put it', () => {
  const p = writePost(newPost('blank'), none, NOW);
  p.texts[0].text = 'A VERY LONG HEADLINE THAT SOMEONE PASTED IN WITHOUT ANY LINE BREAKS AT ALL';
  p.texts.push({ id: 'x', role: 'extra', text: 'HERE', box: true, size: 1, x: 0.25, y: 0.7 });
  const L = layout(p, none);
  assert.ok(L.texts[0].rect.w <= L.size.w);
  const r = L.texts[1].rect;
  assert.ok(Math.abs(r.x + r.w / 2 - L.size.w * 0.25) < 0.01 && Math.abs(r.y + r.h / 2 - L.size.h * 0.7) < 0.01);
});
test('a box stretches by hand, never smaller than its words or larger than the picture; one left alone is unchanged', () => {
  const p = writePost(newPost('blank'), none, NOW);
  const box = { id: 'x', role: 'extra', text: 'HERE', box: true, size: 1, x: 0.5, y: 0.6 };
  const at = (more) => layout({ ...p, texts: [...p.texts, { ...box, ...more }] }, none).texts[1];
  const was = at({});
  const big = at({ wide: 2, tall: 1.5 });
  assert.ok(Math.abs(big.rect.w - was.rect.w * 2) < 0.01 && Math.abs(big.rect.h - was.rect.h * 1.5) < 0.01);
  assert.equal(big.block.px, was.block.px);
  const tiny = at({ wide: 0.2, tall: 0.2 });
  assert.ok(tiny.rect.w >= tiny.block.textW && tiny.rect.h >= tiny.block.textH);
  const huge = at({ wide: 6, tall: 6, size: 4 });
  assert.ok(huge.rect.w <= 1080 && huge.rect.h <= 1220);
  // A headline keeps its wide box when it's moved.
  const head = layout({ ...p, texts: [{ ...p.texts[0], x: 0.5, y: 0.5 }] }, none).texts[0].rect;
  assert.ok(Math.abs(head.w - layout(p, none).texts[0].rect.w) < 0.01);
});
test('pictures: placed by their middle in their own proportions; old drafts without any still open', () => {
  const m = { id: 'm', pic: 'p1', ratio: 2, x: 0.5, y: 0.25, w: 0.5, alpha: 1 };
  const good = { ...writePost(newPost('tornado'), { ...none, spc: spc() }, NOW), images: [m] };
  assert.deepEqual(layout(good, { ...none, spc: spc() }).images[0].rect, { x: 270, y: 170, w: 540, h: 270 });
  assert.deepEqual(readPost(good).images, [m]);
  const { images, ...old } = good;
  assert.deepEqual(readPost(old).images, []);
  for (const bad of [{ images: [{ ...m, w: 0 }] }, { images: 'x' }, { images: [{ ...m, pic: 4 }] }, { texts: [{ ...good.texts[0], ink: 'url(x)' }] }, { arrows: [{ ...good.arrows[0], thick: 99 }] }]) assert.equal(readPost({ ...good, ...bad }), null);
});
test('a point in a bent area is inside it', () => {
  const u = [[0, 0], [10, 0], [10, 10], [8, 10], [8, 2], [2, 2], [2, 10], [0, 10], [0, 0]];
  assert.ok(insideRing(u, ...pointIn(u)));
});
test('the source line names only what is on the picture', () => {
  const p = newPost('winter');
  assert.equal(sourceLine(p, none), 'Imagery: USGS');
  assert.match(sourceLine(p, { ...none, spc: spc() }), /Storm Prediction Center/);
  assert.ok(!/National Weather Service/.test(sourceLine(p, { ...none, spc: spc() })));
});
test('copied words, label colors, and damaged drafts', () => {
  assert.equal(captionOf({ texts: [{ text: 'ONE\nTWO' }, { text: ' ' }, { text: 'THREE' }] }), 'ONE TWO\nTHREE');
  assert.equal(letterColor('#FF69B4'), '#ff69b4');
  assert.notEqual(letterColor('#0000FF'), '#0000ff');
  const good = writePost(newPost('tornado'), { ...none, spc: spc() }, NOW);
  assert.ok(readPost(JSON.parse(JSON.stringify(good))));
  for (const bad of [null, {}, { ...good, v: 9 }, { ...good, shape: 'x' }, { ...good, texts: null }, { ...good, view: { w: 'a' } }, { ...good, arrows: [{ to: [1] }] }, { ...good, circles: [{ at: [1, 2], rx: 0, ry: 1 }] }]) assert.equal(readPost(bad), null);
});
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
