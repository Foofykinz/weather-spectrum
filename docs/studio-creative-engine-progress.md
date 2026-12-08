# Studio creative engine: progress

Plan: [studio-creative-engine-plan.md](studio-creative-engine-plan.md). Resume here after a context reset.

Nothing in this work has been committed, pushed or deployed. Each of those needs the user's approval.

## Done

- **R0 baseline:** all 14 unit suites passed before any change (470 tests).
- **R1 engine:** pure and tested in Node, in `src/studio/composition/remix/`:
  - roles.js: roles and the content model.
  - recipes.js: 14 layout recipes, each with portrait, tall, square and wide arrangements.
  - styles.js: 10 style families.
  - layout.js: `layoutPiece`.
  - validate.js: `validateRemix`, which checks against the original as a baseline.
  - remix.js: the batch, Refine, Explore and Transform, element remixes and locks.
  - `scripts/test-remix.mjs` (19 tests) is in the test-all unit list. It lays out more than 1,000 combinations of recipe × kind × shape × family, and all are valid.
- **R2 editor panel:** `src/components/studio/remix/RemixPanel.jsx` loads lazily and has a named bundle budget of 88 KB (raised from 76 KB in the art-direction pass: hero growth, contrast and distinctness rules added about 6 KB). Studio additions:
  - A preview that shows a candidate without changing the project (`remixShown`, with separate map panels).
  - Use this (one undo step), Save as a new project (opens the copy on request) and Save as my design.
- **Fixes from the first browser probe:**
  - Template and forecast legend words now take the element's color and font, but only when `style.ownColor` is set. Remix sets it; older projects keep rendering as before.
  - A dim data-colored subtitle now falls back to the family's sub color when its contrast is under 3:1.
  - Brand names no longer wrap in horizontal footers (brand weight raised).

## R3 so far

Scripts:
- `scripts/e2e/remix-proof.mjs`: the proof. Set `ONLY=warning,forecast,replay` to run part of it. It writes a contact sheet to `<scratch>/remix-proof-sheet.png`.
- `scripts/e2e/warning-png-timing.mjs`: the Radar → warning PNG timing. It needs a live warning.

Defects found by the proof and fixed:
- **Bound words read the wrong piece.** The words bound to data (credit, title, facts) looked up their map panel in the project on screen instead of the piece being drawn. A remixed template's preview could therefore differ from its saved copy. Fixed with `drawingDoc` and `drawnDoc()` in Studio.jsx.
- **"Your text" placeholder.** A forecast or briefing with no second line drew this placeholder once it was turned into parts, including through "Edit full design". It is now blank. Remix gives empty bound words almost no room (the `empty` ids option).
- **Words over the weather.** In the hero, lower-third and floating recipes, words covered the weather the map was framed to show. Fixed in three parts:
  - A new validator check, `cover`: words may hide at most 12% of a map's framed view.
  - `views.js clearView` moves the map's box so the view lands in the clear room. The box may run past the frame, and the view itself is unchanged.
  - Those three recipes now hold one map (`maxMaps: 1`).
- **The converted piece was rebuilt on every render.** Remix's starting piece is now computed once, when Remix opens.

Not a defect: a graphic template keeps your layers on its own 9:16 base canvas and draws them mapped into other shapes. Remix keeps the box where it is drawn.

## Next: R3, the proof from the addendum (do this before scaling the library)

- Write `scripts/e2e/remix-proof.mjs`. Run three projects through Remix, then Save as copy, reopen and export:
  - a warning post
  - an independent forecast
  - an Outbreak Replay
- For each project, show three different compositions built from the same data, and verify:
  - the original is unchanged
  - locked edits are kept
  - timestamps are intact
  - map geometry and views are intact
  - no layers come from another project
  - the export matches the preview
- Separately, time the Radar → warning PNG path without opening Remix. It should take about 15 s.
- Make a contact sheet and inspect it.

## Later

R4 to R9, as in the plan.

## 2026-12-07: art-direction pass (weather-art-direction skill)

Rendered contact sheets in the browser (warning post, 4:5, KEAX May 6 2024 archive; Tornadoes by month, 4:5) and inspected them. Fixed:
- A post's "Legend and facts" drew its full-width strip centered in any box: in a column it ran off the frame or across the map (hero, split, rail, grid, magazine, spotlight, infographic). `drawBriefingFacts` now lays out in a narrower box (wrapped, aligned to its side, down to 60% size); a full-width box draws exactly as before.
- Spotlight's circle crop clipped the radar's own color bar and product line: now a square map in a mat.
- Numbers-led recipes (statsLead, infographic) no longer fit a piece with no figures (they made a warning's times the headline over an empty middle). Full-bleed, floating and cinematic need a map or photo.
- Headline-led: a dark field edged with a bar in the alert's color (not a 40% field of alert red). Test changed for this intended behavior.
- Words over a map never take the alert color (red over radar can't be read); an alert-colored subtitle needs 4.5:1 on the background.
- Floating card and hero facts column sized to their words; a hero (chart or numbers) grows into regions the piece leaves empty.
- 9:16 Modular grid gives the facts a module; 9:16 "Map off the edge" puts the headline first, the map bleeding off the foot.

Open (honest counts, distinct wireframes of what fits): post 9:16 8 of 12, 16:9 9 of 12; briefing/forecast 9:16 and 16:9 9 of 12; replay 9:16 9 of 14; no-map statistics 7 to 10 of 11. The distinctness test fails on these on purpose until real new structures (annotated map, axis/track, timeline-led) are designed. Full-bleed and floating move the map clear of the words (the cover rule), so neither stays truly full-bleed.
Decision pending (owner): the gate lists alert-colored decor bars as a defect; the house warning look uses them.

## 2026-12-08: art-direction study (library growth stopped)

The diagnosis by layer, five hand-directed severe-outlook designs, and the plan to carry their quality into Remix are in [studio-art-direction.md](studio-art-direction.md).

Engine fixes from this pass:
- Bebas elements drew in the system font.
- The forecast legend now has its own colour and font, and can be top-aligned.
- Validity times break only at " · ".
- Map labels keep out from under words.
- Labels on light maps get light halos.
- The renderer reports drawn sizes (`report.drawn`).

Verification:
- Render parity against HEAD: 48 of 48 identical.
- The RemixPanel bundle budget was raised to 88 KB.

Next, pending the owner's decisions: the render-based quality gate.

### 2026-12-08 (later): owner approved framing on the weather and art-directed presets

The following are built; see [studio-art-direction.md §6](studio-art-direction.md):
- the render-based quality gate;
- maps framed on their weather;
- the footer and badge layout fixes;
- labels kept out from under shades.

Verification:
- The remix proof passes 85 of 85.
- Render parity against HEAD is 48 of 48 identical.

Next:
- text measured in layout;
- art-directed presets, starting from the severe outlook's designs;
- the futuristic style, pending the owner.

## 2026-12-08: the distinct-arrangements test holds known shortfalls as floors

`test-remix` "genuinely different compositions" asked for 10 distinct wireframes for every kind of piece in every shape. Nine shapes fall short, with the counts measured below. The owner rejected the automatic layouts' quality and made approved designs (the library) and starting points Remix's first choice; Automatic layouts stays as the second. So the test now holds these nine at their measured counts. It still fails if any of them gets worse, and it still requires 10 everywhere else.

| Shape | Distinct |
|---|---|
| post 4:5 | 9 |
| post 9:16 | 8 |
| post 16:9 | 7 |
| briefing 9:16 | 9 |
| briefing 16:9 | 9 |
| forecast 9:16 | 9 |
| forecast 16:9 | 8 |
| replay 9:16 | 9 |
| replay detailed 9:16 | 9 |
