# Studio creative experience: progress

Resume here. The plan is in docs/studio-creative-experience-plan.md and the report in docs/studio-creative-experience-report.md. Pushed up to a31b908; later commits are local until the owner approves a push.

| Milestone | State |
|---|---|
| 0 Baseline and discovery | Done December 5, 2026. Unit tests: 7 of 7 suites (232 tests) at d60eccb |
| 1 Design foundation | Done: `components/studio/ui.jsx` (Btn, ModeBar, EmptyState, Hint), "Edit full design" wording, mode bar, Export in the top bar |
| 2 Home and rapid workflows | Done: home screen, recipes, `?template=` and `?warning=` links, the radar popup link, quick bar, the "straight into the editor" setting |
| 3 Intro and learning | Done: hands-on intro (6 steps on real 2024 records), learning center (15 lessons, 26 shortcuts, search); the tour moved into Learn |
| 4 Editor | Partly done: the mode bar; statistics now say they're editable; one-time tips (see below) |
| 5 Gallery | Done: statistics (10 designs made by Studio), Studio-made samples (8), video examples (3, saved by Studio) |
| 6 Forecast and statistics | Statistics questions on home (8). Forecast steps: the existing ForecastGuide is kept as is |
| 7 Video | Done: a storyboard over the timeline (each scene's picture from the video, its number, length and name; click to go there), motion samples and Preview for entrances and exits, camera moves shown as start and end pictures with "Play the move" and a line on what each camera choice does, footage named as "footage scene" (full frame) or "footage in a box" (over the picture), and captions say at the top where they come from. Video gallery examples still not done (see below) |
| 8 Mobile | Done (Chrome emulation, 390 × 844): words instead of icons in the phone top and bottom bars; drawers open at half height with the design fitted whole above them, Taller/Shorter and drag on the top edge; a row of section jumps in Properties (`SectionJump` in ui.jsx); the bottom bar hides while typing; the typing bar sits under the canvas (4f007fb). Real devices not tested |
| 9 Polish and report | Done: words on the remaining new buttons (tool palettes keep icons, the owner's call), screenshots retaken, final full run 29/29 suites, report finished |

## How it fits together

- **`pages/Studio.jsx`:**
  - The default export is now a small wrapper. It shows `StudioHome` first, unless a link says where to go or `ws.studio.home.skip` is set. Then it mounts `StudioEditor` (the old `Studio`) with `initial` set to a recipe.
  - Recipes: `{ template, theme, format, year, state, from, to, warning, intro, open, studio, thumb, project }`.
    - In the editor, `applyRecipe(r)` applies one behind `beforeReplacing`. Unsaved work is asked about; an open project is saved and left as it is.
    - `recipeExtras(r)` handles the intro and opening the brand kits, designs or projects.
    - `pendingStats` carries a recipe's statistics settings into the first layout.
- **`components/studio/home/`:**
  - StudioHome: the home screen and the gallery (`Gallery` export).
  - StudioIntro.
  - LearnCenter.
  All are lazy.
- **`studio/gallery.js`:** the gallery list. The pictures come from `scripts/e2e/make-gallery.mjs`, which opens each recipe in Studio and saves the canvas, into `public/studio/gallery/`. Run it again when templates or themes change.
- **Radar:** `components/radar/RadarMap.jsx` `studioLink(w)` adds a "Make a graphic in Studio" link to the popup of a warning still in effect.
- **Tests:** `scripts/e2e/studio-home.mjs` (50 checks). `cdp.mjs` now skips the home screen unless a test passes `home: true`, so older suites run as before. `studio-tour.mjs` opens the tour from Learn. Suites that clicked "Customize layout" now click "Edit full design".
- **Stored settings (localStorage):**
  - `ws.studio.home.skip`
  - `ws.studio.intro.v1` (done or skip)
  - `ws.studio.hints` (one-time tips)
  The tour key is unchanged.

## Log

- December 5: baseline, inventory and plan. M1 to M3 and the gallery built (commit cbf5616). M4 so far: statistics editable note, style swatches, one-time tips, and the mode bar floating over the canvas (it moved the map while drawing; caught by forecast-m1 and fixed). The forecast tip moved to the panel (it pushed the map down; caught by forecast-m4). Final run: 26 browser suites and 7 unit suites green; see the report.
- Earlier entry: studio-home 29/29; studio-tour 29/29 after the change. Gallery pictures made: 12 (10 gallery, plus 2 intro-only looks).

- December 5 (after the push of ab8355a): M7 storyboard and motion previews. Storyboard pictures are drawn about 0.7 s after edits settle, in 33 to 88 ms (measured on 4 templates). studio-home 35/35; composition-b, e, f, inline-text, studio-audit and studio-qa all pass.

- December 5 (later): the owner reported the tip bar covering the headline while typing on a phone; fixed (4f007fb), checked by a new phone test. M7 finished: start and end camera views (drawn with the scene thumbnails, in the video's own shape), Play the move, camera help lines, footage wording (Scenes, Elements, Media), the caption source at the top of Captions. studio-home 40/40.

- December 5 (M8): phone editor. studio-home 46/46.

- December 5 (M9): polish and final full run, 29/29 suites.

- December 5 (after M9): gallery video examples (3), made by `scripts/e2e/make-gallery-video.mjs` with Studio's own Save video plus ffmpeg; recipes carry `data` settings (`applyDataSettings`, shared with project restore); "1 mile" wording. studio-home 49/49.

- December 5: My series as New edition (Projects and home), `studio/series.js` with 6 unit tests; studio-home 50/50.

- December 5: large (2×) images: pixel ratio in canvas.js, Size choice, `hires-export.mjs` (6 graphics). Found and fixed: a large satellite image saved with missing tiles. Full run: 29 of 30 suites, then composition-b ("the round handle rotates it", a timing check) passed on two reruns.

- December 5: groups as one thing (resize in proportion, turn, typed box; rules in `geometry.js` scaleMembers and turnMembers, editor `gsize`/`gturn`), Layers kept beside an element's settings, Keep proportions (`keepRatio`, `keepsRatio` in editor.js), typed text sizes (`Slider typed`). test-composition 94; `group-layers.mjs` 18.

- December 5: large (4K) videos: Video size choice, `makeVideo({ scale })` with the pixel ratio, H.264 level 5.1 and `bitrateFor` in record.js, scenes.js drawn at the ratio (cards, footage scenes, crossfades). `video-large.mjs` (needs ffmpeg on the machine; skips without it).

- December 5: Fix it and save (integrity.js problems carry `fix`; Studio `fixAndSave`, `lastSave`). The iPhone check is dropped (the owner has no iPhone).

## Not done (with reasons)

- **"Current conditions" pathway:** Studio has no current-observations template, so none is offered. It would be a new data feed (NWS observations); not added without a decision.
- **Speech transcription:** captions come from the script. Adding transcription would need a local model or a paid service; neither was added.
- **Series, further:** New edition is built (`studio/series.js`); a named series list or schedule isn't.
- **Real devices, Safari and Firefox:** not available in this environment. Phone checks are Chrome emulation only.
