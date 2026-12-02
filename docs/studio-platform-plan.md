# Studio platform overhaul: roadmap

Turning Studio from templates with decorations on top into a composition editor: every part of a graphic or video (maps, titles, legends, facts, credits, your own elements) is an object you can move, size, style and bind to data, while the weather data stays accurate and credited.

Started December 2, 2026, from commit `4e2e526` (after the technical audit, docs/studio-audit.md). Progress, the current state and how to resume: docs/studio-platform-progress.md. Earlier proposal this grows out of: docs/design-canvas-plan.md.

## Baseline (December 2, 2026)

- Unit tests: `test-studio` 11/11, `test-forecast` 37/37.
- Browser regression suite at `4e2e526`: 160 passed, 0 failed (December 1 run, same code); `studio-audit` 15/15.
- Performance: docs/studio-audit.md section 1 (the "after" column is this baseline).
- Render parity reference: `scripts/e2e/render-parity.mjs <scratch> capture <dir>` draws 48 frames (three videos from the site's own data at three moments, three custom forecasts with a fixed drawing, each in all four shapes, plain map). Two runs on the baseline matched pixel for pixel.
- A user-reported "can't add arrows or images" could not be reproduced (desktop and phone, live site); the likely cause is discoverability: Add is disabled with no reason while a piece loads, sits low in the right panel, and forecast layers move only with the Select tool. Milestone B addresses this.

## Confirmed limitations (from the review list)

| Limitation | Confirmed | Milestone |
|---|---|---|
| Studio.jsx does state, rendering, export, media and UI (3,800 lines) | Yes | B (workspace split), F |
| Your layers are decorations over template content | Yes (`layers.js`) | A model, B editor |
| Maps, titles, legends, facts aren't independent objects | Yes | C, D |
| `canvas.js` relies on module-level `MAP`, `H`, `S`, camera adjust, label flags | Yes | A (isolated map renderer, render context) |
| Video scenes are time-remapped template parts | Yes (`scenes.js`) | E |
| Graphic layouts fixed per shape | Yes (`graphicLayout`, `videoLayout`) | B, D (variants) |
| Fixed-width side panels | Yes (15.5rem / 23rem grid) | B |
| Long forecast titles can lose lines | To check in `forecast/render.js` header | C |
| Failed reference layer named only after saving | Yes (audit 3.6) | C (pre-export choice) |
| Saved projects reload current data | Yes, by design so far | C (live and pinned) |
| Missing saved warning shows another one | Yes (with a notice since the audit) | C (unavailable state, user picks) |
| Batch export changes the editor state | Yes (`runBatch`) | F (export from a snapshot) |
| Project list loads every full project | Yes | F (index apart from body) |
| Several map renderers multiply canvases and radar views | Yes | A (shared budgets start), F |
| Media cleanup across tabs | Yes (audit) | F |

## Milestones

Each ends with its own tests, the full regression suite, render parity, and a progress update. Nothing is pushed without approval.

| # | Milestone | Done when |
|---|---|---|
| A | **Foundations.** Versioned composition document (elements, groups, maps, bindings, assets, scenes, variants, integrity, export settings); command reducer with structural sharing; migrations from snapshot v1/v2; undo storing elements per element; render context; map renderer drawing into any rectangle with its own settings (no shared globals); composition renderer for native elements and map panels | Node tests for the model, migrations and undo; two and four independent map panels drawn correctly side by side; render parity 48/48 unchanged; regression suite green |
| B | **Workspace and object editing.** New shell (toolbar, library, canvas viewport with zoom, pan, fit, rulers, grid, safe zones; inspector; layer tree; collapsible panels; phone drawers); Studio state on the composition document (snapshot v3); select, multi-select, marquee, move, resize, rotate, group, lock, hide, order, align, distribute, snap, nudge, copy and paste, context menu; typography and shape styling; your old layers become elements | Browser tests per action, pointer and touch; old projects open looking the same |
| C | **Maps and data.** Map panels in the editor (camera mode, linked cameras, basemap, layers, products); forecasts as map panels with bound legends; data bindings (values, tables, charts) with loading, stale, failed and unavailable states; protected credits, designation and times checked on the final frame; live and pinned data; saved warnings never swapped; pre-export choice for failed references; wording checks on all text | Integrity tests (hide, cover, shrink, move off, transparent credits; missing references; wording); geospatial tests |
| D | **Templates and reuse.** Template catalog as editable composition presets (same look by default, parity tested); layout presets; layout variants per shape with anchoring; personal templates; reusable components; brand kits extended; asset library | Every template builds an editable composition; parity per template |
| E | **Video compositions.** Composition scenes (from a graphic or forecast, blank, duplicate, reorder), element animation (position, scale, rotation, opacity, entry and exit, keyframes), map camera animation; existing scenes, audio, captions, clips, radar loops kept | Video export tests; caption and audio timing unchanged |
| F | **Persistence, export, hardening.** Repositories (project, asset, template, brand kit, data snapshot); index apart from body; backups and validated import; quota handling; multi-tab media safety; export orchestration from an immutable snapshot (custom sizes, transparent PNG, JPEG, progress, cancel, result summary); shared byte budgets; benchmarks; visual QA set | Full regression, build with prerender, benchmarks against baseline, visual QA images reviewed |

## Decisions made without explicit guidance

- Positions are stored in canvas pixels of the composition's own size, with per-shape variants (overrides), not fractions: numeric inputs read naturally and custom sizes work. Old layers (fractions of the frame or map) are converted per shape at migration, so each shape keeps its look.
- No new rendering library: the Canvas 2D engine and `projection.js` stay; hit testing and transforms are written for the composition model.
- Existing templates render through a compatibility element until each is converted (D), proven by render parity.
- Video motion (E) is stored as offsets, sizes and rotation relative to an element's own box, not as absolute boxes, so one set of keyframes works in every shape (each shape keeps its own layout), and moving an element without keyframes still just moves it.
- "Your scenes" are items in the existing scene list (with template scenes, cards and clips), not a second timeline: transitions, reordering, captions and audio already follow that list, so narration and captions keep their timing by construction. Their elements stay in the one composition document (tagged with the scene), so the editor, undo, saving and integrity checks work on them unchanged.
- A scene "from a graphic" is made from your saved designs. Parts bound to another template's or a forecast's own data can't be redrawn inside a different video, so they're left out with a message rather than shown stale or empty.
