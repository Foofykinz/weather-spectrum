// Tests for the inspiration gallery's finished designs (plan L6): reading a piece file
// (src/studio/galleryPiece.js) and every piece the site ships (public/studio/gallery/<id>.json).
// Each shipped piece must open (format, version, snapshot), carry no maker's sound or brand kit,
// state its data and date, keep its county values pinned (so it shows the same weather every
// time), and have the picture its card shows.
// Run: node scripts/test-gallery.mjs
import assert from 'node:assert/strict';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { readGalleryPiece, galleryPieceFile, GALLERY_PIECE_FORMAT, MAX_BYTES } from '../src/studio/galleryPiece.js';
import { GALLERY, GALLERY_DIR } from '../src/studio/gallery.js';
import { migrateSnapshot, SNAPSHOT_VERSION } from '../src/studio/projects.js';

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

const state = (over = {}) => ({
  v: SNAPSHOT_VERSION,
  template: 'sBlank',
  media: { sound: 'mine.mp3' },
  design: { kitId: 'my-kit', accent: '#f97316' },
  composition: { elements: [{ id: 'a', type: 'text', box: { x: 0, y: 0, w: 10, h: 10 } }] },
  ...over,
});
const file = (over = {}, st = state()) => JSON.stringify({ format: GALLERY_PIECE_FORMAT, v: 1, id: 'x', made: '2026-12-09T00:00:00Z', data: 'Data: test', state: st, ...over });

console.log('Reading a piece file');
test('a good file opens, without the maker\'s sound or brand kit', () => {
  const r = readGalleryPiece(file(), SNAPSHOT_VERSION);
  assert.equal(r.error, undefined);
  assert.equal(r.state.media, null);
  assert.equal(r.state.design.kitId, null);
  assert.equal(r.state.design.accent, '#f97316', 'the rest of the design is kept');
  assert.equal(r.data, 'Data: test');
});
test('not JSON, not ours, or another version: refused with a reason', () => {
  assert.match(readGalleryPiece('{nope', SNAPSHOT_VERSION).error, /couldn't be read/);
  assert.match(readGalleryPiece(file({ format: 'something-else' }), SNAPSHOT_VERSION).error, /isn't a Studio design/);
  assert.match(readGalleryPiece(file({ v: 2 }), SNAPSHOT_VERSION).error, /isn't a Studio design/);
  assert.match(readGalleryPiece(null, SNAPSHOT_VERSION).error, /too large/);
});
test('a snapshot without a template or version is unreadable, not "newer"', () => {
  assert.match(readGalleryPiece(file({}, state({ template: 7 })), SNAPSHOT_VERSION).error, /couldn't be read/);
  assert.match(readGalleryPiece(file({}, state({ v: 'x' })), SNAPSHOT_VERSION).error, /couldn't be read/);
  assert.match(readGalleryPiece(file({ state: null }), SNAPSHOT_VERSION).error, /couldn't be read/);
});
test('a snapshot from a newer Studio asks for a reload', () => {
  assert.match(readGalleryPiece(file({}, state({ v: SNAPSHOT_VERSION + 1 })), SNAPSHOT_VERSION).error, /newer Studio/);
});
test('a design whose elements are not a list is refused', () => {
  assert.match(readGalleryPiece(file({}, state({ composition: { elements: {} } })), SNAPSHOT_VERSION).error, /couldn't be read/);
});
test('a design that needs a file of its own (a picture in the maker\'s browser) is refused', () => {
  const st = state({ composition: { elements: [{ id: 'p', type: 'image', asset: 'blob-1' }] } });
  assert.match(readGalleryPiece(file({}, st), SNAPSHOT_VERSION).error, /file that is not part of it/);
});
test('too large a file is refused before parsing', () => {
  assert.match(readGalleryPiece(' '.repeat(MAX_BYTES + 1), SNAPSHOT_VERSION).error, /too large/);
});
test('galleryPieceFile writes what readGalleryPiece reads, without sound or kit', () => {
  const f = galleryPieceFile('x', state(), 'Data: test', '2026-12-09T00:00:00Z');
  assert.equal(f.state.media, null);
  assert.equal(f.state.design.kitId, null);
  const r = readGalleryPiece(JSON.stringify(f), SNAPSHOT_VERSION);
  assert.equal(r.error, undefined);
  assert.deepEqual(r.state, f.state);
});

console.log('The pieces the site ships');
const PIECES = GALLERY.filter((g) => g.kind === 'piece');
const PUBLIC = 'public';
test('there are finished designs, each with its data stated', () => {
  assert.ok(PIECES.length >= 7, `${PIECES.length} pieces`);
  for (const g of PIECES) {
    assert.ok(typeof g.source === 'string' && /\d{4}/.test(g.source), `${g.id}: the card names its data and year`);
    assert.equal(g.recipe.piece, `${GALLERY_DIR}/${g.id}.json`);
  }
});
for (const g of PIECES) {
  test(`${g.id}: opens, migrates, credits its data, and has its picture`, () => {
    const path = `${PUBLIC}${g.recipe.piece}`;
    assert.ok(existsSync(path), `${path} exists`);
    const text = readFileSync(path, 'utf8');
    const r = readGalleryPiece(text, SNAPSHOT_VERSION);
    assert.equal(r.error, undefined, r.error);
    assert.equal(r.state.template, g.recipe.template, 'the card opens the template it names');
    assert.match(r.data, /^Data: /, 'the file states its data');
    const st = migrateSnapshot(r.state);
    const els = st.composition.elements;
    assert.ok(els.length > 3, 'a whole design');
    assert.ok(els.some((e) => e.type === 'credit'), 'a source credit');
    // No placeholder left on a finished design.
    for (const e of els) for (const w of [e.text, e.words].flat().filter((x) => typeof x === 'string')) assert.doesNotMatch(w, /goes here|lorem|placeholder/i, `${g.id}: ${w}`);
    // County maps keep the values they were made with, and say when they were kept.
    for (const m of els.filter((e) => e.type === 'statmap')) {
      assert.equal(m.data?.mode, 'pinned', `${g.id}: the map's values are kept`);
      assert.ok(m.data?.pinned, `${g.id}: kept values present`);
    }
    // Parts made for a map point at a map that's in the piece.
    for (const e of els.filter((x) => x.data?.from)) assert.ok(els.some((m) => m.id === e.data.from && m.type === 'statmap'), `${g.id}: ${e.id} has its map`);
    const pic = `${PUBLIC}${GALLERY_DIR}/${g.id}.webp`;
    assert.ok(existsSync(pic) && statSync(pic).size > 2000, `${pic} exists`);
    assert.ok(text.length < 600 * 1024, `${g.id}: ${Math.round(text.length / 1024)} KB, kept small`);
  });
}

console.log(`${passed} passed, ${failures.length} failed`);
for (const f of failures) console.log(`FAIL ${f}`);
process.exit(failures.length ? 1 : 0);
