// The stats box on a tornado warnings post (the count, busiest day, states): what the viewer can
// change. Its look is saved with drafts and templates; its wording is for the one post (drafts.js
// never saves wording). With nothing set it draws exactly the original box.
//
// Not options, on purpose: the numbers (always the warnings listed on the page) and the note
// "Warnings issued, not confirmed tornadoes."

import { LABEL_FONTS } from '../posts/marks';
import { contrast, luminance, withAlpha } from '../brand/brand';

export const STATS_NOTE = 'Warnings issued, not confirmed tornadoes.';
export const LINE_MAX = 40;
export const LABEL_MAX = 20;

export const STATS_DEFAULTS = {
  font: 'post', // 'post' = the post's font, else a LABEL_FONTS id
  bgColor: '#0b1220',
  bgOpacity: 0.88,
  accent: 'auto', // the stripe on the left: auto (brand accent) | off | color
  accentColor: '#ef4444',
  numberColor: '', // '' = auto
  textColor: '',
  labelColor: '',
  hide: {}, // { busiest|states|most|office: true }: lines left out
};

export const STATS_PRESETS = [
  { id: 'standard', label: 'Standard', box: {} },
  { id: 'light', label: 'Light', box: { bgColor: '#ffffff', bgOpacity: 1 } },
  { id: 'glass', label: 'Glass', box: { bgOpacity: 0.55, accent: 'off' } },
  { id: 'alert', label: 'Alert red', box: { bgColor: '#7f1d1d', bgOpacity: 1, accent: 'color', accentColor: '#ffffff', numberColor: '#ffffff', labelColor: '#fecaca' } },
];

export const statsStyle = (box) => ({ ...STATS_DEFAULTS, ...(box || {}), hide: { ...(box?.hide || {}) } });

// The colors drawn: the viewer's, or ones that read on the box's background.
export function statsColors(st, T) {
  const light = luminance(st.bgColor) > 0.4;
  const text = st.textColor || (light ? '#0b1220' : '#ffffff');
  const label = st.labelColor || (light ? '#475569' : contrast('#94a3b8', st.bgColor) >= 3 ? '#94a3b8' : '#ffffff');
  return {
    bg: withAlpha(st.bgColor, st.bgOpacity),
    text,
    label,
    number: st.numberColor || (contrast(T.number, st.bgColor) >= 2.5 ? T.number : light ? '#0b1220' : '#ffffff'),
    rule: light ? 'rgba(11,18,32,0.18)' : 'rgba(255,255,255,0.15)',
    // The note is always readable, whatever color the labels are.
    note: contrast(label, st.bgColor) >= 3 ? label : light ? '#0b1220' : '#ffffff',
    // Little or no background: a shadow keeps the words clear of the map.
    shadow: st.bgOpacity < 0.6 ? (light ? 'rgba(255,255,255,0.9)' : 'rgba(0,0,0,0.9)') : null,
  };
}

export const statsFont = (st, font) => {
  const family = st.font !== 'post' && LABEL_FONTS.find((f) => f.id === st.font)?.family;
  return family ? { head: family, body: family } : font;
};

// The words of the box. text: { line, busiest, states, most, office } (the viewer's; anything not
// set is the standard wording). rows: [{ id, label, value }] with the page's own numbers.
export function statsWords(info, rows, box, text) {
  const st = statsStyle(box);
  const t = text || {};
  return {
    line: (t.line ?? (info.count === 1 ? 'tornado warning issued' : 'tornado warnings issued')).trim(),
    rows: rows.filter((r) => !st.hide[r.id]).map((r) => ({ ...r, label: t[r.id] ?? r.label })),
  };
}
