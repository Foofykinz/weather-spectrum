// The scientific regression corpus (docs/regression-corpus.md): real NOAA radar files read by our
// decoders and checked against an independent reader, MetPy (Unidata), whose output is kept in
// scripts/corpus/*-metpy.json. Run: node scripts/test-corpus.mjs [--net]
//
// Level III: nine files in scripts/corpus/level3 (always run): the header, every data level
// (byte for byte), and the value of every level the file uses, against MetPy; and our highest
// value against the product header's own maximum.
// Level II: two volumes listed in scripts/corpus/level2.json, too large for the repository. Run
// when they are in scripts/corpus/.cache; --net downloads them first (checked by SHA-256).
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decodeLevel3 } from '../src/radar/level3/decode.js';
import { makeScaler } from '../src/radar/level3/scaling.js';
import { indexVolume, sweepMoment } from '../src/radar/level2/decode.js';
import { fetchBuffered } from '../src/utils/fetchTimeout.js';

const DIR = 'scripts/corpus';
const CACHE = process.env.CORPUS_CACHE || `${DIR}/.cache`; // (CI keeps its own)
const NET = process.argv.includes('--net');
const sha256 = (b) => createHash('sha256').update(b).digest('hex');
const arrayBufferOf = (b) => b.buffer.slice(b.byteOffset, b.byteOffset + b.length);

let passed = 0;
const failures = [];
const skipped = [];
const tests = [];
const test = (name, fn) => tests.push([name, fn]);

// ---- Level III
const ref3 = JSON.parse(readFileSync(`${DIR}/level3-metpy.json`, 'utf8'));
const files3 = readdirSync(`${DIR}/level3`).sort();
test('level III: every corpus file has a MetPy reference, and every reference a file', () => {
  assert.deepEqual(files3, Object.keys(ref3).sort());
});

// The product header's maximum, in our decoder's units: velocity headers are in knots, echo
// tops in feet, digital VIL gives its highest data level; reflectivity is whole dBZ.
const KT = 1.943844;
const headerMaxAgrees = {
  94: (ours, h) => Math.abs(ours - h) <= 0.5,
  153: (ours, h) => Math.abs(ours - h) <= 0.5,
  99: (ours, h) => Math.abs(ours * KT - h) <= 1,
  154: (ours, h) => Math.abs(ours * KT - h) <= 1,
  159: (ours, h) => Math.abs(ours - h) <= 0.05,
  161: (ours, h) => Math.abs(ours - h) <= 0.001,
  163: (ours, h) => Math.abs(ours - h) <= 0.05,
  135: (ours, h) => Math.abs(ours * 1000 - h) <= 1000,
};

for (const name of files3) {
  test(`level III ${name}: header, data and scaling as MetPy reads them`, () => {
    const r = ref3[name];
    const m = decodeLevel3(arrayBufferOf(readFileSync(`${DIR}/level3/${name}`)));
    assert.equal(m.product, r.product, 'product');
    assert.ok(Math.abs(m.lat - r.lat) < 1e-3 && Math.abs(m.lon - r.lon) < 1e-3, `location ${m.lat},${m.lon} vs ${r.lat},${r.lon}`);
    assert.equal(m.vcp, r.vcp, 'VCP');
    assert.equal(m.scanTime.toISOString(), r.scanTime, 'scan time');
    if (r.elevation != null && m.product !== 134 && m.product !== 135) assert.equal(m.elevation, r.elevation, 'elevation');
    assert.equal(m.nrad, r.nrad, 'radials');
    assert.equal(m.nbins, r.nbins, 'gates');
    assert.deepEqual([...m.starts.slice(0, 3)].map((x) => x.toFixed(1)), r.firstStarts.map((x) => x.toFixed(1)), 'first radial angles');
    assert.equal(sha256(m.data), r.dataSha256, 'data levels differ from MetPy');
    const s = makeScaler(m);
    const used = [...new Set(m.data)].sort((a, b) => a - b);
    const off = used.filter((lv) => {
      const a = s.value(lv);
      const c = r.table[lv];
      return a == null ? c != null : c == null || Math.abs(a - c) > Math.max(1e-3, Math.abs(c) * 1e-4);
    });
    assert.deepEqual(off, [], `levels scaled differently from MetPy: ${off.slice(0, 5).map((lv) => `${lv}: ${s.value(lv)} vs ${r.table[lv]}`).join(', ')}`);
    let max = -Infinity;
    let top = 0;
    for (const lv of m.data) {
      const v = s.value(lv);
      if (v != null && v > max) [max, top] = [v, lv];
    }
    const agrees = headerMaxAgrees[m.product];
    if (agrees) assert.ok(agrees(max, r.headerMax), `highest value ${max} vs the header's ${r.headerMax}`);
    else assert.equal(top, r.headerMax, `highest data level ${top} vs the header's ${r.headerMax}`); // 134 digital VIL
  });
}

test('level III: 8-bit ZDR says its end levels are that value or beyond; other products have no limit', () => {
  const zdr = makeScaler(decodeLevel3(arrayBufferOf(readFileSync(`${DIR}/level3/DGX_N0X_2026_12_06_13_18_22`))));
  assert.equal(zdr.value(255), 7.9375);
  assert.equal(zdr.limit(255), 'at-or-above');
  assert.equal(zdr.value(2), -7.875);
  assert.equal(zdr.limit(2), 'at-or-below');
  assert.equal(zdr.limit(128), null);
  const ref = makeScaler(decodeLevel3(arrayBufferOf(readFileSync(`${DIR}/level3/DGX_N0B_2026_12_06_13_18_22`))));
  assert.equal(ref.limit(255), null);
});

// The same scan, two ways: the Level III reflectivity has the gates and peak of one Level II cut.
const DGX_N0B = { file: 'DGX_N0B_2026_12_06_13_18_22', volume: 'KDGX20261206_131822_V06' };

// ---- Level II
const manifest = JSON.parse(readFileSync(`${DIR}/level2.json`, 'utf8'));
const ref2 = JSON.parse(readFileSync(`${DIR}/level2-metpy.json`, 'utf8'));
test('level II: every manifest volume has a MetPy reference', () => {
  assert.deepEqual(manifest.volumes.map((v) => v.name).sort(), Object.keys(ref2).sort());
});

async function volumeBytes(v) {
  const path = `${CACHE}/${v.name}`;
  if (!existsSync(path)) {
    if (!NET) return null;
    mkdirSync(CACHE, { recursive: true });
    const res = await fetchBuffered(v.url, { timeout: 180000 });
    if (!res.ok) throw new Error(`${v.url} returned ${res.status}`);
    writeFileSync(path, new Uint8Array(await res.arrayBuffer()));
  }
  const b = readFileSync(path);
  assert.equal(b.length, v.bytes, `${v.name}: ${b.length} bytes, the manifest says ${v.bytes}`);
  assert.equal(sha256(b), v.sha256, `${v.name}: not the file the manifest lists (checksum)`);
  return b;
}

const MOMENT = { REF: 'REF', VEL: 'VEL', SW: 'SW ', ZDR: 'ZDR', RHO: 'RHO' };
const volumes = new Map(); // name -> decoded volume (for the Level III cross-check)
for (const v of manifest.volumes) {
  test(`level II ${v.name}: every sweep and moment as MetPy reads it`, async () => {
    const raw = await volumeBytes(v);
    if (!raw) return 'skip';
    const bytes = v.name.endsWith('.gz') ? gunzipSync(raw) : raw;
    const vol = indexVolume(arrayBufferOf(bytes), v.site || null);
    volumes.set(v.name, vol);
    const differ = [];
    let compared = 0;
    for (const s of ref2[v.name].sweeps) {
      for (const [mo, x] of Object.entries(s.moments)) {
        const m = sweepMoment(vol, s.elNum, MOMENT[mo]);
        const sc = makeScaler(m);
        let n = 0;
        let sum = 0;
        let lo = Infinity;
        let hi = -Infinity;
        for (const c of m.data) {
          const val = sc.value(c);
          if (val == null) continue;
          n++;
          sum += val;
          if (val < lo) lo = val;
          if (val > hi) hi = val;
        }
        // ZDR is kept as NOAA's Level III ZDR is: compared with MetPy's values re-coded the same way.
        const want = mo === 'ZDR' ? { ...x, ...x.as8bit } : x;
        const center = (m.firstBin + 0.5) * m.binKm;
        const same =
          n === x.n &&
          m.nrad === s.nrad &&
          m.nbins === x.gates &&
          Math.abs(center - x.firstKm) < 1e-3 &&
          Math.abs(m.binKm - x.widthKm) < 1e-6 &&
          Math.abs(lo - want.min) < 1e-3 &&
          Math.abs(hi - want.max) < 1e-3 &&
          Math.abs(sum / n - want.mean) < 1e-4;
        compared++;
        if (!same) differ.push(`elevation ${s.elNum} ${mo}: ours ${n} gates, ${lo} to ${hi}, mean ${(sum / n).toFixed(6)}; MetPy ${x.n}, ${want.min} to ${want.max}, mean ${want.mean}`);
      }
    }
    assert.ok(compared > 0, 'nothing compared');
    assert.deepEqual(differ, []);
  });
}

test('level III and level II: the N0B file has the gates and peak of its Level II cut', async () => {
  const vol = volumes.get(DGX_N0B.volume);
  if (!vol) return 'skip';
  const l3 = decodeLevel3(arrayBufferOf(readFileSync(`${DIR}/level3/${DGX_N0B.file}`)));
  const s3 = makeScaler(l3);
  const count = (data, s) => {
    let n = 0;
    let hi = -Infinity;
    for (const c of data) {
      const v = s.value(c);
      if (v != null) [n, hi] = [n + 1, Math.max(hi, v)];
    }
    return [n, hi];
  };
  const [n3, hi3] = count(l3.data, s3);
  const match = ref2[DGX_N0B.volume].sweeps.find((s) => s.moments.REF?.n === n3);
  assert.ok(match, `no Level II reflectivity cut with ${n3} gates`);
  const l2 = sweepMoment(vol, match.elNum, 'REF');
  assert.deepEqual(count(l2.data, makeScaler(l2)), [n3, hi3]);
});

for (const [name, fn] of tests) {
  try {
    if ((await fn()) === 'skip') skipped.push(name);
    else passed++;
  } catch (err) {
    failures.push(`${name}: ${err.message}`);
  }
}
if (skipped.length) console.log(`(${skipped.length} skipped: the Level II volumes aren't downloaded; node scripts/test-corpus.mjs --net)`);
console.log(`${passed} passed, ${failures.length} failed`);
for (const f of failures) console.log(`FAIL ${f}`);
process.exit(failures.length ? 1 : 0);
