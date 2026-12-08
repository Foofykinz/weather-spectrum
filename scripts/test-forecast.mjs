// Tests for the custom forecast modules that don't need a browser:
// projection, geometry, categories, times and the integrity rules.
// Run: node scripts/test-forecast.mjs
import assert from 'node:assert/strict';
import * as P from '../src/studio/projection.js';
import * as G from '../src/studio/forecast/geo.js';
import { checkCategories, presetCategories, rangeText, clock } from '../src/studio/forecast/categories.js';
import { wallToDate, dateToWall, formatWall, checkTimes, validText, zoneAbbr, issuedText, wallKind, wallNote, timeOf, setTime, isoTime } from '../src/studio/forecast/times.js';
import { wordingProblem, publishProblems, designation } from '../src/studio/forecast/integrity.js';
import { newForecast, migrateForecast, forNewPeriod, asTemplate, newFeature, FORECAST_TEMPLATES } from '../src/studio/forecast/model.js';
import { toGeoJSON, fromGeoJSON } from '../src/studio/forecast/geojson.js';
import { placesByCategory, placeLabel } from '../src/studio/forecast/places.js';
import { readFileSync } from 'node:fs';
import { parseOutlookText, fetchOutlookText, clearOutlookTextCache, quoteOf, quoteWords } from '../src/studio/spcText.js';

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
const near = (a, b, eps, msg) => assert.ok(Math.abs(a - b) <= eps, `${msg || ''} ${a} vs ${b} (eps ${eps})`);

// ---------- projection
test('lon/lat -> world -> lon/lat round trip (1e-9 deg) across the map', () => {
  for (let lat = -84; lat <= 84; lat += 3.7)
    for (let lon = -179; lon <= 179; lon += 11.3) {
      const [a, b] = P.worldToLonLat(P.lonLatToWorld([lon, lat]));
      near(a, lon, 1e-9);
      near(b, lat, 1e-9);
    }
});
test('world matches the formula canvas.js used before (Mercator degrees)', () => {
  const mercY = (lat) => (Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) * 180) / Math.PI;
  for (const lat of [24.4, 35, 49.4, 60, -33]) near(P.lonLatToWorld([-97, lat])[1], mercY(lat), 1e-12);
});
const shapes = { '4x5': { x: 0, y: 230, w: 1080, h: 790 }, '1x1': { x: 0, y: 230, w: 1080, h: 520 }, '9x16': { x: 0, y: 360, w: 1080, h: 990 }, '16x9': { x: 0, y: 0, w: 1040, h: 1080 } };
test('frame <-> lon/lat round trip in every shape and zoom (< 0.01 px)', () => {
  for (const M of Object.values(shapes))
    for (const box of [{ w: -125, e: -66.9, s: 24.4, n: 49.4 }, { w: -98, e: -96, s: 35, n: 36.2 }, { w: -97.6, e: -97.4, s: 35.4, n: 35.5 }]) {
      const cam = P.camForBox(box, M);
      for (const p of [[-97.5, 35.45], [-90, 40], [-120, 30]]) {
        const f = P.lonLatToFrame(p, cam, M);
        const back = P.lonLatToFrame(P.frameToLonLat(f, cam, M), cam, M);
        near(back[0], f[0], 0.01);
        near(back[1], f[1], 0.01);
      }
    }
});
test('the framing box fits each shape and comes back exactly', () => {
  const box = { w: -104, e: -94, s: 33, n: 40 };
  for (const M of Object.values(shapes)) {
    const cam = P.camForBox(box, M);
    const vis = P.boxOfCam(cam, M);
    assert.ok(vis.w <= box.w + 1e-9 && vis.e >= box.e - 1e-9 && vis.s <= box.s + 1e-9 && vis.n >= box.n - 1e-9, 'the whole box shows');
    const again = P.camForBox(vis, M);
    near(again.k, cam.k, 1e-9 * cam.k);
    near(again.cx, cam.cx, 1e-9);
    near(again.cy, cam.cy, 1e-9);
  }
});
test('a place stays put on screen when the view pans (only the pan moves it)', () => {
  const M = shapes['4x5'];
  const cam = P.camForBox({ w: -100, e: -90, s: 30, n: 40 }, M);
  const p = [-95, 35];
  const a = P.lonLatToFrame(p, cam, M);
  const panned = { ...cam, cx: cam.cx - 50 / cam.k, cy: cam.cy + 30 / cam.k };
  const b = P.lonLatToFrame(p, panned, M);
  near(b[0] - a[0], 50, 1e-6);
  near(b[1] - a[1], 30, 1e-6);
});
test('client -> frame point with a CSS-scaled canvas (any device pixel ratio)', () => {
  const rect = { left: 100, top: 50, width: 540, height: 675 };
  const [x, y] = P.clientToFrame(100 + 270, 50 + 675, rect, 1080, 1350);
  near(x, 540, 1e-9);
  near(y, 1350, 1e-9);
});

// ---------- geometry
test('distance and destination agree (100 mi east of OKC)', () => {
  const okc = [-97.5164, 35.4676];
  const d = G.destination(okc, 90, 100 * G.MI);
  near(G.distance(okc, d) / G.MI, 100, 1e-6);
});
test('geodesic circle: every point at the radius, closed ring', () => {
  const c = [-97, 38];
  const ring = G.geodesicCircle(c, 50 * G.MI, 72);
  assert.deepEqual(ring[0], ring[ring.length - 1]);
  for (const p of ring) near(G.distance(c, p) / G.MI, 50, 1e-6);
});
test('spherical area of a 1x1 degree box at the equator (~12,364 km2)', () => {
  near(G.sphericalArea([[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]]) / 1e6, 12364, 15);
});
test('orientRing makes outer rings counterclockwise', () => {
  const cw = [[0, 0], [0, 1], [1, 1], [1, 0], [0, 0]];
  const r = G.orientRing(cw, true);
  assert.ok(G.signedArea(r.map(P.lonLatToWorld)) > 0);
});
test('self-crossing found in a figure eight, not in a square', () => {
  assert.equal(G.selfCrossings([[0, 0], [2, 2], [2, 0], [0, 2]]).length, 1);
  assert.equal(G.selfCrossings([[0, 0], [2, 0], [2, 2], [0, 2]]).length, 0);
});
test('a figure eight splits into its two lobes', () => {
  const parts = G.splitCrossings([[0, 0], [2, 2], [2, 0], [0, 2]], 0);
  assert.equal(parts.length, 2);
  for (const p of parts) assert.equal(G.selfCrossings(p).length, 0);
  near(parts.reduce((s, p) => s + G.planarArea(p), 0), 2, 1e-9);
});
test('a tiny overshoot loop from freehand drawing is dropped', () => {
  // A square whose last stroke overshoots the start and loops back.
  const ring = [[0, 0], [10, 0], [10, 10], [0, 10], [0, -0.2], [0.3, -0.2], [0.3, 0.3]];
  const parts = G.splitCrossings(ring);
  assert.equal(parts.length, 1);
  assert.equal(G.selfCrossings(parts[0]).length, 0);
  near(G.planarArea(parts[0]), 100, 1.5);
});
test('repairPolygon returns valid simple pieces in lon/lat', () => {
  const g = { type: 'Polygon', coordinates: [[[-100, 35], [-98, 37], [-98, 35], [-100, 37], [-100, 35]]] };
  assert.equal(G.checkGeometry(g).crossings, 1);
  const fixed = G.repairPolygon(g);
  assert.equal(fixed.type, 'MultiPolygon');
  const chk = G.checkGeometry(fixed);
  assert.ok(chk.ok, chk.errors.join());
  assert.equal(chk.crossings, 0);
});
test('Douglas-Peucker keeps corners, drops near-straight points', () => {
  const line = [[0, 0], [1, 0.01], [2, -0.01], [3, 0], [3, 3]];
  assert.deepEqual(G.simplifyLine(line, 0.1), [[0, 0], [3, 0], [3, 3]]);
});
test('simplifying a dense circle keeps its area within 1%', () => {
  const ring = [];
  for (let i = 0; i < 2000; i++) ring.push([Math.cos((i / 2000) * 2 * Math.PI) * 100, Math.sin((i / 2000) * 2 * Math.PI) * 100]);
  const s = G.simplifyRingKeepArea(ring, 3, 0.01);
  assert.ok(s.length < 200, `${s.length} points`);
  near(G.planarArea(s) / G.planarArea(ring), 1, 0.01);
});
test('smoothing then restoring area keeps the drawn area', () => {
  const ring = [];
  for (let i = 0; i < 300; i++) {
    const a = (i / 300) * 2 * Math.PI;
    const r = 100 + (i % 2 ? 4 : -4); // a shaky hand
    ring.push([Math.cos(a) * r, Math.sin(a) * r]);
  }
  const a0 = G.planarArea(ring);
  const s = G.restoreArea(G.smoothPoints(ring, 3, true), a0);
  near(G.planarArea(s) / a0, 1, 1e-9);
});
test('spline passes through the points placed', () => {
  const pts = [[0, 0], [10, 5], [20, 0], [30, 8]];
  const s = G.spline(pts, false, 8);
  for (const p of pts) assert.ok(s.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < 1e-9), `through ${p}`);
});
test('points along a line, evenly spaced, with direction', () => {
  const marks = G.alongLine([[0, 0], [100, 0], [100, 100]], 25);
  assert.equal(marks.length, 8);
  near(marks[0].p[0], 12.5, 1e-9);
  near(marks[5].angle, Math.PI / 2, 1e-9);
});
test('checkGeometry: errors for bad input, ok for good', () => {
  assert.equal(G.checkGeometry({ type: 'Polygon', coordinates: [[[0, 0], [1, 1], [0, 0]]] }).ok, false);
  assert.equal(G.checkGeometry({ type: 'Point', coordinates: [200, 10] }).ok, false);
  assert.equal(G.checkGeometry({ type: 'Point', coordinates: [NaN, 10] }).ok, false);
  assert.equal(G.checkGeometry({ type: 'GeometryCollection', geometries: [] }).ok, false);
  assert.equal(G.checkGeometry({ type: 'LineString', coordinates: [[0, 0], [0, 0]] }).ok, false);
  assert.equal(G.checkGeometry({ type: 'Polygon', coordinates: [[[-100, 35], [-98, 35], [-98, 37], [-100, 35]]] }).ok, true);
});
test('point in polygon respects holes', () => {
  const poly = [[[[0, 0], [10, 0], [10, 10], [0, 10]], [[4, 4], [6, 4], [6, 6], [4, 6]]]];
  assert.equal(G.inPolygon([1, 1], poly), true);
  assert.equal(G.inPolygon([5, 5], poly), false);
});

// ---------- categories
test('presets have no errors', () => {
  for (const k of ['severe', 'probability', 'snow', 'ice', 'rain', 'flood', 'temps', 'timing', 'ptype']) {
    const r = checkCategories(presetCategories(k));
    assert.deepEqual(r.errors, [], k);
  }
});
test('probability validation: 0-100, low below high', () => {
  const r = checkCategories([{ id: 'a', label: 'Bad', min: 30, max: 120, units: '%', color: '#ff0000' }, { id: 'b', label: 'Upside down', min: 20, max: 10, units: '%', color: '#ff0000' }]);
  assert.equal(r.errors.length, 2);
});
test('overlapping ranges warn, duplicate labels error', () => {
  const r = checkCategories([
    { id: 'a', label: '1-3', min: 1, max: 3, units: 'in', color: '#ff0000' },
    { id: 'b', label: '2-4', min: 2, max: 4, units: 'in', color: '#00ff00' },
    { id: 'c', label: '1-3', min: 5, max: 6, units: 'in', color: '#0000ff' },
  ]);
  assert.ok(r.warnings.some((w) => w.includes('overlaps')));
  assert.ok(r.errors.some((w) => w.includes('same label')));
});
test('range text', () => {
  assert.equal(rangeText({ min: 1, max: 3, units: 'in' }), '1-3 in');
  assert.equal(rangeText({ min: 30, max: null, units: '%' }), '30% or more');
  assert.equal(rangeText({ min: 900, max: 1080, units: 'time' }), '3 PM-6 PM');
  assert.equal(clock(0), 'midnight');
  assert.equal(clock(570), '9:30 AM');
});

// ---------- times
test('wall clock <-> instant in a time zone, across DST', () => {
  const winter = wallToDate('2026-12-01T18:00', 'America/Chicago');
  assert.equal(winter.toISOString(), '2026-12-02T00:00:00.000Z');
  const summer = wallToDate('2026-07-01T18:00', 'America/Chicago');
  assert.equal(summer.toISOString(), '2026-07-01T23:00:00.000Z');
  assert.equal(dateToWall(summer, 'America/Chicago'), '2026-07-01T18:00');
  assert.equal(zoneAbbr(winter, 'America/Chicago'), 'CST');
  assert.equal(zoneAbbr(summer, 'America/New_York'), 'EDT');
  assert.equal(wallToDate('2026-12-01T18:00', 'UTC').toISOString(), '2026-12-01T18:00:00.000Z');
});
test('formatted times carry the zone', () => {
  assert.match(formatWall('2026-12-01T18:00', 'America/Chicago'), /Tue, Dec 1, 6 PM CST/);
  assert.match(validText({ validFrom: '2026-12-02T06:00', validTo: '2026-12-03T06:00', tz: 'America/Denver' }), /^Valid Wed, Dec 2, 6 AM to Thu, Dec 3, 6 AM MST$/);
});
// (Changed 2026-12-08, owner: times are optional. Unset times save; set times must still be real.)
test('times are optional; times that are set must run forward', () => {
  const now = new Date('2026-12-01T12:00:00Z');
  assert.deepEqual(checkTimes({ issued: '', validFrom: '', validTo: '', tz: 'America/Chicago' }, now).errors, []);
  assert.deepEqual(checkTimes({ issued: '', validFrom: '', validTo: '', tz: '' }, now).errors, [], 'no zone needed with no times');
  assert.ok(checkTimes({ issued: '2026-12-01T06:00', validFrom: '', validTo: '', tz: '' }, now).errors.some((e) => e.includes('time zone')));
  assert.ok(checkTimes({ issued: '2026-12-01T06:00', validFrom: '2026-12-02T06:00', validTo: '2026-12-01T06:00', tz: 'America/Chicago' }, now).errors.some((e) => e.includes('end after')));
  assert.deepEqual(checkTimes({ issued: '2026-12-01T06:00', validFrom: '2026-12-01T06:00', validTo: '2026-12-02T06:00', tz: 'America/Chicago' }, now).errors, []);
  assert.ok(checkTimes({ issued: '2026-11-01T06:00', validFrom: '2026-11-01T06:00', validTo: '2026-11-02T06:00', tz: 'America/Chicago' }, now).warnings.some((w) => w.includes('ended')));
});

// ST-116: a time the clocks skip is refused; a repeated time is one instant, the same in every output.
test('ST-116: the spring-forward gap is refused, not quietly moved', () => {
  const t = { issued: '2026-03-08T02:30', validFrom: '2026-03-08T02:30', validTo: '2026-03-08T14:30', tz: 'America/New_York' };
  assert.equal(wallKind('2026-03-08T02:30', 'America/New_York'), 'gap');
  assert.equal(wallToDate('2026-03-08T02:30', 'America/New_York'), null);
  assert.match(wallNote(t, 'issued').error, /2:30 AM doesn't exist on Sun, Mar 8 in Eastern time/);
  const c = checkTimes(t, new Date('2026-03-08T00:00:00Z'));
  assert.ok(c.errors.some((e) => /doesn't exist/.test(e)));
  assert.ok(!c.errors.some((e) => /^Set when/.test(e)), 'named as a skipped time, not as missing');
  assert.equal(issuedText(t), '', 'the image prints no time it would have to invent');
  const gj = toGeoJSON({ ...newForecast('fSnow'), times: t });
  assert.equal(gj.forecast.issued, null);
  // Either side of the gap is fine.
  assert.equal(wallKind('2026-03-08T01:59', 'America/New_York'), 'ok');
  assert.equal(wallKind('2026-03-08T03:00', 'America/New_York'), 'ok');
  // Arizona has no clock change.
  assert.equal(wallKind('2026-03-08T02:30', 'America/Phoenix'), 'ok');
});
test('ST-116: the fall-back repeat is the first occurrence unless the second is picked, everywhere', () => {
  const t = { issued: '2026-11-01T01:30', validFrom: '2026-11-01T01:30', validTo: '2026-11-01T12:30', tz: 'America/New_York' };
  assert.equal(wallKind(t.issued, t.tz), 'fold');
  assert.equal(timeOf(t, 'issued').toISOString(), '2026-11-01T05:30:00.000Z');
  assert.match(issuedText(t), /1:30 AM EDT/);
  assert.match(wallNote(t, 'issued').note, /first one \(EDT\)/);
  const first = toGeoJSON({ ...newForecast('fSnow'), times: t }).forecast;
  assert.equal(first.issued, '2026-11-01T01:30:00-04:00');
  assert.equal(first.issued_utc, '2026-11-01T05:30:00.000Z');
  const t2 = { ...t, later: { issued: true, validFrom: true } };
  assert.equal(timeOf(t2, 'issued').toISOString(), '2026-11-01T06:30:00.000Z');
  assert.match(issuedText(t2), /1:30 AM EST/);
  assert.match(wallNote(t2, 'issued').note, /second one \(EST\)/);
  const second = toGeoJSON({ ...newForecast('fSnow'), times: t2 }).forecast;
  assert.equal(second.issued, '2026-11-01T01:30:00-05:00');
  assert.equal(second.valid_from_utc, '2026-11-01T06:30:00.000Z');
  // The image and the file name the same instant.
  assert.equal(new Date(second.issued).toISOString(), timeOf(t2, 'issued').toISOString());
  // Counting hours from a picked occurrence: 12 real hours.
  const to = setTime(t2, 'validTo', new Date(timeOf(t2, 'validFrom').getTime() + 12 * 3600e3));
  assert.equal(to.validTo, '2026-11-01T13:30');
  // An instant in the repeated hour records which occurrence it was.
  assert.deepEqual(setTime(t, 'issued', new Date('2026-11-01T06:30:00Z')), { issued: '2026-11-01T01:30', later: { issued: true } });
  assert.deepEqual(setTime(t, 'issued', new Date('2026-11-01T05:30:00Z')).later, { issued: false });
  // Ordinary times are unaffected and carry their offset in files.
  assert.equal(isoTime({ issued: '2026-12-01T06:00', tz: 'America/Chicago' }, 'issued'), '2026-12-01T06:00:00-06:00');
  assert.equal(isoTime({ issued: '2026-12-01T06:00', tz: 'UTC' }, 'issued'), '2026-12-01T06:00:00+00:00');
});

// ---------- integrity
test('official product names and agency issuance are refused', () => {
  assert.ok(wordingProblem('Tornado Warning for Oklahoma County'));
  assert.ok(wordingProblem('winter storm watch'));
  assert.ok(wordingProblem('PARTICULARLY DANGEROUS SITUATION'));
  assert.ok(wordingProblem('Issued by the National Weather Service'));
  assert.ok(wordingProblem('SPC Day 1 Outlook', true));
  assert.ok(wordingProblem('Official snow forecast', true));
  assert.equal(wordingProblem('Tornado threat', true), null);
  assert.equal(wordingProblem('Heavy snow likely', true), null);
  assert.equal(wordingProblem('SPC has a 5% here', false), null); // commentary in a map label
});
// (Changed 2026-12-08, owner: "no blocks to saving". Nothing stops a save; what would come out
// wrong is said (warnings); your wording is yours.)
test('nothing stops a forecast saving; what would come out wrong is said', () => {
  const doc = newForecast('fSnow');
  const p = publishProblems({ ...doc, times: { issued: '', validFrom: '', validTo: '', tz: 'America/Chicago' }, creator: { mode: 'byline', name: '' } }, { now: new Date('2026-12-01T12:00:00Z') });
  assert.deepEqual(p.errors, []);
  const ok = {
    ...doc,
    times: { issued: '2026-12-01T06:00', validFrom: '2026-12-01T06:00', validTo: '2026-12-02T06:00', tz: 'America/Chicago' },
    features: [newFeature('zone', { type: 'Polygon', coordinates: [[[-100, 35], [-98, 35], [-98, 37], [-100, 35]]] }, { category: doc.categories[1].id })],
  };
  assert.deepEqual(publishProblems(ok, { now: new Date('2026-12-01T12:00:00Z') }).errors, []);
  const hidden = { ...ok, legend: { ...ok.legend, hidden: [doc.categories[1].id] } };
  assert.deepEqual(publishProblems(hidden, { now: new Date('2026-12-01T12:00:00Z') }).errors, []);
  assert.deepEqual(publishProblems({ ...ok, legend: { ...ok.legend, show: false } }, { now: new Date('2026-12-01T12:00:00Z') }).errors, []);
  const orphan = { ...ok, features: [newFeature('zone', ok.features[0].geometry, { category: 'nope' })] };
  const po = publishProblems(orphan, { now: new Date('2026-12-01T12:00:00Z') });
  assert.deepEqual(po.errors, []);
  assert.ok(po.warnings.some((e) => e.includes("isn't in this forecast")));
  const fake = { ...ok, title: 'Blizzard Warning' };
  const pf = publishProblems(fake, { now: new Date('2026-12-01T12:00:00Z') });
  assert.deepEqual(pf.errors, []);
  assert.ok(!pf.warnings.some((e) => e.includes('official')), 'wording is not remarked on');
});
test('designation is always there', () => {
  assert.equal(designation({ creator: { mode: 'independent' } }).main, 'Independent forecast');
  assert.equal(designation({ creator: { mode: 'byline', name: 'Plains Wx' } }).main, 'Forecast by Plains Wx');
  assert.equal(designation({ creator: { mode: 'byline', name: '' } }).main, 'Independent forecast');
});

// ---------- the document
test('every template makes a valid document with no drawing', () => {
  for (const t of FORECAST_TEMPLATES) {
    const d = newForecast(t.id);
    assert.equal(d.features.length, 0, t.id);
    assert.deepEqual(checkCategories(d.categories).errors, [], t.id);
    assert.equal(d.times.issued, '', t.id);
  }
});
test('migration repairs old or damaged documents', () => {
  const d = migrateForecast({ kind: 'nope', features: [{ type: 'Feature', geometry: null, properties: {} }, { type: 'Feature', geometry: { type: 'Point', coordinates: [-97, 35] }, properties: { role: 'point' } }], view: { w: 5, e: 1, s: 0, n: 1 } });
  assert.equal(d.kind, 'fBlank');
  assert.equal(d.features.length, 1);
  assert.ok(d.features[0].id);
  assert.equal(d.view.w, -125);
  assert.ok(d.legend && d.map && d.times);
});
test('a new forecast period never keeps the old issue time; templates keep no drawing', () => {
  const d = { ...newForecast('fRain'), times: { issued: '2026-11-01T06:00', validFrom: '2026-11-01T06:00', validTo: '2026-11-02T06:00', tz: 'America/Denver' }, features: [newFeature('point', { type: 'Point', coordinates: [-97, 35] })] };
  const next = forNewPeriod(d);
  assert.equal(next.times.issued, '');
  assert.equal(next.times.validFrom, '');
  assert.equal(next.times.tz, 'America/Denver');
  assert.equal(next.features.length, 1);
  assert.equal(next.basedOn.issued, '2026-11-01T06:00');
  const tpl = asTemplate(d, 'My rain');
  assert.equal(tpl.doc.features.length, 0);
  assert.equal(tpl.doc.times.issued, '');
});

// ---------- GeoJSON
test('GeoJSON export: independent, times, categories; circles and smooth shapes as drawn', () => {
  const d = newForecast('fSnow');
  d.times = { issued: '2026-12-01T06:00', validFrom: '2026-12-01T06:00', validTo: '2026-12-02T06:00', tz: 'America/Chicago' };
  d.features = [
    newFeature('zone', { type: 'Polygon', coordinates: [[[-100, 35], [-98, 35], [-98, 37], [-100, 37], [-100, 35]]] }, { category: d.categories[2].id, smooth: true }),
    newFeature('circle', { type: 'Point', coordinates: [-97, 38] }, { radius: 50000 }),
    newFeature('line', { type: 'LineString', coordinates: [[-100, 40], [-95, 41]] }, { front: 'cold', flip: true }),
    newFeature('text', { type: 'Point', coordinates: [-96, 36] }, { text: 'Heavy snow', size: 44 }),
    newFeature('zone', { type: 'Polygon', coordinates: [[[-90, 30], [-89, 30], [-89, 31], [-90, 30]]] }, { hidden: true }),
  ];
  const gj = toGeoJSON(d);
  assert.equal(gj.type, 'FeatureCollection');
  assert.equal(gj.forecast.independent, true);
  assert.equal(gj.forecast.valid_to, '2026-12-02T06:00:00-06:00');
  assert.equal(gj.forecast.valid_to_utc, '2026-12-02T12:00:00.000Z');
  assert.equal(gj.features.length, 4, 'hidden features are left out');
  assert.equal(gj.features[0].properties.category, '3-6"');
  assert.ok(gj.features[0].geometry.coordinates[0].length > 20, 'the smooth curve, not its control points');
  assert.equal(gj.features[1].geometry.type, 'Polygon');
  assert.equal(gj.features[1].properties.radius_m, 50000);
  for (const f of gj.features) assert.ok(G.checkGeometry(f.geometry).ok, f.properties.role);
});
test('GeoJSON round trip keeps shapes, roles, categories and labels', () => {
  const d = newForecast('fSnow');
  d.features = [
    newFeature('zone', { type: 'Polygon', coordinates: [[[-100, 35], [-98, 35], [-98, 37], [-100, 37], [-100, 35]]] }, { category: d.categories[2].id }),
    newFeature('circle', { type: 'Point', coordinates: [-97, 38] }, { radius: 50000 }),
    newFeature('line', { type: 'LineString', coordinates: [[-100, 40], [-95, 41]] }, { front: 'warm' }),
    newFeature('point', { type: 'Point', coordinates: [-94, 39] }, { symbol: 'L', value: '996' }),
  ];
  const back = fromGeoJSON(JSON.stringify(toGeoJSON(d)), newForecast('fSnow'));
  assert.equal(back.skipped, 0);
  assert.deepEqual(back.features.map((f) => f.properties.role), ['zone', 'circle', 'line', 'point']);
  assert.equal(back.features[1].properties.radius, 50000);
  assert.equal(back.features[2].properties.front, 'warm');
  assert.equal(back.features[3].properties.value, '996');
  assert.equal(back.categories.length, 0, 'matched to the existing "3-6" category');
  const target = newForecast('fSnow');
  const again = fromGeoJSON(JSON.stringify(toGeoJSON(d)), target);
  assert.equal(target.categories.find((c) => c.id === again.features[0].properties.category)?.label, '3-6"');
  const ring = back.features[0].geometry.coordinates[0];
  assert.deepEqual(ring.slice(0, 1).concat(ring.slice(-1)), [ring[0], ring[0]]);
});
test('GeoJSON import: plain files work, bad input is refused or skipped, times are not imported', () => {
  const blank = newForecast('fBlank');
  const plain = fromGeoJSON(JSON.stringify({ type: 'Polygon', coordinates: [[[-100, 35], [-98, 35], [-98, 37], [-100, 35]]] }), blank);
  assert.equal(plain.features[0].properties.role, 'zone');
  assert.throws(() => fromGeoJSON('not json', blank));
  assert.throws(() => fromGeoJSON('{"type":"Topology"}', blank));
  const mixed = fromGeoJSON(
    JSON.stringify({
      type: 'FeatureCollection',
      forecast: { issued: '2020-01-01T00:00', categories: [{ label: 'Heavy', color: '#ff0000' }] },
      features: [
        { type: 'Feature', geometry: { type: 'Point', coordinates: [500, 10] }, properties: {} },
        { type: 'Feature', geometry: { type: 'GeometryCollection', geometries: [] }, properties: {} },
        { type: 'Feature', geometry: { type: 'Polygon', coordinates: [[[-100, 35], [-98, 37], [-98, 35], [-100, 37], [-100, 35]]] }, properties: { category: 'Heavy', fill: 'javascript:alert(1)', text: '<script>' } },
        { type: 'Feature', geometry: { type: 'Point', coordinates: [-97, 36] }, properties: { text: 'x'.repeat(500) } },
      ],
    }),
    blank
  );
  assert.equal(mixed.skipped, 2);
  assert.equal(mixed.features.length, 2);
  assert.equal(mixed.features[0].geometry.type, 'MultiPolygon', 'a crossing outline is split');
  assert.equal(mixed.features[0].properties.fill, undefined, 'only real colors are kept');
  assert.equal(mixed.categories[0].label, 'Heavy');
  assert.equal(mixed.features[1].properties.text.length, 120);
  assert.ok(!('times' in mixed) && !JSON.stringify(mixed).includes('2020-01-01'));
});

test('ST-007: an area with a category not in this forecast says so plainly; No category is fine', () => {
  const doc = newForecast('fBlank');
  const poly = { type: 'Polygon', coordinates: [[[-98, 35], [-97, 35], [-97, 36], [-98, 35]]] };
  const none = { ...doc, features: [newFeature('zone', poly, { category: null })] };
  assert.ok(!publishProblems(none).warnings.some((e) => /category/i.test(e)), 'No category exports');
  const stale = { ...doc, features: [newFeature('zone', poly, { category: 'from-another-forecast' })] };
  assert.deepEqual(publishProblems(stale).errors, [], 'said, not blocked (2026-12-08)');
  const e = publishProblems(stale).warnings.find((x) => /category/i.test(x));
  assert.ok(e && /isn't in this forecast/.test(e) && /No category/.test(e), e);
});

// ---------- places in each area (bound lists for legends and map labels)
const square = (w, s, e, n) => ({ type: 'Polygon', coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] });
// [name, st, lon, lat, population], largest first (as public/data/cities.json)
const CITIES = [['Big', 'OK', -97.5, 35.5, 900000], ['Mid', 'OK', -96.5, 35.5, 400000], ['Edge', 'KS', -95.5, 37.5, 300000], ['Mid', 'KS', -96.4, 35.6, 200000], ['Small', 'OK', -97.2, 35.2, 50000], ['Far', 'TX', -90, 30, 40000]];
const twoLevels = () => {
  const doc = newForecast('fSevere');
  const [lo, hi] = [doc.categories[0], doc.categories[doc.categories.length - 1]];
  return { doc: { ...doc, features: [newFeature('zone', square(-99, 34, -94, 38), { category: lo.id }), newFeature('zone', square(-98, 35, -97, 36), { category: hi.id })] }, lo, hi };
};
test('places: each place counts once, in the area drawn on top there (the higher category)', () => {
  const { doc, lo, hi } = twoLevels();
  const m = placesByCategory(doc, CITIES, { n: 5 });
  assert.deepEqual(m.get(hi.id).map(placeLabel), ['Big, OK', 'Small, OK']);
  assert.deepEqual(m.get(lo.id).map(placeLabel), ['Mid, OK', 'Edge, KS'], 'largest first; "Mid" once; Far is outside');
});
test('places: at most n a category; an empty or missing forecast lists none; unused categories are []', () => {
  const { doc, lo, hi } = twoLevels();
  assert.equal(placesByCategory(doc, CITIES, { n: 1 }).get(lo.id).length, 1);
  assert.equal(placesByCategory(doc, CITIES, { n: 0 }).get(hi.id).length, 0);
  const blank = newForecast('fSevere');
  for (const v of placesByCategory(blank, CITIES).values()) assert.deepEqual(v, []);
  assert.equal(placesByCategory(null, CITIES).size, 0);
  assert.deepEqual(placesByCategory(doc, null).get(lo.id), []);
  const mid = doc.categories.find((c) => c.id !== lo.id && c.id !== hi.id);
  assert.deepEqual(placesByCategory(doc, CITIES).get(mid.id), []);
});
test('places: hidden areas and areas with no category list nothing; a hole leaves its places out', () => {
  const { doc, lo, hi } = twoLevels();
  const hidden = { ...doc, features: doc.features.map((f) => (f.properties.category === hi.id ? { ...f, properties: { ...f.properties, hidden: true } } : f)) };
  assert.deepEqual(placesByCategory(hidden, CITIES, { n: 5 }).get(lo.id).map(placeLabel), ['Big, OK', 'Mid, OK', 'Edge, KS', 'Small, OK']);
  const none = { ...doc, features: [newFeature('zone', square(-99, 34, -94, 38), { category: null })] };
  for (const v of placesByCategory(none, CITIES).values()) assert.deepEqual(v, []);
  // A hole (wound the other way) around Big.
  const holed = { type: 'Polygon', coordinates: [square(-99, 34, -94, 38).coordinates[0], [[-97.8, 35.3], [-97.8, 35.7], [-97.2, 35.7], [-97.2, 35.3], [-97.8, 35.3]]] };
  const h = { ...doc, features: [newFeature('zone', holed, { category: lo.id })] };
  assert.ok(!placesByCategory(h, CITIES, { n: 9 }).get(lo.id).some((p) => p.name === 'Big'));
});
test('places: a smoothed area counts places by its drawn (smoothed) outline; circles by their radius', () => {
  const doc = newForecast('fSevere');
  const c0 = doc.categories[0];
  // A diamond: smoothed, it bulges past its straight edges; a place just outside an edge midpoint falls in.
  const diamond = { type: 'Polygon', coordinates: [[[-98, 35], [-97, 36], [-96, 35], [-97, 34], [-98, 35]]] };
  const near = [['Bulge', 'OK', -97.55, 35.55, 1]];
  const straight = { ...doc, features: [newFeature('zone', diamond, { category: c0.id })] };
  const smooth = { ...doc, features: [newFeature('zone', diamond, { category: c0.id, smooth: true })] };
  assert.equal(placesByCategory(straight, near).get(c0.id).length, 0);
  assert.equal(placesByCategory(smooth, near).get(c0.id).length, 1);
  const circle = { ...doc, features: [newFeature('circle', { type: 'Point', coordinates: [-97, 35] }, { category: c0.id, radius: 50000 })] };
  const two = [['In', 'OK', -97, 35.3, 2], ['Out', 'OK', -97, 35.6, 1]]; // 33 km and 67 km north
  assert.deepEqual(placesByCategory(circle, two).get(c0.id).map((p) => p.name), ['In']);
});
test('places: the site place list is largest first (the ranking the lists rely on)', () => {
  const list = JSON.parse(readFileSync(new URL('../public/data/cities.json', import.meta.url), 'utf8'));
  for (let i = 1; i < list.length; i++) assert.ok(list[i - 1][4] >= list[i][4], `${list[i - 1][0]} before ${list[i][0]}`);
});

// ---------- SPC outlook text, for "Insert official text" (src/studio/spcText.js). Fixtures are
// SPC's own Day 1 outlooks from IEM's archive: a quiet day (Dec 8 2026) and a Moderate Risk
// (Apr 27 2024, 2000Z).
const atests = [];
const atest = (name, fn) => atests.push([name, fn]);
test('SPC outlook text: headline, summary, issuance and valid period, as SPC wrote them', () => {
  const q = parseOutlookText(readFileSync('scripts/fixtures/spc-swody1-quiet.txt', 'utf8'));
  assert.deepEqual(q, { day: 1, issued: '0653 AM CST Tue Dec 08 2026', valid: '081300Z - 091200Z', headline: 'NO SEVERE THUNDERSTORM AREAS FORECAST', summary: 'No severe threat is expected across the U.S. today and tonight.' });
  const m = parseOutlookText(readFileSync('scripts/fixtures/spc-swody1-moderate.txt', 'utf8'));
  assert.equal(m.headline, 'THERE IS A MODERATE RISK OF SEVERE THUNDERSTORMS OVER PARTS OF THE SOUTHERN AND CENTRAL PLAINS', 'a headline over two lines, whole');
  assert.match(m.summary, /^Severe thunderstorms are likely today and tonight .* all possible\.$/);
  assert.equal(m.issued, '0300 PM CDT Sat Apr 27 2024');
  assert.equal(quoteWords(quoteOf(m)), 'NOAA/NWS Storm Prediction Center Day 1 Convective Outlook, issued 0300 PM CDT Sat Apr 27 2024');
  assert.equal(parseOutlookText('<html>Service unavailable</html>'), null, 'not an outlook: nothing made up');
});
atest('SPC outlook text: a failed answer is said and never cached; a good one is kept 10 minutes', async () => {
  clearOutlookTextCache();
  const body = readFileSync('scripts/fixtures/spc-swody1-quiet.txt', 'utf8');
  let calls = 0;
  let t = 0;
  const now = () => t;
  const bad = async () => (calls++, { ok: false, status: 503, text: async () => '' });
  const good = async () => (calls++, { ok: true, status: 200, text: async () => body });
  await assert.rejects(fetchOutlookText(1, { fetchFn: bad, now }), /isn't available right now/);
  assert.equal((await fetchOutlookText(1, { fetchFn: good, now })).summary, 'No severe threat is expected across the U.S. today and tonight.', 'the failure was not kept');
  await fetchOutlookText(1, { fetchFn: good, now });
  assert.equal(calls, 2, 'the second ask was the cache');
  t = 11 * 60e3;
  await fetchOutlookText(1, { fetchFn: good, now });
  assert.equal(calls, 3, 'asked again after 10 minutes');
  await assert.rejects(fetchOutlookText(2, { fetchFn: async () => ({ ok: true, status: 200, text: async () => 'garbage' }), now }), /couldn't be read/);
  await assert.rejects(fetchOutlookText(4, { fetchFn: good, now }), /days 1 to 3/);
});
for (const [name, fn] of atests) {
  try {
    await fn();
    passed++;
  } catch (err) {
    failures.push(`${name}: ${err.message}`);
  }
}

console.log(`${passed} passed, ${failures.length} failed`);
for (const f of failures) console.log(`  FAIL ${f}`);
process.exit(failures.length ? 1 : 0);
