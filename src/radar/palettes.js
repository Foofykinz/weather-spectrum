// Reflectivity color choices for the radar page. Every table comes from a
// published source (scripts/build-palettes.mjs says where); the legend is
// built from the same table, so it always matches the map. Only the colors
// change: what's drawn (values below -10 dBZ are left out on site radar, as
// with the standard colors) and the values themselves stay the same.
//
// Site radar (Level II / III, decoded here) gets the table directly. The
// national mosaic comes from IEM already colored with its own palette, whose
// every color stands for one exact value (index i -> -32 + 0.5 (i - 1) dBZ,
// data/iem-n0q-palette.json), so each pixel is recolored by that value.

import { useEffect, useState } from 'react';
import { LEGENDS } from './legends';
import TABLES from './data/ref-palettes.json';
import N0Q from './data/iem-n0q-palette.json';

const KEY = 'ws.radar.refPalette';
export const REF_PALETTES = [
  { id: 'standard', label: 'Standard', source: "The Iowa Environmental Mesonet's reflectivity colors, as its radar images come." },
  { id: 'storm-clear', label: TABLES['storm-clear'].label, source: TABLES['storm-clear'].source },
  { id: 'chase', label: TABLES.chase.label, source: TABLES.chase.source },
];
const STANDARD = LEGENDS['iem-n0q-dbz'];
const LOWEST_SHOWN = STANDARD.stops[0][0]; // -10 dBZ: what the standard colors draw from

let current = (() => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY));
    return REF_PALETTES.some((p) => p.id === v) ? v : 'standard';
  } catch {
    return 'standard';
  }
})();
const listeners = new Set();
export const refPalette = () => current;
export function setRefPalette(id) {
  if (!REF_PALETTES.some((p) => p.id === id) || id === current) return;
  current = id;
  try {
    localStorage.setItem(KEY, JSON.stringify(id));
  } catch {
    // not remembered
  }
  listeners.forEach((fn) => fn(id));
}
export function useRefPalette() {
  const [id, setId] = useState(current);
  useEffect(() => {
    listeners.add(setId);
    setId(current);
    return () => listeners.delete(setId);
  }, []);
  return id;
}

// The table's bands, [lower bound, color], from LOWEST_SHOWN up.
export const bandsOf = (id) => {
  if (id === 'standard') return STANDARD.stops;
  const all = TABLES[id].stops;
  const i = all.findIndex(([v]) => v > LOWEST_SHOWN) - 1;
  return i > 0 ? [[LOWEST_SHOWN, all[i][1]], ...all.slice(i + 1)] : all;
};

// The colors for site radar (Level II / III): the standard object itself when standard,
// so nothing about the standard drawing changes. `id` keeps cached scans apart.
const siteCache = {};
export function refColors(standard) {
  if (current === 'standard') return standard;
  siteCache[current] ||= { id: current, stops: bandsOf(current), belowFirstTransparent: true };
  return siteCache[current];
}

// The legend for a product's legend id: the chosen table for reflectivity, otherwise as is.
const legendCache = {};
export function legendFor(legendId) {
  if (legendId !== 'iem-n0q-dbz' || current === 'standard') return LEGENDS[legendId];
  legendCache[current] ||= {
    ...STANDARD,
    stops: bandsOf(current),
    max: Math.max(STANDARD.max, TABLES[current].stops.at(-1)[0]),
    palette: current,
    note: `Colors: ${TABLES[current].source}`,
  };
  return legendCache[current];
}

// The mosaic: IEM palette color (0xRRGGBB) -> the chosen table's color for the same value.
// The legend's bands, so every color on the map is in the legend: values under its first
// band get its first color, over its last its last color (as matplotlib shows them).
const recolorCache = {};
const rgbInt = (hex) => parseInt(hex.slice(1), 16);
export function mosaicRecolor() {
  if (current === 'standard') return null;
  if (!recolorCache[current]) {
    const stops = bandsOf(current);
    const m = new Map();
    N0Q.colors.forEach((c, i) => {
      if (i === 0) return; // no data
      const v = -32 + 0.5 * (i - 1);
      let band = stops[0];
      for (const s of stops) if (s[0] <= v) band = s;
      m.set(rgbInt(c), rgbInt(band[1]));
    });
    recolorCache[current] = m;
  }
  return recolorCache[current];
}
