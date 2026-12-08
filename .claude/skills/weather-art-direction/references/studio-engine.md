# Studio's composition engine, for art direction

What a designer can change in Studio, where each change lives as data, and what the engine refuses to change. This file was checked against the code on 2026-12-07. If something here disagrees with the code, the code wins: re-read the named file and fix this note.

Contents:
1. The four layers
2. The document and its elements
3. Roles, recipes, families, Remix
4. Integrity: what's protected and enforced
5. Shapes
6. Motion
7. Rendering and inspection
8. Where a design decision should land

---

## 1. The four layers (docs/studio-creative-engine-plan.md §2)

Each layer changes independently. A design change touches only the composition and style layers.

| Layer | Where it lives | Design may change it? |
|---|---|---|
| Weather data | bindings on elements: `source`, `bind`, `data`, `map.layers`, `map.view`, `replay`; the forecast document; `doc.replay` | **No.** Never for looks. |
| Composition | element boxes per shape: `box`, `variants[f].boxes` (and `variants[f].k`, a shape's type scale) | Yes: layout recipes |
| Visual style | element `style` (fonts, colors, fills, radii, shadows), canvas background, decor elements | Yes, except data colors (`dataColor`, product colors, legend swatches) |
| Branding | brand kit, `source.brand`, `brand:logo` | Only through the brand kit; Remix leaves it alone when Branding is locked |

## 2. The document and its elements (`document.js`, docs/studio-composition.md)

- **Units.** Canvas pixels of the composition's own size. Custom sizes run from 64 to 4,096 px a side, with at most 9.4 million px in all.
- **Drawing order.** Later elements draw on top. Protected information is drawn last, over everything.
- **Element types:**
  - `text`, with `fit` set to `wrap`, `shrink` (down to half size at most) or `none`;
  - `rect` and `ellipse` (fill, gradient, stroke, radius, shadow);
  - `line` (arrows, dash);
  - `image` and `clip`;
  - `map`;
  - `credit`, `validity`, `designation` and `legend`;
  - `group` and `template`;
  - `value` and `table` (official values);
  - `chart`, `statmap` and `stat` (statistics);
  - `callout`.
- **Map panels** are isolated renderers with their own lon/lat view. Resizing a panel refits the camera; it never moves anything on the ground. **Maps never rotate.**
- **Text is never dropped.** `wrap` draws every line (and reports overflow); `shrink` shrinks it. Design for real words, since `shrink` can quietly halve a headline.
- **Library presets** (`presets.js`) include headline, subtitle, body, box, panel, circle, arrow, divider, lower third, breaking banner, location label, callout, number badge, forecast card and branded header.

## 3. Roles, recipes, families, Remix (`src/studio/composition/remix/`)

### Roles (`roles.js`)

Each element gets a role from what it is and what it's bound to:

| Role | What it covers |
|---|---|
| `background` | the full-frame background box |
| `decor` | shapes drawn for looks; replaced by the next recipe |
| `map` | map panels and statistics maps |
| `callout` | a label pointing at a place on a map |
| `kicker`, `title`, `subtitle` | the headline group |
| `fact` | a template's fact lines |
| `legend` | how the map's colors are read |
| `card` | statistics cards, weather values, tables |
| `photo` | a photo large enough to be part of the design |
| `chart` | statistics charts, a replay's bars and states |
| `clock`, `count`, `ticker`, `timeline` | a replay's live parts |
| `designation`, `validity`, `credit`, `brand` | required and protected information, and branding |
| `overlay` | a video's opening and closing |
| `user` | your own elements: never moved by a recipe |
| `template` | a template's own drawing |

Recipes place roles, never template-specific ids, so one recipe can lay out a warning post, a forecast, statistics or a replay.

### Recipes (`recipes.js`): the layout layer

**The 14 recipes**, with their group and stated purpose:

| Recipe | Group | Purpose |
|---|---|---|
| stack | map | The dependable news post, read top to bottom |
| hero | map | Full-bleed map; words float on shade |
| floating | panel | A map to explore, the story gathered on one card |
| lowerThird | map | On air: the map first, a banner that reads at a glance |
| cinematic | map | A letterboxed still |
| mapFirst | map | Look first, then read |
| split | panel | The evidence and the explanation in balance |
| rail | panel | Everything you need in one column |
| grid | panel | Several views and figures side by side |
| magazine | type | A designed page with rhythm and tension |
| typeLead | type | A statement that reads across the room |
| spotlight | type | One place, singled out |
| statsLead | data | The scale of it, at a glance |
| infographic | data | Figures, then where, then the detail |

Aliases: editorial → magazine, poster → typeLead, framed → cinematic, bands → typeLead, bento → grid, centered → stack. To see them all drawn, run `scripts/recipe-atlas.mjs`.

**Recipe fields:**

- `id`, `label`, `blurb`, `purpose`, `group`.
- `title`: the title size.
- `picture`: needs a map or photo.
- `maxMaps`.
- `bleed`.
- `lead`: the roles the hero region takes, in preference order. The default is maps, else charts, else cards.

**Frame classes** come from `frameClass(w, h)` with `a = h/w`:

| Class | Proportion | Shape |
|---|---|---|
| tall | a ≥ 1.55 | 9:16 |
| portrait | a ≥ 1.12 | 4:5 |
| square | a ≥ 0.85 | 1:1 |
| wide | otherwise | 16:9 |

A class a recipe lacks borrows the nearest one (`specFor`). Design all four.

**Regions** have the form `{ at: [x, y, w, h] as fractions, roles, flow: 'v'|'h', align, square, tiles, ink }`:

- A role no region names goes to `info`, then to `foot`.
- Common region names are `head`, `hero`, `info`, `badge` and `foot`. Some recipes add `side`, `corner`, `inset`, `band`, `list`, `low`, `margin`, `stack` or `tag`.

**Decor** has the form `{ key, kind: panel|scrim|block|bar|rule|ring|frame, at, color, dir, over, optional }`:

- `over` draws it above the maps, under the words.
- `optional` means a refine may leave it out.
- Decor is tagged with its recipe, so the next remix replaces only decor.

**Words-over-map recipes** (hero, lowerThird, floating) hold one map (`maxMaps: 1`). `views.js clearView` moves the map's box so its framed view lands in the clear room; the view itself never changes.

### Style families (`styles.js`): the style layer

| Family | Note | Display / body font | Mode |
|---|---|---|---|
| broadcast | Navy, bright accent, condensed capitals | barlow / inter | dark |
| cinematic | Near black, warm light, wide spacing | bebas / inter | dark |
| editorial | Paper, serif headlines, ink and red | playfair / plex | light |
| minimal | White space, one accent, quiet lines | inter / inter | light |
| scientific | White, precise rules, plain sans, blue and orange | plex / plex | light |
| social | Big type, punchy color, heavy weights | anton / poppins | |
| documentary | Slate and stone, serif body, restrained | merriweather / plex | |
| photographic | Full-bleed imagery, white type on deep shade | montserrat / inter | |
| vintage | Cream, slab type, faded red and teal | slab / lora | |
| analytical | Graphite dashboard, cyan and lime, tabular | rubik / robotocond | |

**Tokens:**

- `display`, `body`, `displayWeight`, `displayCase`, `tracking`;
- `bg` (solid or gradient);
- `surface`, `surface2`, `line`;
- `text`, `sub`, `faint`, `accent`, `accent2`;
- `radius`, `shadow`;
- `mapRadius`, `mapLine`, `mapLineW`;
- `stat`, a statistics theme.

**Fields:**

- `COLOR_FIELDS` and `FONT_FIELDS` name what a family may set. Locks on fonts or colors freeze those fields (`lockStyle`).
- `familyStyle(family, role, el, { onMap })` gives the patch for one element. `partOf` applies only typography, palette, background or cards.
- Fonts are Studio's own: `radar/post.js FONTS` (system, Oswald, Bebas Neue, Inter, Roboto Slab) and `stats/fonts.js`. They load from Google Fonts when used. A new family font must be added there, with its license checked. The `.claude/skills/canvas-design/canvas-fonts` files are for canvas-design art, not shipped Studio fonts.

### Remix (`remix.js`)

- **Levels**: everything (layout and look), layout (look kept), element.
- **Intensities**: refine, explore, transform.
- **Locks**: branding, fonts, colors, media, text, maps, motion, plus each element's own lock.
- **Entry points**: `remixBatch(doc, opts, n)` and `designWith(doc, recipeId, familyId)` produce candidate documents. They are deterministic for a seed and use no outside service.
- **Remix counts only distinct designs.** Designs are compared with `wireframe.js` (`wireDistance` ≥ `DISTINCT` = 0.3). Your own distinctness bar should be at least as strict.

### Validation (`validate.js validateRemix(before, after, { locks })`)

A candidate passes only if all of these hold:

- **data**: every data-, word- or media-bearing element is still there, with its binding, words, map view and layers, time window and scene intact (`DATA_KEYS`, `DOC_DATA_KEYS`);
- **locks**: locked things are unchanged;
- **frame**: `frameProblems` passes in every shape and nothing runs off the frame;
- **room**: placed words and information don't overlap;
- **cover**: words cover at most `COVER_MAX` = 12% of any map's framed view.

## 4. Integrity: what's protected and enforced

- **Protected** (`PROTECTED_TYPES`: `credit`, `validity`, `designation`, `legend`). These can be moved and restyled but not deleted on their own (deleting a map takes its credit and legend along). They can't be animated, and they draw in the last pass over everything.
- **Required** (`REQUIRED_TYPES`: `validity`, `designation`, `legend`). These can't be hidden or faded below 60% (`CommandRefused`). Before any export, `integrity.js frameProblems` checks that each one is:
  - fully on the canvas;
  - text at least `MIN_TEXT_PX` = 16 px at 1080 on the shorter side, scaled to the shape;
  - opacity at least `MIN_OPACITY` = 0.6;
  - contrast at least `MIN_CONTRAST` = 3:1 against what's actually drawn behind it;
  - not covered by anything you added.

  Required pieces may not cover one another. A failure blocks the export, with a reason and an optional one-tap fix.
- **Source credits never block a save.** Their quality is on the designer (SKILL.md).
- **Bound values.** Values and tables come from the source and can't be typed over. A value that's loading or unavailable says so and is never exported as a zero or a stand-in. Pinned values carry their own times and are credited as kept.
- **Wording.** `src/studio/forecast/integrity.js impersonationProblem` blocks anything presenting itself as official. Independent forecasts can't use official alert names.
- **Statistics.** `stats/draw.js chartProblem` refuses misleading forms: a pie of a maximum, a pie of tornadoes by state, a pie of years.
- **Data colors.** Legends must match the map (the rule in `src/radar/legends.js`). Radar tables come from published sources. The `style.ownColor` flag lets a family color template legend *words*, never swatches.
- **Owner rules** (memory). Don't invent information; label estimates as estimates; there is one look used identically across the radar Post maker and Studio; the default is Weather Spectrum's own brand, never a copy of a reference brand.

## 5. Shapes

- Each shape is its own layout, stored as variants (`variants[f].boxes`, `.views`, `.k`), not a scaled copy. Adjusting one shape never moves another.
- Template conversion lays out all four shapes as each template arranges them.
- Readable size follows the image's shorter side.
- Design order: start with the hardest shape for the content. That is usually 9:16 for map-heavy pieces (a narrow map) and 16:9 for text-heavy ones (little height for the headline stack).

## 6. Motion (`animate.js`; videos only)

- `el.anim.in` and `el.anim.out`: fade, rise, drop, from or to the left or right, pop or shrink, each with a length.
- `el.anim.keys`: `{ t, dx, dy, sx, sy, rotation, opacity, view }`, eased between keys and held outside them. Map `view` keys are camera moves.
- Remix's motion recipes use `MOTIONS` = rise, left, fade, pop, drop, right.
- Required information, groups and templates refuse motion: required pieces stay put and fully shown for as long as they show.
- Stills are never animated: a design with motion looks the same as a graphic.
- **Your scenes** last up to 30 s, with transitions. Their elements run on the scene's clock.

## 7. Rendering and inspection

- **One renderer.** `render.js renderComposition(rc, doc)` draws the preview and every export, returning `{ overflow, missing }`. Editor overlays (selection, guides, safe zones, rulers, the 54 px grid) never reach a file.
- **Node, quick.** `wireframe(doc, format)` and `validateRemix` on candidate documents, as in `scripts/test-remix.mjs`, which lays out every recipe × kind × shape × family and checks validity and distinctness. Run it with `node scripts/test-remix.mjs`.
- **Browser, real pixels.** Start the dev server with `npx vite --port 5199 --strictPort`, then run:
  - `node scripts/e2e/remix-proof.mjs <scratch>`: three real projects through Remix, with a contact sheet at `<scratch>/remix-proof-sheet.png`. Use `ONLY=warning,forecast,replay` to limit it.
  - `node scripts/e2e/stats-templates.mjs <out> [filter] [shapes] [preset]`: statistics templates as PNG, full size and phone size.
  - `node scripts/e2e/render-parity.mjs <scratch> compare <refDir>`: existing templates unchanged. Required whenever shared drawing code changes.

  These use headless Chrome (`scripts/e2e/cdp.mjs`, `CHROME` env var). Reuse a profile between runs.
- **Looking.** Open the PNGs with the Read tool, at full size and at phone size. For videos, extract frames (ffmpeg is used by remix-proof) at the entrances, mid-scene and the final frame.

## 8. Where a design decision should land

| Decision | Lands in | Proven by |
|---|---|---|
| A new composition | a recipe in `recipes.js`, all four classes, with `purpose` and `group` | `test-remix.mjs` (valid in every shape, distinct wireframe) and a rendered contact sheet |
| A new look | a family in `styles.js` (tokens only) | contrast checks, renders over light and dark maps |
| A reusable piece | a preset (`presets.js`) or a component (`designs.js`) | library tile renders; binding checks |
| A template's own layout | its `*Parts` converter (`convert.js`) | closeness measurements and render parity |
| The radar Post look | the shared look setting (one look for Post maker and Studio) | the same frame in both |

Changing any of these is Studio engineering: follow `production-architecture`, keep tests green, and record the change in docs/studio-creative-engine-progress.md. Nothing is pushed or deployed without the owner's approval.
