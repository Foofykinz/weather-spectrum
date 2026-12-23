// Deterministic accumulation of sparse grid frames over time.
//
// frames: [{ t0, t1, idx: Uint32Array (window-local cells, ascending), val: Uint32Array }]
// sorted by t0, non-overlapping bins (the archive's bins, a day each, ...).
//
// A frame counts once the data clock reaches its END (t1): the state at a
// moment is "everything observed through the last complete bin". Partial bins
// never leak into counts, legends or statistics.
//
// Ops:
//   'sum'   — total per cell (lightning flashes)
//   'max'   — maximum per cell (largest estimated hail)
//   'count' — number of frames with value >= threshold per cell (hail days)
//
// stateAt(ms) is a pure function of ms. Internally: checkpoints every `every`
// frames (bounded by a memory budget) plus one working buffer that moves
// forward incrementally during playback. Integer arithmetic throughout, so the
// incremental and from-checkpoint paths give bit-identical grids (tested).

export function createAccumulator({ cells, frames, op = 'sum', threshold = 1, budgetBytes = 64 << 20 }) {
  if (!(cells > 0)) throw new Error('Accumulator needs a cell count.');
  const n = frames.length;
  const ends = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    ends[i] = frames[i].t1;
    if (i && frames[i].t0 < frames[i - 1].t0) throw new Error('Frames must be sorted by time.');
  }
  const bytes = cells * 4;
  const maxCk = Math.max(1, Math.floor(budgetBytes / 2 / bytes)); // half the budget for checkpoints
  const every = Math.max(8, Math.ceil(n / maxCk));
  const checkpoints = new Map(); // frame count k (frames [0, k) applied) -> Uint32Array
  const work = { k: 0, grid: new Uint32Array(cells) };

  function apply(grid, f) {
    const { idx, val } = f;
    if (op === 'sum') for (let i = 0; i < idx.length; i++) grid[idx[i]] += val[i];
    else if (op === 'max') for (let i = 0; i < idx.length; i++) {
      if (val[i] > grid[idx[i]]) grid[idx[i]] = val[i];
    }
    else for (let i = 0; i < idx.length; i++) if (val[i] >= threshold) grid[idx[i]] += 1;
  }

  // Number of frames complete at ms (t1 <= ms): binary search.
  function countAt(ms) {
    let lo = 0, hi = n;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (ends[mid] <= ms) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }

  function gridAt(k) {
    if (k === work.k) return work.grid;
    if (k > work.k && k - work.k <= every * 2) {
      for (let i = work.k; i < k; i++) {
        apply(work.grid, frames[i]);
        if ((i + 1) % every === 0 && !checkpoints.has(i + 1)) checkpoints.set(i + 1, work.grid.slice());
      }
      work.k = k;
      return work.grid;
    }
    // Jump: nearest checkpoint at or before k (building missing ones on the way).
    let base = Math.floor(k / every) * every;
    while (base > 0 && !checkpoints.has(base)) base -= every;
    const g = base > 0 ? checkpoints.get(base).slice() : new Uint32Array(cells);
    for (let i = base; i < k; i++) {
      apply(g, frames[i]);
      if ((i + 1) % every === 0 && !checkpoints.has(i + 1)) checkpoints.set(i + 1, g.slice());
    }
    work.k = k;
    work.grid = g;
    return g;
  }

  return {
    cells,
    op,
    frames,
    count: n,
    every,
    countAt,
    // { k, grid } — grid is shared: read it, never write it.
    stateAt(ms) {
      const k = countAt(ms);
      return { k, grid: gridAt(k) };
    },
    // Recent activity for the glow: weight 1 for the bin just completed, fading
    // linearly to 0 at `persistMs` old. Plus the bin in progress (fraction in),
    // which is cosmetic only: never counted. out: Float32Array(cells), reused.
    recentAt(ms, persistMs, out) {
      out.fill(0);
      const k = countAt(ms);
      let peak = 0;
      for (let i = k - 1; i >= 0; i--) {
        const age = ms - frames[i].t1;
        if (age >= persistMs) break;
        const w = 1 - age / persistMs;
        const { idx, val } = frames[i];
        for (let j = 0; j < idx.length; j++) {
          const v = (out[idx[j]] += val[j] * w);
          if (v > peak) peak = v;
        }
      }
      const cur = frames[k];
      if (cur && cur.t0 <= ms) {
        const f = Math.max(0, Math.min(1, (ms - cur.t0) / (cur.t1 - cur.t0)));
        const { idx, val } = cur;
        for (let j = 0; j < idx.length; j++) {
          const v = (out[idx[j]] += val[j] * f);
          if (v > peak) peak = v;
        }
      }
      return peak;
    },
    // Memory held (bytes): the working grid and checkpoints.
    bytes() {
      return bytes * (1 + checkpoints.size);
    },
    dispose() {
      checkpoints.clear();
      work.grid = new Uint32Array(0);
    },
  };
}

// Totals per frame (for counters and histograms): reconciles exactly with
// the grids because it sums the same values.
export function frameTotals(frames) {
  const out = new Float64Array(frames.length);
  for (let i = 0; i < frames.length; i++) {
    let s = 0;
    const v = frames[i].val;
    for (let j = 0; j < v.length; j++) s += v[j];
    out[i] = s;
  }
  return out;
}
