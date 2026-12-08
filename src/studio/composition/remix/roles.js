// What each element of a composition is, for the design engine: its role.
// Recipes place roles, never a template's own element ids, so one recipe can
// lay out a warning post, a custom forecast, a statistics piece or an
// Outbreak Replay. Roles come from what an element is and what it's bound
// to; nothing here reads or changes data.
//
// roleOf(el, doc) -> role (see ROLES)
// contentModel(doc) -> { kind, roles: { role: [element] }, items: { role: [item] }, dataColor, shapes }
// No DOM: tested in Node (scripts/test-remix.mjs).

// Roles the engine arranges (the rest are left where they are).
export const ROLES = [
  'background', // the full-frame background box
  'decor', // shapes a template or a recipe drew for looks (bands, bars, shades): replaced by the next recipe
  'map', // map panels and statistics maps
  'callout', // a label pointing at a place on a map (moves with its map)
  'kicker', 'title', 'subtitle',
  'fact', // a template's fact lines
  'legend', // required: how the map's colors are read
  'card', // statistics cards, weather values, tables
  'photo', // a photo of yours, large enough to be part of the design
  'chart', // statistics charts, a replay's bars and states
  'clock', // a replay's clock and its radar time
  'count', // a replay's count (with its label: one item)
  'ticker', // a replay's callout line
  'timeline', // a replay's timeline
  'designation', 'validity', 'credit', 'brand',
  'overlay', // a video's opening and closing (full frame, over the piece)
  'user', // your own elements: never moved or restyled by a recipe
  'template', // a template's own drawing
];

// Shapes the templates draw for looks, by the names they give them.
const TEMPLATE_DECOR = new Set(['Header band', 'Accent bar', 'Shade, top', 'Shade, bottom']);
const COUNT_KINDS = new Set(['issued', 'active', 'peak', 'observed', 'pds', 'emergencies', 'reports', 'total']);
// A replay's other bound words (a still's time frame, its busiest hour, its note): placed like the rest.
const REPLAY_SUB = new Set(['frameLine', 'range', 'date', 'eventDate']);
const REPLAY_FACT = new Set(['busiest', 'states', 'offices', 'place', 'rating', 'summary', 'elapsed', 'frame']);

export function roleOf(el, doc = null) {
  if (el.type === 'template') return 'template';
  if (el.parent) return 'user'; // inside one of your groups: it moves with the group, not alone
  if (el.decor) return 'decor';
  if (el.role === 'background') return 'background';
  if (el.replayRole === 'open' || el.replayRole === 'close') return 'overlay';
  switch (el.type) {
    case 'designation':
      return 'designation';
    case 'validity':
      return 'validity';
    case 'credit':
      return 'credit';
    case 'legend':
      return 'legend';
    case 'map':
    case 'statmap':
      return 'map';
    case 'callout':
      return 'callout';
    case 'chart':
      return 'chart';
    case 'stat':
    case 'value':
    case 'table':
      return 'card';
    case 'replay':
      return el.replay?.kind === 'legend' ? 'legend' : el.replay?.kind === 'timeline' ? 'timeline' : 'chart';
    case 'image':
      if (el.asset === 'brand:logo') return 'brand';
      // A photo of yours that's a real part of the piece (an eighth of the frame or more) is laid out
      // with it (a photo-led design leads with it); a small one stays where you put it.
      if (doc?.canvas && el.box && el.box.w * el.box.h >= 0.12 * doc.canvas.w * doc.canvas.h) return 'photo';
      return 'user';
    case 'rect':
    case 'ellipse':
    case 'line':
      return TEMPLATE_DECOR.has(el.name) ? 'decor' : 'user';
    case 'text': {
      const s = el.source || {};
      if (s.brand) return 'brand';
      if (el.startRole === 'headline') return 'title'; // a starting point's headline and description (library/starts.js)
      if (el.startRole === 'description') return 'subtitle';
      if (s.template === 'title' || s.forecast === 'title' || el.statRole === 'title') return 'title';
      if (s.template === 'subtitle' || s.forecast === 'subtitle' || el.statRole === 'sub') return 'subtitle';
      if (el.statRole === 'kicker') return 'kicker';
      if (s.template === 'fact') return 'fact';
      if (s.replay) {
        if (s.replay === 'clock' || s.replay === 'scan') return 'clock';
        if (s.replay === 'callout') return 'ticker';
        if (COUNT_KINDS.has(s.replay)) return 'count';
        if (s.replay === 'totalWords') return 'countLabel';
        if (REPLAY_SUB.has(s.replay)) return 'subtitle';
        if (REPLAY_FACT.has(s.replay)) return 'fact';
        if (s.replay === 'note') return 'credit'; // (the method note: small print, with the credits)
        return 'overlay';
      }
      if (doc?.replayTemplate) {
        // The replay's own words (unbound: typed by the template from the event, yours to change).
        if (el.name === 'Title') return 'title';
        if (el.name === 'Second line') return 'subtitle';
        if (el.name === 'Kicker') return 'kicker';
        if (/^Label: /.test(el.name || '')) return 'countLabel';
        // A chart's own heading ("Chart title", "States title"): it goes with its chart.
        if (/ title$/.test(el.name || '')) return 'chartLabel';
      }
      return 'user';
    }
    default:
      return 'user';
  }
}

// What kind of piece this is (which recipes fit).
export function kindOf(doc) {
  if (doc.replayTemplate) return 'replay';
  if (doc.statsTemplate) return 'stats';
  const els = doc.elements || [];
  if (els.some((e) => e.source?.forecast)) return 'forecast';
  if (els.some((e) => e.type === 'callout' || e.name === 'Header band' || e.name === 'Legend and facts')) return 'briefing';
  if (els.some((e) => e.source?.template)) return 'post';
  return 'free';
}

// Items: the units a recipe places. Most are one element; a replay's count is
// its number and its label together (they move as one).
// empty: ids of bound words that read nothing now (a forecast with no second line): they keep
// almost no room, so there is no blank gap, and stay in the piece to fill in.
export function contentModel(doc, { empty = [] } = {}) {
  const blank = new Set(empty);
  const els = doc.elements || [];
  const roles = {};
  const roleById = new Map();
  for (const e of els) {
    const r = roleOf(e, doc);
    roleById.set(e.id, r);
    (roles[r] ||= []).push(e);
  }
  const items = {};
  const push = (role, item) => (items[role] ||= []).push(item);
  const labels = new Map((roles.countLabel || []).map((e) => [e.name.replace(/^Label: /, ''), e]));
  const usedLabels = new Set();
  for (const r of Object.keys(roles)) {
    if (r === 'countLabel' || r === 'chartLabel') continue;
    for (const e of roles[r]) {
      if (r === 'count') {
        // (A still's total: its words, bound beside it.)
        const label = e.source?.replay === 'total' ? (roles.countLabel || []).find((l) => l.source?.replay === 'totalWords') : labels.get((e.name || '').replace(/^Count: /, ''));
        if (label) usedLabels.add(label.id);
        push(r, { role: r, ids: label ? [e.id, label.id] : [e.id], els: label ? [e, label] : [e] });
      } else if (r === 'chart') {
        // A chart's heading: the heading drawn just before it.
        const i = els.indexOf(e);
        const head = i > 0 && roleById.get(els[i - 1].id) === 'chartLabel' ? els[i - 1] : null;
        if (head) usedLabels.add(head.id);
        push(r, { role: r, ids: head ? [e.id, head.id] : [e.id], els: head ? [e, head] : [e] });
      } else push(r, { role: r, ids: [e.id], els: [e], ...(blank.has(e.id) ? { empty: true } : {}) });
    }
  }
  // A label whose number isn't there any more stays where it is (yours).
  for (const l of [...(roles.countLabel || []), ...(roles.chartLabel || [])]) if (!usedLabels.has(l.id)) push('user', { role: 'user', ids: [l.id], els: [l] });
  // The data's own color (an alert's), carried by the template's bands: decor keeps it.
  const dataColor = els.find((e) => e.dataColor)?.dataColor || null;
  const shapes = [doc.canvas.format, ...Object.keys(doc.variants || {}).filter((f) => f !== doc.canvas.format)];
  return { kind: kindOf(doc), roles, items, roleById, dataColor, shapes };
}

// How many of each role there are (what a recipe has to hold).
export function needsOf(model) {
  const n = (r) => model.items[r]?.length || 0;
  return {
    maps: n('map'),
    photos: n('photo'),
    numbers: n('count') + n('card') + n('chart'),
    title: n('title') > 0,
    words: n('kicker') + n('title') + n('subtitle'),
    info: n('legend') + n('fact') + n('card') + n('chart') + n('clock') + n('count') + n('ticker') + n('timeline'),
    cards: n('card') + n('chart'),
    designation: n('designation') > 0,
    validity: n('validity') > 0,
    video: model.kind === 'replay',
  };
}
