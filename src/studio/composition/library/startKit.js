// The parts the starting points' designs are written with (graphicStarts.js, graphicStarts2.js).
import { START_NAMES } from './startNames.js';

export const named = (id) => START_NAMES.find((d) => d.id === id);
// A text box of `lines` lines at `size` (top at y).
export const T = (x, y, w, size, lines = 1, lh = 1.15) => ({ x, y, w, h: Math.ceil(size * lh * lines) + 4 });
export const grad = (stops, angle = 90) => ({ angle, stops });
export const words = (font, weight, size, color, extra = {}) => ({ font, weight, size, color, align: 'left', valign: 'top', padding: 0, fill: null, shadow: false, letterSpacing: 0, case: 'none', lineHeight: 1.15, fit: 'shrink', radius: 0, stroke: null, strokeW: 0, ...extra });
export const rect = (name, box, style, over = true) => ({ name, over, box, style });
export const panel = (name, box, style, over = true) => ({ ...rect(name, box, style, over), panel: true });
export const line = (name, box, stroke, strokeW = 2) => ({ name, line: true, box: { ...box, h: 0 }, style: { stroke, strokeW } });
export const plain = (land, water, boundary, labelColor) => ({ basemap: 'plain', look: { land, water, boundary, labelColor, states: true, counties: false, towns: false, interstates: false, highways: false } });

