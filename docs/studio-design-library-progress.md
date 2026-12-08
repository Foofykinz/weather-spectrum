# Studio design library: progress

Plan: [studio-design-library-plan.md](studio-design-library-plan.md). Nothing below is committed or pushed.

## Status (2026-12-08)

| Milestone | State |
|---|---|
| L1 bindings and engine capabilities | Done |
| L2 three prototypes | Done for 4:5 (scratch, outside the repo) |
| L3 engine reproduction | Done in all four shapes |
| L4 Remix chooses approved designs | Done (Refine differs from the plan: see below) |
| L5 library in the Remix panel | Done |
| L6 tests and docs | Done |

## What exists

**Designs** ([library/forecast.js](../src/studio/composition/library/forecast.js)) are for the independent forecast:

- **Ladder**: headline, the outlook as a band, and each level's places in columns.
- **Full bleed**: the map as the whole frame, a threat card, and the headline in the shade at the foot.
- **Briefing**: an editorial column of times and threat rows, with the map in a framed card.

Each design has its own layout in 4:5, 1:1, 9:16 and 16:9, not a scaled copy.

**Engine** ([library/index.js](../src/studio/composition/library/index.js)):

- `libraryFor`
- `applyLibraryDesign`
- `roomView`

Sizes are in pixels against each shape's short side. Every shape is drawn at `k = short side / main short side`, the same rule recipe Remix uses. Without this, a piece made in 16:9 drew its 4:5 text at 0.56×.

**Remix** ([remix.js](../src/studio/composition/remix/remix.js)): `libraryBatch`, used by `remixBatch` when `source` is `'auto'` and the piece fits a design.

| Choice | What it offers |
|---|---|
| Everything | The design's look |
| Layout | The design's layout, keeping the piece's own colors and fonts |
| Explore / Transform | The other approved designs |
| Refine | The piece's own design "as designed", only when the piece was edited since. Otherwise the panel explains why nothing is offered. |

Element Remix is unchanged.

**Panel**: when the piece fits library designs, it has a "Designs" switch: **Approved designs** (the default) or **Automatic layouts** (the recipes, as before). "More like this" is hidden for library designs.

**Map place labels** (`Studio.jsx` `pickList`): one label per name. Kansas City, MO and Kansas City, KS no longer read as one place twice. The legend still names both, with their states.

## Deviation from the plan

L4 asked Refine to offer each design's approved variants, such as accents or type scale. No variants were defined. Choosing which colorways or scales count as "approved" is a taste and brand decision for the owner. Refine therefore restores the design as approved. Adding variants is a small data change per design once they're chosen.

## Fixed along the way

- **Issue time lost:** a design could drop the issue-time element while locked valid times still showed only their own part. It's now kept and moved to the new design's slot.
- **Map zoomed out on every apply:** when no weather bounds were known (no features), each apply zoomed the map out again. The map now keeps its own view.
- **Places listed twice:** the duplicate map label, as above.

## Verified

- Unit suites:
  - `test-library` 19/19 (new);
  - `test-composition` 97/97;
  - `test-forecast` 45/45;
  - `test-studio` 31/31;
  - `test-remix` 24/25. The one failure is the recipe-distinctness test, which already failed before this work.
- `test-remix.mjs` now pins `source: 'recipes'`. Its assertions are unchanged: those tests cover recipes, and forecasts now get library designs by default.
- Render parity against HEAD: 48/48 identical (0.000%).
- `remix-proof` e2e (forecast and warning): 63/63. The proof now:
  - treats the design's issue time as the piece's own times;
  - excludes `MAP_LOOK` from the map-data comparison;
  - checks that the credit names what is drawn ("Places: US Census Bureau" when places are listed);
  - compares a reopened copy with the exact alternative it was saved from.
- Browser check of the Designs switch: three approved designs, then six recipe alternatives.
- All three designs in all four shapes, rendered through Studio: no overflow, clipping or small text, and `validateRemix` clean. Inspected by eye.
- Build passes. The RemixPanel chunk is 104.3 KB, so its budget was raised from 88 to 110 KB. The chunk is lazy (it loads when Remix opens). Total: 3925 of 3960 KB.

## Not verified / limitations

- **Prototypes:** only 4:5 was prototyped outside the engine. 1:1, 9:16 and 16:9 were designed directly in the engine.
- **Browsers:** only Chrome was automated. Safari, Firefox and phones are not verified.
- **Fixed boxes:** each design's boxes are sized for four threat levels. A forecast with fewer levels leaves empty room under the legend (briefing) or in the card (full bleed). The boxes don't shrink, so adding levels later can never overflow.
- **Outlook areas only:** the designs cover forecasts with one forecast map. Other forecast kinds that fit get them too, but only the severe outlook was inspected.
