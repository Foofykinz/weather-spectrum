// Live data streams (production hardening, December 6, 2026): warnings and watches are independent,
// each says when it last succeeded and whether its last try failed, an expired warning is never shown
// as in effect, and "none in effect" is only said of a current feed.
// Run: node scripts/test-live.mjs
import assert from 'node:assert/strict';
import { emptyLiveState, nextLiveState, pruneExpired, warningsCurrent, STALE_MS } from '../src/radar/providers/warnings.js';

let passed = 0;
const failures = [];
const test = (name, fn) => {
  try {
    fn();
    passed++;
  } catch (e) {
    failures.push([name, e]);
  }
};

const T0 = Date.UTC(2026, 11, 6, 20, 0);
const iso = (ms) => new Date(ms).toISOString();
const warn = (id, sentMin, endMin) => ({ id, key: id, sent: iso(T0 + sentMin * 60e3), ends: iso(T0 + endMin * 60e3), type: { event: 'Tornado Warning' } });
const watch = (id, endMin) => ({ id, ugcs: ['OKC001'], sent: iso(T0 - 3600e3), ends: iso(T0 + endMin * 60e3), type: { event: 'Tornado Watch' } });
const ok = (value) => ({ status: 'fulfilled', value });
const bad = (msg) => ({ status: 'rejected', reason: new Error(msg) });

test('a watch failure does not hold back or throw away the warnings update', () => {
  const s = nextLiveState(emptyLiveState(), { warnings: ok([warn('a', -5, 30)]), watches: bad('watches 503') }, T0);
  assert.deepEqual(s.warnings.map((w) => w.id), ['a']);
  assert.equal(s.streams.warnings.status, 'ok');
  assert.equal(s.streams.watches.status, 'error');
  assert.equal(s.updated.getTime(), T0, 'warnings updated');
  assert.match(s.error.message, /watches/);
  assert.equal(warningsCurrent(s, T0), true, 'the warnings are current even though watches failed');
});
test('a warnings failure keeps the watches update, and the old warnings stay marked as not current', () => {
  let s = nextLiveState(emptyLiveState(), { warnings: ok([warn('a', -5, 30)]), watches: ok([watch('w', 120)]) }, T0);
  s = nextLiveState(s, { warnings: bad('api.weather.gov 502'), watches: ok([watch('w', 120), watch('v', 120)]) }, T0 + 60e3);
  assert.deepEqual(s.watches.map((w) => w.id), ['w', 'v']);
  assert.deepEqual(s.warnings.map((w) => w.id), ['a'], 'last list kept');
  assert.equal(s.streams.warnings.failures, 1);
  assert.equal(s.streams.warnings.lastSuccess.getTime(), T0, 'last success is still the first poll');
  assert.equal(warningsCurrent(s, T0 + 60e3), false, 'a failed last try is not current');
});
test('an expired warning is taken off even while the feed fails; one with no readable end time is kept', () => {
  let s = nextLiveState(emptyLiveState(), { warnings: ok([warn('a', -5, 10), warn('b', -5, 40), { ...warn('c', -5, 0), ends: null }]), watches: ok([watch('w', 15)]) }, T0);
  s = nextLiveState(s, { warnings: bad('down'), watches: bad('down') }, T0 + 20 * 60e3);
  assert.deepEqual(s.warnings.map((w) => w.id), ['b', 'c']);
  assert.deepEqual(s.watches, []);
  const same = pruneExpired(s, T0 + 21 * 60e3);
  assert.equal(same, s, 'nothing to take off: the same state');
});
test('a new list replaces the old one whole (a cancelled warning is gone at once)', () => {
  let s = nextLiveState(emptyLiveState(), { warnings: ok([warn('a', -5, 30), warn('b', -5, 30)]), watches: ok([]) }, T0);
  s = nextLiveState(s, { warnings: ok([warn('b', -5, 30)]), watches: ok([]) }, T0 + 60e3);
  assert.deepEqual(s.warnings.map((w) => w.id), ['b']);
});
test('stale: not refreshed for 5 minutes is not current, even without an error', () => {
  const s = nextLiveState(emptyLiveState(), { warnings: ok([]), watches: ok([]) }, T0);
  assert.equal(warningsCurrent(s, T0 + STALE_MS - 1), true);
  assert.equal(warningsCurrent(s, T0 + STALE_MS + 1), false);
});
test('never read: not current (an empty list is not "none in effect")', () => {
  assert.equal(warningsCurrent(emptyLiveState(), T0), false);
  const s = nextLiveState(emptyLiveState(), { warnings: bad('down'), watches: bad('down') }, T0);
  assert.deepEqual([s.warnings.length, s.updated, warningsCurrent(s, T0)], [0, null, false]);
});
test('data time is the newest NWS message in the stream; kept when a try fails', () => {
  let s = nextLiveState(emptyLiveState(), { warnings: ok([warn('a', -30, 30), warn('b', -2, 30)]), watches: ok([]) }, T0);
  assert.equal(s.streams.warnings.dataTime.getTime(), T0 - 2 * 60e3);
  s = nextLiveState(s, { warnings: bad('x'), watches: ok([]) }, T0 + 60e3);
  assert.equal(s.streams.warnings.dataTime.getTime(), T0 - 2 * 60e3);
});
test('the county outlines are their own stream: a failure there leaves warnings and watches as read', () => {
  const s = nextLiveState(emptyLiveState(), { warnings: ok([warn('a', -5, 30)]), watches: ok([watch('w', 60)]), shapes: bad('ugc-shapes 500') }, T0);
  assert.deepEqual([s.warnings.length, s.watches.length, s.shapes, s.streams.shapes.status], [1, 1, null, 'error']);
  assert.equal(warningsCurrent(s, T0), true);
});
test('loop frames (no streams): current unless they carry an error', () => {
  assert.equal(warningsCurrent({ warnings: [], at: new Date(T0) }, T0), true);
  assert.equal(warningsCurrent({ warnings: [], error: new Error('x') }, T0), false);
});

for (const [name, e] of failures) console.log(`FAIL ${name}\n  ${e.message.split('\n').slice(0, 6).join('\n  ')}`);
console.log(`\n${passed} passed, ${failures.length} failed`);
process.exit(failures.length ? 1 : 0);
