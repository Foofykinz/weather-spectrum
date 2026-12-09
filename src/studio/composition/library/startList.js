// Which templates have starting points, and their names (library/starts.js applies them). Kept
// apart from the applier so Studio can list them without loading Remix's modules.
import { START_NAMES } from './startNames.js';
import { FORECAST_TEMPLATES } from '../../forecast/model.js';

// What a graphic's data asks of every design (docs/studio-starting-points-progress.md):
//   key: 'always' -- the key is how the map is read (a rainfall scale, a probability's levels, a
//        warning's legend with its expiry and places): every design shows it, in its keyed place.
//        Otherwise each design decides (Severe risk as approved: SPC's categories in some designs).
//   headline: 'template' -- the template's title is the official name of what's shown (a warning:
//        "Tornado Warning"); it becomes the headline, still bound, instead of "Headline here".
//   basemap: 'keep' -- the base map is the data itself (Satellite's GOES image): designs frame it
//        but never swap it.
//   frame: 'fill' -- the map's picture fills the design's room (cropped), rather than showing all
//        of it with what's beyond its edge (a satellite image's dark outside the disk).
//   forecast: true -- a custom forecast (your own drawing): its title is yours, bound to the
//        forecast (the headline); its designation and times are placed in each design's own spots
//        (graphicStarts.js fc), and its key (heading and categories) gets the keyed place.
//   timeFrame: true -- Tornado warnings in a time frame (outbreak/frameDocument.js): its date is the
//        headline, its note (how to read the map) the description, its total the piece's number
//        (graphicStarts.js wf), its time frame in the times' place. Its other counts, chart and
//        states are hidden the first time (kept in Layers, bound); its presets stay as they are.
//   ownTime: true -- the template's map prints its own time (a radar warning's panes, each with its
//        scan time), so its second line isn't kept as the times (starts.js timeLine).
const FORECAST = { key: 'always', headline: 'template', forecast: true };
export const PROFILES = {
  pSevere: {},
  pRain: { key: 'always' },
  pFlood: { key: 'always' },
  pSnow: { key: 'always' },
  pTemps: {},
  bAlerts: { key: 'always', headline: 'template' },
  bThreat: { key: 'always' },
  bSat: { basemap: 'keep', frame: 'fill' },
  bRadar: { key: 'always', headline: 'template', ownTime: true },
  bTracks: { key: 'always' },
  warnFrame: { key: 'always', timeFrame: true },
  // Custom forecasts (forecast/model.js FORECAST_TEMPLATES).
  ...Object.fromEntries(FORECAST_TEMPLATES.map((t) => [t.id, FORECAST])),
};
// (Names and blurbs: what Studio lists. The designs themselves: library/starts.js startsFor.)
export const startsFor = (template) => (PROFILES[template] ? START_NAMES : []);
export const startProfile = (template) => PROFILES[template] || {};
export const startDesign = (template, id) => startsFor(template).find((d) => d.id === id) || null;
// The starting point a piece is in now (its id), or null.
export const startOf = (doc) => (/^start:/.test(doc?.remix?.library || '') ? doc.remix.library.slice(6) : null);
