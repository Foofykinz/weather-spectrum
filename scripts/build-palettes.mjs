// Builds src/radar/data/ref-palettes.json: the extra reflectivity color tables
// the radar page offers, each downloaded from its published source and turned
// into value bands exactly as that source's own software maps them. Nothing
// here is designed by us.
//
// NWS Storm Clear reflectivity: MetPy's NWSStormClearReflectivity.tbl (194 colors;
//   MetPy is BSD-3-Clause, https://github.com/Unidata/MetPy). Spacing from the
//   python-awips example, colortable ['NWSStormClearReflectivity', -20, 0.5]
//   (https://notebook.community/mjames-upc/python-awips/examples/notebooks/NEXRAD_Level_3_Plot_with_Matplotlib),
//   applied the way MetPy's get_with_steps does: color i covers -20 + 0.5 i up to the next step.
//
// ChaseSpectral: cmweather's chase-spectral-rgb.txt (180 colors; cmweather is MIT,
//   https://github.com/openradar/cmweather; by Randy Chase with Sam Gardner and Jonathan
//   Thielen). Built as cmweather builds it: matplotlib's LinearSegmentedColormap.from_list
//   with the default 256-color lookup table, so 256 evenly blended colors. Range -10 to 60 dBZ,
//   as in cmweather's comparison of it with the NWS reflectivity colors
//   (https://cmweather.readthedocs.io/en/latest/blog_posts/2024/2024_colormaps_cvd_lens.html):
//   color k covers -10 + 70 k / 256 up to the next; above 60 keeps the last color.
//
// Usage: node scripts/build-palettes.mjs

import { writeFileSync } from 'node:fs';

const METPY = 'https://raw.githubusercontent.com/Unidata/MetPy/main/src/metpy/plots/colortable_files/NWSStormClearReflectivity.tbl';
const CHASE = 'https://raw.githubusercontent.com/openradar/cmweather/main/cmweather/chase-spectral-rgb.txt';

const get = async (url) => {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return r.text();
};
const hex = (rgb) => `#${rgb.map((v) => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, '0')).join('')}`;
const round = (v) => Math.round(v * 1e4) / 1e4;

// MetPy .tbl: one color per line, "(r, g, b)" with values 0-1.
const storm = (await get(METPY))
  .split('\n')
  .map((l) => /\(([\d.]+),\s*([\d.]+),\s*([\d.]+)\)/.exec(l))
  .filter(Boolean)
  .map((m) => hex([+m[1], +m[2], +m[3]]));
if (storm.length !== 194) throw new Error(`NWS Storm Clear: expected 194 colors, got ${storm.length}`);

// cmweather: one color per line, "r g b" with values 0-1.
const nodes = (await get(CHASE))
  .trim()
  .split('\n')
  .map((l) => l.trim().split(/\s+/).map(Number));
if (nodes.length !== 180) throw new Error(`ChaseSpectral: expected 180 colors, got ${nodes.length}`);
// matplotlib from_list(name, colors, N=256): nodes at even spacing on 0..1, each channel
// interpolated linearly; LUT entry k is the color at k / (N - 1).
const N = 256;
const lut = Array.from({ length: N }, (_, k) => {
  const x = (k / (N - 1)) * (nodes.length - 1);
  const i = Math.min(nodes.length - 2, Math.floor(x));
  const f = x - i;
  return hex(nodes[i].map((v, c) => v + (nodes[i + 1][c] - v) * f));
});

const out = {
  'storm-clear': {
    label: 'NWS Storm Clear',
    source: 'NWSStormClearReflectivity color table from MetPy (Unidata, BSD-3-Clause); -20 dBZ in 0.5 dBZ steps, as in the python-awips example.',
    stops: storm.map((c, i) => [-20 + 0.5 * i, c]),
  },
  chase: {
    label: 'ChaseSpectral',
    source: 'ChaseSpectral from cmweather (Randy Chase, Sam Gardner, Jonathan Thielen; MIT); -10 to 60 dBZ, as in cmweather\'s comparison with the NWS colors.',
    stops: lut.map((c, k) => [round(-10 + (70 * k) / N), c]),
  },
};
writeFileSync(new URL('../src/radar/data/ref-palettes.json', import.meta.url), `${JSON.stringify(out)}\n`);
console.log(`NWS Storm Clear: ${storm.length} colors, ${out['storm-clear'].stops[0][0]} to ${out['storm-clear'].stops.at(-1)[0] + 0.5} dBZ`);
console.log(`ChaseSpectral: ${lut.length} colors, -10 to 60 dBZ; first ${lut[0]}, last ${lut[255]}`);
