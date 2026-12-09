// Inspiration: real, editable starting points (docs/studio-creative-experience-plan.md, M5).
//
// Every picture here was made by Studio itself:
// - kind 'stats': drawn from the final historical records by scripts/e2e/make-gallery.mjs, which
//   opens each recipe in Studio and saves its canvas. Opening one builds the same design live,
//   as a new untitled piece (nothing shared is changed).
// - kind 'video': saved with Studio's own "Save video" by scripts/e2e/make-gallery-video.mjs, from
//   fixed past days and final years (so the example never goes stale), shrunk for the web.
// - kind 'sample': the Studio-made pictures the Weather Graphics page already shows
//   (public/examples/studio). Their weather is from the day they were made; opening one starts
//   the same template with today's data (or, for your own forecasts, an empty map to draw on).
//
// - kind 'piece': a finished design (plan L6), built in Studio by scripts/e2e/make-gallery-pieces.mjs
//   from archived data on fixed past dates and saved whole (src/studio/galleryPiece.js). Opening one
//   gives that exact piece, every part editable, as a new untitled piece. `source` says what the
//   data is and when (the file's own credit says the same).
//
// No values here are typed in by hand: what a statistics picture shows comes from the records.

export const GALLERY_DIR = '/studio/gallery';
const S = '/examples/studio';

// Technique names, explained once (shown in "How it was made").
export const TECHNIQUES = {
  style: 'Design style: one click restyles every chart, map, legend and line of text together.',
  bound: "Data-bound values: the numbers, bars and colors come from the records, so changing the year or state redraws them. Your own text and elements stay.",
  shapes: 'Every shape: the same design laid out for portrait, square, vertical and landscape, each kept separately.',
  chart: 'Statistical chart: only chart types that suit the measure are offered (no pie of maximums, no sums of overlapping areas).',
  statemap: 'State or county map: colored from the records with a legend built from the same numbers.',
  cards: 'Data cards: single values (counts, records, dates) with their units and period.',
  parts: 'Parts you can move: header, map, legend, facts and credit are separate elements after "Edit full design".',
  live: 'Live official data: the template fills with the current product when you open it.',
  draw: 'Your own drawing: areas, lines and symbols you draw are kept on the ground, so they stay put in every shape. Labeled as an independent forecast.',
  refs: 'Official reference layers: SPC, WPC, NWS, NEXRAD or GOES under your drawing, each with its own credit and time.',
  scenes: 'Scenes and camera moves: each scene can be reordered, trimmed or given its own start and end view.',
  script: 'Script and captions written from the data: edit any line and its captions follow.',
  motion: 'Motion: elements come in and go out with the motion you pick, previewed on the canvas.',
  start: 'A starting point: one of the sixteen designs, laid out for this weather in every shape. Remix shows the others.',
  county: "A state, county by county: the counties shaded from official data you choose (warnings, reports, surveys, an outlook), its table, banner and card bound to the map.",
  kept: 'Kept values: the numbers are kept as they were read, with when, so the example always shows the same weather.',
};

const stats = (id, title, recipe, techniques, blurb) => ({ id, kind: 'stats', title, blurb, recipe, techniques, preview: `${GALLERY_DIR}/${id}.webp` });
// still: where in the video (0 to 1) the card's picture is taken.
const video = (id, title, recipe, techniques, blurb, still = 0.5) => ({ id, kind: 'video', title, blurb, recipe, techniques, preview: `${GALLERY_DIR}/${id}.webp`, video: `${GALLERY_DIR}/${id}.mp4`, still });
const sample = (id, title, recipe, techniques, blurb, file, note) => ({ id, kind: 'sample', title, blurb, recipe, techniques, preview: `${S}/${file}.webp`, note });
// template: what it was made from (for "Starts from"); source: the data and its date.
const piece = (id, title, template, techniques, blurb, source) => ({ id, kind: 'piece', title, blurb, recipe: { piece: `${GALLERY_DIR}/${id}.json`, template }, techniques, preview: `${GALLERY_DIR}/${id}.webp`, source });

export const GALLERY = [
  piece('county-surveys-ok', 'Where the tornadoes were', 'sBlank', ['county', 'kept', 'parts'], "Oklahoma's counties by their highest surveyed rating, with the paths, a count banner and a county table.", 'NWS damage surveys, storm days April 27-28, 2024 (preliminary when kept).'),
  piece('tracks-editorial', 'Editorial tornado paths', 'bTracks', ['start', 'shapes', 'parts'], 'A magazine page: a serif headline, a narrow column and the paths laid out on the land.', 'SPC tornado record and NWS damage surveys, May 6, 2024.'),
  piece('county-outlook-ky', 'The risk, county by county', 'sBlank', ['county', 'kept', 'cards'], "Kentucky's counties by SPC's highest category over any part of each, with a card counting the highest.", 'SPC Day 1 convective outlook issued 16:18Z, December 10, 2021.'),
  piece('tracks-technical', 'Technical plate', 'bTracks', ['start', 'shapes'], 'A scientific plate: the map as a measured figure with a ruled column of facts.', 'SPC tornado record and NWS damage surveys, April 27, 2011.'),
  piece('county-warnings-ok', 'Tornado warnings by county', 'sBlank', ['county', 'kept'], 'How many times each Oklahoma county was named in a tornado warning over two storm days.', 'NWS tornado warnings (VTEC archive, via the Iowa Environmental Mesonet), April 27-28, 2024.'),
  piece('tracks-retro', 'Almanac tornado paths', 'bTracks', ['start', 'shapes'], 'A vintage almanac plate for a vertical story: double rules, a slab headline, a sepia map.', 'SPC tornado record and NWS damage surveys, December 10, 2021.'),
  piece('tracks-geographic', 'Geographic tornado paths', 'bTracks', ['start', 'shapes'], 'The land full frame for a landscape slide, its edges sinking into the dark.', 'SPC tornado record and NWS damage surveys, April 27, 2024.'),
  stats('months-cinematic', 'Cinematic tornado season', { template: 'sMonths', theme: 'cinematic', format: '4x5', year: 2024 }, ['style', 'bound', 'chart'], 'Each month of 2024 by rating, in the Dark cinematic style.'),
  stats('hail-editorial', 'Magazine hail record map', { template: 'sHail', theme: 'editorial', format: '4x5', year: 2024 }, ['style', 'statemap', 'bound'], 'The largest hailstone reported in each state, as an editorial infographic.'),
  stats('strongest-social', 'Bold strongest-tornado map', { template: 'sStrongest', theme: 'social', format: '1x1', year: 2024 }, ['style', 'statemap', 'shapes'], 'The highest rating in every state, made for a square social post.'),
  stats('states-analytical', 'Scientific state ranking', { template: 'sStates', theme: 'analytical', format: '16x9', year: 2024 }, ['style', 'chart', 'shapes'], 'The ten most active states, in the analytical style for a landscape slide.'),
  stats('annual-minimal', 'Weather almanac', { template: 'sAnnual', theme: 'minimal', format: '4x5', year: 2024 }, ['style', 'cards', 'bound'], 'The year in six numbers, clean and minimal.'),
  stats('intensity-editorial', 'How strong were they?', { template: 'sIntensity', theme: 'editorial', format: '1x1', year: 2024 }, ['style', 'chart'], 'Tornadoes by rating as shares of the year.'),
  stats('event-cinematic', 'Historical outbreak recap', { template: 'sEvent', theme: 'cinematic', format: '9x16', from: '2011-04-25', to: '2011-04-28' }, ['style', 'bound', 'cards', 'shapes'], 'The April 2011 outbreak by the numbers, as a vertical story.'),
  stats('state-broadcast', 'State climatology profile', { template: 'sState', theme: 'broadcast', format: '16x9', state: 'OK' }, ['statemap', 'chart', 'cards'], "One state's tornadoes: when, where and how many."),
  stats('yoy-social', 'Year against year', { template: 'sYoy', theme: 'social', format: '4x5', year: 2024 }, ['chart', 'bound', 'style'], 'Month by month, 2024 against 2023, with the change.'),
  stats('months-broadcast', 'Tornadoes by month (the starting template)', { template: 'sMonths', theme: 'broadcast', format: '4x5', year: 2024 }, ['bound', 'chart'], 'The template as it starts, for comparison with the designs made from it.'),
  video('tracks-reel', 'Storm day tornado tracks', { template: 'tracksReel', format: '9x16', data: { trackDay: '2024-05-06', trackDays: 1 } }, ['scenes', 'script', 'bound'], "Every surveyed path of May 6, 2024 drawing on, then the strongest up close (SPC's official record).", 0.7),
  video('top3-reel', 'Top 3 tornado-warned states', { template: 'top3', format: '9x16', data: { kind: 'year', year: 2025 } }, ['scenes', 'script', 'motion'], 'The three states with the most tornado warnings in 2025, counted up one by one.', 0.97),
  video('sweep-reel', 'Tornado season, month by month', { template: 'sweep', format: '16x9', data: { hazard: 'tornado' } }, ['scenes', 'script', 'bound'], 'Where tornadoes happen through the year, from the long-term records, for a landscape video.', 0.62),
  sample('radar-warning', 'Warning on radar', { template: 'bRadar' }, ['live', 'parts', 'shapes'], 'A warning over its radar scan.', 'tornado-warning-on-radar', 'Example from a past warning. Opens with the warnings in effect now.'),
  sample('severe-risk', 'Severe risk outlook', { template: 'pSevere' }, ['live', 'parts'], "SPC's risk levels, ready to brand.", 'severe-risk', "Example from a past outlook. Opens with today's."),
  sample('satellite', 'Satellite image', { template: 'bSat' }, ['live', 'parts'], 'The latest GOES GeoColor image.', 'satellite', 'Example from an earlier image. Opens with the latest.'),
  sample('tracks', 'Tornado tracks', { template: 'bTracks' }, ['live', 'parts'], 'Surveyed paths for a storm day.', 'tornado-tracks', 'Example from a past storm day.'),
  sample('rain', 'Rain totals', { template: 'pRain' }, ['live', 'parts'], "WPC's rainfall forecast.", 'rain-totals', "Example from a past forecast. Opens with today's."),
  sample('own-severe', 'Your own severe outlook', { template: 'fSevere' }, ['draw', 'refs', 'parts'], 'Draw your own risk areas; the legend builds itself.', 'custom-severe-outlook', 'Sample drawing, not a forecast. Opens an empty map for your own.'),
  sample('own-snow', 'Your own snowfall map', { template: 'fSnow' }, ['draw', 'parts'], 'Smooth snowfall bands with your categories.', 'custom-snowfall', 'Sample drawing, not a forecast. Opens an empty map for your own.'),
  sample('own-surface', 'Surface analysis', { template: 'fSurface' }, ['draw'], 'Fronts, pressure centers and isobars.', 'custom-surface-map', 'Sample drawing, not an analysis. Opens an empty map for your own.'),
];

// The intro's first step: one month-by-month chart, four looks (same records, same year).
export const SAME_WEATHER = ['months-broadcast', 'months-cinematic'].concat(['months-editorial', 'months-minimal']).map((id) => `${GALLERY_DIR}/${id}.webp`);
export const INTRO_EXTRA = [
  { id: 'months-editorial', recipe: { template: 'sMonths', theme: 'editorial', format: '4x5', year: 2024 } },
  { id: 'months-minimal', recipe: { template: 'sMonths', theme: 'minimal', format: '4x5', year: 2024 } },
];
