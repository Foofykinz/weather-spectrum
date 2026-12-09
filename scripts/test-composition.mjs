// Tests for the composition document (src/studio/composition): the model,
// commands, geometry, migrations from older saved projects, and undo with
// compositions. Run: node scripts/test-composition.mjs
import assert from 'node:assert/strict';
import { newComposition, newElement, checkComposition, validSize, boxIn, SIZES } from '../src/studio/composition/document.js';
import { applyCommand, cloneElements, CommandRefused, withDescendants } from '../src/studio/composition/commands.js';
import { corners, hitElement, hitTest, inMarquee, alignMoves, distributeMoves, snapMove, resizeBox, rotationTo, elementBounds } from '../src/studio/composition/geometry.js';
import { compositionFromSnapshot, toSnapshotV3, elementFromLayer } from '../src/studio/composition/migrate.js';
import { encodeSnapshot, decodeSnapshot, sameSnapshot, historyBytes, trimHistory } from '../src/studio/undoHistory.js';
import { migrateSnapshot } from '../src/studio/projects.js';
import { createCompositionEditor } from '../src/studio/composition/editor.js';
import { PRESETS, presetElements, replacePlan, canBeReplaced, canReplaceWith, previewElements } from '../src/studio/composition/presets.js';
import { createMapData } from '../src/studio/composition/mapData.js';
import { alphaOf, veils, veilBox } from '../src/studio/composition/veils.js';
import { frameProblems, contrast, rgbaOf } from '../src/studio/composition/integrity.js';
import { impersonationProblem, wordingProblem } from '../src/studio/forecast/integrity.js';
import { forecastParts } from '../src/studio/composition/convert.js';
import { newForecast } from '../src/studio/forecast/model.js';
import { designFrom, applyDesign, designFits } from '../src/studio/composition/designs.js';
import { graphicLayout } from '../src/studio/layouts.js';
import { revise } from '../src/studio/projects.js';
import { textStylePatches } from '../src/studio/composition/restyle.js';
import { checkBackup, packBackup, readBackup, crc32, BACKUP_FORMAT, BACKUP_VERSION } from '../src/studio/backup.js';
import { projectIndexOf } from '../src/studio/db.js';
import { windowAt, poseAt, posedBox, poseFor, keyed, mixView, withKey } from '../src/studio/composition/animate.js';

let passed = 0;
const failures = [];
const asyncTests = [];
const atest = (name, fn) => asyncTests.push([name, fn]);
function test(name, fn) {
  try {
    fn();
    passed++;
  } catch (err) {
    failures.push(`${name}: ${err.message}`);
  }
}
const near = (a, b, eps = 1e-6, msg = '') => assert.ok(Math.abs(a - b) <= eps, `${msg} ${a} vs ${b}`);
const doc0 = () => {
  let d = newComposition({ format: '4x5' });
  d = applyCommand(d, { type: 'add', elements: [newElement('rect', { id: 'a', box: { x: 0, y: 0, w: 100, h: 100 } }), newElement('ellipse', { id: 'b', box: { x: 200, y: 0, w: 100, h: 100 } }), newElement('text', { id: 'c', box: { x: 400, y: 0, w: 100, h: 50 } }), newElement('credit', { id: 'cr', name: 'Source credit' })] });
  return d;
};

// ---------- document
test('a new composition is valid, serializable and has the shape asked for', () => {
  const d = newComposition({ format: '16x9' });
  assert.deepEqual([d.canvas.w, d.canvas.h], SIZES['16x9']);
  assert.deepEqual(checkComposition(d), []);
  assert.deepEqual(JSON.parse(JSON.stringify(d)), d);
});
test('element ids are unique and kept through serialization', () => {
  const d = doc0();
  const ids = d.elements.map((e) => e.id);
  assert.equal(new Set(ids).size, ids.length);
  const back = JSON.parse(JSON.stringify(d));
  assert.deepEqual(back.elements.map((e) => e.id), ids);
  assert.deepEqual(checkComposition(back), []);
});
test('custom sizes are validated against browser limits', () => {
  assert.equal(validSize(1920, 1080), null);
  assert.equal(validSize(4096, 2304), null);
  assert.ok(validSize(5000, 1000));
  assert.ok(validSize(4096, 4096));
  assert.ok(validSize(10, 1000));
  assert.ok(validSize(NaN, 100));
});
test('checkComposition finds duplicate ids, bad boxes and missing groups', () => {
  const d = doc0();
  const bad = { ...d, elements: [...d.elements, { ...d.elements[0] }, { ...newElement('rect'), box: { x: 'no' } }, { ...newElement('rect'), parent: 'nope' }] };
  const p = checkComposition(bad);
  assert.ok(p.some((x) => x.includes('share the id')));
  assert.ok(p.some((x) => x.includes('no valid box')));
  assert.ok(p.some((x) => x.includes('missing group')));
});

// ---------- commands
test('an update makes a new element and keeps every other element object (structural sharing)', () => {
  const d = doc0();
  const n = applyCommand(d, { type: 'update', id: 'b', patch: { style: { fill: '#ff0000' } } });
  assert.notEqual(n, d);
  assert.equal(n.elements[0], d.elements[0]);
  assert.notEqual(n.elements[1], d.elements[1]);
  assert.equal(n.elements[1].style.fill, '#ff0000');
  assert.equal(n.elements[1].style.stroke, d.elements[1].style.stroke); // the rest of the style kept
  assert.equal(d.elements[1].style.fill, null); // the old document untouched
});
test('a command that changes nothing returns the same document', () => {
  const d = doc0();
  assert.equal(applyCommand(d, { type: 'update', id: 'a', patch: { box: { x: 0 } } }), d);
  assert.equal(applyCommand(d, { type: 'move', ids: ['a'], dx: 0, dy: 0 }), d);
  assert.equal(applyCommand(d, { type: 'order', ids: ['cr'], to: 'front' }), d);
});
// (Changed 2026-12-08, owner: "we don't need to babysit people". Times, legends and the
// designation are yours like any element.)
test('times are yours: moved, restyled, hidden, faded or deleted', () => {
  const d = applyCommand(doc0(), { type: 'add', elements: [newElement('validity', { id: 'v', text: 'Valid Tue' })] });
  const moved = applyCommand(d, { type: 'move', ids: ['v'], dx: 10, dy: -20 });
  assert.equal(moved.elements.find((e) => e.id === 'v').box.x, d.elements.find((e) => e.id === 'v').box.x + 10);
  assert.ok(applyCommand(d, { type: 'update', id: 'v', patch: { style: { color: '#000000' } } }));
  assert.ok(!applyCommand(d, { type: 'remove', ids: ['v'] }).elements.some((e) => e.id === 'v'));
  assert.equal(applyCommand(d, { type: 'update', id: 'v', patch: { hidden: true } }).elements.find((e) => e.id === 'v').hidden, true);
  assert.equal(applyCommand(d, { type: 'update', id: 'v', patch: { opacity: 0.1 } }).elements.find((e) => e.id === 'v').opacity, 0.1);
});
test('a source credit is yours to hide, fade or delete', () => {
  const d = doc0();
  assert.ok(applyCommand(d, { type: 'update', id: 'cr', patch: { hidden: true } }).elements.find((e) => e.id === 'cr').hidden);
  assert.equal(applyCommand(d, { type: 'update', id: 'cr', patch: { opacity: 0.1 } }).elements.find((e) => e.id === 'cr').opacity, 0.1);
  assert.ok(!applyCommand(d, { type: 'remove', ids: ['cr'] }).elements.some((e) => e.id === 'cr'));
});
test('group: members follow the group in order; moving the group moves them; ungroup restores', () => {
  let d = doc0();
  d = applyCommand(d, { type: 'group', ids: ['a', 'b'], id: 'g1' });
  const order = d.elements.map((e) => e.id);
  assert.deepEqual(order.slice(0, 3), ['g1', 'a', 'b']);
  assert.ok(d.elements.filter((e) => e.parent === 'g1').length === 2);
  assert.deepEqual(d.elements.find((e) => e.id === 'g1').box, { x: 0, y: 0, w: 300, h: 100 });
  const m = applyCommand(d, { type: 'move', ids: ['g1'], dx: 50, dy: 5 });
  assert.equal(m.elements.find((e) => e.id === 'a').box.x, 50);
  assert.equal(m.elements.find((e) => e.id === 'b').box.y, 5);
  const u = applyCommand(m, { type: 'ungroup', id: 'g1' });
  assert.ok(!u.elements.some((e) => e.id === 'g1'));
  assert.ok(u.elements.every((e) => e.parent == null));
  assert.equal(u.elements.find((e) => e.id === 'a').box.x, 50);
});
test('only elements at the same level are grouped', () => {
  let d = applyCommand(doc0(), { type: 'group', ids: ['a', 'b'], id: 'g1' });
  assert.throws(() => applyCommand(d, { type: 'group', ids: ['a', 'c'] }), CommandRefused);
});
test('removing a group removes its members (and their shape overrides)', () => {
  let d = applyCommand(doc0(), { type: 'group', ids: ['a', 'b'], id: 'g1' });
  d = applyCommand(d, { type: 'setVariantBox', format: '1x1', id: 'a', box: { x: 1, y: 2, w: 3, h: 4 } });
  const r = applyCommand(d, { type: 'remove', ids: ['g1'] });
  assert.deepEqual(r.elements.map((e) => e.id), ['c', 'cr']);
  assert.deepEqual(r.variants['1x1'].boxes, {});
});
test('layer order: front, back, forward, backward (groups move as one)', () => {
  let d = doc0();
  const ids = (x) => x.elements.map((e) => e.id).join(',');
  assert.equal(ids(applyCommand(d, { type: 'order', ids: ['a'], to: 'front' })), 'b,c,cr,a');
  assert.equal(ids(applyCommand(d, { type: 'order', ids: ['c'], to: 'back' })), 'c,a,b,cr');
  assert.equal(ids(applyCommand(d, { type: 'order', ids: ['a'], to: 'forward' })), 'b,a,c,cr');
  assert.equal(ids(applyCommand(d, { type: 'order', ids: ['c'], to: 'backward' })), 'a,c,b,cr');
  d = applyCommand(d, { type: 'group', ids: ['a', 'b'], id: 'g1' });
  assert.equal(ids(applyCommand(d, { type: 'order', ids: ['c'], to: 'backward' })), 'c,g1,a,b,cr');
  assert.equal(ids(applyCommand(d, { type: 'order', ids: ['g1'], to: 'forward' })), 'c,g1,a,b,cr');
});
test('duplicate and paste: new ids, group kept among the copies, offset, protected copies become text', () => {
  let d = applyCommand(doc0(), { type: 'group', ids: ['a', 'b'], id: 'g1' });
  const n = applyCommand(d, { type: 'duplicate', ids: ['g1'], offset: 20 });
  assert.equal(n.elements.length, d.elements.length + 3);
  const copyG = n.elements.find((e) => e.type === 'group' && e.id !== 'g1');
  const members = n.elements.filter((e) => e.parent === copyG.id);
  assert.equal(members.length, 2);
  assert.equal(members[0].box.x, 20);
  const pasted = cloneElements([d.elements.find((e) => e.id === 'cr')], 0);
  assert.equal(pasted[0].type, 'text');
  assert.deepEqual(checkComposition(n), []);
});
test('withDescendants finds nested members', () => {
  let d = applyCommand(doc0(), { type: 'group', ids: ['a', 'b'], id: 'g1' });
  d = applyCommand(d, { type: 'group', ids: ['g1', 'c'], id: 'g2' });
  assert.deepEqual([...withDescendants(d, ['g2'])].sort(), ['a', 'b', 'c', 'g1', 'g2']);
});
test('layout variants: each shape keeps its own box', () => {
  let d = doc0();
  d = applyCommand(d, { type: 'setVariantBox', format: '16x9', size: [1920, 1080], id: 'a', box: { x: 900, y: 10, w: 100, h: 100 } });
  const a = d.elements.find((e) => e.id === 'a');
  assert.equal(boxIn(d, a, '16x9').x, 900);
  assert.equal(boxIn(d, a, '4x5').x, 0);
  // No box of its own in 1:1: the same relative place, scaled evenly.
  const sq = boxIn(d, d.elements.find((e) => e.id === 'b'), '1x1');
  near(sq.w, sq.h); // a circle stays a circle
  near(sq.x + sq.w / 2, 250); // its center at the same fraction across
  near(sq.y + sq.h / 2, 50 * (1080 / 1350));
});

// ---------- geometry
test('corners and bounds of a rotated box', () => {
  const c = corners({ x: 0, y: 0, w: 100, h: 50 }, 90);
  near(c[0][0], 75);
  near(c[0][1], -25);
  const b = elementBounds({ box: { x: 0, y: 0, w: 100, h: 50 }, rotation: 90 });
  near(b.w, 50);
  near(b.h, 100);
});
test('hit testing follows rotation (a corner area outside the rotated box misses)', () => {
  const el = newElement('rect', { box: { x: 0, y: 0, w: 200, h: 20 }, rotation: 90 });
  assert.ok(hitElement(el, [100, 10], 0));
  assert.ok(hitElement(el, [100, 90], 0)); // inside once rotated
  assert.ok(!hitElement(el, [5, 10], 0)); // was inside before rotation
});
test('hit testing: lines by distance, ellipses by shape, topmost wins, hidden and locked skipped', () => {
  const line = newElement('line', { box: { x: 0, y: 0, w: 100, h: 0 }, style: { strokeW: 10 } });
  assert.ok(hitElement(line, [50, 4], 0)); // a 10 px line covers 5 px either side
  assert.ok(!hitElement(line, [50, 20], 0));
  const el = newElement('ellipse', { box: { x: 0, y: 0, w: 100, h: 100 } });
  assert.ok(!hitElement(el, [3, 3], 0));
  const d = doc0();
  const over = newElement('rect', { id: 'top', box: { x: 0, y: 0, w: 50, h: 50 } });
  const els = [...d.elements, over];
  assert.equal(hitTest(els, [10, 10]).id, 'top');
  assert.equal(hitTest(els.map((e) => (e.id === 'top' ? { ...e, hidden: true } : e)), [10, 10]).id, 'a');
  assert.equal(hitTest(els.map((e) => (e.id === 'top' ? { ...e, locked: true } : e)), [10, 10]).id, 'a');
});
test('marquee selects what lies wholly inside', () => {
  const d = doc0();
  assert.deepEqual(inMarquee(d.elements, { x: -5, y: -5, w: 320, h: 120 }).map((e) => e.id), ['a', 'b']);
  assert.deepEqual(inMarquee(d.elements, { x: 315, y: 115, w: -320, h: -120 }).map((e) => e.id), ['a', 'b']); // dragged backwards
});
test('align and distribute', () => {
  const d = doc0();
  const els = d.elements.slice(0, 3);
  const right = alignMoves(els, 'right');
  assert.deepEqual(right.map((m) => m.dx), [400, 200, 0]);
  const els2 = [{ id: 'p', box: { x: 0, y: 0, w: 10, h: 10 } }, { id: 'q', box: { x: 15, y: 0, w: 10, h: 10 } }, { id: 'r', box: { x: 90, y: 0, w: 10, h: 10 } }];
  const dist = distributeMoves(els2, 'x');
  assert.equal(dist.find((m) => m.id === 'q').dx, 30);
});
test('snapping to the canvas middle and other elements', () => {
  const s = snapMove({ x: 487, y: 0, w: 100, h: 10 }, [], { w: 1080, h: 1350 }, 8);
  assert.equal(s.dx, 3);
  const s2 = snapMove({ x: 103, y: 500, w: 50, h: 10 }, [{ box: { x: 0, y: 0, w: 100, h: 100 } }], { w: 1080, h: 1350 }, 8);
  assert.equal(s2.dx, -3);
  assert.equal(snapMove({ x: 300, y: 300, w: 10, h: 10 }, [], { w: 1080, h: 1350 }, 8).dx, 0);
});
test('resizing from a handle keeps the opposite side in place, rotated or not, with and without ratio', () => {
  const el = { box: { x: 100, y: 100, w: 200, h: 100 }, rotation: 0 };
  assert.deepEqual(resizeBox(el, 'e', 50, 0), { x: 100, y: 100, w: 250, h: 100 });
  assert.deepEqual(resizeBox(el, 'nw', -20, -10), { x: 80, y: 90, w: 220, h: 110 });
  const r = resizeBox(el, 'se', 100, 0, { keepRatio: true });
  near(r.w / r.h, 2);
  // Rotated 90°: dragging the east handle down (screen) widens it, west edge stays.
  const rot = { box: { x: 100, y: 100, w: 200, h: 100 }, rotation: 90 };
  const before = corners(rot.box, 90);
  const after = corners(resizeBox(rot, 'e', 0, 40), 90);
  near(after[0][0], before[0][0], 1e-6, 'top-left x');
  near(after[0][1], before[0][1], 1e-6, 'top-left y');
  near(after[3][0], before[3][0], 1e-6);
});
test('rotation handle angles, with 15° snapping', () => {
  const el = { box: { x: 0, y: 0, w: 100, h: 100 } };
  near(rotationTo(el, [50, -100]), 0);
  near(rotationTo(el, [200, 50]), 90);
  near(rotationTo(el, [140, -30], true), 45); // 48.4° snaps to 45°
  near(rotationTo(el, [140, -30]), 48.37, 0.01);
});

// ---------- migration from older saved projects
const areas = (kind, format) => {
  const [w, h] = SIZES[format];
  const map = kind === 'video' ? (format === '16x9' ? { x: 0, y: 0, w: 1180, h: 1080 } : { x: 0, y: 312, w: 1080, h: 800 }) : { x: 0, y: 230, w: w, h: h - 560 };
  return { frame: { x: 0, y: 0, w, h }, map };
};
const groupOf = (t) => (t.startsWith('f') ? 'forecast' : t.startsWith('p') || t.startsWith('b') ? 'posts' : 'content');
const env = { groupOf, areasFor: areas };
const v1 = { v: 1, template: 'top3', thumbMode: false, data: { kind: 'year', year: 2024 }, words: { hook: 'Old', edits: { key: '', list: {} }, title: '', subtitle: '', thumb: null, callouts: null }, media: { music: { mediaId: 'm1', name: 'song.mp3' } }, view: null,
  layers: [
    { id: 'L1', type: 'text', anchor: 'frame', x: 0.2, y: 0.4, w: 0.6, h: 0.08, text: 'Hi', size: 64, weight: 800, color: '#fff', align: 'center', opacity: 1, shadow: true, from: 1, to: 4 },
    { id: 'L2', type: 'box', anchor: 'map', x: 0.1, y: 0.1, w: 0.5, h: 0.25, fill: 'rgba(0,0,0,0.5)', stroke: '#38bdf8', strokeW: 4, radius: 18, opacity: 0.8 },
    { id: 'L3', type: 'arrow', anchor: 'frame', x: 0.6, y: 0.6, x2: 0.3, y2: 0.4, stroke: '#ff0', strokeW: 12, w: 0, h: 0 },
    { id: 'L4', type: 'image', anchor: 'frame', x: 0.3, y: 0.3, w: 0.4, h: 0.2, mediaId: 'img1', ratio: 2 },
    { id: 'L5', type: 'clip', anchor: 'frame', x: 0.5, y: 0.3, w: 0.4, h: 0.2, mediaId: 'vid1', trimIn: 2, from: 0, to: 3 },
  ],
  design: { format: '9x16', gFormat: '4x5', kitId: 'k1' } };
test('a v1 video project migrates to v3 with the template under its layers, in order', () => {
  const s = toSnapshotV3(migrateSnapshot(v1), env);
  assert.equal(s.v, 3);
  assert.ok(!('layers' in s));
  const c = s.composition;
  assert.deepEqual(checkComposition(c), []);
  assert.deepEqual(c.elements.map((e) => e.id), ['template', 'L1', 'L2', 'L3', 'L4', 'L5']);
  assert.deepEqual(c.elements.map((e) => e.type), ['template', 'text', 'rect', 'line', 'image', 'clip']);
  assert.equal(c.kind, 'video');
  assert.deepEqual([c.canvas.w, c.canvas.h], [1080, 1920]);
  assert.equal(c.brand.kitId, 'k1');
  assert.deepEqual(c.assets.map((a) => a.id).sort(), ['img1', 'm1', 'vid1']);
  // Everything else in the snapshot is untouched.
  assert.equal(s.words.hook, 'Old');
  assert.deepEqual(s.media, v1.media);
});
test('migrated layers keep their exact place in the project shape and every other shape', () => {
  const c = compositionFromSnapshot(migrateSnapshot(v1), env);
  const L2 = c.elements.find((e) => e.id === 'L2');
  assert.deepEqual(L2.box, { x: 108, y: 392, w: 540, h: 200 }); // on the 9:16 map (0, 312, 1080 x 800)
  assert.deepEqual(c.variants['16x9'].boxes.L2, { x: 118, y: 108, w: 590, h: 270 }); // on 16:9's map
  const L1 = c.elements.find((e) => e.id === 'L1');
  assert.deepEqual(c.variants['1x1'].boxes.L1, { x: 216, y: 432, w: 648, h: 86.4 });
  assert.deepEqual(L1.time, { from: 1, to: 4 });
  // The arrow's tip (x2, y2) is where it was: points run from tail to tip inside its box.
  const L3 = c.elements.find((e) => e.id === 'L3');
  const tip = [L3.box.x + L3.points[1][0] * L3.box.w, L3.box.y + L3.points[1][1] * L3.box.h];
  near(tip[0], 0.3 * 1080);
  near(tip[1], 0.4 * 1920);
  // Images keep their shape (ratio), centered where they were.
  const L4 = c.elements.find((e) => e.id === 'L4');
  near(L4.box.w / L4.box.h, 2, 0.01);
});
test('migration is deterministic and never changes the old snapshot', () => {
  const src = JSON.parse(JSON.stringify(v1));
  const a = toSnapshotV3(migrateSnapshot(src), env);
  const b = toSnapshotV3(migrateSnapshot(src), env);
  assert.equal(JSON.stringify(a), JSON.stringify(b));
  assert.deepEqual(src, v1);
  assert.equal(toSnapshotV3(a, env), a); // already v3: as it is
});
test('a v2 forecast project migrates as a forecast graphic with its times as integrity data', () => {
  const v2 = { v: 2, template: 'fSnow', data: {}, words: {}, layers: [], design: { gFormat: '1x1' }, forecast: { kind: 'fSnow', title: 'Snow totals', features: [], times: { issued: '2026-12-01T09:00', validFrom: '2026-12-01T12:00', validTo: '2026-12-02T12:00', tz: 'America/Chicago' } } };
  const s = toSnapshotV3(v2, env);
  assert.equal(s.composition.kind, 'forecast');
  assert.deepEqual([s.composition.canvas.w, s.composition.canvas.h], [1080, 1080]);
  assert.equal(s.composition.integrity.independent, true);
  assert.equal(s.composition.integrity.validTo, '2026-12-02T12:00');
  assert.equal(s.forecast, v2.forecast); // the forecast document itself is untouched
});
test('a thumbnail project migrates at 16:9; an empty layer list gives just the template', () => {
  const s = toSnapshotV3({ ...v1, thumbMode: true, layers: [] }, env);
  assert.equal(s.composition.canvas.format, '16x9');
  assert.equal(s.composition.elements.length, 1);
});
test('a layer of an unknown type is left out rather than breaking the project', () => {
  const s = toSnapshotV3({ ...v1, layers: [...v1.layers, { id: 'X', type: 'sparkle' }] }, env);
  assert.ok(!s.composition.elements.some((e) => e.id === 'X'));
  assert.equal(elementFromLayer({ id: 'Y', type: 'nope' }, areas('video', '9x16')), null);
});

// ---------- undo with compositions
test('undo shares unchanged elements between steps and restores exactly', () => {
  const big = newComposition({ format: '4x5' });
  const els = Array.from({ length: 400 }, (_, i) => newElement('text', { id: `t${i}`, text: 'x'.repeat(200), box: { x: i, y: i, w: 100, h: 40 } }));
  let comp = applyCommand(big, { type: 'add', elements: els });
  const snap = (c) => ({ v: 3, template: 'fBlank', composition: c, design: {} });
  const steps = [encodeSnapshot(snap(comp))];
  for (let i = 0; i < 30; i++) {
    comp = applyCommand(comp, { type: 'move', ids: [`t${i}`], dx: 5, dy: 0 });
    steps.push(encodeSnapshot(snap(comp)));
  }
  const one = historyBytes([steps[0]]);
  const all = historyBytes(steps);
  assert.ok(all - one < 31 * 1200, `${all - one} bytes for 30 steps`);
  const back = decodeSnapshot(steps[10]);
  assert.equal(JSON.stringify(back), JSON.stringify(decodeSnapshot(steps[10])));
  assert.equal(back.composition.elements[3].box.x, 3 + 5);
  assert.equal(back.composition.elements[20].box.x, 20);
  assert.ok(sameSnapshot(encodeSnapshot(back), steps[10]));
  assert.ok(!('layers' in back)); // no key a v3 snapshot didn't have
});
test('exceptionally large documents keep fewer than 5 steps, never none', () => {
  const h = { past: [], future: [], last: null };
  for (let i = 0; i < 8; i++) h.past.push({ skel: 'x'.repeat(1000) + i, f: null, l: [], c: null });
  h.last = h.past[7];
  trimHistory(h, { maxBytes: 1500, hardBytes: 2500 });
  assert.equal(h.past.length, 2); // two 1 KB steps fit under the 2.5 KB ceiling
  trimHistory(h, { maxBytes: 1500, hardBytes: 1500 });
  assert.equal(h.past.length, 1);
  const h2 = { past: h.past.slice(), future: [], last: h.last };
  trimHistory(h2, { maxBytes: 1500, hardBytes: 2500 });
  assert.equal(h2.past.length, 1);
});

// ---------- the editor (pointer and keys, with a stand-in host)
function hostFor(doc, format = null) {
  const h = { doc, steps: [], live: 0, notes: [], clip: null, fmt: format };
  h.host = {
    getDoc: () => h.doc,
    setDoc: (d, { live } = {}) => {
      h.doc = d;
      if (live) h.live++;
      else h.steps.push(d);
    },
    format: () => h.fmt || h.doc.canvas.format,
    pxPerScreen: () => 1,
    notify: (t) => h.notes.push(t),
    clipboard: { get: () => h.clip, set: (v) => (h.clip = v) },
  };
  h.ed = createCompositionEditor(h.host);
  return h;
}
const elOf = (h, id) => h.doc.elements.find((e) => e.id === id);
test('editor: click selects, drag moves, the whole drag is one step', () => {
  const h = hostFor(doc0());
  h.ed.down([50, 50]);
  for (let i = 1; i <= 20; i++) h.ed.move([50 + i * 3, 50 + i], { altKey: true }); // (no snapping: this is about the step)
  h.ed.up([110, 70]);
  assert.deepEqual(h.ed.state.sel, ['a']);
  assert.ok(h.live >= 19);
  assert.equal(h.steps.length, 1);
  assert.equal(elOf(h, 'a').box.x, 60);
  assert.equal(elOf(h, 'a').box.y, 20);
});
test('editor: a tiny wobble is a click, not a move', () => {
  const h = hostFor(doc0());
  h.ed.down([50, 50]);
  h.ed.move([52, 51]);
  h.ed.up([52, 51]);
  assert.equal(h.steps.length, 0);
  assert.equal(elOf(h, 'a').box.x, 0);
});
test('editor: shift-click adds and removes; empty click clears; marquee selects', () => {
  const h = hostFor(doc0());
  h.ed.down([50, 50]);
  h.ed.up([50, 50]);
  h.ed.down([250, 50], { shiftKey: true });
  h.ed.up([250, 50]);
  assert.deepEqual(h.ed.state.sel, ['a', 'b']);
  h.ed.down([250, 50], { shiftKey: true });
  h.ed.up([250, 50]);
  assert.deepEqual(h.ed.state.sel, ['a']);
  h.ed.down([800, 800]);
  h.ed.up([800, 800]);
  assert.deepEqual(h.ed.state.sel, []);
  h.ed.down([-10, -10]);
  h.ed.move([520, 120]);
  h.ed.up([520, 120]);
  assert.deepEqual(h.ed.state.sel.sort(), ['a', 'b', 'c']);
});
test('editor: drag snaps to the canvas middle; Alt turns snapping off', () => {
  const h = hostFor(doc0());
  h.ed.down([50, 50]);
  h.ed.move([50 + 487, 50]); // box center to 537: 3 px off the middle (540)
  h.ed.up([537, 50]);
  assert.equal(elOf(h, 'a').box.x + 50, 540);
  const h2 = hostFor(doc0());
  h2.ed.down([50, 50]);
  h2.ed.move([537, 50], { altKey: true });
  h2.ed.up([537, 50]);
  assert.equal(elOf(h2, 'a').box.x + 50, 537);
});
test('editor: resize from a corner handle; pictures keep their proportions', () => {
  const h = hostFor(doc0());
  h.ed.down([50, 50]);
  h.ed.up([50, 50]);
  h.ed.down([100, 100]); // the se handle
  h.ed.move([150, 120]);
  h.ed.up([150, 120]);
  assert.deepEqual(elOf(h, 'a').box, { x: 0, y: 0, w: 150, h: 120 });
  let d = applyCommand(doc0(), { type: 'add', elements: [newElement('image', { id: 'img', box: { x: 600, y: 600, w: 200, h: 100 } })] });
  const h2 = hostFor(d);
  h2.ed.actions.select(['img']);
  h2.ed.down([800, 700]);
  h2.ed.move([900, 700]);
  h2.ed.up([900, 700]);
  near(elOf(h2, 'img').box.w / elOf(h2, 'img').box.h, 2);
});
test('editor: rotate handle sets the rotation in 15° steps', () => {
  const h = hostFor(doc0());
  h.ed.actions.select(['a']);
  h.ed.down([50, -34]); // the rotate handle above the box
  h.ed.move([150, 50]);
  h.ed.up([150, 50]);
  assert.equal(elOf(h, 'a').rotation, 90);
});
test('editor: a line end follows the pointer and the box refits', () => {
  let d = applyCommand(doc0(), { type: 'add', elements: [newElement('line', { id: 'ln', box: { x: 600, y: 600, w: 200, h: 0 }, points: [[0, 0], [1, 0]] })] });
  const h = hostFor(d);
  h.ed.actions.select(['ln']);
  h.ed.down([800, 600]);
  h.ed.move([800, 800]);
  h.ed.up([800, 800]);
  const ln = elOf(h, 'ln');
  const tip = [ln.box.x + ln.points[1][0] * ln.box.w, ln.box.y + ln.points[1][1] * ln.box.h];
  assert.deepEqual(tip, [800, 800]);
  const tail = [ln.box.x + ln.points[0][0] * ln.box.w, ln.box.y + ln.points[0][1] * ln.box.h];
  assert.deepEqual(tail, [600, 600]);
});
test('editor: keys nudge, duplicate, group, order, copy and paste, delete', () => {
  const h = hostFor(doc0());
  h.ed.actions.select(['a']);
  h.ed.key({ key: 'ArrowRight' });
  h.ed.key({ key: 'ArrowDown', shiftKey: true });
  assert.deepEqual([elOf(h, 'a').box.x, elOf(h, 'a').box.y], [1, 10]);
  h.ed.key({ key: 'd', ctrlKey: true });
  assert.equal(h.doc.elements.length, 5);
  h.ed.actions.select(['a', 'b']);
  h.ed.key({ key: 'g', ctrlKey: true });
  const g = h.doc.elements.find((e) => e.type === 'group');
  assert.deepEqual(h.ed.state.sel, [g.id]);
  h.ed.key({ key: ']', ctrlKey: true, shiftKey: true });
  assert.equal(h.doc.elements[h.doc.elements.length - 1].parent, g.id); // the group's last member on top
  h.ed.key({ key: 'c', ctrlKey: true });
  h.ed.key({ key: 'v', ctrlKey: true });
  assert.equal(h.doc.elements.filter((e) => e.type === 'group').length, 2);
  h.ed.key({ key: 'Delete' });
  assert.equal(h.doc.elements.filter((e) => e.type === 'group').length, 1);
  h.ed.actions.select(['cr']);
  h.ed.key({ key: 'Delete' });
  assert.ok(!elOf(h, 'cr')); // a source credit can be deleted
});
test('editor: clicking a group member selects the group; Ctrl-click the member', () => {
  let d = applyCommand(doc0(), { type: 'group', ids: ['a', 'b'], id: 'g1' });
  const h = hostFor(d);
  h.ed.down([50, 50]);
  h.ed.up([50, 50]);
  assert.deepEqual(h.ed.state.sel, ['g1']);
  h.ed.down([50, 50], { ctrlKey: true });
  h.ed.up([50, 50]);
  assert.deepEqual(h.ed.state.sel, ['a']);
});
test('editor: locked elements are not picked or moved; cancel puts a drag back', () => {
  let d = applyCommand(doc0(), { type: 'update', id: 'a', patch: { locked: true } });
  const h = hostFor(d);
  h.ed.down([50, 50]);
  h.ed.up([50, 50]);
  assert.deepEqual(h.ed.state.sel, []);
  const h2 = hostFor(doc0());
  h2.ed.down([250, 50]);
  h2.ed.move([400, 50]);
  h2.ed.cancel();
  assert.equal(elOf(h2, 'b').box.x, 200);
});
test('editor: in another shape, moves are saved as that shape\'s own boxes', () => {
  const h = hostFor(doc0(), '1x1');
  const before = elOf(h, 'a').box;
  const startBox = boxIn(h.doc, elOf(h, 'a'), '1x1');
  h.ed.down([startBox.x + 10, startBox.y + 10]);
  h.ed.move([startBox.x + 210, startBox.y + 10], { altKey: true });
  h.ed.up([startBox.x + 210, startBox.y + 10]);
  assert.deepEqual(elOf(h, 'a').box, before); // the 4:5 layout untouched
  assert.equal(h.doc.variants['1x1'].boxes.a.x, startBox.x + 200);
});
test('editor: align and distribute through actions', () => {
  const h = hostFor(doc0());
  h.ed.actions.select(['a', 'b', 'c']);
  h.ed.actions.align('bottom');
  assert.deepEqual(['a', 'b', 'c'].map((id) => elOf(h, id).box.y + elOf(h, id).box.h), [100, 100, 100]);
  h.ed.actions.distribute('x');
  assert.equal(elOf(h, 'b').box.x, 200);
  h.ed.actions.select(['c']);
  h.ed.actions.align('hcenter', true);
  assert.equal(elOf(h, 'c').box.x + 50, 540);
});
test('editor: the overlay shows rotated handles and nothing for locked or groups', () => {
  const h = hostFor(applyCommand(doc0(), { type: 'update', id: 'a', patch: { rotation: 90 } }));
  h.ed.actions.select(['a']);
  const o = h.ed.overlay();
  near(o.handles.at.n[0], 100);
  near(o.handles.at.n[1], 50);
  near(o.handles.rotate[0], 134);
});

// ---------- presets
test('every preset gives valid, editable elements inside the canvas, in every shape', () => {
  for (const f of ['9x16', '16x9', '1x1', '4x5']) {
    const [w, h] = SIZES[f];
    for (const p of PRESETS) {
      const els = presetElements(p.id, { w, h, accent: '#ff8800' });
      let d = applyCommand(newComposition({ format: f }), { type: 'add', elements: els });
      assert.deepEqual(checkComposition(d), [], `${p.id} ${f}`);
      for (const e of els.filter((x) => x.type !== 'group')) {
        const b = elementBounds(e);
        assert.ok(b.x >= -1 && b.y >= -1 && b.x + b.w <= w + 1 && b.y + b.h <= h + 1, `${p.id} ${f} ${e.type} outside: ${JSON.stringify(b)}`);
      }
      if (p.group === 'Maps') {
        // Each map with its own source credit (not grouped: the credit can be placed on its own).
        const maps = els.filter((e) => e.type === 'map');
        assert.ok(maps.length >= 1 && maps.every((m) => els.some((e) => e.type === 'credit' && e.source?.map === m.id)), `${p.id}: a credit for every map`);
        continue;
      }
      if (p.group === 'Statistics') {
        // Each statistics map with its own legend (not grouped, as with a map's credit).
        for (const m of els.filter((e) => e.type === 'statmap')) assert.ok(els.some((e) => e.type === 'legend' && e.source?.stat && e.source.map === m.id), `${p.id}: a legend for every statistics map`);
        assert.ok(!els.some((e) => e.type === 'group'), `${p.id}: no group`);
        continue;
      }
      const g = els.find((e) => e.type === 'group');
      if (els.length > 1) assert.ok(g && els.filter((e) => e.parent === g.id).length === els.length - 1, `${p.id}: one group holding the rest`);
    }
  }
});
test("a map's credit can be deleted on its own, and goes with its map", () => {
  let d = applyCommand(newComposition({ format: '4x5' }), { type: 'add', elements: presetElements('mapPair', { w: 1080, h: 1350 }) });
  const [m1, m2] = d.elements.filter((e) => e.type === 'map');
  const c1 = d.elements.find((e) => e.source?.map === m1.id);
  assert.ok(!applyCommand(d, { type: 'remove', ids: [c1.id] }).elements.some((e) => e.id === c1.id));
  const r = applyCommand(d, { type: 'remove', ids: [m1.id] });
  assert.ok(!r.elements.some((e) => e.id === m1.id || e.id === c1.id));
  assert.ok(r.elements.some((e) => e.id === m2.id) && r.elements.some((e) => e.source?.map === m2.id));
});
test('a forecast map comes with its own legend: yours to delete, and gone with its map', () => {
  let d = applyCommand(newComposition({ format: '4x5' }), { type: 'add', elements: presetElements('forecastMap', { w: 1080, h: 1350, view: { w: -105, e: -90, s: 30, n: 42 } }) });
  const map = d.elements.find((e) => e.type === 'map');
  const legend = d.elements.find((e) => e.type === 'legend');
  assert.ok(map.map.layers.some((l) => l.forecast) && legend.source.map === map.id);
  assert.deepEqual(map.map.view, { w: -105, e: -90, s: 30, n: 42 }); // starts on your forecast's own view
  const noLegend = applyCommand(d, { type: 'remove', ids: [legend.id] });
  assert.ok(!noLegend.elements.some((e) => e.id === legend.id) && noLegend.elements.some((e) => e.id === map.id), 'the legend alone goes');
  assert.ok(!applyCommand(d, { type: 'remove', ids: [map.id] }).elements.some((e) => e.id === legend.id));
});
test('customize layout: a forecast becomes editable parts, inside the canvas in every shape, required pieces included', () => {
  const doc = newForecast('fSevere');
  doc.refs = [{ id: 'spc-cat-1', on: true, opacity: 0.5, inExport: true }, { id: 'radar', on: true, inExport: false }];
  for (const f of ['4x5', '1x1', '9x16', '16x9']) {
    const L = graphicLayout('forecast', f);
    const els = forecastParts({ doc, layout: L, style: { bg: '#0b1220' }, accent: '#38bdf8', backdrop: 'terrain', refs: doc.refs });
    let d = { ...newComposition({ format: f }), elements: [] };
    d = applyCommand(d, { type: 'add', elements: els });
    assert.deepEqual(checkComposition(d), [], f);
    for (const e of els) {
      const b = elementBounds(e);
      assert.ok(b.x >= -1 && b.y >= -1 && b.x + b.w <= L.fw + 1 && b.y + b.h <= L.fh + 1, `${f} ${e.name} outside: ${JSON.stringify(b)}`);
    }
    for (const t of ['designation', 'validity', 'credit', 'legend']) assert.ok(els.some((e) => e.type === t), `${f}: ${t}`);
    const map = els.find((e) => e.type === 'map');
    assert.deepEqual(map.box, { ...L.map });
    assert.ok(map.map.layers.some((l) => l.forecast) && map.map.layers.some((l) => l.ref === 'spc-cat-1') && !map.map.layers.some((l) => l.ref === 'radar')); // only what's in the image
    assert.deepEqual(map.map.view, doc.view);
  }
});
// (Added 2026-12-08, element library L5: Replace, keys and their pictures.)
test('Replace: a text for a text keeps its place and words; a piece for a piece keeps the words in reading order', () => {
  const old = presetElements('headline', { w: 1080, h: 1350 });
  old[0].text = 'Storms tonight';
  old[0].box = { x: 60, y: 100, w: 700, h: 120 };
  const one = replacePlan(old, presetElements('headlineImpact', { w: 1080, h: 1350 }), { w: 1080, h: 1350 });
  assert.equal(one.length, 1);
  assert.deepEqual(one[0].box, old[0].box);
  assert.equal(one[0].text, 'Storms tonight');
  assert.equal(one[0].style.font, 'anton');
  // A lower third (headline, second line) into a note card (title, words): both kept, in order.
  const lt = presetElements('lowerThird', { w: 1080, h: 1350 });
  const words = lt.filter((e) => e.type === 'text');
  words[0].text = 'Flooding in the valley';
  words[1].text = 'Roads closed until morning';
  const card = replacePlan(lt, presetElements('noteCard', { w: 1080, h: 1350 }), { w: 1080, h: 1350 });
  const said = card.filter((e) => e.type === 'text').sort((a, b) => a.box.y - b.box.y).map((e) => e.text);
  assert.deepEqual(said, ['Flooding in the valley', 'Roads closed until morning']);
  const g = card.find((e) => e.type === 'group');
  assert.ok(g && card.filter((e) => e.parent === g.id).length === card.length - 1, 'one group holding the rest');
  for (const e of card) assert.ok(e.box.x >= -1 && e.box.y >= -1 && e.box.x + e.box.w <= 1081 && e.box.y + e.box.h <= 1351, `inside: ${JSON.stringify(e.box)}`);
  // Centred on the old piece, about as wide.
  const B = lt[0].box;
  assert.ok(Math.abs(g.box.x + g.box.w / 2 - (B.x + B.w / 2)) < 2 && Math.abs(g.box.w - lt.find((e) => e.type === 'group').box.w) < 2);
});
test('Replace: into a piece with fewer lines, the biggest words are the ones kept (never the kicker over its headline)', () => {
  const kh = presetElements('headlineKicker', { w: 1080, h: 1350 });
  const texts = kh.filter((e) => e.type === 'text').sort((a, b) => (b.style.size || 0) - (a.style.size || 0));
  texts[0].text = 'Storms this evening';
  texts[1].text = 'TONIGHT';
  const band = replacePlan(kh, presetElements('headlineBand', { w: 1080, h: 1350 }), { w: 1080, h: 1350 });
  const said = band.filter((e) => e.type === 'text').map((e) => e.text);
  assert.ok(said.includes('Storms this evening'), JSON.stringify(said));
});
test('Replace: only plain design pieces are swapped, and never for maps, keys or data', () => {
  assert.ok(canBeReplaced(presetElements('headline', {})));
  assert.ok(canBeReplaced(presetElements('lowerThird', {})));
  assert.ok(!canBeReplaced(presetElements('map', {})), 'a map');
  assert.ok(!canBeReplaced(presetElements('dataWarnings', {})), 'a value bound to data');
  assert.ok(!canBeReplaced([newElement('credit', { text: 'Data: NOAA' })]), 'a credit');
  assert.ok(!canBeReplaced([{ ...presetElements('headline', {})[0], locked: true }]), 'locked');
  for (const id of ['map', 'mapRound', 'keyCard', 'dataHighs', 'statMap']) assert.ok(!canReplaceWith(id), id);
  for (const id of ['headlineBand', 'scrimTop', 'noteCard', 'ticker']) assert.ok(canReplaceWith(id), id);
});
test('Replace: one step in the same drawing place, and Undo brings the old piece back', () => {
  const base = applyCommand(newComposition({ format: '4x5' }), { type: 'add', elements: [newElement('rect', { id: 'under', box: { x: 0, y: 0, w: 10, h: 10 } }), ...presetElements('lowerThird', {}), newElement('rect', { id: 'over', box: { x: 0, y: 0, w: 10, h: 10 } })] });
  const h = hostFor(base);
  const lt = base.elements.filter((e) => e.type === 'group' || e.parent);
  const fresh = replacePlan(lt, presetElements('ticker', {}), { w: 1080, h: 1350 });
  h.ed.actions.replace([lt[0].id], fresh);
  const doc = h.doc;
  assert.equal(h.steps.length, 1, 'one step (one Undo)');
  assert.deepEqual(checkComposition(doc), []);
  assert.equal(doc.elements[0].id, 'under');
  assert.equal(doc.elements[doc.elements.length - 1].id, 'over');
  assert.ok(!doc.elements.some((e) => lt.some((x) => x.id === e.id)), 'the old piece is gone');
  assert.equal(doc.elements.length, 2 + fresh.length);
  assert.deepEqual(h.ed.state.sel, [fresh.find((e) => e.type === 'group').id]);
});
test('Keys: a key piece is bound where it is added, and its library picture shows no data colors', () => {
  for (const id of ['keyCard', 'keyStrip']) {
    const k = presetElements(id, {}).find((e) => e.type === 'legend');
    assert.equal(k.source, null);
    assert.equal(k.style.fill, null, 'its card is a shape of its own');
    const pic = previewElements(id, {});
    assert.ok(!pic.some((e) => e.type === 'legend'));
    for (const e of pic.filter((x) => x.type === 'rect' && /^rgb\(/.test(x.style.fill || ''))) {
      const [r, g, b] = e.style.fill.match(/\d+/g).map(Number);
      assert.ok(r === g && g === b, `gray: ${e.style.fill}`);
    }
  }
});
test('presets use your accent color and make new ids each time', () => {
  const a = presetElements('lowerThird', { accent: '#ff8800' });
  assert.ok(a.some((e) => e.style?.fill === '#ff8800'));
  const b = presetElements('lowerThird', {});
  assert.ok(a.every((e) => !b.some((x) => x.id === e.id)));
});

// ---------- checks on the final frame
const credited = (patch = {}, extra = []) => {
  let d = newComposition({ format: '4x5' });
  d = applyCommand(d, { type: 'add', elements: [newElement('credit', { id: 'cr', text: 'Data: NOAA', box: { x: 40, y: 1260, w: 1000, h: 60 }, style: { size: 24, color: '#ffffff' }, ...patch }), ...extra] });
  return d;
};
const probs = (d, opts = {}) => frameProblems({ doc: d, size: [1080, 1350], elements: d.elements, background: () => [11, 18, 32], ...opts });
test('frame checks: a readable credit on the canvas passes', () => {
  assert.deepEqual(probs(credited()), []);
});
test('frame checks: required times off the edge, too small, too faint or too low in contrast are refused, with the reason', () => {
  const timed = (patch) => {
    const d = newComposition({ format: '4x5' });
    return applyCommand(d, { type: 'add', elements: [newElement('validity', { id: 'v', text: 'Valid Tue', box: { x: 40, y: 1260, w: 1000, h: 60 }, style: { size: 24, color: '#ffffff' }, ...patch })] });
  };
  assert.match(probs(timed({ box: { x: 40, y: 1320, w: 1000, h: 60 } }))[0].message, /off the edge/);
  assert.match(probs(timed({ style: { size: 10, color: '#ffffff' } }))[0].message, /too small/);
  assert.match(probs(timed({ opacity: 0.3 }))[0].message, /too faint/);
  assert.match(probs(timed({ style: { size: 24, color: '#1e293b' } }))[0].message, /contrast/);
  // A background of its own fixes the contrast.
  assert.deepEqual(probs(timed({ style: { size: 24, color: '#1e293b', fill: '#ffffff' } })), []);
});
test('frame checks: times shown in two parts need both parts; one part alone is refused with a one-tap fix', () => {
  const v = (id, part, y) => newElement('validity', { id, text: 'x', box: { x: 40, y, w: 1000, h: 50 }, style: { size: 24, color: '#ffffff', ...(part ? { part } : {}) } });
  const with_ = (...els) => applyCommand(newComposition({ format: '4x5' }), { type: 'add', elements: els });
  assert.deepEqual(probs(with_(v('a', null, 1200))), [], 'both in one (as always)');
  assert.deepEqual(probs(with_(v('a', 'valid', 1200), v('b', 'issued', 1260))), [], 'valid and issued apart');
  const only = probs(with_(v('a', 'valid', 1200)));
  assert.equal(only.length, 1);
  assert.match(only[0].message, /issued/);
  assert.deepEqual(only[0].fix.style, { part: 'both' });
  assert.match(probs(with_(v('b', 'issued', 1200)))[0].message, /valid/);
  // A hidden part doesn't count as shown.
  const hid = with_(v('a', 'valid', 1200), { ...v('b', 'issued', 1260), hidden: true });
  assert.match(probs(hid)[0].message, /issued/);
});
test('frame checks: a source credit never stops a save (off the edge, tiny, faint, covered)', () => {
  assert.deepEqual(probs(credited({ box: { x: 40, y: 1320, w: 1000, h: 60 }, style: { size: 8, color: '#1e293b' }, opacity: 0.2 })), []);
});
test('frame checks: sizes count in the shape being exported', () => {
  const d = credited({ style: { size: 18, color: '#ffffff' } });
  assert.deepEqual(probs(d), []); // 18 px at 1080 wide
  const half = d.elements.map((e) => ({ ...e, box: { x: e.box.x / 2, y: e.box.y / 2, w: e.box.w / 2, h: e.box.h / 2 } })); // boxes in that shape
  const small = frameProblems({ doc: d, size: [540, 675], elements: half, background: () => [0, 0, 0] });
  assert.deepEqual(small, []); // half size, half the minimum: still fine
});
test("frame checks: anything may cover a template's credit", () => {
  const d = credited({}, [newElement('rect', { id: 'cover', name: 'Big box', box: { x: 0, y: 1100, w: 1080, h: 120 } })]);
  assert.deepEqual(probs(d, { templateCredit: { x: 140, y: 1200, w: 800, h: 120 } }), []);
});
test('frame checks: a credit with nothing to say (a map with no products) is not checked', () => {
  assert.deepEqual(probs(credited({ opacity: 0.6, box: { x: 40, y: 1400, w: 10, h: 10 } }), { hasWords: () => false }), []);
});
test('frame checks: required pieces may not cover one another', () => {
  const d = credited({}, [newElement('designation', { id: 'ds', text: 'Independent forecast', box: { x: 40, y: 1260, w: 1000, h: 60 }, style: { size: 24, color: '#ffffff' } }), newElement('validity', { id: 'v', text: 'Valid Tue 9 AM to Wed 9 AM CST', box: { x: 100, y: 1270, w: 800, h: 40 }, style: { size: 24, color: '#ffffff' } })]);
  assert.ok(probs(d).some((p) => p.id === 'v' && /overlaps/.test(p.message)));
  const apart = applyCommand(d, { type: 'setBox', id: 'v', box: { x: 100, y: 1180, w: 800, h: 40 } });
  assert.deepEqual(probs(apart), []);
});
test('frame checks: every problem carries a fix, and applying the fixes leaves nothing to fix', () => {
  const applyFixes = (d, list) => {
    for (const q of list) {
      if (q.fix.box) d = applyCommand(d, { type: 'setBox', id: q.id, box: q.fix.box });
      if (q.fix.style) d = applyCommand(d, { type: 'update', id: q.id, patch: { style: q.fix.style } });
      if (q.fix.opacity != null) d = applyCommand(d, { type: 'update', id: q.id, patch: { opacity: q.fix.opacity } });
    }
    return d;
  };
  const cases = [
    { box: { x: 40, y: 1320, w: 1000, h: 60 } }, // off the bottom edge
    { box: { x: -30, y: 600, w: 1200, h: 60 } }, // wider than the image
    { style: { size: 10, color: '#ffffff' } },
    { opacity: 0.3 },
    { style: { size: 24, color: '#1e293b' } },
    { opacity: 0.2, style: { size: 9, color: '#0f172a' }, box: { x: 900, y: 1300, w: 400, h: 80 } }, // all at once
  ];
  for (const patch of cases) {
    const d = applyCommand(newComposition({ format: '4x5' }), { type: 'add', elements: [newElement('validity', { id: 'v', text: 'Valid Tue', box: { x: 40, y: 1260, w: 1000, h: 60 }, style: { size: 24, color: '#ffffff' }, ...patch })] });
    const before = probs(d);
    assert.ok(before.length && before.every((q) => q.fix?.what), JSON.stringify(patch));
    // Fixing one problem can show the next (a box narrowed for the edge, then the size): at most twice.
    let after = probs(applyFixes(d, before));
    if (after.length) after = probs(applyFixes(applyFixes(d, before), after));
    assert.deepEqual(after, [], JSON.stringify({ patch, after }));
  }
  // Overlapping required pieces: one is moved clear.
  const d = credited({}, [newElement('designation', { id: 'ds', text: 'Independent forecast', box: { x: 40, y: 1260, w: 1000, h: 60 }, style: { size: 24, color: '#ffffff' } }), newElement('validity', { id: 'v', text: 'Valid Tue', box: { x: 100, y: 1270, w: 800, h: 40 }, style: { size: 24, color: '#ffffff' } })]);
  const over = probs(d);
  assert.ok(over.every((q) => q.fix));
  assert.deepEqual(probs(applyFixes(d, over)), []);
});
test('designs keep the design only: pinned values go back to live, no template, pictures listed', () => {
  let d = newComposition({ format: '4x5' });
  d = applyCommand(d, { type: 'add', elements: [newElement('template', { id: 'template' }), ...presetElements('mapPair', { w: 1080, h: 1350 }), newElement('value', { id: 'v', bind: { source: 'warnings', field: '*', mode: 'pinned', pinned: { text: '12', retrieved: '2026-12-02T10:00:00Z' } } }), newElement('image', { id: 'img', asset: 'a1' })] });
  d = applyCommand(d, { type: 'setVariantBox', format: '16x9', size: [1920, 1080], id: 'v', box: { x: 1, y: 2, w: 3, h: 4 } });
  const des = designFrom(d, { name: 'Two maps', kind: 'layout' });
  assert.ok(!des.elements.some((e) => e.type === 'template'));
  assert.ok(des.overTemplate);
  const v = des.elements.find((e) => e.id === 'v');
  assert.equal(v.bind.mode, 'live');
  assert.equal(v.bind.pinned, null);
  assert.deepEqual(des.assets, ['a1']);
  assert.deepEqual(des.variants['16x9'].boxes.v, { x: 1, y: 2, w: 3, h: 4 });
  assert.deepEqual(JSON.parse(JSON.stringify(des)), des); // plain JSON
});
test('applying a design makes fresh copies: new ids, credits still bound to their own maps, links not shared', () => {
  let d = applyCommand(newComposition({ format: '4x5' }), { type: 'add', elements: presetElements('mapPair', { w: 1080, h: 1350 }) });
  const [m1, m2] = d.elements.filter((e) => e.type === 'map');
  d = applyCommand(d, { type: 'updateMany', patches: { [m1.id]: { map: { ...m1.map, link: 'k1' } }, [m2.id]: { map: { ...m2.map, link: 'k1' } } } });
  const des = designFrom(d, { name: 'x' });
  const a = applyDesign(des);
  const b2 = applyDesign(des);
  assert.ok(a.elements.every((e) => !d.elements.some((x) => x.id === e.id)) && a.elements.every((e) => !b2.elements.some((x) => x.id === e.id)));
  const maps = a.elements.filter((e) => e.type === 'map');
  for (const m of maps) assert.ok(a.elements.some((e) => e.type === 'credit' && e.source.map === m.id), 'credit follows its map');
  assert.equal(maps[0].map.link, maps[1].map.link);
  assert.notEqual(maps[0].map.link, 'k1');
  assert.notEqual(maps[0].map.link, b2.elements.find((e) => e.type === 'map').map.link);
  assert.deepEqual(checkComposition({ ...d, elements: a.elements }), []);
});
test('a component keeps a group and its members only', () => {
  let d = applyCommand(newComposition({ format: '4x5' }), { type: 'add', elements: [...presetElements('lowerThird', { w: 1080, h: 1350 }), newElement('rect', { id: 'other' })] });
  const g = d.elements.find((e) => e.type === 'group');
  const c = designFrom(d, { name: 'Lower third', kind: 'component', ids: [g.id] });
  assert.equal(c.elements.length, 5);
  assert.ok(!c.elements.some((e) => e.id === 'other'));
  const a = applyDesign(c, { offset: 20 });
  assert.equal(a.elements.filter((e) => e.parent === a.elements.find((x) => x.type === 'group').id).length, 4);
});
test('contrast ratios match WCAG (white on black 21:1)', () => {
  assert.ok(Math.abs(contrast([255, 255, 255], [0, 0, 0]) - 21) < 0.01);
  assert.deepEqual(rgbaOf('rgba(1,2,3,0.5)'), [1, 2, 3, 0.5]);
});

test('wording: talking about real official products is fine; presenting your piece as official is not', () => {
  for (const ok of ['A Tornado Warning was issued by the NWS for Moore', 'Source: NOAA/NWS Storm Prediction Center', 'The SPC issued a Moderate Risk for Tuesday', 'Officials say the storm is moving east', 'Flash Flood Warning until 9 PM']) assert.equal(impersonationProblem(ok), null, ok);
  for (const bad of ['Official NWS graphic', 'This graphic was issued by the National Weather Service', 'Approved by NOAA', 'This is an official forecast', 'Our forecast was made by the NWS', 'Official National Weather Service forecast', 'NWS-approved outlook']) assert.ok(impersonationProblem(bad), bad);
});
test('wording: independent forecasts still may not use official alert names', () => {
  assert.ok(wordingProblem('Tornado Warning for Moore', false));
  assert.equal(wordingProblem('Tornado threat for Moore', false), null);
});

// ---------- map panel data (asynchronous)
const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
const fakeLoader = () => {
  const calls = [];
  const pending = [];
  const load = (refId, { view }) =>
    new Promise((resolve, reject) => {
      calls.push(refId);
      pending.push({ refId, resolve, reject });
    });
  return { calls, pending, load };
};
atest('map data: one load shared by every panel showing the product; ready with its data', async () => {
  const f = fakeLoader();
  let changes = 0;
  const md = createMapData({ load: f.load, onChange: () => changes++ });
  const a = md.want([{ refId: 'spc-cat-1' }, { refId: 'spc-cat-1' }]);
  assert.equal(f.calls.length, 1);
  assert.equal(a[0].status, 'loading');
  f.pending[0].resolve({ items: [{ rings: [[[0, 0], [1, 1]]] }] });
  await tick();
  const b = md.want([{ refId: 'spc-cat-1' }]);
  assert.equal(b[0].status, 'ready');
  assert.ok(b[0].data.items.length === 1);
  assert.ok(changes >= 1);
});
atest('map data: a radar product is per radar site (never another site\'s scan)', async () => {
  const f = fakeLoader();
  const md = createMapData({ load: f.load, keyOf: (id, view) => (id === 'radar' ? `radar|${view.site}` : id) });
  md.want([{ refId: 'radar', view: { site: 'KTLX' } }, { refId: 'radar', view: { site: 'KFWS' } }]);
  assert.equal(f.calls.length, 2);
  f.pending[0].resolve({ radar: { details: {} }, site: 'KTLX' });
  await tick();
  const [x, y] = md.want([{ refId: 'radar', view: { site: 'KTLX' } }, { refId: 'radar', view: { site: 'KFWS' } }]);
  assert.equal(x.status, 'ready');
  assert.equal(y.status, 'loading');
  assert.equal(y.data, null);
});
atest('map data: a failure says why and is tried again on its own, a few times', async () => {
  const f = fakeLoader();
  const timers = [];
  const md = createMapData({ load: f.load, schedule: (fn, ms) => timers.push({ fn, ms }) });
  md.want([{ refId: 'wpc-qpf-9' }]);
  f.pending[0].reject(new Error('NOAA map service returned 503'));
  await tick();
  const [e] = md.want([{ refId: 'wpc-qpf-9' }]);
  assert.equal(e.status, 'failed');
  assert.match(e.error, /503/);
  assert.equal(timers[0].ms, 15000);
  timers[0].fn();
  assert.equal(f.calls.length, 2);
  f.pending[1].reject(new Error('again'));
  await tick();
  assert.equal(timers[1].ms, 60000);
  timers[1].fn();
  f.pending[2].reject(new Error('again'));
  await tick();
  timers[2].fn();
  f.pending[3].reject(new Error('again'));
  await tick();
  assert.equal(timers.length, 3); // then only on Refresh
});
atest('map data: Refresh sets aside what was loading; the newer load counts', async () => {
  const f = fakeLoader();
  const md = createMapData({ load: f.load });
  md.want([{ refId: 'nws-warnings' }]);
  md.refresh();
  assert.equal(f.calls.length, 2);
  f.pending[1].resolve({ items: [], tag: 'new' });
  await tick();
  f.pending[0].resolve({ items: [], tag: 'old' });
  await tick();
  assert.equal(md.want([{ refId: 'nws-warnings' }])[0].data.tag, 'new');
});
atest('map data: a load that never answers times out as failed', async () => {
  const f = fakeLoader();
  const md = createMapData({ load: f.load, timeoutMs: 20, schedule: () => {} });
  md.want([{ refId: 'satellite' }]);
  await tick(40);
  const [e] = md.want([{ refId: 'satellite' }]);
  assert.equal(e.status, 'failed');
  assert.match(e.error, /in time/);
});
atest('map data: products not shown now are let go past the memory budget', async () => {
  const f = fakeLoader();
  const md = createMapData({ load: f.load, budget: 30000 });
  const big = () => ({ items: [{ rings: [new Array(1000).fill([0, 0])] }] }); // about 16 KB
  md.want([{ refId: 'a' }]);
  f.pending[0].resolve(big());
  await tick();
  md.want([{ refId: 'b' }]);
  f.pending[1].resolve(big());
  await tick();
  md.want([{ refId: 'c' }]);
  f.pending[2].resolve(big());
  await tick();
  assert.ok(md.bytes() <= 30000 + 20000, String(md.bytes()));
  assert.equal(md.want([{ refId: 'c' }])[0].status, 'ready');
});

// ---------- Motion (Milestone E): when elements show, entrances, exits, keyframes, camera moves.
test('motion: an element shows only in its time, counted from its scene', () => {
  const el = newElement('text', { time: { from: 1, to: 3 }, scene: 'u1' });
  const scene = (uid) => (uid === 'u1' ? { start: 10, len: 5 } : null);
  assert.equal(windowAt(el, 10.5, { scene }), null);
  assert.equal(windowAt(el, 11.5, { scene }).local, 1.5);
  assert.equal(windowAt(el, 13.2, { scene }), null);
  assert.equal(windowAt(el, 16, { scene }), null);
  assert.equal(windowAt(newElement('text', { scene: 'gone' }), 1, { scene }), null);
  // A still: no clock, always shown, never moved.
  assert.deepEqual(windowAt(el, null), { local: null, from: 0, to: null });
  assert.equal(poseAt({ ...el, anim: { in: { kind: 'fade', dur: 1 } } }, windowAt(el, null)).opacity, 1);
});
test('motion: entrances and exits', () => {
  const el = newElement('text', { time: { from: 0, to: 4 }, anim: { in: { kind: 'rise', dur: 1 }, out: { kind: 'fade', dur: 1 } } });
  const at = (t) => poseAt(el, windowAt(el, t, { duration: 10 }));
  assert.ok(at(0).dy > 100 && at(0).opacity === 0, 'starts below, unseen');
  assert.ok(at(0.5).dy > 0 && at(0.5).dy < at(0).dy);
  assert.equal(at(1.5).dy, 0);
  assert.equal(at(2).opacity, 1);
  assert.ok(Math.abs(at(3.5).opacity - 0.5) < 1e-9, 'fading out');
  const pop = poseAt({ ...el, anim: { in: { kind: 'pop', dur: 1 } } }, { local: 0, from: 0, to: 4 });
  assert.ok(pop.sx < 1 && pop.sx === pop.sy);
  // Rise away ends above; to the left ends on the left.
  const up = poseAt({ ...el, anim: { out: { kind: 'rise', dur: 1 } } }, { local: 3.99, from: 0, to: 4 });
  assert.ok(up.dy < -100);
  const left = poseAt({ ...el, anim: { out: { kind: 'left', dur: 1 } } }, { local: 3.99, from: 0, to: 4 });
  assert.ok(left.dx < -100);
});
test('motion: keyframes move, size, turn and fade between keys, held outside', () => {
  const keys = [{ t: 1, dx: 0, dy: 0, sx: 1, sy: 1, rotation: 0, opacity: 1 }, { t: 3, dx: 200, dy: -100, sx: 2, sy: 2, rotation: 90, opacity: 0.5 }];
  const el = newElement('rect', { anim: { keys } });
  const at = (t) => poseAt(el, { local: t, from: 0, to: null });
  assert.equal(at(0).dx, 0);
  assert.equal(at(2).dx, 100, 'halfway');
  assert.equal(at(2).rotation, 45);
  assert.equal(at(5).sx, 2);
  assert.equal(at(5).opacity, 0.5);
  const b = posedBox({ x: 100, y: 100, w: 100, h: 50 }, at(3), 0.5);
  assert.deepEqual(b, { x: 150, y: 25, w: 200, h: 100 }, 'center moved by the offset times the shape scale, size doubled');
  // Recording a key from where it's shown: back to the same pose.
  const p = poseFor({ x: 100, y: 100, w: 100, h: 50 }, b, 0.5);
  assert.deepEqual(p, { dx: 200, dy: -100, sx: 2, sy: 2 });
  // Only some properties: each moves among the keys that have it.
  assert.equal(keyed([{ t: 0, opacity: 0 }, { t: 1, dx: 50 }, { t: 2, opacity: 1 }], 'dx', 0.5), 50);
});
test('motion: a new key starts from how the element looks there; close keys merge', () => {
  const el = newElement('rect', { anim: { keys: [{ t: 0, dx: 0 }, { t: 2, dx: 100 }] } });
  const ks = withKey(el, 1, { dy: 30 });
  assert.equal(ks.length, 3);
  assert.equal(ks[1].dx, 50);
  assert.equal(ks[1].dy, 30);
  assert.equal(withKey(el, 2.03, { dx: 10 }).length, 2);
});
test('motion: a camera move between two views', () => {
  const a = { w: -100, e: -90, s: 30, n: 40 };
  const b = { w: -98, e: -96, s: 34, n: 36 };
  const m = mixView(a, b, 0.5);
  assert.ok(m.e - m.w < 10 && m.e - m.w > 2, 'zoomed part way');
  assert.ok(Math.abs((m.e - m.w) - Math.sqrt(10 * 2)) < 1e-9, 'evenly in scale');
  const el = newElement('map', { anim: { keys: [{ t: 0, view: a }, { t: 4, view: b }] } });
  assert.deepEqual(poseAt(el, { local: 4, from: 0, to: null }).view, b);
});
test('motion: commands record keys, on any element (a credit too)', () => {
  let doc = newComposition({ format: '9x16', kind: 'video' });
  const r = newElement('rect');
  const c = newElement('credit', { name: 'Source credit' });
  doc = applyCommand(doc, { type: 'add', elements: [r, c] });
  doc = applyCommand(doc, { type: 'setAnim', id: r.id, patch: { in: { kind: 'fade', dur: 0.5 } } });
  assert.equal(doc.elements[0].anim.in.kind, 'fade');
  doc = applyCommand(doc, { type: 'setKey', id: r.id, t: 1, patch: { dx: 10 } });
  doc = applyCommand(doc, { type: 'setKey', id: r.id, t: 2, patch: { dx: 20 } });
  assert.equal(doc.elements[0].anim.keys.length, 2);
  doc = applyCommand(doc, { type: 'removeKey', id: r.id, t: 1 });
  assert.equal(doc.elements[0].anim.keys.length, 1);
  doc = applyCommand(doc, { type: 'setAnim', id: r.id, patch: { in: { kind: 'none' } } });
  assert.equal(doc.elements[0].anim.in, undefined);
  doc = applyCommand(doc, { type: 'setAnim', id: c.id, patch: { out: { kind: 'fade' } } });
  assert.equal(doc.elements.find((e) => e.id === c.id).anim.out.kind, 'fade');
  doc = applyCommand(doc, { type: 'setKey', id: c.id, t: 0, patch: { dx: 5 } });
  assert.equal(doc.elements.find((e) => e.id === c.id).anim.keys.length, 1);
  const g = applyCommand(doc, { type: 'group', ids: [r.id, c.id] });
  const grp = g.elements.find((e) => e.type === 'group');
  assert.throws(() => applyCommand(g, { type: 'setAnim', id: grp.id, patch: { in: { kind: 'fade' } } }), CommandRefused, 'a group still has no motion of its own');
});
test('scenes: copying a scene keeps required pieces and its links; removing one takes its elements', () => {
  let doc = newComposition({ format: '9x16', kind: 'video' });
  const m = newElement('map', { scene: 'a' });
  const co = newElement('callout', { scene: 'a', map: m.id });
  const cr = newElement('credit', { scene: 'a', source: { template: 'credit', map: m.id } });
  const other = newElement('text', { scene: 'b' });
  doc = applyCommand(doc, { type: 'add', elements: [m, co, cr, other] });
  doc = { ...doc, variants: { '16x9': { size: [1920, 1080], boxes: { [m.id]: { x: 1, y: 2, w: 3, h: 4 } }, views: { [m.id]: { w: -1, e: 1, s: -1, n: 1 } } } } };
  doc = applyCommand(doc, { type: 'copyScene', from: 'a', to: 'c' });
  const copies = doc.elements.filter((e) => e.scene === 'c');
  assert.equal(copies.length, 3);
  const m2 = copies.find((e) => e.type === 'map');
  assert.notEqual(m2.id, m.id);
  assert.equal(copies.find((e) => e.type === 'callout').map, m2.id);
  const cr2 = copies.find((e) => e.type === 'credit');
  assert.equal(cr2.source.map, m2.id, 'a copied credit stays a credit, for the copied map');
  assert.deepEqual(doc.variants['16x9'].boxes[m2.id], { x: 1, y: 2, w: 3, h: 4 });
  assert.ok(doc.variants['16x9'].views[m2.id]);
  doc = applyCommand(doc, { type: 'removeScene', scene: 'a' });
  assert.equal(doc.elements.filter((e) => e.scene === 'a').length, 0);
  assert.equal(doc.variants['16x9'].boxes[m.id], undefined);
  assert.equal(doc.elements.length, 4);
});
test('motion: the editor shows elements where they are now and records a key when one with keys is moved', () => {
  let doc = newComposition({ format: '9x16', kind: 'video' });
  const r = newElement('rect', { box: { x: 100, y: 100, w: 200, h: 100 }, anim: { keys: [{ t: 0, dx: 0, dy: 0 }, { t: 2, dx: 400, dy: 0 }] } });
  const gone = newElement('rect', { box: { x: 600, y: 600, w: 100, h: 100 }, time: { from: 5, to: 6 } });
  doc = applyCommand(doc, { type: 'add', elements: [r, gone] });
  let t = 2;
  const host = {
    getDoc: () => doc,
    setDoc: (d) => (doc = d),
    pose: (el) => {
      const w = windowAt(el, t, { duration: 10 });
      if (!w) return null;
      const p = poseAt(el, w);
      return { ...el, box: posedBox(el.box, p, 1), rotation: p.rotation };
    },
    keyTime: (el) => windowAt(el, t, { duration: 10 })?.local ?? null,
  };
  const ed = createCompositionEditor(host);
  assert.equal(ed.view().length, 1, 'only what shows now');
  assert.equal(ed.view()[0].box.x, 500, 'where it is at 2 s');
  ed.down([550, 150]);
  ed.move([600, 180]);
  ed.up();
  const k = doc.elements[0].anim.keys.find((x) => x.t === 2);
  assert.equal(k.dx, 450);
  assert.equal(k.dy, 30);
  assert.deepEqual(doc.elements[0].box, r.box, 'its own place unchanged');
  t = 1;
  ed.actions.select([r.id]);
  ed.actions.setBox(r.id, null, 30);
  assert.equal(doc.elements[0].anim.keys.find((x) => x.t === 1).rotation, 30, 'a turn at 1 s is a key too');
  assert.equal(doc.elements[0].rotation, 0);
});

// ---------- Storage (Milestone F): the project index, backups checked before anything is restored.
test('storage: the project list entry holds no body', () => {
  const e = projectIndexOf({ id: 'p', name: 'N', label: 'L', template: 't', created: 1, updated: 2, preview: 'data:', state: { forecast: { x: 1 }, big: 'x'.repeat(1000) } });
  assert.deepEqual(e, { id: 'p', name: 'N', label: 'L', template: 't', created: 1, updated: 2, preview: 'data:', forecast: true, rev: null });
});
test('backups: only a Studio backup of a known version is used; damaged parts are left out and named', () => {
  assert.match(checkBackup({ format: 'other' }).problems[0], /isn't a Weather Spectrum Studio backup/);
  assert.match(checkBackup({ format: BACKUP_FORMAT, version: BACKUP_VERSION + 1 }).problems[0], /newer Studio/);
  const comp = newComposition({ format: '9x16' });
  const broken = { ...comp, elements: [{ id: 'x', type: 'nope', box: {} }] };
  const r = checkBackup({
    format: BACKUP_FORMAT,
    version: 1,
    projects: [
      { id: 'a', name: 'Good', state: { v: 3, composition: comp } },
      { id: 'b', name: 'Broken design', state: { v: 3, composition: broken } },
      { id: 'c', name: 'No state' },
    ],
    designs: [{ id: 'd', name: 'D', elements: [], canvas: { w: 1, h: 1 } }, { name: 'Half' }],
    brandKits: [{ id: 'k' }, { name: 'no id' }],
    media: [{ id: 'm', name: 'pic.png', type: 'image/png', data: 'AAAA' }, { id: 'n', name: 'no data' }],
  });
  assert.deepEqual(r.problems, []);
  assert.deepEqual(r.ok.projects.map((p) => p.id), ['a']);
  assert.equal(r.ok.designs.length, 1);
  assert.equal(r.ok.brandKits.length, 1);
  assert.equal(r.ok.media.length, 1);
  assert.equal(r.skipped.length, 5);
  assert.ok(r.skipped.some((x) => x.startsWith('Broken design: its design is damaged')));
  assert.match(checkBackup({ format: BACKUP_FORMAT, version: BACKUP_VERSION, projects: 'x', designs: [], brandKits: [], media: [] }).problems[0], /projects are damaged/);
});

// ---------- Backups, format 2 (binary): files copied as they are, every part checked, old files still read.
const fileOf = (n, seed) => new Blob([Uint8Array.from({ length: n }, (_, i) => (i * 31 + seed) & 255)], { type: 'image/png' });
const goodProject = () => ({ id: 'p1', name: 'Graphic', state: { v: 3, composition: newComposition({ format: '9x16' }) } });
atest('backups v2: a backup reads back exactly (projects, fonts as bytes, files byte for byte)', async () => {
  const font = new Uint8Array([0, 1, 2, 250, 255]).buffer;
  const media = [{ id: 'm1', name: 'a.png', type: 'image/png', created: 5, blob: fileOf(70000, 1) }, { id: 'm2', name: 'b.png', created: 6, blob: fileOf(10, 2) }];
  const file = await packBackup({ projects: [goodProject()], brandKits: [{ id: 'k', font }], snapshots: [{ id: 's', refId: 'r' }], media });
  assert.equal(file.size > 70010, true);
  const r = await readBackup(file);
  assert.deepEqual(r.skipped, []);
  assert.deepEqual(r.ok.projects.map((p) => p.id), ['p1']);
  assert.deepEqual(r.ok.brandKits[0].font, { $bytes: 'AAEC+v8=' }, 'a font stays bytes (decoded when saved)');
  assert.equal(r.ok.snapshots.length, 1);
  for (const [i, m] of r.ok.media.entries()) {
    assert.equal(m.id, media[i].id);
    assert.deepEqual(new Uint8Array(await m.blob.arrayBuffer()), new Uint8Array(await media[i].blob.arrayBuffer()));
  }
  assert.equal(r.ok.media[0].blob.type, 'image/png');
});
atest('backups v2: a file cut short is refused whole, saying nothing was restored', async () => {
  const file = await packBackup({ projects: [goodProject()], media: [{ id: 'm', name: 'clip', blob: fileOf(5000, 3) }] });
  await assert.rejects(readBackup(file.slice(0, file.size - 1)), /incomplete.*Nothing was restored/);
  await assert.rejects(readBackup(file.slice(0, 40)), /incomplete.*Nothing was restored/);
});
atest('backups v2: a damaged file inside is left out and named; a damaged list of contents refuses the backup', async () => {
  const file = await packBackup({ projects: [goodProject()], media: [{ id: 'm', name: 'clip.mp4', blob: fileOf(5000, 4) }, { id: 'n', name: 'ok.png', blob: fileOf(50, 5) }] });
  const bytes = new Uint8Array(await file.arrayBuffer());
  const flip = (at) => {
    const c = bytes.slice();
    c[at] ^= 0x40;
    return new Blob([c]);
  };
  const r = await readBackup(flip(bytes.length - 60)); // inside clip.mp4's bytes
  assert.deepEqual(r.ok.media.map((m) => m.id), ['n']);
  assert.match(r.skipped[0], /^clip\.mp4: damaged/);
  assert.equal(r.ok.projects.length, 1);
  await assert.rejects(readBackup(flip(40)), /damaged.*Nothing was restored/);
});
atest('backups: format 1 files (JSON, made before) still restore; a newer format is refused', async () => {
  const old = { format: BACKUP_FORMAT, version: 1, created: 1, projects: [goodProject()], designs: [], brandKits: [], snapshots: [], media: [{ id: 'm', name: 'x.png', type: 'image/png', created: 1, data: 'AAEC' }] };
  const r = await readBackup(new Blob([JSON.stringify(old)]));
  assert.deepEqual([...new Uint8Array(await r.ok.media[0].blob.arrayBuffer())], [0, 1, 2]);
  assert.equal(r.ok.projects.length, 1);
  await assert.rejects(readBackup(new Blob([JSON.stringify({ ...old, version: 3 })])), /newer Studio/);
  await assert.rejects(readBackup(new Blob(['not json'])), /can't be read as a Studio backup/);
  const v2 = new Uint8Array(await (await packBackup({ projects: [] })).arrayBuffer());
  new DataView(v2.buffer).setUint32(16, 9, true);
  await assert.rejects(readBackup(new Blob([v2])), /newer Studio \(format 9\)/);
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926, 'the standard CRC-32 check value');
});
atest('backups v2: making one references the files instead of copying them into text', async () => {
  const big = fileOf(3_000_000, 6);
  const before = process.memoryUsage().heapUsed;
  const file = await packBackup({ projects: [], media: [{ id: 'big', name: 'clip', blob: big }] });
  const grew = process.memoryUsage().heapUsed - before;
  assert.ok(file.size < big.size + 2000, `${file.size} bytes: no base64 (would be ${Math.round(big.size * 1.34)})`);
  assert.ok(grew < 2_000_000, `heap grew ${grew} bytes`);
});

atest('projects: every save gets a new revision and records the one it replaced', async () => {
  const first = revise(undefined, { id: 'p', name: 'A' }, 'r1');
  assert.deepEqual([first.rev, first.baseRev], ['r1', null]);
  const second = revise(first, { id: 'p', name: 'A2' }, 'r2');
  assert.deepEqual([second.rev, second.baseRev, second.name], ['r2', 'r1', 'A2']);
  assert.notEqual(revise(second, second).rev, 'r2', 'a new id by default');
  assert.equal(projectIndexOf(second).rev, 'r2');
});

test('Text style on a customized layout reaches the elements (font, sizes, colors with their fades, background)', () => {
  const doc = {
    elements: [
      { id: 'bg', type: 'rect', role: 'background', style: { gradient: { angle: 90, stops: [[0, '#0b1220'], [1, 'rgb(18,26,42)']] } } },
      { id: 't', type: 'text', source: { template: 'title' }, style: { font: 'inter', size: 62, color: '#ffffff' } },
      { id: 'f2', type: 'text', source: { template: 'fact', i: 1 }, style: { font: 'inter', size: 34, color: 'rgba(255,255,255,0.82)' } },
      { id: 'c', type: 'credit', source: { template: 'credit' }, style: { font: 'inter', size: 24, color: 'rgba(255,255,255,0.6)' } },
      { id: 'm', type: 'map', style: { radius: 0 } },
      { id: 'v', type: 'value', style: { font: 'inter', size: 40, color: '#38bdf8' } },
    ],
  };
  const before = { font: 'inter', titleScale: 1, textScale: 1, title: '#ffffff', text: '#ffffff' };
  const f = textStylePatches(doc, before, { font: 'bebas' });
  assert.deepEqual(Object.keys(f).sort(), ['c', 'f2', 't', 'v'], 'every element with words, not the map or background');
  assert.equal(f.t.style.font, 'bebas');
  const z = textStylePatches(doc, before, { titleScale: 1.15 });
  assert.equal(z.t.style.size, 71.3);
  assert.equal(z.f2, undefined, 'the title size leaves the other text alone');
  const c = textStylePatches(doc, before, { text: '#fde047' });
  assert.equal(c.f2.style.color, 'rgba(253,224,71,0.82)', 'a faded line stays faded');
  assert.equal(c.c.style.color, 'rgba(253,224,71,0.6)');
  assert.equal(c.t, undefined, 'the title has its own color');
  assert.equal(c.v, undefined, 'numbers keep the accent');
  const b = textStylePatches(doc, before, { bg: '#000000' });
  assert.deepEqual(b.bg.style.gradient.stops, [[0, '#000000'], [1, 'rgb(6,6,6)']]);
});

// ---------- QA audit fixes (docs/studio-qa-resolution.md)
test('ST-009: a whole Graphics layout applies where it fits, and says where it does if not', () => {
  const blank = { ...newComposition({ format: '4x5', kind: 'graphic' }) };
  const own = applyCommand(blank, { type: 'add', elements: [newElement('text', { id: 't1', text: 'Mine' })] });
  const d = designFrom(own, { name: 'Mine', kind: 'layout', where: { studio: 'graphics', parts: 'stats' } });
  assert.equal(d.studio, 'graphics');
  assert.equal(d.partsKind, null, 'only its own elements: not tied to a template kind');
  assert.equal(designFits(d, { studio: 'graphics', parts: 'stats' }).ok, true, 'the same template');
  assert.equal(designFits(d, { studio: 'graphics', parts: 'post' }).ok, true, 'another Graphics template');
  const f = designFits(d, { studio: 'forecast', parts: null, forecast: true });
  assert.equal(f.ok, false);
  assert.match(f.why, /Graphics/, 'says to open Graphics, not "custom forecast"');
  // A customized post layout follows the template's data: post templates only.
  const bound = applyCommand(blank, { type: 'add', elements: [newElement('text', { id: 'tt', source: { template: 'title' } })] });
  const b = designFrom(bound, { name: 'Post', kind: 'layout', where: { studio: 'graphics', parts: 'post' } });
  assert.equal(b.partsKind, 'post');
  assert.equal(designFits(b, { studio: 'graphics', parts: 'post' }).ok, true);
  assert.equal(designFits(b, { studio: 'graphics', parts: 'stats' }).ok, false);
  // A record saved before studio/partsKind were kept (the QA's): judged from its elements.
  const legacy = { ...d, studio: undefined, partsKind: undefined };
  assert.equal(designFits(legacy, { studio: 'graphics', parts: 'stats' }).ok, true, 'an old Graphics layout is usable again');
  // Forecast layouts and components as before.
  assert.equal(designFits({ kind: 'layout', templateKind: 'forecast' }, { studio: 'forecast', forecast: true }).ok, true);
  assert.equal(designFits({ kind: 'layout', templateKind: 'forecast' }, { studio: 'graphics' }).ok, false);
  assert.equal(designFits({ kind: 'component' }, { studio: 'video' }).ok, true);
});
test('ST-011: a locked element refuses edits from the inspector and keys; lock, hide and rename still work', () => {
  const h = hostFor(doc0());
  h.ed.actions.select(['c']);
  h.ed.actions.lock(true);
  const before = JSON.stringify(elOf(h, 'c'));
  h.ed.actions.update('c', { text: 'changed' });
  h.ed.actions.setBox('c', { w: 811 });
  h.ed.actions.updateSelected({ style: { size: 99 } });
  h.ed.actions.remove();
  h.ed.actions.nudge(5, 0);
  const after = { ...elOf(h, 'c') };
  assert.ok(after, 'not deleted');
  assert.equal(JSON.stringify(after), before, 'text, width, style and place unchanged');
  assert.ok(h.notes.some((n) => /locked/i.test(n)), 'says it is locked');
  h.ed.actions.update('c', { name: 'Renamed' });
  assert.equal(elOf(h, 'c').name, 'Renamed');
  h.ed.actions.hide(true);
  assert.equal(elOf(h, 'c').hidden, true);
  h.ed.actions.lock(false);
  h.ed.actions.setBox('c', { w: 300 });
  assert.equal(elOf(h, 'c').box.w, 300, 'unlocked: edits again');
});
test('ST-114: each typed position or size is its own undo step', () => {
  const h = hostFor(doc0());
  let marks = 0;
  h.host.boundary = () => marks++;
  h.ed = createCompositionEditor(h.host);
  h.ed.actions.setBox('a', { x: 10 });
  h.ed.actions.setBox('a', { y: 20 });
  h.ed.actions.setBox('a', { w: 30 });
  assert.equal(marks, 3, 'a step boundary before each typed value');
  assert.equal(h.steps.length, 3);
});

// ---------- Groups as one thing, and "Keep proportions" (QA ST-E01, ST-E02)
const grouped = (ids = ['a', 'c']) => {
  const h = hostFor(doc0());
  h.ed.actions.select(ids);
  h.ed.actions.group();
  h.steps.length = 0;
  return h;
};
test('group: a corner handle resizes it in proportion, members and text sizes with it, in one step', () => {
  const h = grouped();
  const g = h.ed.state.sel[0];
  assert.ok(h.ed.overlay().handles?.at, 'a selected group has handles');
  assert.equal(h.ed.handleAt([500, 100])?.kind, 'gsize');
  h.ed.down([500, 100]);
  for (let i = 1; i <= 10; i++) h.ed.move([500 + i * 50, 100 + i * 10]);
  h.ed.up();
  assert.equal(h.steps.length, 1);
  assert.deepEqual(elOf(h, 'a').box, { x: 0, y: 0, w: 200, h: 200 });
  assert.deepEqual(elOf(h, 'c').box, { x: 800, y: 0, w: 200, h: 100 });
  assert.equal(elOf(h, 'c').style.size, 128, 'text size doubled');
  assert.equal(elOf(h, 'c').style.padding, 32);
  assert.equal(elOf(h, 'a').style.strokeW, 8, 'outline width doubled');
  assert.deepEqual(h.ed.state.sel, [g]);
});
test('group: the round handle turns its members round its middle, snapping to 15 degrees', () => {
  const h = grouped(['a', 'b']);
  assert.equal(h.ed.handleAt([150, -34])?.kind, 'gturn');
  h.ed.down([150, -34]);
  h.ed.move([300, -20]);
  h.ed.move([401, 52]);
  assert.equal(h.ed.overlay().turned, 90, 'the turn so far is shown');
  h.ed.up();
  const a = elOf(h, 'a');
  near(a.box.x + a.box.w / 2, 150, 1e-6, 'a turned round the middle');
  near(a.box.y + a.box.h / 2, -50, 1e-6);
  assert.equal(a.rotation, 90);
  assert.equal(elOf(h, 'b').rotation, 90);
  assert.equal(h.steps.length, 1);
  assert.equal(h.ed.overlay().turned, null);
});
test('group: typed numbers move it, resize it in proportion and turn it; a locked member stops resizing', () => {
  const h = grouped();
  const g = h.ed.state.sel[0];
  h.ed.actions.setGroup(g, { x: 100 });
  assert.equal(elOf(h, 'a').box.x, 100);
  assert.equal(elOf(h, 'c').box.x, 500);
  h.ed.actions.setGroup(g, { w: 250 });
  assert.equal(elOf(h, 'a').box.w, 50);
  assert.equal(elOf(h, 'c').box.h, 25);
  assert.equal(elOf(h, 'c').style.size, 32);
  assert.deepEqual(h.ed.actions.groupInfo(g).box, { x: 100, y: 0, w: 250, h: 50 });
  h.ed.actions.turnGroup(g, 180);
  assert.equal(elOf(h, 'a').rotation, 180);
  h.ed.actions.update('a', { locked: true });
  assert.equal(h.ed.overlay().handles, null, 'no handles with a locked member');
  const before = elOf(h, 'c').box;
  h.ed.actions.setGroup(g, { w: 500 });
  assert.deepEqual(elOf(h, 'c').box, before);
  assert.match(h.notes.at(-1), /locked/);
});
test('group: one with a map in it resizes but does not turn', () => {
  const h = hostFor(doc0());
  h.doc = applyCommand(h.doc, { type: 'add', elements: [newElement('map', { id: 'm', box: { x: 0, y: 200, w: 400, h: 300 } })] });
  h.ed.actions.select(['a', 'm']);
  h.ed.actions.group();
  const g = h.ed.state.sel[0];
  assert.equal(h.ed.overlay().handles.rotate, null);
  h.ed.actions.turnGroup(g, 30);
  assert.equal(elOf(h, 'a').rotation || 0, 0);
  assert.match(h.notes.at(-1), /map/);
  h.ed.actions.setGroup(g, { w: 200 });
  assert.equal(elOf(h, 'm').box.w, 200);
});
test('group: in another shape only the boxes change (text sizes are shared by every shape)', () => {
  const h = grouped();
  h.fmt = '9x16';
  const g = h.ed.state.sel[0];
  const w0 = h.ed.actions.groupInfo(g).box.w;
  h.ed.actions.setGroup(g, { w: w0 * 2 });
  assert.equal(elOf(h, 'c').style.size, 64, 'text size unchanged');
  assert.deepEqual(elOf(h, 'c').box, { x: 400, y: 0, w: 100, h: 50 }, 'the composition box unchanged');
  assert.ok(h.doc.variants['9x16'].boxes.c, 'the shape has its own box');
});
test('keep proportions: a picture keeps them by default, any element can be set to, typed sizes follow', () => {
  const h = hostFor(doc0());
  h.doc = applyCommand(h.doc, { type: 'add', elements: [newElement('image', { id: 'i', box: { x: 0, y: 300, w: 200, h: 100 } })] });
  h.ed.actions.setBox('i', { w: 400 });
  assert.equal(elOf(h, 'i').box.h, 200);
  h.ed.actions.update('i', { keepRatio: false });
  h.ed.actions.setBox('i', { w: 100 });
  assert.equal(elOf(h, 'i').box.h, 200);
  h.ed.actions.update('a', { keepRatio: true });
  h.ed.actions.setBox('a', { h: 50 });
  assert.equal(elOf(h, 'a').box.w, 50);
  h.ed.actions.select(['a']);
  h.ed.down([50, 25]);
  h.ed.move([90, 25]); // the right edge handle at (50, 25)
  h.ed.up();
  assert.equal(elOf(h, 'a').box.w, elOf(h, 'a').box.h, 'dragging keeps them too');
});

for (const [name, fn] of asyncTests) {
  try {
    await fn();
    passed++;
  } catch (err) {
    failures.push(`${name}: ${err.message}`);
  }
}
test('veils: the shades and panels over a map that its place names keep out from under', () => {
  assert.equal(alphaOf('rgba(3,6,13,0.95)'), 0.95);
  assert.equal(alphaOf('#ffffff'), 1);
  assert.ok(Math.abs(alphaOf('#00000080') - 0.502) < 0.01);
  assert.equal(alphaOf(null), 0);
  // A faint glass card isn't a veil; a dark panel and any shade are.
  assert.equal(veils({ type: 'rect', style: { fill: 'rgba(148,163,184,0.07)' } }), false);
  assert.equal(veils({ type: 'rect', style: { fill: 'rgba(8,12,22,0.86)' } }), true);
  assert.equal(!!veils({ type: 'rect', style: { gradient: { angle: 90, stops: [[0, 'rgba(0,0,0,0.9)'], [1, 'rgba(0,0,0,0)']] } } }), true);
  assert.equal(veils({ type: 'text', style: { fill: '#000' } }), false);
  // A shade from the top: only its opaque span (to where it fades under 35%) hides anything.
  const o = { x: 0, y: 0, w: 1000, h: 500 };
  const top = veilBox({ style: { gradient: { angle: 90, stops: [[0, 'rgba(0,0,0,0.95)'], [0.78, 'rgba(0,0,0,0.9)'], [1, 'rgba(0,0,0,0)']] } } }, o);
  assert.equal(top.y, 0);
  assert.ok(top.h > 0.85 * 500 && top.h < 0.95 * 500, `top: ${top.h}`);
  // From the foot (rising), and from the left.
  const up = veilBox({ style: { gradient: { angle: 90, stops: [[0, 'rgba(0,0,0,0)'], [0.2, 'rgba(0,0,0,0.95)'], [1, 'rgba(0,0,0,0.98)']] } } }, o);
  assert.ok(up.y > 0.05 * 500 && up.y < 0.1 * 500 && Math.abs(up.y + up.h - 500) < 1, JSON.stringify(up));
  const side = veilBox({ style: { gradient: { angle: 0, stops: [[0, 'rgba(0,0,0,0.9)'], [1, 'rgba(0,0,0,0)']] } } }, o);
  assert.ok(side.x === 0 && side.w > 0.55 * 1000 && side.w < 0.7 * 1000, JSON.stringify(side));
  // A gradient clear all the way hides nothing; a fill, all of its box.
  assert.equal(veilBox({ style: { gradient: { angle: 90, stops: [[0, 'rgba(0,0,0,0.1)'], [1, 'rgba(0,0,0,0)']] } } }, o), null);
  assert.deepEqual(veilBox({ style: { fill: '#000' } }, o), o);
});
console.log(`${passed} passed, ${failures.length} failed`);
for (const f of failures) console.log(`FAIL ${f}`);
process.exit(failures.length ? 1 : 0);
