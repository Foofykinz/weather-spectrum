import { STATES } from '../warnings/history';
import {
  W, US_CAMERA, CARD_Y, clamp01, ease, fmt, toWorld, cameraFor, mixCam, boxOf, worldStates,
  createMapRenderer, drawBackground, drawHeader, drawFooter, segmenter, preloadBackdrop, withImagery, cityList, font, S,
} from './canvas';
import { cardRows, listNames, plural, inside } from './live';

// "On this day" short: one tornado from the Storm Prediction Center's
// official database (public/data/tornadoes-notable.json, built by
// scripts/build-tornadoes.mjs: (E)F3 or stronger, or deadly, since 1950).
// The database gives a start and an end point, so the track is drawn as a
// straight line between them; the real path may have curved.

const CREDIT = 'Data: NOAA/NWS Storm Prediction Center Severe Weather Database. Track drawn from start to end points.';

let dataPromise = null;
export const loadTornadoHistory = () =>
  (dataPromise ||= fetch('/data/tornadoes-notable.json').then((r) => {
    if (!r.ok) throw new Error(`Tornado history returned ${r.status}`);
    return r.json();
  }));

// [yr, mo, dy, time, tz, states, mag, inj, fat, slat, slon, elat, elon, len, wid] -> object
export function tornadoOf(row) {
  const [yr, mo, dy, time, tz, states, mag, inj, fat, slat, slon, elat, elon, len, wid] = row;
  const ef = Date.UTC(yr, mo - 1, dy) >= Date.UTC(2007, 1, 1); // EF scale from February 1, 2007
  return {
    yr, mo, dy, time, tz, states: states.split(','), mag, inj, fat, slat, slon, len, wid,
    elat: elat || slat,
    elon: elon || slon,
    rating: mag < 0 ? 'Unrated' : `${ef ? 'EF' : 'F'}${mag}`,
    key: `${yr}-${mo}-${dy}-${time}-${slat}-${slon}`,
  };
}

// Notable tornadoes on a month and day (any year): deadliest, then strongest.
export function tornadoesOn(data, mo, dy) {
  return data.tornadoes
    .filter((r) => r[1] === mo && r[2] === dy)
    .map(tornadoOf)
    .sort((a, b) => b.fat - a.fat || b.mag - a.mag || b.len - a.len || a.yr - b.yr);
}

// Distance in miles between two lon/lat points (flat approximation, fine at these scales).
const miles = (lon1, lat1, lon2, lat2) => {
  const kx = 69.17 * Math.cos(((lat1 + lat2) / 2) * (Math.PI / 180));
  return Math.hypot((lon2 - lon1) * kx, (lat2 - lat1) * 69.17);
};
// Nearest city (20,000+ people today) to the track, within 10 miles.
function nearestCity(t) {
  let best = null;
  for (const [name, st, lon, lat] of cityList() || []) {
    // Closest point on the start-end segment.
    const dx = t.elon - t.slon;
    const dy = t.elat - t.slat;
    const l2 = dx * dx + dy * dy;
    const u = l2 ? Math.max(0, Math.min(1, ((lon - t.slon) * dx + (lat - t.slat) * dy) / l2)) : 0;
    const d = miles(lon, lat, t.slon + u * dx, t.slat + u * dy);
    if (d <= 10 && (!best || d < best.d)) best = { name, st, d };
  }
  return best;
}

export function buildOnThisDay(t, dayCount, states, opts = {}) {
  if (!t) throw new Error('No (E)F3+ or deadly tornadoes are on record for this date. Try another date.');
  const accent = opts.accent || '#38bdf8';
  const date = new Date(Date.UTC(t.yr, t.mo - 1, t.dy, 12));
  const dateLabel = date.toLocaleDateString('en-US', { timeZone: 'UTC', month: 'long', day: 'numeric', year: 'numeric' });
  const weekday = date.toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'long' });
  // States: the record's, plus whichever states the start and end points fall
  // in (older multi-state records don't list every state).
  const stateAt = (lon, lat) => Object.keys(states).find((code) => inside(states[code], lon, lat));
  const codes = [...new Set([...t.states, stateAt(t.slon, t.slat), stateAt(t.elon, t.elat)].filter(Boolean))];
  const stateNames = codes.map((s) => STATES[s] || s);
  const city = nearestCity(t);
  // Times are Central Standard Time in the database (tz 3); GMT when tz is 9.
  const [hh, mm] = t.time.split(':').map(Number);
  const clock = `${((hh + 11) % 12) + 1}:${String(mm).padStart(2, '0')} ${hh < 12 ? 'AM' : 'PM'} ${t.tz === 9 ? 'GMT' : 'CST'}`;
  const wMi = Math.round((t.wid / 1760) * 10) / 10;
  const widthText = t.wid >= 880 ? `${wMi} ${wMi === 1 ? 'mile' : 'miles'}` : `${fmt(t.wid)} ${t.wid === 1 ? 'yard' : 'yards'}`;
  const hasTrack = t.len > 0 && (t.elat !== t.slat || t.elon !== t.slon);

  const SEG = { hook: [0, 3.5], track: [3.5, 10], stats: [10, 16.5] };
  if (dayCount > 1) SEG.day = [16.5, 21];
  const seg = segmenter(SEG);
  const end = SEG[seg.order[seg.order.length - 1]][1];
  const hook = opts.hook || `On this day in ${t.yr}`;

  const box = boxOf([[[t.slon, t.slat], [t.elon, t.elat]]], 1.8, 1.2, [0.35, 0.25]);
  const cam = cameraFor(box);
  const camera = (tt) => (tt < 1.6 ? US_CAMERA : mixCam(US_CAMERA, cam, ease(clamp01((tt - 1.6) / 1.8))));
  const drawMap = createMapRenderer(worldStates(states), accent, opts.backdrop);
  const from = toWorld([t.slon, t.slat]);
  const to = toWorld([t.elon, t.elat]);
  // Path width on the map: the recorded width, never thinner than a visible line.
  const widthPx = (k) => Math.max(7, ((t.wid / 1760) / 69.17) * k * 1.15);

  const deaths = t.fat ? plural(t.fat, 'person', 'people') : null;
  const script = [
    { at: SEG.hook, text: `On ${weekday}, ${dateLabel}, ${t.rating === 'Unrated' ? 'a tornado' : `an ${t.rating} tornado`} touched down in ${listNames(stateNames)}${city ? `, passing near ${city.name}, ${STATES[city.st] || city.st}` : ''}.` },
    {
      at: SEG.track,
      text: hasTrack ? `It was on the ground for ${t.len} ${t.len === 1 ? 'mile' : 'miles'}, and up to ${widthText} wide.` : `The record gives its starting point; ${t.len ? `its path was ${t.len} ${t.len === 1 ? 'mile' : 'miles'} long` : 'no path length is listed'}.`,
    },
    {
      at: SEG.stats,
      text: deaths ? `It killed ${deaths} and injured ${fmt(t.inj)}.` : t.inj ? `It injured ${plural(t.inj, 'person', 'people')}.` : 'No deaths or injuries were recorded.',
    },
  ];
  if (SEG.day) script.push({ at: SEG.day, text: `It was one of ${fmt(dayCount)} tornadoes recorded in the United States that day.` });

  function draw(ctx, tt) {
    const name = seg.at(tt);
    drawBackground(ctx);
    drawHeader(ctx, hook, clamp01(tt / 0.5), undefined, dateLabel);
    const c = camera(tt);
    const grow = ease(clamp01((tt - SEG.track[0] - 0.2) / 2.6));
    const tracks = name === 'hook' || !hasTrack ? [] : [{ from, to: [from[0] + (to[0] - from[0]) * grow, from[1] + (to[1] - from[1]) * grow], color: '#ef4444', width: widthPx(c.k) }];
    const points = [{ at: from, color: '#ffffff', r: 9 }];
    drawMap(ctx, c, { tracks, points });

    const cardY = CARD_Y;
    ctx.textAlign = 'center';
    if (name === 'hook') {
      const a = ease(clamp01((tt - 0.4) / 0.6));
      ctx.globalAlpha = a;
      ctx.fillStyle = accent;
      ctx.font = font(900, 130);
      ctx.fillText(t.rating, W / 2, cardY + 130);
      ctx.fillStyle = S.text;
      ctx.font = font(700, 56);
      ctx.fillText(dateLabel, W / 2, cardY + 215);
      ctx.fillStyle = S.muted;
      ctx.font = font(600, 40);
      ctx.fillText(city ? `Near ${city.name}, ${city.st}` : listNames(stateNames), W / 2, cardY + 280);
      ctx.globalAlpha = 1;
    } else if (name === 'track') {
      ctx.fillStyle = accent;
      ctx.font = font(800, 120);
      ctx.fillText(String(Math.round(t.len * (hasTrack ? grow : 1) * 10) / 10), W / 2, cardY + 120);
      ctx.fillStyle = S.text;
      ctx.font = font(700, 52);
      ctx.fillText('miles on the ground', W / 2, cardY + 195);
      ctx.fillStyle = S.muted;
      ctx.font = font(600, 40);
      ctx.fillText(`Up to ${widthText} wide`, W / 2, cardY + 260);
    } else if (name === 'stats') {
      const local = seg.local(tt, 'stats');
      cardRows(
        ctx,
        [
          { left: 'Rating', right: t.rating },
          { left: 'Deaths', right: fmt(t.fat) },
          { left: 'Injuries', right: fmt(t.inj) },
          { left: 'Touchdown', right: clock },
        ].map((r, i) => ({ ...r, rightColor: accent, a: ease(clamp01((local - i * 0.25) / 0.5)) })),
        cardY + 80,
        74
      );
    } else if (name === 'day') {
      ctx.fillStyle = accent;
      ctx.font = font(800, 130);
      ctx.fillText(fmt(dayCount), W / 2, cardY + 130);
      ctx.fillStyle = S.text;
      ctx.font = font(700, 52);
      ctx.fillText('tornadoes recorded that day', W / 2, cardY + 205);
    }
    drawFooter(ctx, opts, withImagery(CREDIT, opts.backdrop));
  }

  return {
    title: hook,
    script,
    duration: end,
    draw,
    fileBase: `on-this-day-${t.yr}-${String(t.mo).padStart(2, '0')}-${String(t.dy).padStart(2, '0')}-${(city?.name || t.states[0]).toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
    preload: () => preloadBackdrop(opts.backdrop, [US_CAMERA, cam]),
  };
}
