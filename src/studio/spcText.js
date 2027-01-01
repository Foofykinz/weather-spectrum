// SPC convective outlook text (Days 1-3): the outlook's own headline and summary, as SPC writes
// them, for "Insert official text" (docs/studio-starting-points-plan.md, S2). From the Iowa
// Environmental Mesonet's archive of NWS text products (SPC's own pages can't be read from a
// browser; IEM's copy can, as for mesoscale discussions: radar/mesoscale.js). Public, no key.
//
// Failure strategy: a 20 s deadline covering the body; a failed or empty answer is never cached
// (the next ask tries again) and is said as unavailable, never as "no severe weather".
// Cache: at most 3 entries (one per day), 10 minutes each; SPC issues several times a day.

import { fetchBuffered } from '../utils/fetchTimeout.js';
import { IEM } from '../utils/iem.js';

export const DAYS = [1, 2, 3];
const URL_OF = (day) => `${IEM}/cgi-bin/afos/retrieve.py?pil=SWODY${day}&limit=1&fmt=text`;
export const SPC_PAGE = (day) => `https://www.spc.noaa.gov/products/outlook/day${day}otlk.html`;
const TTL = 10 * 60e3;

const squash = (s) => String(s || '').replace(/\s+/g, ' ').trim();

// The product text -> { day, issued, valid, headline, summary } (null when it isn't an outlook).
// issued: SPC's own issuance line ("0653 AM CST Tue Dec 08 2026"); valid: "081300Z - 091200Z".
// headline: the line(s) between dots after the valid time ("...NO SEVERE THUNDERSTORM AREAS
// FORECAST..."), without the dots; summary: the paragraph after "...SUMMARY...".
export function parseOutlookText(raw) {
  const text = String(raw || '').replace(/\r/g, '');
  const head = /Day\s+(\d)\s+Convective Outlook/i.exec(text);
  if (!head) return null;
  const issued = /^\s*(\d{3,4}\s+[AP]M\s+[A-Z]{2,4}\s+\w{3}\s+\w{3}\s+\d{1,2}\s+\d{4})\s*$/im.exec(text)?.[1] || null;
  const valid = /Valid\s+(\d{6}Z\s*-\s*\d{6}Z)/i.exec(text)?.[1]?.replace(/\s+/g, ' ') || null;
  const after = valid ? text.slice(text.search(/Valid\s+\d{6}Z/i)) : text;
  // The first block between "..." and "..." that isn't the summary's own heading.
  const hm = /\n\s*\.\.\.((?:(?!\.\.\.)[\s\S])+?)\.\.\.\s*\n/.exec(after);
  const headline = hm && !/^\s*SUMMARY\s*$/i.test(hm[1]) ? squash(hm[1]) : null;
  const summary = squash(/\.\.\.SUMMARY\.\.\.\s*\n([\s\S]*?)(?:\n\s*\n|$)/i.exec(after)?.[1]) || null;
  return { day: Number(head[1]), issued, valid, headline, summary };
}

// What an inserted piece of text credits: "NOAA/NWS Storm Prediction Center Day 1 Convective
// Outlook, issued 0653 AM CST Tue Dec 08 2026".
export const quoteOf = (o) => ({ source: `NOAA/NWS Storm Prediction Center Day ${o.day} Convective Outlook`, issued: o.issued || null });
export const quoteWords = (q) => (q ? `${q.source}${q.issued ? `, issued ${q.issued}` : ''}` : '');

const cache = new Map(); // day -> { at, value }
// -> { day, issued, valid, headline, summary } | throws (said where it's asked for).
export async function fetchOutlookText(day, { fetchFn = (u) => fetchBuffered(u, { timeout: 20000 }), now = Date.now } = {}) {
  if (!DAYS.includes(day)) throw new Error('SPC issues convective outlooks for days 1 to 3.');
  const hit = cache.get(day);
  if (hit && now() - hit.at < TTL) return hit.value;
  const r = await fetchFn(URL_OF(day));
  if (!r.ok) throw new Error(`The SPC outlook text isn't available right now (the archive answered ${r.status}).`);
  const value = parseOutlookText(await r.text());
  if (!value || (!value.headline && !value.summary)) throw new Error("The SPC outlook text isn't available right now (the archive's copy couldn't be read).");
  cache.set(day, { at: now(), value });
  return value;
}
export const clearOutlookTextCache = () => cache.clear();
