// "Terrain" basemap: satellite imagery of the land with county and state
// lines, red interstates with route shields, and town names.
//
// The imagery comes from the USGS National Map (public domain, no key, CORS
// allowed so the post maker can copy it). Roads, state lines, shields and
// names come from OpenFreeMap's vector tiles, using its "liberty" style for
// the shield images and fonts. OpenFreeMap has no US county lines, so those
// come from the Census: zoomed out, one light file for the whole country
// (public/data/county-lines.json, scripts/build-county-lines.mjs); zoomed in,
// detailed lines for just the states on screen (public/data/counties/,
// scripts/build-county-detail.mjs, attachCountyDetail below).

const USGS = (service) => `https://basemap.nationalmap.gov/arcgis/rest/services/${service}/MapServer/tile/{z}/{y}/{x}`;

export const USGS_ATTRIBUTION =
  '<a href="https://www.usgs.gov/programs/national-geospatial-program/national-map" target="_blank" rel="noopener noreferrer">USGS The National Map</a>';

const NAME = ['coalesce', ['get', 'name_en'], ['get', 'name']];
const notMaritime = ['!=', ['get', 'maritime'], 1];
const z = (...stops) => ['interpolate', ['linear'], ['zoom'], ...stops];
const MAJOR = ['match', ['get', 'class'], ['trunk', 'primary'], true, false];
const SECONDARY = ['match', ['get', 'class'], ['secondary', 'tertiary'], true, false];
const INTERSTATE = ['all', ['==', ['get', 'class'], 'motorway'], ['!=', ['get', 'ramp'], 1]];
// Layers with this metadata go in the half drawn above the radar (VectorBasemap).
export const ROADS_ABOVE = { 'ws:above': true };
export const drawnAboveRadar = (layer) => !!layer.metadata?.['ws:above'];

// Interstate shield images, drawn here instead of taken from the map style:
// the familiar blue shield with a red band across the top and a white edge.
// The style asks for 'ws-interstate-<digits>'; when MapLibre finds it missing
// (styleimagemissing), addInterstateShield draws it.
export const SHIELD_PREFIX = 'ws-interstate-';
const SHIELD_BLUE = '#003f87';
const SHIELD_RED = '#c8102e';

export function addInterstateShield(map, id) {
  if (!id.startsWith(SHIELD_PREFIX) || map.hasImage(id)) return;
  const digits = Math.max(1, Math.min(3, Number(id.slice(SHIELD_PREFIX.length)) || 2));
  const r = 2; // pixel ratio
  const w = (digits === 3 ? 28 : 22) * r;
  const h = 22 * r;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  // Shield outline: slightly dipped top, straight upper sides, curving to a point.
  const shape = (inset) => {
    const l = inset;
    const rt = w - inset;
    const top = inset;
    const mid = w / 2;
    ctx.beginPath();
    ctx.moveTo(l, top);
    ctx.quadraticCurveTo(mid / 2 + l / 2, top + 2.5 * r, mid, top + 1.5 * r);
    ctx.quadraticCurveTo((mid + rt) / 2, top + 2.5 * r, rt, top);
    ctx.lineTo(rt, h * 0.42);
    ctx.bezierCurveTo(rt, h * 0.75, mid + w * 0.18, h * 0.86, mid, h - inset);
    ctx.bezierCurveTo(mid - w * 0.18, h * 0.86, l, h * 0.75, l, h * 0.42);
    ctx.closePath();
  };
  shape(0.5 * r);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.save();
  shape(1.6 * r);
  ctx.clip();
  ctx.fillStyle = SHIELD_BLUE;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = SHIELD_RED;
  ctx.fillRect(0, 0, w, h * 0.28);
  ctx.restore();
  map.addImage(id, ctx.getImageData(0, 0, w, h), { pixelRatio: r });
}

// County lines switch from the national file to the detailed state files at
// this MapLibre zoom (one less than the Leaflet zoom: about city level).
const DETAIL_ZOOM = 7.5;
const COUNTY_PAINT = { 'line-color': '#0a0a0a', 'line-opacity': z(5, 0.55, 8, 0.85), 'line-width': z(5, 0.6, 8, 1, 12, 1.6) };

// Adds each state's detailed county lines the first time the map is zoomed in
// over it, so nobody downloads the whole country. base: the site's origin.
export function attachCountyDetail(map, base) {
  let index = null;
  const added = new Set();
  const check = async () => {
    if (map.getZoom() < DETAIL_ZOOM - 0.5) return;
    index ||= fetch(`${base}/data/counties/index.json`)
      .then((r) => (r.ok ? r.json() : {}))
      .catch(() => ({}));
    const boxes = await index;
    if (!map.getStyle()) return; // map removed meanwhile
    const b = map.getBounds();
    for (const [fp, [w, s, e, n]] of Object.entries(boxes)) {
      if (added.has(fp) || e < b.getWest() || w > b.getEast() || n < b.getSouth() || s > b.getNorth()) continue;
      added.add(fp);
      map.addSource(`counties-${fp}`, { type: 'geojson', data: `${base}/data/counties/${fp}.json` });
      map.addLayer(
        { id: `boundary_county_${fp}`, type: 'line', source: `counties-${fp}`, minzoom: DETAIL_ZOOM, layout: { 'line-join': 'round' }, paint: COUNTY_PAINT },
        map.getLayer('boundary_state') ? 'boundary_state' : undefined
      );
    }
  };
  map.on('moveend', check);
  if (map.isStyleLoaded()) check();
  else map.once('load', check);
}

// liberty: OpenFreeMap's liberty style JSON. countiesUrl: absolute URL of county-lines.json.
export function terrainStyle(liberty, countiesUrl) {
  const shields = liberty.layers.filter((l) => l.id === 'highway-shield-us-interstate' || l.id === 'road_shield_us');
  const layers = [
    { id: 'background', type: 'background', paint: { 'background-color': '#2a2f2a' } },
    {
      id: 'terrain',
      type: 'raster',
      source: 'usgs',
      paint: { 'raster-brightness-max': 0.92, 'raster-saturation': -0.05, 'raster-contrast': 0.05 },
    },
    { id: 'water', type: 'fill', source: 'openmaptiles', 'source-layer': 'water', filter: ['!=', ['get', 'brunnel'], 'tunnel'], paint: { 'fill-color': '#1f3a57' } },
    // Roads are drawn above the radar (ROADS_ABOVE), each with a dark or light edge
    // so it stays visible over any radar color. Smaller roads come in as the map
    // zooms in, thin and faint so they don't compete with the radar.
    {
      id: 'roads_minor',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'transportation',
      minzoom: 11,
      filter: ['match', ['get', 'class'], ['minor'], true, false],
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: { 'line-color': '#e5e7eb', 'line-opacity': z(11, 0.3, 13, 0.5), 'line-width': z(11, 0.6, 13, 1.2) },
      metadata: ROADS_ABOVE,
    },
    {
      id: 'roads_secondary_casing',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'transportation',
      minzoom: 8.5,
      filter: SECONDARY,
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: { 'line-color': '#000', 'line-opacity': z(8.5, 0.3, 11, 0.5), 'line-width': z(8.5, 1.8, 11, 2.8, 13, 3.6) },
      metadata: ROADS_ABOVE,
    },
    {
      id: 'roads_secondary',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'transportation',
      minzoom: 7.5,
      filter: SECONDARY,
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: { 'line-color': '#eef0f3', 'line-opacity': z(7.5, 0.45, 10, 0.8, 12, 0.9), 'line-width': z(7.5, 0.6, 10, 1.3, 12, 1.9) },
      metadata: ROADS_ABOVE,
    },
    {
      id: 'roads_major_casing',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'transportation',
      minzoom: 7,
      filter: MAJOR,
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: { 'line-color': '#000', 'line-opacity': z(7, 0.35, 10, 0.55), 'line-width': z(7, 1.6, 10, 2.8, 12, 3.8) },
      metadata: ROADS_ABOVE,
    },
    {
      id: 'roads_major',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'transportation',
      minzoom: 6,
      filter: MAJOR,
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: { 'line-color': '#f1f1ee', 'line-opacity': z(6, 0.55, 10, 0.85), 'line-width': z(6, 0.6, 10, 1.4, 12, 2.2) },
      metadata: ROADS_ABOVE,
    },
    {
      id: 'roads_interstate_casing',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'transportation',
      minzoom: 5,
      filter: INTERSTATE,
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: { 'line-color': '#ffffff', 'line-opacity': z(5, 0.35, 9, 0.7), 'line-width': z(5, 1.6, 7, 2.6, 10, 3.8, 12, 4.8) },
      metadata: ROADS_ABOVE,
    },
    {
      id: 'roads_interstate',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'transportation',
      minzoom: 4,
      filter: INTERSTATE,
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: { 'line-color': '#b3372c', 'line-opacity': 0.95, 'line-width': z(4, 0.7, 7, 1.3, 10, 2.2, 12, 3) },
      metadata: ROADS_ABOVE,
    },
    // County lines: thin and dark. State lines: black and heavier. Country: heavier still.
    {
      id: 'boundary_county',
      type: 'line',
      source: 'counties',
      minzoom: 5,
      maxzoom: DETAIL_ZOOM,
      layout: { 'line-join': 'round' },
      paint: COUNTY_PAINT,
    },
    {
      id: 'boundary_state',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'boundary',
      filter: ['all', ['==', ['get', 'admin_level'], 4], notMaritime],
      layout: { 'line-join': 'round' },
      paint: { 'line-color': '#0a0a0a', 'line-width': z(3, 0.8, 6, 1.6, 10, 2.4) },
    },
    {
      id: 'boundary_country',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'boundary',
      filter: ['all', ['==', ['get', 'admin_level'], 2], notMaritime],
      layout: { 'line-join': 'round' },
      paint: { 'line-color': '#000', 'line-width': z(3, 1.2, 6, 2.2, 10, 3) },
    },
    // Interstate shields from state zoom, in their real colors (drawn by
    // addInterstateShield); US and state route shields once zoomed in a bit more.
    ...shields.map((l) =>
      l.id === 'road_shield_us'
        ? { ...l, minzoom: 8 }
        : {
            ...l,
            minzoom: 6,
            layout: { ...l.layout, 'icon-image': ['concat', SHIELD_PREFIX, ['min', ['get', 'ref_length'], 3]], 'text-font': ['Noto Sans Bold'], 'text-offset': [0, 0.15] },
            paint: { ...l.paint, 'text-color': '#ffffff' },
          }
    ),
    {
      id: 'place_state',
      type: 'symbol',
      source: 'openmaptiles',
      'source-layer': 'place',
      maxzoom: 7,
      filter: ['==', ['get', 'class'], 'state'],
      layout: { 'text-field': NAME, 'text-font': ['Noto Sans Bold'], 'text-size': z(3, 10, 6, 13), 'text-transform': 'uppercase', 'text-letter-spacing': 0.15, 'text-max-width': 8 },
      paint: { 'text-color': 'rgba(255,255,255,0.75)', 'text-halo-color': 'rgba(0,0,0,0.85)', 'text-halo-width': 1.4 },
    },
    {
      id: 'place_village',
      type: 'symbol',
      source: 'openmaptiles',
      'source-layer': 'place',
      minzoom: 9,
      filter: ['==', ['get', 'class'], 'village'],
      layout: { 'text-field': NAME, 'text-font': ['Noto Sans Bold'], 'text-size': z(9, 11, 12, 15), 'text-max-width': 8 },
      paint: { 'text-color': '#f4f4f2', 'text-halo-color': 'rgba(0,0,0,0.95)', 'text-halo-width': 1.8 },
    },
    {
      id: 'place_town',
      type: 'symbol',
      source: 'openmaptiles',
      'source-layer': 'place',
      minzoom: 7,
      filter: ['==', ['get', 'class'], 'town'],
      layout: { 'text-field': NAME, 'text-font': ['Noto Sans Bold'], 'text-size': z(7, 12, 10, 16, 12, 18), 'text-max-width': 8 },
      paint: { 'text-color': '#ffffff', 'text-halo-color': 'rgba(0,0,0,0.95)', 'text-halo-width': 2 },
    },
    {
      id: 'place_city',
      type: 'symbol',
      source: 'openmaptiles',
      'source-layer': 'place',
      minzoom: 4,
      filter: ['==', ['get', 'class'], 'city'],
      layout: { 'text-field': NAME, 'text-font': ['Noto Sans Bold'], 'text-size': z(4, 11, 7, 15, 10, 19), 'text-max-width': 8 },
      paint: { 'text-color': '#ffffff', 'text-halo-color': 'rgba(0,0,0,0.95)', 'text-halo-width': 2.2 },
    },
  ];

  return {
    version: 8,
    sprite: liberty.sprite,
    glyphs: liberty.glyphs,
    sources: {
      openmaptiles: liberty.sources.openmaptiles,
      counties: { type: 'geojson', data: countiesUrl },
      usgs: {
        type: 'raster',
        tiles: [USGS('USGSImageryOnly')],
        tileSize: 256,
        maxzoom: 16,
      },
    },
    layers,
  };
}
