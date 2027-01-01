// SPC mesoscale discussions in effect now, for the radar tool: their areas
// (NOAA's SPC mesoscale discussion map service) and what each says (its text
// product, from the Iowa Environmental Mesonet's archive of NWS text products:
// areas affected, concern, valid time, chance of a watch, summary). SPC's own
// pages can't be read from a browser; IEM's copy can. Both are public. Live only.

import { fetchBuffered } from '../utils/fetchTimeout.js';
import { IEM } from '../utils/iem.js';

const AREAS = 'https://mapservices.weather.noaa.gov/vector/rest/services/outlooks/spc_mesoscale_discussion/MapServer/0/query?where=1%3D1&outFields=name,folderpath,popupinfo&outSR=4326&f=geojson';
export const MD_ATTRIBUTION = 'Mesoscale discussions: NOAA/NWS Storm Prediction Center; text via IEM';
export const MD_COLOR = '#ff4d4d'; // red, as SPC and radar apps show them; dashed, so it isn't a tornado warning's solid #FF0000
const TEXTS = `${IEM}/cgi-bin/afos/retrieve.py?pil=SWOMCD&limit=40&fmt=text`;
const REFRESH = 2 * 60e3;
// (A deadline covering the body: a stalled answer would stop the refreshes. Production hardening, Dec 2026.)
const timed = (u) => fetchBuffered(u, { timeout: 20000 });

const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();
// The discussion's text (the product itself, or the <pre> block of its SPC page) -> its headline facts.
export function parseDiscussion(raw) {
  const pre = /<pre>([\s\S]*?)<\/pre>/i.exec(raw)?.[1] ?? String(raw || '');
  const text = pre.replace(/\r/g, '').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
  const field = (label) => clean(new RegExp(`${label}\\.\\.\\.([\\s\\S]*?)(?:\\n\\s*\\n|$)`, 'i').exec(text)?.[1]);
  const valid = /Valid\s+(\d{2})(\d{2})(\d{2})Z\s*-\s*(\d{2})(\d{2})(\d{2})Z/i.exec(text);
  return {
    areas: field('Areas affected'),
    concerning: field('Concerning'),
    watchChance: /Probability of Watch Issuance\.\.\.(\d+)\s*percent/i.exec(text)?.[1] || null,
    summary: field('SUMMARY'),
    valid: valid ? { from: `${valid[2]}${valid[3]}Z`, to: `${valid[5]}${valid[6]}Z` } : null,
  };
}

// The latest discussions' texts (IEM's run of them, split at each product's start) -> Map(number -> text).
export function textsByNumber(blob) {
  const out = new Map();
  for (const t of String(blob || '').split('\u0001')) {
    const n = /Mesoscale Discussion\s+(\d+)/i.exec(t)?.[1];
    if (n && !out.has(+n)) out.set(+n, t); // newest first: keep the latest of a number
  }
  return out;
}

// -> [{ id, name, until, url, rings: [[[lon, lat], ...]], ...parseDiscussion }]
export async function fetchDiscussions(fetchFn = timed) {
  const r = await fetchFn(AREAS);
  if (!r.ok) throw new Error(`The mesoscale discussion service returned ${r.status}.`);
  const j = await r.json();
  if (j.error) throw new Error(j.error.message || 'The mesoscale discussion service had an error.');
  // Only real, numbered discussions: with none in effect the service returns a placeholder
  // ("NoArea", a tiny square in Kansas).
  const list = (j.features || []).filter((f) => f.geometry && /^MD\s*\d+/i.test(clean(f.properties?.name)));
  let texts = new Map();
  if (list.length) {
    try {
      const t = await fetchFn(TEXTS);
      if (t.ok) texts = textsByNumber(await t.text());
    } catch {
      texts = new Map(); // the areas still show; the details are a bonus
    }
  }
  return list.map((f) => {
    const p = f.properties || {};
    const g = f.geometry;
    const rings = g.type === 'Polygon' ? g.coordinates : g.type === 'MultiPolygon' ? g.coordinates.flat() : [];
    const url = String(p.popupinfo || '').replace(/^http:/, 'https:');
    const name = clean(p.name) || 'Mesoscale discussion';
    const num = +(/(\d+)/.exec(name)?.[1] || 0);
    const text = num ? texts.get(num) : null;
    return { id: name, name, until: /Till\s+(\d{4})\s*UTC/i.exec(p.folderpath || '')?.[1] || null, url: /^https:\/\/www\.spc\.noaa\.gov\//.test(url) ? url : 'https://www.spc.noaa.gov/products/md/', rings, ...(text ? parseDiscussion(text) : {}) };
  });
}

// One shared, refreshing copy for every subscriber: fn({ list, error }).
const subs = new Set();
let state = null;
let timer = 0;
async function poll() {
  try {
    state = { list: await fetchDiscussions(), error: null, at: Date.now() };
  } catch (err) {
    state = { list: state?.list || [], error: err.message || String(err), at: Date.now() };
  }
  subs.forEach((fn) => fn(state));
  if (subs.size) timer = setTimeout(poll, REFRESH);
}
export function subscribeDiscussions(fn) {
  subs.add(fn);
  if (state) fn(state);
  if (subs.size === 1) poll();
  return () => {
    subs.delete(fn);
    if (!subs.size) {
      clearTimeout(timer);
      timer = 0;
    }
  };
}

// Discussions whose area holds the point.
export function discussionsAt(list, lat, lon) {
  return (list || []).filter((d) => {
    let hit = false;
    for (const ring of d.rings)
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [xi, yi] = ring[i];
        const [xj, yj] = ring[j];
        if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) hit = !hit;
      }
    return hit;
  });
}
