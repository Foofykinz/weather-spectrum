// Before saving: what could make a saved piece misleading (plan L7). Never a block: these are
// said in the save panel, each pointing at its element, and the save goes ahead either way
// (owner, 2026-12-08: nothing blocks saving).
//
//   - time: the piece shows weather data, and nothing on it says when (no times element, no
//     date or time in its words, no statistics part stating its period, no template, which
//     draws its own). The credit line alone isn't counted: it can carry the date the data was
//     read rather than the data's own time.
//   - legend: a map shows colored data (official products, a forecast, a template's map whose
//     piece has a key, a statistics map's classes) and no key made for that map is shown.
//   - placeholder: text still showing the sample words it was added with (the element's own
//     `placeholder`, set by presets and starting points), or one of Studio's known sample lines
//     (pieces made before elements remembered theirs).
//
// No DOM: runs in Node (scripts/test-advice.mjs) and in the browser.

// Studio's own sample lines, wherever they were added from. Compared whole, ignoring case.
export const SAMPLE_LINES = [
  'Headline here',
  'Description here',
  'Your text',
  'Your title',
  'Your words',
  'Your headline',
  'Your headline here',
  'Headline goes here',
  'Your kicker',
  'A second line',
  'Your label',
  'Your line of words here',
  'Your subtitle',
  'A few words about it',
  'What to look at',
  'What to point out',
  'Place name',
  'Your name',
  'Kicker',
  'Label',
];
const SAMPLES = new Set(SAMPLE_LINES.map((s) => s.toLowerCase()));
const norm = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();

// A date or a time in words: a month (name or abbreviation) with a day or year, an ISO date, a
// clock time (12:33, 1630Z, 4 PM), a year from the records' span, or a weekday.
const MONTH = '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?';
const DATE_RE = new RegExp(
  [
    `\\b${MONTH}\\s+\\d{1,2}\\b`,
    `\\b\\d{1,2}\\s+${MONTH}\\b`,
    `\\b${MONTH}\\s+(?:18|19|20)\\d{2}\\b`,
    '\\b(?:18|19|20)\\d{2}-\\d{2}-\\d{2}\\b',
    '\\b\\d{1,2}/\\d{1,2}(?:/\\d{2,4})?\\b',
    '\\b\\d{1,2}:\\d{2}\\b',
    '\\b\\d{3,4}\\s?(?:z|utc)\\b',
    '\\b\\d{1,2}\\s?(?:am|pm|a\\.m\\.|p\\.m\\.)',
    '\\b(?:18[5-9]|19\\d|20\\d)\\d\\b',
    '\\b(?:mon|tues?|wed(?:nes)?|thu(?:rs)?|fri|sat(?:ur)?|sun)(?:day)?\\b',
    '\\b(?:today|tonight|tomorrow)\\b',
  ].join('|'),
  'i'
);
export const saysWhen = (text) => DATE_RE.test(String(text ?? ''));

const shown = (e) => !e.hidden && (e.opacity ?? 1) > 0;
const STAT_TYPES = new Set(['statmap', 'chart', 'stat']);

// doc: the composition shown. opts:
//   wordsOf(el): the words an element draws (bound text, a value's text), or null when not known
//   mapNeedsKey(el): whether a 'map' element's layers show colored data that needs a key
//   mapSaysWhen(el): whether a 'map' element draws a time on itself (a radar pane's scan time)
// -> [{ id, kind: 'time' | 'legend' | 'placeholder', message }]
export function exportAdvice(doc, { wordsOf = () => null, mapNeedsKey = () => false, mapSaysWhen = () => false } = {}) {
  const els = (doc?.elements || []).filter(shown);
  const out = [];

  // Placeholders: each element still showing its sample words.
  for (const e of els) {
    if (e.type !== 'text' && e.type !== 'callout') continue;
    const t = norm(wordsOf(e) ?? e.text); // (words bound to data draw the data's words)
    if (!t) continue;
    const own = e.placeholder != null && t === norm(e.placeholder);
    if (own || SAMPLES.has(t.toLowerCase())) out.push({ id: e.id, kind: 'placeholder', message: `"${t.length > 40 ? `${t.slice(0, 40)}…` : t}" is sample wording. Replace it, or hide or delete it, before sharing.` });
  }

  // Keys: every map showing colored data has a key made for it.
  const keyed = new Set(els.filter((e) => e.type === 'legend' && e.source?.map).map((e) => e.source.map));
  // A second map of the same data (a design's closer view, a copy of the map) is read with the
  // first one's key: the same data, the same colors. Its layers must all be on a keyed map.
  const layerKey = (l) => (l.template ? `t${l.pane ?? ''}` : l.forecast ? 'f' : l.ref ? `r:${l.ref}` : null);
  const keyedData = new Set(els.filter((e) => e.type === 'map' && keyed.has(e.id)).flatMap((e) => (e.map?.layers || []).map(layerKey).filter(Boolean)));
  const sameAsKeyed = (m) => {
    const ks = (m.map?.layers || []).map(layerKey).filter(Boolean);
    return ks.length > 0 && ks.every((k) => keyedData.has(k));
  };
  for (const m of els) {
    const needs = m.type === 'statmap' || (m.type === 'map' && mapNeedsKey(m));
    if (!needs || keyed.has(m.id) || (m.type === 'map' && sameAsKeyed(m))) continue;
    out.push({ id: m.id, kind: 'legend', message: `${m.name || (m.type === 'statmap' ? 'The statistics map' : 'The map')} shows colored data with no key. Add its legend (Elements) so the colors can be read.` });
  }

  // Time: a piece with weather data says when.
  const data = els.filter((e) => e.type === 'template' || e.type === 'replay' || e.type === 'value' || e.type === 'table' || STAT_TYPES.has(e.type) || (e.type === 'map' && (e.map?.layers || []).length > 0));
  if (data.length) {
    const dated = els.some((e) => {
      if (e.type === 'template' || e.type === 'validity' || e.type === 'replay') return true; // (a template and a replay draw their own times)
      if (STAT_TYPES.has(e.type)) {
        const own = e.type === 'stat' ? e.sub : e.note; // 'auto': the period the result covers
        if (own == null || own === 'auto') return true;
        if (own !== 'off' && saysWhen(own)) return true;
      }
      if (e.type === 'map' && mapSaysWhen(e)) return true;
      if (e.type === 'credit') return false; // (fine print, and possibly only when it was read)
      const words = wordsOf(e) ?? (e.type === 'text' || e.type === 'callout' ? e.text : null);
      return saysWhen(words);
    });
    if (!dated) out.push({ id: data[0].id, kind: 'time', message: 'Nothing on this piece says when its weather is from. Add the date or time (a times element, or in the words) so it is never taken for today.' });
  }
  return out;
}
