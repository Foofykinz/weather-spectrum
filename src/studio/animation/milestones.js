// Highlights ("milestones") that an animation calls out as it reaches them:
// the busiest day, the largest report, the first tornado of a rating, a
// round-number count. Programmatic and deterministic: each comes from the
// loaded records, and the one shown at a moment is a pure function of that
// moment's data time (preview, scrubbing and export agree).
//
// Wording rules (meteorological honesty):
//   - superlatives are scoped to what was selected ("of 2024", "in this
//     period"), never "record" (the selection is not the whole archive);
//   - one highlight at a time, spaced apart, so they never pile up.
//
// A candidate: { at: data-time ms when it happens, text, pr: priority (higher wins),
//   slide?: how far later (fraction of the span) it may move to avoid another }.

// Choose at most maxN, highest priority first, none closer than gap (a
// fraction of the span) to another chosen one; returned in time order.
export function pickMilestones(cands, { from, to, maxN = 6, gap = 0.1 } = {}) {
  const span = Math.max(1, to - from);
  const minGap = gap * span;
  const ranked = cands
    .filter((c) => c && c.text && Number.isFinite(c.at) && c.at >= from && c.at <= to)
    // Ties broken by time then text, so the choice never depends on input order.
    .sort((a, b) => b.pr - a.pr || a.at - b.at || (a.text < b.text ? -1 : a.text > b.text ? 1 : 0));
  const out = [];
  const clear = (at) => at <= to && !out.some((o) => Math.abs(o.at - at) < minGap);
  for (const c of ranked) {
    if (out.length >= maxN) break;
    if (clear(c.at)) {
      out.push(c);
      continue;
    }
    // A highlight about something already past ("Busiest day: April 26") may wait for a clear
    // moment, up to slide (a fraction of the span) later; its words carry their own date.
    if (c.slide) {
      const later = out.map((o) => o.at + minGap).filter((t) => t > c.at && t - c.at <= c.slide * span).sort((p, q) => p - q);
      const at = later.find(clear);
      if (at != null) out.push({ ...c, at, from: c.at });
    }
  }
  return out.sort((a, b) => a.at - b.at);
}

// The highlight showing at data time ms: the latest one reached, for show (a
// fraction of the span) after it happens, and only until the next one starts.
export function milestoneAt(list, ms, { from, to, show = 0.12 } = {}) {
  const span = Math.max(1, to - from);
  let hit = null;
  for (const c of list) {
    if (c.at > ms) break;
    hit = c;
  }
  if (!hit || ms >= hit.at + show * span) return '';
  return hit.text;
}

// "of 2024" when whole calendar years were chosen, else "in this period".
export function scopeWord(fromMs, toMs, offsetMs = 0) {
  const a = new Date(fromMs - offsetMs), b = new Date(toMs - 1 - offsetMs);
  const whole = a.getUTCMonth() === 0 && a.getUTCDate() === 1 && b.getUTCMonth() === 11 && b.getUTCDate() === 31;
  if (!whole) return 'in this period';
  const y0 = a.getUTCFullYear(), y1 = b.getUTCFullYear();
  return y0 === y1 ? `of ${y0}` : `of ${y0}–${y1}`;
}

// Round counts worth calling out (1, 2, 5 × 10^k), the largest few below total.
export function roundCounts(total, { max = 2, atLeast = 100 } = {}) {
  const out = [];
  for (let p = 1; p <= 1e12; p *= 10)
    for (const m of [1, 2, 5]) {
      const v = m * p;
      if (v >= atLeast && v < total) out.push(v);
    }
  return out.slice(-max);
}

export const countWord = (v) => (v >= 1e6 && v % 1e6 === 0 ? `${v / 1e6} million` : v.toLocaleString('en-US'));
