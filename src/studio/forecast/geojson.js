// GeoJSON in and out for custom forecasts. Export: a FeatureCollection of
// your features as drawn (smooth shapes as their curves, circles as their
// outlines on the ground), each with its category's label, value range and
// color, plus a "forecast" member describing the forecast (independent, its
// times, its categories). Import: any GeoJSON Feature, FeatureCollection or
// geometry, checked point by point; what can't be used is skipped and counted.
// Times are never imported: a forecast's issue and valid times are always set
// for the forecast being made.

import { lonLatToWorld, worldToLonLat } from '../projection.js';
import { checkGeometry, geodesicCircle, spline, openRing, orientRing, roundLonLat, repairPolygon } from './geo.js';
import { newFeature } from './model.js';
import { isColor, newCatId, rangeText } from './categories.js';
import { isoTime, timeOf } from './times.js';

const smoothRing = (ring) => {
  const w = openRing(ring).map(lonLatToWorld);
  return spline(w, true, 8).map((p) => roundLonLat(worldToLonLat(p)));
};
const smoothLine = (line) => spline(line.map(lonLatToWorld), false, 8).map((p) => roundLonLat(worldToLonLat(p)));

// The geometry as it's drawn.
function drawnGeometry(f) {
  const p = f.properties;
  const g = f.geometry;
  if (p.role === 'circle') return { type: 'Polygon', coordinates: [geodesicCircle(g.coordinates, p.radius || 0, 96).map(roundLonLat)] };
  if (!p.smooth) return g;
  if (g.type === 'Polygon') return { type: 'Polygon', coordinates: g.coordinates.map(smoothRing) };
  if (g.type === 'MultiPolygon') return { type: 'MultiPolygon', coordinates: g.coordinates.map((rings) => rings.map(smoothRing)) };
  if (g.type === 'LineString' && g.coordinates.length >= 3) return { type: 'LineString', coordinates: smoothLine(g.coordinates) };
  return g;
}

export function toGeoJSON(doc, { brandName = '' } = {}) {
  const cats = new Map((doc.categories || []).map((c) => [c.id, c]));
  const features = (doc.features || [])
    .filter((f) => !f.properties.hidden)
    .map((f) => {
      const { locked, hidden, smooth, category, ...rest } = f.properties; // eslint-disable-line no-unused-vars
      const c = category && cats.get(category);
      const props = { ...rest };
      if (c) Object.assign(props, { category: c.label, category_id: c.id, value_min: c.min ?? null, value_max: c.max ?? null, units: c.units || null, range: rangeText(c) || null, color: c.color });
      if (f.properties.role === 'circle') Object.assign(props, { center: f.geometry.coordinates, radius_m: Math.round(f.properties.radius || 0) });
      return { type: 'Feature', id: f.id, geometry: drawnGeometry(f), properties: props };
    });
  return {
    type: 'FeatureCollection',
    forecast: {
      independent: true,
      note: 'An independent forecast, not an official National Weather Service product.',
      by: String(doc.creator?.name || brandName || '').trim() || null,
      title: doc.title,
      subtitle: doc.subtitle || null,
      kind: doc.kind,
      // ISO 8601 with the UTC offset in effect, so a time in the hour that
      // repeats when clocks fall back names one instant (the same one the image shows).
      issued: isoTime(doc.times, 'issued'),
      valid_from: isoTime(doc.times, 'validFrom'),
      valid_to: isoTime(doc.times, 'validTo'),
      issued_utc: timeOf(doc.times, 'issued')?.toISOString() || null,
      valid_from_utc: timeOf(doc.times, 'validFrom')?.toISOString() || null,
      valid_to_utc: timeOf(doc.times, 'validTo')?.toISOString() || null,
      time_zone: doc.times?.tz || null,
      categories: (doc.categories || []).map(({ id, name, label, min, max, units, color, fillOpacity, outline, outlineWidth, order }) => ({ id, name, label, min, max, units, color, fillOpacity, outline, outlineWidth, order })),
    },
    features,
  };
}

// ---------- import

const MAX_FEATURES = 2000;
const str = (v, n = 120) => (typeof v === 'string' ? v.slice(0, n) : typeof v === 'number' && Number.isFinite(v) ? String(v).slice(0, n) : '');
const num = (v, lo, hi, d) => (Number.isFinite(Number(v)) ? Math.max(lo, Math.min(hi, Number(v))) : d);
const ROLES = new Set(['zone', 'line', 'arrow', 'circle', 'point', 'text']);
const FRONTS = new Set(['cold', 'warm', 'stationary', 'occluded', 'dryline', 'trough', 'isobar']);
const SYMBOLS = new Set(['dot', 'x', 'star', 'triangle', 'H', 'L', 'temp']);

// Only the properties this editor understands, each checked.
function cleanProps(role, p, catId) {
  const o = { role };
  if (catId) o.category = catId;
  if (p.name) o.name = str(p.name, 60);
  if (isColor(p.fill)) o.fill = p.fill;
  if (isColor(p.stroke)) o.stroke = p.stroke;
  if (isColor(p.color) && !catId && role !== 'zone') o.color = p.color;
  if (p.fillOpacity != null) o.fillOpacity = num(p.fillOpacity, 0, 1, 0.4);
  if (p.strokeWidth != null) o.strokeWidth = num(p.strokeWidth, 0, 24, 3);
  if (['solid', 'dashed', 'dotted'].includes(p.dash)) o.dash = p.dash;
  if (role === 'line' && FRONTS.has(p.front)) {
    o.front = p.front;
    o.flip = !!p.flip;
  }
  if (p.label != null) o.label = str(p.label, 40);
  if (role === 'arrow') o.kind = ['arrow', 'motion', 'wind'].includes(p.kind) ? p.kind : 'arrow';
  if (role === 'point') {
    o.symbol = SYMBOLS.has(p.symbol) ? p.symbol : 'dot';
    if (p.value != null) o.value = str(p.value, 6).replace(/[^0-9.-]/g, '');
    if (p.size != null) o.size = num(p.size, 0.6, 2, 1);
  }
  if (role === 'text') {
    o.text = str(p.text ?? p.name ?? p.label ?? 'Label', 120) || 'Label';
    o.size = num(p.size, 18, 96, 40);
    o.color = isColor(p.color) ? p.color : '#ffffff';
    o.weight = num(p.weight, 400, 900, 800);
    o.halo = p.halo !== false;
    o.bg = typeof p.bg === 'string' && /^rgba?\([\d\s.,]+\)$|^#[0-9a-f]{6}$/i.test(p.bg) ? p.bg : null;
  }
  return o;
}

// text: the file's contents. doc: the forecast it's going into.
// -> { features, categories (new ones to add), skipped, problems: [text] }
export function fromGeoJSON(text, doc) {
  let j;
  try {
    j = JSON.parse(text);
  } catch {
    throw new Error("That file isn't valid GeoJSON (it couldn't be read as JSON).");
  }
  const raw = j?.type === 'FeatureCollection' ? j.features : j?.type === 'Feature' ? [j] : j?.type && j.coordinates ? [{ type: 'Feature', geometry: j, properties: {} }] : null;
  if (!Array.isArray(raw)) throw new Error("That file isn't GeoJSON: it needs a FeatureCollection, a Feature or a geometry.");
  if (raw.length > MAX_FEATURES) throw new Error(`That file has ${raw.length.toLocaleString('en-US')} features; the most a forecast can take is ${MAX_FEATURES.toLocaleString('en-US')}.`);
  // Categories: matched to yours by label; the file's own (from a Weather Spectrum export) are added when new.
  const byLabel = new Map((doc.categories || []).map((c) => [String(c.label).trim().toLowerCase(), c.id]));
  const fileCats = Array.isArray(j.forecast?.categories) ? j.forecast.categories : [];
  const newCats = [];
  const catFor = (label, fromFile) => {
    const k = String(label || '').trim().toLowerCase();
    if (!k) return null;
    if (byLabel.has(k)) return byLabel.get(k);
    const fc = fromFile || fileCats.find((c) => String(c.label).trim().toLowerCase() === k);
    if (!fc) return null;
    const c = {
      id: newCatId(),
      name: str(fc.name || fc.label, 30),
      label: str(fc.label, 40),
      min: Number.isFinite(fc.min) ? fc.min : null,
      max: Number.isFinite(fc.max) ? fc.max : null,
      units: str(fc.units, 10),
      color: isColor(fc.color) ? fc.color : '#38bdf8',
      fillOpacity: num(fc.fillOpacity, 0.1, 1, 0.55),
      outline: isColor(fc.outline) ? fc.outline : isColor(fc.color) ? fc.color : '#38bdf8',
      outlineWidth: num(fc.outlineWidth, 0, 10, 3),
      order: (doc.categories || []).length + newCats.length,
    };
    newCats.push(c);
    byLabel.set(k, c.id);
    return c.id;
  };
  const features = [];
  const problems = [];
  let skipped = 0;
  for (const f of raw) {
    const g = f?.geometry;
    const p = f?.properties && typeof f.properties === 'object' ? f.properties : {};
    if (!g || !['Point', 'LineString', 'Polygon', 'MultiPolygon', 'MultiLineString'].includes(g.type)) {
      skipped++;
      continue;
    }
    const chk = checkGeometry(g);
    if (!chk.ok) {
      skipped++;
      if (problems.length < 5) problems.push(chk.errors[0]);
      continue;
    }
    let role = ROLES.has(p.role) ? p.role : g.type === 'Point' ? (p.text ? 'text' : 'point') : g.type.includes('Line') ? 'line' : 'zone';
    let geometry = g;
    // Circles come back as circles when the file says where and how big.
    if (role === 'circle') {
      const c = p.center;
      if (Array.isArray(c) && checkGeometry({ type: 'Point', coordinates: c }).ok && Number.isFinite(p.radius_m)) geometry = { type: 'Point', coordinates: roundLonLat(c) };
      else role = 'zone';
    }
    if (role === 'zone' && !g.type.includes('Polygon')) role = g.type === 'Point' ? 'point' : 'line';
    if ((role === 'line' || role === 'arrow') && !g.type.includes('Line')) role = g.type === 'Point' ? 'point' : 'zone';
    if ((role === 'point' || role === 'text') && g.type !== 'Point') role = g.type.includes('Line') ? 'line' : 'zone';
    if (g.type === 'MultiLineString' && role === 'arrow') role = 'line';
    // Polygons: rounded, outer rings counterclockwise, crossings split into simple areas.
    if (role === 'zone') {
      const polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
      geometry = { type: 'MultiPolygon', coordinates: polys.map((rings) => rings.map((r, i) => orientRing(r.map(roundLonLat), i === 0))) };
      if (chk.crossings) geometry = repairPolygon(geometry) || geometry;
      if (geometry.type === 'MultiPolygon' && geometry.coordinates.length === 1) geometry = { type: 'Polygon', coordinates: geometry.coordinates[0] };
    } else if (g.type === 'LineString') geometry = { type: 'LineString', coordinates: g.coordinates.map(roundLonLat) };
    else if (g.type === 'Point' && role !== 'circle') geometry = { type: 'Point', coordinates: roundLonLat(g.coordinates) };
    const catId = role === 'zone' || role === 'circle' || role === 'line' || (role === 'point' && p.symbol === 'temp') ? catFor(p.category ?? p.category_label ?? null) : null;
    const props = cleanProps(role, p, catId);
    if (role === 'circle') props.radius = num(p.radius_m, 0, 5e6, 0);
    features.push(newFeature(role, geometry, Object.fromEntries(Object.entries(props).filter(([k]) => k !== 'role'))));
  }
  return { features, categories: newCats, skipped, problems };
}
