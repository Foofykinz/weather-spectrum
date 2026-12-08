// Layout recipes: where each part of a piece goes, as data. A recipe gives,
// for each class of frame (tall 9:16, portrait 4:5, square 1:1, wide 16:9),
// the regions of the frame as fractions [x, y, w, h] and which roles each
// holds, plus the shapes drawn for looks (decor). One recipe lays out any
// piece (a warning post, a forecast, a statistics piece, a replay): the
// "hero" region takes the maps (or, with no map, the charts, else the cards);
// the other regions take the rest by role (roles.js).
//
// Region: { at: [x, y, w, h], roles, flow: 'v' | 'h', align, square, tiles, ink }
//   roles: the roles it holds, in order; a role no region names goes to `info`, then `foot`.
//   flow: stacked (v) or side by side (h). square: the largest square inside (a circle's map).
//   tiles: each piece on a panel of its own. ink: 'signal' when it sits on the data's color.
// Decor: { key, kind: 'panel' | 'scrim' | 'block' | 'bar' | 'rule' | 'ring' | 'frame', at, color, dir, over, optional }
//   at: a box or a region's name (with pad); over: above the maps (under the words); optional: a refine may leave it out.
// No DOM: tested in Node (scripts/test-remix.mjs).

const HEAD = ['kicker', 'title', 'subtitle'];
const INFO = ['legend', 'fact', 'card', 'chart', 'clock', 'count', 'ticker', 'timeline'];
const FOOT = ['validity', 'brand', 'credit'];
const r = (at, roles, o = {}) => ({ at, roles, ...o });

// Fourteen compositions, each with its own focal point, structure and purpose (not one stack
// restyled): scripts/test-remix.mjs checks that their wireframes (wireframe.js) differ in every
// shape. group: map-led, panel (a structure of panels), type-led, data-led.
// lead: the roles the hero region takes, in preference (default: maps, else charts, else cards).
const NUMBERS = ['count', 'card', 'chart', 'fact', 'legend'];
export const RECIPES = [
  {
    id: 'stack',
    label: 'Classic stack',
    blurb: 'Headline, map, key facts, credit: the reliable order',
    purpose: 'The dependable news post: read top to bottom',
    group: 'map',
    title: 76,
    classes: {
      portrait: { regions: { head: r([0.05, 0.035, 0.9, 0.15], HEAD, { align: 'center' }), hero: r([0.04, 0.2, 0.92, 0.52], []), info: r([0.05, 0.735, 0.9, 0.135], INFO, { flow: 'h', align: 'center' }), badge: r([0.25, 0.005, 0.5, 0.028], ['designation']), foot: r([0.05, 0.88, 0.9, 0.11], FOOT, { align: 'center' }) }, decor: [{ key: 'bar', kind: 'bar', at: [0.04, 0.188, 0.92, 0.006], color: 'signal', optional: true }] },
      tall: { regions: { head: r([0.06, 0.065, 0.88, 0.14], HEAD, { align: 'center' }), hero: r([0.04, 0.215, 0.92, 0.45], []), info: r([0.06, 0.68, 0.88, 0.16], INFO, { align: 'center' }), badge: r([0.2, 0.035, 0.6, 0.022], ['designation']), foot: r([0.06, 0.85, 0.88, 0.1], FOOT, { align: 'center' }) }, decor: [{ key: 'bar', kind: 'bar', at: [0.04, 0.207, 0.92, 0.004], color: 'signal', optional: true }] },
      square: { regions: { head: r([0.05, 0.035, 0.9, 0.14], HEAD, { align: 'center' }), hero: r([0.04, 0.19, 0.92, 0.52], []), info: r([0.05, 0.725, 0.9, 0.13], INFO, { flow: 'h', align: 'center' }), badge: r([0.25, 0.004, 0.5, 0.03], ['designation']), foot: r([0.05, 0.865, 0.9, 0.125], FOOT, { align: 'center' }) }, decor: [{ key: 'bar', kind: 'bar', at: [0.04, 0.18, 0.92, 0.006], color: 'signal', optional: true }] },
      wide: { regions: { head: r([0.035, 0.05, 0.6, 0.15], HEAD, { align: 'left' }), hero: r([0.03, 0.23, 0.6, 0.72], []), info: r([0.66, 0.23, 0.31, 0.5], INFO, { align: 'left' }), badge: r([0.66, 0.06, 0.31, 0.06], ['designation']), foot: r([0.66, 0.76, 0.31, 0.19], FOOT, { align: 'left' }) }, decor: [{ key: 'bar', kind: 'bar', at: [0.645, 0.23, 0.004, 0.72], color: 'signal', optional: true }] },
    },
  },
  {
    id: 'hero',
    picture: true,
    label: 'Full-bleed map',
    blurb: 'The map is the whole frame; words float on shade',
    purpose: 'Immersion: the weather fills the frame',
    // Words over one full-frame map (several panels would each lose their weather under them).
    maxMaps: 1,
    group: 'map',
    title: 80,
    bleed: true,
    classes: {
      portrait: { regions: { hero: r([0, 0, 1, 1], []), head: r([0.06, 0.045, 0.62, 0.2], HEAD, { align: 'left' }), badge: r([0.06, 0.255, 0.45, 0.03], ['designation']), info: r([0.68, 0.06, 0.28, 0.3], INFO, { align: 'right' }), foot: r([0.06, 0.885, 0.88, 0.1], FOOT, { flow: 'h', align: 'left' }) }, decor: [{ key: 'shadeTop', kind: 'scrim', at: [0, 0, 0.7, 0.32], dir: 'down', over: true }, { key: 'shadeSide', kind: 'scrim', at: [0.62, 0, 0.38, 0.42], dir: 'left', over: true }, { key: 'shadeBottom', kind: 'scrim', at: [0, 0.84, 1, 0.16], dir: 'up', over: true }] },
      tall: { regions: { hero: r([0, 0, 1, 1], []), head: r([0.07, 0.06, 0.86, 0.15], HEAD, { align: 'left' }), badge: r([0.07, 0.215, 0.6, 0.022], ['designation']), info: r([0.6, 0.27, 0.34, 0.25], INFO, { align: 'right' }), foot: r([0.07, 0.9, 0.86, 0.08], FOOT, { align: 'left' }) }, decor: [{ key: 'shadeTop', kind: 'scrim', at: [0, 0, 1, 0.26], dir: 'down', over: true }, { key: 'shadeSide', kind: 'scrim', at: [0.55, 0.24, 0.45, 0.3], dir: 'left', over: true }, { key: 'shadeBottom', kind: 'scrim', at: [0, 0.86, 1, 0.14], dir: 'up', over: true }] },
      square: { regions: { hero: r([0, 0, 1, 1], []), head: r([0.05, 0.045, 0.6, 0.22], HEAD, { align: 'left' }), badge: r([0.05, 0.28, 0.45, 0.035], ['designation']), info: r([0.68, 0.06, 0.28, 0.34], INFO, { align: 'right' }), foot: r([0.05, 0.88, 0.9, 0.105], FOOT, { flow: 'h', align: 'left' }) }, decor: [{ key: 'shadeTop', kind: 'scrim', at: [0, 0, 0.7, 0.34], dir: 'down', over: true }, { key: 'shadeSide', kind: 'scrim', at: [0.62, 0, 0.38, 0.46], dir: 'left', over: true }, { key: 'shadeBottom', kind: 'scrim', at: [0, 0.84, 1, 0.16], dir: 'up', over: true }] },
      wide: { regions: { hero: r([0, 0, 1, 1], []), head: r([0.04, 0.07, 0.5, 0.22], HEAD, { align: 'left' }), badge: r([0.04, 0.3, 0.3, 0.05], ['designation']), info: r([0.04, 0.44, 0.38, 0.33], INFO, { align: 'left' }), foot: r([0.04, 0.8, 0.5, 0.16], FOOT, { align: 'left' }) }, decor: [{ key: 'shadeTop', kind: 'scrim', at: [0, 0, 0.62, 1], dir: 'right', over: true }] },
    },
  },
  {
    id: 'floating',
    picture: true,
    label: 'Floating card',
    blurb: 'The map full frame with one glass card holding the story',
    purpose: 'A map to explore, the story gathered on one card',
    maxMaps: 1,
    group: 'panel',
    title: 60,
    bleed: true,
    classes: {
      portrait: { regions: { hero: r([0, 0, 1, 1], []), badge: r([0.05, 0.03, 0.5, 0.03], ['designation']), head: r([0.41, 0.115, 0.52, 0.15], HEAD, { align: 'left' }), info: r([0.41, 0.28, 0.52, 0.19], INFO, { align: 'left' }), foot: r([0.05, 0.9, 0.9, 0.09], FOOT, { flow: 'h', align: 'left' }) }, decor: [{ key: 'card', kind: 'panel', at: [0.38, 0.09, 0.58, 0.4], color: 'surface', over: true }, { key: 'shade', kind: 'scrim', at: [0, 0.86, 1, 0.14], dir: 'up', over: true }] },
      tall: { regions: { hero: r([0, 0, 1, 1], []), badge: r([0.06, 0.04, 0.6, 0.022], ['designation']), head: r([0.1, 0.1, 0.8, 0.11], HEAD, { align: 'left' }), info: r([0.1, 0.215, 0.8, 0.17], INFO, { align: 'left' }), foot: r([0.06, 0.885, 0.88, 0.07], FOOT, { align: 'left' }) }, decor: [{ key: 'card', kind: 'panel', at: [0.06, 0.085, 0.88, 0.315], color: 'surface', over: true }, { key: 'shade', kind: 'scrim', at: [0, 0.86, 1, 0.14], dir: 'up', over: true }] },
      square: { regions: { hero: r([0, 0, 1, 1], []), badge: r([0.05, 0.035, 0.5, 0.035], ['designation']), head: r([0.46, 0.12, 0.47, 0.15], HEAD, { align: 'left' }), info: r([0.46, 0.28, 0.47, 0.2], INFO, { align: 'left' }), foot: r([0.05, 0.895, 0.9, 0.095], FOOT, { flow: 'h', align: 'left' }) }, decor: [{ key: 'card', kind: 'panel', at: [0.43, 0.09, 0.53, 0.42], color: 'surface', over: true }, { key: 'shade', kind: 'scrim', at: [0, 0.86, 1, 0.14], dir: 'up', over: true }] },
      wide: { regions: { hero: r([0, 0, 1, 1], []), badge: r([0.05, 0.04, 0.28, 0.05], ['designation']), head: r([0.05, 0.13, 0.29, 0.25], HEAD, { align: 'left' }), info: r([0.05, 0.4, 0.29, 0.44], INFO, { align: 'left' }), foot: r([0.38, 0.88, 0.59, 0.1], FOOT, { flow: 'h', align: 'right' }) }, decor: [{ key: 'card', kind: 'panel', at: [0.03, 0.11, 0.33, 0.76], color: 'surface', over: true }, { key: 'shade', kind: 'scrim', at: [0.35, 0.8, 0.65, 0.2], dir: 'up', over: true }] },
    },
  },
  {
    id: 'lowerThird',
    label: 'Broadcast lower third',
    blurb: 'The map full frame, the headline in a lower-third bar, the key in a corner',
    purpose: 'On-air: the map first, a banner that reads at a glance',
    maxMaps: 1,
    group: 'map',
    title: 64,
    bleed: true,
    classes: {
      portrait: { regions: { hero: r([0, 0, 1, 1], []), corner: r([0.53, 0.035, 0.43, 0.13], ['legend'], { align: 'left' }), badge: r([0.04, 0.035, 0.45, 0.03], ['designation']), tag: r([0.05, 0.6, 0.6, 0.04], ['kicker'], { align: 'left' }), head: r([0.05, 0.645, 0.9, 0.13], ['title', 'subtitle'], { align: 'left' }), info: r([0.05, 0.8, 0.9, 0.085], INFO, { flow: 'h', align: 'left' }), foot: r([0.05, 0.89, 0.9, 0.1], FOOT, { flow: 'h', align: 'left' }) }, decor: [{ key: 'bar', kind: 'block', at: [0, 0.64, 1, 0.14], color: 'surface', over: true }, { key: 'tab', kind: 'block', at: [0, 0.64, 0.018, 0.14], color: 'signal', over: true }, { key: 'band', kind: 'block', at: [0, 0.78, 1, 0.22], color: 'deep', over: true }] },
      tall: { regions: { hero: r([0, 0, 1, 1], []), corner: r([0.5, 0.08, 0.45, 0.1], ['legend'], { align: 'left' }), badge: r([0.05, 0.08, 0.42, 0.025], ['designation']), tag: r([0.06, 0.585, 0.6, 0.03], ['kicker'], { align: 'left' }), head: r([0.06, 0.62, 0.88, 0.11], ['title', 'subtitle'], { align: 'left' }), info: r([0.06, 0.745, 0.88, 0.11], INFO, { align: 'left' }), foot: r([0.06, 0.865, 0.88, 0.08], FOOT, { align: 'left' }) }, decor: [{ key: 'bar', kind: 'block', at: [0, 0.615, 1, 0.12], color: 'surface', over: true }, { key: 'tab', kind: 'block', at: [0, 0.615, 0.02, 0.12], color: 'signal', over: true }, { key: 'band', kind: 'block', at: [0, 0.735, 1, 0.265], color: 'deep', over: true }] },
      square: { regions: { hero: r([0, 0, 1, 1], []), corner: r([0.53, 0.04, 0.43, 0.14], ['legend'], { align: 'left' }), badge: r([0.04, 0.04, 0.45, 0.035], ['designation']), tag: r([0.05, 0.575, 0.6, 0.045], ['kicker'], { align: 'left' }), head: r([0.05, 0.625, 0.9, 0.14], ['title', 'subtitle'], { align: 'left' }), info: r([0.05, 0.785, 0.9, 0.09], INFO, { flow: 'h', align: 'left' }), foot: r([0.05, 0.88, 0.9, 0.11], FOOT, { flow: 'h', align: 'left' }) }, decor: [{ key: 'bar', kind: 'block', at: [0, 0.62, 1, 0.15], color: 'surface', over: true }, { key: 'tab', kind: 'block', at: [0, 0.62, 0.018, 0.15], color: 'signal', over: true }, { key: 'band', kind: 'block', at: [0, 0.77, 1, 0.23], color: 'deep', over: true }] },
      wide: { regions: { hero: r([0, 0, 1, 1], []), corner: r([0.7, 0.05, 0.27, 0.22], ['legend'], { align: 'left' }), badge: r([0.03, 0.05, 0.3, 0.05], ['designation']), tag: r([0.035, 0.6, 0.35, 0.055], ['kicker'], { align: 'left' }), head: r([0.035, 0.665, 0.66, 0.15], ['title', 'subtitle'], { align: 'left' }), info: r([0.035, 0.835, 0.6, 0.13], INFO, { flow: 'h', align: 'left' }), foot: r([0.66, 0.835, 0.31, 0.13], FOOT, { align: 'right' }) }, decor: [{ key: 'bar', kind: 'block', at: [0, 0.66, 0.72, 0.16], color: 'surface', over: true }, { key: 'tab', kind: 'block', at: [0, 0.66, 0.01, 0.16], color: 'signal', over: true }, { key: 'band', kind: 'block', at: [0, 0.82, 1, 0.18], color: 'deep', over: true }] },
    },
  },
  {
    id: 'cinematic',
    picture: true,
    label: 'Cinematic letterbox',
    blurb: 'The map (or your photo) as a widescreen shot between black bars, the title quiet beneath',
    purpose: 'Atmosphere: a still from a film, photography first',
    group: 'map',
    title: 52,
    lead: ['photo', 'map', 'chart', 'card'],
    classes: {
      portrait: { regions: { badge: r([0.06, 0.03, 0.42, 0.03], ['designation']), corner: r([0.52, 0.015, 0.44, 0.1], ['legend'], { align: 'right' }), hero: r([0, 0.13, 1, 0.58], []), inset: r([0.62, 0.15, 0.34, 0.22], ['map']), head: r([0.1, 0.735, 0.8, 0.11], HEAD, { align: 'center' }), info: r([0.08, 0.855, 0.84, 0.065], INFO, { flow: 'h', align: 'center' }), foot: r([0.08, 0.93, 0.84, 0.06], FOOT, { flow: 'h', align: 'center' }) }, decor: [{ key: 'barTop', kind: 'block', at: [0, 0, 1, 0.13], color: 'deep' }, { key: 'barLow', kind: 'block', at: [0, 0.71, 1, 0.29], color: 'deep' }, { key: 'rule', kind: 'rule', at: [0.44, 0.849, 0.12, 0], color: 'accent', optional: true }] },
      tall: { regions: { badge: r([0.07, 0.015, 0.4, 0.02], ['designation']), corner: r([0.5, 0.008, 0.45, 0.05], ['legend'], { align: 'right' }), head: r([0.1, 0.065, 0.8, 0.07], HEAD, { align: 'center' }), hero: r([0, 0.15, 1, 0.66], []), inset: r([0.55, 0.17, 0.4, 0.18], ['map']), info: r([0.06, 0.83, 0.88, 0.08], INFO, { flow: 'h', align: 'center' }), foot: r([0.06, 0.92, 0.88, 0.065], FOOT, { flow: 'h', align: 'center' }) }, decor: [{ key: 'barTop', kind: 'block', at: [0, 0, 1, 0.15], color: 'deep' }, { key: 'barLow', kind: 'block', at: [0, 0.81, 1, 0.19], color: 'deep' }] },
      square: { regions: { badge: r([0.05, 0.03, 0.4, 0.035], ['designation']), corner: r([0.5, 0.015, 0.46, 0.1], ['legend'], { align: 'right' }), hero: r([0, 0.13, 1, 0.56], []), inset: r([0.64, 0.15, 0.32, 0.22], ['map']), head: r([0.1, 0.715, 0.8, 0.12], HEAD, { align: 'center' }), info: r([0.08, 0.84, 0.84, 0.07], INFO, { flow: 'h', align: 'center' }), foot: r([0.08, 0.92, 0.84, 0.07], FOOT, { flow: 'h', align: 'center' }) }, decor: [{ key: 'barTop', kind: 'block', at: [0, 0, 1, 0.13], color: 'deep' }, { key: 'barLow', kind: 'block', at: [0, 0.69, 1, 0.31], color: 'deep' }] },
      wide: { regions: { badge: r([0.03, 0.025, 0.25, 0.055], ['designation']), corner: r([0.62, 0.01, 0.35, 0.09], ['legend'], { align: 'right' }), hero: r([0, 0.11, 1, 0.66], []), inset: r([0.74, 0.14, 0.23, 0.3], ['map']), head: r([0.04, 0.8, 0.5, 0.12], HEAD, { align: 'left' }), info: r([0.57, 0.8, 0.4, 0.12], INFO, { flow: 'h', align: 'right' }), foot: r([0.04, 0.925, 0.93, 0.065], FOOT, { flow: 'h', align: 'left' }) }, decor: [{ key: 'barTop', kind: 'block', at: [0, 0, 1, 0.11], color: 'deep' }, { key: 'barLow', kind: 'block', at: [0, 0.77, 1, 0.23], color: 'deep' }] },
    },
  },
  {
    id: 'mapFirst',
    label: 'Map off the edge',
    blurb: 'The map bleeds off the frame’s edge (the top; in 9:16 the foot); the headline sits clear of it',
    purpose: 'Look first, then read: the map pulls you in, the words land after',
    group: 'map',
    title: 72,
    classes: {
      portrait: { regions: { hero: r([0, 0, 1, 0.6], []), badge: r([0.06, 0.02, 0.5, 0.03], ['designation']), head: r([0.06, 0.625, 0.88, 0.15], HEAD, { align: 'left' }), info: r([0.06, 0.785, 0.88, 0.1], INFO, { flow: 'h', align: 'left' }), foot: r([0.06, 0.895, 0.88, 0.095], FOOT, { flow: 'h', align: 'left' }) }, decor: [{ key: 'edge', kind: 'bar', at: [0.06, 0.6, 0.2, 0.009], color: 'signal' }] },
      // (9:16: the headline leads and the map runs off the foot of the frame, the credit on its shade.)
      tall: { regions: { badge: r([0.07, 0.035, 0.6, 0.022], ['designation']), head: r([0.07, 0.07, 0.86, 0.15], HEAD, { align: 'left' }), info: r([0.07, 0.23, 0.86, 0.1], INFO, { align: 'left' }), hero: r([0, 0.36, 1, 0.64], []), foot: r([0.07, 0.915, 0.86, 0.07], FOOT, { align: 'left' }) }, decor: [{ key: 'edge', kind: 'bar', at: [0.07, 0.355, 0.25, 0.006], color: 'signal' }, { key: 'shade', kind: 'scrim', at: [0, 0.88, 1, 0.12], dir: 'up', over: true }] },
      square: { regions: { hero: r([0, 0, 1, 0.57], []), badge: r([0.05, 0.02, 0.5, 0.035], ['designation']), head: r([0.05, 0.595, 0.9, 0.15], HEAD, { align: 'left' }), info: r([0.05, 0.755, 0.9, 0.11], INFO, { flow: 'h', align: 'left' }), foot: r([0.05, 0.875, 0.9, 0.115], FOOT, { flow: 'h', align: 'left' }) }, decor: [{ key: 'edge', kind: 'bar', at: [0.05, 0.57, 0.2, 0.01], color: 'signal' }] },
      wide: { regions: { hero: r([0, 0, 1, 0.66], []), badge: r([0.03, 0.03, 0.28, 0.05], ['designation']), head: r([0.035, 0.69, 0.53, 0.2], HEAD, { align: 'left' }), info: r([0.6, 0.69, 0.37, 0.2], INFO, { flow: 'h', align: 'left' }), foot: r([0.035, 0.9, 0.93, 0.085], FOOT, { flow: 'h', align: 'left' }) }, decor: [{ key: 'edge', kind: 'bar', at: [0.035, 0.66, 0.15, 0.012], color: 'signal' }] },
    },
  },
  {
    id: 'split',
    label: 'Split screen',
    blurb: 'Map on one side, the story on a solid side',
    purpose: 'Two halves in balance: the evidence and the explanation',
    group: 'panel',
    title: 64,
    classes: {
      portrait: { regions: { hero: r([0, 0, 0.56, 1], []), badge: r([0.6, 0.025, 0.36, 0.03], ['designation']), head: r([0.6, 0.07, 0.36, 0.28], HEAD, { align: 'left' }), info: r([0.6, 0.37, 0.36, 0.4], INFO, { align: 'left' }), foot: r([0.6, 0.79, 0.36, 0.19], FOOT, { align: 'left' }) }, decor: [{ key: 'side', kind: 'block', at: [0.56, 0, 0.44, 1], color: 'surface' }, { key: 'edge', kind: 'bar', at: [0.56, 0, 0.008, 1], color: 'signal', optional: true }] },
      tall: { regions: { badge: r([0.07, 0.03, 0.6, 0.022], ['designation']), head: r([0.07, 0.065, 0.86, 0.17], HEAD, { align: 'left' }), info: r([0.07, 0.25, 0.86, 0.13], INFO, { flow: 'h', align: 'left' }), foot: r([0.07, 0.39, 0.86, 0.06], FOOT, { flow: 'h', align: 'left' }), hero: r([0, 0.46, 1, 0.54], []) }, decor: [{ key: 'side', kind: 'block', at: [0, 0, 1, 0.46], color: 'surface' }, { key: 'edge', kind: 'bar', at: [0, 0.46, 1, 0.005], color: 'signal', optional: true }] },
      square: { regions: { hero: r([0, 0, 0.56, 1], []), head: r([0.6, 0.06, 0.36, 0.26], HEAD, { align: 'left' }), badge: r([0.6, 0.015, 0.36, 0.035], ['designation']), info: r([0.6, 0.34, 0.36, 0.38], INFO, { align: 'left' }), foot: r([0.6, 0.75, 0.36, 0.22], FOOT, { align: 'left' }) }, decor: [{ key: 'side', kind: 'block', at: [0.56, 0, 0.44, 1], color: 'surface' }, { key: 'edge', kind: 'bar', at: [0.56, 0, 0.008, 1], color: 'signal', optional: true }] },
      wide: { regions: { hero: r([0, 0, 0.58, 1], []), head: r([0.62, 0.08, 0.34, 0.25], HEAD, { align: 'left' }), badge: r([0.62, 0.025, 0.3, 0.045], ['designation']), info: r([0.62, 0.36, 0.34, 0.38], INFO, { align: 'left' }), foot: r([0.62, 0.77, 0.34, 0.19], FOOT, { align: 'left' }) }, decor: [{ key: 'side', kind: 'block', at: [0.58, 0, 0.42, 1], color: 'surface' }, { key: 'edge', kind: 'bar', at: [0.58, 0, 0.005, 1], color: 'signal', optional: true }] },
    },
  },
  {
    id: 'rail',
    label: 'Sidebar',
    blurb: 'A solid rail holds every word; the map takes the rest',
    purpose: 'Reference: everything you need to know in one column',
    group: 'panel',
    title: 52,
    classes: {
      portrait: { regions: { head: r([0.04, 0.04, 0.28, 0.24], HEAD, { align: 'left' }), badge: r([0.04, 0.285, 0.28, 0.03], ['designation']), info: r([0.04, 0.33, 0.28, 0.5], INFO, { align: 'left' }), foot: r([0.04, 0.84, 0.28, 0.14], FOOT, { align: 'left' }), hero: r([0.36, 0.025, 0.615, 0.95], []) }, decor: [{ key: 'rail', kind: 'block', at: [0, 0, 0.34, 1], color: 'surface' }, { key: 'edge', kind: 'bar', at: [0.34, 0, 0.006, 1], color: 'signal', optional: true }] },
      tall: { regions: { hero: r([0.4, 0, 0.6, 1], []), badge: r([0.04, 0.03, 0.33, 0.02], ['designation']), head: r([0.04, 0.065, 0.33, 0.22], HEAD, { align: 'left' }), info: r([0.04, 0.3, 0.33, 0.5], INFO, { align: 'left' }), foot: r([0.04, 0.82, 0.33, 0.16], FOOT, { align: 'left' }) }, decor: [{ key: 'rail', kind: 'block', at: [0, 0, 0.4, 1], color: 'surface' }, { key: 'edge', kind: 'bar', at: [0.4, 0, 0.005, 1], color: 'signal', optional: true }] },
      square: { regions: { head: r([0.035, 0.05, 0.3, 0.27], HEAD, { align: 'left' }), badge: r([0.035, 0.008, 0.3, 0.035], ['designation']), info: r([0.035, 0.34, 0.3, 0.44], INFO, { align: 'left' }), foot: r([0.035, 0.8, 0.3, 0.18], FOOT, { align: 'left' }), hero: r([0.38, 0.03, 0.595, 0.94], []) }, decor: [{ key: 'rail', kind: 'block', at: [0, 0, 0.36, 1], color: 'surface' }, { key: 'edge', kind: 'bar', at: [0.36, 0, 0.006, 1], color: 'signal', optional: true }] },
      wide: { regions: { head: r([0.025, 0.06, 0.25, 0.25], HEAD, { align: 'left' }), badge: r([0.025, 0.015, 0.25, 0.04], ['designation']), info: r([0.025, 0.34, 0.25, 0.46], INFO, { align: 'left' }), foot: r([0.025, 0.82, 0.25, 0.15], FOOT, { align: 'left' }), hero: r([0.32, 0.04, 0.655, 0.92], []) }, decor: [{ key: 'rail', kind: 'block', at: [0, 0, 0.3, 1], color: 'surface' }, { key: 'edge', kind: 'bar', at: [0.3, 0, 0.004, 1], color: 'signal', optional: true }] },
    },
  },
  {
    id: 'grid',
    label: 'Modular grid',
    blurb: 'An analyst’s dashboard: every map, number and key on a module of its own',
    purpose: 'Analysis: several views and figures side by side, nothing hidden',
    group: 'panel',
    title: 50,
    classes: {
      portrait: { regions: { badge: r([0.04, 0.012, 0.45, 0.026], ['designation']), head: r([0.06, 0.055, 0.56, 0.12], HEAD, { align: 'left' }), side: r([0.68, 0.05, 0.28, 0.13], ['legend'], { align: 'left' }), hero: r([0.04, 0.21, 0.6, 0.48], []), stack: r([0.66, 0.21, 0.3, 0.48], ['count', 'card', 'clock', 'chart'], { align: 'left', tiles: true }), low: r([0.04, 0.71, 0.92, 0.15], ['fact', 'ticker', 'timeline', 'validity'], { flow: 'h', align: 'left', tiles: true }), foot: r([0.05, 0.885, 0.9, 0.105], ['brand', 'credit'], { flow: 'h', align: 'left' }) }, decor: [{ key: 'headTile', kind: 'panel', at: [0.04, 0.04, 0.92, 0.155], color: 'surface' }, { key: 'heroTile', kind: 'panel', at: 'hero', pad: 0.008, color: 'surface' }] },
      tall: { regions: { badge: r([0.05, 0.025, 0.6, 0.02], ['designation']), head: r([0.07, 0.06, 0.86, 0.1], HEAD, { align: 'left' }), stack: r([0.04, 0.19, 0.36, 0.52], ['count', 'card', 'clock', 'chart', 'legend'], { align: 'left', tiles: true }), hero: r([0.43, 0.19, 0.53, 0.52], []), side: r([0.04, 0.73, 0.44, 0.15], ['legend'], { align: 'left', tiles: true }), low: r([0.52, 0.73, 0.44, 0.15], ['fact', 'ticker', 'timeline', 'validity'], { align: 'left', tiles: true }), foot: r([0.06, 0.895, 0.88, 0.08], ['brand', 'credit'], { align: 'left' }) }, decor: [{ key: 'headTile', kind: 'panel', at: [0.04, 0.05, 0.92, 0.12], color: 'surface' }, { key: 'heroTile', kind: 'panel', at: 'hero', pad: 0.006, color: 'surface' }] },
      square: { regions: { badge: r([0.03, 0.01, 0.4, 0.03], ['designation']), head: r([0.05, 0.06, 0.5, 0.13], HEAD, { align: 'left' }), side: r([0.6, 0.05, 0.36, 0.15], ['legend'], { align: 'left' }), hero: r([0.03, 0.235, 0.62, 0.55], []), stack: r([0.67, 0.235, 0.3, 0.55], ['count', 'card', 'clock', 'chart'], { align: 'left', tiles: true }), low: r([0.03, 0.8, 0.62, 0.1], ['fact', 'ticker', 'timeline', 'validity'], { flow: 'h', align: 'left', tiles: true }), foot: r([0.67, 0.8, 0.3, 0.19], ['brand', 'credit'], { align: 'left' }) }, decor: [{ key: 'headTile', kind: 'panel', at: [0.03, 0.04, 0.94, 0.17], color: 'surface' }, { key: 'heroTile', kind: 'panel', at: 'hero', pad: 0.008, color: 'surface' }] },
      wide: { regions: { badge: r([0.02, 0.02, 0.25, 0.045], ['designation']), head: r([0.03, 0.09, 0.42, 0.16], HEAD, { align: 'left' }), stack: r([0.02, 0.29, 0.44, 0.4], ['count', 'card', 'clock', 'chart'], { align: 'left', tiles: true }), hero: r([0.48, 0.03, 0.5, 0.66], []), side: r([0.02, 0.72, 0.3, 0.17], ['legend'], { align: 'left', tiles: true }), low: r([0.34, 0.72, 0.64, 0.17], ['fact', 'ticker', 'timeline', 'validity'], { flow: 'h', align: 'left', tiles: true }), foot: r([0.03, 0.91, 0.94, 0.08], ['brand', 'credit'], { flow: 'h', align: 'left' }) }, decor: [{ key: 'headTile', kind: 'panel', at: [0.02, 0.075, 0.44, 0.19], color: 'surface' }, { key: 'heroTile', kind: 'panel', at: 'hero', pad: 0.006, color: 'surface' }] },
    },
  },
  {
    id: 'magazine',
    label: 'Magazine spread',
    blurb: 'An asymmetric page: a big headline, pull-quote numbers in a margin column, the map set off-center',
    purpose: 'Feature story: a designed page with rhythm and tension',
    group: 'type',
    title: 104,
    classes: {
      portrait: { regions: { badge: r([0.06, 0.02, 0.4, 0.028], ['designation']), head: r([0.06, 0.06, 0.6, 0.32], HEAD, { align: 'left' }), side: r([0.73, 0.06, 0.23, 0.32], ['count', 'card', 'clock', 'legend', 'chart'], { align: 'left' }), hero: r([0.3, 0.42, 0.7, 0.45], []), margin: r([0.06, 0.44, 0.2, 0.42], ['fact', 'ticker', 'timeline', 'validity'], { align: 'left' }), foot: r([0.06, 0.9, 0.88, 0.09], ['brand', 'credit'], { flow: 'h', align: 'left' }) }, decor: [{ key: 'colRule', kind: 'rule', at: [0.7, 0.06, 0, 0.32], color: 'line' }, { key: 'block', kind: 'block', at: [0.27, 0.4, 0.03, 0.49], color: 'signal', optional: true }] },
      tall: { regions: { badge: r([0.07, 0.03, 0.5, 0.02], ['designation']), head: r([0.07, 0.06, 0.6, 0.3], HEAD, { align: 'left' }), side: r([0.72, 0.06, 0.24, 0.3], ['count', 'card', 'clock', 'legend', 'chart'], { align: 'left' }), hero: r([0.3, 0.4, 0.7, 0.42], []), margin: r([0.07, 0.42, 0.2, 0.38], ['fact', 'ticker', 'timeline', 'validity'], { align: 'left' }), foot: r([0.07, 0.86, 0.86, 0.12], ['brand', 'credit'], { align: 'left' }) }, decor: [{ key: 'colRule', kind: 'rule', at: [0.7, 0.06, 0, 0.3], color: 'line' }, { key: 'block', kind: 'block', at: [0.27, 0.38, 0.025, 0.46], color: 'signal', optional: true }] },
      square: { regions: { badge: r([0.05, 0.02, 0.4, 0.035], ['designation']), head: r([0.05, 0.07, 0.6, 0.32], HEAD, { align: 'left' }), side: r([0.72, 0.07, 0.24, 0.32], ['count', 'card', 'clock', 'legend', 'chart'], { align: 'left' }), hero: r([0.3, 0.43, 0.7, 0.47], []), margin: r([0.05, 0.45, 0.21, 0.42], ['fact', 'ticker', 'timeline', 'validity'], { align: 'left' }), foot: r([0.05, 0.915, 0.9, 0.08], ['brand', 'credit'], { flow: 'h', align: 'left' }) }, decor: [{ key: 'colRule', kind: 'rule', at: [0.69, 0.07, 0, 0.32], color: 'line' }, { key: 'block', kind: 'block', at: [0.27, 0.41, 0.03, 0.5], color: 'signal', optional: true }] },
      wide: { regions: { badge: r([0.04, 0.04, 0.28, 0.045], ['designation']), head: r([0.04, 0.11, 0.44, 0.46], HEAD, { align: 'left' }), hero: r([0.5, 0, 0.5, 0.74], []), margin: r([0.04, 0.6, 0.2, 0.3], ['count', 'card', 'clock', 'chart'], { align: 'left' }), side: r([0.26, 0.6, 0.22, 0.3], ['legend', 'fact', 'ticker', 'timeline', 'validity'], { align: 'left' }), foot: r([0.52, 0.78, 0.45, 0.19], ['brand', 'credit'], { align: 'left' }) }, decor: [{ key: 'colRule', kind: 'rule', at: [0.25, 0.6, 0, 0.3], color: 'line' }, { key: 'block', kind: 'block', at: [0.5, 0.74, 0.5, 0.012], color: 'signal', optional: true }] },
    },
  },
  {
    id: 'typeLead',
    label: 'Headline-led',
    blurb: "The headline is the picture: huge type on the data's color, the map as a strip",
    purpose: 'Impact: a statement that reads from across the room',
    group: 'type',
    title: 190,
    classes: {
      portrait: { regions: { hero: r([0, 0, 1, 0.3], []), badge: r([0.06, 0.32, 0.45, 0.028], ['designation']), head: r([0.06, 0.36, 0.88, 0.4], HEAD, { align: 'left' }), info: r([0.06, 0.785, 0.88, 0.1], INFO, { flow: 'h', align: 'left' }), foot: r([0.06, 0.9, 0.88, 0.09], FOOT, { flow: 'h', align: 'left' }) }, decor: [{ key: 'top', kind: 'block', at: [0, 0.3, 1, 0.47], color: 'deep' }, { key: 'bar', kind: 'bar', at: [0, 0.3, 1, 0.012], color: 'signal' }] },
      tall: { regions: { hero: r([0, 0, 1, 0.3], []), badge: r([0.07, 0.315, 0.6, 0.02], ['designation']), head: r([0.07, 0.345, 0.86, 0.38], HEAD, { align: 'left' }), info: r([0.07, 0.755, 0.86, 0.13], INFO, { align: 'left' }), foot: r([0.07, 0.9, 0.86, 0.08], FOOT, { align: 'left' }) }, decor: [{ key: 'top', kind: 'block', at: [0, 0.3, 1, 0.44], color: 'deep' }, { key: 'bar', kind: 'bar', at: [0, 0.3, 1, 0.012], color: 'signal' }] },
      square: { regions: { hero: r([0, 0, 1, 0.3], []), badge: r([0.05, 0.32, 0.45, 0.032], ['designation']), head: r([0.05, 0.365, 0.9, 0.38], HEAD, { align: 'left' }), info: r([0.05, 0.775, 0.9, 0.1], INFO, { flow: 'h', align: 'left' }), foot: r([0.05, 0.895, 0.9, 0.095], FOOT, { flow: 'h', align: 'left' }) }, decor: [{ key: 'top', kind: 'block', at: [0, 0.3, 1, 0.46], color: 'deep' }, { key: 'bar', kind: 'bar', at: [0, 0.3, 1, 0.012], color: 'signal' }] },
      wide: { regions: { badge: r([0.04, 0.04, 0.3, 0.045], ['designation']), head: r([0.04, 0.1, 0.58, 0.62], HEAD, { align: 'left' }), info: r([0.04, 0.76, 0.58, 0.12], INFO, { flow: 'h', align: 'left' }), foot: r([0.04, 0.9, 0.58, 0.08], FOOT, { flow: 'h', align: 'left' }), hero: r([0.66, 0, 0.34, 1], []) }, decor: [{ key: 'top', kind: 'block', at: [0, 0, 0.66, 0.74], color: 'deep' }, { key: 'bar', kind: 'bar', at: [0, 0, 0.66, 0.012], color: 'signal' }] },
    },
  },
  {
    id: 'spotlight',
    label: 'Spotlight',
    blurb: 'The map as a square set off to one side in a mat, the headline and facts beside or below',
    purpose: 'One place, singled out: a portrait of the event',
    group: 'type',
    title: 70,
    maxMaps: 1,
    // (No circle crop: a radar map draws its own color bar and product line in its corners.)
    classes: {
      portrait: { regions: { badge: r([0.06, 0.025, 0.4, 0.028], ['designation']), side: r([0.06, 0.09, 0.27, 0.46], ['count', 'card', 'clock', 'legend', 'chart'], { align: 'left' }), hero: r([0.34, 0.02, 0.64, 0.58], [], { square: true }), head: r([0.06, 0.62, 0.88, 0.17], HEAD, { align: 'left' }), info: r([0.06, 0.8, 0.88, 0.09], INFO, { flow: 'h', align: 'left' }), foot: r([0.06, 0.9, 0.88, 0.09], FOOT, { flow: 'h', align: 'left' }) }, decor: [{ key: 'mat', kind: 'frame', at: 'hero', pad: 0.014, color: 'mat' }] },
      tall: { regions: { badge: r([0.07, 0.04, 0.5, 0.02], ['designation']), hero: r([0.12, 0.08, 0.86, 0.46], [], { square: true }), head: r([0.07, 0.56, 0.86, 0.14], HEAD, { align: 'left' }), side: r([0.07, 0.71, 0.86, 0.1], ['count', 'card', 'clock', 'legend', 'chart'], { flow: 'h', align: 'left' }), info: r([0.07, 0.82, 0.86, 0.08], INFO, { flow: 'h', align: 'left' }), foot: r([0.07, 0.91, 0.86, 0.07], FOOT, { align: 'left' }) }, decor: [{ key: 'mat', kind: 'frame', at: 'hero', pad: 0.014, color: 'mat' }] },
      square: { regions: { head: r([0.05, 0.08, 0.34, 0.34], HEAD, { align: 'left' }), info: r([0.05, 0.45, 0.34, 0.35], INFO, { align: 'left' }), badge: r([0.05, 0.025, 0.34, 0.035], ['designation']), hero: r([0.42, 0.08, 0.55, 0.76], [], { square: true }), foot: r([0.05, 0.86, 0.9, 0.125], FOOT, { flow: 'h', align: 'left' }) }, decor: [{ key: 'mat', kind: 'frame', at: 'hero', pad: 0.014, color: 'mat' }] },
      wide: { regions: { head: r([0.05, 0.12, 0.4, 0.3], HEAD, { align: 'left' }), info: r([0.05, 0.45, 0.4, 0.3], INFO, { align: 'left' }), badge: r([0.05, 0.05, 0.3, 0.05], ['designation']), foot: r([0.05, 0.8, 0.4, 0.16], FOOT, { align: 'left' }), hero: r([0.5, 0.06, 0.46, 0.88], [], { square: true }) }, decor: [{ key: 'mat', kind: 'frame', at: 'hero', pad: 0.014, color: 'mat' }] },
    },
  },
  {
    id: 'statsLead',
    numbers: true,
    label: 'Numbers first',
    blurb: 'The figures are the headline: big numbers lead, the map is the supporting inset',
    purpose: 'The scale of it: how many, how much, at a glance',
    group: 'data',
    title: 48,
    lead: NUMBERS,
    classes: {
      portrait: { regions: { badge: r([0.06, 0.02, 0.45, 0.028], ['designation']), head: r([0.06, 0.06, 0.88, 0.11], HEAD, { align: 'left' }), hero: r([0.06, 0.19, 0.88, 0.37], []), inset: r([0.36, 0.59, 0.6, 0.3], ['map', 'chart']), side: r([0.06, 0.59, 0.27, 0.3], ['legend', 'fact', 'ticker', 'clock', 'timeline', 'card', 'count'], { align: 'left' }), foot: r([0.06, 0.905, 0.88, 0.085], FOOT, { flow: 'h', align: 'left' }) }, decor: [{ key: 'rule', kind: 'rule', at: [0.06, 0.575, 0.88, 0], color: 'line' }, { key: 'mark', kind: 'bar', at: [0.06, 0.175, 0.14, 0.008], color: 'signal' }] },
      tall: { regions: { badge: r([0.07, 0.035, 0.5, 0.02], ['designation']), head: r([0.07, 0.065, 0.86, 0.1], HEAD, { align: 'left' }), hero: r([0.07, 0.18, 0.86, 0.36], []), inset: r([0.07, 0.56, 0.86, 0.24], ['map', 'chart']), side: r([0.07, 0.815, 0.86, 0.08], ['legend', 'fact', 'ticker', 'clock', 'timeline', 'card', 'count'], { flow: 'h', align: 'left' }), foot: r([0.07, 0.905, 0.86, 0.08], FOOT, { align: 'left' }) }, decor: [{ key: 'rule', kind: 'rule', at: [0.07, 0.55, 0.86, 0], color: 'line' }, { key: 'mark', kind: 'bar', at: [0.07, 0.17, 0.16, 0.005], color: 'signal' }] },
      square: { regions: { badge: r([0.05, 0.02, 0.45, 0.035], ['designation']), head: r([0.05, 0.065, 0.9, 0.11], HEAD, { align: 'left' }), hero: r([0.05, 0.195, 0.9, 0.36], []), inset: r([0.4, 0.58, 0.56, 0.31], ['map', 'chart']), side: r([0.05, 0.58, 0.32, 0.31], ['legend', 'fact', 'ticker', 'clock', 'timeline', 'card', 'count'], { align: 'left' }), foot: r([0.05, 0.905, 0.9, 0.085], FOOT, { flow: 'h', align: 'left' }) }, decor: [{ key: 'rule', kind: 'rule', at: [0.05, 0.568, 0.9, 0], color: 'line' }, { key: 'mark', kind: 'bar', at: [0.05, 0.18, 0.12, 0.009], color: 'signal' }] },
      wide: { regions: { badge: r([0.04, 0.04, 0.3, 0.045], ['designation']), head: r([0.04, 0.1, 0.52, 0.12], HEAD, { align: 'left' }), hero: r([0.04, 0.25, 0.52, 0.52], []), inset: r([0.6, 0.06, 0.37, 0.6], ['map', 'chart']), side: r([0.6, 0.69, 0.37, 0.2], ['legend', 'fact', 'ticker', 'clock', 'timeline', 'card', 'count'], { align: 'left' }), foot: r([0.04, 0.82, 0.52, 0.15], FOOT, { align: 'left' }) }, decor: [{ key: 'mark', kind: 'bar', at: [0.04, 0.225, 0.1, 0.012], color: 'signal' }] },
    },
  },
  {
    id: 'infographic',
    numbers: true,
    label: 'Infographic',
    blurb: 'A row of figure tiles across the top, then the map beside a numbered-list column',
    purpose: 'Explain it: the figures, then where, then the detail',
    group: 'data',
    title: 58,
    classes: {
      portrait: { regions: { badge: r([0.25, 0.012, 0.5, 0.026], ['designation']), head: r([0.06, 0.045, 0.88, 0.12], HEAD, { align: 'center' }), band: r([0.04, 0.18, 0.92, 0.17], ['count', 'card', 'clock'], { flow: 'h', align: 'center', tiles: true }), hero: r([0.04, 0.37, 0.56, 0.5], []), list: r([0.63, 0.37, 0.33, 0.5], ['legend', 'fact', 'ticker', 'timeline', 'chart', 'validity'], { align: 'left', tiles: true }), foot: r([0.06, 0.885, 0.88, 0.105], ['brand', 'credit'], { align: 'center' }) }, decor: [] },
      tall: { regions: { badge: r([0.2, 0.03, 0.6, 0.02], ['designation']), head: r([0.07, 0.06, 0.86, 0.11], HEAD, { align: 'center' }), hero: r([0.04, 0.19, 0.92, 0.3], []), band: r([0.04, 0.51, 0.44, 0.37], ['count', 'card', 'clock'], { align: 'center', tiles: true }), list: r([0.52, 0.51, 0.44, 0.37], ['legend', 'fact', 'ticker', 'timeline', 'chart', 'validity'], { align: 'left', tiles: true }), foot: r([0.07, 0.9, 0.86, 0.085], ['brand', 'credit'], { align: 'center' }) }, decor: [] },
      square: { regions: { badge: r([0.25, 0.01, 0.5, 0.03], ['designation']), head: r([0.05, 0.05, 0.9, 0.11], HEAD, { align: 'center' }), band: r([0.03, 0.175, 0.94, 0.17], ['count', 'card', 'clock'], { flow: 'h', align: 'center', tiles: true }), hero: r([0.03, 0.365, 0.57, 0.51], []), list: r([0.63, 0.365, 0.34, 0.51], ['legend', 'fact', 'ticker', 'timeline', 'chart', 'validity'], { align: 'left', tiles: true }), foot: r([0.05, 0.89, 0.9, 0.1], ['brand', 'credit'], { flow: 'h', align: 'center' }) }, decor: [] },
      wide: { regions: { badge: r([0.38, 0.015, 0.24, 0.04], ['designation']), head: r([0.2, 0.06, 0.6, 0.12], HEAD, { align: 'center' }), band: r([0.025, 0.21, 0.24, 0.66], ['count', 'card', 'clock'], { align: 'center', tiles: true }), hero: r([0.29, 0.21, 0.42, 0.66], []), list: r([0.735, 0.21, 0.24, 0.66], ['legend', 'fact', 'ticker', 'timeline', 'chart', 'validity'], { align: 'left', tiles: true }), foot: r([0.05, 0.9, 0.9, 0.085], ['brand', 'credit'], { flow: 'h', align: 'center' }) }, decor: [] },
    },
  },
];
// Designs retired for repeating another's wireframe: a piece remixed with one keeps a close match.
export const RECIPE_ALIASES = { editorial: 'magazine', poster: 'typeLead', framed: 'cinematic', bands: 'typeLead', bento: 'grid', centered: 'stack' };
export const RECIPE_IDS = RECIPES.map((x) => x.id);
export const recipeOf = (id) => RECIPES.find((x) => x.id === (RECIPE_ALIASES[id] || id)) || null;

// The class of a frame from its proportions.
export function frameClass(w, h) {
  const a = h / w;
  if (a >= 1.55) return 'tall';
  if (a >= 1.12) return 'portrait';
  if (a >= 0.85) return 'square';
  return 'wide';
}
// A recipe's spec for a frame (a class it lacks borrows the nearest one).
export function specFor(recipe, w, h) {
  const c = frameClass(w, h);
  const order = { tall: ['tall', 'portrait', 'square'], portrait: ['portrait', 'square', 'tall'], square: ['square', 'portrait', 'wide'], wide: ['wide', 'square', 'portrait'] }[c];
  for (const k of order) if (recipe.classes[k]) return recipe.classes[k];
  return Object.values(recipe.classes)[0];
}

// Does a recipe fit this piece? -> { ok, why }
export function recipeFits(recipe, needs) {
  // An image under or between the words: with no map or photo it's only a stacked page again.
  if (recipe.picture && !needs.maps && !needs.photos) return { ok: false, why: 'Needs a map or a photo.' };
  // Figures that lead: with none, the times or a legend would be made the headline.
  if (recipe.numbers && !needs.numbers) return { ok: false, why: 'Needs figures (counts, cards or a chart).' };
  if (recipe.maxMaps != null && needs.maps > recipe.maxMaps) return { ok: false, why: `Holds ${recipe.maxMaps} map; this piece has ${needs.maps}.` };
  return { ok: true, why: '' };
}
