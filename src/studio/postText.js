// The text to post with a graphic: its title and second line (yours when you've
// typed them), its facts, and its source, so the post says what the picture
// says and where it came from. Plain text, ready to paste.
//
// parts: a post's parts (posts.js makePost): { title, subtitle, factLines, credit, postLines }
//   postLines: words only for the post text, not on the graphic (a warning's "At 10:00 AM CST, ..." sentence)
//   subtitleLast: the second line goes after the source instead of under the title ("Radar at 10:11 AM CST")
// words: { title, subtitle } you typed (empty: the template's own)
// link: your site or handle (the brand kit's footer), optional
// A warning's where-and-when sentence from its NWS text: "At 1000 AM CST, a confirmed tornado was
// located near Johns, or 11 miles southeast of Brandon, moving northeast at 30 mph." Read as
// written, on one line, with the time as 10:00 AM. '' when the text has none (watches, advisories).
export function stormLocation(text) {
  const t = String(text || '').replace(/\r/g, '');
  const m = /(?:^|\n)[ \t]*(?:\*[ \t]*)?(At \d{3,4} ?[AP]M [A-Z]{3,4},[\s\S]*?\.)(?=[ \t]*(?:\n[ \t]*\n|$))/.exec(t);
  if (!m) return '';
  const s = m[1].replace(/\s+/g, ' ').replace(/^At (\d{1,2})(\d{2}) ?([AP]M)/, 'At $1:$2 $3').trim();
  return s.length <= 400 ? s : '';
}

// Your fact lines (typed in Studio, one per line) -> the lines, or [] when you haven't typed any.
export const ownFacts = (text) =>
  String(text || '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
// How many fact lines a post template shows: its own count, at most 3 (and 1 when you add to none).
export const factRoom = (templateLines) => Math.max(1, Math.min(3, templateLines?.length || 0));

export function postTextOf(parts, words = {}, link = '') {
  if (!parts) return '';
  const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();
  const title = clean(words.title) || clean(parts.title);
  const sub = clean(words.subtitle) || clean(parts.subtitle);
  const facts = (parts.factLines || []).map(clean).filter(Boolean);
  const said = [...new Set((parts.postLines || []).map(clean).filter(Boolean))];
  const credit = clean(parts.credit).replace(/^Data:\s*/i, '');
  const last = parts.subtitleLast;
  const blocks = [[title, last ? '' : sub].filter(Boolean).join('\n'), said.join('\n\n'), facts.join('\n'), [credit && `Source: ${credit}`, last && sub].filter(Boolean).join('\n'), clean(link)];
  return blocks.filter(Boolean).join('\n\n');
}
