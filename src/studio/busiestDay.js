import { STATES } from '../warnings/history';
import {
  W, FONT, US_CAMERA, clamp01, ease, fmt, toWorld, ringsOf, cameraFor, mixCam, boxOf, worldStates, phraseFor,
  createMapRenderer, drawBackground, drawHeader, drawFooter, drawEndCard, segmenter,
} from './canvas';

// "Busiest tornado warning day" short: the day of the period with the most
// tornado warnings (days in Central Time), replayed: each warning appears on
// the map at its issue time while a clock runs, then the states with the most.

const SEG = { hook: [0, 3.5], play: [3.5, 19.5], states: [19.5, 25], end: [25, 28] };
const CREDIT = 'Data: NWS tornado warnings via Iowa Environmental Mesonet. Times in Central Time.';
const CT = 'America/Chicago';
const dayKey = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: CT, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
const clock = (d) => d.toLocaleTimeString('en-US', { timeZone: CT, hour: 'numeric', minute: '2-digit' });
const longDate = (d) => d.toLocaleDateString('en-US', { timeZone: CT, weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
const listNames = (a) => (a.length > 1 ? `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}` : a[0]);

export function buildBusiestDay(list, period, states, opts = {}, now = new Date()) {
  const byDay = new Map();
  for (const w of list) {
    const k = dayKey(w.issued);
    if (!byDay.has(k)) byDay.set(k, []);
    byDay.get(k).push(w);
  }
  const best = [...byDay.entries()].sort((a, b) => b[1].length - a[1].length)[0];
  if (!best) throw new Error('No tornado warnings in this period.');
  const day = best[1].slice().sort((a, b) => a.issued - b.issued);
  const n = day.length;
  const first = day[0].issued;
  const last = day[n - 1].issued;
  const phrase = phraseFor(period, now);
  const accent = opts.accent || '#38bdf8';
  const hook = opts.hook || `The busiest tornado warning day ${phrase}`;
  const counts = new Map();
  for (const w of day) for (const s of w.states) if (STATES[s]) counts.set(s, (counts.get(s) || 0) + 1);
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([code, c]) => ({ code, name: STATES[code], n: c }));

  const drawMap = createMapRenderer(worldStates(states), accent);
  const warnings = day.map((w) => ({ issued: w.issued, rings: ringsOf(w.geometry).map((r) => r.map(toWorld)) }));
  const dayCam = cameraFor(boxOf(day.flatMap((w) => ringsOf(w.geometry)), 10, 7));
  const seg = segmenter(SEG);
  const span = Math.max(1, last - first);
  const clockAt = (t) => new Date(first.getTime() + span * clamp01(seg.local(t, 'play') / (SEG.play[1] - SEG.play[0] - 1)));
  const camera = (t) => (t < SEG.play[0] ? US_CAMERA : mixCam(US_CAMERA, dayCam, ease(clamp01((t - SEG.play[0]) / 1.2))));

  const script = [
    { at: SEG.hook, text: `The busiest tornado warning day ${phrase}: ${longDate(first)}.` },
    { at: SEG.play, text: `From the first warning at ${clock(first)} to the last at ${clock(last)} Central Time, the National Weather Service issued ${fmt(n)} tornado warnings.` },
    { at: SEG.states, text: top.length ? `The most were in ${listNames(top.map((s) => `${s.name}, ${fmt(s.n)}`))}.` : '' },
    { at: SEG.end, text: 'See every warning from that day at The Weather Spectrum dot com.' },
  ];

  function draw(ctx, t) {
    const name = seg.at(t);
    drawBackground(ctx);
    drawHeader(ctx, hook, clamp01(t / 0.5));
    const now2 = name === 'hook' ? null : name === 'play' ? clockAt(t) : last;
    let shown = 0;
    if (now2) while (shown < n && warnings[shown].issued <= now2) shown++;
    drawMap(ctx, camera(t), { layers: [{ id: 'day', items: warnings, shown, fill: () => 'rgba(239,68,68,0.45)' }] });

    const cardY = 1400;
    ctx.textAlign = 'center';
    if (name === 'hook') {
      const a = ease(clamp01((t - 0.3) / 0.6));
      ctx.globalAlpha = a;
      ctx.fillStyle = '#ffffff';
      ctx.font = `800 76px ${FONT}`;
      ctx.fillText(first.toLocaleDateString('en-US', { timeZone: CT, month: 'long', day: 'numeric' }), W / 2, cardY + 120);
      ctx.fillStyle = '#cbd5e1';
      ctx.font = `600 52px ${FONT}`;
      ctx.fillText(`${first.toLocaleDateString('en-US', { timeZone: CT, weekday: 'long' })}, ${first.toLocaleDateString('en-US', { timeZone: CT, year: 'numeric' })}`, W / 2, cardY + 200);
      ctx.globalAlpha = 1;
    } else if (name === 'play') {
      ctx.fillStyle = accent;
      ctx.font = `800 120px ${FONT}`;
      ctx.fillText(clock(now2), W / 2, cardY + 110);
      ctx.fillStyle = '#ffffff';
      ctx.font = `800 70px ${FONT}`;
      ctx.fillText(`${fmt(shown)} tornado warnings`, W / 2, cardY + 210);
      ctx.fillStyle = '#94a3b8';
      ctx.font = `600 40px ${FONT}`;
      ctx.fillText('Central Time', W / 2, cardY + 275);
    } else if (name === 'states') {
      const local = seg.local(t, 'states');
      ctx.fillStyle = '#ffffff';
      ctx.font = `800 64px ${FONT}`;
      ctx.fillText(`${fmt(n)} warnings that day`, W / 2, cardY + 20);
      top.forEach((st, i) => {
        const a = ease(clamp01((local - 0.3 - i * 0.25) / 0.6));
        const y = cardY + 60 + i * 90;
        ctx.globalAlpha = a;
        ctx.textAlign = 'left';
        ctx.fillStyle = '#ffffff';
        ctx.font = `700 52px ${FONT}`;
        ctx.fillText(st.name, 120, y + 60);
        ctx.textAlign = 'right';
        ctx.fillStyle = accent;
        ctx.fillText(fmt(st.n), 960, y + 60);
        ctx.globalAlpha = 1;
      });
    } else {
      drawEndCard(ctx, 'See every warning from that day', accent, ease(clamp01(seg.local(t, 'end') / 0.6)));
    }
    drawFooter(ctx, opts, CREDIT);
  }

  return { phrase, script, duration: SEG.end[1], draw, fileBase: `busiest-tornado-warning-day-${dayKey(first)}` };
}
