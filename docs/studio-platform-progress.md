# Studio platform overhaul: progress

How to resume: read this, then docs/studio-platform-plan.md (milestones) and docs/studio-composition.md (architecture). Nothing here is pushed; the last pushed commit is `4e2e526`.

## Status

| Milestone | State |
|---|---|
| A. Foundations | Done December 2, 2026 (local commit, not pushed) |
| B. Workspace and object editing | Done December 2, 2026 (local commits) |
| C. Maps and data | Done December 2, 2026 (local commits); pinned map products added in F (snapshot store) |
| D. Templates and reuse | Done. Done: Customize layout for custom forecasts (parts measured 1.6 to 3.8% from the template). Done also: every shape laid out at once, your designs and components. Done also: forecast posts as parts (every shape, measured). Done also: briefings as parts (callouts on their places). Done also: media library, brand colors and "Apply my brand". Done also: Warning on radar as parts (one panel per radar scan, measured 1.8 to 4.1%). |
| E. Video compositions | Done December 2, 2026 (local commit): motion (entrances, exits, keyframes, camera moves), editing at a moment, your scenes in the scene list (blank, from a design, copy, remove). Scenes from a custom forecast are not offered (they need the forecast data in a video). |
| F. Persistence, export, hardening | Done December 2, 2026 (local commit): project index apart from bodies, storage-full messages and usage, backups and checked restore, files safe across tabs, kept (pinned) map products, JPEG and transparent PNG, batches locked, cancellable and summarized, video saving cancellable. Not done: high-resolution and custom-size exports, off-screen batch exports (reasons in docs/studio-composition.md). |

## Milestone A: what exists

- `src/studio/composition/document.js`: the versioned document, element factories, size limits, validation, per-shape boxes.
- `src/studio/composition/commands.js`: the command reducer with structural sharing and protected elements.
- `src/studio/composition/geometry.js`: rotation-aware hit testing, bounds, marquee, align, distribute, snap, resize, rotate.
- `src/studio/composition/migrate.js`: snapshot v1/v2 to v3 (not yet used by Studio, which still saves v2).
- `src/studio/composition/render.js`: render context, composition renderer, isolated map panels with a memory budget, text layout that never drops text.
- `src/studio/canvas.js`: `createMapRenderer(..., panel)` draws into any rectangle with its own settings; caches follow the area's size; `dispose()`. Templates unchanged (parity 48/48).
- `src/studio/undoHistory.js`: compositions stored per element; 160 MB hard ceiling for exceptionally large documents.
- `src/studio/projects.js`: imports `./db.js` with its extension (so Node tests can load it).


## Tests run (Milestone A)

- `node scripts/test-composition.mjs`: 43/43 (30 for A, 13 for B's editor engine). `node scripts/test-studio.mjs`: 11/11. `node scripts/test-forecast.mjs`: 37/37.
- `node scripts/e2e/composition-a.mjs`: 20/20.
- Render parity against the baseline: 48/48 identical, after A and after B's Studio integration.
- Full regression after B's Studio integration (forecast-m1 to m6, seo, studio-audit, composition-a, parity): 241 passed, 2 failed, both then fixed and rerun green: forecast-m2's test helper added layers measured in the wrong shape (fixed in Studio's test shim); forecast-m4's sample point landed on a white city label with today's rain areas (the test now picks a point off labels; on a clear point the reference shows in the preview and is left out of the export, as intended). forecast-m2 21/21, forecast-m4 20/20, studio-audit 15/15 after the fixes.
- `node scripts/e2e/composition-b.mjs`: 21/21, including old layers against their elements in all four shapes: 0.000% of pixels differ.

## Milestone B so far

- `src/studio/composition/editor.js`: the editor engine (no DOM): click, Shift-click, Ctrl-click into groups, marquee, move with snapping (Alt: off), eight rotated resize handles (pictures keep proportions unless Shift), rotate handle (15° steps unless Shift), line ends, cancel, nudge (Shift: 10 px), duplicate, copy, cut, paste, group, ungroup, order, lock, hide, align, distribute, typed boxes; a drag is one undo step; in a shape other than the composition's own, changes are saved as that shape's boxes. `overlay()` gives what the workspace draws over the canvas (never exported).
- `document.js boxIn`: an element without its own box in a shape is placed at the same relative spot, scaled evenly (`mapBox`); templates fill the shape.
- Studio: your layers are now elements of a composition document (`cdoc`); snapshot v3; old projects migrate on open (autosave then stores v3); drawn through `renderComposition` in the preview, PNG and video; the composition editor gets the pointer and keys; the "Your elements" panel has the Add bar (says why adding is unavailable), layer list and inspector (`src/components/studio/composition`). Sizes in styles follow each shape's width, and older layers' text keeps its old behavior (`legacyText`), so old projects look identical.
- Media cleanup keeps assets used by saved compositions.

- Workspace: canvas viewport (fit, zoom, 100%, Ctrl+wheel, Space-drag, rulers, grid), resizable and collapsible panels, the library (templates, element presets with drawn previews, media), the element menu, phone drawers. `composition-b.mjs` 31/31; full regression 243 passed, 0 failed; parity 48/48.

## Milestone C so far

See docs/studio-composition.md, "Maps and data in Studio". Tests: `test-composition.mjs` 58/58; `composition-c.mjs` all passing; full regression (forecast-m1 to m6, seo, studio-audit, composition-a, b, c, parity) 297 passed, 0 failed; parity 48/48.

## Next step

Milestone D: templates as editable compositions (each template's header, map, legend, facts and credit as elements, same look by default, parity per template), layout presets, layout variants per shape with anchoring, personal templates, reusable components, brand kits extended, asset library.

## Earlier plan notes (Milestone C)

Remaining in Milestone C: wording checks on all your text; data-bound values and tables; live and pinned data. The original order: (1) integrity fixes: a saved warning that's no longer available shows as unavailable with a user choice (no silent first-in-list); a pre-export choice for failed reference layers (retry, cancel, leave out); long forecast titles keep every line; (2) map panels as elements in Studio (Maps in the library; region, basemap, labels, roads, product layers from `forecast/references.js`, opacity; a camera mode to move the geography; linked cameras), with a shared, budgeted data loader and a protected credit bound to each panel; (3) checks on the final frame for protected information (inside the canvas, readable size, opacity, contrast); (4) wording checks on all your text; (5) data bindings (values, tables), live and pinned data.

## Outstanding issues

- High-resolution export: a map panel's cached canvases are sized in composition pixels, so drawing at 2x would scale them up. Size them in output pixels (Milestone F, export scale).
- Linked cameras are in the document (`map.link`, `maps`) but not yet used (Milestone C).
- "Can't add arrows or images" report (December 2): not reproducible; discoverability to fix in Milestone B.

## Milestone F: final checks (December 2, 2026)

- Full regression (forecast-m1 to m6, seo, studio-audit, composition-a to f): 457 passed, 0 failed. Unit tests: test-composition 76/76, test-studio 11/11, test-forecast 37/37. Render parity against the baseline: 48/48 identical (largest difference 0.000% of pixels).
- Production build with prerender (`npm run build`): succeeded, 37 URLs in the sitemap. Studio's code: 585 KB (196 KB compressed), from 402 KB (136 KB) at the audit: the composition editor, motion, scenes, storage and backups.
- Benchmarks (`scripts/e2e/audit-bench.mjs all`, same computer as the audit; audit "after" values in brackets): undo held 2.32 MB after 40 heavy edits (2.3); heap growth 3.5 MB (3.4); undo to painted frame 94 ms median, 153 worst (113, 174); dragging a point 63 ms (67); a Studio update with the heavy forecast 4.7 ms median, 7.5 p95 (4.1, 4.4): slightly slower, well under a frame; video playback 59 frames a second, 4.2 ms per update (59, 3.2); decoded sound 66 MB (66); clip players kept 0 (0).
- Visual QA set: `node scripts/e2e/visual-qa.mjs <test images dir> <parity dir> --out <dir>` lays every image the tests keep on labeled contact sheets (templates beside their parts in every shape, map panels, forecasts, warnings on radar, a transparent PNG on a checkerboard, video frames). Reviewed by eye: the parts match their templates; the one visible difference is the known one (a converted callout keeps the same spot on the map in every shape, where the template picks a free corner per shape).
