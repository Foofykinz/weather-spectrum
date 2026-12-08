// Tests for a map's layering (src/studio/mapLayering.js): the four modes, each layer on its own,
// saved settings cleaned (a file can't carry a broken one into the renderer), the weather's colors
// never a setting, and masks and fades drawn where the map is (its geography never moved).
// Run: node scripts/test-layering.mjs
import assert from 'node:assert/strict';
import { cleanLayering, resolveLayering, layeringKey, needsOffscreen, maskPath, fadeEdges, paintWash, MAP_MODES, MAP_LAYERS } from '../src/studio/mapLayering.js';
import { MAP_LOOK } from '../src/studio/composition/remix/validate.js';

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

// A 2D context that records what's drawn.
function fakeCtx() {
  const calls = [];
  const rec = (name) => (...a) => calls.push([name, ...a]);
  const grad = () => ({ stops: [], addColorStop(o, c) { this.stops.push([o, c]); } });
  return {
    calls,
    globalCompositeOperation: 'source-over',
    globalAlpha: 1,
    fillStyle: null,
    save: rec('save'),
    restore: rec('restore'),
    beginPath: rec('beginPath'),
    closePath: rec('closePath'),
    moveTo: rec('moveTo'),
    lineTo: rec('lineTo'),
    arc: rec('arc'),
    ellipse: rec('ellipse'),
    roundRect: rec('roundRect'),
    fillRect(...a) { calls.push(['fillRect', this.globalCompositeOperation, ...a]); },
    createLinearGradient: () => grad(),
    createRadialGradient: () => grad(),
  };
}

test('no layering: null (the map draws exactly as it always has)', () => {
  assert.equal(resolveLayering(undefined), null);
  assert.equal(resolveLayering(null), null);
  assert.equal(cleanLayering('transparent'), null);
  assert.equal(layeringKey(null), '');
  assert.equal(needsOffscreen(null), false);
});

test('the four modes', () => {
  assert.deepEqual(MAP_MODES.map((m) => m.id), ['full', 'muted', 'transparent', 'data']);
  const full = resolveLayering({ mode: 'full' });
  assert.ok(full.land.show && full.water.show && full.imagery.show);
  assert.equal(full.land.alpha, 1);
  assert.equal(full.shade, 1);
  assert.equal(full.frame, true);
  // Full: every switch as the map's own settings say (null), so it matches no layering.
  for (const id of ['states', 'counties', 'roads', 'cities', 'stateLabels']) assert.equal(full[id].show, null, id);
  const muted = resolveLayering({ mode: 'muted', opacity: 0.3 });
  assert.equal(muted.land.alpha, 0.3);
  assert.equal(muted.imagery.alpha, 0.3);
  assert.equal(muted.water.alpha, 0.3);
  assert.equal(muted.states.alpha, 1, 'boundaries stay at full strength');
  assert.equal(resolveLayering({ mode: 'muted' }).land.alpha, 0.45, 'muted without an opacity: 45%');
  const tr = resolveLayering({ mode: 'transparent' });
  assert.ok(!tr.land.show && !tr.water.show && !tr.imagery.show, 'no ground');
  assert.equal(tr.states.show, null, 'boundaries kept');
  assert.equal(tr.cities.show, null, 'labels kept');
  assert.ok(tr.weather.show);
  assert.equal(tr.shade, 0, 'no darkened edges over what is underneath');
  assert.equal(tr.frame, false);
  const data = resolveLayering({ mode: 'data' });
  for (const id of ['land', 'water', 'imagery', 'states', 'counties', 'roads', 'cities', 'stateLabels']) assert.equal(data[id].show, false, id);
  assert.ok(data.weather.show && data.weather.alpha === 1, 'only the weather');
});

test('each layer on its own, over the mode', () => {
  const R = resolveLayering({ mode: 'transparent', land: { show: true, opacity: 0.2, color: '#203040' }, states: { color: '#ffd166', width: 3 }, counties: { show: true, width: 0.8 }, roads: { show: false } });
  assert.deepEqual([R.land.show, R.land.alpha, R.land.color], [true, 0.2, '#203040']);
  assert.equal(R.water.show, false);
  assert.deepEqual([R.states.color, R.states.width], ['#ffd166', 3]);
  assert.deepEqual([R.counties.show, R.counties.width], [true, 0.8]);
  assert.equal(R.roads.show, false);
  // A ground layer turned on in a transparent map without an opacity: at full strength.
  assert.equal(resolveLayering({ mode: 'transparent', water: { show: true } }).water.alpha, 1);
  // Muted: your own opacity for one layer wins over the mode's.
  assert.equal(resolveLayering({ mode: 'muted', opacity: 0.4, imagery: { opacity: 0.8 } }).imagery.alpha, 0.8);
});

test('the weather: opacity and visibility only, never a color; never fainter than 35%', () => {
  const w = MAP_LAYERS.find((l) => l.id === 'weather');
  assert.ok(!w.color, 'no color control for the weather');
  const R = resolveLayering({ mode: 'full', weather: { opacity: 0.05, color: '#ff00ff' } });
  assert.equal(R.weather.alpha, 0.35);
  assert.equal(R.weather.color, undefined);
  assert.equal(cleanLayering({ weather: { color: '#ff00ff' } }).weather, undefined);
  assert.equal(resolveLayering({ mode: 'full', weather: { show: false } }).weather.show, false);
});

test('saved settings cleaned: unknown modes, colors, sizes, masks and fades', () => {
  const L = cleanLayering({ mode: 'neon', opacity: 7, land: { opacity: -1, color: 'red', width: 9, extra: 1 }, states: { width: 99 }, labels: { color: 'url(x)', outline: 'none', shadow: 'yes' }, fade: { sides: 'diagonal' }, mask: 'star', wash: { from: 'blue' }, gray: 2, shade: -3, junk: true });
  assert.equal(L.mode, 'full');
  assert.equal(L.opacity, 1);
  assert.deepEqual(L.land, { opacity: 0 });
  assert.deepEqual(L.states, { width: 6 });
  assert.deepEqual(L.labels, { outline: 'none' });
  assert.equal(L.fade, undefined);
  assert.equal(L.mask, undefined);
  assert.equal(L.wash, undefined);
  assert.equal(L.gray, 1);
  assert.equal(L.shade, 0);
  assert.equal(L.junk, undefined);
  assert.deepEqual(cleanLayering({ mode: 'muted', fade: { sides: 'bottom' }, mask: 'arch', wash: { from: '#112233', angle: 45 } }), {
    mode: 'muted',
    fade: { sides: 'bottom', size: 0.18 },
    mask: 'arch',
    wash: { from: '#112233', to: '#112233', angle: 45, opacity: 0.5 },
  });
  // A key that's the same for the same settings however they were written.
  assert.equal(layeringKey({ mode: 'data', junk: 1 }), layeringKey({ mode: 'data' }));
});

test('a design may set layering (a map look, never its data)', () => {
  assert.ok(MAP_LOOK.includes('layering'));
});

test('masks are drawn on the map box itself (nothing moved)', () => {
  const box = { x: 100, y: 200, w: 600, h: 400 };
  const c = fakeCtx();
  maskPath(c, box, 'circle');
  assert.deepEqual(c.calls.find((x) => x[0] === 'arc').slice(1, 4), [400, 400, 200]);
  const e = fakeCtx();
  maskPath(e, box, 'ellipse');
  assert.deepEqual(e.calls.find((x) => x[0] === 'ellipse').slice(1, 5), [400, 400, 300, 200]);
  const a = fakeCtx();
  maskPath(a, box, 'arch');
  assert.deepEqual(a.calls.find((x) => x[0] === 'arc').slice(1, 4), [400, 500, 300], 'the arch spans the box');
  const r = fakeCtx();
  maskPath(r, box, 'rect', 12);
  assert.deepEqual(r.calls.find((x) => x[0] === 'roundRect').slice(1), [100, 200, 600, 400, 12]);
});

test('fades cut into the map (destination-out), only at the sides asked for', () => {
  const box = { x: 0, y: 0, w: 1000, h: 500 };
  const c = fakeCtx();
  fadeEdges(c, box, { sides: 'bottom', size: 0.2 });
  const fills = c.calls.filter((x) => x[0] === 'fillRect');
  assert.equal(fills.length, 1);
  assert.deepEqual(fills[0], ['fillRect', 'destination-out', 0, 400, 1000, 100]);
  const all = fakeCtx();
  fadeEdges(all, box, { sides: 'all', size: 0.1 });
  assert.equal(all.calls.filter((x) => x[0] === 'fillRect').length, 4);
  const none = fakeCtx();
  fadeEdges(none, box, null);
  assert.equal(none.calls.length, 0);
  assert.equal(needsOffscreen(resolveLayering({ fade: { sides: 'round' } })), true);
  assert.equal(needsOffscreen(resolveLayering({ mask: 'circle' })), false, 'a mask is only a clip');
});

test('a wash covers the map box at its opacity', () => {
  const c = fakeCtx();
  paintWash(c, { x: 10, y: 20, w: 300, h: 200 }, { from: '#000000', to: '#ffffff', angle: 90, opacity: 0.4 });
  const f = c.calls.find((x) => x[0] === 'fillRect');
  assert.deepEqual(f.slice(2), [10, 20, 300, 200]);
  const z = fakeCtx();
  paintWash(z, { x: 0, y: 0, w: 1, h: 1 }, { from: '#000000', to: '#000000', angle: 0, opacity: 0 });
  assert.equal(z.calls.length, 0);
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);
