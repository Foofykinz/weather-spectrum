// Tornado replay: loading one event (/events/<slug>) for the video. The facts and sources are the
// event page's (src/seo/events.js); the window and path, src/seo/eventPaths.js; the warnings with
// every statement (IEM VTEC archive), the tornado reports (NWS LSRs), and the radar's scans
// (siteRadar.js, per product, when a map needs them). The event's saved archive copies
// (public/replays/<slug>.json) are used first, as on its page.
import { EVENTS } from '../../seo/events';
import { EVENT_PATHS } from '../../seo/eventPaths';
import { getStation } from '../../radar/stations';
import { addSaved } from '../../radar/savedData';
import { loadIssuances, loadLife, pool } from '../outbreak/archive.js';
import { uniqueLives } from '../outbreak/lifecycle.js';
import { LEVEL3_FROM, pathLives, pathReports, boxOfPath, windowOf } from './select.js';

export const TORNADO_EVENTS = EVENTS.filter((e) => EVENT_PATHS[e.slug]);
export const eventBySlug = (slug) => TORNADO_EVENTS.find((e) => e.slug === slug) || null;

const savedLoaded = new Set();
async function useSaved(slug) {
  if (savedLoaded.has(slug)) return;
  savedLoaded.add(slug);
  try {
    const r = await fetch(`/replays/${slug}.json`);
    if (r.ok) addSaved((await r.json()).responses);
  } catch {
    // (not saved: fetched as usual)
  }
}

// -> the replay data (outbreak/replay.js reads it): { date: slug, tornadoEvent, site, level3, win,
// lives, event, inEvent, counted, reports, range, zone, missing, loaded }.
export async function loadTornadoEvent(slug, { onProgress, signal } = {}) {
  const e = eventBySlug(slug);
  if (!e) throw new Error('This event is not one of the tornado radar replays.');
  const path = EVENT_PATHS[slug];
  const win = windowOf(path);
  const site = getStation(e.radar);
  if (!site) throw new Error(`The radar for this event (${e.radar}) isn't in the station list.`);
  await useSaved(slug);
  onProgress?.(0, 1, 'warnings');
  // Warnings issued up to 3 hours before the window can still be in effect in it.
  const issued = (await loadIssuances({ start: win.start - 3 * 3600e3, end: win.end, phenomena: ['TO', 'SV'] }, { signal })).filter((w) => w.expires > win.start);
  let done = 0;
  const all = uniqueLives(
    await pool(
      issued,
      6,
      async (w) => {
        const l = await loadLife(w, { signal });
        onProgress?.(++done, issued.length, 'warning statements');
        return l;
      },
      { signal },
    ),
  );
  const lives = pathLives(all, path);
  onProgress?.(0, 1, 'storm reports');
  const { loadStormReports } = await import('../reports.js');
  let reports = [];
  const missing = [];
  try {
    reports = pathReports(await loadStormReports({ start: new Date(win.start), end: new Date(win.end) }, { signal }), path);
  } catch (err) {
    if (signal?.aborted) throw err;
    missing.push({ what: 'reports', note: err.message });
  }
  for (const l of lives) if (l.partial) missing.push({ what: 'statements', key: l.key, note: l.notes[0] });
  const keys = lives.map((l) => l.key);
  const tor = lives.filter((l) => l.phen === 'TO').map((l) => l.key);
  return {
    date: slug,
    tornadoEvent: { slug, place: e.place, short: e.short, dateText: e.dateText, rating: e.rating, summary: e.summary, facts: e.facts, sources: e.sources, dualPol: e.dualPol !== false, tz: e.tz },
    site: { id: site.id, icao: site.icao, name: site.name, lat: site.lat, lon: site.lon },
    level3: e.date >= LEVEL3_FROM,
    win,
    path: path.points,
    zone: e.tz,
    lives,
    event: { keys, box: boxOfPath(path, 0.35), start: win.start, end: win.end, left: [] },
    inEvent: keys,
    counted: tor,
    reports,
    scans: [],
    range: { start: win.start, end: win.end },
    missing,
    ongoing: false,
    loaded: Date.now(),
  };
}
