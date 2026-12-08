# Typography for weather graphics and video

**Sourcing.** The skill's brief named thinkingwithtype.com. That site timed out from this environment on 2026-12-07, so nothing here summarizes it. Search results describe the book *Thinking with Type* (Ellen Lupton) as moving from letter, to text, to grid; the 2024 third edition lists minimal hierarchy, layered hierarchy and type scale among its hierarchy topics. Read the book or site directly before citing it. What follows is standard typographic practice adapted to Studio, with Studio's own numbers.

Contents: 1. Jobs of type in a weather piece · 2. Hierarchy with minimal means · 3. Scale · 4. Faces and pairing · 5. Numbers, times, units · 6. Case, tracking, leading, measure · 7. Type over maps · 8. Type in motion · 9. Studio specifics

---

## 1. Jobs of type in a weather piece

Every line of text has exactly one job. Name the job before you style the line.

| Job | Typical role | Should feel |
|---|---|---|
| Alert or message | title | immediate, unmistakable |
| Context | kicker, subtitle | supporting, clearly secondary |
| Evidence | values, counts, cards, facts | exact, scannable, aligned |
| Wayfinding | map labels, callouts, legend | quiet but readable over the data |
| Accountability | validity, credit, designation | calm, complete, never hidden |
| Identity | brand | present, never louder than the weather |

## 2. Hierarchy with minimal means

- Use **one change per level** where you can: size *or* weight *or* color *or* case. Stacking all four on one line is shouting, and leaves the next level nowhere to go.
- **Three levels usually suffice**: message, evidence, accountability. A fourth level earns its place only if a viewer would otherwise misread something.
- **Contrast of scale beats many sizes.** One very large headline with small, quiet support reads faster than five medium sizes.
- **Proximity is hierarchy.** A value sits next to its label, and the issue time sits with the credit it qualifies. Group by meaning before styling.
- **Layered hierarchy.** When type lies over a map, the map is a layer of the hierarchy too. Decide whether the words or the weather lead, and make the other recede.

## 3. Scale

- Pick a ratio and derive the sizes from it rather than choosing by eye. A ratio of 1.25 to 1.33 gives calm, dense pieces; 1.5 to 2 gives posters and breaking news. Recipes set a title size (`title` in `recipes.js`), and shapes carry their own type scale (`variants[f].k`).
- The engine's floor is 16 px at 1080 on the shorter side for required information. Practical floors at feed size (seen about 360 px wide, so a third of 1080):
  - body and facts: about 28 px or more at 1080;
  - credits: about 20 px or more;
  - headlines: as large as the message needs.
- `shrink` fit can halve a size silently. After rendering, check that the real title, with real words, didn't shrink below its level's intended size. If it did, change the layout (more width, two lines), not the floor.

## 4. Faces and pairing

- **Two families at most**: a display face and a text face. One family with weights is often better.
- Pair by **contrast of structure, similarity of proportion**: a condensed display face for headlines (fits long town names in narrow frames) with a neutral sans for text, or a serif display with a sans text face for editorial weight.
- Use condensed faces (Bebas Neue, Oswald, Barlow, Anton, Roboto Condensed) for long headlines in 9:16 and lower thirds. Never condense below legibility, and never fake condensing by squashing.
- Studio's fonts:
  - `radar/post.js FONTS`: system, Oswald, Bebas Neue, Inter, Roboto Slab.
  - `stats/fonts.js`.
  - The families' display and body faces (`remix/styles.js`): Barlow, Bebas, Playfair, Inter, Plex, Anton, Poppins, Merriweather, Montserrat, Roboto Slab, Lora, Rubik, Roboto Condensed.

  A new face needs an open license and must be added through Studio's font loading. The canvas-design skill's fonts are for that skill's art.

## 5. Numbers, times, units

- Use **tabular figures** for anything compared in a column or animated (counts, clocks, tables), so digits don't jitter. Proportional figures are fine in running text.
- **Times always carry a zone** and match the source's convention: "7:45 PM CST". Never strip a zone for looks. Issue and valid times are the source's, not reformatted into something that implies another time.
- Put a **thin space or a smaller weight on units** (mph, in, °F), never a different color than the number unless it's systematic.
- **Estimates read as estimates**: "about 7:52 PM (estimated from the warning's storm motion)". The qualifier is part of the text, not a footnote in 9 px gray.
- **Never round official values into new meanings.** A 2% probability stays 2%. "Unavailable" is a word, never a zero.

## 6. Case, tracking, leading, measure

- **ALL CAPS**: short labels and display lines only. Give them positive tracking (about +2 to +8% of the size). Long caps sentences read slowly, which is a problem in a warning.
- **Tracking**: large display type usually wants slightly negative tracking; small text wants neutral or slightly positive. Families set `tracking`; check it optically on the render.
- **Leading**: about 1.1 to 1.25 for headlines, 1.3 to 1.5 for body. With tight headline leading, check that ascenders don't hit descenders on two-line titles.
- **Measure**: body lines of roughly 30 to 60 characters on social graphics. A full-width line of facts in 16:9 is too long; split it into columns.
- **Rag**: break multi-line headlines by sense ("Tornado Warning / for Moore until 7:45 PM"), not by whatever wraps. Avoid a single short word alone on the last line.

## 7. Type over maps

Radar and satellite are the busiest backgrounds there are. The design must survive the worst pixel behind the text:

1. Prefer **placing words in calm map areas** (no returns, outside the warned area) or **beside** the map.
2. If words sit on the map, use a **scrim or panel**: recipe decor of kind `scrim` or `panel`. Remember the `cover` limit of 12% of the framed view.
3. A **halo or outline** is acceptable for short labels such as town names and callouts, not for paragraphs.
4. **Test contrast against the actual render**, including the brightest return colors. Studio checks required information against what's drawn behind it; check everything else the same way by eye.
5. Map labels (cities, roads) and your type must not collide. Move your type; the label shows where the weather is.

## 8. Type in motion

- A word needs to be on screen long enough to read twice: roughly 0.3 s per word as a floor, plus 1 s. Headline entrances finish quickly (about 0.3 to 0.6 s) so reading can start.
- Animate **groups, not letters**, for information. Letter-by-letter effects are for titles in features, never for warnings.
- Required information doesn't animate (the engine refuses). Design its static position so it's correct for the whole video.
- Captions (narration) are their own text layer. Keep the headline group clear of the caption zone (`layouts.js captionSpot`).

## 9. Studio specifics

- Text element style fields: font, size, weight, color, align, valign, lineHeight, letterSpacing, case, fill, padding, radius, stroke, strokeW, shadow, fit.
- Families set display and body faces, weights, case and tracking. Fonts and colors can be locked in Remix.
- Forecast titles: a title too long for one line goes to two lines sized to clear the designation badge; past two lines it is narrowed. No word is dropped. Design for the two-line case.
- Apply my brand sets the kit's font and title color. A design must still look intentional when brand fonts replace the family's.
