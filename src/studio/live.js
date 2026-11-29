import { STATES } from '../warnings/history';
import {
  W, US_CAMERA, CARD_Y, SAFE_RIGHT, clamp01, ease, fmt, toWorld, ringsOf, cameraFor, mixCam, boxOf, worldStates,
  createMapRenderer, drawBackground, drawHeader, drawFooter, segmenter, preloadBackdrop, withImagery, cityList, font, S,
} from './canvas';

// Shorts from the warnings in effect right now: the NWS API's active
// warnings, as the radar page shows them (src/radar/providers/warnings.js).
// Every shape, time and tag is the issuing office's own. Cities "under a
// warning" are the cities of public/data/cities.json (20,000+ people) whose
// center falls inside a warning polygon.

const CREDIT = 'Data: NOAA/NWS active warnings.';
export const listNames = (a) => (a.length > 2 ? `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}` : a.join(' and '));
export const plural = (n, one, many = `${one}s`) => `${fmt(n)} ${n === 1 ? one : many}`;

// Time zone for the times shown: the one most of the warned states use.
const ZONES = {
  'America/New_York': 'ME NH VT MA RI CT NY NJ PA DE MD DC VA WV OH MI IN KY GA FL SC NC',
  'America/Chicago': 'AL MS LA AR TN MO IA MN WI IL OK KS NE SD ND TX',
  'America/Denver': 'MT WY CO NM UT ID',
  'America/Phoenix': 'AZ',
  'America/Los_Angeles': 'WA OR CA NV',
};
const ZONE_OF = Object.fromEntries(Object.entries(ZONES).flatMap(([z, s]) => s.split(' ').map((st) => [st, z])));

// "Tulsa, OK; Creek, OK" -> [{ name: 'Tulsa', st: 'OK' }, ...]
const areasOf = (w) =>
  (w.area || '')
    .split(';')
    .map((a) => a.trim().match(/^(.*),\s*([A-Z]{2})$/))
    .filter(Boolean)
    .map((m) => ({ name: m[1], st: m[2] }));
const statesOf = (w) => [...new Set(areasOf(w).map((a) => a.st))];

// codes: state codes, repeated as often as they count.
export function zoneForStates(codes) {
  const n = new Map();
  for (const st of codes) if (ZONE_OF[st]) n.set(ZONE_OF[st], (n.get(ZONE_OF[st]) || 0) + 1);
  return [...n.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || 'America/Chicago';
}
const zoneFor = (warnings) => zoneForStates(warnings.flatMap(statesOf));
// A warning's end (or any time) in the time zone of its area, for the picker.
export const warningTime = (w, d = w.ends) => timeIn(zoneFor([w]))(d);
export const timeIn = (zone) => (d) => new Date(d).toLocaleTimeString('en-US', { timeZone: zone, hour: 'numeric', minute: '2-digit', timeZoneName: 'short' });

// Point in polygon (lon/lat), even-odd over all rings.
// (Each shape's bounding box is cached, so points far from it are ruled out at once.)
const boxes = new WeakMap();
export function inside(rings, lon, lat) {
  let b = boxes.get(rings);
  if (!b) {
    b = [Infinity, Infinity, -Infinity, -Infinity];
    for (const ring of rings)
      for (const [x, y] of ring) {
        if (x < b[0]) b[0] = x;
        if (y < b[1]) b[1] = y;
        if (x > b[2]) b[2] = x;
        if (y > b[3]) b[3] = y;
      }
    boxes.set(rings, b);
  }
  if (lon < b[0] || lon > b[2] || lat < b[1] || lat > b[3]) return false;
  let hit = false;
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i];
      const [xj, yj] = ring[j];
      if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) hit = !hit;
    }
  }
  return hit;
}
// A spot inside a shape (lon/lat rings) for a label: the middle of its box if
// that's inside, else the middle of its largest ring's box, else a point on it.
export function pointIn(rings) {
  if (!rings?.length) return null;
  const mid = (rs) => {
    let a = [Infinity, Infinity, -Infinity, -Infinity];
    for (const r of rs) for (const [x, y] of r) a = [Math.min(a[0], x), Math.min(a[1], y), Math.max(a[2], x), Math.max(a[3], y)];
    return [(a[0] + a[2]) / 2, (a[1] + a[3]) / 2];
  };
  const m = mid(rings);
  if (inside(rings, m[0], m[1])) return m;
  const big = rings.reduce((b, r) => (r.length > b.length ? r : b), rings[0]);
  const m2 = mid([big]);
  if (inside(rings, m2[0], m2[1])) return m2;
  return big[Math.floor(big.length / 2)];
}
// Cities inside any of these warnings, largest first, with the most urgent warning covering each.
function citiesIn(warnings) {
  const out = [];
  for (const [name, st, lon, lat, pop] of cityList() || []) {
    let best = null;
    for (const w of warnings) if ((!best || w.type.rank < best.type.rank) && inside(ringsOf(w.geometry), lon, lat)) best = w;
    if (best) out.push({ name, st, pop, w: best });
  }
  return out;
}

// Dangers in the warning's own tags, in words.
function tagsOf(w) {
  const out = [];
  const ev = w.type.event;
  if (w.tornadoThreat === 'CATASTROPHIC') out.push({ text: 'Tornado emergency', say: 'This is a tornado emergency.' });
  else if (w.tornadoThreat === 'CONSIDERABLE') out.push({ text: 'Particularly dangerous situation', say: 'It is tagged as a particularly dangerous situation.' });
  if (w.floodThreat === 'CATASTROPHIC') out.push({ text: 'Flash flood emergency', say: 'This is a flash flood emergency.' });
  else if (w.floodThreat === 'CONSIDERABLE') out.push({ text: 'Considerable flash flooding', say: 'The damage threat is considerable.' });
  if (w.stormThreat === 'DESTRUCTIVE') out.push({ text: 'Destructive storm', say: 'The storm is tagged as destructive.' });
  if (w.tornado === 'OBSERVED') out.push({ text: 'Tornado observed', say: 'The warning says a tornado has been observed.' });
  else if (w.tornado === 'RADAR INDICATED') out.push({ text: 'Radar indicated rotation', say: 'Radar indicates rotation.' });
  else if (w.tornado === 'POSSIBLE' && ev !== 'Tornado Warning') out.push({ text: 'Tornado possible', say: 'A tornado is possible.' });
  if (w.wind) {
    const mph = String(w.wind).replace(/\s*MPH/i, ' mph');
    out.push({ text: `Wind gusts to ${mph}`, say: `Wind gusts up to ${mph.replace('mph', 'miles per hour')}.` });
  }
  if (w.hail && parseFloat(w.hail) > 0) {
    const inches = parseFloat(w.hail);
    out.push({ text: `Hail up to ${inches} in`, say: `Hail up to ${inches} ${inches === 1 ? 'inch' : 'inches'}.` });
  }
  return out;
}

const warningLayer = (items, fade = () => false) => ({
  id: 'live',
  key: items.map((w) => w.key).join(',') + fade.key,
  items,
  fill: (w) => `${w.type.color}${fade(w) ? '1f' : '59'}`,
  stroke: (w) => `${w.type.color}${fade(w) ? '55' : 'ff'}`,
});

export function cardRows(ctx, rows, y0, step = 84) {
  rows.forEach((r, i) => {
    const y = y0 + i * step;
    ctx.globalAlpha = r.a ?? 1;
    if (r.color) {
      ctx.fillStyle = r.color;
      ctx.beginPath();
      ctx.roundRect(140, y - 30, 34, 34, 7);
      ctx.fill();
    }
    ctx.textAlign = 'left';
    ctx.fillStyle = S.text;
    ctx.font = font(700, 50);
    ctx.fillText(r.left, r.color ? 196 : 140, y);
    if (r.right != null) {
      ctx.textAlign = 'right';
      ctx.fillStyle = r.rightColor || S.sub;
      ctx.fillText(r.right, SAFE_RIGHT, y);
    }
    ctx.globalAlpha = 1;
  });
}

// ---------- Everything in effect right now

// warnings: active warnings (src/radar/providers/warnings.js shape); asOf: when they were loaded.
export function buildLiveNow(warnings, states, opts = {}, asOf = new Date()) {
  if (!warnings.length) throw new Error('No warnings of these types are in effect right now.');
  const zone = zoneFor(warnings);
  const at = timeIn(zone);
  const n = warnings.length;
  const accent = opts.accent || '#38bdf8';
  const byType = new Map();
  for (const w of warnings) byType.set(w.type.event, (byType.get(w.type.event) || 0) + 1);
  const typeRows = [...byType.entries()]
    .map(([ev, c]) => ({ type: warnings.find((w) => w.type.event === ev).type, c }))
    .sort((a, b) => a.type.rank - b.type.rank);
  const stCount = new Map();
  for (const w of warnings) for (const st of statesOf(w)) if (STATES[st]) stCount.set(st, (stCount.get(st) || 0) + 1);
  const topStates = [...stCount.entries()].sort((a, b) => b[1] - a[1]).map(([st]) => STATES[st]);
  const tor = warnings.filter((w) => w.type.event === 'Tornado Warning');
  const observed = tor.filter((w) => w.tornado === 'OBSERVED').length;
  const pds = tor.filter((w) => w.tornadoThreat === 'CONSIDERABLE').length;
  const emerg = tor.filter((w) => w.tornadoThreat === 'CATASTROPHIC').length;

  const SEG = { hook: [0, 3.5], types: [3.5, 9.5], places: [9.5, 15.5] };
  if (tor.length) SEG.tornado = [15.5, 21.5];
  const seg = segmenter(SEG);
  const end = SEG[seg.order[seg.order.length - 1]][1];
  const hook = opts.hook || (tor.length ? `${plural(tor.length, 'tornado warning')} in effect` : `${plural(n, 'weather warning')} in effect`);

  // Where to look: the busiest area (tornado warnings count triple), so one
  // warning far away doesn't shrink everything to the whole-country view.
  const mid = (w) => {
    const b = boxOf(ringsOf(w.geometry), 0, 0, [0, 0]);
    return [(b.w + b.e) / 2, (b.s + b.n) / 2];
  };
  const weight = (w) => (w.type.event === 'Tornado Warning' ? 3 : 1);
  const near = (a, b) => Math.abs(a[0] - b[0]) < 7 && Math.abs(a[1] - b[1]) < 4.5;
  const mids = warnings.map(mid);
  let best = 0;
  let bestScore = -1;
  mids.forEach((m, i) => {
    const score = warnings.reduce((sum, w, j) => sum + (near(m, mids[j]) ? weight(w) : 0), 0);
    if (score > bestScore) [best, bestScore] = [i, score];
  });
  const cluster = warnings.filter((w, j) => near(mids[best], mids[j]));
  // Cities in the area on screen first, then elsewhere.
  const inCluster = citiesIn(cluster);
  const cities = [...inCluster, ...citiesIn(warnings).filter((c) => !inCluster.some((d) => d.name === c.name && d.st === c.st))].slice(0, 4);
  const allCam = cameraFor(boxOf(cluster.flatMap((w) => ringsOf(w.geometry)), 4, 2.8, [0.6, 0.45]));
  const torMid = tor.length ? tor.reduce((b, w) => (warnings.indexOf(w) >= 0 && near(mids[best], mid(w)) ? w : b), tor[0]) : null;
  const torNear = tor.filter((w) => near(mid(torMid || w), mid(w)));
  const torCam = tor.length ? cameraFor(boxOf(torNear.flatMap((w) => ringsOf(w.geometry)), 2.4, 1.7, [0.4, 0.3])) : allCam;
  // The whole country while the count runs, then in to the busiest area.
  const camera = (t) => {
    if (t < SEG.hook[1]) return US_CAMERA;
    if (t < SEG.types[1]) return mixCam(US_CAMERA, allCam, ease(clamp01((t - SEG.types[0]) / 1.4)));
    if (SEG.tornado && t >= SEG.tornado[0]) return mixCam(allCam, torCam, ease(clamp01((t - SEG.tornado[0]) / 1.2)));
    return allCam;
  };
  const drawMap = createMapRenderer(worldStates(states), accent, opts.backdrop);
  const items = warnings
    .slice()
    .sort((a, b) => b.type.rank - a.type.rank) // most urgent drawn last, on top
    .map((w) => ({ ...w, rings: ringsOf(w.geometry).map((r) => r.map(toWorld)) }));
  const notTor = (w) => w.type.event !== 'Tornado Warning';
  notTor.key = 'tor';
  const none = () => false;
  none.key = '';

  const where = !topStates.length ? '' : topStates.length > 3 ? ` across ${fmt(topStates.length)} states, the most in ${listNames(topStates.slice(0, 3))}` : ` in ${listNames(topStates)}`;
  const script = [
    { at: SEG.hook, text: `As of ${at(asOf)}, the National Weather Service has ${plural(n, 'warning')} in effect${where}.` },
    { at: SEG.types, text: `That's ${listNames(typeRows.map((r) => plural(r.c, r.type.event.toLowerCase())))}.` },
    {
      at: SEG.places,
      text: cities.length ? `Cities under a warning right now include ${listNames(cities.map((c) => c.name))}.` : `${n === 1 ? 'The warning covers' : 'The warnings cover'} parts of ${listNames(topStates.slice(0, 4))}.`,
    },
  ];
  if (SEG.tornado) {
    const extra = [observed ? `${fmt(observed)} for a tornado that has been observed` : null, pds ? `${fmt(pds)} tagged particularly dangerous` : null, emerg ? `${fmt(emerg)} ${emerg === 1 ? 'is a tornado emergency' : 'are tornado emergencies'}` : null].filter(Boolean);
    script.push({ at: SEG.tornado, text: `There ${tor.length === 1 ? 'is' : 'are'} ${plural(tor.length, 'tornado warning')} right now${extra.length ? `: ${listNames(extra)}` : ''}. If you're in a warning, take shelter now.` });
  }

  function draw(ctx, t) {
    const name = seg.at(t);
    drawBackground(ctx);
    drawHeader(ctx, hook, clamp01(t / 0.5), undefined, `As of ${at(asOf)}`);
    const shown = Math.ceil(items.length * ease(clamp01((t - 0.3) / 1.6)));
    drawMap(ctx, camera(t), { layers: [{ ...warningLayer(items, name === 'tornado' ? notTor : none), shown }] });

    const cardY = CARD_Y;
    ctx.textAlign = 'center';
    if (name === 'hook') {
      ctx.fillStyle = accent;
      ctx.font = font(800, 150);
      ctx.fillText(fmt(n * ease(clamp01((t - 0.3) / 1.8))), W / 2, cardY + 140);
      ctx.fillStyle = S.text;
      ctx.font = font(700, 54);
      ctx.fillText(n === 1 ? 'warning in effect' : 'warnings in effect', W / 2, cardY + 220);
      ctx.fillStyle = S.muted;
      ctx.font = font(600, 40);
      ctx.fillText(`as of ${at(asOf)}`, W / 2, cardY + 285);
    } else if (name === 'types') {
      const local = seg.local(t, 'types');
      cardRows(
        ctx,
        typeRows.slice(0, 4).map((r, i) => ({ color: r.type.color, left: r.type.short, right: fmt(r.c), a: ease(clamp01((local - i * 0.25) / 0.5)) })),
        cardY + 80
      );
    } else if (name === 'places') {
      const local = seg.local(t, 'places');
      ctx.fillStyle = S.muted;
      ctx.font = font(600, 40);
      ctx.fillText(cities.length ? 'Under a warning now' : 'Warnings in', W / 2, cardY + 50);
      const rows = cities.length
        ? cities.map((c, i) => ({ color: c.w.type.color, left: `${c.name}, ${c.st}`, a: ease(clamp01((local - 0.2 - i * 0.25) / 0.5)) }))
        : topStates.slice(0, 4).map((s, i) => ({ left: s, a: ease(clamp01((local - 0.2 - i * 0.25) / 0.5)) }));
      cardRows(ctx, rows, cardY + 122, 64);
    } else if (name === 'tornado') {
      const local = seg.local(t, 'tornado');
      ctx.fillStyle = '#ff3b3b';
      ctx.font = font(800, 120);
      ctx.fillText(fmt(tor.length), W / 2, cardY + 120);
      ctx.fillStyle = S.text;
      ctx.font = font(800, 56);
      ctx.fillText(tor.length === 1 ? 'tornado warning' : 'tornado warnings', W / 2, cardY + 195);
      const lines = [observed ? `${fmt(observed)} tornado observed` : null, pds ? `${fmt(pds)} particularly dangerous` : null, emerg ? `${fmt(emerg)} tornado emergency` : null].filter(Boolean);
      ctx.font = font(700, 44);
      lines.slice(0, 2).forEach((l, i) => {
        ctx.globalAlpha = ease(clamp01((local - 0.6 - i * 0.3) / 0.5));
        ctx.fillStyle = '#fca5a5';
        ctx.fillText(l, W / 2, cardY + 265 + i * 58);
        ctx.globalAlpha = 1;
      });
    }
    drawFooter(ctx, opts, withImagery(`${CREDIT} As of ${at(asOf)}.`, opts.backdrop));
  }

  const stamp = new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .format(asOf)
    .replace(/[^0-9]+/g, '-');
  return { title: hook, script, duration: end, draw, fileBase: `warnings-${stamp}`, preload: () => preloadBackdrop(opts.backdrop, [US_CAMERA, allCam, torCam]) };
}

// ---------- One warning

export function buildLiveOne(w, states, opts = {}, asOf = new Date()) {
  if (!w) throw new Error('Pick a warning.');
  const zone = zoneFor([w]);
  const at = timeIn(zone);
  const accent = opts.accent || '#38bdf8';
  const ev = w.type.event;
  const tags = tagsOf(w);
  const cities = citiesIn([w]).slice(0, 4);
  const areas = areasOf(w);
  const byState = new Map();
  for (const a of areas) byState.set(a.st, [...(byState.get(a.st) || []), a.name]);
  // "Tulsa and Creek counties in Oklahoma", "Palm Beach County, Florida"
  const unit = (st, one) => (st === 'LA' ? (one ? 'Parish' : 'parishes') : one ? 'County' : 'counties');
  const countyPhrase = [...byState.entries()]
    .map(([st, names]) =>
      names.length === 1
        ? `${names[0]} ${unit(st, true)}, ${STATES[st] || st}`
        : `${listNames(names.slice(0, 4))}${names.length > 4 ? ' and other' : ''} ${unit(st)} in ${STATES[st] || st}`
    )
    .join('; ');
  // "NWS Miami FL" -> "The National Weather Service in Miami, Florida"
  const office = (w.office || '').replace(/^NWS (.*) ([A-Z]{2})$/, (m, city, st) => `The National Weather Service in ${city}, ${STATES[st] || st}`) || 'The National Weather Service';

  const SEG = { hook: [0, 3.5], places: [3.5, 9.5] };
  if (tags.length) SEG.threats = [9.5, 15.5];
  const seg = segmenter(SEG);
  const end = SEG[seg.order[seg.order.length - 1]][1];
  const hook = opts.hook || `${ev} until ${at(w.ends)}`;

  const cam = cameraFor(boxOf(ringsOf(w.geometry), 1.2, 0.8, [0.3, 0.22]));
  const camera = (t) => mixCam(US_CAMERA, cam, ease(clamp01((t - 0.4) / 1.6)));
  const drawMap = createMapRenderer(worldStates(states), accent, opts.backdrop);
  const item = { ...w, rings: ringsOf(w.geometry).map((r) => r.map(toWorld)) };
  const none = () => false;
  none.key = '';

  const script = [
    { at: SEG.hook, text: `${office} has issued ${/^[AEIOU]/i.test(ev) ? 'an' : 'a'} ${ev.toLowerCase()}${countyPhrase ? ` for ${countyPhrase}` : ''}, until ${at(w.ends)}.` },
    {
      at: SEG.places,
      // Marine and some other warnings list areas without counties; then the area as the NWS wrote it.
      text: cities.length
        ? `It includes ${listNames(cities.map((c) => c.name))}.`
        : countyPhrase || byState.size
          ? `It covers parts of ${countyPhrase || listNames([...byState.keys()].map((st) => STATES[st] || st))}.`
          : `It covers ${(w.area || 'the warned area').split(';').map((x) => x.trim()).slice(0, 2).join(' and ')}.`,
    },
  ];
  if (SEG.threats) script.push({ at: SEG.threats, text: tags.map((g) => g.say).join(' ') });

  function draw(ctx, t) {
    const name = seg.at(t);
    drawBackground(ctx);
    drawHeader(ctx, hook, clamp01(t / 0.5), undefined, `Issued ${at(w.sent)}`);
    const tag = t > 2 ? [{ at: toWorld(pointIn(ringsOf(w.geometry))), text: `${w.type.short} until ${at(w.ends).replace(/ [A-Z]{3,4}$/, '')}`, color: w.type.color }] : [];
    drawMap(ctx, camera(t), { layers: [{ ...warningLayer([item], none), shown: t > 1.2 ? 1 : 0 }], tags: tag });

    const cardY = CARD_Y;
    ctx.textAlign = 'center';
    if (name === 'hook') {
      const a = ease(clamp01((t - 0.4) / 0.6));
      ctx.globalAlpha = a;
      ctx.fillStyle = w.type.color;
      ctx.font = font(800, 84);
      ctx.fillText(ev, W / 2, cardY + 120);
      ctx.fillStyle = S.text;
      ctx.font = font(700, 54);
      ctx.fillText(`until ${at(w.ends)}`, W / 2, cardY + 200);
      ctx.fillStyle = S.muted;
      ctx.font = font(600, 38);
      ctx.fillText(`Issued ${at(w.sent)}`, W / 2, cardY + 262);
      ctx.globalAlpha = 1;
    } else if (name === 'places') {
      const local = seg.local(t, 'places');
      ctx.fillStyle = S.muted;
      ctx.font = font(600, 40);
      ctx.fillText('Includes', W / 2, cardY + 50);
      const areaName = (a) => `${a.name}${/(City|County|Parish)/.test(a.name) ? '' : ` ${unit(a.st, true)}`}, ${a.st}`;
      const rows = (cities.length ? cities.map((c) => `${c.name}, ${c.st}`) : areas.length ? areas.slice(0, 4).map(areaName) : (w.area || '').split(';').map((x) => x.trim()).filter(Boolean).slice(0, 3)).map((left, i) => ({ left, a: ease(clamp01((local - 0.2 - i * 0.25) / 0.5)) }));
      cardRows(ctx, rows, cardY + 122, 64);
    } else if (name === 'threats') {
      const local = seg.local(t, 'threats');
      cardRows(
        ctx,
        tags.slice(0, 4).map((g, i) => ({ color: w.type.color, left: g.text, a: ease(clamp01((local - i * 0.3) / 0.5)) })),
        cardY + 80,
        78
      );
    }
    drawFooter(ctx, opts, withImagery(`${CREDIT} As of ${at(asOf)}.`, opts.backdrop));
  }

  return { title: hook, script, duration: end, draw, fileBase: `${ev.toLowerCase().replace(/\s+/g, '-')}-${(areas[0]?.name || 'area').toLowerCase().replace(/[^a-z0-9]+/g, '-')}`, preload: () => preloadBackdrop(opts.backdrop, [US_CAMERA, cam]) };
}
