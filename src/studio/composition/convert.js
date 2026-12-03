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
import { paneRects } from '../layouts.js';

const lighter = (hex) => {
  const n = parseInt(String(hex || '#0b1220').replace('#', ''), 16);
  return `rgb(${[(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.min(255, Math.round(v * 1.12 + 6))).join(',')})`;
};

// badgeText: the designation's words (its badge hugs them, as the template's does; about 15 px a letter at 24 px with spacing).
// A forecast post (severe risk, rain, flooding rain, snow and ice, highs and
// lows: posts.js makePost) as parts. Every word, the map's data, the legend,
// the facts and the credit stay bound to the template's current build
// (source: { template }), so a refresh of the data updates them.
//   parts: the template's own (makePost's `parts`); view: the map's lon/lat box.
export function postParts({ parts, layout: L, view, style = {}, backdrop = 'plain', logo = false }) {
  const s = L.col.s;
  const X = (x) => L.col.x + x * s;
  const Y = (y) => L.col.y + y * s;
  const box = (x, y, w, h) => ({ x: X(x), y: Y(y), w: w * s, h: h * s });
  const fade = (hex, a) => {
    const n = parseInt(String(hex || '#ffffff').replace('#', ''), 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
  };
  const text = { font: style.font || 'inter', color: style.text || '#ffffff', shadow: false, valign: 'middle', lineHeight: 1.12, letterSpacing: 0, case: 'none', fit: 'shrink', padding: 0, align: 'center' };
  const mapId = newId('m');
  const els = [
    newElement('rect', { name: 'Background', role: 'background', locked: true, box: { x: 0, y: 0, w: L.fw, h: L.fh }, style: { fill: null, gradient: { angle: 90, stops: [[0, style.bg || '#0b1220'], [1, lighter(style.bg)]] }, stroke: null, strokeW: 0, radius: 0, shadow: false } }),
    newElement('text', { name: 'Title', source: { template: 'title' }, box: box(40, 56, 1000, 140), style: { ...text, size: 62 * s, weight: 800, color: style.title || '#ffffff', fit: 'wrap' } }),
    newElement('text', { name: 'Second line', source: { template: 'subtitle' }, box: box(40, 198, 1000, 44), style: { ...text, size: 32 * s, weight: 600, color: fade(style.text, 0.6) } }),
    newElement('map', {
      id: mapId,
      name: 'Map',
      box: { ...L.map },
      map: { view: { ...view }, basemap: backdrop, look: null, layers: [{ template: true }], link: null, labels: parts.cityLabels !== false, roads: false },
      style: { radius: L.map.r || 0, stroke: 'rgba(255,255,255,0.12)', strokeW: 2 },
    }),
  ];
  // The legend's rows as the template wraps them (swatch, label at 28 px: about 15 px a character, 1000 px a row).
  let rows = 0;
  let w = Infinity;
  for (const it of parts.legendItems || []) {
    const iw = 36 + String(it.label).length * 15 + 26;
    if (w + iw > 1000) {
      rows += 1;
      w = 0;
    }
    w += iw;
  }
  if (rows) els.push(newElement('legend', { name: 'Legend', source: { template: true, map: mapId }, box: box(40, L.below + 24, 1000, 44 * rows + 10), style: { size: 28, scale: s, color: style.text || '#ffffff', fill: null } }));
  const after = L.below + 46 + 44 * Math.max(0, rows - 1);
  (parts.factLines || []).slice(0, 3).forEach((_, i) => els.push(newElement('text', { name: i ? `Fact ${i + 1}` : 'Main fact', source: { template: 'fact', i }, box: box(40, after + 70 + i * 52 - 40, 1000, 52), style: { ...text, size: (i ? 34 : 40) * s, weight: i ? 600 : 700, color: i ? fade(style.text, 0.82) : style.text || '#ffffff' } })));
  if (logo) els.push(newElement('image', { name: 'Your logo', asset: 'brand:logo', box: box(390, L.foot - 55, 300, 70), style: { fit: 'contain', focus: [0.5, 0.5], radius: 0, stroke: null, strokeW: 0, shadow: false } }));
  else els.push(newElement('text', { name: 'Your name', source: { brand: 'name' }, box: box(40, L.foot - 34, 1000, 44), style: { ...text, size: 36 * s, weight: 700, color: fade(style.text, 0.82) } }));
  els.push(newElement('credit', { name: 'Source credit', source: { template: 'credit', map: mapId }, box: box(40, L.foot + 18, 1000, 70), style: { ...text, size: 24 * s, weight: 500, color: fade(style.text, 0.6), valign: 'top', lineHeight: 1.21, fit: 'shrink' } }));
  return els;
}

// Which data a briefing callout was made for: the briefing's title (the alert, the
// threat, the region...) and roughly where it points (to the degree). A callout made
// for other data is set back to the new data's (Studio: when you switch alerts, the
// old one's callout doesn't stay); your wording stays while it's still the same.
export const calloutSig = (title, c) => `${title || ''}|${Math.round(c.at?.[0] ?? 0)},${Math.round(c.at?.[1] ?? 0)}`;

// A briefing (warnings and advisories, severe threat, satellite, tornado
// tracks: briefing.js makeBriefing) as parts. Callouts become callout
// elements: their boxes yours to move, their pointers on their places through
// the map. base: the shape the template was drawn in (its callouts' boxes are
// measured there; other shapes place them at the same spot on their map).
export function briefingParts({ parts, layout: L, base, view, style = {}, headerStyle = 'bar', logo = false, title = null, subtitle = null }) {
  const s = L.col.s;
  const X = (x) => L.col.x + x * s;
  const Y = (y) => L.col.y + y * s;
  const box = (x, y, w, h) => ({ x: X(x), y: Y(y), w: w * s, h: h * s });
  const fade = (hex, a) => {
    const n = parseInt(String(hex || '#ffffff').replace('#', ''), 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
  };
  const color = parts.color || '#38bdf8';
  const banner = headerStyle === 'banner';
  const rgb = color.startsWith('#') ? [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16)) : [0, 0, 0];
  const lightBanner = banner && 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2] > 150;
  const text = { font: style.font || 'inter', shadow: false, valign: 'middle', lineHeight: 1.1, letterSpacing: 0, case: 'none', fit: 'shrink', padding: 0, align: 'center' };
  const hasSub = !!(subtitle ?? parts.subtitle);
  const mapId = newId('m');
  const els = [
    newElement('rect', { name: 'Background', role: 'background', locked: true, box: { x: 0, y: 0, w: L.fw, h: L.fh }, style: { fill: null, gradient: { angle: 90, stops: [[0, style.bg || '#0b1220'], [1, lighter(style.bg)]] }, stroke: null, strokeW: 0, radius: 0, shadow: false } }),
    // dataColor: the data's color (the alert's), given to it here; it follows the data while it's still that color.
    newElement('rect', { name: 'Header band', ...(banner ? { dataColor: color } : {}), box: box(0, 0, 1080, L.head - (banner ? 0 : 8)), style: { fill: banner ? color : style.bg || '#0b1220', stroke: null, strokeW: 0, radius: 0, shadow: false } }),
    ...(banner ? [] : [newElement('rect', { name: 'Accent bar', dataColor: color, box: box(0, L.head - 8, 1080, 8), style: { fill: color, stroke: null, strokeW: 0, radius: 0, shadow: false } })]),
    newElement('text', { name: 'Title', source: { template: 'title' }, box: box(20, hasSub ? 36 : 56, 1040, 82), style: { ...text, size: 76 * s, weight: 900, case: 'upper', letterSpacing: 1, color: banner ? (lightBanner ? '#0b1220' : '#ffffff') : style.title || '#ffffff' } }),
    newElement('text', { name: 'Second line', source: { template: 'subtitle' }, ...(banner ? {} : { dataColor: color }), box: box(40, 122, 1000, 46), style: { ...text, size: 36 * s, weight: 700, case: 'upper', color: banner ? (lightBanner ? 'rgba(11,18,32,0.8)' : 'rgba(255,255,255,0.85)') : color } }),
  ];
  // The map: one panel, or (a warning on radar) one per radar scan, each with its own view.
  const panes = parts.panes?.length ? paneRects(L.map, parts.panes.length) : [L.map];
  const views = Array.isArray(view) ? view : [view];
  panes.forEach((r, i) => {
    const one = panes.length === 1;
    els.push(newElement('map', { ...(i === 0 ? { id: mapId } : {}), name: one ? 'Map' : `Radar panel ${i + 1}`, box: { x: r.x, y: r.y, w: r.w, h: r.h }, map: { view: { ...views[i] }, basemap: parts.backdrop || style.backdrop || 'plain', look: null, layers: [{ template: true, ...(parts.panes ? { pane: i } : {}) }], link: null, labels: true, roads: false }, style: { radius: one ? L.map.r || 0 : 0, stroke: null, strokeW: 0 } }));
  });
  // Callouts, at the same spot on the map as in the shape they were drawn in.
  const k = s / base.col.s;
  let ci = -1;
  for (const c of parts.callouts || []) {
    if (!c.text) continue;
    ci++;
    if (!c.box) continue;
    const lines = String(c.text).split('\n').slice(0, 3);
    const w = (Math.max(...lines.map((l) => l.length)) * 19 + 58) * base.col.s;
    const h = (lines.length * 42 + 30) * base.col.s;
    const rx = (c.box.x - base.map.x) / base.map.w;
    const ry = (c.box.y - base.map.y) / base.map.h;
    els.push(newElement('callout', { name: 'Callout', source: { template: 'callout', i: ci, sig: calloutSig(parts.title, c), color: c.color || color }, text: c.text, at: c.at, map: mapId, box: { x: L.map.x + rx * L.map.w, y: L.map.y + ry * L.map.h, w: w * k, h: h * k }, style: { size: 34 * s, weight: 800, color: '#ffffff', accent: c.color || color, fill: 'rgba(8,12,22,0.9)', radius: 12, shadow: true } }));
  }
  if (parts.legend?.length || parts.factLines?.length) els.push(newElement('legend', { name: 'Legend and facts', source: { template: true, map: mapId }, box: box(0, L.below + 18, 1080, 140), style: { size: 27, scale: s, color: style.text || '#ffffff', fill: null } }));
  if (logo) els.push(newElement('image', { name: 'Your logo', asset: 'brand:logo', box: box(390, L.foot - 55, 300, 70), style: { fit: 'contain', focus: [0.5, 0.5], radius: 0, stroke: null, strokeW: 0, shadow: false } }));
  else els.push(newElement('text', { name: 'Your name', source: { brand: 'name' }, box: box(40, L.foot - 34, 1000, 44), style: { ...text, size: 36 * s, weight: 700, color: fade(style.text, 0.82) } }));
  els.push(newElement('credit', { name: 'Source credit', source: { template: 'credit', map: mapId }, box: box(40, L.foot + 14, 1000, 64), style: { ...text, size: 24 * s, weight: 500, color: fade(style.text, 0.6), valign: 'top', lineHeight: 1.21, fit: 'shrink' } }));
  return els;
}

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
  els.push(newElement('rect', { name: 'Background', role: 'background', locked: true, box: { x: 0, y: 0, w: L.fw, h: L.fh }, style: { fill: null, gradient: { angle: 90, stops: [[0, style.bg || '#0b1220'], [1, lighter(style.bg)]] }, stroke: null, strokeW: 0, radius: 0, shadow: false } }));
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
