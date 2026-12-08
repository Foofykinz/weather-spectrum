# Studio design library: design first, then the engine

Owner's brief (2026-12-08), after the prototype-versus-engine experiment ([studio-art-direction.md](studio-art-direction.md) §7):

- Adopt a design-first workflow for templates. Design a polished prototype free of the layout recipes, then reproduce it with the editable composition engine.
- Resolve the experiment's discrepancies: map labeling, threat colors, typography and information hierarchy.
- Replace hard-coded weather information with accurate dynamic bindings.
- Validate every supported shape.
- Build three genuinely distinct, polished designs this way, as the foundation of a curated inspiration library.
- Remix selects from approved compatible compositions instead of rearranging generic elements.
- Preserve full customization, scientific integrity and existing functionality. Quality over quantity. No push, no deploy.

## Scope decisions (mine, stated so they can be corrected)

- **What the three designs are for:** the independent forecast (severe outlook first). That is where the experiment's discrepancies live: places in each area, the legend, the times, map labels and area colors. The designs are written against roles, not a template's element ids, so they apply to every forecast kind (severe, probability, snow, rain…). Other piece kinds (warnings, statistics, replays) get library entries later, by the same workflow.
- **Remix for pieces with no library design:** it keeps the recipe engine, labeled as such. Removing Remix from warnings, statistics and replays would take away working functionality (the production-architecture rules forbid that). The owner can retire it later.
- **Shapes:** 4:5 (1080×1350), 1:1 (1080×1080), 9:16 (1080×1920) and 16:9 (1920×1080). Each design gets its own layout in each shape, not a scaled copy.

## Milestones

### L1: bindings and engine capabilities (the discrepancies)

Every new option defaults to today's behaviour. Render parity for existing pieces must stay identical.

1. **Places in each area (bound).** A pure function lists, for each category, the places whose center lies inside an area of that category and in no higher one, ranked by population.
   - Places come from `public/data/cities.json`: US Census 2025 Gazetteer and population estimates, ranked by Natural Earth metro areas.
   - This is the same "center falls inside" rule [outlook.js](../src/studio/outlook.js) already uses for SPC risks.
   - It is labeled for what it is (places inside the drawn areas), and the credit names the Census as the source of the places whenever they are shown.
2. **Legend element options.** These are set on the element, so the forecast itself is unchanged:
   - `layout: 'columns'`: equal columns, one per category, with an optional graded bar on top and the places listed under each category;
   - `order: 'desc'` (most severe first);
   - `heading`: its own words, or none;
   - `swatch: 'bar'`;
   - `places: n`.
   - Sizes are in pixels of the composition.
3. **Times split.** Validity `style.part: 'both' | 'valid' | 'issued'`.
   - Integrity: a piece that shows one part must show the other. Save is blocked otherwise, with a one-tap fix that adds the missing part.
4. **Map labels that follow the forecast.** Map option `places: 'forecast'`:
   - the places in each area are labeled first, ranked most severe first;
   - then the largest other places, for bearings;
   - placement is greedy and collision-checked (right of the dot, else left), and also clear of words, shades and the forecast's own marks;
   - two tiers (key and context);
   - font and size are the map element's own.
5. **Area colors.** The area fill opacity is a design property of the map (`map.areaOpacity`). The forecast legend's swatches read the same value, so the legend always matches the map.
6. **Arrow and line labels.** The map element styles them: font, fill and outline.

### L2: three prototypes (design first, no engine)

- Professional reference research (the weather-art-direction skill), then at least three structurally distinct wireframes. Distinctness is checked with `wireframes.mjs`.
- Prototypes are drawn on a plain canvas in 4:5, then critiqued against the rubric and refined.
- Then the other three shapes are prototyped.

### L3: reproduce in the engine as library entries

- `src/studio/composition/library/`: each entry gives per-shape role regions, styles and decor. The decor is abstract only: shades, rules and frames.
- `applyLibraryDesign(doc, entry, { locks, extents })` places the piece's own elements by role. Bound elements stay bound; your own elements stay where they are.
- Validated in every shape:
  - Studio's render report (overflow, clipping, missing data);
  - `frameProblems`;
  - the Remix quality gate;
  - a pixel comparison with the prototype, with every remaining discrepancy recorded.

### L4: Remix chooses from approved designs

(Built 2026-12-08. Refine restores the design as approved; variants await the owner's choice. See the progress doc.)

- For a piece that has compatible library entries:
  - Refine offers the current entry's approved variants, such as accent or type-scale options the entry defines;
  - Explore and Transform offer the other entries.
- Every candidate goes through `validateRemix` and the gate.
- Locks are honored.
- Save as copy, undo and compare are unchanged.
- Pieces without library entries keep recipe Remix.

### L5: the inspiration library in Studio

The entries are listed where designs are chosen today (the Remix panel). Each carries a name, a description and a preview drawn from your own forecast.

### L6: tests and docs

- Unit tests:
  - places by area (nesting, the highest category wins, ties, no cities);
  - legend options;
  - the times-split integrity check;
  - every library entry applied in all four shapes (roles placed, bindings kept, inside the frame, locks);
  - curated Remix selection.
- Browser checks:
  - render parity (existing pieces identical);
  - the remix proof;
  - a library proof that renders every entry in every shape and checks it.
- Bundle budget.
- Progress is tracked in [studio-design-library-progress.md](studio-design-library-progress.md).

## Risks

- **Places by area are a derived value.** They're only as good as the areas drawn and the place list (incorporated places of 10,000 or more people). They're stated as "places inside the areas" and never as impacts.
- **Map labels from the forecast change what a map shows.** That happens only when a design or the owner turns the option on; existing maps are unchanged.
- **Splitting the times creates a two-element requirement.** The integrity check covers it, and deleting one part is refused like any protected element.
