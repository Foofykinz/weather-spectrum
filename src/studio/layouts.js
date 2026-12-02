// The shapes Studio makes and where each template lays out its parts in
// them (pure numbers, no drawing): videos keep a 1080-wide column with the
// map given its own area; graphics have a title band, the map, then the
// legend, facts and footer. Used by canvas.js and, in Node, by the tests.

export const FORMATS = {
  '9x16': { label: 'Vertical 9:16', use: 'Reels, TikTok, Shorts', size: [1080, 1920] },
  '16x9': { label: 'Landscape 16:9', use: 'YouTube', size: [1920, 1080] },
  '1x1': { label: 'Square 1:1', use: 'Feeds', size: [1080, 1080] },
  '4x5': { label: 'Portrait 4:5', use: 'Instagram, Facebook feeds', size: [1080, 1350] },
};
const HEAD_BLOCK = 312;
const CARD_BLOCK = 430;
export function videoLayout(id, noMap = false) {
  const [fw, fh] = (FORMATS[id] || FORMATS['9x16']).size;
  if (!FORMATS[id] || id === '9x16') return { fw, fh, col: { x: 0, y: 0, s: 1 }, map: { x: 0, y: 312, w: 1080, h: 800, r: 0 }, cardY: 1140, bar: 'top' };
  if (noMap) {
    const s = Math.min(fh / 1580, fw / 1080);
    const col = { x: (fw - 1080 * s) / 2, y: (fh - 1540 * s) / 2, s };
    return { fw, fh, col, map: { x: col.x, y: col.y + 312 * s, w: 1080 * s, h: 800 * s, r: 0 }, cardY: 1140, bar: 'top' };
  }
  if (id === '16x9') {
    const mw = 1180;
    const s = (fw - mw) / 1080;
    return { fw, fh, col: { x: mw, y: (fh - (330 + CARD_BLOCK) * s) / 2, s }, map: { x: 0, y: 0, w: mw, h: fh, r: 0 }, cardY: 330, bar: 'side' };
  }
  const s = id === '1x1' ? 0.7 : 0.82;
  const top = Math.round(HEAD_BLOCK * s);
  const cardTop = fh - CARD_BLOCK * s - 12;
  // The same gap under the map as the vertical video's (28 px there), scaled.
  return { fw, fh, col: { x: (fw - 1080 * s) / 2, y: 0, s }, map: { x: 0, y: top, w: fw, h: Math.round(cardTop - 28 * s - top), r: 0 }, cardY: cardTop / s, bar: 'top' };
}
// Where captions go (frame pixels): the template's own spot in the column,
// or the bottom (or top) of the map.
export function captionSpot(id, noMap, pos, captionY) {
  const L = videoLayout(id, noMap);
  if (captionY) return { x: L.col.x + 540 * L.col.s, y: L.col.y + captionY * L.col.s, maxW: 1080 * L.col.s - 40 };
  return { x: L.map.x + L.map.w / 2, y: pos === 'top' ? L.map.y + 158 : L.map.y + L.map.h - 90, maxW: Math.min(1000, L.map.w - 80) };
}
// Graphic shapes (forecast posts and briefings). Their column: a title band
// (head), the map, then the legend, facts and footer (below). 4:5 is the
// original layout; other shapes size the map to the room left (16:9: the
// map on the left, the column on the right). Stories keep clear of the
// story apps' top and bottom bars.
const GRAPHIC = {
  post: { head: 250, below: 400, mapX: 40, mapW: 1000, r: 28, footOff: 88 },
  briefing: { head: 196, below: 274, mapX: 0, mapW: 1080, r: 0, footOff: 82 },
  forecast: { head: 230, below: 330, mapX: 0, mapW: 1080, r: 0, footOff: 60 },
};
// Where radar panels go in a map area (Warning on radar): one, or two side by side (wide) or stacked (tall).
export function paneRects(full, n) {
  const gap = 10;
  if (n !== 2) return [{ x: full.x, y: full.y, w: full.w, h: full.h }];
  return full.w > full.h * 1.05
    ? [{ x: full.x, y: full.y, w: (full.w - gap) / 2, h: full.h }, { x: full.x + (full.w + gap) / 2, y: full.y, w: (full.w - gap) / 2, h: full.h }]
    : [{ x: full.x, y: full.y, w: full.w, h: (full.h - gap) / 2 }, { x: full.x, y: full.y + (full.h + gap) / 2, w: full.w, h: (full.h - gap) / 2 }];
}
export const GRAPHIC_USES = { '4x5': 'Instagram, Facebook feeds', '1x1': 'Feeds', '9x16': 'Stories', '16x9': 'X, websites, YouTube posts' };
export function graphicLayout(kind, id) {
  const g = GRAPHIC[kind];
  const [fw, fh] = (FORMATS[id] || FORMATS['4x5']).size;
  if (id === '16x9') {
    const mw = 1040; // a wider column than videos': graphics are often seen small, in feeds
    const s = (fw - mw) / 1080;
    const colH = g.head + g.below;
    const map = kind === 'post' ? { x: 40, y: 40, w: mw - 60, h: fh - 80, r: 28 } : { x: 0, y: 0, w: mw, h: fh, r: 0 };
    return { fw, fh, col: { x: mw, y: (fh - colH * s) / 2, s }, map, head: g.head, below: g.head + 6, belowH: g.below, foot: g.head + g.below - g.footOff };
  }
  const top = id === '9x16' ? 130 : 0;
  const bottom = id === '9x16' ? 240 : 0;
  // Square posts: the spare room under the facts goes to the map.
  const below = id === '1x1' && kind === 'post' ? g.below - 60 : g.below;
  const mh = fh - top - bottom - g.head - below;
  return { fw, fh, col: { x: 0, y: top, s: 1 }, map: { x: g.mapX, y: top + g.head, w: g.mapW, h: mh, r: g.r }, head: g.head, below: g.head + mh, belowH: below, foot: g.head + mh + below - g.footOff };
}
