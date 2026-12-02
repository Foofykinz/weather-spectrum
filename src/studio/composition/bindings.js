// Weather values you can place as elements: a number or words taken from an
// official product, kept apart from how they look. A binding says which
// source, which field and how to format it; the value itself is never typed
// in, never styled into something else, and never made up: if the source
// can't be had, the element says it's unavailable (and can't be exported).
//
// Live: the newest value, with its issue or retrieval time. Pinned: a value
// you chose to keep, stored with its times, shown the same every time the
// project opens (labeled as of its time).
//
// bind = { source, field, city?, offset?, mode: 'live' | 'pinned', pinned?: resolved,
//   format: { decimals, prefix, suffix, units: true } }
// resolveBinding(bind, data) -> { text, value, units, label, credit, issued, retrieved } | { unavailable }
// No DOM: tested in Node (scripts/test-composition.mjs).

const CT = 'America/Chicago';
const at = (d) => (d ? new Date(d).toLocaleString('en-US', { timeZone: CT, month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }) : 'time not given');

export const SOURCES = {
  warnings: { label: 'NWS warnings in effect', group: 'National Weather Service' },
  spc1: { label: 'SPC convective outlook, day 1', group: 'Storm Prediction Center' },
  temps: { label: 'NWS forecast highs and lows', group: 'National Weather Service' },
};

// The values offered: [id, source, field, label].
export const BINDABLE = [
  ['warnings-tornado', 'warnings', 'Tornado Warning', 'Tornado warnings in effect'],
  ['warnings-severe', 'warnings', 'Severe Thunderstorm Warning', 'Severe thunderstorm warnings in effect'],
  ['warnings-flash', 'warnings', 'Flash Flood Warning', 'Flash flood warnings in effect'],
  ['warnings-all', 'warnings', '*', 'All warnings in effect'],
  ['spc1-risk', 'spc1', 'risk', "Today's highest severe risk (SPC)"],
  ['spc1-tornado', 'spc1', 'tornado', "Today's highest tornado probability (SPC)"],
  ['spc1-wind', 'spc1', 'wind', "Today's highest wind probability (SPC)"],
  ['spc1-hail', 'spc1', 'hail', "Today's highest hail probability (SPC)"],
  ['temps-high', 'temps', 'high', 'Forecast high for a city (NWS)'],
  ['temps-low', 'temps', 'low', 'Forecast low for a city (NWS)'],
].map(([id, source, field, label]) => ({ id, source, field, label }));

const fmtNum = (v, f = {}) => {
  const d = Math.max(0, Math.min(3, f.decimals ?? 0));
  return Number(v).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
};
const finish = (bind, value, units, rest) => {
  const f = bind.format || {};
  const num = typeof value === 'number' ? fmtNum(value, f) : String(value);
  const text = `${f.prefix || ''}${num}${f.units === false || !units ? '' : units}${f.suffix || ''}`;
  return { text, value, units, ...rest };
};

// The period of a city's forecast that starts on the day offset from asOf (daytime: highs; night: lows).
function cityTemp(city, which, offset, asOf) {
  const target = new Date(new Date(asOf).getTime() + offset * 86400e3).toLocaleDateString('en-CA', { timeZone: CT });
  return city.periods?.find((x) => x.isDaytime === (which === 'high') && x.startTime.slice(0, 10) === target && Number.isFinite(x.temperature)) || null;
}

export function resolveBinding(bind, data) {
  if (bind.mode === 'pinned') return bind.pinned || { unavailable: 'This value was pinned without one. Pick a source again.' };
  if (!data) return { unavailable: 'Loading' };
  if (bind.source === 'warnings') {
    const list = data.list || [];
    const n = bind.field === '*' ? list.length : list.filter((w) => w.type?.event === bind.field).length;
    const what = bind.field === '*' ? 'warnings' : `${bind.field}s`;
    return finish(bind, n, '', { label: `${what} in effect`, credit: `NOAA/NWS warnings in effect as of ${at(data.asOf)}`, issued: null, retrieved: data.asOf });
  }
  if (bind.source === 'spc1') {
    const o = data.outlook;
    if (!o) return { unavailable: "SPC's day 1 outlook couldn't be had." };
    const credit = `NOAA/NWS Storm Prediction Center day 1 convective outlook, issued ${at(o.issued)}`;
    if (bind.field === 'risk') return finish(bind, o.top ? o.top.name : 'No severe or thunderstorm areas', '', { label: 'Highest risk', credit, issued: o.issued, retrieved: data.asOf });
    const p = o.probs?.[bind.field];
    if (!p || p.loaded === false) return { unavailable: `SPC's ${bind.field} probabilities couldn't be had.` };
    return finish(bind, p.pct, '%', { label: `${bind.field} probability${p.significant ? ' (significant severe area)' : ''}`, credit: credit.replace('convective outlook', `${bind.field} probabilities`), issued: o.issued, retrieved: data.asOf, significant: p.significant });
  }
  if (bind.source === 'temps') {
    const city = (data.cities || []).find((c) => c.name === bind.city);
    if (!city) return { unavailable: bind.city ? `No NWS forecast for ${bind.city} in this set.` : 'Pick a city.' };
    const p = cityTemp(city, bind.field, bind.offset || 0, data.asOf);
    if (!p) return { unavailable: `No ${bind.field === 'high' ? 'daytime high' : 'overnight low'} in ${city.name}'s forecast for that day (today's high may be past).` };
    return finish(bind, p.temperature, `°${p.temperatureUnit || 'F'}`, { label: `${city.name} ${p.name}`, credit: `NOAA/NWS point forecast for ${city.name} (api.weather.gov), retrieved ${at(data.asOf)}`, issued: null, retrieved: data.asOf, period: p.name });
  }
  return { unavailable: 'Unknown source.' };
}

// A table of highs or lows: rows [{ city, value }] for a day, warmest first. -> { rows, credit } | { unavailable }
export function tableRows(bind, data) {
  if (bind.mode === 'pinned') return bind.pinned || { unavailable: 'Nothing pinned.' };
  if (!data?.cities) return { unavailable: 'Loading' };
  const which = bind.field === 'low' ? 'low' : 'high';
  const rows = [];
  for (const c of data.cities) {
    const p = cityTemp(c, which, bind.offset || 0, data.asOf);
    if (p) rows.push({ city: c.name, st: c.st || '', value: p.temperature, units: `°${p.temperatureUnit || 'F'}`, period: p.name });
  }
  if (!rows.length) return { unavailable: `No ${which === 'high' ? 'highs' : 'lows'} in the NWS forecasts for that day.` };
  rows.sort((a, b) => (bind.order === 'asc' ? a.value - b.value : b.value - a.value));
  return { rows: rows.slice(0, Math.max(1, Math.min(30, bind.rows || 8))), credit: `NOAA/NWS point forecasts (api.weather.gov), retrieved ${at(data.asOf)}`, retrieved: data.asOf, period: rows[0].period };
}

// Keeps a value as it is now (for a pinned element): what's shown, with its times.
// Plain JSON (times as ISO text), as everything in a document is.
export const pinNow = (resolved) => (resolved && !resolved.unavailable ? JSON.parse(JSON.stringify({ ...resolved, pinnedAt: new Date().toISOString() })) : null);
