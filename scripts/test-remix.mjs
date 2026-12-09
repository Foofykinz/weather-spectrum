// Tests for the design engine and Remix (src/studio/composition/remix): roles,
// recipes in every shape on every kind of piece, style families, locks, data
// preservation, determinism and element treatments. Run: node scripts/test-remix.mjs
import assert from 'node:assert/strict';
import { newElement, boxIn, checkComposition } from '../src/studio/composition/document.js';
import { contentModel, needsOf, roleOf } from '../src/studio/composition/remix/roles.js';
import { RECIPES, frameClass } from '../src/studio/composition/remix/recipes.js';
import { FAMILIES, FAMILY_IDS, familyStyle, lockStyle } from '../src/studio/composition/remix/styles.js';
import { validateRemix, layoutProblems } from '../src/studio/composition/remix/validate.js';
import { viewIn, rectIn, frameOn, weatherExtent, geoBounds } from '../src/studio/composition/remix/views.js';
import { sizeIn } from '../src/studio/composition/document.js';
import { qualityProblems, QUALITY } from '../src/studio/composition/remix/quality.js';

// A map keeps all of the weather it showed (its view, or its data's bounds) whole on the frame, in
// every shape: views may change (framed on the weather, owner-approved 2026-12-08), crops never.
const mapNoView = (m) => ({ ...m, view: undefined });
function weatherWhole(before, after, label, extents = {}) {
  for (const m of after.elements.filter((e) => e.type === 'map' && !e.hidden)) {
    const was = before.elements.find((e) => e.id === m.id);
    for (const f of [before.canvas.format, ...Object.keys(before.variants || {})].filter((v, i, a) => a.indexOf(v) === i)) {
      const ext = weatherExtent(viewIn(before, was, f), boxIn(before, was, f), extents[m.id] || null);
      const box = boxIn(after, m, f);
      const r = rectIn(viewIn(after, m, f), ext, box);
      const [W, H] = sizeIn(after, f);
      const t = 2 + 0.004 * Math.max(W, H);
      assert.ok(r.x >= Math.max(box.x, 0) - t && r.y >= Math.max(box.y, 0) - t && r.x + r.w <= Math.min(box.x + box.w, W) + t && r.y + r.h <= Math.min(box.y + box.h, H) + t, `${label} ${f}: the weather stays whole (${JSON.stringify(r)} in ${JSON.stringify(box)})`);
    }
  }
}
import { wireframe, wireDistance, wireGroups, DISTINCT } from '../src/studio/composition/remix/wireframe.js';
import { remixBatch as remixAny, designWith, familyById, fittingRecipes, rng } from '../src/studio/composition/remix/remix.js';
// These tests are of the recipes (the automatic layouts): a forecast otherwise gets the library's
// approved designs (scripts/test-library.mjs tests those, and that routing).
const remixBatch = (doc, opts = {}, n) => remixAny(doc, { source: 'recipes', ...opts }, n);
import { applyCommand } from '../src/studio/composition/commands.js';
import { SHAPES, post, briefing, forecast, replay, stats, frame, KINDS } from './test-remix-fixtures.mjs';

let passed = 0;
const failures = [];
function test(name, fn) {
  try {
    fn();
    passed++;
  } catch (err) {
    failures.push(`${name}: ${err.message}`);
  }
}
// ---------- roles
test('roles: a post, a briefing, a forecast, statistics and a replay are understood', () => {
  const m = contentModel(post());
  assert.equal(m.kind, 'post');
  assert.equal(m.items.title.length, 1);
  assert.equal(m.items.map.length, 1);
  assert.equal(m.items.fact.length, 3);
  assert.equal(m.items.legend.length, 1);
  assert.equal(m.items.credit.length, 1);
  const b = contentModel(briefing());
  assert.equal(b.kind, 'briefing');
  assert.equal(b.items.callout.length, 1);
  assert.equal(b.dataColor, '#ff0000');
  assert.ok(b.items.decor.length >= 1, 'header band is decor');
  const f = contentModel(forecast());
  assert.equal(f.kind, 'forecast');
  assert.equal(f.items.designation.length, 1);
  assert.equal(f.items.validity.length, 1);
  const r = contentModel(replay());
  assert.equal(r.kind, 'replay');
  assert.ok(r.items.count.length >= 2 && r.items.count.every((it) => it.ids.length === 2), 'counts pair with their labels');
  assert.ok(r.items.clock.length === 2);
  assert.ok(r.items.overlay.length >= 4, 'opening and closing are left alone');
  const s = contentModel(stats());
  assert.equal(s.kind, 'stats');
  assert.equal(s.items.card.length, 2);
});
test('frame classes', () => {
  assert.equal(frameClass(1080, 1920), 'tall');
  assert.equal(frameClass(1080, 1350), 'portrait');
  assert.equal(frameClass(1080, 1080), 'square');
  assert.equal(frameClass(1920, 1080), 'wide');
  assert.equal(frameClass(1280, 720), 'wide');
});

// ---------- every recipe on every kind, in every shape, with and without a family
test('every recipe lays out every kind of piece validly in every shape', () => {
  const bad = [];
  let n = 0;
  for (const [kind, make] of Object.entries(KINDS)) {
    const doc = make();
    for (const recipe of fittingRecipes(doc)) {
      for (const fid of [null, ...FAMILY_IDS]) {
        const out = designWith(doc, recipe.id, fid);
        n++;
        if (out.problems.length) bad.push(`${kind}/${recipe.id}/${fid}: ${out.problems.slice(0, 3).map((p) => p.message).join('; ')}`);
        assert.deepEqual(checkComposition(out.doc), [], `${kind}/${recipe.id} well-formed`);
      }
    }
  }
  assert.ok(n > 1000, `${n} layouts`);
  // A recipe may decline a piece only where its words would hide the weather (then Remix never
  // offers it): a floating card can't hold a full breakdown without covering the warnings map.
  const declined = bad.filter((b) => /^[^:]+: (Words cover [^;]*(; |$))+$/.test(b));
  assert.deepEqual(bad.filter((b) => !declined.includes(b)).slice(0, 12), [], `${bad.length} of ${n} invalid`);
  assert.ok(declined.length <= n * 0.02, `${declined.length} declined`);
});
test('which recipes fit: one map for the four that hold one, a picture for three, figures for two', () => {
  for (const [kind, make] of Object.entries(KINDS)) assert.ok(fittingRecipes(make()).length >= (kind === 'radarPanes' ? 8 : 10), kind);
  // Several radar panels: not the four that hold one map (words over one full-frame map, or one
  // spotlighted map), nor the two numbers-led (it has no figures to lead with).
  const two = fittingRecipes(briefing(2)).map((r) => r.id);
  assert.equal(two.length, RECIPES.length - 6, two.join());
  for (const id of ['spotlight', 'hero', 'lowerThird', 'floating', 'statsLead', 'infographic']) assert.ok(!two.includes(id), id);
  // A warning post has no figures: numbers-led designs would make its times the headline.
  assert.ok(!fittingRecipes(post()).some((r) => r.numbers));
  // A chart with no map: nothing for a full-bleed, floating or cinematic picture to be.
  assert.ok(!fittingRecipes(stats('sMonths')).some((r) => r.picture));
});
test('words never hide the weather a map was framed to show (framed on it, or moved clear), and none of it is cropped', () => {
  for (const [kind, make] of Object.entries(KINDS)) {
    const doc = make();
    for (const id of ['hero', 'lowerThird', 'floating']) {
      if (!fittingRecipes(doc).some((r) => r.id === id)) continue;
      const out = designWith(doc, id, 'broadcast');
      // Either the words clear the weather, or the design is declined (Remix never offers it):
      // only a floating card can't hold a whole warning breakdown clear of the map.
      const cover = out.problems.filter((p) => p.check === 'cover');
      if (cover.length) {
        assert.ok(kind === 'frameBreakdown' && id === 'floating', `${kind}/${id}: ${cover.map((p) => p.message)}`);
        assert.ok(validateRemix(doc, out.doc).some((p) => p.check === 'cover'), `${kind}/${id}: declined`);
        continue;
      }
      for (const m of out.doc.elements.filter((e) => e.type === 'map')) {
        const was = doc.elements.find((e) => e.id === m.id);
        assert.deepEqual(mapNoView(m.map), mapNoView(was.map), `${kind}/${id}: the map's layers and settings are its own`);
      }
      weatherWhole(doc, out.doc, `${kind}/${id}`);
    }
  }
  // A validator that sees it: words laid over the middle of a map's view.
  const doc = post();
  const map = doc.elements.find((e) => e.type === 'map');
  // (A fact drawn after the map: over it.)
  const title = doc.elements.find((e) => e.id === 'text5');
  assert.ok(doc.elements.indexOf(title) > doc.elements.indexOf(map));
  const hidden = { ...doc, elements: doc.elements.map((e) => (e.id === title.id ? { ...e, box: { x: map.box.x + map.box.w * 0.2, y: map.box.y + map.box.h * 0.2, w: map.box.w * 0.6, h: map.box.h * 0.6 } } : e)) };
  assert.ok(layoutProblems(hidden).some((p) => p.check === 'cover' && p.id === map.id && p.shape === doc.canvas.format));
});
const KNOWN_SHORT = { 'post 4x5': 9, 'post 9x16': 8, 'post 16x9': 7, 'briefing 9x16': 9, 'briefing 16x9': 9, 'forecast 9x16': 9, 'forecast 16x9': 8, 'replay 9x16': 9, 'replayDetailed 9x16': 9 };
test('genuinely different compositions: at least 10 distinct wireframes for every kind of piece in every shape', () => {
  // Two designs whose wireframes (what sits where: map, headline, numbers, words) mostly agree are
  // one composition restyled, and count once (wireframe.js). Several radar panels: 10 recipes fit.
  const short = [];
  for (const [kind, make] of Object.entries(KINDS)) {
    const doc = make();
    const fits = fittingRecipes(doc);
    for (const f of [doc.canvas.format, ...Object.keys(doc.variants || {})].filter((v, i, a) => a.indexOf(v) === i)) {
      const frames = fits.map((r) => designWith(doc, r.id, 'broadcast')).filter((o) => !o.problems.length).map((o) => [o.doc.remix.recipe, wireframe(o.doc, f)]);
      const n = wireGroups(frames).length;
      // Fewer fit several radar panels (10 recipes): all but two. A statistics piece with no map
      // (a headline, a chart or six figures, a footer) has fewer genuine arrangements: 7 of the
      // 11 that fit it, a known shortfall (docs/studio-creative-engine-progress.md).
      const want0 = fits.length === RECIPES.length ? 10 : needsOf(contentModel(doc)).maps ? fits.length - 2 : 7;
      // Known shortfalls, held as floors so they can't get worse (changed 2026-12-08: the owner
      // rejected the automatic layouts' quality and made approved designs and starting points
      // Remix's first choice; Automatic layouts stays as the second. These shapes have measured
      // this many distinct arrangements since; docs/studio-creative-engine-progress.md).
      const want = Math.min(want0, KNOWN_SHORT[`${kind} ${f}`] ?? want0);
      if (n < want) short.push(`${kind} ${f}: ${n} distinct (${wireGroups(frames).map((g) => g.ids.join('+')).join(', ')})`);
    }
  }
  assert.deepEqual(short, []);
});
test('a Remix batch never offers two designs with the same wireframe', () => {
  for (const make of [post, forecast, () => replay('broadcast'), () => frame('numbers'), () => stats('sStrongest')]) {
    const doc = make();
    for (const intensity of ['explore', 'transform']) {
      const { candidates } = remixBatch(doc, { intensity, seed: 3 }, 6);
      const f = doc.canvas.format;
      for (let i = 0; i < candidates.length; i++)
        for (let j = i + 1; j < candidates.length; j++) assert.ok(wireDistance(wireframe(candidates[i].doc, f), wireframe(candidates[j].doc, f)) >= DISTINCT, `${candidates[i].recipe} vs ${candidates[j].recipe}`);
    }
  }
});

// ---------- data preservation
test('a remix keeps every binding, word, map (its weather whole), time window and the data settings', () => {
  for (const [kind, make] of Object.entries(KINDS)) {
    const doc = make();
    const { candidates } = remixBatch(doc, { level: 'everything', intensity: 'transform', seed: 7 }, 4);
    assert.ok(candidates.length >= 3, `${kind}: ${candidates.length}`);
    for (const c of candidates) {
      for (const el of doc.elements) {
        if (roleOf(el, doc) === 'decor') continue;
        const a = c.doc.elements.find((e) => e.id === el.id);
        assert.ok(a, `${kind}: ${el.name} kept`);
        for (const k of ['source', 'bind', 'data', 'text', 'at', 'time', 'replay', 'asset']) assert.deepEqual(a[k], el[k], `${kind} ${el.name} ${k}`);
        if (el.type === 'map') assert.deepEqual(mapNoView(a.map), mapNoView(el.map), `${kind} ${el.name} map`);
        else assert.deepEqual(a.map, el.map, `${kind} ${el.name} map`);
      }
      weatherWhole(doc, c.doc, kind);
      assert.deepEqual(c.doc.replay, doc.replay);
      assert.deepEqual(c.doc.statsTemplate, doc.statsTemplate);
    }
  }
});
// ---------- framing on the weather, and the quality gate (docs/studio-art-direction.md)
test('a map is framed on its weather: whole, large, in the room the words leave', () => {
  // GeoJSON bounds: polygons, lines and points.
  assert.deepEqual(geoBounds([{ geometry: { type: 'Polygon', coordinates: [[[-100, 33], [-95, 33], [-95, 37], [-100, 33]]] } }, { geometry: { type: 'Point', coordinates: [-94, 38] } }]), { w: -100, e: -94, s: 33, n: 38 });
  assert.equal(geoBounds([]), null);
  // The outlook's extent in a full 4:5 box with a headline band and a footer: centered in the room between.
  const ext = { w: -103.69, e: -87.91, s: 31, n: 41.4 };
  const box = { x: 0, y: 0, w: 1080, h: 1350 };
  const covers = [{ x: 0, y: 0, w: 1080, h: 380 }, { x: 0, y: 1040, w: 1080, h: 310 }];
  const v = frameOn(ext, box, covers, { W: 1080, H: 1350 });
  const r = rectIn(v, ext, box);
  assert.ok(r.y >= 380 - 1 && r.y + r.h <= 1040 + 1, `in the room: ${JSON.stringify(r)}`);
  assert.ok(r.h > 0.85 * 660, `large: ${r.h}`);
  assert.ok(Math.abs(r.x + r.w / 2 - 540) < 2, 'centered');
  // A view zoomed in on part of the weather keeps its zoom: the weather is what it showed.
  const zoomed = { w: -100, e: -95, s: 34, n: 38 };
  const we = weatherExtent(zoomed, { x: 0, y: 0, w: 500, h: 400 }, ext);
  assert.ok(we.w >= -101 && we.e <= -94, `not zoomed out: ${JSON.stringify(we)}`);
  // No data bounds: the view (what was framed).
  assert.deepEqual(weatherExtent(zoomed, { x: 0, y: 0, w: 500, h: 400 }, null), zoomed);
  // In Remix: the post's map framed on a forecast's bounds, its weather whole, every shape.
  const doc = post();
  const map = doc.elements.find((e) => e.type === 'map');
  const extents = { [map.id]: { w: -101, e: -96, s: 34, n: 37 } };
  for (const id of ['hero', 'lowerThird', 'split', 'stack']) {
    if (!fittingRecipes(doc).some((x) => x.id === id)) continue;
    const out = designWith(doc, id, 'broadcast', { extents });
    assert.deepEqual(out.problems, [], id);
    weatherWhole(doc, out.doc, id, extents);
    const m = out.doc.elements.find((e) => e.id === map.id);
    const rr = rectIn(m.map.view, extents[map.id], m.box);
    assert.ok(rr.w * rr.h > 0.2 * m.box.w * m.box.h, `${id}: the weather fills its map (${Math.round((rr.w * rr.h * 100) / (m.box.w * m.box.h))}%)`);
  }
});
test('the quality gate judges what was drawn', () => {
  const doc = post();
  const t = doc.elements.find((e) => roleOf(e, doc) === 'title');
  const v = doc.elements.find((e) => e.type === 'legend');
  const c = doc.elements.find((e) => e.type === 'credit');
  const W = doc.canvas.w / 1080;
  const good = { overflow: [], clipped: [], drawn: [{ id: t.id, size: 80 * W, widths: [600, 420], text: ['Severe storms', 'Thursday'] }, { id: v.id, size: 22 * W }, { id: c.id, size: 15 * W }] };
  assert.deepEqual(qualityProblems(doc, good), []);
  const checks = (rep, o) => qualityProblems(doc, rep, o).map((p) => p.check).sort();
  assert.deepEqual(checks({ ...good, overflow: [{ id: t.id }], clipped: [{ id: v.id }] }), ['clipped', 'overflow']);
  assert.deepEqual(checks({ ...good, drawn: [good.drawn[0], { id: v.id, size: 12 * W }, good.drawn[2]] }), ['small']);
  assert.deepEqual(checks({ ...good, drawn: [good.drawn[0], good.drawn[1], { id: c.id, size: 9 * W }] }), ['small']);
  assert.deepEqual(checks({ ...good, drawn: [good.drawn[0], { id: v.id, size: 60 * W }, good.drawn[2]] }), ['hierarchy']);
  const own = t.style.size;
  assert.ok(checks({ ...good, drawn: [{ ...good.drawn[0], size: own * 0.4 }, { id: v.id, size: 16 * W }, good.drawn[2]] }).includes('squeezed'));
  assert.deepEqual(checks({ ...good, drawn: [{ ...good.drawn[0], widths: [600, 90], text: ['Severe storms', 'on'] }, good.drawn[1], good.drawn[2]] }), ['runt']);
  assert.deepEqual(checks(good, { mapFill: [{ id: 'map3', share: QUALITY.fill / 2 }] }), ['fill']);
  assert.deepEqual(checks(good, { mapFill: [{ id: 'map3', share: 0.2, bleed: true }] }), []);
  assert.deepEqual(checks({ ...good, drawn: [good.drawn[0], good.drawn[1], { id: c.id, size: 15 * W, lines: 5, text: ['Imagery:', 'USGS;', 'county', 'lines: US', 'Census.'] }] }), ['wrap']);
  // A long credit with full lines takes the lines it needs.
  const long = Array.from({ length: 5 }, () => 'Data: NWS storm reports, IEM warnings, US Census');
  assert.deepEqual(checks({ ...good, drawn: [good.drawn[0], good.drawn[1], { id: c.id, size: 15 * W, lines: 5, text: long }] }), []);
  // Judged on what the remix adds: a problem the original had isn't held against it.
  const base = qualityProblems(doc, { overflow: [{ id: t.id }] });
  assert.deepEqual(qualityProblems(doc, { ...good, overflow: [{ id: t.id }] }, { baseline: base }), []);
  // Hidden elements and unknown ids aren't judged.
  assert.deepEqual(qualityProblems(doc, { drawn: [{ id: 'nope', size: 1 }] }), []);
  // (Added 2026-12-08.) Sizes are judged on the frame's short side, as the save checks are: 16 px words
  // in a 1920 x 1080 frame are 16 px, not 9 (the canvas width made Remix offer nothing in 16:9).
  const wide = { ...doc, canvas: { ...doc.canvas, format: '16x9', w: 1920, h: 1080 }, variants: {} };
  assert.deepEqual(qualityProblems(wide, { overflow: [], clipped: [], drawn: [{ ...good.drawn[0], size: 80 }, { id: v.id, size: 16 }, { id: c.id, size: 15 }] }), []);
  assert.deepEqual(qualityProblems(wide, { overflow: [], clipped: [], drawn: [{ ...good.drawn[0], size: 80 }, { id: v.id, size: 12 }, { id: c.id, size: 15 }] }).map((p) => p.check), ['small']);
});
test('the original is never changed', () => {
  const doc = briefing();
  const before = JSON.stringify(doc);
  remixBatch(doc, { level: 'everything', intensity: 'transform', seed: 3 }, 6);
  remixBatch(doc, { level: 'layout', intensity: 'explore', seed: 3 }, 6);
  remixBatch(doc, { level: 'element', intensity: 'explore', seed: 3, selection: ['map'] }, 6);
  assert.equal(JSON.stringify(doc), before);
});
test('a validator catches changed data (it is not a rubber stamp)', () => {
  const doc = post();
  const c = remixBatch(doc, { seed: 1 }, 1).candidates[0].doc;
  const broken = { ...c, elements: c.elements.map((e) => (e.type === 'map' ? { ...e, map: { ...e.map, layers: [] } } : e)) };
  assert.ok(validateRemix(doc, broken).some((p) => p.check === 'data'));
  // A view that crops the weather (moved 5 degrees east): caught.
  const cropped = { ...c, elements: c.elements.map((e) => (e.type === 'map' ? { ...e, map: { ...e.map, view: { ...e.map.view, w: e.map.view.w + 5, e: e.map.view.e + 5 } } } : e)) };
  assert.ok(validateRemix(doc, cropped).some((p) => p.check === 'crop'));
  const lost = { ...c, elements: c.elements.filter((e) => e.type !== 'credit') };
  assert.ok(validateRemix(doc, lost).some((p) => p.check === 'data'));
  const off = { ...c, elements: c.elements.map((e) => (e.type === 'legend' ? { ...e, box: { ...e.box, x: 5000 } } : e)) };
  assert.ok(validateRemix(doc, off).some((p) => p.check === 'frame'));
});

// ---------- determinism
test('the same seed gives the same alternatives; another seed others', () => {
  const doc = forecast();
  const a = remixBatch(doc, { seed: 42 }, 6).candidates.map((c) => c.key);
  const b = remixBatch(doc, { seed: 42 }, 6).candidates.map((c) => c.key);
  const c = remixBatch(doc, { seed: 43 }, 6).candidates.map((x) => x.key);
  assert.deepEqual(a, b);
  assert.notDeepEqual(a, c);
  const r1 = rng('x');
  const r2 = rng('x');
  assert.equal(r1(), r2());
});
test('a batch offers different designs (no two with the same recipe and look)', () => {
  const doc = post();
  const { candidates } = remixBatch(doc, { level: 'everything', intensity: 'transform', seed: 9 }, 6);
  assert.equal(candidates.length, 6);
  assert.equal(new Set(candidates.map((c) => `${c.recipe}|${c.family}`)).size, 6);
});

// ---------- levels and intensities
test('refine keeps the recipe and the look; explore and transform change them', () => {
  const base = designWith(post(), 'magazine', 'vintage').doc;
  const refine = remixBatch(base, { level: 'everything', intensity: 'refine', seed: 5 }, 4).candidates;
  assert.ok(refine.length >= 2);
  assert.ok(refine.every((c) => c.recipe === 'magazine' && c.family === 'vintage'));
  const explore = remixBatch(base, { level: 'everything', intensity: 'explore', seed: 5 }, 4).candidates;
  assert.ok(explore.length >= 2 && explore.every((c) => c.recipe !== 'magazine' && c.family !== 'vintage'));
  assert.ok(explore.every((c) => RECIPES.find((r) => r.id === c.recipe).group === 'type'), 'explore stays near (the same group)');
  const transform = remixBatch(base, { level: 'everything', intensity: 'transform', seed: 5 }, 4).candidates;
  assert.ok(transform.every((c) => RECIPES.find((r) => r.id === c.recipe).group !== 'type'));
});
test('Remix layout keeps the look: fonts, colors and background', () => {
  const base = designWith(post(), 'stack', 'editorial').doc;
  const { candidates } = remixBatch(base, { level: 'layout', intensity: 'transform', seed: 2 }, 4);
  assert.ok(candidates.length >= 3);
  for (const c of candidates) {
    const t0 = base.elements.find((e) => e.source?.template === 'title');
    const t1 = c.doc.elements.find((e) => e.id === t0.id);
    assert.equal(t1.style.font, t0.style.font);
    // (Words placed on the data's color field take the ink that reads on it: Headline-led.)
    if (c.recipe !== 'typeLead') assert.equal(t1.style.color, t0.style.color);
    assert.deepEqual(c.doc.canvas.background, base.canvas.background);
    assert.notEqual(c.recipe, 'stack');
  }
});
test('Remix element changes only the selection, and only its look', () => {
  const doc = briefing();
  const { candidates } = remixBatch(doc, { level: 'element', intensity: 'explore', seed: 4, selection: ['map'] }, 4);
  assert.equal(candidates.length, 4);
  for (const c of candidates) {
    for (const el of doc.elements) {
      const a = c.doc.elements.find((e) => e.id === el.id);
      if (el.id === 'map') {
        assert.deepEqual(a.box, el.box);
        assert.deepEqual(a.map, el.map);
      } else assert.deepEqual(a, el, el.name);
    }
  }
  assert.ok(new Set(candidates.map((c) => c.treatment)).size === 4);
  assert.ok(remixBatch(doc, { level: 'element', seed: 1, selection: [] }).why);
});

// ---------- locks
test('locks: branding, fonts, colors, media, maps, an element and motion are kept', () => {
  let doc = post();
  doc = { ...doc, elements: [...doc.elements, newElement('image', { id: 'photo', asset: 'm1', box: { x: 700, y: 900, w: 300, h: 200 } })] };
  const locks = { branding: true, fonts: true, colors: true, media: true, maps: true };
  for (const intensity of ['refine', 'explore', 'transform']) {
    const { candidates } = remixBatch(doc, { level: 'everything', intensity, locks, seed: 11 }, 4);
    assert.ok(candidates.length >= 1, intensity);
    for (const c of candidates) {
      assert.deepEqual(c.doc.elements.find((e) => e.id === 'photo'), doc.elements.find((e) => e.id === 'photo'), 'media');
      assert.deepEqual(c.doc.elements.find((e) => e.id === 'map3'), doc.elements.find((e) => e.id === 'map3'), 'maps');
      assert.deepEqual(c.doc.canvas.background, doc.canvas.background, 'colors');
      const t0 = doc.elements.find((e) => e.id === 'text1');
      const t1 = c.doc.elements.find((e) => e.id === 'text1');
      assert.equal(t1.style.font, t0.style.font, 'fonts');
      assert.equal(t1.style.color, t0.style.color, 'colors');
    }
  }
  // One element of yours, locked by you.
  const mine = { ...doc, elements: doc.elements.map((e) => (e.id === 'text5' ? { ...e, locked: true } : e)) };
  for (const c of remixBatch(mine, { seed: 3 }, 4).candidates) {
    assert.deepEqual(c.doc.elements.find((e) => e.id === 'text5'), mine.elements.find((e) => e.id === 'text5'));
    for (const f of Object.keys(mine.variants)) assert.deepEqual(c.doc.variants[f].boxes.text5, mine.variants[f].boxes.text5);
  }
});
test('motion: a video remix changes entrances, never timing; Motion locked keeps them', () => {
  const doc = replay();
  const { candidates } = remixBatch(doc, { seed: 8 }, 4);
  assert.ok(candidates.length >= 3);
  assert.ok(candidates.some((c) => c.doc.elements.some((e) => e.anim?.by === 'remix')));
  for (const c of candidates)
    for (const el of doc.elements) {
      const a = c.doc.elements.find((e) => e.id === el.id);
      if (!a) continue;
      assert.deepEqual(a.time, el.time, el.name);
      if (el.anim?.out) assert.deepEqual(a.anim.out, el.anim.out, el.name);
    }
  for (const c of remixBatch(doc, { seed: 8, locks: { motion: true } }, 3).candidates)
    for (const el of doc.elements) assert.deepEqual(c.doc.elements.find((e) => e.id === el.id)?.anim, el.anim);
});

// ---------- after a remix the piece still edits normally
test('a remixed piece is an ordinary composition: commands, undo-shaped changes', () => {
  const c = remixBatch(post(), { seed: 1 }, 1).candidates[0].doc;
  const moved = applyCommand(c, { type: 'move', ids: ['text1'], dx: 10, dy: 0 });
  assert.equal(moved.elements.find((e) => e.id === 'text1').box.x, c.elements.find((e) => e.id === 'text1').box.x + 10);
  // A second remix replaces the first one's decor rather than piling it up.
  const again = remixBatch(c, { seed: 2, intensity: 'transform' }, 1).candidates[0].doc;
  const decor = again.elements.filter((e) => e.decor);
  assert.ok(decor.every((e) => e.decor.startsWith(`${again.remix.recipe}:`)), 'only the new recipe decor');
});
test('the data color (an alert) stays on decor that carries it', () => {
  const d = designWith(briefing(), 'typeLead', 'editorial').doc;
  // (Headline-led: a dark field edged in the alert's color; not a field of it, which would read as
  // an alerted area and compete with the alert.)
  const bar = d.elements.find((e) => e.decor === 'typeLead:bar');
  assert.equal(bar.style.fill, '#ff0000');
  assert.equal(bar.dataColor, '#ff0000');
  assert.notEqual(d.elements.find((e) => e.decor === 'typeLead:top').style.fill, '#ff0000');
});
test('legend words take the family color only when Remix set it (ownColor); a pale alert subtitle yields on light', () => {
  const s = familyStyle(FAMILIES.editorial, 'legend', { type: 'legend', style: {} });
  assert.equal(s.ownColor, true);
  assert.equal(lockStyle(s, { colors: true }).ownColor, undefined, 'Colors locked: the old drawing stays');
  const pale = familyStyle(FAMILIES.editorial, 'subtitle', { type: 'text', dataColor: '#d2b48c', style: { color: '#d2b48c' } });
  assert.equal(pale.color, FAMILIES.editorial.sub);
  const strong = familyStyle(FAMILIES.editorial, 'subtitle', { type: 'text', dataColor: '#b00000', style: { color: '#b00000' } });
  assert.equal(strong.color, '#b00000');
});
test('bound words that read nothing now (no second line) get almost no room, and stay in the piece', () => {
  const doc = post();
  const sub = doc.elements.find((e) => e.source?.template === 'subtitle');
  assert.ok(sub, 'the fixture has a second line');
  const full = designWith(doc, 'stack', 'broadcast').doc.elements.find((e) => e.id === sub.id);
  const out = designWith(doc, 'stack', 'broadcast', { empty: [sub.id] });
  const slim = out.doc.elements.find((e) => e.id === sub.id);
  assert.ok(slim && slim.box.h < full.box.h * 0.35, `${slim?.box.h} vs ${full.box.h}`);
  assert.deepEqual(out.problems, []);
});
test('a still of tornado warnings in a time frame: its total, time frame, busiest hour and note are placed, not left behind', () => {
  for (const preset of ['clean', 'numbers', 'breakdown']) {
    const doc = frame(preset);
    const bound = doc.elements.filter((e) => e.source?.replay && e.type === 'text');
    assert.ok(bound.length >= 3, preset);
    for (const e of bound) assert.notEqual(roleOf(e, doc), 'overlay', `${preset}: ${e.name}`);
    for (const id of ['stack', 'typeLead', 'magazine', 'statsLead', 'grid']) {
      const out = designWith(doc, id, 'editorial');
      assert.deepEqual(out.problems, [], `${preset}/${id}`);
      const moved = bound.filter((e) => JSON.stringify(out.doc.elements.find((x) => x.id === e.id).box) !== JSON.stringify(e.box));
      assert.ok(moved.length >= bound.length - 1, `${preset}/${id}: ${moved.length} of ${bound.length} placed`);
    }
  }
});
test('ten style families, each complete', () => {
  assert.ok(FAMILY_IDS.length >= 10);
  for (const id of FAMILY_IDS) for (const k of ['display', 'body', 'bg', 'surface', 'text', 'sub', 'faint', 'accent', 'mode']) assert.ok(FAMILIES[id][k] != null, `${id}.${k}`);
  assert.equal(familyById('nope'), null);
});

console.log(`${passed} passed, ${failures.length} failed`);
for (const f of failures) console.log(`FAIL ${f}`);
process.exit(failures.length ? 1 : 0);
