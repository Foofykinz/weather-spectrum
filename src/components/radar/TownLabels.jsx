import { useEffect, useRef } from 'react';
import { useMap } from 'react-leaflet';
import L from 'leaflet';
import { boundsOf } from '../../broadcast/event';
import { insideRings, ringsOfGeometry } from '../../warnings/facts';

// Big, readable town names for a warning close-up (the broadcast's warning
// screen), drawn above the radar, roads and warning outlines so they read over
// any radar color. Towns are the Census places of warnings/towns.js.
//
//   in the path (named in the "In the path" list, in or near the warning):  largest, dot in the warning's color
//   inside the warning polygon:                     large, white
//   outside it:                                     smaller and dimmer, for orientation
//
// Labels don't overlap: the most important are placed first and a label that
// would collide (to the right of its dot, then to the left) is left out.
// Layout reruns when the map moves; nothing is fetched here.

const PANE = 'towns';
const PANE_Z = '455'; // above warnings (440) and the basemap's roads and labels (450), below storm markers (460)
const MAX_INSIDE = 24;
const MAX_OUTSIDE = 24;
const NEAR = 0.25; // degrees around the warning's box where a named town still counts (as in broadcast/event.js pathTowns)
const STYLE = {
  path: { size: 34, weight: 800, color: '#ffffff', dot: 16, halo: 3 },
  inside: { size: 29, weight: 700, color: '#ffffff', dot: 12, halo: 3 },
  outside: { size: 20, weight: 600, color: '#d6dbe3', dot: 7, halo: 2 },
};

const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const halo = (px) =>
  [
    [px, 0], [-px, 0], [0, px], [0, -px], [px, px], [-px, px], [px, -px], [-px, -px],
  ]
    .map(([x, y]) => `${x}px ${y}px 0 #000`)
    .concat('0 0 6px rgba(0,0,0,0.9)')
    .join(',');

function icon(name, kind, left, color, font) {
  const s = STYLE[kind];
  const dotColor = kind === 'path' ? color : kind === 'inside' ? '#ffffff' : '#c3cad4';
  const gap = s.dot / 2 + 6;
  const label = `position:absolute;top:0;${left ? `right:${gap}px` : `left:${gap}px`};transform:translateY(-55%);white-space:nowrap;`
    + `font:${s.weight} ${s.size}px/1 ${font};color:${s.color};text-shadow:${halo(s.halo)};letter-spacing:0.01em;`;
  const dot = `position:absolute;left:${-s.dot / 2}px;top:${-s.dot / 2}px;width:${s.dot}px;height:${s.dot}px;border-radius:50%;`
    + `background:${dotColor};border:${kind === 'outside' ? 1.5 : 2.5}px solid #000;box-sizing:border-box;`;
  return L.divIcon({
    className: 'ws-town',
    iconSize: [0, 0],
    iconAnchor: [0, 0],
    html: `<div style="${dot}"></div><div style="${label}">${esc(name)}</div>`,
  });
}

// Text width in the label's font, measured on a small canvas (made once).
let measureCtx = null;
const textWidth = (name, kind, font) => {
  const s = STYLE[kind];
  measureCtx ||= document.createElement('canvas').getContext('2d');
  if (!measureCtx) return name.length * s.size * 0.56; // no 2D canvas: a generous guess
  measureCtx.font = `${s.weight} ${s.size}px ${font}`;
  return measureCtx.measureText(name).width;
};
// The label's box beside its dot, with a little room for the outline.
const boxOf = (p, name, kind, left, font) => {
  const s = STYLE[kind];
  const w = textWidth(name, kind, font) + s.dot / 2 + 6 + s.halo * 2;
  const h = s.size * 0.95;
  return left ? [p.x - w, p.y - h / 2, p.x + s.dot / 2, p.y + h / 2] : [p.x - s.dot / 2, p.y - h / 2, p.x + w, p.y + h / 2];
};
const hits = (a, b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];

// towns: rows [name, state, lon, lat, population] (null while loading: nothing drawn).
// geometry: the warning polygon. path: town names in the "In the path" list. color: the warning's color.
export default function TownLabels({ towns, geometry, path = [], color = '#ff0000' }) {
  const map = useMap();
  const group = useRef(null);

  useEffect(() => {
    if (!map.getPane(PANE)) {
      const pane = map.createPane(PANE);
      pane.style.zIndex = PANE_Z;
      pane.style.pointerEvents = 'none';
    }
    const g = L.layerGroup().addTo(map);
    group.current = g;
    return () => {
      g.remove();
      group.current = null;
    };
  }, [map]);

  useEffect(() => {
    const g = group.current;
    if (!g) return undefined;
    if (!towns?.length) {
      g.clearLayers();
      return undefined;
    }
    const rings = ringsOfGeometry(geometry);
    const { box } = geometry ? boundsOf(geometry) : { box: null };
    const named = new Set(path.map((n) => n.toLowerCase()));
    // The page's font (Leaflet sets its own on the map). Its quotes become single
    // quotes: the label's style is an HTML attribute in double quotes.
    const font = (getComputedStyle(map.getContainer().parentElement || document.body).fontFamily || 'sans-serif').replace(/"/g, "'");
    let frame = 0;

    const layout = () => {
      g.clearLayers();
      const size = map.getSize();
      const view = map.getBounds().pad(0.05);
      const s = view.getSouth();
      const n = view.getNorth();
      const w = view.getWest();
      const e = view.getEast();
      const picks = [];
      for (const t of towns) {
        const [name, , lon, lat, pop] = t;
        if (lat < s || lat > n || lon < w || lon > e) continue;
        const inBox = box && lat >= box[0][0] && lat <= box[1][0] && lon >= box[0][1] && lon <= box[1][1];
        const inside = inBox && insideRings(rings, lon, lat);
        // A town the path list names counts even just outside the outline (a storm "near Tuskegee").
        const nearBox = box && lat >= box[0][0] - NEAR && lat <= box[1][0] + NEAR && lon >= box[0][1] - NEAR && lon <= box[1][1] + NEAR;
        const kind = nearBox && named.has(name.toLowerCase()) ? 'path' : inside ? 'inside' : 'outside';
        picks.push({ name, lat, lon, pop, kind, rank: kind === 'path' ? 0 : kind === 'inside' ? 1 : 2 });
      }
      picks.sort((a, b) => a.rank - b.rank || b.pop - a.pop);
      const placed = [];
      const seen = new Set();
      let inside = 0;
      let outside = 0;
      for (const t of picks) {
        if (t.kind === 'outside' ? outside >= MAX_OUTSIDE : inside >= MAX_INSIDE) continue;
        const key = t.name.toLowerCase();
        if (seen.has(key) && t.kind !== 'outside') continue; // a name listed twice nearby
        const p = map.latLngToContainerPoint([t.lat, t.lon]);
        let left = false;
        let b = boxOf(p, t.name, t.kind, false, font);
        const off = (r) => r[0] < 4 || r[1] < 4 || r[2] > size.x - 4 || r[3] > size.y - 4;
        if (off(b) || placed.some((o) => hits(b, o))) {
          left = true;
          b = boxOf(p, t.name, t.kind, true, font);
          if (off(b) || placed.some((o) => hits(b, o))) continue;
        }
        placed.push(b);
        seen.add(key);
        if (t.kind === 'outside') outside++;
        else inside++;
        L.marker([t.lat, t.lon], {
          pane: PANE,
          icon: icon(t.name, t.kind, left, color, font),
          interactive: false,
          keyboard: false,
          zIndexOffset: t.kind === 'path' ? 2000 : t.kind === 'inside' ? 1000 : 0,
        }).addTo(g);
      }
    };
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(layout);
    };
    schedule();
    map.on('moveend zoomend resize', schedule);
    return () => {
      cancelAnimationFrame(frame);
      map.off('moveend zoomend resize', schedule);
      g.clearLayers();
    };
  }, [map, towns, geometry, path.join('|'), color]); // eslint-disable-line react-hooks/exhaustive-deps

  return null;
}
