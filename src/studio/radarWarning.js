import { MAP, toWorld, ringsOf, cameraFor, boxOf, worldStates, createMapRenderer, drawBackground, drawFooter, preloadBackdrop, withImagery, S, absolute, viewCam } from './canvas';
import { headerBand, factsStrip } from './briefing';
import { paneRects } from './layouts';
import { zoneForStates, timeIn } from './live';
import { nearestStation } from '../radar/stations';
import { listLevel3Before, fetchLevel3Key } from '../radar/providers/level3';
import { LEGENDS } from '../radar/legends';
import nwsVelColors from '../radar/level3/nws-vel-colors.json';
import { STATES } from '../warnings/history';
import { stormLocation } from './postText.js';

// Warning on radar: a warning's outline over the radar scan from the nearest
// NEXRAD site at the warning's time (live: the newest scan). One panel
// (reflectivity) or two (reflectivity and velocity). Each panel names its
// radar, product, tilt and scan time, with the product's color scale. The
// scans are the NOAA Level III files themselves, drawn bin by bin with the
// official color tables; nothing is smoothed or filled in.

const MS_TO_KT = 1.943844;
export const RADAR_PRODUCTS = {
  ref: { name: 'Super-res reflectivity', codes: ['N0B', 'N0Q'], colors: { stops: LEGENDS['iem-n0q-dbz'].stops, belowFirstTransparent: true }, legend: LEGENDS['iem-n0q-dbz'], range: [5, 75], unit: 'dBZ' },
  vel: { name: 'Super-res velocity', codes: ['N0G', 'N0U'], colors: { ...nwsVelColors, multiplier: MS_TO_KT }, legend: LEGENDS['nws-vel'], range: [-100, 100], unit: 'kt' },
};
// Level III files in the archive used here start in 2020.
export const RADAR_ARCHIVE_START = new Date('2020-04-01T00:00:00Z');

// A warning from either source, in one shape: { title, color, rings (lon/lat), issued, ends, states, area, key }.
export function liveWarningInfo(w) {
  const rings = ringsOf(w.geometry);
  return { title: w.type.event, color: w.type.color, rings, issued: new Date(w.sent), ends: new Date(w.ends), area: (w.area || '').split(';').map((s) => s.trim()).filter(Boolean), key: w.key, live: true, text: w.text || '' };
}
export function pastWarningInfo(w) {
  // "Osage [OK], Pawnee [OK]" -> "Osage, Pawnee counties, OK" (one entry per state).
  const byState = new Map();
  for (const m of String(w.locations || '').matchAll(/([^,[\]]+?)\s*\[([A-Z]{2})\]/g)) {
    if (!byState.has(m[2])) byState.set(m[2], []);
    byState.get(m[2]).push(m[1].trim());
  }
  const and = (l) => (l.length > 1 ? `${l.slice(0, -1).join(', ')} and ${l[l.length - 1]}` : l[0]);
  const area = [...byState.entries()].map(([st, names]) => `${and(names)} ${names.length > 1 ? 'counties' : 'County'}, ${st}`);
  return { title: 'Tornado Warning', color: '#FF0000', rings: ringsOf(w.geometry), issued: w.issued, ends: w.expires, area, states: w.states, key: w.key, live: false };
}
export const centerOf = (rings) => {
  let [w, s, e, n] = [180, 90, -180, -90];
  for (const r of rings)
    for (const [x, y] of r) {
      w = Math.min(w, x);
      e = Math.max(e, x);
      s = Math.min(s, y);
      n = Math.max(n, y);
    }
  return [(s + n) / 2, (w + e) / 2];
};

// The scans: the newest file at or before `at` from the radar nearest the warning.
export async function loadRadarScans(warn, panes, at) {
  if (at < RADAR_ARCHIVE_START) throw new Error('Radar files from before April 2020 aren’t in the Level III archive this uses. Pick a later warning.');
  const [lat, lon] = centerOf(warn.rings);
  const site = nearestStation(lat, lon);
  if (!site) throw new Error('No radar found near this warning.');
  const scans = [];
  for (const id of panes === 'both' ? ['ref', 'vel'] : ['ref']) {
    const prod = RADAR_PRODUCTS[id];
    let found = null;
    for (const code of prod.codes) {
      try {
        const keys = await listLevel3Before(site.id, code, at, 1);
        const res = await fetchLevel3Key(keys[keys.length - 1], prod.colors, { drawSize: 1024 });
        found = { id, prod, code, scanTime: res.validTime, details: res.details };
        break;
      } catch {
        // the next product code (older radars and dates)
      }
    }
    if (!found) throw new Error(`No ${prod.name.toLowerCase()} scans from ${site.icao} around that time.`);
    scans.push(found);
  }
  return { site, scans, at };
}

// The graphic (briefing layout: title band, map, facts strip).
export function buildRadarWarning(warn, radar, opts) {
  const zone = zoneForStates([radar.site.state, ...(warn.states || [])]);
  const at = timeIn(zone);
  const worldRings = warn.rings.map((r) => r.map(toWorld));
  const full = { ...MAP };
  const rects = paneRects(full, radar.scans.length);
  // Each panel: its own map, its camera fitted to the warning with room around it for the storm.
  const panes = rects.map((rect, i) => {
    Object.assign(MAP, rect, { r: 0 });
    const p = { rect: { ...MAP }, scan: radar.scans[i], drawMap: createMapRenderer(worldStates(opts.states), opts.accent || '#38bdf8', opts.backdrop), cam: cameraFor(boxOf(warn.rings, 0.9, 0.6, [0.55, 0.45])) };
    return p;
  });
  Object.assign(MAP, full);

  const siteName = `${radar.site.icao} ${radar.site.name}${radar.site.state ? `, ${radar.site.state}` : ''}`;
  const lag = Math.round((radar.at - radar.scans[0].scanTime) / 60000);
  const many = warn.live ? 3 : 2;
  const areaText = warn.area.length ? `${warn.live ? 'Includes ' : ''}${warn.area.slice(0, many).join('; ')}${warn.area.length > many ? ' and more' : ''}` : '';
  const lines = [
    `${warn.live ? '' : `Issued ${at(warn.issued)}, `}until ${at(warn.ends)}`,
    lag > 15 ? `The nearest earlier scan is ${lag} minutes before ${warn.live ? 'now' : 'the warning'}.` : areaText,
  ];
  const credit = `Radar: NOAA NEXRAD Level III, ${radar.site.icao}. Warning: NWS${warn.live ? '' : ' via IEM'}.`;

  function paneStrip(ctx, p) {
    const r = p.rect;
    ctx.fillStyle = 'rgba(6,10,20,0.82)';
    ctx.fillRect(r.x, r.y, r.w, 46);
    ctx.textBaseline = 'middle';
    const tilt = p.scan.details.elevation != null ? ` ${Number(p.scan.details.elevation).toFixed(1)}°` : '';
    const left = `${p.scan.prod.name}${tilt}`;
    const right = `${radar.site.icao} · ${at(p.scan.scanTime)}`;
    const leftFont = `800 ${Math.round(22 * S.textScale)}px ${S.body}`;
    const rightFont = `700 ${Math.round(21 * S.textScale)}px ${S.body}`;
    // The two labels share the strip with a gap between them; the radar and
    // time keep their full width when they can, the product name squeezes.
    const room = r.w - 32 - 18;
    ctx.font = rightFont;
    const rightW = Math.min(ctx.measureText(right).width, room * 0.48);
    ctx.textAlign = 'left';
    ctx.font = leftFont;
    ctx.fillStyle = S.accent;
    ctx.fillText(left, r.x + 16, r.y + 24, room - rightW);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#ffffff';
    ctx.font = rightFont;
    ctx.fillText(right, r.x + r.w - 16, r.y + 24, rightW);
    ctx.textBaseline = 'alphabetic';
  }
  // The product's colors, as on the radar page: a bar with its range.
  function scaleBar(ctx, p) {
    const r = p.rect;
    const { stops } = p.scan.prod.legend;
    const [lo, hi] = p.scan.prod.range;
    const w = Math.min(420, r.w - 40);
    const x0 = r.x + r.w - w - 18;
    const y0 = r.y + r.h - 40;
    ctx.fillStyle = 'rgba(6,10,20,0.78)';
    ctx.beginPath();
    ctx.roundRect(x0 - 70, y0 - 12, w + 82, 36, 8);
    ctx.fill();
    for (let i = 0; i < stops.length; i++) {
      const a = Math.max(lo, stops[i][0]);
      const b = Math.min(hi, i + 1 < stops.length ? stops[i + 1][0] : hi);
      if (b <= a) continue;
      ctx.fillStyle = stops[i][1];
      ctx.fillRect(x0 + ((a - lo) / (hi - lo)) * w, y0, Math.ceil(((b - a) / (hi - lo)) * w), 12);
    }
    ctx.fillStyle = '#e2e8f0';
    ctx.font = `700 15px ${S.body}`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'right';
    ctx.fillText(p.scan.prod.unit, x0 - 8, y0 + 6);
    ctx.textAlign = 'left';
    ctx.fillText(String(lo), x0, y0 + 20);
    ctx.textAlign = 'right';
    ctx.fillText(String(hi), x0 + w, y0 + 20);
    if (p.scan.id === 'vel') {
      ctx.textAlign = 'center';
      ctx.fillText('toward  |  away', x0 + w / 2, y0 + 20);
    }
    ctx.textBaseline = 'alphabetic';
  }

  function draw(ctx) {
    drawBackground(ctx);
    for (const p of panes) {
      Object.assign(MAP, p.rect);
      p.drawMap(ctx, viewCam(p.cam), { radar: { details: p.scan.details }, dim: 0.35, outlines: [{ rings: worldRings, color: warn.color, width: 5 }], stateLabels: true });
      absolute(ctx, () => {
        paneStrip(ctx, p);
        scaleBar(ctx, p);
      });
    }
    Object.assign(MAP, full);
    const b = (typeof opts.brief === 'function' ? opts.brief() : opts.brief) || {};
    headerBand(ctx, b.title || warn.title, b.subtitle || `Radar at ${at(radar.scans[0].scanTime)}`, warn.color, b.headerStyle);
    factsStrip(ctx, [], lines);
    drawFooter(ctx, opts, withImagery(credit, opts.backdrop));
  }
  const day = new Date(radar.scans[0].scanTime).toLocaleDateString('en-CA', { timeZone: zone });
  return {
    still: true,
    briefing: true,
    noCallouts: true,
    duration: 0,
    draw,
    cam: panes[0].cam,
    callouts: [],
    defaults: { title: warn.title, subtitle: `Radar at ${at(radar.scans[0].scanTime)}` },
    // The same parts, for "Customize layout" (a briefing whose map is one radar panel per scan).
    parts: {
      kind: 'briefing',
      title: warn.title,
      subtitle: `Radar at ${at(radar.scans[0].scanTime)}`,
      color: warn.color,
      layers: [],
      paths: [],
      cam: panes[0].cam,
      callouts: [],
      legend: [],
      factLines: lines.filter(Boolean),
      postLines: [stormLocation(warn.text)].filter(Boolean), // for the post text only
      subtitleLast: true, // post text: "Radar at ..." after the source
      credit,
      backdrop: opts.backdrop || null,
      outlines: [{ rings: worldRings, color: warn.color, width: 5 }],
      panes: panes.map((p) => ({
        cam: p.cam,
        details: p.scan.details,
        // Its label strip and color bar, in whatever box the panel has.
        after: (ctx, box) => {
          paneStrip(ctx, { ...p, rect: box });
          scaleBar(ctx, { ...p, rect: box });
        },
      })),
    },
    fileBase: `${warn.title.toLowerCase().replace(/\W+/g, '-')}-radar-${day}`,
    title: `${warn.title} on radar`,
    preload: () =>
      Promise.all(
        panes.map((p) => {
          Object.assign(MAP, p.rect);
          const job = preloadBackdrop(opts.backdrop, [p.cam]);
          Object.assign(MAP, full);
          return job;
        })
      ),
  };
}
export const stateName = (st) => STATES[st] || st;
