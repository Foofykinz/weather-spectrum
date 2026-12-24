// Radar loops (src/radar/runFrames.js): a scan that can't be read is tried once more, then left
// out and listed as missing; the loop plays the rest. Only when no scan loads does the loop fail.
// The case: KEOX on 2026-12-24 had two damaged files (00:14Z, 00:20Z) among its last ten scans,
// and one used to stop the broadcast's loop for the whole flash flood emergency.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runFrames } from '../src/radar/runFrames.js';

const keys = ['a', 'b', 'bad', 'c', 'bad2', 'd'];
const live = () => new AbortController().signal;
const noop = () => {};
const loader = (tries) => async (k) => {
  tries.set(k, (tries.get(k) || 0) + 1);
  if (k.startsWith('bad')) throw new Error('Invalid data stream');
  return { key: k };
};

test('damaged scans are left out and listed; the rest play, in order', async () => {
  const tries = new Map();
  const frames = await runFrames(keys, live(), noop, loader(tries));
  assert.deepEqual(frames.map((f) => f.key), ['a', 'b', 'c', 'd']);
  assert.deepEqual(frames.missing.map((m) => m.key).sort(), ['bad', 'bad2']);
  assert.equal(frames.missing[0].note, 'Invalid data stream');
  assert.equal(tries.get('bad'), 2, 'a failed scan is tried once more');
  assert.equal(tries.get('a'), 1);
});

test('a brief failure that passes on the second try is not missing', async () => {
  let n = 0;
  const frames = await runFrames(['x', 'y'], live(), noop, async (k) => {
    if (k === 'y' && n++ === 0) throw new Error('network blip');
    return { key: k };
  });
  assert.deepEqual(frames.map((f) => f.key), ['x', 'y']);
  assert.deepEqual(frames.missing, []);
});

test('progress counts every scan, missing ones too', async () => {
  const seen = [];
  await runFrames(keys, live(), (d, t) => seen.push([d, t]), loader(new Map()));
  assert.deepEqual(seen.at(-1), [keys.length, keys.length]);
});

test('no scan at all: the loop fails with the first error', async () => {
  await assert.rejects(runFrames(['bad', 'bad2'], live(), noop, loader(new Map())), /Invalid data stream/);
});

test('aborting still aborts (not counted as a missing scan)', async () => {
  const c = new AbortController();
  const p = runFrames(keys, c.signal, noop, async (k) => {
    c.abort();
    throw new DOMException('Aborted', 'AbortError');
  });
  await assert.rejects(p, (e) => e.name === 'AbortError');
});
