// Animation Corner looks: a few directions done well rather than many.
// Each sets type, color roles, the map's land/water/boundaries and the data's
// default ramp. The data's colors are the ramp's; presets never recolor
// measurements beyond choosing which published ramp to start from.

export const PRESETS = [
  { id: 'cinematic', label: 'Dark cinematic', blurb: 'Deep navy, quiet type, the data glowing' },
  { id: 'broadcast', label: 'Modern broadcast', blurb: 'Condensed bold type, strong numbers, city names' },
  { id: 'scientific', label: 'Scientific', blurb: 'Cool and exact: a color-vision-safe ramp, plain type' },
  { id: 'neon', label: 'Neon density', blurb: 'Black ground, bright ramp, more glow' },
  { id: 'minimal', label: 'Clean minimal', blurb: 'Light type on slate, small numbers, no glow' },
];

const BASE = {
  font: 'inter',
  family: 'Inter, system-ui, sans-serif',
  text: '#f8fafc',
  sub: 'rgba(226,232,240,0.74)',
  faint: 'rgba(226,232,240,0.5)',
  accent: '#7dd3fc', // Weather Spectrum sky
  number: '#ffd9a0',
  bar: 'rgba(217,80,166,0.82)',
  warn: '#fbbf24',
  bg: '#060912',
  shadeA: 'rgba(4,7,14,0.82)',
  shadeB: 'rgba(4,7,14,0.88)',
  introShade: 'rgba(4,7,14,0.7)',
  outroShade: 'rgba(4,7,14,0.66)',
  basemap: 'plain',
  mapLook: { land: '#121a2c', water: '#070b14', boundary: '#8fa3c7' },
  cityLabels: false,
  shadow: false,
  ramp: 'spectrum',
  glow: 0.55,
};

const LOOKS = {
  cinematic: {},
  broadcast: {
    font: 'barlow',
    family: '"Barlow Condensed", "Barlow", Inter, sans-serif',
    accent: '#38bdf8',
    number: '#ffffff',
    bar: 'rgba(56,189,248,0.85)',
    mapLook: { land: '#18233a', water: '#0a1020', boundary: '#a9bbdb' },
    cityLabels: true,
    shadow: true,
    ramp: 'inferno',
    glow: 0.45,
  },
  scientific: {
    font: 'plex',
    family: '"IBM Plex Sans", Inter, sans-serif',
    accent: '#a5b4fc',
    number: '#fde68a',
    bar: 'rgba(134,239,172,0.8)',
    bg: '#0a0f1a',
    mapLook: { land: '#151c2b', water: '#0b1019', boundary: '#94a3b8' },
    ramp: 'cividis',
    glow: 0.2,
  },
  neon: {
    accent: '#f0abfc',
    number: '#fef3c7',
    bar: 'rgba(240,171,252,0.85)',
    bg: '#020205',
    shadeA: 'rgba(0,0,0,0.86)',
    shadeB: 'rgba(0,0,0,0.9)',
    mapLook: { land: '#0b0d16', water: '#020306', boundary: '#5b6b8c' },
    ramp: 'magma',
    glow: 0.85,
  },
  minimal: {
    accent: '#cbd5e1',
    number: '#f8fafc',
    bar: 'rgba(203,213,225,0.7)',
    bg: '#0e1420',
    mapLook: { land: '#1a2334', water: '#0e1420', boundary: '#64748b' },
    ramp: 'ice',
    glow: 0,
  },
};

export function presetStyle(id) {
  return { ...BASE, ...(LOOKS[id] || {}) };
}
