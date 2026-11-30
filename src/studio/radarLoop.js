import {
  W, CARD_Y, clamp01, ease, toWorld, cameraFor, mixCam, boxOf, worldStates, createMapRenderer, drawBackground, drawHeader, drawFooter, preloadBackdrop, withImagery, font, S,
} from './canvas';
import { zoneForStates, timeIn } from './live';
import { RADAR_PRODUCTS, RADAR_ARCHIVE_START, centerOf } from './radarWarning';
import { nearestStation } from '../radar/stations';
import { listLevel3Before, fetchLevel3Key } from '../radar/providers/level3';

// Warning on radar, as a video: the camera eases in from the region to the
// warning, then the real scans from the nearest radar play twice. For a past
// warning they run from before it was issued to a few minutes after, and its outline
// appears on the first scan at or after the issue time; for a warning in
// effect, the newest scans, with the outline throughout. Every frame is one
// real scan (no blending between scans), its time on screen.

export const LOOP_SCANS = 10;
const FRAME = 0.55; // seconds per scan

export async function loadRadarLoop(warn, productId) {
  // Past: about 8 minutes past the issue time, so most scans show the storm before the warning.
  const end = warn.live ? new Date() : new Date(Math.min(warn.ends.getTime(), warn.issued.getTime() + 8 * 60e3));
  if (end < RADAR_ARCHIVE_START) throw new Error('Radar files from before April 2020 aren’t in the Level III archive this uses. Pick a later warning.');
  const [lat, lon] = centerOf(warn.rings);
  const site = nearestStation(lat, lon);
  if (!site) throw new Error('No radar found near this warning.');
  const prod = RADAR_PRODUCTS[productId] || RADAR_PRODUCTS.ref;
  let keys = null;
  let code = null;
  for (const c of prod.codes) {
    try {
      keys = await listLevel3Before(site.id, c, end, LOOP_SCANS);
      code = c;
      break;
    } catch {
      // the next product code
    }
  }
  if (!keys?.length) throw new Error(`No ${prod.name.toLowerCase()} scans from ${site.icao} around that time.`);
  const scans = [];
  for (const k of keys) {
    try {
      const r = await fetchLevel3Key(k, prod.colors, { drawSize: 1024 });
      scans.push({ scanTime: r.validTime, details: r.details });
    } catch {
      // a scan that can't be read is left out (never replaced)
    }
  }
  if (scans.length < 3) throw new Error(`Too few readable scans from ${site.icao} around that time for a loop.`);
  scans.sort((a, b) => a.scanTime - b.scanTime);
  return { site, prod, code, scans };
}

export function buildRadarLoop(warn, loop, states, opts = {}) {
  const accent = opts.accent || '#38bdf8';
  const { site, prod, scans } = loop;
  const zone = zoneForStates([site.state, ...(warn.states || [])]);
  const at = timeIn(zone);
  const n = scans.length;
  const worldRings = warn.rings.map((r) => r.map(toWorld));
  const drawMap = createMapRenderer(worldStates(states), accent, opts.backdrop);
  const camEnd = cameraFor(boxOf(warn.rings, 1.0, 0.7, [0.6, 0.5]));
  const camStart = cameraFor(boxOf(warn.rings, 5, 3.6, [1.2, 1]));
  const loopLen = n * FRAME;
  const SEG = { hook: [0, 3], play: [3, 3 + loopLen], again: [3 + loopLen, 3 + 2 * loopLen], end: [3 + 2 * loopLen, 6 + 2 * loopLen] };
  const issuedAt = warn.issued.getTime();
  // The outline shows only on scans taken once the warning was out (never on one from before it).
  const firstWarned = warn.live ? 0 : scans.findIndex((s) => s.scanTime.getTime() >= issuedAt);
  const area = warn.area.slice(0, 2).join(' and ') || 'the warned area';
  const hook = opts.hook || `${warn.title} on radar`;
  const script = [
    { at: SEG.hook, text: warn.live ? `A ${warn.title.toLowerCase()} is in effect for ${area} until ${at(warn.ends)}.` : `A ${warn.title.toLowerCase()} was issued for ${area} at ${at(warn.issued)}.` },
    { at: SEG.play, text: `This is the ${site.icao} radar${site.name ? ` near ${site.name}` : ''}, ${at(scans[0].scanTime)} to ${at(scans[n - 1].scanTime)}.` },
    {
      at: SEG.again,
      text: warn.live
        ? `The warning runs until ${at(warn.ends)}.`
        : firstWarned >= 0
          ? 'The outline appears on the first scan after the warning was issued.'
          : 'These scans are all from before the warning was issued.',
    },
  ];
  const scanAt = (t) => {
    if (t < SEG.play[0]) return 0;
    if (t >= SEG.end[0]) return n - 1;
    return Math.min(n - 1, Math.floor(((t - SEG.play[0]) % loopLen) / FRAME));
  };
  const credit = `Radar: NOAA NEXRAD Level III, ${site.icao}. Warning: NWS${warn.live ? '' : ' via IEM'}.`;
  const dateLabel = new Date(scans[n - 1].scanTime).toLocaleDateString('en-US', { timeZone: zone, weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });

  function draw(ctx, t) {
    drawBackground(ctx);
    drawHeader(ctx, hook, clamp01(t / 0.5), undefined, dateLabel);
    const i = scanAt(t);
    const scan = scans[i];
    const warned = warn.live || (firstWarned >= 0 && i >= firstWarned);
    const cam = t < SEG.hook[1] ? mixCam(camStart, camEnd, ease(clamp01((t - 0.4) / 2.2))) : camEnd;
    drawMap(ctx, cam, { radar: { details: scan.details }, dim: 0.35, outlines: warned ? [{ rings: worldRings, color: warn.color, width: 5 }] : [] });

    // The scan's time, what it is, and where the loop is.
    const cardY = CARD_Y;
    ctx.textAlign = 'center';
    ctx.fillStyle = accent;
    ctx.font = font(800, 92);
    ctx.fillText(at(scan.scanTime), W / 2, cardY + 100);
    ctx.fillStyle = S.text;
    ctx.font = font(700, 40);
    ctx.fillText(`${site.icao} ${prod.name.toLowerCase()}`, W / 2, cardY + 160, 1000);
    ctx.fillStyle = warned ? warn.color : S.muted;
    ctx.font = font(700, 36);
    ctx.fillText(warned ? (warn.live ? `${warn.title} until ${at(warn.ends)}` : `${warn.title} issued ${at(warn.issued)}`) : `Before the warning (issued ${at(warn.issued)})`, W / 2, cardY + 220, 1000);
    for (let k = 0; k < n; k++) {
      ctx.fillStyle = k === i ? accent : 'rgba(148,163,184,0.35)';
      ctx.beginPath();
      ctx.roundRect(W / 2 - (n * 34) / 2 + k * 34 + 6, cardY + 260, 22, 8, 4);
      ctx.fill();
    }
    drawFooter(ctx, opts, withImagery(credit, opts.backdrop));
  }
  const day = new Date(scans[n - 1].scanTime).toLocaleDateString('en-CA', { timeZone: zone }); // the local date, YYYY-MM-DD
  return {
    title: hook,
    script,
    duration: SEG.end[1],
    draw,
    radarLoop: true,
    fileBase: `${warn.title.toLowerCase().replace(/\W+/g, '-')}-radar-loop-${day}`,
    // The map imagery and every scan drawn sharp for the close-up, before playing.
    preload: () => Promise.all([preloadBackdrop(opts.backdrop, [camStart, camEnd]), ...scans.map((s) => drawMap.warmRadar(camEnd, s.details))]),
  };
}
