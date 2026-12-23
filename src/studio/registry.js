import { FORECAST_TEMPLATES } from './forecast/model.js';
import { STAT_TEMPLATES } from './stats/templates.js';
import { ANIM_TEMPLATES } from './animation/templates.js';

// Studio's templates and how the library groups them. uses: the data a
// template loads; group: live / content (videos), posts (graphics) or
// forecast (custom forecasts: your own forecast on a map, no official data needed).

export const TEMPLATES = [
  { id: 'live', label: 'Warnings right now', blurb: 'Every active NWS warning on one map', uses: 'live', group: 'live' },
  { id: 'liveOne', label: 'One warning', blurb: 'One NWS warning up close, with its details', uses: 'live', group: 'live' },
  { id: 'outlook', label: 'Severe risk outlook', blurb: "SPC's severe risk, today to day 3", uses: 'outlook', group: 'live' },
  { id: 'radarLoop', label: 'Warning on radar', blurb: 'A warning over a radar loop', uses: 'radarLoop', group: 'live' },
  { id: 'reports', label: 'Storm reports', blurb: 'SPC storm reports, today or yesterday', uses: 'reports', group: 'live' },
  { id: 'onthisday', label: 'This day in weather history', blurb: 'A notable tornado, storm or hurricane on this date', uses: 'history', group: 'content' },
  { id: 'tracksReel', label: 'Tornado tracks', blurb: 'Surveyed paths drawing on, strongest up close', uses: 'tracks', group: 'content' },
  { id: 'outbreakReplay', label: 'Outbreak Replay', blurb: 'A severe weather event replayed: radar, tornado warnings and reports as they happened', uses: 'replay', group: 'content' },
  { id: 'tornadoReplay', label: 'Tornado replay', blurb: 'A tornado radar replay as a video: its radar scan by scan, the warnings as they came, the facts', uses: 'replay', group: 'content' },
  { id: 'warnFrame', label: 'Tornado warnings in a time frame', blurb: 'Every tornado warning of a day or a time frame: mapped, counted, by hour and by state', uses: 'replay', group: 'posts' },
  { id: 'top3', label: 'Top 3 tornado-warned states', blurb: 'Most tornado warnings in a year or month', uses: 'period', group: 'content' },
  { id: 'busiest', label: 'Busiest tornado warning day', blurb: 'The day with the most tornado warnings', uses: 'period', group: 'content' },
  { id: 'month', label: 'Where they happen in a month', blurb: 'Tornado, hail or wind climatology for a month', uses: 'climo-month', group: 'content' },
  { id: 'sweep', label: 'Season month by month', blurb: 'A hazard through the year, month by month', uses: 'climo', group: 'content' },
  { id: 'yoy', label: 'This year vs last year', blurb: 'Tornado warnings, this year against last', uses: 'yoy', group: 'content' },
  { id: 'bAlerts', label: 'Warnings & advisories', blurb: 'NWS alerts in NWS colors', uses: 'post', group: 'posts', briefing: true },
  { id: 'bThreat', label: 'Severe threat', blurb: 'SPC tornado, wind or hail chances', uses: 'post', group: 'posts', briefing: true },
  { id: 'bSat', label: 'Satellite', blurb: 'Latest GOES GeoColor image', uses: 'post', group: 'posts', briefing: true },
  { id: 'bRadar', label: 'Warning on radar', blurb: 'A warning over its radar scan', uses: 'post', group: 'posts', briefing: true },
  { id: 'bTracks', label: 'Tornado tracks', blurb: 'Tornado paths for a storm day', uses: 'post', group: 'posts', briefing: true },
  { id: 'pSevere', label: 'Severe risk', blurb: 'SPC risk levels, today to day 8', uses: 'post', group: 'posts' },
  { id: 'pRain', label: 'Rain totals', blurb: 'WPC rainfall forecast', uses: 'post', group: 'posts' },
  { id: 'pFlood', label: 'Flooding rain risk', blurb: 'WPC excessive rainfall outlook', uses: 'post', group: 'posts' },
  { id: 'pSnow', label: 'Snow and ice chances', blurb: 'WPC winter weather probabilities', uses: 'post', group: 'posts' },
  { id: 'pTemps', label: 'Highs and lows', blurb: 'NWS forecast highs and lows', uses: 'post', group: 'posts' },
  ...FORECAST_TEMPLATES.map((t) => ({ id: t.id, label: t.label, blurb: t.blurb, uses: 'forecast', group: 'forecast' })),
  // Statistics graphics (stats/templates.js): compositions of charts, maps and cards from the historical records.
  ...STAT_TEMPLATES.map((t) => ({ id: t.id, label: t.label, blurb: t.blurb, uses: 'stats', group: 'posts' })),
  // Animation Corner (animation/templates.js): data-driven animated videos (lightning, tornadoes, hail, wind).
  ...ANIM_TEMPLATES.map((t) => ({ id: t.id, label: t.label, blurb: t.blurb, uses: 'anim', group: 'content' })),
];
// The YouTube thumbnail is a graphic made from one of the videos.
export const THUMB_ITEM = { id: 'thumb', label: 'YouTube thumbnail', blurb: '1280 x 720, from any video' };
export const CATEGORIES = {
  video: [
    { id: 'animation', label: 'Animation Corner', ids: ANIM_TEMPLATES.map((t) => t.id) },
    { id: 'history', label: 'History and engagement', ids: ['outbreakReplay', 'tornadoReplay', 'onthisday', 'tracksReel', 'top3', 'busiest', 'month', 'sweep', 'yoy'] },
    { id: 'now', label: 'Current and breaking', ids: ['radarLoop', 'live', 'liveOne', 'reports'] },
    { id: 'forecast', label: 'Forecasts and briefings', ids: ['outlook'] },
  ],
  graphics: [
    { id: 'now', label: 'Current and breaking', ids: ['bRadar', 'bAlerts', 'bSat'] },
    { id: 'forecast', label: 'Forecasts and outlooks', ids: ['bThreat', 'pSevere', 'pRain', 'pFlood', 'pSnow', 'pTemps'] },
    { id: 'history', label: 'History and engagement', ids: ['warnFrame', 'bTracks'] },
    { id: 'stats', label: 'Statistics', ids: STAT_TEMPLATES.map((t) => t.id) },
    { id: 'youtube', label: 'YouTube', ids: ['thumb'] },
  ],
  forecast: [
    { id: 'blank', label: 'Start from scratch', ids: ['fBlank'] },
    { id: 'severe', label: 'Severe weather', ids: ['fSevere', 'fTornado', 'fHail', 'fWind'] },
    { id: 'precip', label: 'Rain, snow and ice', ids: ['fSnow', 'fIce', 'fRain', 'fFlood', 'fPtype'] },
    { id: 'more', label: 'Temperature, timing and analysis', ids: ['fTemps', 'fTiming', 'fSurface'] },
  ],
};
// Days each forecast post offers.
export const POST_DAYS = { pSevere: 8, pFlood: 5, pSnow: 3 };
export const SIZES = [
  { label: 'Small', title: 0.85, text: 0.9 },
  { label: 'Medium', title: 1, text: 1 },
  { label: 'Large', title: 1.15, text: 1.1 },
];
