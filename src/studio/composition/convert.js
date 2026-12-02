// "Customize layout": a template's graphic broken into editable elements,
// placed where the template draws each part in the shape you're in, so you
// can move, resize and restyle every one. The data stays bound: the title is
// still your forecast's title, the map still shows your forecast, the legend,
// designation, times and credit are still built from it (and stay required).
//
// forecastParts({ doc, layout, style, accent, backdrop, refs, logo }) -> elements
//   layout: canvas.js graphicLayout('forecast', shape) ({ fw, fh, col, map, head, below, belowH })
// No DOM: tested in Node (scripts/test-composition.mjs).

import { newElement, newId } from './document.js';

const lighter = (hex) => {
  const n = parseInt(String(hex || '#0b1220').replace('#', ''), 16);
  return `rgb(${[(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.min(255, Math.round(v * 1.12 + 6))).join(',')})`;
};

// badgeText: the designation's words (its badge hugs them, as the template's does; about 15 px a letter at 24 px with spacing).
export function forecastParts({ doc, layout: L, style = {}, accent = '#38bdf8', backdrop = 'plain', refs = [], logo = false, badgeText = 'Independent forecast' }) {
  const badgeW = Math.min(1020, badgeText.length * 17.5 + 56);
  const s = L.col.s;
  // Column units (1080 wide, as the template draws) -> canvas pixels.
  const X = (x) => L.col.x + x * s;
  const Y = (y) => L.col.y + y * s;
  const box = (x, y, w, h) => ({ x: X(x), y: Y(y), w: w * s, h: h * s });
  const text = { font: style.font || 'inter', color: style.text || '#ffffff', shadow: false, valign: 'middle', lineHeight: 1.1, letterSpacing: 0, case: 'none', fit: 'shrink', padding: 0 };
  const mapId = newId('m');
  const els = [];
  els.push(newElement('rect', { name: 'Background', locked: true, box: { x: 0, y: 0, w: L.fw, h: L.fh }, style: { fill: null, gradient: { angle: 90, stops: [[0, style.bg || '#0b1220'], [1, lighter(style.bg)]] }, stroke: null, strokeW: 0, radius: 0, shadow: false } }));
  els.push(newElement('rect', { name: 'Accent bar', box: box(0, L.head - 8, 1080, 8), style: { fill: accent, stroke: null, strokeW: 0, radius: 0, shadow: false } }));
  const sub = String(doc.subtitle || '').trim();
  els.push(newElement('text', { name: 'Title', source: { forecast: 'title' }, box: box(30, sub ? 90 : 96, 1020, sub ? 80 : 100), style: { ...text, size: 68 * s, weight: 900, color: style.title || '#ffffff', align: 'center' } }));
  els.push(newElement('text', { name: 'Second line', source: { forecast: 'subtitle' }, box: box(40, 178, 1000, 40), style: { ...text, size: 32 * s, weight: 700, color: accent, align: 'center', case: 'upper', letterSpacing: 1.5 } }));
  els.push(
    newElement('map', {
      id: mapId,
      name: 'Forecast map',
      box: { ...L.map },
      map: {
        view: { ...doc.view },
        basemap: backdrop,
        look: doc.map || null,
        layers: [{ forecast: true }, ...refs.filter((r) => r.on && r.inExport !== false).map((r) => ({ ref: r.id, opacity: r.opacity ?? 0.6 }))],
        link: null,
        labels: true,
        roads: !!(doc.map?.interstates || doc.map?.highways || doc.map?.towns),
      },
      style: { radius: L.map.r || 0, stroke: null, strokeW: 0 },
    })
  );
  const below = doc.legend?.position && doc.legend.position !== 'below' ? null : true;
  els.push(
    newElement('legend', {
      name: 'Legend',
      source: { map: mapId, forecast: true },
      box: below ? box(40, L.below + 16, 1000, L.belowH - 170) : { x: L.map.x + 22, y: L.map.y + 22, w: L.map.w * 0.42, h: L.map.h * 0.5 },
      style: { size: 24, scale: s, color: '#ffffff', fill: below ? null : doc.legend?.background || 'rgba(11,18,32,0.85)', radius: 14, layout: doc.legend?.layout === 'vertical' || !below ? 'vertical' : 'horizontal', padding: below ? 0 : 20, align: below ? 'center' : 'left' },
    })
  );
  els.push(newElement('designation', { name: 'Independent forecast', source: { forecast: true }, box: box(540 - badgeW / 2, 24, badgeW, 46), style: { ...text, size: 24 * s, weight: 800, color: '#ffffff', align: 'center', case: 'upper', letterSpacing: 2, fill: 'rgba(8,12,22,0.92)', border: accent, borderW: 2.5 * s, radius: 23 * s, padding: 0 } }));
  els.push(newElement('validity', { name: 'Forecast times', source: { forecast: true }, box: box(30, L.below + L.belowH - 150, 1020, 44), style: { ...text, size: 26 * s, weight: 700, color: style.text || '#ffffff', align: 'center' } }));
  if (logo) els.push(newElement('image', { name: 'Your logo', asset: 'brand:logo', box: box(40, L.below + L.belowH - 82, 200, 56), style: { fit: 'contain', focus: [0, 0.5], radius: 0, stroke: null, strokeW: 0, shadow: false } }));
  else els.push(newElement('text', { name: 'Your name', source: { brand: 'name' }, box: box(40, L.below + L.belowH - 74, 340, 40), style: { ...text, size: 28 * s, weight: 800, align: 'left' } }));
  els.push(newElement('credit', { name: 'Source credit', source: { forecast: 'credit', map: mapId }, box: box(400, L.below + L.belowH - 96, 640, 86), style: { ...text, size: 20 * s, weight: 500, color: 'rgba(255,255,255,0.72)', align: 'left', fit: 'shrink', lineHeight: 1.22 } }));
  return els;
}
