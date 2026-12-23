// Sparse grid frames and the ".wsgrid" container used by Animation Corner's
// archives (lightning density bins, derived MESH hail days).
//
// A frame is the set of non-empty cells of one time bin: parallel sorted
// arrays of cell indexes (Uint32) and values (Uint32 counts, or quantized
// values for other products). On disk a frame is LEB128 varints:
//   n, then n x (cellIndex delta from previous, value)
// Most weather is spatially clustered, so deltas are small and a frame costs
// about 2-3 bytes per non-empty cell before gzip.
//
// Container (little-endian), uncompressed form; files are stored gzipped:
//   0  'WSGR'            magic
//   4  u8  version (1)
//   5  u8  reserved
//   6  u16 reserved
//   8  u32 header JSON byte length H
//  12  header JSON (utf-8)   — product, grid id, units, bins, coverage, provenance
//  12+H  frames, back to back; header.frames[i] = [byteOffset, byteLength, n]
//        relative to the start of the frame section
//
// Pure module: no DOM, no Node APIs.

export const MAGIC = 'WSGR';
export const CONTAINER_VERSION = 1;

export class SparseFrame {
  constructor(idx = new Uint32Array(0), val = new Uint32Array(0)) {
    this.idx = idx;
    this.val = val;
  }
  get size() {
    return this.idx.length;
  }
  total() {
    let s = 0;
    for (let i = 0; i < this.val.length; i++) s += this.val[i];
    return s;
  }
}

// Build a frame from a Map(cell -> value) or any iterable of [cell, value].
export function frameFromEntries(entries) {
  const arr = Array.from(entries).filter(([, v]) => v > 0);
  arr.sort((a, b) => a[0] - b[0]);
  const idx = new Uint32Array(arr.length), val = new Uint32Array(arr.length);
  for (let i = 0; i < arr.length; i++) {
    idx[i] = arr[i][0];
    val[i] = arr[i][1];
  }
  return new SparseFrame(idx, val);
}

// Element-wise sum of frames (counts). Used to build daily frames from bins.
export function sumFrames(frames) {
  const m = new Map();
  for (const f of frames) for (let i = 0; i < f.idx.length; i++) m.set(f.idx[i], (m.get(f.idx[i]) || 0) + f.val[i]);
  return frameFromEntries(m);
}

// Element-wise maximum (e.g. maximum estimated hail size).
export function maxFrames(frames) {
  const m = new Map();
  for (const f of frames) for (let i = 0; i < f.idx.length; i++) {
    const v = f.val[i];
    if (v > (m.get(f.idx[i]) || 0)) m.set(f.idx[i], v);
  }
  return frameFromEntries(m);
}

// ── varints ────────────────────────────────────────────────────────────────

class Writer {
  constructor(cap = 1 << 16) {
    this.buf = new Uint8Array(cap);
    this.n = 0;
  }
  ensure(k) {
    if (this.n + k <= this.buf.length) return;
    let cap = this.buf.length * 2;
    while (cap < this.n + k) cap *= 2;
    const b = new Uint8Array(cap);
    b.set(this.buf.subarray(0, this.n));
    this.buf = b;
  }
  varint(v) {
    this.ensure(5);
    while (v >= 0x80) {
      this.buf[this.n++] = (v & 0x7f) | 0x80;
      v >>>= 7;
    }
    this.buf[this.n++] = v;
  }
  bytes() {
    return this.buf.subarray(0, this.n);
  }
}

function readVarint(b, st) {
  let v = 0, shift = 0, x;
  do {
    if (st.p >= b.length) throw new Error('Truncated grid frame.');
    x = b[st.p++];
    v += (x & 0x7f) * 2 ** shift;
    shift += 7;
  } while (x & 0x80 && shift < 35);
  return v;
}

export function encodeFrame(frame, w = new Writer()) {
  const start = w.n;
  w.varint(frame.idx.length);
  let prev = 0;
  for (let i = 0; i < frame.idx.length; i++) {
    const c = frame.idx[i];
    if (i && c <= prev) throw new Error('Frame cells must be strictly increasing.');
    w.varint(i ? c - prev : c);
    w.varint(frame.val[i]);
    prev = c;
  }
  return [start, w.n - start];
}

export function decodeFrame(bytes, maxCells = Infinity) {
  const st = { p: 0 };
  const n = readVarint(bytes, st);
  if (n > maxCells) throw new Error(`Grid frame has ${n} cells; the grid has ${maxCells}.`);
  const idx = new Uint32Array(n), val = new Uint32Array(n);
  let c = 0;
  for (let i = 0; i < n; i++) {
    c = i ? c + readVarint(bytes, st) : readVarint(bytes, st);
    if (c >= maxCells) throw new Error('Grid frame cell index is outside the grid.');
    idx[i] = c;
    val[i] = readVarint(bytes, st);
  }
  return new SparseFrame(idx, val);
}

// ── container ──────────────────────────────────────────────────────────────

const enc = new TextEncoder();
const dec = new TextDecoder();

// header: plain object (frames field is filled in here). frames: SparseFrame[].
export function packGrid(header, frames) {
  const w = new Writer(1 << 20);
  const index = frames.map((f) => [...encodeFrame(f, w), f.size]);
  const json = enc.encode(JSON.stringify({ ...header, frames: index }));
  const body = w.bytes();
  const out = new Uint8Array(12 + json.length + body.length);
  out.set(enc.encode(MAGIC), 0);
  const dv = new DataView(out.buffer);
  dv.setUint8(4, CONTAINER_VERSION);
  dv.setUint32(8, json.length, true);
  out.set(json, 12);
  out.set(body, 12 + json.length);
  return out;
}

// Reads the header only (cheap); frames decode lazily via frameAt(i).
export function openGrid(bytes, { maxHeaderBytes = 4 << 20 } = {}) {
  if (bytes.length < 12 || dec.decode(bytes.subarray(0, 4)) !== MAGIC) throw new Error('Not a Weather Spectrum grid file.');
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const version = dv.getUint8(4);
  if (version !== CONTAINER_VERSION) throw new Error(`Unsupported grid file version ${version}.`);
  const hl = dv.getUint32(8, true);
  if (hl > maxHeaderBytes || 12 + hl > bytes.length) throw new Error('Grid file header is damaged.');
  const header = JSON.parse(dec.decode(bytes.subarray(12, 12 + hl)));
  const body = bytes.subarray(12 + hl);
  const cells = header.grid?.cols * header.grid?.rows || Infinity;
  return {
    header,
    count: header.frames?.length || 0,
    frameAt(i) {
      const fr = header.frames[i];
      if (!fr) throw new RangeError(`No frame ${i}.`);
      const [off, len] = fr;
      if (off + len > body.length) throw new Error('Grid file is truncated.');
      return decodeFrame(body.subarray(off, off + len), cells);
    },
  };
}
