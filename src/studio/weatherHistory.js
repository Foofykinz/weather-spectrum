import { STATES } from '../warnings/history';
import {
  W, US_CAMERA, CARD_Y, clamp01, ease, fmt, toWorld, cameraFor, mixCam, boxOf, worldStates,
  createMapRenderer, drawBackground, drawHeader, drawFooter, segmenter, preloadBackdrop, withImagery, cityList, font, S,
} from './canvas';
import { cardRows, listNames, plural, zoneForStates, timeIn } from './live';
import { loadTornadoHistory, tornadoesOn } from './history';

// "On this day" beyond tornadoes: notable weather from NOAA's Storm Events
// Database (1996 on) and NHC hurricane landfalls (1900 on), built by
// scripts/build-weather-history.mjs into public/data/weather-history/MM.json.
// Deaths, injuries and damage are NOAA's own figures (damage in dollars of
// that year, as recorded). Counties are shaded only where NOAA logged the
// event by county; events logged by forecast zone show as their states'
// outlines.

const monthCache = new Map();
export const loadWeatherMonth = (mo) => {
  const key = String(mo).padStart(2, '0');
  if (!monthCache.has(key))
    monthCache.set(
      key,
      fetch(`/data/weather-history/${key}.json`).then((r) => {
        if (!r.ok) throw new Error(`Weather history returned ${r.status}`);
        return r.json();
      })
    );
  return monthCache.get(key);
};

// Event kind -> what to call it, and its color on the map.
const KIND = {
  'Hurricane (Typhoon)': ['Hurricane', '#e11d48'],
  'Tropical Storm': ['Tropical storm', '#f97316'],
  'Tropical Depression': ['Tropical depression', '#f59e0b'],
  'Storm Surge/Tide': ['Storm surge', '#0ea5e9'],
  Blizzard: ['Blizzard', '#e0f2fe'],
  'Ice Storm': ['Ice storm', '#a5f3fc'],
  'Winter Storm': ['Winter storm', '#bfdbfe'],
  'Winter Weather': ['Winter weather', '#bfdbfe'],
  'Heavy Snow': ['Heavy snow', '#dbeafe'],
  'Lake-Effect Snow': ['Lake-effect snow', '#dbeafe'],
  'Flash Flood': ['Flash flooding', '#22c55e'],
  Flood: ['Flooding', '#16a34a'],
  'Heavy Rain': ['Heavy rain', '#22c55e'],
  'Coastal Flood': ['Coastal flooding', '#0ea5e9'],
  'Lakeshore Flood': ['Lakeshore flooding', '#0ea5e9'],
  'Excessive Heat': ['Extreme heat', '#ef4444'],
  Heat: ['Heat wave', '#f97316'],
  Wildfire: ['Wildfire', '#f97316'],
  'Thunderstorm Wind': ['Damaging thunderstorm winds', '#3b82f6'],
  Hail: ['Giant hail', '#22c55e'],
  Tornado: ['Tornado outbreak', '#ef4444'],
  'High Wind': ['High winds', '#60a5fa'],
  'Strong Wind': ['Strong winds', '#60a5fa'],
  'Extreme Cold/Wind Chill': ['Extreme cold', '#a78bfa'],
  'Cold/Wind Chill': ['Bitter cold', '#a78bfa'],
  'Frost/Freeze': ['Hard freeze', '#a78bfa'],
  Lightning: ['Deadly lightning', '#facc15'],
  'Dust Storm': ['Dust storm', '#d6a96b'],
  Avalanche: ['Avalanche', '#e0f2fe'],
  'Debris Flow': ['Debris flows', '#a16207'],
  'High Surf': ['High surf', '#0ea5e9'],
  Tsunami: ['Tsunami', '#0ea5e9'],
};
const kindName = (k) => (KIND[k] || [k])[0];
// With "a" or "an" where the name needs one: "a blizzard", "an ice storm", but "flooding".
const ARTICLE = /^(Hurricane|Tropical|Blizzard|Ice storm|Winter storm|Heat wave|Wildfire|Tornado outbreak|Dust storm|Avalanche|Tsunami|Hard freeze)/;
const kindPhrase = (k) => {
  const n = kindName(k);
  return ARTICLE.test(n) ? `${/^[AEIOU]/i.test(n) ? 'an' : 'a'} ${n.toLowerCase()}` : n.toLowerCase();
};
// NOAA's event type, as words: "Hurricane (Typhoon)" -> "Hurricane", "Cold/Wind Chill" -> "Cold and wind chill".
const typeName = (t) => t.replace(' (Typhoon)', '').replace('/Wind Chill', ' and wind chill').replace('/Freeze', ' and freeze').replace('/Tide', ' and tide');
const kindColor = (k) => (KIND[k] || [null, '#38bdf8'])[1];
const money = (d) => (d >= 1e9 ? `$${Math.round(d / 1e8) / 10} billion` : d >= 1e6 ? `$${Math.round(d / 1e5) / 10} million` : `$${fmt(d)}`);
const md = (iso) => iso.slice(5);
const dateOf = (iso) => new Date(`${iso}T12:00:00Z`);
const longDate = (iso, wd = false) => dateOf(iso).toLocaleDateString('en-US', { timeZone: 'UTC', weekday: wd ? 'long' : undefined, month: 'long', day: 'numeric', year: 'numeric' });

// Everything notable on a month and day: tornadoes, episodes (that began that
// day, or were under way on it if they lasted 5 days or less), hurricane
// landfalls. -> [{ key, kind, year, label, deaths, damage, item }]
export async function historyOn(mo, dy) {
  const [tor, month] = await Promise.all([loadTornadoHistory(), loadWeatherMonth(mo)]);
  const target = `${String(mo).padStart(2, '0')}-${String(dy).padStart(2, '0')}`;
  const out = [];
  for (const t of tornadoesOn(tor, mo, dy)) {
    const d = `${t.yr}-${String(t.mo).padStart(2, '0')}-${String(t.dy).padStart(2, '0')}`;
    out.push({ key: `t:${t.key}`, type: 'tornado', year: t.yr, deaths: t.fat, damage: 0, label: `${t.rating} tornado, ${t.states.join('/')}`, item: t, dayCount: tor.dayCounts[d] });
  }
  for (const e of month.episodes) {
    const span = (dateOf(e.end) - dateOf(e.d)) / 86400e3;
    const y = e.d.slice(0, 4);
    const onDay = md(e.d) === target || (span <= 4 && `${y}-${target}` > e.d && `${y}-${target}` <= e.end);
    if (onDay) out.push({ key: `e:${e.d}:${e.states.join('')}:${e.kind}:${e.deaths}`, type: 'episode', year: +y, deaths: e.deaths, damage: e.damage, label: `${kindName(e.kind)}, ${e.states.join('/')}`, item: e });
  }
  // Episodes that began the month before but ran into this date.
  if (dy <= 5) {
    const prev = await loadWeatherMonth(mo === 1 ? 12 : mo - 1);
    for (const e of prev.episodes) {
      const span = (dateOf(e.end) - dateOf(e.d)) / 86400e3;
      const day = `${e.end.slice(0, 4)}-${target}`;
      if (span <= 4 && e.d < day && day <= e.end) out.push({ key: `e:${e.d}:${e.states.join('')}:${e.kind}:${e.deaths}`, type: 'episode', year: +e.end.slice(0, 4), deaths: e.deaths, damage: e.damage, label: `${kindName(e.kind)}, ${e.states.join('/')}`, item: e });
    }
  }
  for (const h of month.hurricanes) {
    if (md(h.d) === target) out.push({ key: `h:${h.id}:${h.time}`, type: 'hurricane', year: +h.d.slice(0, 4), deaths: 0, damage: 0, label: `${h.name ? `Hurricane ${h.name}` : 'Hurricane'} landfall, Cat ${h.cat}, ${h.state}`, item: h });
  }
  // Biggest first: deaths, then damage, then hurricanes and stronger tornadoes.
  // Keys unique, so picking one never selects another with the same summary.
  const seen = new Map();
  for (const x of out) {
    const n = seen.get(x.key) || 0;
    seen.set(x.key, n + 1);
    if (n) x.key = `${x.key}#${n}`;
  }
  const weight = (x) => x.deaths * 1e12 + x.damage + (x.type === 'hurricane' ? 5e9 + x.item.cat * 1e9 : 0) + (x.type === 'tornado' ? x.item.mag * 1e8 : 0);
  return out.sort((a, b) => weight(b) - weight(a) || b.year - a.year);
}

// Nearest city (20,000+ people) and which way the point lies from it: "60 miles southeast of New Orleans".
const DIRS = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'];
// Only well-known cities (100,000+, ranked by metro area) as reference points.
function fromCity(lon, lat, maxMiles = 120) {
  let best = null;
  for (const [name, st, clon, clat, pop] of cityList() || []) {
    if (pop < 100000) continue;
    const kx = 69.17 * Math.cos(((lat + clat) / 2) * (Math.PI / 180));
    const dx = (lon - clon) * kx;
    const dy = (lat - clat) * 69.17;
    const d = Math.hypot(dx, dy);
    if (d <= maxMiles && (!best || d < best.d)) best = { name, st, d, dx, dy };
  }
  if (!best) return null;
  if (best.d < 8) return { ...best, text: `near ${best.name}` };
  const ang = (Math.atan2(best.dx, best.dy) * 180) / Math.PI;
  const dir = DIRS[Math.round(((ang + 360) % 360) / 45) % 8];
  return { ...best, text: `about ${Math.round(best.d / 5) * 5} miles ${dir} of ${best.name}` };
}

// ---------- A Storm Events episode

// shapes: Map(ugc -> rings [lat, lon]) from loadShapes(), for county shading.
export function buildEpisodeDay(e, shapes, states, opts = {}) {
  const accent = opts.accent || '#38bdf8';
  const color = kindColor(e.kind);
  const name = kindName(e.kind);
  const year = e.d.slice(0, 4);
  const multi = e.end !== e.d;
  const stateNames = e.states.map((s) => STATES[s] || s);
  const counties = e.ugcs.map((u) => shapes?.get(u)).filter(Boolean).map((rings) => rings.map((r) => r.map(([la, lo]) => [lo, la])));
  const zoneStates = e.zoneStates.filter((s) => states[s]);
  const areaRings = [...counties.flat(), ...e.pts.map(([lo, la]) => [[lo, la]]), ...zoneStates.flatMap((s) => states[s])];
  const cam = areaRings.length ? cameraFor(boxOf(areaRings, 3, 2.2, [0.6, 0.45])) : US_CAMERA;
  const top = Object.entries(e.types).sort((a, b) => b[1] - a[1]).slice(0, 3);
  const dateText = multi ? `${dateOf(e.d).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'long', day: 'numeric' })}-${dateOf(e.end).toLocaleDateString('en-US', { timeZone: 'UTC', month: e.end.slice(5, 7) === e.d.slice(5, 7) ? undefined : 'long', day: 'numeric' })}, ${year}` : longDate(e.d);

  const rows = [
    e.deaths ? { left: 'Deaths', right: fmt(e.deaths) } : null,
    e.injuries ? { left: 'Injuries', right: fmt(e.injuries) } : null,
    e.damage >= 1e6 ? { left: 'Damage', right: money(e.damage).replace(' billion', 'B').replace(' million', 'M') } : null,
    e.hail ? { left: 'Largest hail', right: `${e.hail} in` } : null,
    e.wind ? { left: 'Strongest wind', right: `${e.wind} mph` } : null,
  ].filter(Boolean);

  const SEG = { hook: [0, 3.5], area: [3.5, 10], stats: [10, 16.5] };
  const seg = segmenter(SEG);
  const hook = opts.hook || `On this day in ${year}`;
  const drawMap = createMapRenderer(worldStates(states), accent, opts.backdrop);
  const camera = (t) => (t < 1.6 ? US_CAMERA : mixCam(US_CAMERA, cam, ease(clamp01((t - 1.6) / 1.8))));
  const countyItems = counties.map((rings) => ({ rings: rings.map((r) => r.map(toWorld)) }));
  const zoneItems = zoneStates.map((s) => ({ rings: states[s].map((r) => r.map(toWorld)) }));
  const pts = e.pts.map(([lo, la, type]) => ({ at: toWorld([lo, la]), color: kindColor(type), r: 8 }));
  const hex = (a) => Math.round(a * 255).toString(16).padStart(2, '0');

  const parts = [e.deaths ? plural(e.deaths, 'death') : null, e.injuries ? plural(e.injuries, 'injury', 'injuries') : null, e.damage >= 1e6 ? `${money(e.damage)} in damage (${year} dollars)` : null].filter(Boolean);
  const facts = parts.length ? [`NOAA's records list ${listNames(parts)}`] : [];
  const script = [
    { at: SEG.hook, text: `${multi ? `From ${dateText.replace('-', ' to ')}` : `On ${longDate(e.d, true)}`}, ${kindPhrase(e.kind)} hit ${listNames(stateNames.slice(0, 4))}${stateNames.length > 4 ? ` and ${plural(stateNames.length - 4, 'other state')}` : ''}.` },
    {
      at: SEG.area,
      text: `NOAA's Storm Events Database logged ${listNames(top.map(([t, n]) => plural(n, `${typeName(t).toLowerCase()} report`)))}.`,
    },
    { at: SEG.stats, text: facts.length ? `${facts.join(', ')}.` : [e.hail ? `Hail up to ${e.hail} inches.` : '', e.wind ? `Winds up to ${e.wind} miles per hour.` : ''].join(' ').trim() },
  ];

  function draw(ctx, t) {
    const at = seg.at(t);
    drawBackground(ctx);
    drawHeader(ctx, hook, clamp01(t / 0.5), undefined, dateText);
    const grow = ease(clamp01((t - 1.4) / 1.6));
    drawMap(ctx, camera(t), {
      layers: [
        { id: 'zones', key: 'z', items: zoneItems, fill: () => `${color}${hex(0.12)}`, stroke: () => color, lineWidth: 2.5, alpha: grow },
        { id: 'counties', key: 'c', items: countyItems, fill: () => `${color}${hex(0.5)}`, stroke: () => `${color}${hex(0.9)}`, lineWidth: 1.2, alpha: grow },
      ],
      points: t > 2 ? pts : [],
    });
    const cardY = CARD_Y;
    ctx.textAlign = 'center';
    if (at === 'hook') {
      ctx.globalAlpha = ease(clamp01((t - 0.4) / 0.6));
      ctx.fillStyle = color;
      ctx.font = font(800, name.length > 16 ? 72 : 96);
      ctx.fillText(name, W / 2, cardY + 120, 1000);
      ctx.fillStyle = S.text;
      ctx.font = font(700, 50);
      ctx.fillText(dateText, W / 2, cardY + 200, 1000);
      ctx.fillStyle = S.muted;
      ctx.font = font(600, 40);
      ctx.fillText(listNames(stateNames.slice(0, 3)) + (stateNames.length > 3 ? ` and ${stateNames.length - 3} more` : ''), W / 2, cardY + 262, 1000);
      ctx.globalAlpha = 1;
    } else if (at === 'area') {
      const local = seg.local(t, 'area');
      ctx.fillStyle = S.muted;
      ctx.font = font(600, 38);
      ctx.fillText('Reports logged', W / 2, cardY + 50);
      cardRows(ctx, top.map(([tp, n], i) => ({ color: kindColor(tp), left: typeName(tp), right: fmt(n), a: ease(clamp01((local - 0.2 - i * 0.25) / 0.5)) })), cardY + 125, 70);
    } else {
      const local = seg.local(t, 'stats');
      cardRows(ctx, rows.slice(0, 4).map((r, i) => ({ ...r, rightColor: accent, a: ease(clamp01((local - i * 0.25) / 0.5)) })), cardY + 80, 74);
    }
    drawFooter(ctx, opts, withImagery(`Data: NOAA NCEI Storm Events Database.${counties.length ? ' Shaded: counties with reports.' : ''}${zoneStates.length ? ' Outlined: states with zone reports.' : ''}`, opts.backdrop));
  }
  return {
    title: hook,
    script,
    duration: SEG.stats[1],
    draw,
    fileBase: `on-this-day-${e.d}-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
    preload: () => preloadBackdrop(opts.backdrop, [US_CAMERA, cam]),
  };
}

// ---------- A hurricane landfall

// Tropical storm or weaker, then Categories 1-5.
const CAT_COLORS = ['#38bdf8', '#facc15', '#fb923c', '#ef4444', '#ec4899', '#a855f7'];
const catOfKt = (kt) => (kt >= 137 ? 5 : kt >= 113 ? 4 : kt >= 96 ? 3 : kt >= 83 ? 2 : kt >= 64 ? 1 : 0);

export function buildLandfall(h, states, opts = {}) {
  const accent = opts.accent || '#38bdf8';
  const title = h.name ? `Hurricane ${h.name}` : `A Category ${h.cat} hurricane`;
  const zone = zoneForStates([h.state]);
  const when = new Date(Date.UTC(+h.d.slice(0, 4), +h.d.slice(5, 7) - 1, +h.d.slice(8, 10), +h.time.slice(0, 2), +h.time.slice(2)));
  const at = timeIn(zone);
  const near = fromCity(h.at[0], h.at[1]);
  const stName = STATES[h.state] || h.state;
  // The track from 3 days before landfall to 1 day after.
  const idx = h.track.findIndex((p) => p[3] >= `${h.d.replace(/-/g, '')}${h.time}`);
  const lo = Math.max(0, idx - 12);
  const hi = Math.min(h.track.length, idx + 5);
  const track = h.track.slice(lo, hi);
  const cam = cameraFor(boxOf([track.map(([x, y]) => [x, y])], 8, 5.5, [1.5, 1.1]));
  const landIdx = idx - lo;

  const SEG = { hook: [0, 3.5], track: [3.5, 11], stats: [11, 17] };
  const seg = segmenter(SEG);
  const hook = opts.hook || `On this day in ${h.d.slice(0, 4)}`;
  const drawMap = createMapRenderer(worldStates(states), accent, opts.backdrop);
  const camera = (t) => (t < 1.4 ? US_CAMERA : mixCam(US_CAMERA, cam, ease(clamp01((t - 1.4) / 1.8))));
  const segs = track.slice(1).map((p, i) => ({ from: toWorld(track[i]), to: toWorld(p), color: CAT_COLORS[catOfKt(Math.max(track[i][2], p[2]))] }));

  const script = [
    { at: SEG.hook, text: `On ${longDate(h.d, true)}, ${title} made landfall in ${stName} as a Category ${h.cat} hurricane${near ? `, ${near.text}` : ''}.` },
    { at: SEG.track, text: `Here's its track, from the National Hurricane Center's best-track record, colored by strength.` },
    { at: SEG.stats, text: `At landfall its maximum sustained winds were ${h.windMph} miles per hour${h.pressure ? `, with a central pressure of ${h.pressure} millibars` : ''}.` },
  ];

  function draw(ctx, t) {
    const name = seg.at(t);
    drawBackground(ctx);
    drawHeader(ctx, hook, clamp01(t / 0.5), undefined, longDate(h.d));
    const grow = clamp01((t - SEG.track[0] + 0.2) / 5.5);
    const n = name === 'hook' ? 0 : Math.ceil(segs.length * grow);
    const shownSegs = segs.slice(0, n).map((s) => ({ ...s, width: 7 }));
    const points = n >= landIdx ? [{ at: toWorld(h.at), color: '#ffffff', r: 12 }] : [];
    const tags = n >= landIdx && name !== 'hook' ? [{ at: toWorld(h.at), text: `Landfall: Category ${h.cat}`, color: CAT_COLORS[h.cat] }] : [];
    drawMap(ctx, camera(t), { tracks: shownSegs, points, tags });
    const cardY = CARD_Y;
    ctx.textAlign = 'center';
    if (name === 'hook') {
      ctx.globalAlpha = ease(clamp01((t - 0.4) / 0.6));
      ctx.fillStyle = CAT_COLORS[h.cat];
      ctx.font = font(800, title.length > 18 ? 76 : 92);
      ctx.fillText(title, W / 2, cardY + 120, 1000);
      ctx.fillStyle = S.text;
      ctx.font = font(700, 50);
      ctx.fillText(`Category ${h.cat} landfall, ${stName}`, W / 2, cardY + 200, 1000);
      ctx.fillStyle = S.muted;
      ctx.font = font(600, 40);
      ctx.fillText(longDate(h.d), W / 2, cardY + 262);
      ctx.globalAlpha = 1;
    } else if (name === 'track') {
      cardRows(
        ctx,
        [0, 1, 2, 3, 4, 5].filter((c) => track.some((p) => catOfKt(p[2]) === c)).reverse().map((c) => ({ color: CAT_COLORS[c], left: c ? `Category ${c}` : 'Tropical storm or weaker' })),
        cardY + 60,
        56
      );
    } else {
      const local = seg.local(t, 'stats');
      cardRows(
        ctx,
        [
          { left: 'Category', right: String(h.cat) },
          { left: 'Winds', right: `${h.windMph} mph` },
          h.pressure ? { left: 'Pressure', right: `${h.pressure} mb` } : null,
          { left: 'Landfall', right: at(when) },
        ]
          .filter(Boolean)
          .map((r, i) => ({ ...r, rightColor: accent, a: ease(clamp01((local - i * 0.25) / 0.5)) })),
        cardY + 80,
        74
      );
    }
    drawFooter(ctx, opts, withImagery('Data: NOAA National Hurricane Center HURDAT2 best track. Winds are 1-minute sustained.', opts.backdrop));
  }
  return {
    title: hook,
    script,
    duration: SEG.stats[1],
    draw,
    fileBase: `on-this-day-${h.d}-${(h.name || 'hurricane').toLowerCase()}-landfall`,
    preload: () => preloadBackdrop(opts.backdrop, [US_CAMERA, cam]),
  };
}
