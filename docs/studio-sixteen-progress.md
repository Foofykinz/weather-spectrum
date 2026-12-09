# Studio sixteen: progress

Plan: [docs/studio-sixteen-plan.md](studio-sixteen-plan.md). Resume from the first milestone not marked done.

| | Milestone | State |
|---|---|---|
| L1 | Layered map engine | Done, committed (67e25ef) |
| L2 | "Layers and transparency" controls | Done, committed (aa81b83) |
| L3 | Ten new starting points | Done, committed (b6e8ac0) |
| L4 | Remix with sixteen | Committed (cf88adc) |
| L5a | State map with your choice of data | Committed (2e061cb), pushed |
| L5 | Element library | Committed (40e4180) |
| L6 | Inspiration gallery | Committed (383b6ac), pushed |
| L7 | Misleading-export warnings | Done (1eb62d0), pushed |
| L8 | Verification | Done (see L8 below) |

L1-L7 are pushed (546c872, 2026-12-09; CI green). The L8 fixes after that are committed, not pushed. Nothing is deployed.

## L1: layered map engine

- [src/studio/mapLayering.js](../src/studio/mapLayering.js) holds the model. `map.layering` is opt-in: when it's absent, the map draws exactly as before.
  - **Modes**: full, muted, transparent and data.
  - **Per-layer settings** for land, water, imagery, counties, states, roads, cities, state labels and weather: show, opacity, color, width.
  - **Labels**: color, outline and shadow.
  - **Map treatment**: gray, edge shade, frame, edge fade, mask (rect, circle, ellipse, arch) and color wash.
- **Weather**: the only settings are visibility and opacity, with an opacity floor of 0.35. It never takes a color, so data colors stay the data.
- **Renderer**: [canvas.js](../src/studio/canvas.js) and [render.js](../src/studio/composition/render.js). With layering, the base layers draw on their own into transparent caches, so what's under the map shows through.
  - **Mask**: clips the panel.
  - **Fade**: drawn through an offscreen canvas.
  - The preview and both exports share one path.
- **Tests**: `scripts/test-layering.mjs` (unit). Render parity is 48/48 at 0.000% against the pre-L1 reference.

## L2: controls

- [MapLayers.jsx](../src/components/studio/composition/MapLayers.jsx) adds a "Layers and transparency" group in the Inspector for every map. It has:
  - a mode control and a ground slider;
  - per-layer eye, opacity, color and width;
  - place names;
  - shape and edges;
  - color wash;
  - a "Standard map" reset;
  - a warning when the weather is hidden.
- `scripts/e2e/map-layers.mjs` passes 23/23. It covers the controls and undo, and checks pixels in the preview and in 1× and 2× saved images.

## L3: ten new starting points

- **Files**:
  - [graphicStarts2.js](../src/studio/composition/library/graphicStarts2.js): the ten designs.
  - [startKit.js](../src/studio/composition/library/startKit.js): helpers shared with the six.
  - [startNames.js](../src/studio/composition/library/startNames.js): names and blurbs.
- **Order**: the six approved designs are unchanged and come first.
- **New decor kinds** in [starts.js](../src/studio/composition/library/starts.js):
  - **Photo slot**: an image placeholder for your photo, which stays when you switch designs.
  - **Closer view**: a second map of the same data, framed on the weather's heart. It's a real map you can edit, and it's listed in Layers.
  - **Label**: a text tag.
- **Fonts**: IBM Plex Mono and Cormorant Garamond were added to the font list.
- **Composition per design.** Every design has its own layout in each shape, not a scaled copy.

  | Design | Composition |
  |---|---|
  | Editorial | A masthead, a deck column and a bleeding map. 16:9 is a three-column spread. |
  | Technical | A measured plate with ticks, and a spec column beside it. |
  | Infographic | A head block and modules. 9:16 puts the map module beside a side module. |
  | Photographic | Your photo is the hero, with a headline mid-frame on a scrim and the map as a framed inset. |
  | Retro | A masthead with a panoramic map window inside double rules. |
  | High Impact | A type slab over a full-width map band. |
  | Geographic | A full-bleed map with a title card or sidebar. The card's position differs by shape, so it never collides with Broadcast or Cinematic. |
  | Modern Luxury | A small arch map with centered serif type. |
  | Split Perspective | The overview and a closer view of the same data, labeled. |
  | Documentary | A letterboxed still, with the title as a chapter card in the top bar. |

- **Distinctness**: Studio's own `wireframe(doc)` was run on a real piece (Severe risk) in every shape. Every pair of the sixteen is at or above `DISTINCT` (0.3), and `test-library` checks this.
- **Tests changed** because the intended behavior changed (sixteen designs, not six):
  - The catalog test now expects the six, then the ten.
  - Remix's explore order is the other fifteen in catalog order.
  - A pRain batch has sixteen.
  - The "same placeholder parts" test leaves out a design's own parts: decor, and Split's closer view, which is a real map.
- **Bundle**: three budgets were raised on purpose.

  | Budget | Measured | New budget | Why |
  |---|---|---|---|
  | `starts` | 114.8 KB | 125 KB | The ten designs. The chunk loads only when a starting point is picked. |
  | `Studio` | 1011 KB | 1040 KB | Mostly the L1 and L2 layered maps. |
  | Total | 4023.7 KB | 4080 KB | |

- **Rendered and inspected** in Studio, Chrome only, at all four shapes:
  - Rain totals, Warning on radar, Warnings & advisories: 120 renders;
  - a custom severe forecast: 40;
  - Tornado warnings in a time frame (Full breakdown): 40.
  
  Studio's report found no overflow, no clipping and no words under 16 px.
- **Fixed from the renders**:
  - Photographic's scrims now sit under the map. They had dimmed the weather.
  - Geographic uses an edge fade on every side. A round fade erased the weather's room in 9:16.
  - Technical 1:1's forecast times had been at 15 px.
  - Geographic's brand, Split's tags and the time frame's note had shrunk in several shapes.
  - Nine keys were too small for a briefing's facts.
- **Remaining weak spots** (left for later):
  - **Photographic**: with no photo added, the top of the frame is plain.
  - **Infographic**: the 16:9 middle card and the 9:16 map module look sparse with placeholder text.
  - **Geographic**: in 1:1 and 9:16, the weather's room sits low to clear the title card, so the top of the frame shows open map to the north.
- **Known, pre-existing**: on the bare Severe-risk fixture, the probe reports a hidden legend's contrast for light designs (the approved Clean included), and words over the whole map when no weather box is given. Neither is a save blocker, and neither is new.

## L4: Remix with sixteen

- **Every starting point reachable.** The panel shows six at a time, and the starting-point batch
  ignored the seed: "Remix again" showed the same first six, so most of the new ten never appeared.
  `startBatch` now pages through the others in catalog order (`START_PAGE` = 6), wrapping past the
  last; the panel says "Remix again shows the next ones". Never a random rearrangement.
- **Checked in the real panel**, every shape, three pages each, on Rain totals (with a key),
  Warnings & advisories (a briefing) and Highs and lows (no key): all sixteen offered, none held back.
  Getting there found real defects, fixed:
  - **Remix offered nothing in 16:9** (the six included): the quality gate measured sizes against
    the canvas width, so 16 px words in a 1920-wide frame read as 9 px. It now uses the frame's
    short side, as the save checks do (`integrity.js`). Pre-existing; confirmed defect.
  - **Credits in narrow columns** wrapped to 4-5 lines of ~20 characters with a real credit, and the
    gate held the design back: Technical 4:5 and 1:1 (now a full-width foot line), Editorial 9:16
    (a line under the deck), Infographic 16:9 (a wider side module), Geographic 4:5 (its own card).
  - **Too alike with a key**: the L3 wireframe check was of graphics without one. With rain's key,
    Editorial/Infographic (4:5), Contemporary/Retro (4:5, 9:16), Split/Documentary and Dark
    Cinematic/Geographic (1:1) fell under 0.3, and Remix hid one of each. Fixed by restructuring the
    new designs only (the six untouched): Retro's key heads the plate in 9:16 and sits on the
    wireframe grid in 4:5; Infographic's key and map make one column with the facts on the right
    (4:5); Split's key runs across the top (1:1); Geographic's title card moved low left in 1:1 and
    left in 16:9 (it read as Technical there on a briefing), its credit to its own card in 4:5.
  - A keyed arrangement may now place the words too (`keyed.words`, starts.js; optional, additive).
- **Tests**: `test-library` gains "Remix again pages through every other starting point" and
  "structurally distinct with a key too"; `test-remix` gains the 16:9 size check. No test was loosened.
- **Fixed alongside (b26d151)**: on phones the design ran under the half-height Properties and
  Library drawers (`studio-home` "Properties opens at half height with the whole design above it",
  failing since before L1). The room above the drawer was a fixed guess at the header's height; it is
  now measured. `studio-home` 50/50; drag up/down checked by touch in Chrome's phone emulation.
- **Remix proof**: `remix-proof` 94/94 after the L4 changes.

## L5: Element library

- **22 new pieces** (presets.js), each a real picture drawn by the canvas's own renderer:
  - Headlines: kicker and headline, on a band, editorial serif, Impact capitals, two-tone.
  - Gradients: shades from the top, bottom and side, accent wash, gradient bar.
  - Annotations: circle and note, numbered marker, note card, bent arrow, dashed arrow.
  - Broadcast: ticker bar, corner name.
  - Maps: round map.
  - Keys: key in a card, key in a strip.
- **Groups in a fixed order**: words first (Text, Headlines), then design pieces, then what carries data (Weather data, Maps, Statistics).
- **Keys read the graphic's own key**: the map's legend, or the template's key when it has one. They are unavailable (with the reason) on a graphic without a key. Their library picture is gray stand-ins, never colors that could pass for data.
- **Replace**: with one plain design piece selected (text, shape, line or group; not a map, key, credit, data value or anything locked), any design piece can take its place:
  - It keeps the old piece's place, width and drawing order.
  - It keeps your words, the biggest words into the biggest text, so a headline is never dropped for its kicker.
  - It is one undo step.
  - Maps, keys and data can't replace anything.
- **Previews**: pieces in web fonts (Anton, Playfair) load the font and redraw. Shades are shown on a lighter ground, since dark-to-clear on the dark tile was invisible.
- **Tests**:
  - `test-composition` gains five tests: Replace for a text and for a piece; what can be replaced; one step in the same drawing place; fewer lines keep the biggest words; keys bound and pictured gray.
  - New browser suite `element-library` (25 checks): group order, every new picture visible, insert as a selected editable group, Replace keeps words and undoes in one step, fonts drawn, key in a card reads the key.
  - Changed: `stats-studio` counted the Statistics tiles by `closest('div')`, which now lands on each tile's own wrapper (added for its Replace button). It now counts the Add buttons under the group's heading. Same check, 14 pieces; not loosened.
  - Run: `test-all` (17/17); browser `composition-b`, `composition-c`, `composition-f`, `stats-studio`, `studio-qa`, `element-library`, all passing.

## L5a: A state, county by county, with your choice of data

Built as other data for the statistics map, not a new element. The map already framed one state, shaded counties, kept zero apart from no data, and had a bound legend, cards, kept values and credits. All of that now works for the new data too.

- **Data** (src/studio/stats/county.js). Each source gives the statistics engine's own result shape:
  - **NWS warnings or watches.** Tornado, severe thunderstorm and flash flood warnings; tornado and severe thunderstorm watches. Counted per county, or shown as warned or not in the NWS color. The counties are the ones each product's own county list named, from the IEM's VTEC archive (`vtec_events_bywfo.py`, per office and year, filtered by product). The offices come from the IEM county list (`api/1/nws/ugcs.json`).
  - **Storm reports.** Tornado, hail and wind reports (IEM `lsr.geojson`), each counted in the county where it was reported. Labeled preliminary. At the service's 10,000 cap, no counts are shown (they could be short).
  - **Damage surveys.** NWS Damage Assessment Toolkit surveys: each county's highest rating among the surveyed tracks that crossed it, with the tracks drawn. Labeled preliminary and incomplete.
  - **An SPC outlook.** Day 1-3, the current one or the one in effect at a time: each county's highest category over any part of it (sampled every few miles), in SPC's colors.
  - **Your own values.** You name up to 7 categories and their colors, set each county, or mark it pending. The credit says "Values set by you, not an official product".
- **Time frames** are storm days, 12Z to 12Z, as SPC counts them; at most 366 days.
- **Statuses stay distinct:**
  - a value;
  - a real zero (the data loaded and has none), in the zero color;
  - pending, or a survey without a rating, hatched;
  - not set, plain.
- **Neighbors.** A neighboring state's county can be added where the data reaches across the line. It's drawn with a dashed outline.
- **County names** can be shown: none, those with data, or all that fit.
- **Parts bound to the map** (`data.from`), in the element library under Statistics. They follow the map's data and its date:
  - a county table;
  - a count banner ("Preliminary: 1 EF4 · 2 EF3 · 2 EF2 · 16 EF1 · 4 EF0");
  - a findings card, whose total says what it counts ("Tornadoes surveyed").
  
  A part whose map is removed says so.
- **Loading.**
  - Every request has a 30 s deadline (surveys 45 s), body included.
  - The store keeps 32 county results. A failure is never kept.
  - Results whose dates reach into the last three days, and the current outlook, are read again after 10 minutes.
- **Checked against the real services** (fixture `scripts/fixtures/county-ok-2024-04-27.json`, Oklahoma, April 27-28, 2024):
  - Every one of the 86 storm reports lands in the county the report itself names.
  - Marietta comes out EF4 (Love, Carter) and Sulphur EF3 (Murray), as the NWS rated them.
  - The warning counts match the archive's rows.
  - Texas County shows no outlook category: no polygon of that 20Z issuance covers it (checked directly against SPC's file).
- **Tests:**
  - New `test-county` (10, no network).
  - New browser suite `state-map` (24): insert, frame, your own values (category, pending, not set), parts bound and following, live NWS warnings for the past storm day, credits, saved, a part whose map is gone.
  - Changed: `stats-studio` now expects 18 Statistics pieces, 14 before plus the four new ones. Intended.
- **Not done, follow-ups:**
  - A few anchor cities on the state map.
  - Showing the neighboring states around the chosen one (it's shown alone, as statistics maps with a focus always have been).
  - Clicking a county on the map to set its value (it's set from a list).
  - A colored badge in the county table's rows.

## L6: Inspiration gallery

- **Finished designs** (`gallery.js` kind `'piece'`): seven whole Studio pieces, each saved as a file in the site (`public/studio/gallery/<id>.json` plus a 480 px `.webp` picture). They show on the home screen under a new filter, "Finished designs", and each card states its data and date.
  - Four tornado path designs: Editorial (May 6, 2024, 4:5), Technical (April 27, 2011, 1:1), Almanac (December 10, 2021, 9:16) and Geographic (April 27, 2024, 16:9).
  - Three county maps (L5a), each with its values kept:
    - Oklahoma's highest surveyed rating by county, April 27-28, 2024, with the paths, a count banner and a county table (4:5).
    - Oklahoma's tornado warnings by county, same days (1:1).
    - Kentucky's SPC Day 1 categories, the 1630Z issuance of December 10, 2021 (issued 16:18Z), with a findings card (4:5).
  - Every one was made in Studio by `scripts/e2e/make-gallery-pieces.mjs` (definitions in `scripts/e2e/gallery-pieces.mjs`). Each was built from the real archives, then inspected at full size.
- **Opening one** (`src/studio/galleryPiece.js`, `openGalleryPiece` in Studio):
  - It opens as a new, untitled piece in the shape it was made in, with every element editable. The example file is never changed.
  - The file is checked before use: format, version, size (3 MB at most), and snapshot shape.
  - Sound and brand kit are taken out. A piece that needs a picture from the maker's browser is refused.
  - Reading the file has a 20 s timeout. Only the last example asked for opens.
  - It works both from the home screen on arrival and from Home inside the editor.
- **Defects found and fixed on the way:**
  - SPC archive (`src/broadcast/spc.js`, `layer()`), confirmed defect: an archive file whose own issue time is later than the time asked for is now skipped. The December 10, 2021 `_2000` file actually holds the 01Z outlook, issued 23:08Z.
  - Template callouts (Studio), confirmed defect: the callout sync read a statistics or replay piece (which has no callout list) as "the data has no callouts" and deleted a tornado path piece's callout. That happened when a saved or gallery piece opened while a statistics template was showing. It now acts only on pieces that have a callout list.
  - Keeping a county map's values dropped its total's label (`slimResult`), so a findings card said "Total". Fixed.
  - The pinned version for county sources showed the records' version instead of the source's own. Fixed.
  - Parts bound to a map added a second, unpinned credit line. Fixed.
- **Tests:**
  - New `test-gallery` (16, no network): reading and refusing piece files, and every shipped piece opens, migrates, credits its data, has no placeholder, keeps its county values, has its map for every bound part, and has its picture.
  - New browser suite `gallery-open` (53): every piece opened from "Finished designs" as a person would. Each must open with every element, untitled, in its shape, with its data ready, nothing loading, its credit drawn, and be editable without the example changing. One is saved as an image. A file that isn't a piece is refused.
- **Not done:**
  - Video pieces stay as they were (the existing gallery videos, opened from their recipes).
  - The pieces' pictures are regenerated only by running the script again.

### December 9: the replays' frame check

After L6, `tornado-replay` (3.31%) and `outbreak-replay` (3.95%) failed their "the file's frame matches the preview" check (limit 3%). Neither L6 nor the sixteen work caused it. The cause was found by running the check on older commits:

| Commit | Result |
|---|---|
| f422285 | 1.17% |
| e9260fb | 1.48% |
| f619569 and every commit since | 3.31% |

The app was right:
- At full size the saved frame matches the preview to within 2.08%, H.264 included.
- Both shrunk with the same filter, they are 0.93% apart.

The test was wrong. It shrank the file with ffmpeg's area average and the preview with the browser's `drawImage`, and Chrome's resampling path for the preview changed (at f619569 it behaved close to nearest-pixel). That is the same thing remix-proof found and fixed in f619569.

Both tests now shrink both pictures with ffmpeg. The limit is unchanged. `tornado-replay` also moves the timeline to the moment first, as `outbreak-replay` already did.

Checked that the measure still catches a wrong frame: the right moment is 1.76%, 5.0 s against 6.5 s is 7.84%, and 2.0 s is 9.4%. After the change: outbreak-replay 37/37, tornado-replay 28/28.

## L7: Misleading-export warnings

- **"Check before sharing"** in the save panel (`src/studio/composition/advice.js`, shown by Studio).
  - It is never a block: the panel says "Saving still works", and saving goes ahead.
  - Each line selects the element it is about.
  - Custom forecasts show the same lines in their own checklist.
- **Three checks:**
  - **Time.** The piece shows weather data and nothing on it says when. These count as saying when:
    - a times element, or a date or time in any visible words;
    - a statistics part's period line (unless turned off);
    - a template (it draws its own times), or a radar warning's panes (each prints its scan time);
    - the fact lines in a "Legend and facts" part.
    The credit line alone doesn't count: it can carry the date the data was read rather than the data's own time.
  - **Legend.** A map shows colored data with no key made for that map. This covers official products other than satellite, forecasts, a statistics map's classes, and a template's map whose piece has a key. Forecast highs are exempt, since each dot prints its value.
  - **Placeholder.** Text still showing the sample words it came with.
    - Presets and starting points now record those words on the element (`placeholder`), so a sample "42" or "MONDAY" is caught while it is unchanged. A banner's own label and a rank number are not marked.
    - Pieces made earlier are covered by Studio's known sample lines ("Headline here", "Your text"…).
- **Defect the check found: starting points dropped the graphic's time** (from L3).
  - Starting points hid the template's own words, including its second line, which is its time ("Radar at 7:12 AM", the rainfall's valid period, the storm day).
  - Satellite, rainfall, snow, temperatures and tornado paths then said when only in the credit's fine print.
  - The second line now stays shown, in the design's tag place (the place a custom forecast's designation uses, empty on these graphics), in the tag's look, in every shape.
  - The radar warning keeps its pane times instead (`ownTime` in startList.js).
  - Satellite's picture keeps its whole room (the tag sits on it).
  - Wireframe distinctness still passes. The forecast times slot was tried first and brought Cinematic/Retro to 0.28, below the 0.30 threshold.
  - Rendered and inspected:
    - all six designs for tornado paths, rainfall, satellite and warnings in 4:5;
    - Clean and Minimalist for tornado paths and rainfall in 1:1, 9:16 and 16:9.
  - Small flaw left: in Minimalist's narrow column a long period can wrap between a number and "AM".
- **Checked for false alarms:**
  - All 48 templates as they open: only the blank statistics graphic's three sample lines show, as they should.
  - The second starting point of every template that has them: only sample lines remain after the fix.
- **Tests:**
  - New `test-advice` (15, no network).
  - New browser suite `export-advice` (13). Each warning appears and goes away when fixed, its line selects the element, and the piece saves with warnings showing.
  - `gallery-open` now also checks that the seven finished designs raise no warning (60).
  - Changed, intended: two `test-library` starting-point tests now expect the template's second line shown, in the tag place (it was expected hidden).
  - Changed: `element-library` waits up to 15 s for the Anton font before checking it. It failed once under parallel load and passed alone twice.
- **Not done:** the save panel lists the warnings; there is no prompt on pressing Save (by design: nothing interrupts saving).

## L8: verification

### Bundle budget

CI's "Production build and bundle budget" job **failed on the two pushes of December 9** (2e061cb, 00978c8). Because of that, CI's browser suites were skipped. Studio was 1059.7 KB, then 1061.5 KB, against its budget of 1040 KB. The last green run was 7c13f45. This was missed when pushing: the local checks run did not include the build.

Fixed by moving code that Studio's main chunk doesn't need at first into chunks loaded when first used:
- the county sources' reading and results (`stats/county.js`). The light parts are in the new `stats/countyKinds.js`; county.js re-exports them.
- the county data panel (`CountySection.jsx`). The "Data" picker is in the new `CountySource.jsx`.
- the map's Layers controls and the Statistics sections, both in the inspector.
- the gallery piece reader.

Studio went from 1065.4 KB to 1010.3 KB, under its 1040 KB budget. The total budget was raised by 20 KB (4080 to 4100 KB; now 4087.5 KB) for the code L5-L7 added, with the reason recorded in `scripts/bundle-budget.json`. Tests after: 20 unit suites, and 9 browser suites covering those panels.

### December 9: the full browser run

- **Full dev browser run (5199): 54 of 56 suites passed.**
  - **csp-report: 9 failures.** All of them come from the dev server's own inline react-refresh script, which the built site doesn't have. Against the built site (5200) it passes, 4 of 4.
  - **hires-export: 2 failures**, investigated below.
- **CI's offline browser set, replicated exactly:** the built test site (`VITE_E2E=1 VITE_DATA_GATEWAY=off`, `vite preview` on 5200) plus the dev server on 5199. **31 of 31 suites passed.**
- **Unit suites:** 20 of 20 passed.

#### hires-export

- **"Timed out waiting for Save image" on the SPC threat briefing.** Same cause on later runs for the SPC outlook map.
  - It is not a product defect. Today's live SPC outlook has general thunderstorms only.
  - Studio correctly says "SPC shows no tornado threat area for today." and "No severe risk in this outlook (general thunderstorms only)." It offers nothing to save.
  - The test assumed live SPC always has an area. It now reports those cases as **skipped, with the reason**, and goes on to the remaining cases. Before, the timeout ended the run.
  - This is a test change: the intended behavior didn't change; the test was wrong about live data.
  - This also explains the open finding from December 7.
- **"Statistics chart: real extra detail 1.12x" against a limit of > 1.12.**
  - The December 8 code (7c13f45), run on the same day and data, reads exactly 1.12 too. It is not a regression from this work.
  - The large chart was inspected at full size: its text, hatching and bar edges are drawn at 2x.
  - The measure is weak for this kind of piece. It sums neighbor differences, and a smoothly scaled-up wide edge keeps about the same sum, so a chart of flat bars can only gain from its text.
  - **Left failing, not loosened.** A better sharpness measure (for example squared differences, which blur lowers) would need new limits for every case. That is a separate change.

### Render parity

`scripts/e2e/render-parity.mjs` against the pre-L1 reference (captured December 8 at 7c13f45): **48 of 48 renders at 0.000%**. These are three statistics videos at three moments each and three custom forecasts, in four shapes. Pieces made before this work draw exactly as they did.

### Contact sheets

- **Rendered:** all sixteen starting points in four shapes, in Chrome, on December 9 live data:
  - Warnings & advisories (NWS flood warnings), Rain totals (WPC, Dec 9-12), Tornado tracks (preliminary NWS surveys, Dec 7): 192 renders;
  - re-rendered after the fixes below: tracks (64), and rain, flooding rain risk and snow chances (192).
- **Gallery:** the seven finished designs were checked as shipped.
- **Flooding rain risk:** today WPC has no risk areas, and Studio says "WPC has no flooding rain risk areas for day 1."; there was nothing to render.
- **Notes on every render:** no time notes and no save blocks. Sample-wording notes are expected, since starting points come with sample words.

**Fixed from the sheets** (each with a test where the code allows one):

| Found | Fix | Commit |
|---|---|---|
| Split raised "shows colored data with no key" on every graphic: its closer view is a second map of the same data | A map whose layers are all on a keyed map is read with that key. 4 new cases in test-advice. | e7e37ce |
| Infographic 9:16: the brand was white on the light page, nearly invisible | In the dark head block beside the time tag, as in the other shapes | 7414912 |
| Callouts shrank each time a design was switched, until their words overflowed (Infographic, Photographic, Retro, Luxury) | Sized from a fixed reference: the size before any design, or yours once resized. test-library fails without the fix and passes with it. | a8ee267 |
| Rain totals, flooding rain risk and snow chances gave no weather extent, so designs framed the template's own view. In Geographic 9:16 the rain sat half under the title card. | Each gives its weather's extent (the camera's own minimum area); checked with fixture features in the browser (posts.js loads only under Vite) | fdb9740 |

**Still weak (not fixed; taste or older):**
- Photographic 16:9: the tracks callout draws at 14 px. Callouts are not required information.
- Minimalist 9:16 (one of the six approved designs): the credit sits mid-frame above the map. This is left as approved; it is the owner's call.
- Photographic with no photo, Infographic's empty side modules, Geographic's open map to the north: as noted at L3.
- City names peek out from under a callout. This is older and minor.

### Tests after the fixes

- Unit: 20 of 20 suites.
- Browser suites covering designs and notes (composition-a, composition-b, studio-qa, studio-home, render-overlap, element-library, gallery-open, export-advice): all pass. With the units, 28 of 28 suites.
- Bundle: 4088.2 KB of 4100 KB; every chunk within its budget.

## Next

- The plan is complete. Open: a better sharpness measure for hires-export (statistics chart at 1.12, above), and the weak spots listed above.
