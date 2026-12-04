// Keeping independent forecasts honest. These rules are not settings:
//  - Every finished forecast says it is independent ("Independent forecast"
//    or "Forecast by <name>"), with its issue and valid times and time zone.
//  - Your wording can't name an official product ("Tornado Warning",
//    "Winter Storm Watch") or say an agency issued it.
//  - Official reference layers keep their own source and times, and are
//    credited when they're in the image; they are never mixed into your legend.
// What a forecast says (areas, values, chances) is the forecaster's own:
// nothing here fills any of it in.

import { checkCategories } from './categories.js';
import { checkTimes } from './times.js';
import { checkGeometry } from './geo.js';

export const MAX_REFS_IN_IMAGE = 4;

const HAZARD =
  'tornado|severe thunderstorm|flash flood|flood|coastal flood|lakeshore flood|winter storm|blizzard|ice storm|lake[- ]effect snow|winter weather|high wind|extreme wind|wind|hurricane|tropical storm|storm surge|red flag|fire weather|excessive heat|extreme heat|heat|wind chill|extreme cold|cold weather|freeze|frost|hard freeze|dense fog|dense smoke|special marine|gale|storm|dust storm|blowing dust|avalanche|tsunami|snow squall|frost|freezing fog|freezing spray|air quality';
const PRODUCT = new RegExp(`\\b(${HAZARD})\\s+(warning|watch|advisory|emergency)\\b`, 'i');
const PDS = /\b(particularly dangerous situation|tornado emergency|flash flood emergency)\b/i;
const AGENCY = /\b(national weather service|nws|noaa|storm prediction center|spc|weather prediction center|wpc|national hurricane center|nhc|climate prediction center|cpc|nesdis|fema)\b/i;
const ISSUED_BY = new RegExp(`\\b(issued|provided|produced|prepared|approved|endorsed|certified|verified)\\s+by\\s+(the\\s+)?${AGENCY.source}`, 'i');
const OFFICIAL = /\bofficial\b/i;

// One piece of your wording. strict: the title, subtitle, legend heading and
// category labels, which read as the product's own name, may not name an
// agency at all; labels on the map may mention one (as commentary) but may
// not say it issued anything.
export function wordingProblem(text, strict = false) {
  const s = String(text || '');
  if (!s.trim()) return null;
  const m = PRODUCT.exec(s) || PDS.exec(s);
  if (m) return `"${m[0]}" is the name of an official National Weather Service alert. Independent forecasts can't use it; try wording like "tornado threat" or "heavy snow".`;
  if (ISSUED_BY.test(s)) return 'Your forecast can\'t say a government agency issued, made or approved it.';
  if (strict && AGENCY.test(s)) return `"${AGENCY.exec(s)[0]}" names an agency. The title, legend and categories of an independent forecast can't, so it isn't mistaken for an official product.`;
  if (strict && OFFICIAL.test(s)) return 'Independent forecasts can\'t call themselves "official".';
  return null;
}

// Wording on any piece (not only forecasts): talking about real official
// products is fine ("A Tornado Warning was issued by the NWS for Moore"), but
// your graphic, video or post may not present itself as official or as made,
// approved or endorsed by an agency.
const WORK = '(graphic|image|picture|map|forecast|post|video|briefing|update|product|outlook|report|content|page|channel)';
const SELF = new RegExp(`\\b(this|our|my)\\s+${WORK}\\s+(is|was|has been)\\s+(issued|produced|made|created|prepared|provided|approved|endorsed|certified|verified|published)\\s+by\\s+(the\\s+)?${AGENCY.source}`, 'i');
const ENDORSED = new RegExp(`\\b(approved|endorsed|certified|authorized|sanctioned|sponsored)\\s+by\\s+(the\\s+)?${AGENCY.source}`, 'i');
const OFFICIAL_OF = new RegExp(`\\b(official|authorized)\\s+(the\\s+)?${AGENCY.source}(\\s+\\w+)?\\s+${WORK}\\b`, 'i');
const AGENCY_APPROVED = new RegExp(`${AGENCY.source}[\\s-]+(approved|endorsed|certified|sanctioned|sponsored)\\b`, 'i');
const OFFICIAL_SELF = new RegExp(`\\b(this|our|my)\\s+(is\\s+(an?|the)\\s+)?official\\s+${WORK}\\b`, 'i');
export function impersonationProblem(text) {
  const s = String(text || '');
  if (!s.trim()) return null;
  if (SELF.test(s) || ENDORSED.test(s) || AGENCY_APPROVED.test(s)) return "Your wording can't say a government agency made, issued or approved your piece. Mentioning what an agency issued is fine.";
  if (OFFICIAL_OF.test(s) || OFFICIAL_SELF.test(s)) return "Your piece can't call itself an official agency product. Credit the source instead (the credit line does this for you).";
  return null;
}

// Every place your wording appears, checked. -> [{ where, text, problem }]
export function wordingProblems(doc) {
  const out = [];
  const check = (where, text, strict) => {
    const problem = wordingProblem(text, strict);
    if (problem) out.push({ where, text, problem });
  };
  check('Title', doc.title, true);
  check('Second line', doc.subtitle, true);
  check('Legend heading', doc.legend?.heading, true);
  check('Your name', doc.creator?.name, true);
  for (const c of doc.categories || []) {
    check(`Category "${c.label}"`, c.label, true);
    check(`Category "${c.label}"`, c.name, true);
  }
  for (const f of doc.features || []) {
    const p = f.properties || {};
    for (const k of ['text', 'label', 'name']) if (p[k]) check('A label on the map', p[k], false);
  }
  return out;
}

// What stands between this forecast and a finished image:
// { errors: [text], warnings: [text] }. Errors block saving the image.
export function publishProblems(doc, { brandName = '', now = new Date() } = {}) {
  const errors = [];
  const warnings = [];
  const t = checkTimes(doc.times, now);
  errors.push(...t.errors);
  warnings.push(...t.warnings);
  if (doc.creator?.mode === 'byline' && !String(doc.creator.name || brandName).trim()) errors.push('Add your name (or pick a brand kit) for "Forecast by", or use "Independent forecast".');
  const shown = (doc.features || []).filter((f) => !f.properties?.hidden);
  if (!shown.length) errors.push('Nothing is drawn yet.');
  for (const f of shown) {
    const g = checkGeometry(f.geometry);
    if (!g.ok) {
      errors.push(`A shape can't be drawn: ${g.errors[0]}`);
      break;
    }
  }
  if (shown.some((f) => checkGeometry(f.geometry).crossings)) warnings.push('An area crosses itself. Select it and choose "Fix crossing" so it fills the way you mean.');
  const c = checkCategories(doc.categories || []);
  errors.push(...c.errors);
  warnings.push(...c.warnings);
  const used = new Set(shown.map((f) => f.properties.category).filter(Boolean));
  const missing = (doc.categories || []).filter((x) => used.has(x.id) && (doc.legend?.hidden || []).includes(x.id));
  if (missing.length) errors.push(`The legend leaves out ${missing.map((x) => `"${x.label}"`).join(', ')}, which ${missing.length === 1 ? 'is' : 'are'} on the map.`);
  if (shown.some((f) => f.properties.category && !(doc.categories || []).some((x) => x.id === f.properties.category))) errors.push("An area's category isn't in this forecast (it was removed, or came from another forecast). Select the area and pick a category, or No category to use its own colors.");
  if (doc.legend?.show === false && used.size) errors.push('Turn the legend on: the map has categories it has to explain.');
  for (const w of wordingProblems(doc)) errors.push(`${w.where}: ${w.problem}`);
  // Every official layer in the image is credited in full; four is what the credit line has room for.
  const inImage = (doc.refs || []).filter((r) => r.on && r.inExport !== false).length;
  if (inImage > MAX_REFS_IN_IMAGE) errors.push(`${inImage} reference layers are set to be in the saved image; up to ${MAX_REFS_IN_IMAGE} fit with their full credit. Turn some off or keep them out of the image.`);
  return { errors: [...new Set(errors)], warnings: [...new Set(warnings)] };
}

// The designation printed on every forecast (it can't be turned off).
export function designation(doc, brandName = '') {
  const name = String(doc.creator?.name || brandName || '').trim();
  if (doc.creator?.mode === 'byline' && name) return { main: `Forecast by ${name}`, sub: 'Independent forecast' };
  return { main: 'Independent forecast', sub: name ? `by ${name}` : null };
}
// The line under the map that says what this is and isn't.
export function disclaimer(doc, brandName = '') {
  const name = String(doc.creator?.name || brandName || '').trim();
  return `${name ? `Independent forecast by ${name}` : 'Independent forecast'}. Not a National Weather Service product.`;
}
