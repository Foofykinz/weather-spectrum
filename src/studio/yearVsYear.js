import { W, FONT, MONTHS, clamp01, ease, fmt, drawBackground, drawHeader, drawFooter, drawEndCard, segmenter } from './canvas';

// "This year vs last year" short: tornado warnings by month for a year and
// the year before, side by side, then the totals. For the current year the
// year before is cut at the same date, so the comparison is fair.

const SEG = { hook: [0, 3], bars: [3, 16], totals: [16, 22], end: [22, 25] };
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
    { at: SEG.end, text: 'See every warning at The Weather Spectrum dot com.' },
  ];

  function draw(ctx, t) {
    const at = seg.at(t);
    drawBackground(ctx);
    drawHeader(ctx, hook, clamp01(t / 0.5));
    // Legend.
    ctx.textAlign = 'left';
    ctx.font = `700 40px ${FONT}`;
    ctx.fillStyle = accent;
    ctx.fillRect(140, 470, 36, 36);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(String(year), 190, 502);
    ctx.fillStyle = '#64748b';
    ctx.fillRect(420, 470, 36, 36);
    ctx.fillStyle = '#cbd5e1';
    ctx.fillText(`${year - 1}${cut ? ' (same dates)' : ''}`, 470, 502);

    // Bars: one row per month, growing in turn.
    const top = 560;
    const rowH = 64;
    const x0 = 210;
    const maxW = 720;
    const grow = (k) => ease(clamp01((t - SEG.bars[0] - k * 0.9) / 0.9));
    for (let k = 0; k < 12; k++) {
      const y = top + k * rowH;
      const g = at === 'hook' ? 0 : grow(k);
      ctx.textAlign = 'right';
      ctx.fillStyle = k > lastMonth ? '#475569' : '#cbd5e1';
      ctx.font = `600 34px ${FONT}`;
      ctx.fillText(MONTHS[k].slice(0, 3), x0 - 20, y + 40);
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.roundRect(x0, y + 8, Math.max(4, (A[k] / max) * maxW * g), 22, 6);
      ctx.fill();
      ctx.fillStyle = '#64748b';
      ctx.beginPath();
      ctx.roundRect(x0, y + 34, Math.max(4, (B[k] / max) * maxW * g), 18, 6);
      ctx.fill();
      if (g > 0.9 && k <= lastMonth) {
        ctx.textAlign = 'left';
        ctx.fillStyle = '#ffffff';
        ctx.font = `700 26px ${FONT}`;
        ctx.fillText(fmt(A[k]), x0 + (A[k] / max) * maxW + 10, y + 28);
      }
    }

    const cardY = 1400;
    ctx.textAlign = 'center';
    if (at === 'totals') {
      const a = ease(clamp01(seg.local(t, 'totals') / 1.2));
      ctx.fillStyle = accent;
      ctx.font = `800 100px ${FONT}`;
      ctx.fillText(fmt(totalA * a), W / 2 - 220, cardY + 110);
      ctx.fillStyle = '#94a3b8';
      ctx.fillText(fmt(totalB * a), W / 2 + 220, cardY + 110);
      ctx.font = `600 40px ${FONT}`;
      ctx.fillStyle = '#ffffff';
      ctx.fillText(String(year), W / 2 - 220, cardY + 165);
      ctx.fillStyle = '#cbd5e1';
      ctx.fillText(String(year - 1), W / 2 + 220, cardY + 165);
      if (a > 0.95 && diff !== 0) {
        ctx.fillStyle = '#ffffff';
        ctx.font = `800 56px ${FONT}`;
        ctx.fillText(`${fmt(Math.abs(diff))} ${diff > 0 ? 'more' : 'fewer'}${pct != null ? ` (${pct}%)` : ''}`, W / 2, cardY + 260);
      }
    } else if (at === 'end') {
      drawEndCard(ctx, 'See every tornado warning', accent, ease(clamp01(seg.local(t, 'end') / 0.6)));
    }
    drawFooter(ctx, opts, CREDIT);
  }

  return { script, duration: SEG.end[1], draw, fileBase: `tornado-warnings-${year}-vs-${year - 1}` };
}
