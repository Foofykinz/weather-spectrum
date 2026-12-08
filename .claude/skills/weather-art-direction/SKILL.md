---
name: weather-art-direction
description: Art direction for Weather Spectrum's Studio and every weather graphic or video it makes. Requires professional reference research, structurally distinct wireframes before any styling, rendered-output inspection in every shape, and critical self-evaluation, all within Studio's editable composition engine (roles, layout recipes, style families, Remix, validators) and its meteorological integrity rules. Use it whenever the work involves how a Studio piece looks or is laid out. That includes new or revised layout recipes, style families, presets, templates, components, gallery designs, Remix output, warning/forecast/radar/statistics/replay graphics, title cards, video scenes and motion, thumbnails, and the radar Post maker's look. Use it for any "make it look professional / less templated / more editorial / broadcast quality" request and for design critiques of Studio output, even when the request doesn't say "design".
---

# Weather art direction

Weather Spectrum's graphics go out live to large audiences, often during dangerous weather. A design here has two jobs, in this order:

1. Tell the truth about the weather, quickly and legibly.
2. Look like the work of a professional graphics desk rather than a template.

The engine already guarantees much of the first job (`validateRemix`, `frameProblems`). This skill exists for the second job, without ever trading against the first.

The process is strict on purpose. The failure it prevents is common and invisible from the inside: one layout produced again and again in new colors and fonts, then reported as "several designs". The steps below make that failure visible. Each step's output is evidence you show, not a box you tick.

## The workflow

Do these steps in order. Steps 3 and 7 are the ones most often skipped. They are also the ones that matter most.

### 1. Brief: what must this piece say?

Write five lines before anything visual:

- **Message**: the single thing a viewer must take away in about two seconds, such as "A tornado warning covers Moore until 7:45 PM CST." If you can't write it, you aren't ready to design.
- **Content**: which roles exist (see `references/studio-engine.md`): maps, title, legend, facts, counts, cards, clock, timeline, credit, validity, designation, brand.
- **Data window**: which product, which issue or valid times, and whether the data is complete or still loading. State it up front, because a design can't fix a wrong time window.
- **Channel and shapes**: feed post (4:5, 1:1), story or short video (9:16), broadcast or YouTube (16:9). Every shape you ship gets its own layout, not a scaled copy.
- **Urgency register**: a live warning (calm, maximal clarity, no decoration competing with the alert), an explainer, a recap or statistic, or a feature. The register decides how much expressive freedom you have.

### 2. Reference research: look at real professional work

Before sketching, study 3 to 6 professional pieces that solve a similar problem. Good sources include:

- news graphics desks (the Reuters Graphics index);
- SND award winners;
- the Information is Beautiful Awards showcase, in its Places, Spaces & Environment category;
- the NWS, SPC and NHC products' own conventions.

The source list and its access notes are in `references/sources.md`. For each reference, record:

- the URL;
- what it is;
- the **structural mechanism** it uses, such as "the map is cropped full-bleed and the headline sits in the calm sky area", or "one huge number, then the map as proof";
- what in it would not transfer to Weather Spectrum.

Take mechanisms, never looks. Copying another outlet's or app's brand, palette or signature layout is out of bounds. The default look is Weather Spectrum's own: dark navy, with the logo's spectrum colors as accents.

If you can't reach a source (some sites refuse automated fetches), say so. Never describe a reference you haven't actually seen. An invented reference is worse than none.

### 3. Wireframes first: at least three, structurally distinct

Draw the layouts before you choose any color, font or texture. Use Studio's own wireframe vocabulary (`src/studio/composition/remix/wireframe.js`): a 10 × 10 grid, row by row, where each cell is:

- `M` for a map or photo
- `T` for a headline
- `N` for numbers (counts, cards, charts)
- `I` for other information (legend, facts, times, credit, brand)
- `.` for empty

Produce **at least three candidates per shape you ship**. Each one gets a short card:

```
Name:          e.g. "Sky headline"
Archetype:     what kind of composition (see references/composition-systems.md)
Grid:          manuscript / column / modular / hierarchical / broken (how)
Focal point:   the one element seen first, and why it earns that
Reading path:  1 → 2 → 3 (what the eye does)
Role map:      where every role lives, including legend, credit and validity
Risk:          what could go wrong (map hidden, credit cramped, 9:16 too long)
```

Then prove they differ:

```
node .claude/skills/weather-art-direction/scripts/wireframes.mjs <candidates.json>
node .claude/skills/weather-art-direction/scripts/recipe-atlas.mjs <scratch>/atlas.svg   # the existing recipes, drawn
```

`wireframes.mjs` uses Studio's own `DISTINCT` threshold, so any pair whose cells differ by less than 30% is reported as the same composition. It also names the nearest existing recipe for each candidate. A candidate within 30% of an existing recipe is that recipe, not a new design. It may still be the right answer, but present it as "the Split recipe, restyled".

The cell count is the floor, not the test. Candidates must also differ in at least two of the following:

- focal point
- reading path
- grid type
- the map's relationship to the frame: full-bleed, framed, inset, multiple
- scale contrast: what is biggest, and by how much
- figure and ground: words on the map, beside it, or under it

**Reject superficial variation.** All of these are the same layout:

- swapped colors or fonts;
- a different corner radius or shadow;
- a mirror image (header top versus bottom, map left versus right) with the same proportions and reading path;
- the same stack with a band added;
- the same boxes with a new background texture.

If two of your candidates collapse into one, replace one of them. Don't defend it.

Note on the approximation: when it rasterizes recipes from their regions, full-bleed map recipes can look closer than they really are, because their overlays are small next to a 10-cell grid. When a candidate's nearest recipe is one of those (hero, floating, lowerThird, cinematic, mapFirst, spotlight), confirm with `wireframe(doc)` on a real piece before calling it a duplicate.

### 4. Critique the wireframes before styling

Look at the wireframes in grayscale and ask the following. Kill weak candidates now, while it's cheap.

- Does the focal point serve the message from step 1?
- Is the weather visible? A map with words over its framed view fails: the validator allows at most 12% of the view to be covered.
- Does the reading path end at the legend, the times and the credit, rather than skipping them?
- Does it survive 9:16, which is long and narrow, and 16:9, which is short and wide? Those two expose most layout failures.
- Is there one clear idea, or three competing ones?

### 5. Art direction statement (for each surviving direction)

Borrowing canvas-design's discipline, write a short statement before styling: a name and 4 to 6 sentences. Cover the type voice, the palette's job, the surfaces, how the map is treated, and the rhythm of space.

Unlike canvas-design, this statement serves the information:

- It must say what the style does for the weather's legibility.
- It must say what it never touches: data colors, legend swatches, official wording, times.

The aim is work that looks painstakingly crafted by someone at the top of the field, achieved through restraint and precision, not decoration.

### 6. Style the chosen direction

The full guidance is in `references/typography.md` and `references/design-theory.md`. The essentials:

- **Palettes stay separate.** The design palette (background, surface, text, accent) never imitates or competes with the data palette (alert colors, radar and product colors, SPC categories). Don't make the accent the same red as a Tornado Warning. When the data is loud, the design is quiet.
- **Type.** Use one display face and one text face from Studio's fonts (`radar/post.js FONTS`, `stats/fonts.js`, the families in `remix/styles.js`). At most 3 or 4 sizes, with a clear ratio between levels. Numbers that matter get size; labels get weight or case, not more size.
- **Contrast and size.** 3:1 contrast and 16 px at 1080 wide are the engine's floor for required information. Treat them as a floor, not a target: aim for 4.5:1 or better on body-size text, and hold credits to the same standard even though they don't block a save.
- **Express a style as engine data**: a style family's tokens, a recipe's regions and decor, or a preset. Never as one-off pixel tweaks a template can't reproduce. "The look is a setting used identically everywhere": the radar Post maker and Studio must not drift into two looks.

### 7. Render and inspect the real output

A design you haven't seen rendered is a guess. Render the actual pixels through Studio's renderer; the preview and every export use one function (`renderComposition`). Then **look at each file**, with the Read tool on the PNG:

- **Every shape you ship**, at full size and at phone size (about 360 px wide). 9:16 is not optional.
- **Videos**: frames at the start, during each entrance, mid-scene, and at the last frame. Also check required information on the first frame and inside each of your scenes.
- **Real data**, including a long warning title, a long credit, a missing or loading product and a pinned value. A design that only works with short placeholder words doesn't work.

How to render: start the dev server (`npx vite --port 5199 --strictPort`), then use or adapt the browser scripts in `scripts/e2e/` (`remix-proof.mjs` writes a contact sheet; `stats-templates.mjs` renders statistics templates by shape and preset). Reuse a browser profile across runs so radar isn't downloaded again. In Node, check `wireframe(doc)` and `validateRemix(before, after)` on the candidate documents (`scripts/test-remix.mjs` shows how). When you only changed the design, the full test suite is usually unnecessary; run the affected suites.

Inspect with a checklist (`references/quality-evaluation.md` §3):

- overlaps;
- clipped or shrunken text, since `shrink` can halve a size;
- words over the weather;
- legends that don't match the map;
- contrast over busy radar;
- times and credits present and readable;
- margins consistent;
- optical alignment of the big type;
- nothing landing on a city label;
- the designation where an independent forecast needs it.

### 8. Critical self-evaluation, then refine

Score the rendered output with the rubric in `references/quality-evaluation.md`:

- integrity gate;
- message in two seconds;
- hierarchy;
- grid and space;
- typography;
- color discipline;
- map craft;
- shape adaptation;
- distinctness;
- finish.

Every score cites what you saw in a specific file and shape. Then list **at least three concrete flaws**, as specific as "the credit's baseline sits 6 px off the legend's in 4:5", never "could be more polished". Fix them and render again.

Then do canvas-design's final pass: **refine, don't add**. Before drawing one more shape, ask how to make what's already there more exact: spacing, alignment, weight, the crop of the map, the rag of the headline. Remove one accessory.

### 9. Report honestly

Say:

- what was rendered, in which shapes, and with which data;
- what you inspected and what you didn't;
- the scores, with their evidence;
- remaining flaws.

Don't call a design "professional", "broadcast quality" or "distinct" without the renders and the wireframe distances that show it. Counts of designs are counts of distinct wireframes, not of colorways.

## Integrity rules no design may break

These come from the owner's standing rules and from Studio's engine. Design work inherits all of them; details are in `references/studio-engine.md` §4.

- **Never invent information.** Graphics state only what NWS, SPC or other official sources say. Derived values (arrival times, estimates) are labeled as estimates and name their basis. Placeholder text never ships; prototype copy is clearly fake ("Headline goes here"), never plausible-looking fake weather.
- **Data colors are the data.** Alert colors, radar color tables (from published, citable tables), product colors and legend swatches are not design variables. A legend must match the map exactly.
- **Required information stays visible.** The engine enforces this for valid and issue times, the "Independent forecast" designation and legends (`REQUIRED_TYPES`). They stay on the frame, at least 16 px at 1080 wide, at least 60% opaque, at least 3:1 contrast, and uncovered, and saving is blocked otherwise. Source credits are protected (they can't be deleted or animated) but never block a save. That makes their legibility the designer's job: a credit pushed to 9 px gray is a design defect even though export allows it. Design all of these well rather than minimizing them.
- **The geography is truthful.** Maps are never rotated. Don't crop the warned area or the framed view to make a layout work: move the words, not the weather. A callout points at its real lon/lat.
- **Time is explicit.** Every piece says when its data is from (issue time, scan time, or "kept as it was on…"). Pinned or kept data never passes as current.
- **Never pose as official.** No agency logos, seals or "issued by" framing. Independent forecasts never use official alert names (`impersonationProblem`).
- **No synthetic weather imagery.** Never use generated radar, satellite or "storm" imagery as if it were observation. Decor is abstract (bars, rules, scrims, frames), never fake data.
- **Restraint matches severity.** In a live warning, decoration that competes with the alert is a defect, not a style. Hype wording and "storm chaser" branding are out; plain descriptions are fine, used sparingly.

## Working rules

- **This skill directs design; changing Studio is separate.** Proposing directions, wireframes and critiques changes nothing. Turning a direction into a recipe, family or preset in `src/studio/composition/remix/` is engineering work: follow the `production-architecture` skill, keep `scripts/test-remix.mjs` green, and update docs/studio-creative-engine-progress.md. Never push or deploy without the owner's explicit approval.
- **Scratch work stays out of the repository.** Put wireframe JSON, renders, contact sheets and critiques in the session's scratch directory unless the owner asks for them to be kept.
- **Ask, don't guess, for taste decisions** that change the brand, such as a new default family or a new signature layout. Do decide the craft details yourself.

## Reference files

Read the one you need, when you need it:

| File | Read when |
|---|---|
| `references/studio-engine.md` | Before any wireframe or style that will become engine data: the document model, roles, recipe regions, families, validators, thresholds, rendering, and what can and can't change |
| `references/composition-systems.md` | Wireframing: grid anatomy and types, making and breaking the grid, archetypes mapped to Studio's recipes, adapting across the four shapes |
| `references/typography.md` | Styling text: hierarchy, scale, pairing, numerals, case and tracking, Studio's fonts, legibility over maps |
| `references/design-theory.md` | Composition and color decisions: hierarchy, contrast, balance, rhythm, proximity, unity, and color with the data-palette constraint |
| `references/visual-storytelling.md` | Deciding what the piece says and in what order; cartography for weather maps; motion and video scenes |
| `references/quality-evaluation.md` | Inspecting renders and scoring: the rubric, the render checklist, distinctness tests, award criteria as a calibration |
| `references/sources.md` | Where each idea comes from, which sources were reachable, and how to cite references in your report |
