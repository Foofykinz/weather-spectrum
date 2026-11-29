import { STATES } from '../warnings/history';
import {
  W, MONTHS, US_CAMERA, clamp01, ease, fmt1, toWorld, cameraFor, mixCam, boxOf, worldStates,
  createMapRenderer, drawBackground, drawHeader, drawFooter, segmenter, preloadBackdrop, withImagery, CARD_Y, SAFE_RIGHT, font, S,
} from './canvas';

// Climatology shorts from the /tornado-season data (NOAA/NWS Storm Prediction
// Center reports, 1996-2025; scripts/build-climatology.mjs):
//   buildMonthRisk  "Where tornadoes happen in December": the month's typical
//                   (three quarters of activity) and greater (about a third)
//                   areas, the average count and the top states
//   buildSeasonSweep "Tornado season, month by month": all 12 months in turn
// clim: /data/climatology/<hazard>.json; summary: src/seo/climatology-summary.json.

export const HAZARDS = {
  tornado: { label: 'Tornadoes', noun: 'tornadoes', short: 'tornadoes', title: 'tornado', colors: { typical: '#e5181b', greater: '#8f0f0f' } },
  hail: { label: 'Large hail', noun: 'large hail reports', short: 'large hail', title: 'large hail', colors: { typical: '#16a34a', greater: '#14532d' } },
  wind: { label: 'Damaging wind', noun: 'damaging wind reports', short: 'damaging wind', title: 'damaging wind', colors: { typical: '#2563eb', greater: '#1e3a8a' } },
};
const creditOf = (years) => `Data: NOAA/NWS Storm Prediction Center reports, ${years[0]}-${years[1]}`;
const itemsOf = (polys) => (polys || []).map((p) => ({ rings: p.map((r) => r.map(toWorld)) }));
const areaCam = (polys) => (polys?.length ? cameraFor(boxOf(polys.map((p) => p[0]), 12, 8)) : US_CAMERA);

export function buildMonthRisk(clim, summary, hazardId, month, states, opts = {}) {
  const hz = HAZARDS[hazardId];
  const m = clim.months[month];
  const s = summary[hazardId][month];
  const name = MONTHS[month];
  const years = summary.years;
  const accent = opts.accent || '#38bdf8';
  const hook = opts.hook || `Where ${hz.short} happen in ${name}`;
  const top = s.states.slice(0, 3).map(([code, n]) => ({ name: STATES[code] || code, n }));
  const SEG = { hook: [0, 3], typical: [3, 8], greater: [8, 12.5], stats: [12.5, 20] };
  const seg = segmenter(SEG);
  const drawMap = createMapRenderer(worldStates(states), accent, opts.backdrop);
  const typical = itemsOf(m.typical);
  const greater = itemsOf(m.greater);
  const cam = areaCam(m.typical);

  const script = [
    { at: SEG.hook, text: `Where do ${hz.short === 'tornadoes' ? 'tornadoes' : `${hz.short} reports`} happen in ${name}?` },
    { at: SEG.typical, text: `Over ${years[1] - years[0] + 1} years of NOAA storm reports, three quarters of ${name}'s ${hz.title} activity fell inside this area.` },
    { at: SEG.greater, text: 'About a third of it fell in this core.' },
    { at: SEG.stats, text: `On average, the U.S. gets ${fmt1(s.perYear)} ${hz.noun} in ${name}.${top[0] ? ` ${top[0].name} averages the most, ${fmt1(top[0].n)} a year.` : ''}` },
  ];

  function draw(ctx, t) {
    const at = seg.at(t);
    drawBackground(ctx);
    drawHeader(ctx, hook, clamp01(t / 0.5), undefined, `${years[0]} to ${years[1]} average`);
    const camT = ease(clamp01((t - SEG.typical[0]) / 1.2));
    drawMap(ctx, mixCam(US_CAMERA, cam, camT), {
      layers: [
        { id: 'typical', key: String(month), items: typical, fill: () => hz.colors.typical, alpha: 0.72 * ease(clamp01((t - SEG.typical[0] - 0.4) / 0.8)) },
        { id: 'greater', key: String(month), items: greater, fill: () => hz.colors.greater, alpha: 0.72 * ease(clamp01((t - SEG.greater[0]) / 0.8)) },
      ],
    });

    const cardY = CARD_Y;
    ctx.textAlign = 'center';
    if (at === 'hook' || at === 'typical' || at === 'greater') {
      const label = at === 'greater' ? 'The core: about a third' : at === 'typical' ? 'Three quarters of the activity' : `${years[1] - years[0] + 1} years of NOAA records`;
      ctx.fillStyle = S.text;
      ctx.font = font(800, 64);
      ctx.fillText(label, W / 2, cardY + 120);
      if (at !== 'hook') {
        ctx.fillStyle = at === 'greater' ? hz.colors.greater : hz.colors.typical;
        ctx.beginPath();
        ctx.roundRect(W / 2 - 120, cardY + 160, 240, 34, 8);
        ctx.fill();
      }
    } else if (at === 'stats') {
      const local = seg.local(t, 'stats');
      ctx.fillStyle = accent;
      ctx.font = font(800, 130);
      ctx.fillText(fmt1(s.perYear * ease(clamp01(local / 1.2))), W / 2, cardY + 80);
      ctx.fillStyle = S.sub;
      ctx.font = font(600, 46);
      ctx.fillText(`${hz.noun} in an average ${name}`, W / 2, cardY + 145);
      top.forEach((st, i) => {
        const a = ease(clamp01((local - 1 - i * 0.3) / 0.6));
        ctx.globalAlpha = a;
        ctx.textAlign = 'left';
        ctx.fillStyle = S.text;
        ctx.font = font(700, 46);
        ctx.fillText(st.name, 150, cardY + 212 + i * 54);
        ctx.textAlign = 'right';
        ctx.fillStyle = accent;
        ctx.fillText(`${fmt1(st.n)} a year`, SAFE_RIGHT, cardY + 212 + i * 54);
        ctx.globalAlpha = 1;
      });
    }
    drawFooter(ctx, opts, withImagery(creditOf(years), opts.backdrop));
  }

  return { title: hook, script, duration: SEG.stats[1], draw, fileBase: `${hazardId}-risk-${name.toLowerCase()}`, preload: () => preloadBackdrop(opts.backdrop, [US_CAMERA, cam]) };
}

export function buildSeasonSweep(clim, summary, hazardId, states, opts = {}) {
  const hz = HAZARDS[hazardId];
  const years = summary.years;
  const accent = opts.accent || '#38bdf8';
  const hook = opts.hook || `${hz.title[0].toUpperCase()}${hz.title.slice(1)} season, month by month`;
  const STEP = 2;
  const SEG = { hook: [0, 3], months: [3, 3 + 12 * STEP], end: [3 + 12 * STEP, 6 + 12 * STEP] };
  const seg = segmenter(SEG);
  const drawMap = createMapRenderer(worldStates(states), accent, opts.backdrop);
  const months = clim.months.map((m) => ({ typical: itemsOf(m.typical), greater: itemsOf(m.greater) }));
  const sums = summary[hazardId];
  const peak = sums.reduce((b, x, i) => (x.perYear > sums[b].perYear ? i : b), 0);
  const topState = (i) => (sums[i].states[0] ? STATES[sums[i].states[0][0]] || sums[i].states[0][0] : 'no one state');

  const script = [{ at: SEG.hook, text: `Here's where ${hz.short === 'tornadoes' ? 'tornadoes are' : `${hz.short} reports are`} most common, month by month.` }];
  for (let i = 0; i < 12; i += 2) {
    const a = topState(i);
    const b = topState(i + 1);
    script.push({
      at: [SEG.months[0] + i * STEP, SEG.months[0] + (i + 2) * STEP],
      text: a === b ? `${MONTHS[i]} and ${MONTHS[i + 1]}: the most in ${a} both months.` : `${MONTHS[i]}: the most in ${a}. ${MONTHS[i + 1]}: ${b}.`,
    });
  }
  script.push({ at: SEG.end, text: `The peak is ${MONTHS[peak]}, with ${fmt1(sums[peak].perYear)} on average.` });

  function draw(ctx, t) {
    const at = seg.at(t);
    drawBackground(ctx);
    drawHeader(ctx, hook, clamp01(t / 0.5), undefined, `${years[0]} to ${years[1]} average`);
    const local = t - SEG.months[0];
    const i = at === 'hook' ? -1 : Math.min(11, Math.floor(local / STEP));
    const fadeIn = at === 'months' ? ease(clamp01((local - i * STEP) / 0.4)) : 1;
    const layers = [];
    const add = (idx, alpha) => {
      if (idx < 0) return;
      layers.push({ id: `t${idx % 2}`, key: String(idx), items: months[idx].typical, fill: () => hz.colors.typical, alpha: 0.72 * alpha });
      layers.push({ id: `g${idx % 2}`, key: String(idx), items: months[idx].greater, fill: () => hz.colors.greater, alpha: 0.72 * alpha });
    };
    if (i > 0 && fadeIn < 1) add(i - 1, 1 - fadeIn);
    add(i, fadeIn);
    drawMap(ctx, US_CAMERA, { layers });

    const cardY = CARD_Y;
    ctx.textAlign = 'center';
    if (i >= 0 && at !== 'end') {
      ctx.fillStyle = S.text;
      ctx.font = font(800, 110);
      ctx.fillText(MONTHS[i], W / 2, cardY + 110);
      ctx.fillStyle = accent;
      ctx.font = font(700, 52);
      ctx.fillText(`${fmt1(sums[i].perYear)} ${hz.noun} a year`, W / 2, cardY + 190);
      // Month strip.
      for (let k = 0; k < 12; k++) {
        ctx.fillStyle = k === i ? accent : 'rgba(148,163,184,0.35)';
        ctx.beginPath();
        ctx.roundRect(120 + k * 72, cardY + 230, 56, 10, 5);
        ctx.fill();
      }
    }
    if (at === 'end') {
      // The peak month, to close.
      ctx.globalAlpha = ease(clamp01(seg.local(t, 'end') / 0.6));
      ctx.fillStyle = S.text;
      ctx.font = font(800, 64);
      ctx.fillText(`Peak: ${MONTHS[peak]}`, W / 2, cardY + 110);
      ctx.fillStyle = accent;
      ctx.font = font(700, 52);
      ctx.fillText(`${fmt1(sums[peak].perYear)} ${hz.noun} a year`, W / 2, cardY + 190);
      ctx.globalAlpha = 1;
    }
    drawFooter(ctx, opts, withImagery(creditOf(years), opts.backdrop));
  }

  return { title: hook, script, duration: SEG.end[1], draw, fileBase: `${hazardId}-season-month-by-month`, preload: () => preloadBackdrop(opts.backdrop, [US_CAMERA]) };
}
