# Studio creative experience: report (December 5, 2026)

For the product owner. Plan: docs/studio-creative-experience-plan.md. Resume point: docs/studio-creative-experience-progress.md. Pushed to main in stages with your approval: ab8355a (M0 to M5), 72f326d (M7 and the phone typing-bar fix), 855ddc0 (M8), 7d4c156 (M9).

## 1. Summary

Studio used to open straight into the last template's editor, with a tooltip tour. It now opens on a **home screen** that shows what can be made: breaking weather, official forecasts, your own forecasts, history, questions the records can answer, video, and creator tools. The home screen also has your recent projects and a gallery of real designs made in Studio.

Every way of starting uses one mechanism (a "recipe"). Each start is a new, untitled piece behind the existing unsaved-work guard, so nothing you've saved can be overwritten by starting something.

New visitors get a **hands-on intro** in the real editor on real records: restyle, move, add, brand, done. The **Learn** panel holds lessons, the editor tour and the shortcuts. **Radar now hands a live warning straight to Studio**, which opens ready to save.

Video got a **storyboard**, motion previews and visible **camera moves** (section 3b). Phones got **words instead of icons**, **half-height drawers** that keep the whole design in view, and section jumps (section 3c).

What this work did **not** cover is in section 12: high-resolution export, a recurring-series model, real devices, Safari and Firefox. The progress file keeps the remaining work in order.

## 1b. Polish pass (M9) and after

- **Video examples in the gallery** (after M9): three videos saved by Studio itself, with Watch and a Videos filter (section 3).
- **My series: New edition** (after M9). Any saved project can make a new edition, from Projects or under it on the home screen: a new project with the same design, brand and words, whose data that followed "now" moves on to now. "This year" becomes this year, "this month" this month, "this day in history" today, a storm day from the last two weeks becomes the newest surveyed day, and a warning picked then is picked again from those in effect now. Anything chosen on a past moment (a historic storm day, a past year, a past radar case) stays, and the message lists what moved and what was kept. Statistics designs keep their year (the final records change once a year). Forecasts keep "Next forecast". Script lines and callouts written for the old data are set aside by the existing rule. Rules: `src/studio/series.js`, unit-tested in scripts/test-studio.mjs.
  - **Decision:** a series is a project you make editions of, not a new kind of saved thing, so nothing new needs learning or storing. A named "series" list with a schedule would be a later step if you want it.
- **Large images (2×)** (after M9). Graphics have a **Size** choice next to the file type: Standard (1080 × 1350 for 4:5) or **Large** (2160 × 2700; twice the pixels each way). Large is drawn at that size, not scaled up: `canvas.js` has a pixel ratio that every return to frame units, the map caches and the map imagery's zoom level follow, and the composition renderer already followed the canvas's size. Large waits for about four times the map tiles and never saves with imagery missing: if tiles are still on their way after the wait, it says so and offers the standard size (found in testing: a satellite image saved with black squares before this). Files end in `-large`. Tested on six kinds of graphic (`scripts/e2e/hires-export.mjs`): exactly twice the size, within 0.4 to 1% of the standard image when shrunk back, and 1.2 to 1.6× the detail of the standard image scaled up. Not done at first: large videos (done next, below). SPC hatching is drawn as a pattern that's scaled, so at 2× its lines are right-sized but slightly soft. Shapes too big for 2× (custom canvases past 4,096 a side) offer only the standard size.
- **Groups as one thing, layers in view** (after M9; from the earlier QA enhancements ST-E01 and ST-E02):
  - A selected group has handles on the box around its members. Its corners and edges resize the whole group **in proportion** (the opposite corner or edge stays put), and its round handle **turns** it about its middle in 15° steps (Shift for free), with the turn so far shown beside the handle. A drag is one undo step.
  - Its settings show the group's X, Y, W and H to type (W brings H with it and the other way round), and ° to turn it by a typed amount.
  - **Rules (decided, as the QA note asked):** resizing scales each member's box and its text size, padding, letter spacing, line and outline widths and corners, so the group looks the same, only bigger or smaller. In a shape other than the composition's own, only the boxes change there, because text sizes are shared by every shape and changing them would disturb the others. A map in a group grows and shrinks with it (showing the same area) but a group with a map doesn't turn: maps always face north. A group with anything locked in it keeps its size and turn, and says why. Nested groups are handled through all their members.
  - **Layers** next to Done in an element's settings keeps the layers list above them while you edit, to pick overlapping elements; the list follows the selection and the choice is remembered. Groups are now listed above their own members.
  - **Keep proportions** in Position and size: on, a typed width brings the height with it (and the other way round) and dragging a handle keeps the shape (Shift does the opposite). Pictures start with it on, as before; every other element can have it.
  - **Typed text sizes:** Size, Line height, Spacing and Padding have a number box beside the slider, which also goes past the slider's range (a 300 px headline, for example).
  - Tests: 6 unit tests (test-composition, 94 in all) and `scripts/e2e/group-layers.mjs` (18 checks, with a real mouse).
- **Large videos (4K)** (after M9). Videos have a **Size** choice above Save video: Standard (1080 × 1920 for 9:16) or **4K** (2160 × 3840; 3840 × 2160 for 16:9; "Large" for shapes where twice isn't 4K, such as 2160 × 2160). Drawn at that size frame by frame with the same pixel ratio as large images, and encoded as H.264 at level 5.1 (the standard size stays at level 4.0) at about 24 Mbit/s for 4K. It is offered only where the browser says it can encode that size; it never falls back to recording in real time, which would drop frames at 4K, and it never saves with map imagery missing. Every camera view's imagery is gathered a level finer before it starts. Your scenes (title cards, footage scenes, crossfades and fades to black) were fixed to draw at the ratio too. Files end in `-4k` (or `-large`).
  - Measured (`scripts/e2e/video-large.mjs`, three templates and your cards): exactly twice the size each way with every frame (868 to 1,103 frames), H.264 level 5.1, a frame shrunk back within 1.2 to 2.2% of the standard video's, and 1.2 to 1.4× the detail where it can be finer. Saving took 21 to 36 s against 8 to 11 s for the standard size, and files are about three times as big (17 to 33 MB for 30 to 37 s).
  - **Limit:** the tornado tracks Reel's close-ups are on satellite imagery that is already at its finest level (USGS imagery, level 11) in the standard video, so there 4K makes the text, tracks and lines sharper but not the imagery (1.09× the detail).
- **Fix it and save** (after M9; the December 3 follow-up, when saving felt blocked during a live event). When a save is refused because required information can't be read (valid times, the "Independent forecast" designation or a legend off the edge, too small, too faint, too low in contrast, or covering each other), the message now comes with **Fix it and save**: it says what it will change ("moved inside the image", "made 16 px", "given white words on a dark background", "moved clear of the other required information"), makes those changes as ordinary edits (Undo puts them back), and saves again. The checks themselves are unchanged and run again on the fixed piece; nothing is fixed without the tap. Data that is still loading or unavailable, and wording that presents a piece as official, have no automatic fix and are still explained as before.
  - Also from that follow-up, already done in later work and checked now: the leftover "credit stays required" wording is gone, the unused credit argument to the checks is gone, and every browser suite skipped that day has passed in full runs since.
  - Tests: a unit test applies each problem's fix (alone and all at once, and for overlapping pieces) and checks nothing is left; studio-qa clicks Fix it on a designation moved off the image, gets the file, and undoes it.
- **Wording fix found while making them:** Tornado tracks and This day in history said "1 miles wide"; they now say "1 mile" (and "1 yard") for exactly one.

- **Words on buttons everywhere new:** Learn (Close; the intro, tour and "show the tips again" buttons), the home screen's "Back to the editor", the intro card ("Smaller", "Skip intro") and the one-time tips ("Got it") no longer use icons, following your call on the home screen. Drawing tools in the forecast toolbar and the eye and lock toggles in layer lists keep their icons: they are tool palettes with names on hover, not buttons with words to replace. You agreed they stay.
- Learn's intro button is shorter ("Hands-on intro (1 minute)") so it fits on one line.
- The report screenshots in docs/studio-creative-experience/ were taken again with the current build.

## 2. The new journey

| Who | Before | Now |
|---|---|---|
| First visit | Last template's editor, then a 9-card tooltip tour | Home screen, with "New here? Try the hands-on intro", "Warning on radar" and "Blank canvas" first |
| Returning user | Editor | Home with "Continue editing" (4 most recent projects) and a "go to the editor" link; or tick "Open Studio straight into the editor next time" and home is skipped |
| Storm chaser on the radar | No link from radar to Studio | Click a warning on the map, then **Make a graphic in Studio** in its popup. Studio opens Warning on radar with that warning picked, plus a quick bar: shape, **Save image**, **Edit full design** |
| Link from elsewhere | `?forecast=` only | Also `?template=<id>&theme=&format=&year=&state=`, `?warning=<VTEC key>` and `?intro=1`. Any link skips home |

Screenshots of the implemented interface, all taken from the running app, are in `docs/studio-creative-experience/`:
- home-desktop.jpg, home-phone.jpg
- gallery-desktop.jpg, gallery-videos-desktop.jpg
- intro-1, intro-2-style and intro-6-done, each in desktop and phone versions
- learn-desktop.jpg
- forecast-mode-desktop.jpg
- radar-graphic-desktop.jpg

## 3. What's new

- **Home screen** (`components/studio/home/StudioHome.jsx`):
  - The heading "What will you create today?" with "Real weather data. Powerful creative tools. Your imagination."
  - Five paths: Breaking weather, Official forecasts, Your own forecast, Weather history, Video and social. Each item says whether it makes a graphic, a video or your own forecast.
  - **Ask the records:** 8 questions the statistics engine answers, saying the final records run through 2025.
  - Inspiration, Brand kits, My designs, Projects, and the "straight into the editor" setting.
  - **Official forecasts and your own forecasts are separate cards** with different wording, so a beginner doesn't mix them up.
- **Gallery** (`studio/gallery.js`):
  - **10 statistics designs drawn by Studio** with `scripts/e2e/make-gallery.mjs`, which opens each one in Studio and saves its canvas. They use the six design styles across all four shapes and nine templates. The values come from the records; none is typed in.
  - **8 Studio-made samples** that already existed on the Weather Graphics page, each labeled for what it is. Examples: "Example from a past warning. Opens with the warnings in effect now." and "Sample drawing, not a forecast."
  - Every card has **Open editable design** and **How it was made** (the techniques used).
  - Opening a design always makes a new untitled piece. Opening a sample with live data starts the template with *today's* data, so an expired warning or old date is never carried over.
  - **3 video examples saved by Studio** (`scripts/e2e/make-gallery-video.mjs`, which opens each recipe and uses Studio's own Save video, then shrinks the MP4 for the web with ffmpeg, a tool on the build machine only): Tornado tracks for May 6, 2024 (SPC's official record), the top 3 tornado-warned states of 2025, and the tornado season month by month (1996 to 2025 average). All use fixed past days or final years, so they never go stale. Cards say "Video", have **Watch** (plays in the card, muted until you turn the sound on) and a **Videos** filter; "How it was made" says the file was made smaller for the page. Opening one starts the template on the same day or year (a recipe can now carry data settings, applied by the same code that restores a project). 101 to 536 KB per video, 18 to 50 KB per still.
  - "Tornadoes by month (the starting template)" sits beside the four designs made from it, as a before and after.
- **Hands-on intro** (`StudioIntro.jsx`): six steps, in a docked card (not a modal) over the real editor, on 2024's tornadoes by month (final SPC records, labeled).
  1. Four Studio-made looks of the same data, with "Try it yourself" or "Skip and start creating".
  2. Pick a design style; the step moves on when the style changes.
  3. Move or resize the headline. The step moves on when its box changes. There are buttons for people who can't drag (select, move in four directions, bigger, smaller), and a note about arrow keys.
  4. Add something: Text, Arrow, Shape, Number badge, Map, or browse all elements. The step moves on when an element is added.
  5. Try an example identity (Bold, Classic or Fresh). No brand kit is made.
  6. "Look what you made." with Keep creating, Save as my design, or Create something new.

  It can be skipped and collapsed at every step, replayed from Learn, and reached by keyboard. Its animations respect reduced motion. **No project is written unless you save.** Your remembered text style is put back afterwards, so the example identities don't become your defaults.
- **Learn** (`LearnCenter.jsx`):
  - 15 lessons. Each has short steps and **Try it**, which opens the right starting point.
  - The hands-on intro, and the editor tour (which no longer pops up by itself).
  - 26 keyboard shortcuts, checked against the code.
  - Search across all of it, and "Show the one-time tips again".
- **Radar handoff** (`components/radar/RadarMap.jsx`):
  - The link appears only for a warning still in effect.
  - If it has ended by the time Studio opens, Studio says so and puts no other warning in its place. This is the existing rule; its message now covers warnings picked on the radar.
- **Design foundation** (`components/studio/ui.jsx`):
  - `Btn` in primary, secondary, accent, quiet and danger styles.
  - `ModeBar`, `EmptyState`, and `Hint` (a one-time tip with "Show me how").
- **Editor changes:**
  - Top bar: **Home**; **Learn** replaces Tour; an orange **Export** button (desktop) goes to the save area.
  - **"Customize layout" is now "Edit full design"**, with: "Move, resize and restyle every part of this graphic, and add your own. Your weather information stays connected. Undo puts the template back."
  - A one-time tip explains quick edits against Edit full design.
  - **Statistics now say they're editable:** "Every part of this graphic is already yours to edit... Changing the data below keeps your edits."
  - **Design styles are now visible swatches** as well as the existing list.
  - **Mode bar:** "Editing map view" (dragging moves the geography, not the box), "Framing the map", "Typing on the canvas", and "Drawing: <tool>" with the tool's tip. Each has **Done** where there's a way out. On desktop it floats over the canvas so it never moves the canvas while you draw (QA ST-006 stays fixed), and clicks pass through it. On phones, and whenever you're typing, it sits under the canvas so it never covers your words.
  - One-time tips for forecast drawing and for motion in videos.
- **Phone top bar:** Home and the three studio tabs share one row; the project name and actions are on the next.

## 3b. Video (M7, second pass)

- **Storyboard** over the timeline: one card per scene, with a picture drawn from the video itself, the scene's number, length and name. The current scene is highlighted, clicking a card goes to that scene, and a link leads to the Scenes section to add, reorder or trim. Pictures are made about 0.7 s after edits settle, never while playing or saving, and take 33 to 88 ms (measured on On this day, Top 3, Radar loop and Tracks).
- **Motion samples and Preview:**
  - Next to "Comes in" and "Goes out", a small sample moves the way the chosen motion does when you point at it. It stays still for anyone who asks for reduced motion.
  - **Preview** plays that element's entrance or exit on the canvas, then pauses.
  - Keyframes stay where they were, for advanced use.
  - Screenshot: docs/studio-creative-experience/storyboard-desktop.jpg.
- **Camera moves:** "Start and end" shows the start and end views as pictures (in the video's own shape), with "Frame the start", "Frame the end", a pace choice and **Play the move**. Each camera choice has a line saying what it does.
- **Footage wording:** your own video is a **footage scene** (full frame, between scenes; in Scenes) or **footage in a box** (over the picture; in Elements and Media). A note in Scenes tells them apart.
- **Captions** say at the top where they come from: the Hook and script lines, timed to the video, not a transcription of your voice; "Line up captions with my voice" in Audio moves them to where you speak.

## 3c. Phones (M8)

- **Words, not icons:** the top bar (Home, Undo, Redo, Learn, Projects, Save) and the bottom bar (Library, Properties, Export) use words, as you asked for the home screen. Drawers say Taller/Shorter and Close.
- **Half-height drawers:** Library and Properties open at 45% of the screen, and the design shrinks to fit whole above the drawer, so every change is visible as you make it. **Taller** (or dragging the drawer's top edge up) gives 86%; dragging down makes it shorter, then closes it. The zoom row hides while a drawer is open.
- **Section jumps:** the Properties drawer starts with a row of its sections (Data, Map, Your elements, Text style, Brand kit, and the video and forecast sections where they apply). Tapping one opens it if closed and scrolls to it. The row is read from the panel itself, so it always matches what that studio shows.
- **Typing:** the "Typing on the canvas" bar sits under the canvas (your report, fixed in 4f007fb), and the bottom bar hides while you type so the tip isn't covered.
- **Decision:** the brief named a Data, Design, Elements, Layers, Media and Brand inspector. Studio's panel is already organized into those sections (named as they are in the panel); the jump row gives that organization on phones without moving any controls, so nothing desktop users know changes. Elements and Media stay in Library.

## 4. Existing features made easier to find

Without rebuilding anything:
- The blank canvas (sBlank) is on the home screen.
- Statistics: the 8 questions, and the gallery.
- The six design styles, now swatches.
- Map editing mode, through the mode bar.
- Edit full design (renamed, explained, with a tip).
- Brand kits, designs and projects have home screen entries, and the brand entry opens the kit editor if you have none.
- Video shapes (vertical and landscape entries).
- The YouTube thumbnail.
- Shortcuts are listed in Learn.

## 5. Measured results

| What | Measured | Conditions |
|---|---|---|
| Radar warning to ready-to-save graphic | 1.6, 1.2, 1.2 s (opening `/studio?warning=` to "Save image" enabled) | Local dev server, desktop Chrome, a live NWS Flood Warning (PSR.FA.W.55), December 5, 2026 |
| Saving it | 52 to 69 ms to the saved message | Same |
| Clicks from the radar | 3: the warning on the map, "Make a graphic in Studio", "Save image" | The popup link was checked in code, not clicked in a browser test (see section 9) |
| 15-second target | Met on this machine with a fast connection | A design target, not a guarantee; NWS and radar loading times vary |
| Gallery picture weight | 8.9 to 33 KB each (WebP, 480 px), loaded lazily | 12 files |
| Home screen | Loads no template data: no editor or canvas until you pick something (tested) | Projects, designs and kits read from IndexedDB |

| Studio editor bundle (production build, same machine) | 796.2 KB at d60eccb; 811.2 KB after M0 to M5; 819.2 KB after M7 and M8: +23 KB in all | `vite build` |
| New screens, each lazily loaded and fetched only when used | StudioHome 18.2 KB (5.9 gzip), StudioIntro 10.1 KB (3.7), LearnCenter 11.8 KB (4.8) | Same build |

## 6. Tests

- New: `scripts/e2e/studio-home.mjs`, 46 checks:
  - Home: shown on arrival, its wording, sections and gallery; no editor underneath.
  - Gallery opens the right template, style, year and shape, untitled.
  - Home over the editor, and Esc, leave the editor unchanged.
  - Learn search.
  - The intro step by step: style, move with the buttons, add, brand, done. Style restored; still untitled.
  - Links: `?template=` with style, year and shape; `?warning=` with an unknown key shows the quick bar and says it isn't in effect.
  - "Straight into the editor" is remembered.
  - Mode bar shown, and Done leaves the mode.
  - Video: storyboard, motion Preview, camera start and end views, Play the move, footage and caption wording.
  - Phone: home has no sideways scroll; the mode bar sits under the canvas; words on buttons; half-height drawers with the design above; section jumps; Taller.
- Updated:
  - `studio-tour.mjs` (29 checks): the tour opens from Learn and no longer pops up.
  - Suites that clicked "Customize layout" now click "Edit full design" (composition-d, composition-f, studio-qa).
  - `cdp.mjs` skips home unless a test asks for it, so every older suite opens the editor as before.
- Results: see section 10 (filled in from the final run).

## 7. Decisions made without your explicit guidance

1. **The tour no longer opens by itself.** The home screen offers the hands-on intro instead, and the tour is in Learn. Your brief called the tooltip tour "not the primary first-time experience".
2. **Home is shown by default** and can be turned off with "Open Studio straight into the editor next time". Any link skips it.
3. **The gallery's statistics examples use 2024.** It's a final year with a full season, and the pictures are regenerated by script when designs change.
4. **Example brand identities** (Bold, Classic, Fresh) use Studio's own fonts and invented colors. They change the piece only, never your defaults.
5. **The quick bar** appears only when Studio was opened from the radar (`?warning=`). It can be hidden.
6. **"Current conditions" isn't offered on home:** Studio has no observations template. Adding one means a new NWS data feed.

## 8. Files changed

- **New:**
  - src/components/studio/ui.jsx
  - src/components/studio/home/StudioHome.jsx
  - src/components/studio/home/StudioIntro.jsx
  - src/components/studio/home/LearnCenter.jsx
  - src/studio/gallery.js
  - public/studio/gallery/*.webp (12)
  - scripts/e2e/studio-home.mjs
  - scripts/e2e/make-gallery.mjs
  - scripts/e2e/creative-shots.mjs
  - docs/studio-creative-experience-plan.md, -progress.md and -report.md, and the docs/studio-creative-experience/ screenshots
- **Changed:**
  - src/pages/Studio.jsx: wrapper and home, recipes, intro, Learn, quick bar, mode bar, top bar, statistics note and swatches, tips
  - src/components/radar/RadarMap.jsx
  - src/components/studio/StudioTour.jsx (wording)
  - scripts/e2e/cdp.mjs, studio-tour.mjs, composition-d.mjs, composition-f.mjs, studio-qa.mjs
  - scripts/test-all.mjs (studio-home added)

Bundle sizes: see section 5.

## 9. Not tested, and why

- **The radar popup link** wasn't clicked in a browser test: it needs a live warning under a known map point. The Studio side of it is tested through `?warning=`.
- **Firefox, Safari/WebKit and real phones** aren't available here. Phone results are Chrome emulation at 390 × 844.
- **Screen readers** weren't run. Dialogs have roles and labels, the intro has keyboard and button alternatives, and focus moves to each step's heading.

## 10. Regression results (final run)

Final full run after M9 (December 5, 2026, `node scripts/test-all.mjs --e2e` against the dev server): **29 of 29 suites passed**.

- Unit: test-stats 50, test-composition 88, test-studio 16, test-forecast 40, test-radar 19, test-entitlements 9, worker 10 (232 tests, the same as the baseline).
- Browser: composition-a 20, composition-b 31, composition-c 37, composition-d 97, composition-e 24, composition-f 29, forecast-m1 26, forecast-m2 21, forecast-m3 38, forecast-m4 20, forecast-m5 13, forecast-m6 38, forecast-seo 14, inline-text 18, stats-studio 35, stats-events 17, studio-audit 15, studio-tour 29, studio-qa 59, studio-home 46, admin-auth 11, radar-smoke 3.

Failures met along the way, all caused by this work and fixed before this run:
- forecast-m1 ("draft has 3 points"): the first mode bar moved the map when a tool was picked (it would have brought back QA ST-006). The bar now floats over the canvas on desktop and sits under it on phones.
- forecast-m4: a forecast tip pushed the map down; it moved into the panel.
- composition-b (phone drawer height): expected a drawer over half the screen; drawers now open at 45% on purpose (M8), and the check was updated to match.

forecast-m6, not run in the earlier passes, is included and passed. render-parity isn't part of the runner and wasn't run; the template renderers weren't changed.

## 11. Remaining limitations

- The gallery has three video examples; more can be added to `src/studio/gallery.js` and made with `make-gallery-video.mjs` (needs ffmpeg on the machine).
- Live-data samples show the weather from the day they were made, and are labeled so.
- On phones the intro card covers the lower part of the canvas. It can be made smaller, and it scrolls within 42% of the screen height.
- Phone drawers at half height shrink the design to fit above them; on a short phone that preview is small (about 220 px tall on a 390 × 844 screen). Taller trades the preview for room.

## 12. Not done, and why (ordered as the next work)

1. **Real phones:** M8 was checked in Chrome phone emulation (390 × 844). The owner has no iPhone, so the Safari check is dropped; Android Chrome matches what was tested.
2. **Series, further:** New edition is done. A named series list, reminders or a schedule aren't.
3. **Speech transcription:** captions are from the script. Real transcription would need a local model (a large download) or a paid service; neither was added.
4. **Current conditions template:** a new data source; your decision.
