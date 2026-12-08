// Which templates have starting points, and their names (library/starts.js applies them). Kept
// apart from the applier so Studio can list them without loading Remix's modules.
import { GRAPHIC_STARTS } from './graphicStarts.js';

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
export const PROFILES = {
  pSevere: {},
  pRain: { key: 'always' },
  pFlood: { key: 'always' },
  pSnow: { key: 'always' },
  pTemps: {},
  bAlerts: { key: 'always', headline: 'template' },
  bThreat: { key: 'always' },
  bSat: { basemap: 'keep', frame: 'fill' },
  bRadar: { key: 'always', headline: 'template' },
  bTracks: { key: 'always' },
};
const BY_TEMPLATE = Object.fromEntries(Object.keys(PROFILES).map((t) => [t, GRAPHIC_STARTS]));
export const startsFor = (template) => BY_TEMPLATE[template] || [];
export const startProfile = (template) => PROFILES[template] || {};
export const startDesign = (template, id) => startsFor(template).find((d) => d.id === id) || null;
// The starting point a piece is in now (its id), or null.
export const startOf = (doc) => (/^start:/.test(doc?.remix?.library || '') ? doc.remix.library.slice(6) : null);
