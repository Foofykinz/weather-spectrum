import { STATES } from '../warnings/history';
import { pointIn } from './live';
import {
  W, US_CAMERA, clamp01, ease, fmt, toWorld, ringsOf, cameraFor, mixCam, boxOf, worldStates, phraseFor,
  createMapRenderer, drawBackground, drawHeader, drawFooter, segmenter, preloadBackdrop, withImagery, CARD_Y, SAFE_RIGHT, font, S,
} from './canvas';

// "Top 3 tornado-warned states" short: a countdown over the map, and the
// voiceover script that goes with it. Every number comes from the warning list
// given (the same NWS warnings as /tornado-warnings). A warning that covered
// parts of two states counts for both, as on that page.

const SEG = { hook: [0, 3.5], s3: [3.5, 9], s2: [9, 14.5], s1: [14.5, 21.5], recap: [21.5, 27] };
const CREDIT = 'Data: NWS tornado warnings via Iowa Environmental Mesonet';

// list: tornado warnings ({ states, geometry }); states: { code: rings } from
// /data/states.json. opts: { hook, accent, footer, logo (Image) }.
export function buildTopThree(list, period, states, opts = {}, now = new Date()) {
  const counts = new Map();
  for (const w of list) for (const s of w.states) if (states[s]) counts.set(s, (counts.get(s) || 0) + 1);
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([code, n]) => ({ code, name: STATES[code] || code, n }));
  if (top.length < 3) throw new Error('Fewer than 3 states had tornado warnings in this period.');
  const total = list.length;
  const phrase = phraseFor(period, now);
  const accent = opts.accent || '#38bdf8';
  const hook = opts.hook || `The 3 states with the most tornado warnings ${phrase}`;

  // Second line: how far the count goes, while the period is still going.
  const sub = /so far/.test(phrase) ? `Through ${now.toLocaleDateString('en-US', { month: 'long', day: 'numeric' })}` : null;
  const drawMap = createMapRenderer(worldStates(states), accent, opts.backdrop);
  const warnings = list.map((w) => ({ states: w.states, rings: ringsOf(w.geometry).map((r) => r.map(toWorld)) }));
  const seg = segmenter(SEG);
  const focusOf = { s3: top[2], s2: top[1], s1: top[0] };
  const camTarget = (name) => (focusOf[name] ? cameraFor(boxOf(states[focusOf[name].code])) : US_CAMERA);
  const camera = (t) => {
    const name = seg.at(t);
    const i = seg.order.indexOf(name);
    const prev = i > 0 ? camTarget(seg.order[i - 1]) : US_CAMERA;
    return mixCam(prev, camTarget(name), ease(clamp01(seg.local(t, name) / 1.1)));
  };

  const script = [
    { at: SEG.hook, text: `These are the 3 states with the most tornado warnings ${phrase}.` },
    { at: SEG.s3, text: `Number 3: ${top[2].name}, with ${fmt(top[2].n)} tornado warnings.` },
    { at: SEG.s2, text: `Number 2: ${top[1].name}, with ${fmt(top[1].n)}.` },
    { at: SEG.s1, text: `And number 1: ${top[0].name}, with ${fmt(top[0].n)} tornado warnings.` },
    { at: SEG.recap, text: `Nationwide, the National Weather Service issued ${fmt(total)} tornado warnings ${phrase}.` },
  ];

  function draw(ctx, t) {
    const name = seg.at(t);
    const focus = focusOf[name];
    drawBackground(ctx);
    drawHeader(ctx, name === 'recap' ? `Most tornado warnings ${phrase}` : hook, clamp01(t / 0.5), undefined, sub);
    const shown = name === 'hook' ? Math.floor(warnings.length * ease(clamp01((t - 0.3) / 2.6))) : warnings.length;
    drawMap(ctx, camera(t), {
      focus: focus?.code || null,
      layers: [
        {
          id: 'warnings',
          key: focus?.code || '',
          items: warnings,
          shown,
          fill: (w) => (focus && w.states.includes(focus.code) ? 'rgba(239,68,68,0.55)' : focus ? 'rgba(239,68,68,0.10)' : 'rgba(239,68,68,0.32)'),
        },
      ],
      // The count on the state itself, once the camera has arrived.
      tags: focus && seg.local(t, name) > 1.2 ? [{ at: toWorld(pointIn(states[focus.code])), text: `${fmt(focus.n)} warnings`, color: accent }] : [],
    });

    const cardY = CARD_Y;
    ctx.textAlign = 'center';
    if (name === 'hook') {
      ctx.fillStyle = accent;
      ctx.font = font(800, 150);
      ctx.fillText(fmt(total * ease(clamp01((t - 0.3) / 2.6))), W / 2, cardY + 150);
      ctx.fillStyle = S.sub;
      ctx.font = font(600, 52);
      ctx.fillText(`tornado warnings ${phrase}`, W / 2, cardY + 240);
    } else if (focus) {
      const rank = name === 's3' ? 3 : name === 's2' ? 2 : 1;
      const local = seg.local(t, name);
      const pop = ease(clamp01(local / 0.5));
      ctx.globalAlpha = pop;
      ctx.fillStyle = accent;
      ctx.font = font(900, 130 + 30 * (1 - pop));
      ctx.fillText(`#${rank}`, W / 2, cardY + 110);
      ctx.fillStyle = S.text;
      ctx.font = font(800, 96);
      ctx.fillText(focus.name, W / 2, cardY + 220);
      ctx.fillStyle = S.sub;
      ctx.font = font(600, 58);
      ctx.fillText(`${fmt(focus.n * ease(clamp01((local - 0.4) / 1.4)))} tornado warnings`, W / 2, cardY + 310);
      ctx.globalAlpha = 1;
    } else if (name === 'recap') {
      const local = seg.local(t, 'recap');
      top.forEach((st, i) => {
        const a = ease(clamp01((local - i * 0.25) / 0.6));
        const y = cardY - 40 + i * 108;
        ctx.globalAlpha = a;
        ctx.textAlign = 'left';
        ctx.fillStyle = accent;
        ctx.font = font(800, 56);
        ctx.fillText(`#${i + 1}`, 80, y + 70);
        ctx.fillStyle = S.text;
        ctx.font = font(700, 52);
        ctx.fillText(st.name, 180, y + 70);
        ctx.fillStyle = 'rgba(239,68,68,0.85)';
        ctx.beginPath();
        ctx.roundRect(180, y + 88, Math.max(8, 520 * (st.n / top[0].n) * a), 14, 7);
        ctx.fill();
        ctx.textAlign = 'right';
        ctx.fillStyle = S.sub;
        ctx.font = font(700, 52);
        ctx.fillText(fmt(st.n), SAFE_RIGHT, y + 70);
        ctx.globalAlpha = 1;
      });
    }
    drawFooter(ctx, opts, withImagery(CREDIT, opts.backdrop));
  }

  const cams = [US_CAMERA, ...top.map((st) => cameraFor(boxOf(states[st.code])))];
  return { title: hook, phrase, script, duration: SEG.recap[1], draw, fileBase: 'top-3-tornado-warned-states', preload: () => preloadBackdrop(opts.backdrop, cams) };
}
