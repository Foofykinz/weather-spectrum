// Animation Corner's templates: what each makes, its data, and defaults that
// give a finished animation without touching a setting. Registered in
// src/studio/registry.js (uses: 'anim').
//
// spec (saved in the composition as doc.anim):
//   { template, product, preset,
//     data: { region: regionSpec, from: 'YYYY-MM-DD', to: 'YYYY-MM-DD', step: minutes, min?, ... },
//     playback: { intro, run, hold, outro, compress, category? },
//     look: { ramp, mode, persist, glow, opacity, dim, outline } }

export const COLLECTIONS = [
  { id: 'featured', label: 'Featured' },
  { id: 'lightning', label: 'Lightning' },
  { id: 'tornado', label: 'Tornadoes' },
  { id: 'hail', label: 'Hail' },
  { id: 'wind', label: 'Wind' },
  { id: 'year', label: 'A year in weather' },
  { id: 'history', label: 'Weather through history' },
];

export const ANIM_TEMPLATES = [
  {
    id: 'animLightning',
    label: 'Lightning accumulation',
    blurb: 'Every flash a weather satellite detected, building into a density map, with a running count',
    product: 'lightning',
    kind: 'density',
    collections: ['featured', 'lightning'],
    defaults: {
      preset: 'cinematic',
      data: { region: { kind: 'national' }, from: '2025-05-15', to: '2025-05-21', step: 60 },
      playback: { intro: 2.5, run: 22, hold: 1.5, outro: 5, compress: false },
      look: { ramp: 'spectrum', mode: 'both', persist: 3, glow: 0.55 },
    },
  },
  {
    id: 'animLightningMonth',
    label: 'A month of lightning',
    blurb: 'A whole month of satellite-detected lightning, one day at a time, with the busiest days marked',
    product: 'lightning',
    kind: 'density',
    collections: ['lightning'],
    defaults: {
      preset: 'neon',
      data: { region: { kind: 'national' }, from: '2025-05-01', to: '2025-05-31', step: 1440 },
      playback: { intro: 2.5, run: 24, hold: 1.5, outro: 5, compress: false },
      look: { ramp: 'spectrum', mode: 'both', persist: 2, glow: 0.5 },
    },
  },
  {
    id: 'animTornadoReveal',
    label: 'Tornadoes by rating',
    blurb: 'Every tornado on record in a state, revealed rating by rating, F0/EF0 to F5/EF5',
    product: 'tornado',
    kind: 'reveal',
    collections: ['featured', 'tornado', 'history'],
    defaults: {
      preset: 'cinematic',
      data: { region: { kind: 'states', states: ['KS'] }, from: '1950-01-01', to: '2025-12-31' },
      playback: { intro: 3, run: 0, hold: 1.5, outro: 5, category: 2.6, all: 2.5 },
      look: {},
    },
  },
  {
    id: 'animTornadoYear',
    label: 'A year of tornadoes',
    blurb: 'Tornado tracks appearing day by day through a year, colored by rating',
    product: 'tornado',
    kind: 'tracks',
    collections: ['tornado', 'year'],
    defaults: {
      preset: 'cinematic',
      data: { region: { kind: 'national' }, from: '2024-01-01', to: '2024-12-31', step: 1440 },
      playback: { intro: 2.5, run: 24, hold: 1.5, outro: 5, compress: false },
      look: { persist: 6 },
    },
  },
  {
    id: 'animHailReports',
    label: 'A year in hail reports',
    blurb: 'Every hail report through a year, sized by the hail, with a running count',
    product: 'hail',
    kind: 'reports',
    collections: ['hail', 'year', 'featured'],
    defaults: {
      preset: 'cinematic',
      data: { region: { kind: 'national' }, from: '2024-01-01', to: '2024-12-31', step: 1440, min: 1 },
      playback: { intro: 2.5, run: 22, hold: 1.5, outro: 5, compress: false },
      look: { persist: 5 },
    },
  },
  {
    id: 'animHailBySize',
    label: 'Hail reports by size',
    blurb: 'A year of hail reports, revealed size by size, from under an inch to 3 inches and larger',
    product: 'hail',
    kind: 'reveal',
    collections: ['hail', 'year'],
    defaults: {
      preset: 'cinematic',
      data: { region: { kind: 'national' }, from: '2024-01-01', to: '2024-12-31', min: null },
      playback: { intro: 3, run: 0, hold: 1.5, outro: 5, category: 2.8, all: 2.5 },
      look: {},
    },
  },
  {
    id: 'animSigHail',
    label: 'Significant hail',
    blurb: 'Reports of hail 2 inches or larger building through a year',
    product: 'hail',
    kind: 'reports',
    collections: ['hail', 'year'],
    defaults: {
      preset: 'cinematic',
      data: { region: { kind: 'national' }, from: '2024-01-01', to: '2024-12-31', step: 1440, min: 2 },
      playback: { intro: 2.5, run: 20, hold: 1.5, outro: 5, compress: false },
      look: { persist: 6, glow: 0.6 },
    },
  },
  {
    id: 'animSigWind',
    label: 'Significant wind',
    blurb: 'Reports of wind 75 mph or more through a year, measured and estimated told apart',
    product: 'wind',
    kind: 'reports',
    collections: ['wind', 'year'],
    defaults: {
      preset: 'cinematic',
      data: { region: { kind: 'national' }, from: '2024-01-01', to: '2024-12-31', step: 1440, min: 65 },
      playback: { intro: 2.5, run: 20, hold: 1.5, outro: 5, compress: false },
      look: { persist: 6, glow: 0.6 },
    },
  },
  {
    id: 'animWindReports',
    label: 'A year in damaging wind',
    blurb: 'Every damaging wind report through a year, measured and estimated told apart',
    product: 'wind',
    kind: 'reports',
    collections: ['wind', 'year'],
    defaults: {
      preset: 'cinematic',
      data: { region: { kind: 'national' }, from: '2024-01-01', to: '2024-12-31', step: 1440, min: 50 },
      playback: { intro: 2.5, run: 22, hold: 1.5, outro: 5, compress: false },
      look: { persist: 5 },
    },
  },
  {
    id: 'animHailSwaths',
    label: 'Hail swaths from radar',
    blurb: 'Radar-estimated hail (MRMS MESH) building day by day: where hail fell, largest size and repeat days',
    product: 'mesh',
    kind: 'density',
    collections: ['hail', 'featured'],
    defaults: {
      preset: 'cinematic',
      data: { region: { kind: 'national' }, from: '2025-05-15', to: '2025-05-21', step: 1440, measure: 'max' },
      playback: { intro: 2.5, run: 16, hold: 1.5, outro: 5, compress: false },
      look: { persist: 1, glow: 0.35 },
    },
  },
];

export const animTemplate = (id) => ANIM_TEMPLATES.find((t) => t.id === id) || null;

// The spec a template starts from (a deep copy).
export function defaultSpec(id) {
  const t = animTemplate(id);
  if (!t) return null;
  return JSON.parse(JSON.stringify({ template: t.id, product: t.product, kind: t.kind, ...t.defaults }));
}

// The data part of a spec decides what is loaded; the rest only redraws.
export function dataKey(spec) {
  if (!spec) return '';
  const d = spec.data || {};
  return JSON.stringify([spec.product, d.region, d.from, d.to, d.step, d.min, d.measure, d.threshold]);
}
