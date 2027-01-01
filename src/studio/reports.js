import { STATES } from '../warnings/history';
import {
  W, US_CAMERA, CARD_Y, clamp01, ease, fmt, toWorld, cameraFor, mixCam, boxOf, worldStates,
  createMapRenderer, drawBackground, drawHeader, drawFooter, segmenter, preloadBackdrop, withImagery, font, S,
} from './canvas';
import { cardRows, zoneForStates, timeIn, plural, listNames } from './live';
import { fetchBuffered } from '../utils/fetchTimeout.js';
import { IEM } from '../utils/iem.js';

// "Storm reports" short: the tornado, hail and wind reports NWS offices
// logged for one storm day (12Z to 12Z, as the Storm Prediction Center counts
// days), from the Iowa Environmental Mesonet's archive of NWS Local Storm
// Reports. Reports are preliminary, and one storm can be reported more than
// once, so the counts are reports, not storms.

const LSR = `${IEM}/geojson/lsr.geojson`;
export const LSR_CAP = 10000;
const KINDS = {
  TORNADO: { id: 'tornado', label: 'Tornado', color: '#ef4444', r: 11 },
  'TSTM WND GST': { id: 'wind', label: 'Wind', color: '#3b82f6', r: 8 },
  'TSTM WND DMG': { id: 'wind', label: 'Wind', color: '#3b82f6', r: 8 },
  HAIL: { id: 'hail', label: 'Hail', color: '#22c55e', r: 8 },
};
const CREDIT = 'Data: NWS local storm reports via Iowa Environmental Mesonet. Preliminary; one storm can be reported more than once.';

// The storm day (12Z to 12Z) containing `at`, or the one before with back = 1.
export function stormDay(at = new Date(), back = 0) {
  const d = new Date(at);
  const start = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 12) - (d.getUTCHours() < 12 ? 86400e3 : 0) - back * 86400e3;
  return { start: new Date(start), end: new Date(start + 86400e3) };
}

export async function loadStormReports({ start, end }, { signal } = {}) {
  const iso = (d) => d.toISOString().slice(0, 16) + 'Z';
  const res = await fetchBuffered(`${LSR}?sts=${iso(start)}&ets=${iso(end)}`, { signal });
  if (!res.ok) throw new Error(`Storm reports returned ${res.status}`);
  const json = await res.json();
  // The service stops at 10,000 reports (of every kind) without saying so: a list that
  // reached it may be missing reports, so its counts would be wrong.
  if ((json.features || []).length >= LSR_CAP) throw Object.assign(new Error(`The storm report service returned its limit of ${LSR_CAP.toLocaleString('en-US')} reports for these times, so the list may be incomplete. Choose a shorter time.`), { code: 'TRUNCATED' });
  return (json.features || [])
    .map((f) => f.properties)
    .filter((p) => KINDS[p.typetext] && Number.isFinite(p.lon) && Number.isFinite(p.lat))
    .map((p) => ({ ...p, kind: KINDS[p.typetext], time: new Date(p.valid), mag: parseFloat(p.magnitude) }))
    .sort((a, b) => a.time - b.time);
}

// "3 NE Mangum" -> "near Mangum", "Mangum" -> "in Mangum"
const placeOf = (r) => {
  const m = /^\d+(\.\d+)?\s+[NSEW]{1,3}\s+(.*)$/.exec(r.city || '');
  return `${m ? 'near' : 'in'} ${m ? m[2] : r.city}, ${STATES[r.st || r.state] || r.st || r.state}`;
};

// reports: loadStormReports(); day: stormDay(); live: true while the day is still going.
export function buildReports(reports, day, states, opts = {}, live = false) {
  if (!reports.length) throw new Error('No tornado, hail or wind reports for this storm day.');
  const accent = opts.accent || '#38bdf8';
  const zone = zoneForStates(reports.map((r) => r.st || r.state));
  const at = timeIn(zone);
  const dateLabel = day.start.toLocaleDateString('en-US', { timeZone: zone, weekday: 'long', month: 'long', day: 'numeric' });
  const count = (id, upto = reports.length) => reports.slice(0, upto).filter((r) => r.kind.id === id).length;
  const n = reports.length;
  const nT = count('tornado');
  const nW = count('wind');
  const nH = count('hail');
  const hail = reports.filter((r) => r.kind.id === 'hail' && r.mag > 0).sort((a, b) => b.mag - a.mag || a.time - b.time)[0];
  const gust = reports.filter((r) => r.kind.id === 'wind' && r.mag > 0 && /mph/i.test(r.unit || 'mph')).sort((a, b) => b.mag - a.mag || a.time - b.time)[0];
  const topStates = (() => {
    const c = new Map();
    for (const r of reports) c.set(r.st || r.state, (c.get(r.st || r.state) || 0) + 1);
    return [...c.entries()].sort((a, b) => b[1] - a[1]).map(([st]) => STATES[st] || st);
  })();

  const SEG = { hook: [0, 3.5], play: [3.5, 15.5], top: [15.5, 22] };
  if (!hail && !gust) delete SEG.top;
  const seg = segmenter(SEG);
  const end = SEG[seg.order[seg.order.length - 1]][1];
  const hook = opts.hook || (live ? 'Storm reports so far today' : `Storm reports for ${day.start.toLocaleDateString('en-US', { timeZone: zone, month: 'long', day: 'numeric' })}`);

  // The busiest area (a report near many others counts most).
  const pts = reports.map((r) => [r.lon, r.lat]);
  const near = (a, b) => Math.abs(a[0] - b[0]) < 7 && Math.abs(a[1] - b[1]) < 4.5;
  let best = 0;
  let bestN = -1;
  pts.forEach((p, i) => {
    const k = pts.reduce((s, q) => s + (near(p, q) ? 1 : 0), 0);
    if (k > bestN) [best, bestN] = [i, k];
  });
  const cluster = pts.filter((p) => near(pts[best], p));
  const areaCam = cameraFor(boxOf([cluster], 5, 3.4, [0.7, 0.5]));
  const camera = (t) => (t < SEG.play[0] ? US_CAMERA : mixCam(US_CAMERA, areaCam, ease(clamp01((t - SEG.play[0]) / 1.4))));
  const drawMap = createMapRenderer(worldStates(states), accent, opts.backdrop);
  const first = reports[0].time.getTime();
  const span = Math.max(1, reports[n - 1].time.getTime() - first);
  const playLen = SEG.play[1] - SEG.play[0] - 1;
  const clockAt = (t) => new Date(first + span * clamp01((t - SEG.play[0]) / playLen));
  const world = reports.map((r) => ({ at: toWorld([r.lon, r.lat]), color: r.kind.color, r: r.kind.r, id: r.kind.id }));

  const script = [
    {
      at: SEG.hook,
      text: live ? `Storm reports so far today, ${dateLabel}: ${plural(n, 'report')}, the most in ${listNames(topStates.slice(0, 3))}.` : `${dateLabel} brought ${plural(n, 'storm report')}, the most in ${listNames(topStates.slice(0, 3))}.`,
    },
    { at: SEG.play, text: `That's ${listNames([nT ? plural(nT, 'tornado report') : null, nW ? plural(nW, 'damaging wind report') : null, nH ? plural(nH, 'hail report') : null].filter(Boolean))}.` },
  ];
  if (SEG.top) {
    const parts = [];
    if (hail) parts.push(`The largest hail: ${hail.mag} ${hail.mag === 1 ? 'inch' : 'inches'}, ${placeOf(hail)}, at ${at(hail.time)}.`);
    if (gust) parts.push(`The strongest wind gust: ${gust.mag} miles per hour${gust.qualifier === 'M' ? ', measured' : gust.qualifier === 'E' ? ', estimated' : ''}, ${placeOf(gust)}.`);
    script.push({ at: SEG.top, text: parts.join(' ') });
  }

  function draw(ctx, t) {
    const name = seg.at(t);
    drawBackground(ctx);
    drawHeader(ctx, hook, clamp01(t / 0.5), undefined, dateLabel);
    let shown = name === 'hook' ? 0 : n;
    const clock = name === 'play' ? clockAt(t) : null;
    if (clock) {
      shown = 0;
      while (shown < n && reports[shown].time <= clock) shown++;
    }
    // Hail and wind under tornado reports.
    const points = world.slice(0, shown).sort((a, b) => (a.id === 'tornado') - (b.id === 'tornado'));
    const tags =
      name === 'top'
        ? [
            hail && seg.local(t, 'top') > 0.3 ? { at: toWorld([hail.lon, hail.lat]), text: `${hail.mag} in hail`, color: KINDS.HAIL.color } : null,
            gust && seg.local(t, 'top') > 0.7 ? { at: toWorld([gust.lon, gust.lat]), text: `${gust.mag} mph gust`, color: KINDS['TSTM WND GST'].color } : null,
          ].filter(Boolean)
        : [];
    drawMap(ctx, camera(t), { points, tags });

    const cardY = CARD_Y;
    ctx.textAlign = 'center';
    if (name === 'hook') {
      ctx.fillStyle = accent;
      ctx.font = font(800, 150);
      ctx.fillText(fmt(n * ease(clamp01((t - 0.3) / 2))), W / 2, cardY + 140);
      ctx.fillStyle = S.text;
      ctx.font = font(700, 54);
      ctx.fillText(n === 1 ? 'storm report' : 'storm reports', W / 2, cardY + 220);
      ctx.fillStyle = S.muted;
      ctx.font = font(600, 40);
      ctx.fillText(dateLabel, W / 2, cardY + 285);
    } else if (name === 'play' || name === 'top') {
      if (name === 'play') {
        ctx.fillStyle = accent;
        ctx.font = font(800, 84);
        ctx.fillText(at(clock), W / 2, cardY + 90);
        cardRows(
          ctx,
          [
            { color: KINDS.TORNADO.color, left: 'Tornado', right: fmt(count('tornado', shown)) },
            { color: KINDS.HAIL.color, left: 'Hail', right: fmt(count('hail', shown)) },
            { color: KINDS['TSTM WND GST'].color, left: 'Wind', right: fmt(count('wind', shown)) },
          ],
          cardY + 180,
          66
        );
      } else {
        const local = seg.local(t, 'top');
        const rows = [];
        if (hail) rows.push({ head: 'Largest hail', big: `${hail.mag} in`, small: placeOf(hail).replace(/^(near|in) /, '') });
        if (gust) rows.push({ head: 'Strongest gust', big: `${gust.mag} mph`, small: placeOf(gust).replace(/^(near|in) /, '') });
        rows.forEach((r, i) => {
          const y = cardY - 22 + i * 176 + (rows.length > 1 ? 0 : 70);
          ctx.globalAlpha = ease(clamp01((local - i * 0.4) / 0.6));
          ctx.fillStyle = S.muted;
          ctx.font = font(600, 38);
          ctx.fillText(r.head, W / 2, y + 40);
          ctx.fillStyle = accent;
          ctx.font = font(800, 76);
          ctx.fillText(r.big, W / 2, y + 116);
          ctx.fillStyle = S.sub;
          ctx.font = font(600, 36);
          ctx.fillText(r.small, W / 2, y + 160, 820);
          ctx.globalAlpha = 1;
        });
      }
    }
    drawFooter(ctx, opts, withImagery(CREDIT, opts.backdrop));
  }

  const stamp = day.start.toISOString().slice(0, 10);
  return { title: hook, script, duration: end, draw, fileBase: `storm-reports-${stamp}`, preload: () => preloadBackdrop(opts.backdrop, [US_CAMERA, areaCam]) };
}
