# Composition systems: grids, and breaking them, for weather pieces

How to build the structure of a Studio piece before it gets a look. Read with `studio-engine.md` §3 (recipes and regions) and run `scripts/wireframes.mjs` on what you draw.

**Sourcing.** §2 reports what the publisher and a retailer's table of contents say about Timothy Samara's *Making and Breaking the Grid*. §1 and §3 to §6 are standard grid practice and this project's adaptation of it. They are not quotations from or summaries of any book. See `sources.md`.

Contents:
1. Grid anatomy
2. Making and breaking the grid (Samara)
3. Grid types for weather pieces
4. Breaking the grid without breaking the weather
5. Archetypes: Studio's 14 and the open territory
6. One piece, four shapes

---

## 1. Grid anatomy (standard practice)

| Part | What it is | In Studio |
|---|---|---|
| Format | the frame | `canvas.w × h`; frame class tall, portrait, square or wide |
| Margins | the protected edge | region insets. Recipes mostly use 3 to 7% of the frame. Keep one margin system per piece. 9:16 also needs room for the platform's own interface, which is outside the engine's knowledge: check the target app. |
| Columns | vertical divisions that text and images align to | implicit in region x and w; make them explicit when drawing a wireframe |
| Gutters | space between columns or modules | the gap between regions. One gutter value per piece reads as intention; three different gaps read as accident. |
| Modules | cells formed by columns and rows | the 10 × 10 wireframe is a coarse module grid for comparison only, not a design grid |
| Spatial zones | groups of modules given one job (the map zone, the head zone) | recipe **regions** (`head`, `hero`, `info`, `foot`, `side`…) |
| Flowlines | horizontal alignments that the eye travels along | shared tops and bottoms of regions, and baselines of the headline and info |
| Markers | fixed spots for recurring small items | `badge` (designation), `foot` (credit, validity, brand), `corner` (a live tag or time) |

Every element should be able to say which line it aligns to. If it can't, it is floating, and in a dense weather piece floating items read as clutter.

## 2. *Making and Breaking the Grid* (Timothy Samara): what the sources say

From the publisher's page for the third edition (Rockport/Quarto, 2023, 256 pp.):

- The book covers the grid's history and the basics, naming column, compound and modular grids.
- It covers methods for building and using grids, and it shows layouts with and without them.
- It covers breaking the grid through conceptual approaches that deconstruct and flip it. The named techniques are **split/splice/shift**, **spontaneous compositions**, **narrative constructs**, **working on an axis** and **intuitive design**.
- The third edition broadens the history to be cross-cultural, adds coverage of grids in interactive UX/UI, and widens the range of designers represented.

From a retailer's table of contents for the second edition (2017):

- **Introduction**: "Thoughts on Structure".
- **Making the Grid**: history, grid basics, building a grid, using a grid (considerations and best practice), exhibits.
- **Breaking the Grid**: a historical survey of non-structural techniques; alternative architectures; intuitive, relational and conceptual approaches; "considering the practical in the impractical"; exhibits.

The book's two halves are the useful model for this skill. **First make a grid that works, then break it on purpose, for a reason you can state.** The technique names above are the publisher's. How each one translates to weather pieces (§4) is this project's interpretation and should be cited as such. Anyone wanting the book's own treatment should read the book; it is not reproduced here.

## 3. Grid types for weather pieces (standard practice)

| Type | Structure | Weather use | Studio |
|---|---|---|---|
| Manuscript or block | one main field with margins | one dominant map with a quiet head and foot | stack, mapFirst |
| Column | 2 to 4 columns | map plus a column of facts; rails | rail, split |
| Modular | columns × rows of equal cells | several maps or cards compared (small multiples); outbreak statistics | grid, infographic |
| Compound | two grids overlaid, such as 2 and 3 columns sharing a module | the map on a 2-column logic while the facts sit on 3 | magazine |
| Hierarchical | zones sized by importance rather than by module | breaking warnings: the alert takes what it needs, everything else fits around it | hero, lowerThird, typeLead, spotlight, statsLead |

Choose by **what is being compared**:

- one place, one moment: manuscript or hierarchical;
- several places or times: modular, with the same scale and same legend across panels, which Studio can link with linked maps;
- a story with steps: column or modular, read in sequence.

## 4. Breaking the grid without breaking the weather

A break is a deliberate exception that creates focus or tension. In a weather piece it is allowed only where it does not:

- cost legibility;
- hide weather;
- hide or crowd required information.

Each approach below takes its name from the publisher's list (§2). The weather translations are ours:

- **Split, splice, shift.** Cut the frame and offset one part. Weather use: a split at the warned county's edge, where the left half is the radar and the right half is the warning text, with the cut on a real geographic line. Never shift a map so geography appears to jump.
- **Working on an axis.** Organize along a single strong line instead of a rectangle grid. Weather use: the storm motion vector, or the track of a tornado or hurricane, as the compositional spine. Headline and facts sit along the track, and arrival times run in path order (labeled as estimates). This is the most natural break for severe weather, because the axis *is* the data.
- **Narrative constructs.** Structure follows the story's sequence. Weather use: then, now, next; or "what happened, where, how bad" for a replay or recap. In video this becomes scene order.
- **Spontaneous and intuitive composition.** Placement by eye, not by module. Use it sparingly, for features and recaps, never for live warnings. Even intuitive placements must align to *something*: the map's horizon, a coastline, the headline's baseline.
- **Layering.** Words over the map on a scrim. Allowed when the cover check passes (at most 12% of the framed view) and contrast holds over the *actual* radar behind it, including the worst returns.

Test for any break: **name the reason in one sentence and point to what it makes clearer.** "It looks more dynamic" is not a reason.

## 5. Archetypes: Studio's 14 and the open territory

Studio's recipes (atlas: `scripts/recipe-atlas.mjs`) cover:

| Group | Recipes |
|---|---|
| map-led | stack, hero, lowerThird, cinematic, mapFirst |
| panel | floating, split, rail, grid |
| type-led | magazine, typeLead, spotlight |
| data-led | statsLead, infographic |

A proposed "new" design that sits within 30% of one of these is that recipe.

Structures **not yet represented**. These are starting points for genuinely new directions, and each still has to pass every check:

- **Axis or track layout**: the composition runs along the storm's motion or track (§4).
- **Annotated single map**: no panels. Short labels with leader lines sit on the map at the places they describe, in the graphics-desk annotation tradition. Callouts already exist; the open question is a recipe whose information *is* the annotations.
- **Timeline-led**: a horizontal or vertical time band carries the structure, and the map is secondary. Suited to replays, warnings issued over time, and arrival sequences.
- **Before and after, or then and now**: two equal panels of the same view at two times, with one legend and identical scale. This differs from split, whose halves are map and words.
- **Ranked list as the hero**: the counties, towns or states in order, with the map as a small locator. This differs from infographic, which is figures, then the map, then detail.
- **Number as image**: one oversized figure. It differs from statsLead only if the figure *is* the composition (type-as-image) rather than a large card. Check `wireframes.mjs` before claiming it.

## 6. One piece, four shapes

- Design the hardest shape first: 9:16 for map-led pieces, 16:9 for type-led ones. Derive the rest by rethinking, not scaling. Studio stores each shape separately for exactly this reason.
- **9:16**: a narrow map, so frame the view tight on the area that matters. The stack becomes long, so keep the reading path short: put the message in the top third, the map in the middle, and the required information low but inside safe room.
- **16:9**: little height, so the headline group goes beside the map, not above it. Lower-third logic is native here.
- **1:1 and 4:5**: feed shapes, seen small. Test at phone size (about 360 px wide). Anything under about 11 px on screen there is decoration, not information.
- A direction is only proven when **every** shipped shape has been rendered and inspected (SKILL.md step 7). A layout that works in 4:5 and collapses in 9:16 is unfinished.
