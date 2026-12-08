# Studio creative engine: plan (December 7, 2026)

Brief: the "Creative Engine Overhaul" (design diversity, Remix, full customization, a component library, style families, discovery in the editor). Addendum from the owner, the same day: **prove Remix end to end before scaling the library**. Resume point: docs/studio-creative-engine-progress.md. Report: docs/studio-creative-engine-report.md.

## 1. What already exists (reused, not rebuilt)

- **Compositions** (`src/studio/composition/`): every element is data with a box, a style and a binding (`source`, `bind`, `data`, `map`). Variants per shape (`variants[f].boxes`, `.views`, `.k`), so a shape has its own layout, not a scaled one.
- **Templates as parts**: forecast posts (`postParts`), briefings including Warning on radar (`briefingParts`) and custom forecasts (`forecastParts`) become bound elements on "Edit full design". Statistics templates (`stats/templates.js`) and Outbreak Replay (`outbreak/document.js`) are compositions from the start.
- **Looks**: six statistics design presets (`stats/themes.js`), five Outbreak Replay presets, Text style restyling (`restyle.js`), brand kits, `Apply my brand`.
- **Reuse**: designs and components (`designs.js`) with explicit compatibility (`designFits`), presets (`presets.js`), projects with copies and editions.
- **Checks**: required information (`integrity.js frameProblems`), the export checks, render parity.

## 2. Architecture (new: `src/studio/composition/remix/`)

Four layers, each changeable on its own:

| Layer | Where | Changes it | Never touches it |
|---|---|---|---|
| Weather data | bindings on elements (`source`, `bind`, `data`, `map.layers`, `map.view`, `replay`), the forecast document, `doc.replay` | data choices, pinning | Remix, styles, recipes |
| Composition | element boxes per shape (`box`, `variants[f].boxes`) | layout recipes | |
| Visual style | element `style` (fonts, colors, fills, radii, shadows), canvas background, decor elements | style families | data colors (`dataColor`, product colors, legends' swatches) |
| Branding | brand kit, `source.brand`, `brand:logo` | brand kit | Remix (when Branding is locked) |

- **Roles** (`roles.js`): every element of a composition gets a role from what it is and what it's bound to (title, subtitle, kicker, map, legend, facts, callout, chart, card, value, clock, counts, timeline, designation, validity, credit, brand, background, decor, user). Recipes place roles, never template-specific ids, so one recipe works for a warning post, a forecast and a replay.
- **Layout recipes** (`recipes.js`): declarative. Each names an archetype (hero map, split, editorial column, poster, rail, lower third, floating card, framed print, bands, bento grid, centered minimal...) and gives, per frame class (tall 9:16, portrait 4:5, square 1:1, wide 16:9), the regions each role goes in, as fractions of the frame, with how several pieces of one role share a region (stack, row, grid). Decor (scrims, rules, bars, frames) is declared too and tagged `decor: recipeId`, so the next remix replaces it and nothing else.
- **Style families** (`styles.js`): tokens (display and body fonts, weights, case, tracking, palette: background, surface, text, muted, accent; card treatment; map frame; background treatment). Ten families: broadcast, cinematic, editorial, minimalist, scientific, bold social, documentary, photographic, vintage, modern analytical. Applied selectively: whole piece, selection, typography only, palette only, background only, cards only.
- **Remix** (`remix.js`): `remix(doc, { level, intensity, locks, seed, selection, shapes })` -> a candidate document, deterministic for a seed (no randomness outside a seeded generator, no outside service). Levels: everything (recipe and style), layout (recipe, style kept), element (one selected piece's treatment). Intensities: refine (same recipe, its parameters), explore (another recipe, same family of archetypes), transform (any compatible recipe and style). Locks: branding, fonts, colors, media, text, maps, motion, and each element's own lock.
- **Validation** (`validate.js`): a candidate is offered only if every bound element is still there with the same binding, words, map view and layers, timing; locked elements and locked properties are unchanged; required information passes `frameProblems` in every shape; nothing is outside the frame; text regions don't overlap. A candidate that fails is dropped and the reason counted (tests assert none are dropped for the shipped recipes).
- **Video**: Outbreak Replay compositions remix like graphics, and keep every element's time window and every map's camera; motion recipes vary entrances and exits (not data timing). Template-drawn videos (Warnings right now, Top 3...) keep their template drawing; their variety comes from scene structure, pacing and overlays (later milestone).

## 3. Milestones

| # | Milestone | Done when |
|---|---|---|
| R0 | Baseline, content-type coverage matrix, element customization matrix | Unit baseline recorded; matrices in docs/studio-creative-engine-matrix.md |
| R1 | Remix engine (pure): roles, 12+ layout recipes, 10 style families, remix levels, intensities, locks, validation | Node tests: data preserved, locks kept, deterministic, every recipe valid in every shape on post, briefing, forecast, stats and replay fixtures |
| R2 | Remix in the editor: a Remix panel (level, intensity, locks), real previews drawn by Studio's renderer, compare with the original, use (one undo step), more like this, save as a new project; never overwrites the original | Browser test |
| R3 | **Proof (addendum)**: a warning post, an independent forecast and an Outbreak Replay through Remix, save as copy, reopen, export; three different compositions each from the same data. Original, locked edits, timestamps and map geometry intact; nothing carried over from another project; export matches preview. Radar to warning PNG timed separately (about 15 s, no Remix) | `scripts/e2e/remix-proof.mjs` passes; contact sheet inspected; failures fixed |
| R4 | Scale designs: at least 10 distinct starting compositions per graphics content type (from compatible recipes), previews generated | Contact sheets per type and shape inspected; counts honest |
| R5 | Customization: extensions found by the matrix (masks, borders, shadows, gradients, effects, number formats, easing) | Inspector controls, render, undo, serialization tested |
| R6 | Component library: 15 to 20 variants per category; borrowing with explicit binding checks | Tests: incompatible bindings refused or rebound, never silently inherited |
| R7 | Discovery in the editor: designs, styles, Remix, components and suggestions without leaving the project; gallery examples | Browser test |
| R8 | Video variants (scene structure, pacing, motion) | Exports checked |
| R9 | Full regression, render parity, performance, report | Report written from real results |

## 4. Rules kept throughout

- The original is never overwritten while exploring: previews are drawn from candidate documents; applying is one undo step; saving makes a new project.
- No external AI, no paid dependencies, no accounts or paywall work, no push or deploy without approval.
- Counts in the report are recipes that differ in composition (where the map, words and information go), not colors.
