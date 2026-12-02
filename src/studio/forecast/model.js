// The custom forecast document: everything a forecaster made, kept apart
// from official data. Saved inside a Studio project (state.forecast) and
// versioned on its own (schema), with migrations for older documents.
//
// {
//   schema, kind (a FORECAST_TEMPLATES id), title, subtitle,
//   categories: [category] (categories.js),
//   features: [GeoJSON Feature] in lon/lat, properties.role:
//     'zone'   Polygon | MultiPolygon: an area (category, or its own colors)
//     'line'   LineString: a line, contour, front or isobar (properties.front)
//     'arrow'  LineString: an arrow (kind 'arrow' | 'motion' | 'wind')
//     'circle' Point + properties.radius (meters on the ground)
//     'point'  Point: a marker (symbol 'dot' | 'H' | 'L' | 'temp' | 'x' | 'star' | 'triangle')
//     'text'   Point: a label pinned to a place
//   legend: { show, layout, position, heading, font, size, background, opacity, swatch, showRanges, showUnused, hidden: [category id] },
//   times: { issued, validFrom, validTo, tz } (times.js),
//   creator: { name, mode: 'independent' | 'byline' },
//   view: { w, e, s, n } the map framing (lon/lat), fitted to every shape,
//   map: { states, counties, cities, towns, interstates, highways, stateLabels, land, water, boundary, labelColor },
//   refs: [{ id, on, opacity, inExport }] official reference layers (only the
//     choice: their data loads from the source and is never copied in here),
//   basedOn: { name, issued } when started from an earlier forecast,
// }

import { presetCategories } from './categories.js';
import { localZone } from './times.js';

export const FORECAST_SCHEMA = 1;

let n = 0;
export const newFeatureId = () => `f${Date.now().toString(36)}${(n++).toString(36)}`;

export const REGIONS = [
  { id: 'us', label: 'Lower 48', box: { w: -125, e: -66.9, s: 24.4, n: 49.4 } },
  { id: 'ne', label: 'Northeast', box: { w: -80.6, e: -66.9, s: 38.6, n: 47.5 } },
  { id: 'ma', label: 'Mid-Atlantic', box: { w: -83.7, e: -73.8, s: 36.4, n: 42.3 } },
  { id: 'se', label: 'Southeast', box: { w: -91.7, e: -75.4, s: 24.4, n: 37.0 } },
  { id: 'ov', label: 'Ohio Valley', box: { w: -91.5, e: -80.5, s: 35.6, n: 42.2 } },
  { id: 'mw', label: 'Upper Midwest', box: { w: -97.5, e: -82.4, s: 39.5, n: 49.4 } },
  { id: 'gp', label: 'Great Plains', box: { w: -104.1, e: -94.4, s: 33.6, n: 49.0 } },
  { id: 'sp', label: 'Southern Plains', box: { w: -106.7, e: -93.5, s: 25.8, n: 37.1 } },
  { id: 'gc', label: 'Gulf Coast', box: { w: -97.8, e: -81.0, s: 25.0, n: 33.2 } },
  { id: 'rk', label: 'Rockies', box: { w: -114.1, e: -102.0, s: 36.9, n: 49.0 } },
  { id: 'sw', label: 'Southwest', box: { w: -124.5, e: -103.0, s: 31.3, n: 42.0 } },
  { id: 'nw', label: 'Northwest', box: { w: -124.8, e: -111.0, s: 41.9, n: 49.0 } },
];
export const US_BOX = REGIONS[0].box;

// The templates: one engine, different starting points (categories, title,
// legend heading and the tools that suit them). None starts with anything
// drawn: what goes on the map is the forecaster's own decision.
export const FORECAST_TEMPLATES = [
  { id: 'fSevere', label: 'Severe weather outlook', blurb: 'Your threat levels for severe storms', preset: 'severe', title: 'Severe weather outlook', heading: 'Severe storm threat', tool: 'polygon' },
  { id: 'fTornado', label: 'Tornado probability', blurb: 'Your chance of a tornado nearby', preset: 'probability', title: 'Tornado forecast', heading: 'Chance of a tornado', tool: 'polygon' },
  { id: 'fHail', label: 'Hail probability', blurb: 'Your chance of large hail', preset: 'probability', title: 'Hail forecast', heading: 'Chance of large hail', tool: 'polygon' },
  { id: 'fWind', label: 'Damaging wind', blurb: 'Your chance of damaging wind', preset: 'probability', title: 'Damaging wind forecast', heading: 'Chance of damaging wind', tool: 'polygon' },
  { id: 'fSnow', label: 'Snowfall accumulation', blurb: 'Snow totals, trace to 12"+', preset: 'snow', title: 'Snowfall forecast', heading: 'Expected snowfall', tool: 'contour' },
  { id: 'fIce', label: 'Ice accumulation', blurb: 'Freezing rain ice totals', preset: 'ice', title: 'Ice accumulation forecast', heading: 'Expected ice', tool: 'contour' },
  { id: 'fRain', label: 'Rainfall accumulation', blurb: 'Rain totals in inches', preset: 'rain', title: 'Rainfall forecast', heading: 'Expected rainfall', tool: 'contour' },
  { id: 'fFlood', label: 'Flash flood risk', blurb: 'Your flash flooding risk levels', preset: 'flood', title: 'Flash flood risk', heading: 'Flash flood risk', tool: 'polygon' },
  { id: 'fTemps', label: 'Highs and lows', blurb: 'Your temperatures by place', preset: 'temps', title: 'Temperature forecast', heading: 'Temperatures', tool: 'temp' },
  { id: 'fTiming', label: 'Storm arrival timing', blurb: 'When storms arrive, by area', preset: 'timing', title: 'Storm timing', heading: 'Storms arrive', tool: 'polygon' },
  { id: 'fSurface', label: 'Surface analysis', blurb: 'Fronts, highs, lows and isobars', preset: 'none', title: 'Surface weather map', heading: 'Key', tool: 'cold' },
  { id: 'fPtype', label: 'Winter precipitation type', blurb: 'Rain, mix, sleet, ice and snow', preset: 'ptype', title: 'Precipitation type forecast', heading: 'Precipitation type', tool: 'polygon' },
  { id: 'fBlank', label: 'Blank map', blurb: 'Start from an empty map', preset: 'none', title: 'Forecast', heading: 'Legend', tool: 'polygon' },
];
export const isForecastTemplate = (id) => FORECAST_TEMPLATES.some((t) => t.id === id);
export const forecastTemplate = (id) => FORECAST_TEMPLATES.find((t) => t.id === id) || FORECAST_TEMPLATES[FORECAST_TEMPLATES.length - 1];

export const DEFAULT_LEGEND = {
  show: true,
  layout: 'auto', // 'auto' | 'horizontal' | 'vertical'
  position: 'below', // 'below' | 'tl' | 'tr' | 'bl' | 'br' (on the map)
  heading: '',
  font: 'body', // 'body' | 'head' (the brand's fonts)
  size: 1,
  background: '#0b1220',
  opacity: 0.85,
  swatch: 'square', // 'square' | 'round' | 'line'
  showRanges: false,
  showUnused: false,
  hidden: [],
};
export const DEFAULT_MAP = {
  states: true,
  counties: false,
  cities: true,
  towns: true,
  interstates: true,
  highways: true,
  stateLabels: true,
  land: '#162238', // the plain map
  water: '#0d1526',
  boundary: '#e2e8f0',
  labelColor: '#ffffff',
};

export function newForecast(kind, patch = {}) {
  const t = forecastTemplate(kind);
  return {
    schema: FORECAST_SCHEMA,
    kind: t.id,
    title: t.title,
    subtitle: '',
    categories: presetCategories(t.preset),
    features: [],
    legend: { ...DEFAULT_LEGEND, heading: t.heading },
    times: { issued: '', validFrom: '', validTo: '', tz: localZone() },
    creator: { name: '', mode: 'independent' },
    view: { ...US_BOX },
    map: { ...DEFAULT_MAP },
    refs: [],
    basedOn: null,
    ...patch,
  };
}

// Older documents brought up to date (and anything malformed made safe).
export function migrateForecast(doc) {
  if (!doc || typeof doc !== 'object') return null;
  const d = { ...doc };
  // schema 0 (before versioning) had no schema field: nothing to change yet.
  d.schema = FORECAST_SCHEMA;
  if (!Array.isArray(d.categories)) d.categories = [];
  if (!Array.isArray(d.features)) d.features = [];
  // Shapes are never changed in place, so a shape that already has its id is kept as it is (Studio's undo shares it between steps).
  d.features = d.features.filter((f) => f && f.type === 'Feature' && f.geometry && f.properties?.role).map((f) => (f.id ? f : { ...f, id: newFeatureId() }));
  d.legend = { ...DEFAULT_LEGEND, ...(d.legend || {}) };
  d.map = { ...DEFAULT_MAP, ...(d.map || {}) };
  d.times = { issued: '', validFrom: '', validTo: '', tz: localZone(), ...(d.times || {}) };
  d.creator = { name: '', mode: 'independent', ...(d.creator || {}) };
  if (!d.view || ![d.view.w, d.view.e, d.view.s, d.view.n].every(Number.isFinite) || d.view.e <= d.view.w || d.view.n <= d.view.s) d.view = { ...US_BOX };
  if (!Array.isArray(d.refs)) d.refs = [];
  if (!FORECAST_TEMPLATES.some((t) => t.id === d.kind)) d.kind = 'fBlank';
  return d;
}

// The same forecast, ready for a new forecast period: drawing, categories and
// design kept; the times cleared so an old issue time is never reused.
export function forNewPeriod(doc) {
  return { ...doc, times: { issued: '', validFrom: '', validTo: '', tz: doc.times?.tz || localZone() }, basedOn: { title: doc.title, issued: doc.times?.issued || null, tz: doc.times?.tz || null } };
}
// A reusable template from a forecast: its look, categories, legend, map and
// framing, with nothing drawn and no times (so nothing old shows as current).
export function asTemplate(doc, name) {
  const { features, times, basedOn, ...rest } = doc; // eslint-disable-line no-unused-vars
  return { name, saved: Date.now(), doc: { ...rest, features: [], times: { issued: '', validFrom: '', validTo: '', tz: doc.times?.tz || localZone() }, basedOn: null } };
}

// ---------- features

export function newFeature(role, geometry, props = {}) {
  return { type: 'Feature', id: newFeatureId(), geometry, properties: { role, ...props } };
}
export const featureLabel = (f, cats) => {
  const p = f.properties;
  if (p.name) return p.name;
  if (p.role === 'zone' || p.role === 'circle') {
    const c = cats.find((x) => x.id === p.category);
    return `${p.role === 'circle' ? 'Circle' : 'Area'}${c ? `: ${c.label}` : ''}`;
  }
  if (p.role === 'line') return p.front ? FRONT_NAMES[p.front] || 'Line' : p.smooth ? 'Contour' : 'Line';
  if (p.role === 'arrow') return p.kind === 'motion' ? 'Storm motion' : p.kind === 'wind' ? 'Wind' : 'Arrow';
  if (p.role === 'text') return `Label: ${String(p.text || '').slice(0, 24)}`;
  if (p.role === 'point') return p.symbol === 'H' ? 'High pressure' : p.symbol === 'L' ? 'Low pressure' : p.symbol === 'temp' ? `Temperature ${p.value ?? ''}` : 'Point';
  return 'Shape';
};
export const FRONT_NAMES = {
  cold: 'Cold front',
  warm: 'Warm front',
  stationary: 'Stationary front',
  occluded: 'Occluded front',
  dryline: 'Dryline',
  trough: 'Trough',
  isobar: 'Isobar',
};
