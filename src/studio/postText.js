// The text to post with a graphic: its title and second line (yours when you've
// typed them), its facts, and its source, so the post says what the picture
// says and where it came from. Plain text, ready to paste.
//
// parts: a post's parts (posts.js makePost): { title, subtitle, factLines, credit }
// words: { title, subtitle } you typed (empty: the template's own)
// link: your site or handle (the brand kit's footer), optional
export function postTextOf(parts, words = {}, link = '') {
  if (!parts) return '';
  const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();
  const title = clean(words.title) || clean(parts.title);
  const sub = clean(words.subtitle) || clean(parts.subtitle);
  const facts = (parts.factLines || []).map(clean).filter(Boolean);
  const credit = clean(parts.credit).replace(/^Data:\s*/i, '');
  const blocks = [[title, sub].filter(Boolean).join('\n'), facts.join('\n'), credit && `Source: ${credit}`, clean(link)];
  return blocks.filter(Boolean).join('\n\n');
}
