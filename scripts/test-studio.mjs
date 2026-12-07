// Tests for Studio modules that don't need a browser: the incremental undo
// history and saved-project state (undoHistory.js) and the memory budgets
// (budget.js). Run: node scripts/test-studio.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mediaRefsOf, designMediaRefs } from '../src/studio/mediaRefs.js';
import { postTextOf, stormLocation } from '../src/studio/postText.js';
import { spreadTowns } from '../src/studio/spreadTowns.js';
import { encodeSnapshot, decodeSnapshot, sameSnapshot, historyBytes, trimHistory } from '../src/studio/undoHistory.js';
import { overBudget, audioBytes, imageBytes, referenceBytes, memoryScale, scaled, MEMORY_SCALE, AUDIO_BUDGET } from '../src/studio/budget.js';
import { newForecast, newFeature, migrateForecast } from '../src/studio/forecast/model.js';
import { nextEdition, editionMessage } from '../src/studio/series.js';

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

const ring = (cx, cy, n = 200) => {
  const r = [];
  for (let j = 0; j < n; j++) r.push([+(cx + Math.cos((j / n) * 2 * Math.PI) * 0.5).toFixed(6), +(cy + Math.sin((j / n) * 2 * Math.PI) * 0.4).toFixed(6)]);
  r.push(r[0].slice());
  return r;
};
const forecast = (n) => {
  const d = newForecast('fSnow');
  d.features = Array.from({ length: n }, (_, i) => newFeature('zone', { type: 'Polygon', coordinates: [ring(-110 + i * 0.3, 35)] }, { category: d.categories[i % d.categories.length].id }));
  return d;
};
const snapOf = (fc, extra = {}) => ({
  v: 2,
  template: 'fSnow',
  thumbMode: false,
  data: { hazard: 'tornado', radarSrc: 'past', radarDate: '2024-05-06' },
  words: { hook: '', callouts: { base: 'x', list: [{ text: 'Label', at: [-97, 35], box: { x: 1, y: 2 } }] } },
  media: null,
  view: null,
  layers: [{ id: 'L1', type: 'text', text: 'Hi', x: 0.1, y: 0.2 }],
  forecast: fc,
  design: { format: '9x16', gFormat: '4x5' },
  ...extra,
});

// ---------- undo history
test('encode then decode gives back exactly the same snapshot, key order included', () => {
  const s = snapOf(forecast(30));
  assert.equal(JSON.stringify(decodeSnapshot(encodeSnapshot(s))), JSON.stringify(s));
});
test('a snapshot without a forecast, and with no layers, round-trips', () => {
  const s = snapOf(null, { layers: [] });
  assert.equal(JSON.stringify(decodeSnapshot(encodeSnapshot(s))), JSON.stringify(s));
});
test('decode makes a fresh copy (editing it never changes the history)', () => {
  const s = snapOf(forecast(3));
  const e = encodeSnapshot(s);
  const a = decodeSnapshot(e);
  a.forecast.features[0].properties.category = 'changed';
  a.layers[0].text = 'changed';
  const b = decodeSnapshot(e);
  assert.notEqual(b.forecast.features[0].properties.category, 'changed');
  assert.equal(b.layers[0].text, 'Hi');
});
test('the same content is the same snapshot; any change is a change', () => {
  const fc = forecast(10);
  const a = encodeSnapshot(snapOf(fc));
  assert.ok(sameSnapshot(a, encodeSnapshot(snapOf(fc))));
  assert.ok(sameSnapshot(a, encodeSnapshot(JSON.parse(JSON.stringify(snapOf(fc)))))); // equal content in new objects
  const moved = { ...fc, features: fc.features.map((f, i) => (i === 4 ? { ...f, geometry: { ...f.geometry, coordinates: [ring(-90, 30)] } } : f)) };
  assert.ok(!sameSnapshot(a, encodeSnapshot(snapOf(moved))));
  assert.ok(!sameSnapshot(a, encodeSnapshot(snapOf(fc, { words: { hook: 'new' } }))));
  assert.ok(!sameSnapshot(a, encodeSnapshot(snapOf({ ...fc, features: fc.features.slice(1) }))));
  assert.ok(!sameSnapshot(a, encodeSnapshot(snapOf(fc, { layers: [] }))));
  assert.ok(!sameSnapshot(a, null));
});
test('steps share unchanged shapes: 40 edits of one shape each cost about one shape', () => {
  let fc = forecast(300);
  const steps = [encodeSnapshot(snapOf(fc))];
  const one = JSON.stringify(fc.features[0]).length;
  for (let i = 0; i < 40; i++) {
    fc = { ...fc, features: fc.features.map((f, k) => (k === i ? { ...f, geometry: { ...f.geometry, coordinates: [ring(-120 + i, 40)] } } : f)) };
    steps.push(encodeSnapshot(snapOf(fc)));
  }
  const total = historyBytes(steps);
  const full = historyBytes([steps[0]]);
  assert.ok(total - full < 41 * (one + 2000), `${total - full} bytes for 40 steps (one shape is ${one})`);
  assert.ok(total < full * 1.5, `${total} vs one full snapshot ${full}`);
});
test('a shape restored by undo keeps sharing (no second copy made)', () => {
  const e = encodeSnapshot(snapOf(forecast(5)));
  const back = decodeSnapshot(e);
  const again = encodeSnapshot(back);
  e.f.forEach((s, i) => assert.equal(again.f[i], s));
  // ...also through migrateForecast, which Studio runs on every restored forecast.
  const m = migrateForecast(back.forecast);
  const viaMigrate = encodeSnapshot({ ...back, forecast: m });
  assert.ok(sameSnapshot(viaMigrate, e));
  assert.equal(m.features[0], back.forecast.features[0]);
});
test('migrateForecast still gives shapes without an id a new one', () => {
  const d = forecast(2);
  delete d.features[0].id;
  const m = migrateForecast(d);
  assert.ok(m.features[0].id && typeof m.features[0].id === 'string');
  assert.equal(m.features[1], d.features[1]);
});
test('history trimming: at most 100 steps', () => {
  const h = { past: [], future: [], last: encodeSnapshot(snapOf(null)) };
  for (let i = 0; i < 130; i++) h.past.push(encodeSnapshot(snapOf(null, { words: { hook: `h${i}` } })));
  trimHistory(h);
  assert.equal(h.past.length, 100);
  assert.ok(sameSnapshot(h.past[99], encodeSnapshot(snapOf(null, { words: { hook: 'h129' } })))); // the newest kept
});
test('history trimming: oldest let go over the memory limit, newest 5 always kept', () => {
  const h = { past: [], future: [], last: null };
  for (let i = 0; i < 20; i++) h.past.push(encodeSnapshot(snapOf(forecast(20 + i))));
  h.last = h.past[19];
  const each = historyBytes([h.past[0]]);
  trimHistory(h, { maxBytes: each * 3 });
  assert.equal(h.past.length, 5);
  assert.ok(sameSnapshot(h.past[4], h.last));
  const h2 = { past: h.past.slice(), future: [], last: h.last };
  trimHistory(h2, { maxBytes: 1e12 });
  assert.equal(h2.past.length, 5);
});

// ---------- budgets
test('overBudget keeps what is in use and drops the least recently used first', () => {
  const entries = [
    ['a', 40],
    ['b', 40],
    ['c', 40],
    ['d', 40],
  ];
  assert.deepEqual(overBudget(entries, { keep: new Set(['a']), budget: 100, sizeOf: (v) => v }), ['b', 'c']);
  assert.deepEqual(overBudget(entries, { budget: 1000, sizeOf: (v) => v }), []);
  assert.deepEqual(overBudget(entries, { keep: new Set(['a', 'b', 'c', 'd']), budget: 10, sizeOf: (v) => v }), []); // in use: never dropped
});
test('sizes: decoded audio, pictures and reference layers', () => {
  assert.equal(audioBytes({ length: 44100 * 60, numberOfChannels: 2 }), 44100 * 60 * 2 * 4);
  assert.equal(imageBytes({ naturalWidth: 100, naturalHeight: 50 }), 20000);
  assert.equal(audioBytes(null), 0);
  const radar = referenceBytes({ radar: { details: { canvas: { width: 1024, height: 1024 }, radial: { data: new Uint8Array(500000), starts: new Float32Array(720) } } } });
  assert.ok(radar > 1024 * 1024 * 4 + 500000 && radar < 1024 * 1024 * 4 + 520000, String(radar));
  const areas = referenceBytes({ items: [{ rings: [new Array(100).fill([0, 0])] }] });
  assert.ok(areas > 1600 && areas < 4000, String(areas));
});

test("the site's headers let Studio record a voiceover (microphone for this site only) and keep the rest off", () => {
  const pp = readFileSync('public/_headers', 'utf8').match(/Permissions-Policy:\s*(.+)/)[1];
  assert.match(pp, /microphone=\(self\)/, 'Studio records voiceovers (src/studio/audio.js startMic)');
  for (const off of ['camera=()', 'payment=()', 'usb=()']) assert.ok(pp.includes(off), off);
});

test('one list of the files a piece uses: every kind of reference, never a brand kit picture', () => {
  const st = {
    media: { music: { mediaId: 'song' }, voice: { mediaId: 'voice' } },
    layers: [{ mediaId: 'old-layer' }, {}],
    composition: { elements: [{ asset: 'pic' }, { asset: 'brand:logo' }, { asset: null }], assets: [{ id: 'listed' }] },
    words: { thumb: { photoId: 'thumb' }, edits: { scenes: [{ type: 'clip', mediaId: 'clip' }, { type: 'map' }] } },
  };
  assert.deepEqual([...mediaRefsOf(st)].sort(), ['clip', 'listed', 'old-layer', 'pic', 'song', 'thumb', 'voice']);
  assert.deepEqual([...mediaRefsOf(null)], []);
  assert.deepEqual([...designMediaRefs({ assets: ['a', 3] })], ['a']);
  // The three places that ask use it (before, each kept its own list; Delete missed clip scenes and thumbnails of the open piece).
  const audio = readFileSync('src/studio/audio.js', 'utf8');
  assert.ok(audio.includes('mediaRefsOf(st).has(id)') && audio.includes('mediaRefsOf(p.state)'));
  assert.match(readFileSync('src/pages/Studio.jsx', 'utf8'), /deleteMediaSafely\(m\.id, openMedia\.has\(m\.id\)\)/);
});

test('post text: the graphic’s words, your title when typed, its facts and its source', () => {
  const parts = { title: 'Enhanced Risk for severe storms today', subtitle: 'Level 3 of 5, Thursday, December 3', factLines: ['Enhanced Risk: Shreveport, Bossier City and Lufkin', '', 'Highest chances within 25 miles: tornado 10%'], credit: 'Data: NOAA/NWS Storm Prediction Center convective outlook. Issued Dec 2, 11:48 PM CST.' };
  assert.equal(
    postTextOf(parts, {}, 'theweatherspectrum.com'),
    'Enhanced Risk for severe storms today\nLevel 3 of 5, Thursday, December 3\n\nEnhanced Risk: Shreveport, Bossier City and Lufkin\nHighest chances within 25 miles: tornado 10%\n\nSource: NOAA/NWS Storm Prediction Center convective outlook. Issued Dec 2, 11:48 PM CST.\n\ntheweatherspectrum.com'
  );
  assert.match(postTextOf(parts, { title: '  Storms   tonight ' }), /^Storms tonight\nLevel 3/);
  assert.equal(postTextOf(null), '');
  assert.equal(postTextOf({ title: 'T' }), 'T');
});

test("a warning's where-and-when sentence goes in the post text, read as written, not on the graphic", () => {
  const nws = 'The National Weather Service has issued a\n\n* Tornado Warning for...\n\n* Until 1030 AM CST.\n\n* At 1000 AM CST, a confirmed tornado was located near Johns, or 11 miles\n  southeast of Brandon, moving northeast at 30 mph.\n\n  HAZARD...Damaging tornado.';
  const line = 'At 10:00 AM CST, a confirmed tornado was located near Johns, or 11 miles southeast of Brandon, moving northeast at 30 mph.';
  assert.equal(stormLocation(nws), line);
  assert.equal(stormLocation('At 945 PM CDT, a severe thunderstorm was located over St. Louis, moving east at 40 mph.\n\nHAZARD...60 mph wind gusts.'), 'At 9:45 PM CDT, a severe thunderstorm was located over St. Louis, moving east at 40 mph.');
  assert.equal(stormLocation('...WINTER STORM WARNING REMAINS IN EFFECT...\n\n* WHAT...Heavy snow.'), '');
  assert.equal(stormLocation(undefined), '');
  const text = postTextOf({ title: 'Tornado Warning', subtitle: 'until 10:30 AM CST', postLines: [line], factLines: ['Includes Rankin, MS'], credit: 'Data: NWS' });
  assert.equal(text, `Tornado Warning\nuntil 10:30 AM CST\n\n${line}\n\nIncludes Rankin, MS\n\nSource: NWS`);
  assert.equal(postTextOf({ title: 'Flood Watch', factLines: ['x'] }), 'Flood Watch\n\nx');
  // Warning on radar: "Radar at ..." right after the source
  assert.equal(postTextOf({ title: 'Tornado Warning', subtitle: 'Radar at 10:11 AM CST', subtitleLast: true, postLines: [line], factLines: ['until 11:00 AM CST'], credit: 'Radar: NOAA' }, {}, 'theweatherspectrum.com'), `Tornado Warning\n\n${line}\n\nuntil 11:00 AM CST\n\nSource: Radar: NOAA\nRadar at 10:11 AM CST\n\ntheweatherspectrum.com`);
});

test('named towns are spread across the area, not all one metro', () => {
  // An area from north Texas to central Oklahoma; the largest towns in it are all around Dallas.
  const rings = [[[-98.5, 32.6], [-95.5, 32.6], [-95.5, 36.2], [-98.5, 36.2], [-98.5, 32.6]]];
  const towns = [
    { name: 'Dallas', lon: -96.8, lat: 32.78 },
    { name: 'Fort Worth', lon: -97.33, lat: 32.75 },
    { name: 'Plano', lon: -96.7, lat: 33.02 },
    { name: 'Garland', lon: -96.63, lat: 32.91 },
    { name: 'Frisco', lon: -96.82, lat: 33.15 },
    { name: 'Oklahoma City', lon: -97.52, lat: 35.47 },
    { name: 'Tulsa', lon: -95.99, lat: 36.13 },
    { name: 'Denton', lon: -97.13, lat: 33.21 },
    { name: 'Norman', lon: -97.44, lat: 35.22 },
    { name: 'Ardmore', lon: -97.14, lat: 34.17 },
  ];
  assert.deepEqual(spreadTowns(towns, rings, 4).map((t) => t.name), ['Dallas', 'Oklahoma City', 'Tulsa', 'Ardmore']);
  // A small area: nearby towns can both be named (at least 25 miles apart).
  const small = [[[-97.0, 32.6], [-96.5, 32.6], [-96.5, 33.0], [-97.0, 33.0], [-97.0, 32.6]]];
  assert.deepEqual(spreadTowns(towns.slice(0, 4), small, 4).map((t) => t.name), ['Dallas', 'Fort Worth']);
});

// ---------- New editions ("My series", src/studio/series.js).
const at = (s) => new Date(`${s}T15:00:00`);
test('an edition moves "this year" on, and keeps a year chosen in the past', () => {
  const a = nextEdition({ data: { kind: 'year', year: 2025 } }, at('2025-06-01'), at('2026-03-02'));
  assert.equal(a.state.data.year, 2026);
  assert.match(a.moved.join(), /2025 to 2026/);
  const b = nextEdition({ data: { kind: 'year', year: 2011 } }, at('2025-06-01'), at('2026-03-02'));
  assert.equal(b.state.data.year, 2011);
  assert.match(b.kept.join(), /2011/);
});
test('an edition moves "this month" on (with its year)', () => {
  const e = nextEdition({ data: { kind: 'month', year: 2026, month: 4 } }, at('2026-04-20'), at('2026-05-03'));
  assert.equal(e.state.data.month, 5);
  assert.equal(e.state.data.year, 2026);
  assert.match(e.moved.join(), /April 2026 to May 2026/);
});
test('this day in history moves to today, and the tornado picked for that date goes', () => {
  const e = nextEdition({ data: { histMo: 4, histDy: 27, histKey: 'abc' } }, at('2026-04-27'), at('2026-05-03'));
  assert.deepEqual([e.state.data.histMo, e.state.data.histDy, e.state.data.histKey], [5, 3, null]);
  const kept = nextEdition({ data: { histMo: 4, histDy: 27, histKey: 'abc' } }, at('2026-05-01'), at('2026-05-03'));
  assert.equal(kept.state.data.histKey, 'abc');
});
test('a recent storm day becomes "the newest"; a historic one is kept', () => {
  assert.equal(nextEdition({ data: { trackDay: '2026-04-28' } }, at('2026-05-01'), at('2026-05-10')).state.data.trackDay, null);
  const old = nextEdition({ data: { trackDay: '2011-04-27' } }, at('2026-05-01'), at('2026-05-10'));
  assert.equal(old.state.data.trackDay, '2011-04-27');
  assert.match(old.kept.join(), /2011-04-27/);
});
test('warnings picked then are picked again from the ones in effect now; a past radar case stays', () => {
  const e = nextEdition({ data: { liveKey: 'K', radarKey: 'R', radarSrc: 'live' } }, at('2026-05-01'), at('2026-05-02'));
  assert.equal(e.state.data.liveKey, null);
  assert.equal(e.state.data.radarKey, null);
  assert.equal(nextEdition({ data: { radarKey: 'R', radarSrc: 'past' } }, at('2026-05-01'), at('2026-05-02')).state.data.radarKey, 'R');
});
test('an edition keeps the design and words, and does not change the saved state', () => {
  const st = { data: { year: 2026 }, words: { title: 'Mine' }, composition: { elements: [1], statsTemplate: { id: 'sMonths', year: 2024 } } };
  const e = nextEdition(st, at('2026-05-01'), at('2026-05-02'));
  assert.equal(e.state.words, st.words);
  assert.equal(e.state.composition, st.composition);
  assert.equal(st.data.year, 2026);
  assert.match(e.kept.join(), /statistics year 2024/);
  assert.equal(e.name('Daily tornado count, edition of 2026-05-01'), 'Daily tornado count, edition of 2026-05-02');
  assert.match(editionMessage(e), /Kept as chosen/);
});

// ---------- budgets that follow the device's memory
test("budgets: a computer with 8 GB or more keeps the full sizes; 4 GB half; 2 GB or less a quarter", () => {
  const nav = (gb) => ({ deviceMemory: gb });
  assert.deepEqual([8, 4, 2, 1, 0.5, 0.25].map((gb) => memoryScale(nav(gb), null)), [1, 0.5, 0.25, 0.25, 0.25, 0.25]);
  assert.equal(scaled(96e6, 0.5), 48e6);
});
test("budgets: no memory figure (Safari, Firefox): a phone gets half, a computer or large tablet the full size", () => {
  const win = (coarse, w, h) => ({ matchMedia: () => ({ matches: coarse }), screen: { width: w, height: h } });
  assert.equal(memoryScale({}, win(true, 390, 844)), 0.5, 'a phone');
  assert.equal(memoryScale({}, win(true, 1024, 1366)), 1, 'a large tablet');
  assert.equal(memoryScale({}, win(false, 1440, 900)), 1, 'a computer');
  assert.equal(memoryScale(null, null), 1, 'Node');
  assert.equal(memoryScale({}, { matchMedia: () => { throw new Error('x'); } }), 1);
});
test('budgets: in Node (the tests) the full sizes, as before', () => {
  assert.equal(MEMORY_SCALE, 1);
  assert.equal(AUDIO_BUDGET, 96e6);
});

// ---------- video encoding: backpressure with a deadline, and the encoders always closed
{
  const { waitForQueue, flushWithin, renderMp4 } = await import('../src/studio/record.js');
  const atest = async (name, fn) => {
    try {
      await fn();
      passed++;
    } catch (err) {
      failures.push(`${name}: ${err.message}`);
    }
  };
  // A fake clock: sleep() moves it on and lets the fake encoder work.
  const clock = (onSleep) => {
    let t = 0;
    return { now: () => t, sleep: async (ms) => ((t += ms), onSleep(t)) };
  };
  await atest('the encoder queue: waits until it is down to the limit', async () => {
    const enc = { encodeQueueSize: 9, state: 'configured' };
    const c = clock(() => (enc.encodeQueueSize -= 1));
    await waitForQueue(enc, 6, c);
    assert.equal(enc.encodeQueueSize, 6);
  });
  await atest('the encoder queue: slow but moving is fine; not moving for 30 s is an error', async () => {
    const slow = { encodeQueueSize: 8, state: 'configured' };
    const c1 = clock((t) => t % 20000 === 0 && (slow.encodeQueueSize -= 1)); // one frame every 20 s
    await waitForQueue(slow, 6, c1);
    const stuck = { encodeQueueSize: 8, state: 'configured' };
    const c2 = clock(() => {});
    await assert.rejects(waitForQueue(stuck, 6, c2), /stopped responding \(nothing encoded for 30 s\)/);
    assert.ok(c2.now() > 30000 && c2.now() < 31000, `gave up at ${c2.now()} ms`);
  });
  await atest('the encoder queue: a closed (failed) encoder ends the wait', async () => {
    await waitForQueue({ encodeQueueSize: 8, state: 'closed' }, 6, clock(() => {}));
  });
  await atest('flush: an encoder that never finishes is an error at the deadline', async () => {
    await assert.rejects(flushWithin({ flush: () => new Promise(() => {}) }, 20), /didn't finish within 0 s/);
    await flushWithin({ flush: async () => {} }, 20);
  });

  // renderMp4 with a fake browser encoder: every way out closes it.
  const made = [];
  class FakeEncoder {
    static isConfigSupported = async () => ({ supported: true });
    constructor({ error }) {
      this.error = error;
      this.state = 'unconfigured';
      this.encodeQueueSize = 0;
      this.frames = 0;
      made.push(this);
    }
    configure() {
      this.state = 'configured';
    }
    encode() {
      if (this.state === 'closed') throw Object.assign(new Error('Cannot call encode on a closed codec'), { name: 'InvalidStateError' });
      this.frames++;
      // As in browsers: the encoder closes and reports its error together, in a later task
      // (here while the next frame is being drawn).
      if (this.failAt === this.frames) {
        setTimeout(() => {
          this.state = 'closed';
          this.error(new Error('Encoder failure: GPU process lost'));
        }, 0);
      }
    }
    async flush() {}
    close() {
      this.state = 'closed';
      this.closed = true;
    }
  }
  const framesOpen = new Set();
  class FakeFrame {
    constructor() {
      framesOpen.add(this);
    }
    close() {
      framesOpen.delete(this);
    }
  }
  Object.assign(globalThis, { VideoEncoder: FakeEncoder, VideoFrame: FakeFrame });
  const canvas = { width: 640, height: 360 };
  await atest('renderMp4: cancelled while drawing -> the encoder is closed', async () => {
    made.length = 0;
    await assert.rejects(renderMp4(canvas, (t) => { if (t > 0.5) throw new Error('Cancelled'); }, 2), /Cancelled/);
    assert.equal(made.length, 1);
    assert.equal(made[0].closed, true);
    assert.equal(framesOpen.size, 0, 'no video frame left open');
  });
  await atest("renderMp4: the encoder fails -> its own error is reported (not 'invalid state'), and it's closed", async () => {
    made.length = 0;
    const draw = async () => {
      if (made[0]) made[0].failAt ??= 5;
      await new Promise((r) => setTimeout(r, 2)); // a frame that takes a moment (tiles, video clips)
    };
    await assert.rejects(renderMp4(canvas, draw, 2), /GPU process lost/);
    assert.equal(made[0].state, 'closed', 'a failed encoder is closed');
    assert.equal(framesOpen.size, 0);
  });
  delete globalThis.VideoEncoder;
  delete globalThis.VideoFrame;
}

console.log(`${passed} passed, ${failures.length} failed`);
for (const f of failures) console.log(`FAIL ${f}`);
process.exit(failures.length ? 1 : 0);
