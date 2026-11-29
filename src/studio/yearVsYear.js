import { W, MONTHS, clamp01, ease, fmt, drawBackground, drawHeader, drawFooter, segmenter, CARD_Y, font, S } from './canvas';

// "This year vs last year" short: tornado warnings by month for a year and
// the year before, side by side, then the totals. For the current year the
// year before is cut at the same date, so the comparison is fair.

const SEG = { hook: [0, 3], bars: [3, 16], totals: [16, 23] };
const CREDIT = 'Data: NWS tornado warnings via Iowa Environmental Mesonet. Months in Central Time.';
const CT = 'America/Chicago';
const monthOf = (d) => Number(new Intl.DateTimeFormat('en-US', { timeZone: CT, month: 'numeric' }).format(d)) - 1;

// thisList / prevList: warnings of `year` and `year - 1`.
export function buildYearVsYear(thisList, prevList, year, opts = {}, now = new Date()) {
  const ongoing = year === now.getFullYear();
  const cut = ongoing ? new Date(year - 1, now.getMonth(), now.getDate(), now.getHours(), now.getMinutes()) : null;
  const prev = cut ? prevList.filter((w) => w.issued <= cut) : prevList;
  const byMonth = (list) => {
    const a = Array(12).fill(0);
    for (const w of list) a[monthOf(w.issued)]++;
    return a;
  };
  const A = byMonth(thisList);
  const B = byMonth(prev);
  const lastMonth = ongoing ? now.getMonth() : 11;
  const totalA = thisList.length;
  const totalB = prev.length;
  const max = Math.max(1, ...A, ...B);
  const busiest = A.reduce((b, x, i) => (x > A[b] ? i : b), 0);
  const diff = totalA - totalB;
  const pct = totalB ? Math.round((Math.abs(diff) / totalB) * 100) : null;
  const accent = opts.accent || '#38bdf8';
  const hook = opts.hook || `${year} vs ${year - 1}: tornado warnings`;
  const through = now.toLocaleDateString('en-US', { month: 'long', day: 'numeric' });
  const seg = segmenter(SEG);

  const script = [
    { at: SEG.hook, text: ongoing ? `${year} versus ${year - 1}: are there more tornado warnings this year?` : `How did ${year} compare with ${year - 1} for tornado warnings?` },
    { at: SEG.bars, text: `Month by month, here's how they compare. The busiest month of ${year} was ${MONTHS[busiest]}, with ${fmt(A[busiest])}.` },
    {
      at: SEG.totals,
      text: ongoing
        ? `Through ${through}, ${year} has ${fmt(totalA)} tornado warnings, compared with ${fmt(totalB)} at the same point in ${year - 1}. ${diff === 0 ? 'Exactly the same.' : `That's ${fmt(Math.abs(diff))} ${diff > 0 ? 'more' : 'fewer'}${pct != null ? `, about ${pct} percent` : ''}.`}`
        : `In all, ${year} had ${fmt(totalA)} tornado warnings and ${year - 1} had ${fmt(totalB)}. ${diff === 0 ? 'Exactly the same.' : `That's ${fmt(Math.abs(diff))} ${diff > 0 ? 'more' : 'fewer'}${pct != null ? `, about ${pct} percent` : ''}.`}`,
    },
  ];

  function draw(ctx, t) {
    const at = seg.at(t);
    drawBackground(ctx);
    drawHeader(ctx, hook, clamp01(t / 0.5), undefined, ongoing ? `Through ${through}` : null);
    // Legend.
    ctx.textAlign = 'left';
    ctx.font = font(700, 40);
    ctx.fillStyle = accent;
    ctx.fillRect(140, 440, 36, 36);
    ctx.fillStyle = S.text;
    ctx.fillText(String(year), 190, 472);
    ctx.fillStyle = '#64748b';
    ctx.fillRect(420, 440, 36, 36);
    ctx.fillStyle = S.sub;
    ctx.fillText(`${year - 1}${cut ? ' (same dates)' : ''}`, 470, 472);

    // Bars: one row per month, growing in turn.
    const top = 500; // under the brand badge
    const rowH = 46;
    const x0 = 210;
    const maxW = 600;
    const grow = (k) => ease(clamp01((t - SEG.bars[0] - k * 0.9) / 0.9));
    for (let k = 0; k < 12; k++) {
      const y = top + k * rowH;
      const g = at === 'hook' ? 0 : grow(k);
      ctx.textAlign = 'right';
      ctx.fillStyle = k > lastMonth ? '#475569' : S.sub;
      ctx.font = font(600, 34);
      ctx.fillText(MONTHS[k].slice(0, 3), x0 - 20, y + 32);
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.roundRect(x0, y + 4, Math.max(4, (A[k] / max) * maxW * g), 20, 6);
      ctx.fill();
      ctx.fillStyle = '#64748b';
      ctx.beginPath();
      ctx.roundRect(x0, y + 26, Math.max(4, (B[k] / max) * maxW * g), 16, 6);
      ctx.fill();
      if (g > 0.9 && k <= lastMonth) {
        ctx.textAlign = 'left';
        ctx.fillStyle = S.text;
        ctx.font = font(700, 26);
        ctx.fillText(fmt(A[k]), x0 + (A[k] / max) * maxW + 10, y + 23);
      }
    }

    const cardY = CARD_Y;
    ctx.textAlign = 'center';
    if (at === 'totals') {
      const a = ease(clamp01(seg.local(t, 'totals') / 1.2));
      ctx.fillStyle = accent;
      ctx.font = font(800, 100);
      ctx.fillText(fmt(totalA * a), W / 2 - 200, cardY + 110);
      ctx.fillStyle = S.muted;
      ctx.fillText(fmt(totalB * a), W / 2 + 160, cardY + 110);
      ctx.font = font(600, 40);
      ctx.fillStyle = S.text;
      ctx.fillText(String(year), W / 2 - 200, cardY + 165);
      ctx.fillStyle = S.sub;
      ctx.fillText(String(year - 1), W / 2 + 160, cardY + 165);
      if (a > 0.95 && diff !== 0) {
        ctx.fillStyle = S.text;
        ctx.font = font(800, 56);
        ctx.fillText(`${fmt(Math.abs(diff))} ${diff > 0 ? 'more' : 'fewer'}${pct != null ? ` (${pct}%)` : ''}`, W / 2, cardY + 260);
      }
    }
    drawFooter(ctx, opts, CREDIT);
  }

  // Captions between the totals and the footer (there's no map here).
  return { title: hook, script, duration: SEG.totals[1], captionY: 1136, draw, fileBase: `tornado-warnings-${year}-vs-${year - 1}` };
}
