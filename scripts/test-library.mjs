// Tests for the design library (src/studio/composition/library): each approved design in
// every shape it ships, on a forecast piece as Studio makes it. Every role placed and on the
// frame, sizes at the shape's own scale, the weather whole in its room, the times split and
// kept whole, locks honored, and Remix's own checks (validateRemix) clean.
// Run: node scripts/test-library.mjs
import assert from 'node:assert/strict';
import { boxIn, sizeIn } from '../src/studio/composition/document.js';
import { LIBRARY, SHAPES, libraryFor, libraryDesign, applyLibraryDesign, roomView } from '../src/studio/composition/library/index.js';
import { validateRemix, layoutProblems } from '../src/studio/composition/remix/validate.js';
import { viewIn, rectIn, weatherExtent, geoBounds } from '../src/studio/composition/remix/views.js';
import { roleOf } from '../src/studio/composition/remix/roles.js';
import { designWith, remixBatch, hasLibrary } from '../src/studio/composition/remix/remix.js';
import { forecast, post, briefing, frame, FRAME_INFO } from './test-remix-fixtures.mjs';
import { startsFor, applyStart, startOf, PLACEHOLDER, reframeStart } from '../src/studio/composition/library/starts.js';
import { wireframe, wireDistance, DISTINCT } from '../src/studio/composition/remix/wireframe.js';
import { startBatch, hasStarts, START_PAGE } from '../src/studio/composition/remix/remix.js';
import { FORECAST_TEMPLATES } from '../src/studio/forecast/model.js';

let passed = 0;
const failures = [];
function test(name, fn) {
  try {
    fn();
    passed++;
    console.log('  ok  ', name);
  } catch (e) {
    failures.push(name);
    console.log('  FAIL', name, '\n       ', e.message);
  }
}

// The weather's bounds as Studio gives them (geoBounds of a forecast's features), inside the fixture's view.
const EXTENTS = { fmap: geoBounds([{ geometry: { type: 'Polygon', coordinates: [[[-101, 34], [-95, 34], [-95, 37.5], [-101, 37.5], [-101, 34]]] } }]) };
const shapesOf = (doc) => [doc.canvas.format, ...Object.keys(doc.variants || {}).filter((f) => f !== doc.canvas.format)];
const byName = (doc, name) => doc.elements.find((e) => e.name === name);
const timesOf = (doc) => doc.elements.filter((e) => e.type === 'validity');
const apply = (doc, id, locks = {}) => applyLibraryDesign(doc, libraryDesign(id), { locks, extents: EXTENTS });
// A piece whose main shape is 16:9 (its other shapes as variants), as one made in 16:9 is.
function wideMain(doc) {
  const f = '16x9';
  const v = doc.variants[f];
  const elements = doc.elements.map((e) => ({ ...e, box: v.boxes[e.id] || e.box, ...(e.type === 'map' && v.views?.[e.id] ? { map: { ...e.map, view: v.views[e.id] } } : {}) }));
  const variants = { '4x5': { size: [doc.canvas.w, doc.canvas.h], k: 1, boxes: Object.fromEntries(doc.elements.map((e) => [e.id, e.box])), views: { fmap: doc.elements.find((e) => e.id === 'fmap').map.view } } };
  for (const g of Object.keys(doc.variants)) if (g !== f) variants[g] = { ...doc.variants[g], k: 1 };
  return { ...doc, canvas: { ...doc.canvas, format: f, w: v.size[0], h: v.size[1] }, elements, variants };
}

console.log('design library');

test('library: three designs, each with all four shapes and the same decor in every shape', () => {
  assert.deepEqual(LIBRARY.map((d) => d.id), ['ladder', 'fullbleed', 'briefing']);
  for (const d of LIBRARY) {
    assert.equal(d.kind, 'forecast');
    assert.ok(d.name && d.blurb, `${d.id}: a name and a blurb for the panel`);
    for (const f of SHAPES) {
      const L = d.shapes[f];
      assert.ok(L, `${d.id} has ${f}`);
      for (const k of ['map', 'title', 'subtitle', 'legend', 'designation', 'valid', 'issued', 'brand', 'credit']) assert.ok(L[k], `${d.id} ${f}: ${k}`);
      assert.deepEqual((L.decor || []).map((x) => x.name), (d.shapes['4x5'].decor || []).map((x) => x.name), `${d.id} ${f}: decor names`);
    }
  }
});

test('libraryFor: a forecast fits every design; other pieces and a forecast without its times do not', () => {
  for (const x of libraryFor(forecast())) assert.ok(x.ok, `${x.design.id}: ${x.why}`);
  assert.equal(libraryFor(post()).length, 0, 'a post has no forecast designs');
  const f = forecast();
  const noTimes = { ...f, elements: f.elements.filter((e) => e.type !== 'validity') };
  for (const x of libraryFor(noTimes)) assert.ok(!x.ok && /times/.test(x.why));
  const twoMaps = { ...f, elements: [...f.elements, { ...byName(f, 'Forecast map'), id: 'fmap2' }] };
  for (const x of libraryFor(twoMaps)) assert.ok(!x.ok && /one forecast map/.test(x.why));
});

for (const main of ['4x5', '16x9']) {
  for (const d of LIBRARY) {
    test(`${d.id} (main shape ${main}): every role placed on the frame in every shape, at the shape's scale; Remix's checks clean`, () => {
      const before = main === '4x5' ? forecast() : wideMain(forecast());
      const { doc, problems } = apply(before, d.id);
      assert.deepEqual(problems, [], JSON.stringify(problems));
      assert.equal(doc.remix.library, d.id);
      assert.equal(doc.remix.recipe, null);
      for (const f of shapesOf(doc)) {
        const [W, H] = sizeIn(doc, f);
        if (f !== doc.canvas.format) assert.equal(doc.variants[f].k, Math.min(W, H) / Math.min(...sizeIn(doc, doc.canvas.format)), `${f}: k`);
        const L = d.shapes[f];
        const want = { title: 'title', 'Second line': 'subtitle', Legend: 'legend', 'Independent forecast': 'designation', 'Your name': 'brand', 'Source credit': 'credit', 'Forecast times': 'valid', 'Issue time': 'issued' };
        for (const [name, key] of Object.entries(want)) {
          const el = name === 'title' ? doc.elements.find((e) => roleOf(e, doc) === 'title') : byName(doc, name);
          assert.ok(el, `${f}: ${name}`);
          const b = boxIn(doc, el, f);
          const r = (v) => Math.round(v * 10) / 10;
          assert.deepEqual([b.x, b.y, b.w, b.h], [r(L[key].x), r(L[key].y), r(L[key].w), r(L[key].h)], `${d.id} ${f}: ${name} in its place`);
          assert.ok(b.x >= 0 && b.y >= 0 && b.x + b.w <= W + 0.5 && b.y + b.h <= H + 0.5, `${d.id} ${f}: ${name} on the frame`);
        }
        // The weather is whole, in the design's room for it.
        const m = doc.elements.find((e) => e.id === 'fmap');
        const mb = boxIn(doc, m, f);
        assert.deepEqual([mb.x, mb.y, mb.w, mb.h], [L.map.box.x, L.map.box.y, L.map.box.w, L.map.box.h]);
        const ext = weatherExtent(viewIn(before, before.elements.find((e) => e.id === 'fmap'), f), boxIn(before, before.elements.find((e) => e.id === 'fmap'), f), EXTENTS.fmap);
        const rr = rectIn(viewIn(doc, m, f), ext, mb);
        const room = L.map.room || L.map.box;
        const t = 2;
        assert.ok(rr.x >= room.x - t && rr.y >= room.y - t && rr.x + rr.w <= room.x + room.w + t && rr.y + rr.h <= room.y + room.h + t, `${d.id} ${f}: weather ${JSON.stringify(rr)} in room ${JSON.stringify(room)}`);
      }
    });
  }
}

test('times: the valid and issue times are split into two bound elements; a second design reuses the issue time', () => {
  const a = apply(forecast(), 'ladder').doc;
  const t = timesOf(a);
  assert.equal(t.length, 2);
  const valid = t.find((e) => !e.libraryPart);
  const issued = t.find((e) => e.libraryPart === 'issued');
  assert.equal(valid.style.part, 'valid');
  assert.equal(issued.style.part, 'issued');
  assert.deepEqual(issued.source, valid.source, 'the issue time reads the same forecast');
  const b = apply(a, 'briefing');
  assert.deepEqual(b.problems, []);
  const t2 = timesOf(b.doc);
  assert.equal(t2.length, 2, 'no second clone');
  assert.equal(t2.find((e) => e.libraryPart).id, issued.id, 'the same issue time');
});

test('times: locked valid times stay whole; an earlier issue time stays while they need it', () => {
  // Locked before any design: shown whole (both parts), no clone made.
  const f = forecast();
  const locked = { ...f, elements: f.elements.map((e) => (e.type === 'validity' ? { ...e, locked: true } : e)) };
  const r = apply(locked, 'ladder');
  // Kept where they were, they can land on the design's legend: then Remix's checks refuse it,
  // naming only the times (nothing else is wrong).
  for (const q of r.problems) assert.ok(['room', 'frame'].includes(q.check) && /Forecast times/.test(q.message), q.message);
  assert.equal(timesOf(r.doc).length, 1);
  assert.deepEqual(timesOf(r.doc)[0], locked.elements.find((e) => e.type === 'validity'));
  // Split by a design, then locked: the issue time is kept, so both times are still shown.
  const a = apply(forecast(), 'ladder').doc;
  const lockedSplit = { ...a, elements: a.elements.map((e) => (e.type === 'validity' && !e.libraryPart ? { ...e, locked: true } : e)) };
  const r2 = apply(lockedSplit, 'fullbleed');
  for (const q of r2.problems) assert.ok(['room', 'frame'].includes(q.check) && /Forecast times/.test(q.message), q.message);
  assert.equal(timesOf(r2.doc).length, 2);
  assert.equal(timesOf(r2.doc).find((e) => e.libraryPart).style.part, 'issued');
  // Without the fix the clone would go and the piece would show no issue time: frameProblems says so.
  const dropped = { ...r2.doc, elements: r2.doc.elements.filter((e) => !e.libraryPart) };
  assert.ok(validateRemix(lockedSplit, dropped, { extents: EXTENTS }).some((q) => q.check === 'frame' && /when it was issued/.test(q.message)));
});

test('recipe Remix after a library design: the issue time is carried and the checks stay clean', () => {
  const a = apply(forecast(), 'ladder').doc;
  const { doc: next, problems } = designWith(a, 'split', null, { extents: EXTENTS });
  assert.deepEqual(problems, []);
  assert.equal(timesOf(next).length, 2);
});

test('locks: Colors keeps the background, colors and map look; Fonts the fonts; Branding the name; Maps the map', () => {
  const f = forecast();
  const was = (doc, name) => byName(doc, name);
  const c = apply(f, 'fullbleed', { colors: true });
  assert.deepEqual(c.problems, []);
  assert.deepEqual(was(c.doc, 'Background').style, was(f, 'Background').style);
  assert.equal(was(c.doc, 'Title').style.color, was(f, 'Title').style.color);
  for (const k of ['basemap', 'look', 'areaOpacity', 'marks']) assert.deepEqual(was(c.doc, 'Forecast map').map[k], was(f, 'Forecast map').map[k], `map ${k}`);
  const t = apply(f, 'briefing', { fonts: true });
  assert.deepEqual(t.problems, []);
  assert.equal(was(t.doc, 'Title').style.font, was(f, 'Title').style.font);
  assert.equal(was(t.doc, 'Forecast map').map.labelFont, was(f, 'Forecast map').map.labelFont);
  const b = apply(f, 'ladder', { branding: true });
  assert.deepEqual(was(b.doc, 'Your name'), was(f, 'Your name'));
  const m = apply(f, 'ladder', { maps: true });
  assert.deepEqual(was(m.doc, 'Forecast map'), was(f, 'Forecast map'));
  assert.deepEqual(m.doc.variants['9x16'].views.fmap, f.variants['9x16'].views.fmap);
  // A locked element stays exactly as it was.
  const lockedTitle = { ...f, elements: f.elements.map((e) => (e.name === 'Title' ? { ...e, locked: true } : e)) };
  assert.deepEqual(was(apply(lockedTitle, 'ladder').doc, 'Title'), was(lockedTitle, 'Title'));
});

test('data: a design changes the map look only; its forecast, layers and bound words are untouched', () => {
  const f = forecast();
  const { doc } = apply(f, 'ladder');
  const m0 = byName(f, 'Forecast map').map;
  const m1 = byName(doc, 'Forecast map').map;
  assert.deepEqual(m1.layers, m0.layers);
  for (const name of ['Title', 'Second line', 'Legend', 'Source credit', 'Independent forecast']) assert.deepEqual(byName(doc, name).source, byName(f, name).source, name);
  // validateRemix refuses a changed layer (the data), however the design is named.
  const bad = { ...doc, elements: doc.elements.map((e) => (e.name === 'Forecast map' ? { ...e, map: { ...e.map, layers: [] } } : e)) };
  assert.ok(validateRemix(f, bad, { extents: EXTENTS }).some((p) => p.check === 'data'));
  // ...but the look a design sets (area opacity, places) is not data.
  const look = { ...doc, elements: doc.elements.map((e) => (e.name === 'Forecast map' ? { ...e, map: { ...e.map, areaOpacity: 0.6, places: null } } : e)) };
  assert.ok(!validateRemix(f, look, { extents: EXTENTS }).some((p) => p.check === 'data'));
});

test('decor: a design replaces earlier unlocked decor, keeps locked decor, and is deterministic but for new ids', () => {
  const f = forecast();
  const a = apply(f, 'ladder').doc;
  const b = apply(a, 'briefing').doc;
  const decorNames = (doc) => doc.elements.filter((e) => e.decor).map((e) => e.name).sort();
  assert.deepEqual(decorNames(b), ['Accent', 'Rule']);
  const strip = (doc) => JSON.stringify(doc.elements.map((e) => ({ ...e, id: e.decor || e.libraryPart ? '' : e.id })));
  assert.equal(strip(apply(f, 'ladder').doc), strip(apply(f, 'ladder').doc));
  const keep = { ...a, elements: a.elements.map((e) => (e.name === 'Fade (top)' ? { ...e, locked: true } : e)) };
  assert.ok(apply(keep, 'briefing').doc.elements.some((e) => e.name === 'Fade (top)'));
  // No box is left behind for removed decor.
  for (const f2 of Object.keys(b.variants)) for (const id of Object.keys(b.variants[f2].boxes || {})) assert.ok(b.elements.some((e) => e.id === id), `${f2}: box for ${id}`);
});

test('Remix: a forecast gets the approved designs; Automatic layouts and other pieces the recipes', () => {
  const f = forecast();
  assert.ok(hasLibrary(f));
  assert.ok(!hasLibrary(post()));
  const ex = remixBatch(f, { intensity: 'explore', extents: EXTENTS }, 6);
  assert.equal(ex.source, 'library');
  assert.deepEqual(ex.candidates.map((c) => c.library), ['ladder', 'fullbleed', 'briefing']);
  for (const c of ex.candidates) assert.deepEqual(validateRemix(f, c.doc, { extents: EXTENTS }), [], c.label);
  assert.equal(remixBatch(f, { source: 'recipes', extents: EXTENTS }, 3).source, 'recipes');
  assert.equal(remixBatch(post(), {}, 3).source, 'recipes');
  // Element Remix is the same for every piece.
  assert.ok(!remixBatch(f, { level: 'element', selection: ['fmap'] }, 3).candidates.some((c) => c.library));
});

test('Remix: Transform and Explore offer the other designs; Refine the piece’s own, only when edited since', () => {
  const a = apply(forecast(), 'fullbleed').doc;
  assert.deepEqual(remixBatch(a, { intensity: 'transform', extents: EXTENTS }).candidates.map((c) => c.library), ['ladder', 'briefing']);
  const asIs = remixBatch(a, { intensity: 'refine', extents: EXTENTS });
  assert.equal(asIs.candidates.length, 0);
  assert.match(asIs.why, /Full bleed|as approved/);
  const edited = { ...a, elements: a.elements.map((e) => (e.name === 'Title' ? { ...e, box: { ...e.box, x: e.box.x + 30 } } : e)) };
  const r = remixBatch(edited, { intensity: 'refine', extents: EXTENTS });
  assert.equal(r.candidates.length, 1);
  assert.equal(r.candidates[0].library, 'fullbleed');
  assert.deepEqual(byName(r.candidates[0].doc, 'Title').box, byName(a, 'Title').box);
  assert.match(remixBatch(forecast(), { intensity: 'refine', extents: EXTENTS }).why, /Explore or Transform first/);
});

test('Remix: Layout keeps the piece’s colors and fonts; locks reach the design', () => {
  const f = forecast();
  for (const c of remixBatch(f, { level: 'layout', extents: EXTENTS }).candidates) {
    assert.deepEqual(byName(c.doc, 'Background').style, byName(f, 'Background').style);
    assert.equal(byName(c.doc, 'Title').style.font, byName(f, 'Title').style.font);
    assert.equal(byName(c.doc, 'Title').style.color, byName(f, 'Title').style.color);
  }
  for (const c of remixBatch(f, { locks: { branding: true }, extents: EXTENTS }).candidates) assert.deepEqual(byName(c.doc, 'Your name'), byName(f, 'Your name'));
});

test('views: a design applied again frames the same view; with no known weather the map keeps its own', () => {
  const a = apply(forecast(), 'ladder').doc;
  const b = apply(a, 'ladder').doc;
  for (const f of ['1x1', '9x16', '16x9']) assert.deepEqual(b.variants[f].views.fmap, a.variants[f].views.fmap, f);
  assert.deepEqual(byName(b, 'Forecast map').map.view, byName(a, 'Forecast map').map.view);
  const f0 = forecast();
  const n1 = applyLibraryDesign(f0, libraryDesign('fullbleed')).doc;
  const n2 = applyLibraryDesign(n1, libraryDesign('briefing')).doc;
  assert.deepEqual(byName(n2, 'Forecast map').map.view, byName(f0, 'Forecast map').map.view);
  for (const f of ['1x1', '9x16', '16x9']) assert.deepEqual(n2.variants[f].views.fmap, f0.variants[f].views.fmap, f);
});

test('roomView: the extent lands centred in the room at the asked fill', () => {
  const ext = { w: -103, e: -90, s: 31, n: 40 };
  const box = { x: 0, y: 300, w: 1080, h: 700 };
  const room = { x: 40, y: 360, w: 800, h: 500 };
  const v = roomView(ext, box, room, 0.8);
  const r = rectIn(v, ext, box);
  assert.ok(Math.abs(r.x + r.w / 2 - (room.x + room.w / 2)) < 1 && Math.abs(r.y + r.h / 2 - (room.y + room.h / 2)) < 1, JSON.stringify(r));
  assert.ok(Math.abs(Math.max(r.w / room.w, r.h / room.h) - 0.8) < 0.01);
});

// ---------- Starting points (library/starts.js): Severe risk's six.
const SEV = startsFor('pSevere');
const WEATHER = { w: -101, e: -95, s: 34, n: 37.5 };
const start = (doc, id, opts = {}) => applyStart(doc, SEV.find((d) => d.id === id), { weather: WEATHER, ...opts });
const startEls = (doc) => ({ head: doc.elements.find((e) => e.startRole === 'headline'), desc: doc.elements.find((e) => e.startRole === 'description') });

// (2026-12-08: the six approved for Severe risk were given to the other graphics; this test
// checked that Rain totals had none, and now checks a template that still has none.)
// The approved six first, unchanged and in their order; then the ten added with them (library/graphicStarts2.js).
const SIX = ['clean', 'cinematic', 'contemporary', 'dramatic', 'minimalist', 'broadcast'];
const TEN = ['editorial', 'technical', 'infographic', 'photographic', 'retro', 'highImpact', 'geographic', 'luxury', 'split', 'documentary'];
test('starting points: the sixteen for every graphic made of template parts and every custom forecast, none for templates without them', () => {
  assert.deepEqual(SEV.map((d) => d.id), [...SIX, ...TEN]);
  for (const t of ['pRain', 'pFlood', 'pSnow', 'pTemps', 'bAlerts', 'bThreat', 'bSat', 'bRadar', 'bTracks']) assert.equal(startsFor(t), SEV, t);
  for (const t of FORECAST_TEMPLATES.map((x) => x.id)) assert.equal(startsFor(t), SEV, t);
  assert.deepEqual(startsFor('live'), []);
  assert.ok(hasStarts(post(), 'pSevere') && hasStarts(post(), 'pRain') && hasStarts(briefing(0), 'bAlerts') && !hasStarts(post(), 'live'));
  // A template's starting points need its own kind of map: a forecast's drawing, a graphic's data.
  assert.ok(hasStarts(forecast(), 'fSevere') && !hasStarts(forecast(), 'pSevere') && !hasStarts(post(), 'fSevere'));
});

// (2026-12-09, L7: the template's second line is its time, and stays shown, in the design's tag
// place: a starting point never leaves a graphic without saying when. Before, it was hidden too.)
test('starting points: placeholders added; the template words hidden (kept, bound), never deleted; its time kept', () => {
  const base = post();
  const { doc, problems } = start(base, 'clean');
  assert.deepEqual(problems, []);
  const { head, desc } = startEls(doc);
  assert.equal(head.text, PLACEHOLDER.headline);
  assert.equal(desc.text, PLACEHOLDER.description);
  assert.equal(roleOf(head, doc), 'title');
  assert.equal(roleOf(desc, doc), 'subtitle');
  for (const e of base.elements) assert.ok(doc.elements.some((x) => x.id === e.id), `kept ${e.name}`);
  for (const e of doc.elements.filter((x) => ['title', 'fact'].includes(x.source?.template))) assert.ok(e.hidden && e.startHidden, e.name);
  const time = doc.elements.find((x) => x.source?.template === 'subtitle');
  assert.ok(time && !time.hidden, 'the second line (its time) shown');
  for (const f of shapesOf(doc)) assert.deepEqual(boxIn(doc, time, f), SEV.find((d) => d.id === 'clean').shapes[f].fc.badge, `${f}: in the tag's place`);
  assert.equal(startOf(doc), 'clean');
});

test('starting points: every part placed on the frame in every shape, the background filling it', () => {
  for (const d of SEV) {
    const { doc } = start(post(), d.id);
    for (const f of shapesOf(doc)) {
      const [W, H] = sizeIn(doc, f);
      for (const e of doc.elements.filter((x) => !x.hidden && x.type !== 'template')) {
        const b = boxIn(doc, e, f);
        assert.ok(b.x >= -0.5 && b.y >= -0.5 && b.x + b.w <= W + 0.5 && b.y + b.h <= H + 0.5, `${d.id} ${f} ${e.name} ${JSON.stringify(b)}`);
      }
      const bg = doc.elements.find((e) => e.role === 'background');
      assert.deepEqual(boxIn(doc, bg, f), { x: 0, y: 0, w: W, h: H }, `${d.id} ${f} background`);
    }
  }
});

test('starting points: the weather framed whole in each shape’s room', () => {
  for (const d of SEV) {
    const { doc } = start(post(), d.id);
    const map = doc.elements.find((e) => e.type === 'map');
    for (const f of shapesOf(doc)) {
      const L = d.shapes[f].map;
      const r = rectIn(viewIn(doc, map, f), WEATHER, boxIn(doc, map, f));
      const room = L.room; // (rectIn: canvas pixels)
      assert.ok(r.x >= room.x - 1 && r.y >= room.y - 1 && r.x + r.w <= room.x + room.w + 1 && r.y + r.h <= room.y + room.h + 1, `${d.id} ${f} ${JSON.stringify(r)} in ${JSON.stringify(room)}`);
    }
  }
});

test('starting points: structurally distinct (wireframes) in every shape', () => {
  for (const f of ['4x5', '1x1', '9x16', '16x9']) {
    const w = SEV.map((d) => [d.id, wireframe(start(post(), d.id).doc, f)]);
    for (let i = 0; i < w.length; i++) for (let j = i + 1; j < w.length; j++) assert.ok(wireDistance(w[i][1], w[j][1]) >= DISTINCT, `${f} ${w[i][0]}/${w[j][0]} ${wireDistance(w[i][1], w[j][1]).toFixed(2)}`);
  }
});

// (Added 2026-12-08: the check above is of graphics without a key. Rain totals, read through its key,
// put several pairs under the line in Remix (Editorial/Infographic, Contemporary/Retro, Split/Documentary
// and others), and Remix hid one of each pair.)
// (Added 2026-12-08: a round or arched mask clips everything in the map, the weather included.
// Infographic's rooms were wider than its circle, and the circle cut the weather's corners.)
const inMask = (mask, b, px, py) => {
  const e = 0.5;
  if (px < b.x - e || px > b.x + b.w + e || py < b.y - e || py > b.y + b.h + e) return false;
  if (mask === 'circle') return Math.hypot(px - (b.x + b.w / 2), py - (b.y + b.h / 2)) <= Math.min(b.w, b.h) / 2 + e;
  if (mask === 'ellipse') return ((px - (b.x + b.w / 2)) / (b.w / 2)) ** 2 + ((py - (b.y + b.h / 2)) / (b.h / 2)) ** 2 <= 1 + 1e-6;
  if (mask === 'arch') {
    const r = Math.min(b.w / 2, b.h);
    return py >= b.y + r - e || Math.hypot(px - (b.x + b.w / 2), py - (b.y + r)) <= b.w / 2 + e;
  }
  return true;
};
test('starting points: the weather’s room is inside the map’s mask (round, arched), in every shape', () => {
  for (const d of SEV) {
    const mask = d.styles.map?.map?.layering?.mask || d.styles.map?.style?.mask;
    if (!mask || mask === 'rect') continue;
    for (const [f, L] of Object.entries(d.shapes)) {
      for (const [box, room, how] of [[L.map.box, L.map.room, 'plain'], ...(L.keyed ? [[L.keyed.map || L.map.box, L.keyed.room || L.map.room, 'keyed']] : [])]) {
        const corners = [[room.x, room.y], [room.x + room.w, room.y], [room.x, room.y + room.h], [room.x + room.w, room.y + room.h]];
        assert.ok(corners.every(([x, y]) => inMask(mask, box, x, y)), `${d.id} ${f} ${how}: room ${JSON.stringify(room)} outside its ${mask} ${JSON.stringify(box)}`);
      }
    }
  }
});

test('starting points: structurally distinct with a key too (rain totals), in every shape', () => {
  for (const f of ['4x5', '1x1', '9x16', '16x9']) {
    const w = SEV.map((d) => [d.id, wireframe(applyStart(post(), d, { template: 'pRain' }).doc, f)]);
    for (let i = 0; i < w.length; i++) for (let j = i + 1; j < w.length; j++) assert.ok(wireDistance(w[i][1], w[j][1]) >= DISTINCT, `${f} ${w[i][0]}/${w[j][0]} ${wireDistance(w[i][1], w[j][1]).toFixed(2)}`);
  }
});

test('starting points: switching keeps your words, brand and additions; the legend comes and goes with the design', () => {
  let { doc } = start(post(), 'clean');
  const legend = () => doc.elements.find((e) => e.type === 'legend');
  assert.ok(legend().hidden, 'Clean shows no legend');
  const { head } = startEls(doc);
  doc = { ...doc, elements: doc.elements.map((e) => (e.id === head.id ? { ...e, text: 'Storms this evening', quote: { source: 'SPC', issued: 'x' } } : e)) };
  const mine = { id: 'mine', type: 'text', name: 'Note', text: 'Mine', box: { x: 10, y: 10, w: 100, h: 40 }, style: {} };
  doc = { ...doc, elements: [...doc.elements, mine] };
  doc = start(doc, 'broadcast').doc;
  assert.equal(startEls(doc).head.text, 'Storms this evening');
  assert.ok(startEls(doc).head.quote, 'the quote (its credit) comes along');
  assert.equal(doc.elements.filter((e) => e.startRole === 'headline').length, 1);
  assert.ok(!legend().hidden && legend().startPlaced, 'Broadcast shows the legend');
  assert.deepEqual(doc.elements.find((e) => e.id === 'mine').box, mine.box, 'your element stays where you put it');
  doc = start(doc, 'minimalist').doc;
  assert.ok(legend().hidden, 'Minimalist hides it again');
  assert.ok(doc.elements.filter((e) => e.decor).every((e) => /^(Rule)$/.test(e.name)), 'the earlier design’s decor goes');
});

test('starting points: a legend you showed yourself stays shown', () => {
  let { doc } = start(post(), 'clean');
  doc = { ...doc, elements: doc.elements.map((e) => (e.type === 'legend' ? { ...e, hidden: false, startHidden: false } : e)) };
  doc = start(doc, 'minimalist').doc;
  assert.ok(!doc.elements.find((e) => e.type === 'legend').hidden);
});

test('starting points: locks honored (branding, maps, colors)', () => {
  const base = post();
  const brand = base.elements.find((e) => e.source?.brand);
  const map = base.elements.find((e) => e.type === 'map');
  const { doc } = start(base, 'dramatic', { locks: { branding: true, maps: true, colors: true } });
  assert.deepEqual(doc.elements.find((e) => e.id === brand.id).box, brand.box);
  assert.deepEqual(doc.elements.find((e) => e.id === map.id).box, map.box);
  assert.deepEqual(doc.elements.find((e) => e.id === map.id).map.view, map.map.view);
  assert.deepEqual(doc.elements.find((e) => e.role === 'background').style, base.elements.find((e) => e.role === 'background').style);
});

test('starting points: Remix offers the others; Refine only after you moved things', () => {
  const { doc } = start(post(), 'clean');
  const ex = startBatch(doc, { template: 'pSevere', weather: WEATHER, intensity: 'explore' });
  assert.deepEqual(ex.candidates.map((c) => c.library), [...SIX, ...TEN].filter((id) => id !== 'clean').map((id) => `start:${id}`));
  const r0 = startBatch(doc, { template: 'pSevere', weather: WEATHER, intensity: 'refine' });
  assert.equal(r0.candidates.length, 0);
  const { head } = startEls(doc);
  const moved = { ...doc, elements: doc.elements.map((e) => (e.id === head.id ? { ...e, box: { ...e.box, x: e.box.x + 30 } } : e)) };
  const r1 = startBatch(moved, { template: 'pSevere', weather: WEATHER, intensity: 'refine' });
  assert.deepEqual(r1.candidates.map((c) => c.label), ['Clean, as designed']);
  const via = remixBatch(doc, { template: 'pSevere', weather: WEATHER });
  assert.equal(via.source, 'library');
  assert.equal(remixBatch(doc, { template: 'pSevere', weather: WEATHER, source: 'recipes' }).source, 'recipes');
});

// (Added 2026-12-08 with the ten new starting points: the panel shows six at a time, so Remix again
// must page through the rest in order, or most of the sixteen could never be offered.)
test('starting points: Remix again pages through every other starting point, in order, then wraps', () => {
  const { doc } = start(post(), 'clean');
  const others = [...SIX, ...TEN].filter((id) => id !== 'clean').map((id) => `start:${id}`);
  const first = (seed) => startBatch(doc, { template: 'pSevere', weather: WEATHER, seed }).candidates.map((c) => c.library);
  const seen = new Set();
  for (const seed of [1, 2, 3]) {
    const got = first(seed);
    assert.equal(got.length, others.length, 'every batch still holds all the others (the panel skips ones too alike)');
    const at = ((seed - 1) * START_PAGE) % others.length;
    assert.deepEqual(got, [...others.slice(at), ...others.slice(0, at)]);
    got.slice(0, START_PAGE).forEach((id) => seen.add(id));
  }
  assert.equal(seen.size, others.length, 'three pages reach all fifteen');
  const wrap = (3 * START_PAGE) % others.length; // past the last, from the first again
  assert.deepEqual(first(4), [...others.slice(wrap), ...others.slice(0, wrap)]);
});

// (2026-12-08: this test checked the map kept its view unchanged when the weather's box isn't
// known. Now the map's own view is framed in the design's room for the weather (a full-frame
// design would otherwise put it under the words), and stays put when designs are switched.)
const contains = (a, b) => a.w <= b.w + 1e-6 && a.e >= b.e - 1e-6 && a.s <= b.s + 1e-6 && a.n >= b.n - 1e-6;
test('starting points: without the weather’s box the map’s own view is framed in the room, and doesn’t drift', () => {
  const base = post();
  const own = viewIn(base, base.elements.find((e) => e.type === 'map'), base.canvas.format);
  for (const d of SEV) {
    const { doc } = applyStart(base, d, {});
    const map = doc.elements.find((e) => e.type === 'map');
    assert.ok(contains(map.map.view, own), `${d.id}: the whole view still shows ${JSON.stringify(map.map.view)}`);
    for (const f of shapesOf(doc)) {
      const r = rectIn(viewIn(doc, map, f), own, boxIn(doc, map, f));
      const L = d.shapes[f].map;
      const room = L.room || L.box;
      assert.ok(r && r.x >= room.x - 2 && r.y >= room.y - 2 && r.x + r.w <= room.x + room.w + 2 && r.y + r.h <= room.y + room.h + 2, `${d.id} ${f}: in the room ${JSON.stringify(r)}`);
    }
    // Switching away and back frames the same view.
    const other = SEV.find((x) => x.id !== d.id);
    const again = applyStart(applyStart(doc, other, {}).doc, d, {}).doc;
    assert.deepEqual(again.elements.find((e) => e.type === 'map').map.view, map.map.view, `${d.id}: no drift`);
  }
  // A view you moved is the one framed next time.
  const { doc } = applyStart(base, SEV[0], {});
  const moved = { ...doc, elements: doc.elements.map((e) => (e.type === 'map' ? { ...e, map: { ...e.map, view: { w: -90, e: -80, s: 30, n: 36 } } } : e)) };
  const next = applyStart(moved, SEV[1], {}).doc;
  assert.ok(contains(next.elements.find((e) => e.type === 'map').map.view, { w: -90, e: -80, s: 30, n: 36 }));
});

// ---------- Starting points for the other graphics (2026-12-08)
const shownKey = (doc) => doc.elements.find((e) => e.type === 'legend' && e.source?.template);
test('starting points: a graphic read through its key (rain totals) shows it in every design, in every shape, on the frame', () => {
  for (const d of SEV) {
    const { doc, problems } = applyStart(post(), d, { template: 'pRain' });
    assert.deepEqual(problems, []);
    const key = shownKey(doc);
    assert.ok(key && !key.hidden, `${d.id}: key shown`);
    assert.equal(key.style.size, (d.styles.legend && d.styles.legend.size) || d.styles.key.size, d.id);
    for (const f of shapesOf(doc)) {
      const [W, H] = sizeIn(doc, f);
      const b = boxIn(doc, key, f);
      assert.ok(b.x >= 0 && b.y >= 0 && b.x + b.w <= W && b.y + b.h <= H && b.h >= 36 && b.w >= 600, `${d.id} ${f} key ${JSON.stringify(b)}`);
      // Not over the words.
      for (const w of doc.elements.filter((e) => e.startRole)) {
        const t = boxIn(doc, w, f);
        const apart = b.x + b.w <= t.x || t.x + t.w <= b.x || b.y + b.h <= t.y || t.y + t.h <= b.y;
        assert.ok(apart, `${d.id} ${f}: key clear of ${w.name}`);
      }
    }
  }
  // Severe risk keeps the approved designs: no key where the design has none.
  assert.ok(shownKey(applyStart(post(), SEV[0], { template: 'pSevere' }).doc).hidden);
});

test('starting points: a briefing (a warning): title band hidden, key and facts in their keyed place, callouts on their map', () => {
  const base = briefing(0);
  for (const d of SEV) {
    const { doc, problems } = applyStart(base, d, { template: 'bAlerts' });
    assert.deepEqual(problems, []);
    for (const e of doc.elements.filter((x) => ['Header band', 'Accent bar'].includes(x.name))) assert.ok(e.hidden && e.startHidden, `${d.id} ${e.name}`);
    assert.ok(!doc.elements.find((x) => x.source?.template === 'subtitle').hidden, `${d.id}: the warning's time line shown (2026-12-09, L7)`);
    // The warning's name is the headline, still bound to the alert.
    const head = doc.elements.find((e) => e.startRole === 'headline');
    assert.equal(head.source?.template, 'title', d.id);
    assert.ok(!head.hidden && !doc.elements.some((e) => e.text === PLACEHOLDER.headline), d.id);
    const key = shownKey(doc);
    assert.ok(key && !key.hidden, `${d.id}: legend and facts shown`);
    const map = doc.elements.find((e) => e.id === 'map');
    const callout = doc.elements.find((e) => e.type === 'callout');
    assert.ok(callout && !callout.hidden);
    assert.ok(doc.elements.indexOf(callout) > doc.elements.indexOf(map), `${d.id}: callout drawn over its map`);
    for (const f of shapesOf(doc)) {
      const k = boxIn(doc, key, f);
      assert.ok(k.h >= 90, `${d.id} ${f}: room for the facts (${k.h})`);
      const m = boxIn(doc, map, f);
      const c = boxIn(doc, callout, f);
      assert.ok(c.x >= m.x - 0.5 && c.y >= m.y - 0.5 && c.x + c.w <= m.x + m.w + 0.5 && c.y + c.h <= m.y + m.h + 0.5, `${d.id} ${f}: callout on its map`);
      // ...in the room the weather is framed in: clear of the key and its panel.
      const apart = (a, b) => a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;
      assert.ok(apart(c, k), `${d.id} ${f}: callout clear of the key`);
      for (const w of doc.elements.filter((e) => e.startRole)) assert.ok(apart(c, boxIn(doc, w, f)), `${d.id} ${f}: callout clear of ${w.name}`);
    }
  }
});

test('starting points: a callout is the same size however many designs were tried before (it shrank each switch: L8 contact sheets, 2026-12-09); your own size is kept as its new reference', () => {
  const size = (doc) => {
    const c = doc.elements.find((e) => e.type === 'callout');
    return Object.fromEntries(shapesOf(doc).map((f) => { const b = boxIn(doc, c, f); return [f, [Math.round(b.w), Math.round(b.h)]]; }));
  };
  for (const d of SEV) {
    const fresh = size(applyStart(briefing(0), d, { template: 'bAlerts' }).doc);
    let doc = briefing(0);
    for (let i = 0; i < 3; i++) for (const o of SEV) doc = applyStart(doc, o, { template: 'bAlerts' }).doc;
    assert.deepEqual(size(applyStart(doc, d, { template: 'bAlerts' }).doc), fresh, `${d.id}: after trying all the designs three times`);
  }
  // Resized by you (in the main shape): the next design starts from your size, not the original.
  let doc = applyStart(briefing(0), SEV[0], { template: 'bAlerts' }).doc;
  const c = doc.elements.find((e) => e.type === 'callout');
  const main = doc.canvas.format;
  const before = size(applyStart(doc, SEV[1], { template: 'bAlerts' }).doc)[main];
  c.box = { ...c.box, w: c.box.w * 0.8, h: c.box.h * 0.8 };
  const after = size(applyStart(doc, SEV[1], { template: 'bAlerts' }).doc)[main];
  assert.ok(after[0] < before[0] - 2 && after[1] < before[1] - 1, `your smaller callout stays smaller (${before} -> ${after})`);
});

test('starting points: graphics that aren’t a warning keep the placeholders', () => {
  const { doc } = applyStart(briefing(0), SEV[0], { template: 'bTracks' });
  assert.equal(doc.elements.find((e) => e.startRole === 'headline').text, PLACEHOLDER.headline);
  assert.ok(doc.elements.find((e) => e.source?.template === 'title').hidden);
});

test('starting points: radar panels share the design’s map place; Satellite keeps its image', () => {
  const { doc } = applyStart(briefing(2), SEV[0], { template: 'bRadar' });
  const maps = doc.elements.filter((e) => e.type === 'map');
  assert.equal(maps.length, 2);
  for (const f of shapesOf(doc)) {
    const box = SEV[0].shapes[f].keyed?.map || SEV[0].shapes[f].map.box;
    const [a, b] = maps.map((m) => boxIn(doc, m, f));
    const apart = a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;
    assert.ok(apart, `${f}: panels side by side`);
    for (const r of [a, b]) assert.ok(r.x >= box.x - 0.5 && r.y >= box.y - 0.5 && r.x + r.w <= box.x + box.w + 0.5 && r.y + r.h <= box.y + box.h + 0.5, `${f}: panel in the map place`);
  }
  const sat = briefing(0);
  const basemap = sat.elements.find((e) => e.id === 'map').map.basemap;
  const own = viewIn(sat, sat.elements.find((e) => e.id === 'map'), sat.canvas.format);
  for (const d of SEV) {
    const out = applyStart(sat, d, { template: 'bSat' }).doc;
    const m = out.elements.find((e) => e.id === 'map');
    assert.equal(m.map.basemap, basemap, d.id);
    // The image fills the design's room: the room shows only what the template showed (no dark beyond its edge).
    for (const f of shapesOf(out)) {
      const L = d.styles.legend ? d.shapes[f].keyed : null; // (Satellite's facts show where the design has a key: its keyed place)
      const room = (L && L.room) || d.shapes[f].map.room || d.shapes[f].map.box;
      const r = rectIn(viewIn(out, m, f), own, boxIn(out, m, f));
      assert.ok(r.x <= room.x + 1 && r.y <= room.y + 1 && r.x + r.w >= room.x + room.w - 1 && r.y + r.h >= room.y + room.h - 1, `${d.id} ${f}: room filled ${JSON.stringify(r)}`);
    }
  }
});

test('starting points: Remix passes the graphic’s needs on (a rain key in every alternative); the placeholders are the same parts in each', () => {
  const { candidates } = startBatch(post(), { template: 'pRain' });
  assert.equal(candidates.length, SIX.length + TEN.length);
  for (const c of candidates) assert.ok(!shownKey(c.doc).hidden, c.label);
  // (A design's own parts aren't placeholders: its decor, and Split's closer view, a real map you can edit.)
  const idsOf = (c) => c.doc.elements.filter((e) => !e.decor && !e.startInset).map((e) => e.id).sort().join();
  assert.equal(new Set(candidates.map(idsOf)).size, 1);
});

// ---------- Custom forecasts: your drawing, your title, and the designation and times every forecast carries.
const fcStart = (doc, id) => applyStart(doc, SEV.find((d) => d.id === id), { template: 'fSevere' });
const fcEls = (doc) => ({
  title: doc.elements.find((e) => e.source?.forecast === 'title'),
  second: doc.elements.find((e) => e.source?.forecast === 'subtitle'),
  times: doc.elements.filter((e) => e.type === 'validity'),
  badge: doc.elements.find((e) => e.type === 'designation'),
  legend: doc.elements.find((e) => e.type === 'legend'),
  desc: doc.elements.find((e) => e.startRole === 'description'),
  map: doc.elements.find((e) => e.type === 'map'),
});
test('starting points: a custom forecast keeps its title, shows its designation, times and key in every design and shape, clear of the weather', () => {
  const base = forecast();
  const view0 = viewIn(base, base.elements.find((e) => e.type === 'map'), base.canvas.format);
  for (const d of SEV) {
    const { doc, problems } = fcStart(base, d.id);
    assert.deepEqual(problems, [], d.id);
    const E = fcEls(doc);
    // The title you gave the forecast is the headline, still bound; the second line put away, kept.
    assert.equal(E.title.startRole, 'headline', d.id);
    assert.ok(!E.title.hidden && E.second.hidden && E.second.startHidden, d.id);
    assert.equal(E.desc.text, PLACEHOLDER.description, d.id);
    assert.equal(E.times.length, 1, d.id);
    assert.ok(!E.times[0].hidden && !E.badge.hidden && !E.legend.hidden, d.id);
    assert.equal(E.times[0].style.part, 'both', d.id);
    assert.equal(E.legend.style.layout, 'horizontal', d.id);
    // Remix's frame checks: required words readable (size, contrast), on the frame, nothing
    // overlapping, and words over the weather under the limit, in every shape.
    assert.deepEqual(layoutProblems(doc, { extentOf: () => view0 }), [], d.id);
    for (const f of [doc.canvas.format, ...Object.keys(doc.variants)]) {
      const mb = boxIn(doc, E.map, f);
      const view = f === doc.canvas.format ? E.map.map.view : doc.variants[f].views[E.map.id];
      const wx = rectIn(view, view0, mb);
      // The forecaster's view stays whole on the map, and the designation and times never sit on it.
      assert.ok(wx.x >= mb.x - 2 && wx.y >= mb.y - 2 && wx.x + wx.w <= mb.x + mb.w + 2 && wx.y + wx.h <= mb.y + mb.h + 2, `${d.id} ${f} whole`);
      for (const e of [E.times[0], E.badge]) {
        const b = boxIn(doc, e, f);
        const hit = b.x < wx.x + wx.w && wx.x < b.x + b.w && b.y < wx.y + wx.h && wx.y < b.y + b.h;
        assert.ok(!hit, `${d.id} ${f}: ${e.name} on the weather`);
      }
    }
  }
});
test('starting points: a forecast switches between its starting points and its approved designs without losing anything', () => {
  const s = fcStart(forecast(), 'clean').doc;
  const lib = remixBatch(s, { template: 'fSevere', extents: { [fcEls(s).map.id]: viewIn(s, fcEls(s).map, s.canvas.format) } });
  const labels = lib.candidates.map((c) => c.label);
  // The other five starting points first, then the approved forecast designs.
  assert.deepEqual(labels.slice(0, 5), ['Dark Cinematic', 'Contemporary', 'Dramatic', 'Minimalist', 'Broadcast']);
  assert.ok(labels.includes('Ladder') && labels.includes('Briefing'), labels.join());
  // In an approved design: the forecast's second line back, the starting point's words put away.
  const lad = lib.candidates.find((c) => c.label === 'Ladder').doc;
  const L = fcEls(lad);
  assert.ok(!L.second.hidden && !L.second.startHidden && L.desc.hidden && L.desc.libHidden);
  // And back: the words return, the times are one again (the approved design's issue-time part goes).
  const back = fcStart(lad, 'broadcast').doc;
  const B = fcEls(back);
  assert.ok(!B.desc.hidden && B.second.hidden && B.times.length === 1 && B.times[0].style.part === 'both');
  assert.ok(!back.elements.some((e) => e.libraryPart));
  // A typed description survives the round trip.
  const typed = { ...s, elements: s.elements.map((e) => (e.startRole === 'description' ? { ...e, text: 'Storms after 3 PM.' } : e)) };
  const round = fcStart(applyLibraryDesign(typed, libraryDesign('ladder')).doc, 'minimalist').doc;
  assert.equal(fcEls(round).desc.text, 'Storms after 3 PM.');
  assert.ok(!fcEls(round).desc.hidden);
});

// ---------- Tornado warnings in a time frame: its date, note, total and time frame; the rest in Layers.
const FRAME_BOX = { w: FRAME_INFO.box[0], s: FRAME_INFO.box[1], e: FRAME_INFO.box[2], n: FRAME_INFO.box[3] };
const wfStart = (doc, id, weather = FRAME_BOX) => applyStart(doc, SEV.find((d) => d.id === id), { template: 'warnFrame', weather });
const bySource = (doc, k) => doc.elements.find((e) => e.source?.replay === k);
test('starting points: Tornado warnings in a time frame, every preset, design and shape: its date, note, total and time frame, clear of the warnings', () => {
  assert.equal(startsFor('warnFrame'), SEV);
  for (const preset of ['clean', 'numbers', 'breakdown']) {
    const base = frame(preset);
    assert.ok(hasStarts(base, 'warnFrame') && !hasStarts(base, 'pSevere'));
    for (const d of SEV) {
      const { doc, problems } = wfStart(base, d.id);
      assert.deepEqual(problems, [], `${preset} ${d.id}`);
      const head = doc.elements.find((e) => e.startRole === 'headline');
      const desc = doc.elements.find((e) => e.startRole === 'description');
      // The date its template wrote is the headline; the note (how to read the map) the description.
      assert.equal(head.text, FRAME_INFO.title);
      if (bySource(base, 'note')) assert.equal(desc, bySource(doc, 'note'));
      else assert.equal(desc.text, PLACEHOLDER.description);
      const shown = (e) => e && !e.hidden;
      for (const k of ['total', 'totalWords', 'frameLine']) assert.ok(shown(bySource(doc, k)), `${preset} ${d.id} ${k}`);
      assert.ok(shown(doc.elements.find((e) => e.type === 'replay' && e.replay.kind === 'legend')));
      assert.ok(shown(doc.elements.find((e) => e.type === 'credit')) && shown(doc.elements.find((e) => e.source?.brand)));
      // The template's other parts: hidden, kept, still bound (Layers).
      for (const e of base.elements.filter((x) => ['peak', 'observed', 'pds', 'emergencies', 'busiest'].includes(x.source?.replay) || (x.type === 'replay' && x.replay.kind !== 'legend') || x.name === 'Kicker')) {
        const now = doc.elements.find((x) => x.id === e.id);
        assert.ok(now && now.hidden && now.startHidden, `${preset} ${d.id} ${e.name}`);
        assert.deepEqual(now.source || null, e.source || null);
      }
      assert.ok(doc.replayTemplate && doc.replay, 'the frame and its template stay');
      assert.deepEqual(layoutProblems(doc, { extentOf: () => FRAME_BOX }), [], `${preset} ${d.id}`);
      const map = doc.elements.find((e) => e.type === 'map');
      for (const f of [doc.canvas.format, ...Object.keys(doc.variants)]) {
        const mb = boxIn(doc, map, f);
        const view = f === doc.canvas.format ? map.map.view : doc.variants[f].views[map.id];
        const wx = rectIn(view, FRAME_BOX, mb);
        // Every warning counted stays in view, and the number and time frame never sit on them.
        assert.ok(wx.x >= mb.x - 2 && wx.y >= mb.y - 2 && wx.x + wx.w <= mb.x + mb.w + 2 && wx.y + wx.h <= mb.y + mb.h + 2, `${preset} ${d.id} ${f} whole`);
        for (const k of ['total', 'totalWords', 'frameLine']) {
          const b = boxIn(doc, bySource(doc, k), f);
          assert.ok(!(b.x < wx.x + wx.w && wx.x < b.x + b.w && b.y < wx.y + wx.h && wx.y < b.y + b.h), `${preset} ${d.id} ${f}: ${k} on the warnings`);
        }
      }
    }
  }
});
test('starting points: a time frame in a starting point, given new data, frames the new warnings and keeps your edits', () => {
  const s = wfStart(frame('numbers'), 'broadcast').doc;
  const mine = { ...s, elements: s.elements.map((e) => (e.source?.replay === 'note' ? { ...e, text: 'mine', style: { ...e.style, color: '#123456' } } : e)) };
  const far = { w: -90, s: 40, e: -80, n: 46 };
  const again = reframeStart(mine, { weather: far, template: 'warnFrame' });
  const map = again.elements.find((e) => e.type === 'map');
  const wx = rectIn(map.map.view, far, map.box);
  assert.ok(wx.x >= map.box.x - 2 && wx.x + wx.w <= map.box.x + map.box.w + 2 && wx.y >= map.box.y - 2 && wx.y + wx.h <= map.box.y + map.box.h + 2);
  // Only the map's framing changed (in every shape): your words, styles and places stay.
  const strip = (d) => JSON.stringify({ ...d, elements: d.elements.map((e) => (e.type === 'map' ? { ...e, map: { ...e.map, view: null }, startExtent: null, startView: null } : e)), variants: Object.fromEntries(Object.entries(d.variants).map(([f, v]) => [f, { ...v, views: null }])) });
  assert.equal(strip(again), strip(mine));
  for (const f of Object.keys(again.variants)) assert.notDeepEqual(again.variants[f].views[map.id], mine.variants[f].views[map.id], f);
  assert.equal(reframeStart(frame('numbers'), { weather: far, template: 'warnFrame' }), null);
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);
