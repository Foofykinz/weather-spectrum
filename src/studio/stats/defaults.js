// Defaults of the statistics element types (document.js newElement), apart
// from the rest of elements.js so the document model needs only the presets.

import { themeStyle } from './themes.js';

// The latest year the records are final for, until the index says otherwise.
export const FINAL_YEAR = 2025;
const yearQ = (y) => ({ from: `${y}-01-01`, to: `${y}-12-31` });

// ---- defaults (document.js newElement uses these for a new element of a type)
export function statDefaults(type, theme = 'broadcast') {
  const style = themeStyle(theme, type);
  if (type === 'chart')
    return { box: { x: 60, y: 240, w: 960, h: 760 }, data: { q: { hazard: 'tornado', group: 'month', ...yearQ(FINAL_YEAR) }, qy: null, mode: 'live', pinned: null }, chart: { kind: 'column' }, title: '', subtitle: '', note: 'auto', style };
  if (type === 'statmap')
    return { box: { x: 24, y: 240, w: 1032, h: 760 }, data: { q: { hazard: 'tornado', measure: 'max', group: 'state', ...yearQ(FINAL_YEAR) }, qy: null, mode: 'live', pinned: null }, smap: { level: 'state', labels: 'both', classes: { method: 'auto', n: 5 }, insets: true }, title: '', subtitle: '', note: 'auto', style };
  if (type === 'stat')
    return { box: { x: 60, y: 240, w: 480, h: 300 }, data: { q: { hazard: 'tornado', ...yearQ(FINAL_YEAR) }, qy: null, mode: 'live', pinned: null }, card: { kind: 'number' }, label: '', sub: 'auto', note: 'off', style };
  return null;
}

