# Evaluating design quality

How to judge a rendered Studio piece honestly: an integrity gate, a render checklist, distinctness tests, a scored rubric, external calibration from award criteria, and the report format.

Contents: 1. Order of judgment · 2. Integrity gate · 3. Render checklist · 4. Distinctness · 5. Rubric · 6. Calibration: what award juries reward · 7. Critique and report

---

## 1. Order of judgment

1. **Integrity gate** (§2). Any failure ends the evaluation: fix it first. A beautiful piece that misstates the weather scores zero.
2. **Render checklist** (§3), on the actual files, in every shape.
3. **Distinctness** (§4), when several directions are offered.
4. **Rubric** (§5), with evidence for each score.
5. **Critique** (§7): at least three specific flaws, fixed and re-rendered, before reporting.

Never score from code, a description or a wireframe. Score only what you have looked at in a rendered file.

## 2. Integrity gate (pass or fail)

- [ ] Every word, value and time is from the source, or labeled as an estimate with its basis. No placeholder or prototype text remains.
- [ ] Data colors and legend swatches are unchanged. Every legend matches its map.
- [ ] Maps unrotated; the framed view still shows the story's area (warned area, risk area, track). Words cover at most 12% of it (`validateRemix` `cover`).
- [ ] Required information (times, designation, legends) is present, readable and uncovered in every shape: `frameProblems` empty. Credits are present and readable too, even though they don't block saving.
- [ ] The time of the data is visible near the map. Kept or pinned data reads as kept, not live.
- [ ] Nothing presents the piece as official; independent forecasts use no official alert names.
- [ ] No decor reads as data (alert-colored bars, fake returns, invented uncertainty shapes).
- [ ] `validateRemix(before, after)` returns no problems for a remixed or re-laid-out piece.

## 3. Render checklist (look at the pixels)

For each shipped shape (4:5, 1:1, 9:16, 16:9 as relevant), at full size **and** at phone size (about 360 px wide):

- **Fit**: no clipped text, nothing off the frame, no unintended `shrink` (compare the rendered headline size to the intended one), no overflow reported by `renderComposition`.
- **Overlap**: no text on text, no type on city labels, no callout on its own leader, no legend over the weather that matters.
- **Alignment**: edges and baselines on shared lines. Big type aligned optically. Margins equal where they should be.
- **Spacing**: one gutter value, and consistent padding inside panels.
- **Legibility over data**: the worst-case pixel behind each text block (bright returns, satellite cloud tops). Scrims sufficient.
- **Map craft**: framing tight and purposeful, basemap muted under radar, labels relevant, edges clean (no vignette artifacts, especially in 9:16).
- **Hierarchy**: squint at the phone-size render, or blur it. Is the first thing you see the message?
- **Real-world stress**: a long warning title, a long credit, many counties, a loading or unavailable product, a pinned value, an empty second line.
- **Video**: the first frame, each entrance mid-way, each scene's held frame and the last frame. Required information is still for its whole span. Nothing is in the caption zone.
- **Consistency**: the same piece in the radar Post maker and Studio (if both make it) looks the same.

Record each finding as: shape, location, what is wrong, by how much.

## 4. Distinctness (when offering several directions)

- `scripts/wireframes.mjs` reports every pair as at least 30% different, and no candidate within 30% of an existing recipe unless it is presented as that recipe.
- Each pair differs in at least two of: focal point, reading path, grid type, map-to-frame relationship, scale contrast, figure and ground.
- **The squint test**: render all candidates in grayscale at thumbnail size, side by side. If two thumbnails read as the same arrangement, they are the same design. This catches what the 10 × 10 grid misses, and it is the honest final word.
- **Rejected as variation, not direction**: palette swaps, font swaps, radius or shadow changes, mirror images, an added band, a new background texture.

## 5. Rubric (score 0 to 3 each, with evidence)

| # | Criterion | 0 | 1 | 2 | 3 |
|---|---|---|---|---|---|
| 1 | Message in two seconds | can't tell | findable | clear | instant, from across the room |
| 2 | Hierarchy | flat or competing | levels exist but blur | clear 3 levels | effortless; the eye path matches the story |
| 3 | Grid and space | arbitrary | mostly aligned | systematic | systematic, with one purposeful break |
| 4 | Typography | default-looking, clashing | adequate | well set (scale, rag, tracking) | crafted (optical alignment, perfect breaks, tabular figures) |
| 5 | Color discipline | decor competes with data | some competition | data leads, design supports | design and data in clear, quiet partnership |
| 6 | Map craft | weather hidden or framed badly | acceptable | well framed, legible | framing itself tells the story |
| 7 | Shape adaptation | breaks in some shape | scaled, not rethought | rethought per shape | each shape feels native |
| 8 | Distinctness | same as existing | variation | different structure | a new, appropriate structure |
| 9 | Finish | visible defects | minor defects | clean | nothing to remove |

- Each score names its evidence: file, shape and what was seen.
- Average below 2, or any criterion at 0: not ready.
- Only claim "professional" with no score below 2 and at least three criteria at 3.

## 6. Calibration: what award juries say they reward

Use these as a check on your own judgment, not as a box to tick. Paraphrased from the organizations' own pages, read 2026-12-07 (`sources.md`).

**Information is Beautiful Awards.** Judges ask whether a piece is:

- **interesting**: the idea, topicality, story;
- **accurate**: consistent data, reliable research, sound method;
- **useful**: works well, clear information flow, deepens understanding;
- **beautiful**: design serves the subject; elegant, clear, distinctive.

They also value originality, an unexpected twist or a new angle on an old subject. Their red flags are work that is too technical, or that succeeds on only one or two of these dimensions. The 2014 criteria were similar: appropriate, achieves its objectives, original, beautiful. Weather lesson: accuracy is one of four equals for them; for us it is a gate (§2), and the other three are where design earns its place.

**Society for News Design (Best of News Design).**

- Entries are weighed on design and presentation (typography, styling, pacing, organization, photo editing, UX, information architecture, usability, color) and on innovation. Data visualization and art direction are judged where relevant, and responsiveness and accessibility for digital work.
- The medal levels describe a ladder:
  - Award of Excellence: thoughtful design that tells a compelling story;
  - Bronze: beyond excellence in execution, creativity or difficulty;
  - Silver: stretching the limits of the medium;
  - Gold: defining the state of the art, nearly impossible to fault.
- SND's results page cited experimentation and the skilled integration of visuals for top honors.
- SND does not accept generative-AI images or video in its illustration, information graphics or multimedia categories. This is consistent with this skill's rule against synthetic weather imagery.

Weather lesson: the bar for "excellent" is a compelling story *told by the design*. "Pushes the boundaries" is the next rung, and it is rarely the right goal for a live warning.

## 7. Critique and report

**Self-critique** (before reporting), written down:

1. Three to five specific flaws, each with shape, location and measure ("9:16: credit sits 14 px from the frame bottom vs 48 px side margins").
2. The fix for each. Re-render. Confirm the fix in the new file.
3. One refine-don't-add pass (canvas-design): what can be removed or made more exact?

**Report** to the owner:

```
Direction(s): name, archetype, one-line purpose
Wireframe distances: table from wireframes.mjs (and the nearest recipe)
Rendered: which shapes, which data (product, times), where the files are
Integrity gate: pass / what failed and was fixed
Scores: rubric with evidence
Open flaws: what still isn't right
Not done: anything not rendered, not tested, not inspected (say so plainly)
```

Never round up. "Rendered in 4:5 and 9:16; 16:9 not checked" is a good report. "Looks great in all shapes" without the files is not.
