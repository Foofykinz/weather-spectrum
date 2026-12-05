// Official products shown under a custom forecast for reference. They load
// from their source each time (nothing is copied into your forecast), are
// read-only, keep their own source and issue time (printed on the map and in
// the credit whenever they're in the image), and never enter your legend.
// Your forecast never depends on them: if one can't load, it just isn't shown.
// A product that loaded but has nothing to draw right now (no risk areas today)
// isn't a failure (QA ST-117): it comes back with empty set to the reason, no
// items, and no credit, so it's never named in an image it isn't drawn in.
//
// loadReference(id, { view }) -> { id, label, short, credit, items?, radar?, satellite? }
//   items: [{ rings (world), fill, stroke }] areas for the map renderer;
//   radar: { details } a decoded Level III scan; satellite: a tile backdrop.

import { toWorld, ringsOf, registerBackdrop, BACKDROPS } from '../canvas';
import { fetchOutlook, DEFAULT_FILL, CATEGORIES, outlookUnreachable } from '../../broadcast/spc';
import { loadThreat, loadSatellite, hatchLevel } from '../briefing';
import { loadRain, loadFlood, loadSnow, rainColor, eroOf, chanceOf, utc, issuedAt, RAIN_PERIODS } from '../posts';
import { fetchLiveWarnings } from '../../radar/providers/warnings';
import { nearestStation } from '../../radar/stations';
import { listLevel3Before, fetchLevel3Key } from '../../radar/providers/level3';
import { RADAR_PRODUCTS } from '../radarWarning';

export const REFERENCES = [
  { id: 'spc-cat-1', group: 'Storm Prediction Center', label: 'Convective outlook, day 1' },
  { id: 'spc-cat-2', group: 'Storm Prediction Center', label: 'Convective outlook, day 2' },
  { id: 'spc-cat-3', group: 'Storm Prediction Center', label: 'Convective outlook, day 3' },
  { id: 'spc-torn-1', group: 'Storm Prediction Center', label: 'Tornado probabilities, day 1' },
  { id: 'spc-hail-1', group: 'Storm Prediction Center', label: 'Hail probabilities, day 1' },
  { id: 'spc-wind-1', group: 'Storm Prediction Center', label: 'Wind probabilities, day 1' },
  { id: 'spc-torn-2', group: 'Storm Prediction Center', label: 'Tornado probabilities, day 2' },
  { id: 'spc-hail-2', group: 'Storm Prediction Center', label: 'Hail probabilities, day 2' },
  { id: 'spc-wind-2', group: 'Storm Prediction Center', label: 'Wind probabilities, day 2' },
  { id: 'spc-prob-3', group: 'Storm Prediction Center', label: 'Any severe probabilities, day 3' },
  { id: 'wpc-qpf-1', group: 'Weather Prediction Center', label: 'Rainfall forecast, day 1' },
  { id: 'wpc-qpf-9', group: 'Weather Prediction Center', label: 'Rainfall forecast, days 1-3' },
  { id: 'wpc-qpf-10', group: 'Weather Prediction Center', label: 'Rainfall forecast, days 1-5' },
  { id: 'wpc-ero-1', group: 'Weather Prediction Center', label: 'Excessive rainfall outlook, day 1' },
  { id: 'wpc-ero-2', group: 'Weather Prediction Center', label: 'Excessive rainfall outlook, day 2' },
  { id: 'wpc-ero-3', group: 'Weather Prediction Center', label: 'Excessive rainfall outlook, day 3' },
  { id: 'wpc-snow4-1', group: 'Weather Prediction Center', label: 'Chance of 4"+ snow, day 1' },
  { id: 'wpc-snow8-1', group: 'Weather Prediction Center', label: 'Chance of 8"+ snow, day 1' },
  { id: 'wpc-snow4-2', group: 'Weather Prediction Center', label: 'Chance of 4"+ snow, day 2' },
  { id: 'wpc-ice-1', group: 'Weather Prediction Center', label: 'Chance of 0.25"+ ice, day 1' },
  { id: 'nws-warnings', group: 'National Weather Service', label: 'Warnings in effect now' },
  { id: 'radar', group: 'Observations', label: 'NEXRAD radar, nearest radar, newest scan' },
  { id: 'satellite', group: 'Observations', label: 'GOES satellite, newest picture' },
];
export const referenceOf = (id) => REFERENCES.find((r) => r.id === id);

const CT = 'America/Chicago';
const items = (feats, fill, stroke) =>
  feats.map((f) => ({ rings: ringsOf(f.geometry).map((r) => r.map(toWorld)), fill: fill(f), stroke: stroke ? stroke(f) : fill(f) }));
// A product's key, for a graphic's legend: one swatch per label, in order. The labels say
// what the product is ("Hail 15%", "Flood risk 2 Slight"), so a product added over a
// template's map is never mistaken for the template's own.
const keyOf = (list) => list.filter((it, i) => it && list.findIndex((o) => o && o.label === it.label) === i);
const at = (d) => (d ? issuedAt(d) : 'time not given');
const official = (text) => `${text} (official)`;
// Loaded, with nothing to draw: { empty: why }.
const nothing = (id, ref, short, why) => ({ id, label: ref.label, short, empty: why, items: [], legend: [] });

// The radar a view would use: the one nearest its middle.
export function radarSiteFor(view) {
  const lat = (view.s + view.n) / 2;
  const lon = (view.w + view.e) / 2;
  return nearestStation(lat, lon);
}

export async function loadReference(id, { view } = {}) {
  const ref = referenceOf(id);
  if (!ref) throw new Error('Unknown reference layer.');
  let m = /^spc-cat-(\d)$/.exec(id);
  if (m) {
    const day = +m[1];
    const o = await fetchOutlook(day);
    if (!o?.features?.length) {
      if (outlookUnreachable(day)) throw new Error(`SPC couldn't be reached for the day ${day} outlook. Try again in a little while.`);
      return nothing(id, ref, `SPC day ${day} outlook`, `SPC's day ${day} outlook has no areas right now.`);
    }
    const feats = o.features.slice();
    return {
      id,
      label: ref.label,
      short: `SPC day ${day} outlook`,
      categories: [...new Set(feats.map((f) => f.properties.LABEL).filter(Boolean))], // which risk levels are drawn (for legends)
      legend: keyOf(CATEGORIES.filter((c) => feats.some((f) => f.properties.LABEL === c.id)).map((c) => ({ color: DEFAULT_FILL[c.id], label: c.level ? `${c.level} ${c.short}` : c.name }))),
      items: items(feats, (f) => f.properties.fill || DEFAULT_FILL[f.properties.LABEL] || '#888888', (f) => f.properties.stroke || '#000000'),
      credit: official(`NOAA/NWS Storm Prediction Center day ${day} convective outlook, issued ${at(o.issued)}`),
      cite: `NWS Storm Prediction Center day ${day} convective outlook issued ${at(o.issued)}`,
    };
  }
  m = /^spc-(torn|hail|wind|prob)-(\d)$/.exec(id);
  if (m) {
    const [, kind, d] = m;
    const { geo } = await loadThreat(+d, kind);
    const feats = (geo.features || []).filter((f) => f.geometry && (f.geometry.coordinates?.length || 0) > 0);
    const name = { torn: 'tornado', prob: 'severe' }[kind] || kind;
    if (!feats.length) return nothing(id, ref, `SPC day ${d} ${name} probabilities`, `SPC shows no ${name} areas for day ${d} right now.`);
    const p = geo.features[0]?.properties || {};
    const Name = name[0].toUpperCase() + name.slice(1);
    // Probabilities under, SPC's hatched areas (intensity groups) over.
    feats.sort((a, b) => hatchLevel(a) - hatchLevel(b) || parseFloat(a.properties.LABEL) - parseFloat(b.properties.LABEL));
    const probs = feats.filter((f) => !hatchLevel(f));
    const legend = keyOf([
      ...probs.map((f) => ({ color: f.properties.fill || '#888888', label: `${Name} ${Math.round(parseFloat(f.properties.LABEL) * 100)}%` })),
      ...feats.filter(hatchLevel).map((f) => ({ color: 'rgba(0,0,0,0.35)', hatch: hatchLevel(f), label: f.properties.LABEL === 'SIGN' ? `Significant ${name}` : `${Name} intensity group ${hatchLevel(f)}` })),
    ]);
    return {
      id,
      label: ref.label,
      short: `SPC day ${d} ${name} probabilities`,
      legend,
      items: items(feats, (f) => (hatchLevel(f) ? 'rgba(0,0,0,0.35)' : f.properties.fill || '#888888'), (f) => f.properties.stroke || '#000000').map((it, i) => (hatchLevel(feats[i]) ? { ...it, hatch: hatchLevel(feats[i]) } : it)),
      credit: official(`NOAA/NWS Storm Prediction Center day ${d} ${name} probabilities, issued ${at(p.ISSUE_ISO ? new Date(p.ISSUE_ISO) : null)}`),
      cite: `NWS Storm Prediction Center day ${d} ${name} probabilities issued ${at(p.ISSUE_ISO ? new Date(p.ISSUE_ISO) : null)}`,
    };
  }
  m = /^wpc-qpf-(\d+)$/.exec(id);
  if (m) {
    const { features } = await loadRain(+m[1]);
    const feats = features.filter((f) => f.properties.qpf > 0).sort((a, b) => a.properties.qpf - b.properties.qpf);
    const period0 = RAIN_PERIODS.find((x) => x.id === +m[1])?.label.toLowerCase() || '';
    if (!feats.length) return nothing(id, ref, `WPC rainfall ${period0}`, 'WPC forecasts no rain for this period right now.');
    const p = feats[0].properties;
    const period = RAIN_PERIODS.find((x) => x.id === +m[1])?.label.toLowerCase() || '';
    return {
      id,
      label: ref.label,
      short: `WPC rainfall ${period}`,
      legend: keyOf(feats.map((f) => ({ color: rainColor(f.properties.qpf), label: `Rain ${f.properties.qpf}"` }))),
      items: items(feats, (f) => rainColor(f.properties.qpf)),
      credit: official(`NOAA/NWS Weather Prediction Center rainfall forecast, ${period}, issued ${at(utc(p.issue_time))}; colors by Weather Spectrum`),
      cite: `NWS Weather Prediction Center rainfall forecast ${period} issued ${at(utc(p.issue_time))}`,
    };
  }
  m = /^wpc-ero-(\d)$/.exec(id);
  if (m) {
    const { features } = await loadFlood(+m[1]);
    const feats = features.filter(eroOf).sort((a, b) => eroOf(a).level - eroOf(b).level);
    if (!feats.length) return nothing(id, ref, `WPC day ${m[1]} excessive rainfall outlook`, `WPC has no excessive rainfall risk areas for day ${m[1]} right now.`);
    return {
      id,
      label: ref.label,
      short: `WPC day ${m[1]} excessive rainfall outlook`,
      legend: keyOf(feats.map((f) => ({ color: eroOf(f).color, label: `Flood risk ${eroOf(f).level} ${eroOf(f).key}` }))),
      items: items(feats, (f) => eroOf(f).color),
      credit: official(`NOAA/NWS Weather Prediction Center day ${m[1]} excessive rainfall outlook, issued ${at(utc(feats[0].properties.issue_time))}`),
      cite: `NWS Weather Prediction Center day ${m[1]} excessive rainfall outlook issued ${at(utc(feats[0].properties.issue_time))}`,
    };
  }
  m = /^wpc-(snow4|snow8|ice)-(\d)$/.exec(id);
  if (m) {
    const kind = m[1] === 'ice' ? 'ice' : +m[1].slice(4);
    const { features } = await loadSnow(+m[2], kind);
    const feats = features.filter(chanceOf).sort((a, b) => chanceOf(a).level - chanceOf(b).level);
    const what = kind === 'ice' ? '0.25 inch of ice' : `${kind} inches of snow`;
    if (!feats.length) return nothing(id, ref, `WPC day ${m[2]} chance of ${what}`, `WPC shows no areas with a 10% or higher chance for day ${m[2]} right now.`);
    return {
      id,
      label: ref.label,
      short: `WPC day ${m[2]} chance of ${what}`,
      legend: keyOf(feats.map((f) => ({ color: chanceOf(f).color, label: `${kind === 'ice' ? 'Ice 0.25"+' : `Snow ${kind}"+`} ${chanceOf(f).label}` }))),
      items: items(feats, (f) => chanceOf(f).color),
      credit: official(`NOAA/NWS Weather Prediction Center day ${m[2]} probability of ${what}, issued ${at(utc(feats[0].properties.issue_time))}`),
      cite: `NWS Weather Prediction Center day ${m[2]} chance of ${what} issued ${at(utc(feats[0].properties.issue_time))}`,
    };
  }
  if (id === 'nws-warnings') {
    const list = (await fetchLiveWarnings()).filter((w) => w.geometry);
    if (!list.length) return nothing(id, ref, 'NWS warnings in effect', 'No warnings with a drawn area are in effect right now.');
    const asOf = new Date();
    return {
      id,
      label: ref.label,
      short: 'NWS warnings in effect',
      legend: keyOf(list.map((w) => ({ color: w.type.color, label: w.type.short }))),
      items: items(list, (w) => w.type.color, (w) => w.type.color),
      credit: official(`NOAA/NWS warnings in effect as of ${at(asOf)}`),
      cite: `NWS warnings in effect as of ${at(asOf)}`,
    };
  }
  if (id === 'radar') {
    const site = radarSiteFor(view || { w: -100, e: -90, s: 33, n: 40 });
    if (!site) throw new Error('No radar near this map.');
    const prod = RADAR_PRODUCTS.ref;
    for (const code of prod.codes) {
      try {
        const keys = await listLevel3Before(site.id, code, new Date(), 1);
        const res = await fetchLevel3Key(keys[keys.length - 1], prod.colors, { drawSize: 1024 });
        return {
          id,
          label: ref.label,
          short: `NEXRAD ${site.icao} reflectivity ${res.validTime ? res.validTime.toLocaleTimeString('en-US', { timeZone: CT, hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }) : ''}`.trim(),
          site: site.id,
          scanKey: keys[keys.length - 1], // this exact scan in the NOAA archive (for keeping it: snapshots.js)
          radar: { details: res.details },
          credit: official(`NOAA NEXRAD ${site.icao} Level III reflectivity, scan ${at(res.validTime)}`),
          cite: `NOAA NEXRAD ${site.icao} reflectivity scanned ${at(res.validTime)}`,
        };
      } catch {
        // the next product code
      }
    }
    throw new Error(`No recent scans from ${site.icao}.`);
  }
  if (id === 'satellite') {
    const s = await loadSatellite('us');
    const iso = s.time.toISOString().slice(0, 19) + 'Z';
    return {
      id,
      label: ref.label,
      short: `GOES-${s.region.sat} satellite ${s.time.toLocaleTimeString('en-US', { timeZone: CT, hour: 'numeric', minute: '2-digit', timeZoneName: 'short' })}`,
      satellite: {
        key: `sat-${s.layer}-${iso}`,
        url: `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/${s.layer}/default/${iso}/GoogleMapsCompatible_Level7/{z}/{y}/{x}.png`,
        credit: `NOAA GOES-${s.region.sat} GeoColor via NASA GIBS`,
      },
      credit: official(`NOAA GOES-${s.region.sat} GeoColor image, ${at(s.time)}, via NASA GIBS`),
      cite: `NOAA GOES-${s.region.sat} GeoColor image ${at(s.time)} via NASA GIBS`,
    };
  }
  throw new Error('Unknown reference layer.');
}

// The satellite picture as a map background, faded by opacity (it replaces
// the map imagery while shown). -> a BACKDROPS key.
export function satelliteBackdrop(sat, opacity = 1) {
  const o = Math.round(Math.max(0.1, Math.min(1, opacity)) * 10) / 10;
  const key = `${sat.key}-o${o}`;
  if (!BACKDROPS[key]) registerBackdrop(key, { label: 'Satellite', url: sat.url, maxZoom: 7, credit: sat.credit, dim: 0.15 + (1 - o) * 0.5, tint: (1 - o) * 0.8 });
  return key;
}
