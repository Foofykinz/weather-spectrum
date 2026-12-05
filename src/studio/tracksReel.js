import { STATES } from '../warnings/history';
import {
  W, US_CAMERA, CARD_Y, clamp01, ease, fmt, toWorld, cameraFor, mixCam, boxOf, worldStates,
  createMapRenderer, drawBackground, drawHeader, drawFooter, segmenter, preloadBackdrop, withImagery, font, S,
} from './canvas';
import { cardRows, listNames, plural, zoneForStates, timeIn } from './live';
import { busiest, nearestCity, ratingColor, trackName } from './tornadoTracks';

// "Tornado tracks" Reel: every tornado of a storm day, its path drawing on in
// the order the tornadoes touched down, with a clock and running counts; then
// the strongest one up close, and the totals. Data: tornadoTracks.js (SPC's
// official record with NWS survey paths, or preliminary surveys this year).

const mi1 = (v) => Math.round(v * 10) / 10;
const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
// Numbers as they'd be said: one to nine in words, the rest as figures.
const say = (n) => (n < 10 ? WORDS[n] : fmt(n));
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

// The counts by rating as a spoken sentence: "Two were rated EF3, seven EF2,
// 53 EF1 and 23 EF0." Then deaths and injuries, if any.
function ratingSentence(ratingsDesc, deaths, injuries, all) {
  const rated = ratingsDesc.filter(([r]) => !/U$/.test(r));
  const unrated = ratingsDesc.filter(([r]) => /U$/.test(r)).reduce((k, [, v]) => k + v.n, 0);
  let text = '';
  if (rated.length) {
    const [first, ...rest] = rated;
    const one = first[1].n === 1;
    text = `${cap(say(first[1].n))} ${one ? 'was' : 'were'} rated ${first[0]}`;
    const more = rest.map(([r, v]) => `${say(v.n)} ${r}`);
    if (more.length === 1) text += ` and ${more[0]}`;
    else if (more.length) text += `, ${more.slice(0, -1).join(', ')} and ${more[more.length - 1]}`;
    text += '.';
  }
  if (unrated) text += ` ${cap(say(unrated))} ${unrated === 1 ? "wasn't" : "weren't"} given a rating.`;
  if (deaths || injuries) {
    const parts = [deaths ? `killed ${say(deaths)} ${deaths === 1 ? 'person' : 'people'}` : null, injuries ? `injured ${say(injuries)} ${injuries === 1 ? 'person' : 'people'}` : null].filter(Boolean);
    text += ` ${all ? 'Together they' : 'In this area they'} ${parts.join(' and ')}.`;
  }
  return text.trim();
}
// "1 mile", "1.5 miles", "1 yard" (one only for exactly one).
const miles = (n) => `${n} ${n === 1 ? 'mile' : 'miles'}`;
const widthText = (yd) => (yd >= 880 ? miles(mi1(yd / 1760)) : `${fmt(yd)} ${yd === 1 ? 'yard' : 'yards'}`);
const ratingWidth = (mag) => [6, 7, 8.5, 10, 12, 13.5][Math.max(0, mag)];

// Counts by rating as bars: chip, rating, a bar as long as its share of the
// biggest count, and the count. rows: [{ label, n, color }].
function ratingBars(ctx, rows, y0, step, max, a = () => 1) {
  rows.forEach((r, i) => {
    const y = y0 + i * step;
    ctx.globalAlpha = a(i);
    ctx.fillStyle = r.color;
    ctx.beginPath();
    ctx.roundRect(80, y - 26, 30, 30, 7);
    ctx.fill();
    ctx.textAlign = 'left';
    ctx.fillStyle = S.text;
    ctx.font = font(800, 42);
    ctx.fillText(r.label, 126, y);
    const w = Math.max(8, 520 * (max ? r.n / max : 0));
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.beginPath();
    ctx.roundRect(260, y - 24, 520, 26, 13);
    ctx.fill();
    ctx.fillStyle = r.color;
    ctx.beginPath();
    ctx.roundRect(260, y - 24, w, 26, 13);
    ctx.fill();
    ctx.textAlign = 'right';
    ctx.fillStyle = S.text;
    ctx.font = font(800, 42);
    ctx.fillText(fmt(r.n), 900, y);
    ctx.globalAlpha = 1;
  });
}

// The first `f` (0..1) of a path, measured along it.
function partOf(pts, f) {
  if (f >= 1) return pts;
  if (f <= 0 || pts.length < 2) return pts.slice(0, 1);
  const seg = [];
  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    seg.push(d);
    total += d;
  }
  let want = total * f;
  const out = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    if (want <= seg[i - 1]) {
      const k = seg[i - 1] ? want / seg[i - 1] : 0;
      out.push([pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * k, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * k]);
      return out;
    }
    want -= seg[i - 1];
    out.push(pts[i]);
  }
  return out;
}

// busiestOnly: just the area with the most tornadoes (else all of them).
export function buildTracksReel(data, states, opts = {}, busiestOnly = false) {
  const { tornadoes: all, official, start, days } = data;
  if (!all.length) throw new Error(official ? 'No tornadoes in the official record for this date.' : 'No surveyed tornadoes for this date yet. Surveys can take a few days to appear.');
  const list = (busiestOnly ? busiest(all) : all).slice().sort((a, b) => a.utc - b.utc);
  const total = all.length;
  const n = list.length;
  const accent = opts.accent || '#38bdf8';
  const stateCodes = list.flatMap((t) => (t.states.length ? t.states : []));
  const zone = zoneForStates(stateCodes.length ? stateCodes : ['OK']);
  const timeOnly = timeIn(zone);
  // With more than one day, the day goes in front ("Fri 9:08 PM CDT"), so the clock never seems to run backwards.
  const at = (d) => (days > 1 ? `${new Date(d).toLocaleDateString('en-US', { timeZone: zone, weekday: 'short' })} ${timeOnly(d)}` : timeOnly(d));
  const top = list.slice().sort((a, b) => b.mag - a.mag || b.fat - a.fat || b.len - a.len)[0];
  const deaths = list.reduce((s, t) => s + t.fat, 0);
  const injuries = list.reduce((s, t) => s + t.inj, 0);
  const longest = list.reduce((a, t) => (t.len > a.len ? t : a), list[0]);
  const byRating = new Map();
  for (const t of list) byRating.set(t.rating, { mag: t.mag, n: (byRating.get(t.rating)?.n || 0) + 1 });
  const ratingsDesc = [...byRating.entries()].sort((a, b) => b[1].mag - a[1].mag);
  const stateNames = [...new Set(stateCodes)].map((s) => STATES[s] || s);
  // "Kentwood-Tylertown" (its survey name), or "near Norman, OK".
  const named = (t) => trackName(t.name);
  const place = (t) => {
    if (named(t)) return named(t);
    const c = nearestCity(t.path);
    return c ? `near ${c.name}, ${c.st}` : t.states.map((s) => STATES[s] || s).join(' and ');
  };
  const dateText = start.toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
  const lastDay = new Date(start.getTime() + (days - 1) * 86400e3);
  // "May 20, 2013" or "March 14 and 15, 2025" (or "March 31 and April 1, 2025").
  const md = (d, month = true) => d.toLocaleDateString('en-US', { timeZone: 'UTC', month: month ? 'long' : undefined, day: 'numeric' });
  const sameMonth = start.getUTCMonth() === lastDay.getUTCMonth();
  const shortDate =
    days === 1
      ? start.toLocaleDateString('en-US', { timeZone: 'UTC', month: 'long', day: 'numeric', year: 'numeric' })
      : `${md(start)}${days > 2 ? ` to ` : ' and '}${sameMonth ? md(lastDay, false) : md(lastDay)}, ${lastDay.getUTCFullYear()}`;
  const when = days === 1 ? dateText : `${start.toLocaleDateString('en-US', { timeZone: 'UTC', month: 'long', day: 'numeric' })} to ${lastDay.toLocaleDateString('en-US', { timeZone: 'UTC', month: 'long', day: 'numeric', year: 'numeric' })}`;

  const P = Math.max(9, Math.min(16, 8 + n * 0.12)); // drawing time grows with the count
  const SEG = { hook: [0, 3.5], play: [3.5, 3.5 + P], top: [3.5 + P, 9.5 + P], sum: [9.5 + P, 14.5 + P] };
  const seg = segmenter(SEG);
  const hook = opts.hook || (n === 1 ? 'Tornado track' : `${fmt(n)} tornado tracks`);

  const areaCam = cameraFor(boxOf(list.map((t) => t.path), 2.2, 1.5, [0.45, 0.3]));
  const topCam = cameraFor(boxOf([top.path], 0.9, 0.6, [0.25, 0.18]));
  const camera = (t) => {
    if (t < SEG.play[0]) return US_CAMERA;
    if (t < SEG.top[0]) return mixCam(US_CAMERA, areaCam, ease(clamp01((t - SEG.play[0]) / 1.4)));
    if (t < SEG.sum[0]) return mixCam(areaCam, topCam, ease(clamp01((t - SEG.top[0]) / 1.3)));
    return mixCam(topCam, areaCam, ease(clamp01((t - SEG.sum[0]) / 1.3)));
  };
  // When each path draws: in touchdown order across the drawing time, each
  // taking longer the longer its path.
  const first = list[0].utc;
  const span = Math.max(1, list[n - 1].utc - first);
  const drawFrom = SEG.play[0] + 1.4;
  const drawSpan = P - 1.4 - 1.6;
  const startAt = list.map((t) => drawFrom + (n === 1 ? 0 : ((t.utc - first) / span) * drawSpan));
  const dur = list.map((t) => 0.5 + Math.min(1.1, t.len / 40));
  const world = list.map((t) => t.path.map(toWorld));
  const clockAt = (t) => new Date(first + span * clamp01((t - drawFrom) / drawSpan));
  const drawMap = createMapRenderer(worldStates(states), accent, opts.backdrop);
  const hex = (a) => Math.round(a * 255).toString(16).padStart(2, '0');

  const script = [
    {
      at: SEG.hook,
      // Short, for the first seconds; where they were comes next.
      // Current-year counts are from preliminary surveys, and the line says so.
      text: official
        ? `${plural(total, 'tornado', 'tornadoes')} touched down ${days === 1 ? `on ${shortDate}` : shortDate}.`
        : `Preliminary NWS surveys show ${plural(total, 'tornado', 'tornadoes')} ${days === 1 ? `on ${shortDate}` : shortDate}.`,
    },
    {
      at: SEG.play,
      text: `${n === total ? "Here's every track" : `Here are the ${fmt(n)} in this area`}${stateNames.length > 3 ? `, across ${fmt(stateNames.length)} states, the most in ${listNames(stateNames.slice(0, 3))},` : stateNames.length ? `, across ${listNames(stateNames)},` : ''} in the order they touched down.`,
    },
    {
      at: SEG.top,
      text: `The strongest was ${named(top) ? `the ${named(top)} ${top.rating}` : `${/^E?F[0-9]/.test(top.rating) ? `an ${top.rating}` : 'a tornado'} ${place(top)}`}${top.len ? `, on the ground for ${miles(mi1(top.len))}` : ''}${top.wid ? ` and up to ${widthText(top.wid)} wide` : ''}.${top.fat ? ` It killed ${say(top.fat)} ${top.fat === 1 ? 'person' : 'people'}.` : ''}`,
    },
    {
      at: SEG.sum,
      text: ratingSentence(ratingsDesc, deaths, injuries, n === total),
    },
  ];

  function draw(ctx, t) {
    const name = seg.at(t);
    drawBackground(ctx);
    drawHeader(ctx, hook, clamp01(t / 0.5), undefined, when);
    const focus = name === 'top';
    const paths = [];
    // Weaker first so stronger paths sit on top; the strongest last of all.
    const order = list.map((_, i) => i).sort((a, b) => list[a].mag - list[b].mag || (list[a] === top) - (list[b] === top));
    for (const i of order) {
      const f = name === 'hook' ? 0 : name === 'play' ? clamp01((t - startAt[i]) / dur[i]) : 1;
      if (f <= 0) continue;
      const isTop = list[i] === top;
      const dim = focus && !isTop;
      paths.push({ pts: partOf(world[i], f), color: `${ratingColor(list[i].mag)}${dim ? hex(0.35) : 'ff'}`, width: ratingWidth(list[i].mag) + (isTop && focus ? 3 : 0) });
    }
    // One label only: the strongest tornado, in its close-up.
    const tags = name === 'top' ? [{ at: toWorld(top.path[Math.floor(top.path.length / 2)]), text: `${top.rating}${named(top) ? ` ${named(top)}` : ''}`, color: ratingColor(top.mag) }] : [];
    drawMap(ctx, camera(t), { paths, tags });

    const cardY = CARD_Y;
    ctx.textAlign = 'center';
    if (name === 'hook') {
      const a = ease(clamp01((t - 0.4) / 0.6));
      ctx.globalAlpha = a;
      ctx.fillStyle = accent;
      ctx.font = font(800, 140);
      ctx.fillText(fmt(n * ease(clamp01((t - 0.3) / 2))), W / 2, cardY + 130);
      ctx.fillStyle = S.text;
      ctx.font = font(700, 52);
      ctx.fillText(n === 1 ? 'tornado' : 'tornadoes', W / 2, cardY + 205);
      ctx.fillStyle = S.muted;
      ctx.font = font(600, 40);
      ctx.fillText(when, W / 2, cardY + 268, 1000);
      ctx.globalAlpha = 1;
    } else if (name === 'play') {
      let shown = 0;
      const counts = new Map();
      list.forEach((tt, i) => {
        if (t >= startAt[i]) {
          shown++;
          counts.set(tt.rating, (counts.get(tt.rating) || 0) + 1);
        }
      });
      ctx.fillStyle = accent;
      ctx.font = font(800, 76);
      ctx.fillText(at(clockAt(t)), W / 2, cardY + 84);
      const maxN = Math.max(...ratingsDesc.map(([, v]) => v.n));
      ratingBars(ctx, ratingsDesc.slice(0, 4).map(([r, v]) => ({ label: r, n: counts.get(r) || 0, color: ratingColor(v.mag) })), cardY + 156, 58, maxN);
    } else if (name === 'top') {
      const a = ease(clamp01((t - SEG.top[0] - 0.4) / 0.6));
      ctx.globalAlpha = a;
      ctx.fillStyle = ratingColor(top.mag);
      ctx.font = font(900, 120);
      ctx.fillText(top.rating, W / 2, cardY + 115);
      ctx.fillStyle = S.text;
      ctx.font = font(700, 48);
      ctx.fillText(place(top), W / 2, cardY + 185, 1000);
      ctx.fillStyle = S.sub;
      ctx.font = font(600, 40);
      ctx.fillText([top.len ? `${mi1(top.len)} mi long` : null, top.wid ? `${widthText(top.wid)} wide` : null].filter(Boolean).join(', '), W / 2, cardY + 245, 1000);
      if (top.fat || top.inj) {
        ctx.fillStyle = '#fca5a5';
        ctx.fillText([top.fat ? plural(top.fat, 'death') : null, top.inj ? plural(top.inj, 'injury', 'injuries') : null].filter(Boolean).join(', '), W / 2, cardY + 300, 1000);
      }
      ctx.globalAlpha = 1;
    } else {
      const local = seg.local(t, 'sum');
      const maxN = Math.max(...ratingsDesc.map(([, v]) => v.n));
      ratingBars(ctx, ratingsDesc.slice(0, 4).map(([r, v]) => ({ label: r, n: v.n, color: ratingColor(v.mag) })), cardY + 70, 62, maxN, (i) => ease(clamp01((local - i * 0.25) / 0.5)));
      ctx.globalAlpha = ease(clamp01((local - 1.2) / 0.6));
      ctx.fillStyle = S.sub;
      ctx.font = font(600, 38);
      ctx.fillText(
        [longest.len ? `Longest: ${mi1(longest.len)} mi` : null, deaths ? plural(deaths, 'death') : null].filter(Boolean).join('  ·  '),
        W / 2,
        cardY + 60 + Math.min(4, ratingsDesc.length) * 62 + 20,
        1000
      );
      ctx.globalAlpha = 1;
    }
    const unsurveyed = list.filter((x) => !x.surveyed).length;
    drawFooter(
      ctx,
      opts,
      withImagery(
        official
          ? `Data: NOAA/NWS SPC tornado record. Paths: NWS damage surveys${unsurveyed ? `; ${unsurveyed} drawn start to end` : ''}.`
          : 'Data: NWS damage surveys (preliminary).',
        opts.backdrop
      )
    );
  }

  return {
    title: hook,
    script,
    duration: SEG.sum[1],
    draw,
    fileBase: `tornado-tracks-${start.toISOString().slice(0, 10)}`,
    warnings: data.warnings,
    preload: () => preloadBackdrop(opts.backdrop, [US_CAMERA, areaCam, topCam]),
  };
}
