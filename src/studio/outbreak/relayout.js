// New data for a piece you've already made (another day, time frame, state or event): your piece
// stays as you made it. Only what the template wrote for the old data follows the new data, and
// only where you haven't changed it:
//   - its words (the title with the date, the kicker with the state, the chart's title),
//   - each map's framing (in every shape).
// Bound words (counts, clock, the time frame) follow the data by themselves. Your own elements,
// moves, styles, deletions and settings are left alone. Pure: tested in Node (scripts/test-outbreak.mjs).

// What the template wrote, kept with the layout (doc.replayTemplate.made) to tell it from your edits.
export function madeOf(doc) {
  const texts = {};
  const views = {};
  const vviews = {};
  const names = {};
  for (const e of doc.elements) {
    names[e.id] = e.name;
    if (e.type === 'text' && !e.source) texts[e.id] = e.text;
    if (e.type === 'map') views[e.id] = e.map.view;
  }
  for (const [f, v] of Object.entries(doc.variants || {})) if (v.views) vviews[f] = { ...v.views };
  return { texts, views, vviews, names };
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// cur: your composition; next: the template's layout for the new data (same preset, same shape).
// The pieces are paired by the names the template gave them: a piece the new layout wouldn't have
// (a PDS counter for a day without any) stays in yours, and shows the new data (0). -> cur, pointed
// at the new data, or null for an older layout without `made`, another preset or template (then
// it's laid out afresh).
export function rebind(cur, next) {
  const rt = cur.replayTemplate;
  const nt = next.replayTemplate;
  const made = rt?.made;
  if (!made?.names || !nt || rt.preset !== nt.preset) return null;
  if (!!cur.replay?.frame !== !!next.replay?.frame) return null;
  if (!!cur.replay?.tornado !== !!next.replay?.tornado) return null;
  const nextByName = new Map(next.elements.map((e) => [e.name, e]));
  const pair = new Map(Object.entries(made.names).map(([id, name]) => [id, nextByName.get(name)]).filter(([, n]) => n));
  for (const e of cur.elements) {
    const n = pair.get(e.id);
    if (n && n.type !== e.type) return null;
  }
  const nowMade = { texts: { ...made.texts }, views: { ...made.views }, vviews: JSON.parse(JSON.stringify(made.vviews || {})), names: made.names };
  const elements = cur.elements.map((e) => {
    const n = pair.get(e.id);
    if (!n) return e;
    if (e.type === 'text' && e.id in made.texts && n.type === 'text') {
      nowMade.texts[e.id] = n.text;
      return e.text === made.texts[e.id] ? { ...e, text: n.text } : e;
    }
    if (e.type === 'map' && e.id in made.views) {
      nowMade.views[e.id] = n.map.view;
      return same(e.map.view, made.views[e.id]) ? { ...e, map: { ...e.map, view: n.map.view } } : e;
    }
    return e;
  });
  const variants = {};
  for (const [f, v] of Object.entries(cur.variants || {})) {
    const theirs = next.variants?.[f]?.views;
    const before = made.vviews?.[f];
    if (!v.views || !theirs) {
      variants[f] = v;
      continue;
    }
    const views = { ...v.views };
    for (const [id, view] of Object.entries(v.views)) {
      const n = pair.get(id);
      if (!n || !theirs[n.id]) continue;
      (nowMade.vviews[f] ||= {})[id] = theirs[n.id];
      if (before?.[id] && same(view, before[id])) views[id] = theirs[n.id];
    }
    variants[f] = { ...v, views };
  }
  // The settings stay yours; the data's key is the new one (and the old data's kept copy goes).
  const { kept, keptAt, storm, ...mine } = cur.replay || {}; // eslint-disable-line no-unused-vars
  const replay = { ...mine, date: next.replay.date, ...(next.replay.storm ? { storm: next.replay.storm } : {}) };
  // (The same data, another storm of it: the kept copy is still this data's.)
  if (next.replay.date === cur.replay?.date && kept) Object.assign(replay, { kept, keptAt });
  // A replay's holds and slow-downs were moments of the old event: they don't carry over.
  if (replay.playback) replay.playback = { ...replay.playback, holds: [], slow: [] };
  return {
    ...cur,
    name: cur.name === rt.name ? next.name : cur.name,
    elements,
    variants,
    replay,
    replayTemplate: { ...(({ storm, ...r }) => r)(rt), date: nt.date, ...(nt.storm ? { storm: nt.storm } : {}), name: next.name, made: nowMade }, // eslint-disable-line no-unused-vars
  };
}
