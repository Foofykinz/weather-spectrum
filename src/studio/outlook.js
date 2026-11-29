import { STATES } from '../warnings/history';
import { CATEGORIES, DEFAULT_FILL } from '../broadcast/spc';
import {
  W, US_CAMERA, CARD_Y, clamp01, ease, toWorld, ringsOf, cameraFor, mixCam, boxOf, worldStates,
  createMapRenderer, drawBackground, drawHeader, drawFooter, segmenter, preloadBackdrop, withImagery, cityList, font, S,
} from './canvas';
import { listNames, cardRows, inside, zoneForStates, timeIn, pointIn } from './live';

// "Severe risk" short from the Storm Prediction Center's convective outlook
// (src/broadcast/spc.js, the same files as the broadcast page). Categories,
// colors and probabilities are SPC's own. Cities in a risk are the cities of
// public/data/cities.json whose center falls inside the risk area.

const CAT = Object.fromEntries(CATEGORIES.map((c) => [c.id, c]));
const CREDIT = 'Data: NOAA/NWS Storm Prediction Center convective outlook.';
const an = (word) => (/^[AEIOU]/i.test(word) ? 'an' : 'a');

// outlook: fetchOutlook(day) result; day: 1, 2 or 3.
export function buildOutlook(outlook, day, states, opts = {}) {
  if (!outlook?.features?.length) throw new Error("The Storm Prediction Center's outlook couldn't be loaded.");
  const top = outlook.top;
  if (!top || top.level < 1) throw new Error('No severe risk in this outlook (general thunderstorms only).');
  const accent = opts.accent || '#38bdf8';
  const colorOf = (f) => f.properties.fill || DEFAULT_FILL[f.properties.LABEL];
  const severe = outlook.features.filter((f) => CAT[f.properties.LABEL].level >= 1);
  const topFeats = outlook.features.filter((f) => f.properties.LABEL === top.id);
  const levelOf = (lon, lat) =>
    outlook.features.reduce((best, f) => (CAT[f.properties.LABEL].level > best && inside(ringsOf(f.geometry), lon, lat) ? CAT[f.properties.LABEL].level : best), -1);
  const cities = [];
  for (const [name, st, lon, lat, pop] of cityList() || []) {
    const level = levelOf(lon, lat);
    if (level >= 1) cities.push({ name, st, pop, level });
  }
  const topCities = cities.filter((c) => c.level === top.level).slice(0, 4);
  const stCount = new Map();
  for (const c of cities.filter((c) => c.level === top.level)) stCount.set(c.st, (stCount.get(c.st) || 0) + 1);
  if (!stCount.size) for (const c of cities) stCount.set(c.st, (stCount.get(c.st) || 0) + 1);
  const topStates = [...stCount.entries()].sort((a, b) => b[1] - a[1]).map(([st]) => STATES[st] || st);
  const zone = zoneForStates(cities.map((c) => c.st));
  const at = timeIn(zone);
  const dayName = outlook.valid ? new Date(outlook.valid).toLocaleDateString('en-US', { timeZone: zone, weekday: 'long' }) : null;
  const longDate = outlook.valid ? new Date(outlook.valid).toLocaleDateString('en-US', { timeZone: zone, weekday: 'long', month: 'long', day: 'numeric' }) : '';
  const when = day === 1 ? 'today' : day === 2 ? 'tomorrow' : `on ${dayName}`;
  const present = CATEGORIES.filter((c) => c.level >= 1 && outlook.features.some((f) => f.properties.LABEL === c.id));
  const probs = day === 1 ? outlook.probs : null;
  const hazardRows = probs
    ? [
        { label: 'Tornado', p: probs.tornado },
        { label: 'Damaging wind', p: probs.wind },
        { label: 'Large hail', p: probs.hail },
      ].filter((r) => r.p?.pct > 0)
    : [];

  const SEG = { hook: [0, 4], areas: [4, 10], levels: [10, 15] };
  if (hazardRows.length) SEG.hazards = [15, 21.5];
  const seg = segmenter(SEG);
  const end = SEG[seg.order[seg.order.length - 1]][1];
  const hook = opts.hook || `${top.name} for severe storms ${when}`;

  const sevCam = cameraFor(boxOf(severe.flatMap((f) => ringsOf(f.geometry)), 8, 5, [0.8, 0.6]));
  const topCam = cameraFor(boxOf(topFeats.flatMap((f) => ringsOf(f.geometry)), 5, 3.4, [0.8, 0.6]));
  const camera = (t) => {
    if (t < SEG.hook[1]) return mixCam(US_CAMERA, sevCam, ease(clamp01((t - 1.2) / 1.6)));
    if (t < SEG.areas[1]) return mixCam(sevCam, topCam, ease(clamp01((t - SEG.areas[0]) / 1.3)));
    if (t < SEG.levels[1]) return mixCam(topCam, sevCam, ease(clamp01((t - SEG.levels[0]) / 1.3)));
    return sevCam;
  };
  const drawMap = createMapRenderer(worldStates(states), accent, opts.backdrop);
  // Lowest category first, so higher ones sit on top.
  const items = outlook.features
    .slice()
    .sort((a, b) => CAT[a.properties.LABEL].level - CAT[b.properties.LABEL].level)
    .map((f) => ({ color: colorOf(f), rings: ringsOf(f.geometry).map((r) => r.map(toWorld)) }));
  const hex2 = (a) => Math.round(a * 255).toString(16).padStart(2, '0');

  const script = [
    { at: SEG.hook, text: `The Storm Prediction Center has ${an(top.name)} ${top.name}, level ${top.level} of 5, for severe storms ${when}.` },
    {
      at: SEG.areas,
      text: `The ${top.name} covers parts of ${topStates.length <= 5 ? listNames(topStates) : `${topStates.length} states, the most in ${listNames(topStates.slice(0, 3))}`}.${topCities.length ? ` Cities in it include ${listNames(topCities.map((c) => c.name))}.` : ''}`,
    },
    { at: SEG.levels, text: present.length > 1 ? `Around it ${present.length > 2 ? 'are' : 'is'} ${present.length > 2 ? `${listNames(present.filter((c) => c !== top).reverse().map((c) => c.short))} Risk areas` : `${an(present.find((c) => c !== top).name)} ${present.find((c) => c !== top).name} area`}.` : `That's the only severe risk area ${when}.` },
  ];
  if (SEG.hazards) {
    // "In the highest areas, there's a 15 percent chance of a tornado within 25
    // miles of any point, 45 percent for damaging wind and 30 percent for large hail."
    const word = { Tornado: 'a tornado', 'Damaging wind': 'damaging wind', 'Large hail': 'large hail' };
    const [h0, ...hRest] = hazardRows;
    const more = hRest.map((r) => `${r.p.pct} percent for ${word[r.label]}`);
    const sig = hazardRows.some((r) => r.label === 'Tornado' && r.p.significant);
    script.push({
      at: SEG.hazards,
      text: `In the highest areas, there's a ${h0.p.pct} percent chance of ${word[h0.label]} within 25 miles of any point${more.length ? `, ${more.length > 1 ? `${more.slice(0, -1).join(', ')} and ${more[more.length - 1]}` : more[0]}` : ''}.${sig ? ' SPC also outlines an area where strong tornadoes, EF2 or stronger, are possible.' : ''}`,
    });
  }

  function draw(ctx, t) {
    const name = seg.at(t);
    drawBackground(ctx);
    drawHeader(ctx, hook, clamp01(t / 0.5), undefined, longDate);
    const grow = ease(clamp01((t - 0.4) / 1.2));
    drawMap(ctx, camera(t), {
      layers: [
        {
          id: 'outlook',
          key: 'outlook',
          items,
          fill: (f) => `${f.color}${hex2(0.5)}`,
          stroke: (f) => f.color,
          alpha: grow,
        },
      ],
      // The top risk named on the map; every level's name while they're listed.
      tags:
        name === 'levels'
          ? present.map((c) => {
              const f = outlook.features.filter((x) => x.properties.LABEL === c.id).sort((a, b) => ringsOf(b.geometry).flat().length - ringsOf(a.geometry).flat().length)[0];
              return { at: toWorld(pointIn(ringsOf(f.geometry))), text: c.short, color: DEFAULT_FILL[c.id] };
            })
          : name === 'areas' && seg.local(t, 'areas') > 1.3
            ? [{ at: toWorld(pointIn(ringsOf(topFeats[0].geometry))), text: `${top.name} (${top.level} of 5)`, color: DEFAULT_FILL[top.id] }]
            : [],
    });

    const cardY = CARD_Y;
    ctx.textAlign = 'center';
    if (name === 'hook') {
      const a = ease(clamp01((t - 0.6) / 0.6));
      ctx.globalAlpha = a;
      ctx.fillStyle = DEFAULT_FILL[top.id];
      ctx.font = font(800, 96);
      ctx.fillText(top.name, W / 2, cardY + 120);
      ctx.fillStyle = S.text;
      ctx.font = font(700, 54);
      ctx.fillText(`Level ${top.level} of 5`, W / 2, cardY + 200);
      ctx.fillStyle = S.muted;
      ctx.font = font(600, 40);
      ctx.fillText(longDate, W / 2, cardY + 265);
      ctx.globalAlpha = 1;
    } else if (name === 'areas') {
      const local = seg.local(t, 'areas');
      ctx.fillStyle = S.muted;
      ctx.font = font(600, 40);
      ctx.fillText(topCities.length ? `In the ${top.name}` : 'Includes parts of', W / 2, cardY + 50);
      const rows = (topCities.length ? topCities.map((c) => `${c.name}, ${c.st}`) : topStates.slice(0, 4)).map((left, i) => ({
        left,
        color: topCities.length ? DEFAULT_FILL[top.id] : null,
        a: ease(clamp01((local - 0.3 - i * 0.25) / 0.5)),
      }));
      cardRows(ctx, rows, cardY + 122, 64);
    } else if (name === 'levels') {
      const local = seg.local(t, 'levels');
      cardRows(
        ctx,
        present
          .slice()
          .reverse()
          .slice(0, 4)
          .map((c, i) => ({ color: DEFAULT_FILL[c.id], left: c.name, right: `${c.level} of 5`, a: ease(clamp01((local - i * 0.25) / 0.5)) })),
        cardY + 80
      );
    } else if (name === 'hazards') {
      const local = seg.local(t, 'hazards');
      ctx.fillStyle = S.muted;
      ctx.font = font(600, 38);
      ctx.fillText('Chance within 25 miles of a point', W / 2, cardY + 50);
      cardRows(
        ctx,
        hazardRows.map((r, i) => ({ left: r.label, right: `${r.p.pct}%`, rightColor: accent, a: ease(clamp01((local - 0.2 - i * 0.3) / 0.5)) })),
        cardY + 130,
        74
      );
    }
    drawFooter(ctx, opts, withImagery(`${CREDIT}${outlook.issued ? ` Issued ${at(outlook.issued)}.` : ''}`, opts.backdrop));
  }

  const stamp = outlook.issued ? new Date(outlook.issued).toISOString().slice(0, 13).replace(/[^0-9]/g, '') : 'latest';
  return { title: hook, script, duration: end, draw, fileBase: `severe-outlook-day${day}-${stamp}`, preload: () => preloadBackdrop(opts.backdrop, [US_CAMERA, sevCam, topCam]) };
}
