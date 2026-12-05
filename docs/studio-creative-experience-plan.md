# Studio creative experience: plan

How to resume: read this file, then docs/studio-creative-experience-progress.md (what's done, what's next), then docs/studio-composition.md (architecture). The full brief is the owner's "Complete creative experience and product overhaul" prompt of December 5, 2026. Its 32 sections are summarized in section 6 below, so no requirement is lost.

Rules that apply throughout:
- No push and no deploy without the owner's approval.
- No paid services, no new dependencies with a cost, no paywall.
- Source credits stay optional.
- Existing features are kept. Weather data, times and forecast meanings are never changed silently.

## 1. Baseline (Milestone 0, December 5, 2026, commit d60eccb)

- Unit suites (`node scripts/test-all.mjs`): 7 of 7 passed. test-stats 50, test-composition 88, test-studio 16, test-forecast 40, test-radar 19, test-entitlements 9, worker 10.
- Browser suites (scripts/e2e) need a dev server. They run per milestone where the change touches their area (see [[targeted-tests]]: affected suites only, unless the change is big).

## 2. What already exists (inventory)

**Studio.jsx (6,389 lines)** is one component that holds all three studios (Video, Graphics, Custom forecasts). Its parts:
- **Top bar:** studio tabs, project name, save state, Undo, Redo, Tour, Projects, Save project.
- **Left library** (`workspace/Library.jsx`): tabs for Templates, Elements (drawn previews, search, Yours = designs and components) and Media. It can be resized and collapsed. On phones it opens as a drawer.
- **Center:** the forecast guide and toolbar (forecasts only), the viewport bar (fit, zoom, 100%, rulers, grid) and the canvas. For videos: Play, Safe zone, Captions, the timeline, the scrubber and the current caption line.
- **Right properties panel:** template name and format, "Customize layout" (forecasts, posts and briefings), shape pickers, then sections:
  - Data
  - Forecast, Shapes, Categories, Templates, Legend, Reference layers
  - Words
  - Script
  - Scenes
  - Audio
  - Captions
  - Map
  - Your elements
  - Text style
  - Brand kit

  The export block is at the bottom. When something is selected, the panel shows only that element's inspector (`composition/Inspector.jsx`).
- **Phones:** a bottom bar with Library, Properties (or Edit element) and Export. Each opens a drawer.
- **Composition engine** (`src/studio/composition/*`):
  - Elements, groups, selection, marquee, snapping, rotation and resize handles.
  - Lock, hide, order, align, distribute, copy and paste.
  - Motion: entrances, exits, keyframes and camera moves.
  - Map panels with their own camera, layers, links and pinned products.
  - Designs (whole layouts), components, media library, brand application.
  - Typed per-shape boxes (each shape keeps its own layout).
- **Statistics:** stats/templates.js has 10 templates (sStrongest, sHail, sMonths, sYoy, sStates, sAnnual, sIntensity, sState, sEvent and sBlank, a blank canvas with a header). There are six design styles (THEMES): broadcast plus five others. Every part is already an element, so these are the most editable starting points.
- **Forecasts:** 13 templates. Drawing tools (areas, lines, fronts, symbols, labels, circles, arrows), categories, legend, times with DST rules, reference layers, GeoJSON, your own forecast templates, and "Start the next forecast".
- **Video:** 12 templates. Scenes (blank, from a design, copy, remove), timeline, captions from the script (not speech recognition), music and voice (recorded or uploaded), clips, thumbnail mode, MP4 with stated fallbacks.
- **Projects:** IndexedDB projects with revisions and cross-tab conflict copies. Untitled work is never autosaved; a saved project autosaves your own changes. The New and Open guard, backups and restore, storage usage.
- **Tour:** `StudioTour.jsx` runs once after 900 ms (`ws.studio.tour.v1`). It's a tooltip tour.
- **Entry links:** `/studio?forecast=<id>`; the weather graphics page links to `/studio`.
- **No Radar-to-Studio handoff exists.** The radar page's own post maker is separate. The brief assumes one; it is built here (M2).

## 3. Findings (UX)

1. Studio opens straight into the last template's editor, with a tooltip tour. Nothing shows the range of what can be made.
2. "Customize layout" is the only sign that a graphic can be redesigned. It shows for forecasts, posts and briefings, not for statistics, which are always editable but never say so.
3. Editing modes (moving a map's view, typing on the canvas, forecast drawing tools) show only through the cursor and a button state. There's no persistent "you are in X mode, here's how to leave".
4. There is no landing page, no gallery, no learning center, no blank-canvas entry point (sBlank exists but sits under Statistics), and no way to skip straight to an editor because the editor is the only screen.
5. Buttons are mostly one `chip()` style, so primary and secondary actions look the same. Export lives at the bottom of the right panel.

## 4. Architecture decisions

- **New screens are separate components** in `src/components/studio/home/` (StudioHome, Gallery, Learn, Intro). They're lazily loaded so the editor's bundle doesn't grow. Studio.jsx only wires them up through small callbacks: pick a template, open a project, apply a recipe.
- **One way to start something:** a "recipe" `{ template, theme?, format?, params? }` applied through Studio's existing `pick` and stats functions, behind `beforeReplacing`, so unsaved work is never lost. Gallery items, intro samples, home pathways and URL links all go through it.
- **Isolation:** the intro and gallery start untitled work. Untitled work is never autosaved, so nothing is written to projects unless the user presses Save. The intro puts back the user's remembered text style afterwards.
- **Previews:** statistics pictures are drawn live with the real renderer (`renderComposition` and the stats resources) at thumbnail size, only when visible. Other gallery pictures are the existing Studio-made sample images in `public/examples/studio`, labeled with what they show. Nothing is drawn from outside Studio.
- **URL contract:** `/studio?template=<id>` opens that template. `/studio?warning=<VTEC key>` opens Warning on radar (graphic) with that live warning. If it has ended, the existing "isn't available any more" message is shown and nothing is put in its place. `/studio?forecast=` is unchanged. Any of these skips the home screen.

## 5. Design foundation

- **Tokens:** the existing slate-950 surfaces, slate-800 borders, sky-400 accent, and the brand orange and yellow of the Hail Spectrum reference for the main call to action on the home screen.
- **Components** (`src/components/studio/ui.jsx`):
  - `Btn` (primary, secondary, quiet, danger, with sizes)
  - `ModeBar` (the active editing mode, with Done)
  - `EmptyState`
  - `Hint` (a dismissible, once-only tip)
- **Button order:** one primary action per area (Export or Save in the editor, the main action of a card). Secondary actions are outlined; tertiary ones are text buttons.

## 6. The brief, by milestone (acceptance criteria)

| M | Scope | Accept when |
|---|---|---|
| 0 | Baseline, inventory, plan | This file and the progress file exist; baseline recorded |
| 1 | Design foundation; "Edit full design" wording; mode bar; customization made visible (statistics say they're editable); Export in the top bar; a Home button | One primary action per area; every mode shows its name and a way out; unit and affected browser suites pass |
| 2 | Home screen ("What will you create today?"): pathways (breaking weather, official forecasts and your own forecasts, history, statistics questions, video, creator tools, start blank), recent projects, designs and brands, "open straight into the editor" option; `?template=` and `?warning=`; the radar popup's "Make a graphic"; quick-start bar | Direct links and the radar link never show home; a warning from radar opens ready to export in 2 or fewer clicks |
| 3 | Hands-on intro (6 steps on a real statistics sample: styles, move or resize, add, demo brand, done); learning center (lessons, searchable shortcuts); one-time contextual hints | Skippable, replayable, keyboard and touch; no project written unless saved; style restored |
| 4 | Editor: mode clarity, inspector grouping, empty states, discoverability of existing tools | Existing tests pass |
| 5 | Inspiration gallery: real editable examples (statistics styles, drawn live; Studio-made samples), how each was made, open as a copy | Opening one never changes a project; preview loads lazily |
| 6 | Forecast steps and statistics questions | Science rules unchanged (test-forecast, test-stats pass) |
| 7 | Video: storyboard and motion discoverability | Video suites pass |
| 8 | Mobile: home and intro touch-first; bottom bar | Checked in phone emulation (not real devices: stated) |
| 9 | Polish, regression, report | docs/studio-creative-experience-report.md |

Requirements carried from the brief that aren't scheduled above go in the progress file's "Not done" list with a reason. Examples: high-resolution export (a rendering change, documented in studio-composition.md), speech transcription (would need a local model; not added), real-device and Safari testing (not available in this environment).
