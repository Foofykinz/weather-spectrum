// Warnings over time: which are in effect at a moment, with which polygon and tags, and the
// statistics, all from the lives vtec.js reads. Pure.
//
// The rules (docs/outbreak-replay-plan.md section 3):
// - A warning is counted once, by its key. Statements change its shape and tags, never the count.
// - A tag is counted per warning: "PDS" = warnings that carried CONSIDERABLE at any statement up
//   to that moment; "emergencies" = CATASTROPHIC; "observed" = OBSERVED. Each warning once.
// - A warning is in effect from its issuance to its end (cancelled: the statement's time; expired
//   or no ending statement: its end time).

import { resolveKey } from './vtec.js';

// The step in force at time t (null before issuance or from its end on).
export function stepAt(life, t) {
  if (t < life.issued || (life.ends != null && t >= life.ends)) return null;
  let s = null;
  for (const x of life.steps) {
    if (x.at > t) break;
    if (x.ended != null && x.kind !== 'expired') break; // a cancellation ends it at once
    s = x;
  }
  return s || life.steps[0] || null;
}

// Everything that changes, in time order: [{ at, key, what }] with what 'issued', 'update', 'ended'.
export function transitions(lives) {
  const out = [];
  for (const l of lives) {
    out.push({ at: l.issued, key: l.key, what: 'issued' });
    for (const s of l.steps.slice(1)) if (s.ended == null) out.push({ at: s.at, key: l.key, what: 'update', kind: s.kind });
    if (l.ends != null) out.push({ at: l.ends, key: l.key, what: 'ended' });
  }
  return out.sort((a, b) => a.at - b.at || (a.what === 'ended' ? -1 : 1));
}

// Lives from records, de-duplicated by key (a record read twice is still one warning).
export function uniqueLives(lives) {
  const m = new Map();
  for (const l of lives) if (l && !m.has(l.key)) m.set(l.key, l);
  return [...m.values()].sort((a, b) => a.issued - b.issued || (a.key < b.key ? -1 : 1));
}

// The state at time t: the warnings in effect, each { key, life, step, age (ms since issuance),
// left (ms to its end), fresh (issued within `fresh` ms) }, and the warnings already over.
export function stateAt(lives, t, { fresh = 10 * 60e3 } = {}) {
  const active = [];
  const over = [];
  for (const l of lives) {
    if (t < l.issued) continue;
    const step = stepAt(l, t);
    if (step) active.push({ key: l.key, life: l, step, age: t - l.issued, left: l.ends != null ? l.ends - t : null, fresh: t - l.issued < fresh });
    else over.push({ key: l.key, life: l, since: t - l.ends });
  }
  return { active, over };
}

// Tags a warning carried at any step up to t.
function tagsUpTo(l, t) {
  let pds = false;
  let emergency = false;
  let observed = false;
  for (const s of l.steps) {
    if (s.at > t) break;
    if (s.damage === 'CONSIDERABLE') pds = true;
    if (s.damage === 'CATASTROPHIC') emergency = true;
    if (s.tornado === 'OBSERVED') observed = true;
  }
  return { pds, emergency, observed };
}

// The statistics at time t (t = Infinity for the whole event): issued so far (unique), in effect
// now, the most in effect at once so far (and when), and the tags (each warning once).
export function statsAt(lives, t = Infinity) {
  let issued = 0;
  let pds = 0;
  let emergencies = 0;
  let observed = 0;
  for (const l of lives) {
    if (l.issued > t) continue;
    issued++;
    const g = tagsUpTo(l, t);
    if (g.pds) pds++;
    if (g.emergency) emergencies++;
    if (g.observed) observed++;
  }
  const { now, peak, peakAt } = activeCount(lives, t);
  return { issued, active: now, peak, peakAt, pds, emergencies, observed };
}

// In effect at t, and the most at once up to t (an end and an issuance at the same minute: the
// end first, so a replacement isn't counted with what it replaced).
const counts = new WeakMap();
export function activeCount(lives, t) {
  let tl = counts.get(lives);
  if (!tl) {
    tl = [];
    for (const l of lives) {
      tl.push([l.issued, 1]);
      if (l.ends != null) tl.push([l.ends, -1]);
    }
    tl.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    counts.set(lives, tl);
  }
  let now = 0;
  let peak = 0;
  let peakAt = null;
  for (const [at, d] of tl) {
    if (at > t) break;
    now += d;
    if (now > peak) {
      peak = now;
      peakAt = at;
    }
  }
  return { now, peak, peakAt };
}

// Box [w, s, e, n] around polygons.
export function boxOf(polys) {
  const b = [Infinity, Infinity, -Infinity, -Infinity];
  for (const p of polys) for (const [x, y] of p || []) {
    if (x < b[0]) b[0] = x;
    if (y < b[1]) b[1] = y;
    if (x > b[2]) b[2] = x;
    if (y > b[3]) b[3] = y;
  }
  return b[0] === Infinity ? null : b;
}

const centerOf = (l) => {
  const b = boxOf([l.steps[0]?.polygon]);
  return b ? [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2] : null;
};

// The event within a day's warnings: groups warnings that are near in place and time (single
// linkage: within `km` of each other and overlapping in time within `gap` ms), and returns the
// groups largest first, each { lives, box, start, end }. A lone morning storm in Georgia and a
// night of warnings in the Plains come out as two groups, found from the data alone.
export function clusters(lives, { km = 250, gap = 2 * 3600e3 } = {}) {
  const pts = lives.map(centerOf);
  const parent = lives.map((_, i) => i);
  const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const dist = (a, b) => {
    const R = 6371;
    const dl = ((b[1] - a[1]) * Math.PI) / 180;
    const dn = ((b[0] - a[0]) * Math.PI) / 180;
    const h = Math.sin(dl / 2) ** 2 + Math.cos((a[1] * Math.PI) / 180) * Math.cos((b[1] * Math.PI) / 180) * Math.sin(dn / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  };
  for (let i = 0; i < lives.length; i++)
    for (let j = i + 1; j < lives.length; j++) {
      if (!pts[i] || !pts[j]) continue;
      const a = lives[i];
      const b = lives[j];
      const apart = Math.max(a.issued, b.issued) - Math.min(a.ends ?? a.issued, b.ends ?? b.issued);
      if (apart > gap) continue;
      if (dist(pts[i], pts[j]) > km) continue;
      parent[find(i)] = find(j);
    }
  const g = new Map();
  lives.forEach((l, i) => {
    const r = find(i);
    if (!g.has(r)) g.set(r, []);
    g.get(r).push(l);
  });
  return [...g.values()]
    .map((ls) => ({
      lives: ls,
      box: boxOf(ls.flatMap((l) => l.steps.map((s) => s.polygon))),
      start: Math.min(...ls.map((l) => l.issued)),
      end: Math.max(...ls.map((l) => l.ends ?? l.issued)),
    }))
    .sort((a, b) => b.lives.length - a.lives.length || a.start - b.start);
}

// The event to replay: the largest group, joined by any other group that is close to it in place
// (its box within `km` of the event's box) and time (starting within `gap` of the event's end, or
// during it). Returns { lives, box, start, end, left: [groups not included] } so the start panel
// can say what was left out (and offer it). seed (a Set of keys): start from the group holding
// them instead (an event followed into another day stays that event, however big the next day's).
export function eventOf(lives, { km = 400, gap = 3 * 3600e3, seed = null } = {}) {
  const all = clusters(lives);
  if (!all.length) return null;
  const first = (seed && all.find((g) => g.lives.some((l) => seed.has(l.key)))) || all[0];
  const groups = [first, ...all.filter((g) => g !== first)];
  const ev = { ...groups[0], lives: [...groups[0].lives] };
  const left = [];
  const near = (a, b) => {
    const kx = 111 * Math.cos((((a[1] + a[3]) / 2) * Math.PI) / 180);
    const dx = Math.max(0, a[0] - b[2], b[0] - a[2]) * kx;
    const dy = Math.max(0, a[1] - b[3], b[1] - a[3]) * 111;
    return Math.hypot(dx, dy) <= km;
  };
  // Groups are added in time order so a chain of late warnings joins one after another.
  for (const g of groups.slice(1).sort((a, b) => a.start - b.start)) {
    const inTime = g.start <= ev.end + gap && g.end >= ev.start - gap;
    if (inTime && near(ev.box, g.box)) {
      ev.lives.push(...g.lives);
      ev.box = [Math.min(ev.box[0], g.box[0]), Math.min(ev.box[1], g.box[1]), Math.max(ev.box[2], g.box[2]), Math.max(ev.box[3], g.box[3])];
      ev.start = Math.min(ev.start, g.start);
      ev.end = Math.max(ev.end, g.end);
    } else left.push(g);
  }
  ev.lives.sort((a, b) => a.issued - b.issued);
  return { ...ev, left };
}

// ---------- One storm: a tornado warning and the warnings that took over from it (or it from them).
// Found from the warnings alone: B continues A when B was issued while A was in effect (or within
// `after` of its end) and B's issued area overlaps the area A had then. Followed both ways, so
// the storm's whole run of warnings comes out, across offices. -> lives in time order, or null.
const segX = (p, q, r, s) => {
  const d = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const d1 = d(p, q, r);
  const d2 = d(p, q, s);
  const d3 = d(r, s, p);
  const d4 = d(r, s, q);
  return ((d1 > 0) !== (d2 > 0)) && ((d3 > 0) !== (d4 > 0));
};
const inside = ([x, y], poly) => {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
};
export function overlaps(a, b) {
  if (!a?.length || !b?.length) return false;
  const ba = boxOf([a]);
  const bb = boxOf([b]);
  if (ba[0] > bb[2] || bb[0] > ba[2] || ba[1] > bb[3] || bb[1] > ba[3]) return false;
  if (inside(a[0], b) || inside(b[0], a)) return true;
  for (let i = 0; i < a.length - 1; i++) for (let j = 0; j < b.length - 1; j++) if (segX(a[i], a[i + 1], b[j], b[j + 1])) return true;
  return false;
}
export function stormChain(lives, key, { after = 10 * 60e3 } = {}) {
  const tor = lives.filter((l) => l.phen === 'TO');
  const first = resolveKey(tor, key);
  if (!first) return null;
  const areaAt = (l, t) => (stepAt(l, Math.min(t, (l.ends ?? t) - 1)) || l.steps[l.steps.length - 1])?.polygon;
  const continues = (a, b) => b.issued >= a.issued && b.issued <= (a.ends ?? a.issued) + after && overlaps(areaAt(a, b.issued), b.steps[0]?.polygon);
  const chain = new Set([first]);
  for (let grew = true; grew; ) {
    grew = false;
    for (const l of tor) {
      if (chain.has(l)) continue;
      for (const c of chain)
        if (continues(c, l) || continues(l, c)) {
          chain.add(l);
          grew = true;
          break;
        }
    }
  }
  return [...chain].sort((a, b) => a.issued - b.issued);
}
