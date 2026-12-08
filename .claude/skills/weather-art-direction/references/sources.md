# Sources

What this skill's references draw on, what was actually read, and what couldn't be reached. Research was done on 2026-12-07. Content was paraphrased, not copied. Book contents are not reproduced; for the books' own arguments, read the books.

When you use outside references in a design task (SKILL.md step 2), cite them the same way: the URL, what you saw, and whether you saw it yourself.

## Read and used

| Source | URL | What it gave | Used in |
|---|---|---|---|
| Figma, *13 core graphic design principles* | https://www.figma.com/resource-library/graphic-design-principles/ | The 13 principles and their practical advice | design-theory §1 |
| Information is Beautiful Awards, judging posts | https://informationisbeautifulawards.com/news/236-voting-what-our-judges-and-you-look-out-for-in-great-visualization · https://informationisbeautifulawards.com/news/297-what-makes-for-a-show-stopping-piece-of-infodesign | The four questions (interesting, accurate, useful, beautiful), extra factors, red flags | quality-evaluation §6 |
| IIB 2014 awards page | https://informationisbeautifulawards.com/awards/2014 | 2014 criteria: appropriate, achieves its objectives, original, beautiful; judging process | quality-evaluation §6 |
| IIB about page | https://informationisbeautifulawards.com/about | History (since 2012; presented by the Data Visualization Society since 2022); topic categories including Places, Spaces & Environment | here |
| IIB showcase | https://www.informationisbeautifulawards.com/showcase | 2024 entries by category and medal. Weather and climate examples: Hurricane Milton in Florida (path and wind speed; longlist), The Rideau Canal Skateway (climate impact; longlist) | here, as places to look |
| SND47 call for entries | https://snd.org/snd-47-best-of-news-designcall-for-entries/ | Judging criteria (design and presentation, innovation, content, development); Climate & Environment categories; no generative-AI imagery in illustration, graphics and multimedia | quality-evaluation §6 |
| SND47 results | https://snd.org/results/ | Medal definitions; "experimentation and the skilled integration of visuals" cited for top honors | quality-evaluation §6 |
| Quarto (Rockport), *Making and Breaking the Grid*, 3rd ed. | https://www.quarto.com/books/9780760381939/making-and-breaking-the-grid-third-edition | 2023, 256 pp.; column, compound and modular grids; techniques named: split/splice/shift, spontaneous compositions, narrative constructs, working on an axis, intuitive design; 3rd-edition updates | composition-systems §2 |
| Fishpond, *Making and Breaking the Grid*, 2nd ed. (table of contents) | https://www.fishpond.co.uk/Books/Making-and-Breaking-Grid-Second-Edition-Updated-and-Expanded-Samara-Timothy/9781631592843 | The 2nd edition's structure (Introduction; Making the Grid; Breaking the Grid; exhibits) | composition-systems §2 |
| Reuters Graphics index | https://graphics.thomsonreuters.com/ | A link index (dated about 2020 to October 2024) | here, as places to look |

Weather graphics listed on the Reuters index. These are worth studying directly; their pages refuse automated fetches, so they were **not read**:

- Hurricane Ian reconnaissance ("How hurricane hunters fly into the eye of a storm")
- Hurricane Ian batters the Gulf Coast
- Hurricane Ida landfall
- Ida rainfall
- What are atmospheric rivers and bomb cyclones?
- Canadian wildfires burning land at record pace
- Southern Brazil's worst flooding in 80 years
- Cyclone Mocha tears into Myanmar

## Tried and not reachable

| Source | Result | Consequence |
|---|---|---|
| https://thinkingwithtype.com/ | Connection timed out (twice through the fetch tool, once with curl) | typography.md is standard practice, not a summary of the site. Book structure is known only from search-result descriptions: letter, then text, then grid; 3rd ed. 2024 hierarchy topics. |
| reuters.com graphics pages | Refused for automated fetching | Not described anywhere in this skill |
| Powell's, O'Reilly, MIT Press Bookstore pages | HTTP 403 | Not used |
| draw-down.com (Samara, 2nd ed.) | HTTP 429 (rate limit) | Not used |

Not used, on purpose: copies of the books on document-sharing or PDF-mirror sites.

## Project sources (in this repository)

- `src/studio/composition/` (document, commands, integrity, render, animate) and `remix/` (roles, recipes, styles, layout, validate, views, wireframe), read 2026-12-07.
- docs/studio-composition.md, docs/studio-creative-engine-plan.md, docs/studio-creative-engine-progress.md, docs/design-canvas-plan.md.
- The owner's standing rules: no invented information; one look everywhere; the default look is Weather Spectrum's own (dark navy, spectrum accents); restrained wording.
- `.claude/skills/canvas-design/SKILL.md` (Anthropic, Apache-2.0): the design-philosophy step and the refine-don't-add final pass, adapted in SKILL.md steps 5 and 8.
- `.claude/skills/skill-creator/` (Anthropic, Apache-2.0): this skill's structure and the validator.
