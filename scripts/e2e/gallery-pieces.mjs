// The gallery's finished designs as make-gallery-pieces.mjs builds them (src/studio/gallery.js lists
// them for people). Fixed past dates only. Words say only what the data is and when.
const H = 'Headline here';
const D = 'Description here';
const tracks = (day) => ({ template: 'bTracks', data: { trackDay: day, trackDays: 1 } });
const longDay = (day) => new Date(`${day}T12:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'long', day: 'numeric', year: 'numeric' });
const trackWords = (day) => ({ [H]: longDay(day), [D]: 'Every tornado path in the official record for the storm day.' });
// A blank statistics graphic's own words.
const stat = (kicker, headline, second) => ({ 'Your kicker': kicker, 'Your headline': headline, 'A second line': second });

export const PIECES = [
  { id: 'tracks-editorial', recipe: { ...tracks('2024-05-06'), format: '4x5' }, start: 'editorial', words: trackWords('2024-05-06') },
  { id: 'tracks-technical', recipe: { ...tracks('2011-04-27'), format: '1x1' }, start: 'technical', words: trackWords('2011-04-27') },
  { id: 'tracks-retro', recipe: { ...tracks('2021-12-10'), format: '9x16' }, start: 'retro', words: trackWords('2021-12-10') },
  { id: 'tracks-geographic', recipe: { ...tracks('2024-04-27'), format: '16x9' }, start: 'geographic', words: trackWords('2024-04-27') },
  {
    id: 'county-surveys-ok',
    recipe: { template: 'sBlank', format: '4x5' },
    county: {
      q: { source: 'surveys', states: ['OK'], group: 'county', from: '2024-04-27', to: '2024-04-28' },
      map: { x: 40, y: 330, w: 1000, h: 470 },
      legend: { x: 64, y: 810, w: 952, h: 100 },
      parts: [
        { preset: "A map's count banner", box: { x: 40, y: 246, w: 1000, h: 72 } },
        { preset: "A map's county table", box: { x: 40, y: 925, w: 1000, h: 315 }, patch: { card: { kind: 'table', rank: 4 }, label: 'Highest rating by county' } },
      ],
    },
    words: stat('Oklahoma · April 27-28, 2024', 'Where the tornadoes were', 'Highest surveyed rating in each county'),
  },
  {
    id: 'county-warnings-ok',
    recipe: { template: 'sBlank', format: '1x1' },
    county: {
      q: { source: 'warnings', states: ['OK'], group: 'county', phen: 'TO', sig: 'W', measure: 'count', from: '2024-04-27', to: '2024-04-28' },
      map: { x: 40, y: 250, w: 1000, h: 560 },
      legend: { x: 64, y: 820, w: 952, h: 96 },
      parts: [],
    },
    words: stat('Oklahoma · April 27-28, 2024', 'Tornado warnings by county', 'How many times each county was warned'),
  },
  {
    id: 'county-outlook-ky',
    recipe: { template: 'sBlank', format: '4x5' },
    county: {
      q: { source: 'outlook', states: ['KY'], group: 'county', day: 1, at: '2021-12-10T17:00Z' },
      map: { x: 40, y: 330, w: 1000, h: 520 },
      legend: { x: 64, y: 870, w: 952, h: 100 },
      parts: [{ preset: "A map's findings card", box: { x: 40, y: 1000, w: 600, h: 230 } }],
    },
    words: stat('Kentucky · December 10, 2021', 'The risk, county by county', "SPC's Day 1 outlook issued at 16:18Z that day"),
  },
];
