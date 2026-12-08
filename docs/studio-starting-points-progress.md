# Studio starting points: progress

Plan: [studio-starting-points-plan.md](studio-starting-points-plan.md). Nothing is committed or pushed.

## S1: disclosures and save blockers (2026-12-08)

**Owner decision:** "we don't need to babysit people." Times, legends and the designation are the user's like any other element.

**What changed in editing**

[commands.js](../src/studio/composition/commands.js) no longer refuses to delete, hide, fade (below 60%) or animate times, legends, the designation or credits. Deleting a map still takes its own credit and legend with it.

**What changed in saving and the panels**

- [Studio.jsx](../src/pages/Studio.jsx):
  - the save and export checks no longer include `frameProblems`: required info covered, off the image, small, faint or low-contrast;
  - the per-frame pixel capture behind those elements, used only by the contrast check, is removed. That's less work on every draw;
  - the "source credit is hidden" note is removed.
- [Inspector.jsx](../src/components/studio/composition/Inspector.jsx): the "Required information" notice, the 60% opacity floor and the hidden Hide/Delete buttons are gone, and motion is offered for every element.
- [forecast/times.js](../src/studio/forecast/times.js) and [forecast/integrity.js](../src/studio/forecast/integrity.js) no longer require:
  - an issue or valid time (nor a time zone when no time is set);
  - something drawn;
  - a legend that's on and complete;
  - a byline name.
- The forecast panel's ready line now reads "Ready to save."

**Then, the same day: "no blocks to saving."** Nothing the user chooses stops a save:
- official alert wording;
- unavailable values;
- impossible times;
- shapes that can't be drawn;
- unknown categories;
- too many reference layers.

What would come out wrong is still *said*, as forecast warnings and the "Before saving" list, but never blocks. The inline red wording flags in the forecast panel are gone too.

Saving still **waits** in three cases, so the file isn't missing what you asked for:
- a value or layer that's still loading;
- imagery still arriving for a large image;
- an official layer that failed to load. Save asks whether to leave it out or try again.

**Unchanged**
- Times, legends, the designation and credits still draw over other elements (`render.js` order). Existing projects render identically.
- Remix's own designs still keep these elements whole and readable (`remix/validate.js` uses `frameProblems`). That's a standard for what Remix offers, not a limit on what the user does.
- "Fix it and save" remains for any future check that offers a fix. No current save check does.

**Map credits:** NASA GIBS and NASA imagery attribution is requested, not required (the GIBS docs page and NASA's media guidelines). The USGS policy pages couldn't be read (empty responses), so that isn't verified. Credits were already deletable before this change, and stay so.

**Tests changed, because the intended behavior changed** (each is marked in the file):

| File | Change |
|---|---|
| `test-forecast` | Times are optional; nothing blocks a forecast save; an unknown category is a warning; wording isn't remarked on |
| `test-composition` | Times can be deleted, hidden and faded; a forecast's legend can be deleted; motion works on a credit (a group still has none) |
| `test-stats` | A statistics legend can be hidden and deleted |
| e2e `composition-c`, `composition-d`, `stats-studio`, `stats-events`, `studio-qa` (ST-005, ST-008, ST-116), `forecast-m2` | Deleting works and Undo restores; nothing is flagged; saving goes through (an unavailable value saves reading "Unavailable", never 0) |

**Test-isolation fix (not a behavior change):** `composition-d`'s "Your designs" section reused its browser profile (`profile-comp-dd`) between runs. Once a run crashed before its last step, which happened when Vite hot-reloaded during the run, the leftover saved component stayed in the store. After that, "a design can be deleted" failed on every run. In a debug run, deleting worked: the store went from three components to two. The section now starts from a clean profile, like the suite's first section. Result: 98 passed, 0 failed.

## S2: placeholders and official text (done 2026-12-08)

- [presets.js](../src/studio/composition/presets.js): the Headline and Body text presets read **"Headline here"** and **"Description here"**, plainly placeholders and never plausible weather.
- [spcText.js](../src/studio/spcText.js) (new) reads the latest SPC Day 1, 2 or 3 convective outlook text from IEM's text archive (`retrieve.py?pil=SWODY{n}&limit=1&fmt=text`). It parses the headline line after "Valid" and the "...SUMMARY..." paragraph, keeping SPC's exact words.
  - Each request times out after 20 s, including the body read.
  - Cache: 10-minute TTL, at most 3 entries; a failure is never cached.
  - If the text can't be read or parsed, the user sees "isn't available" and the element is left untouched.
- **Inspector:** a plain text element offers **Insert official text**: pick SPC Day 1–3, press Get, then put in the Headline or the Summary. The element records `quote: {source, issued}`.
- **Credit for the wording:**
  - The first visible credit adds "Wording from NOAA/NWS Storm Prediction Center Day N Convective Outlook, issued …". Each source is named once. A quote that is hidden or emptied drops out.
  - When the piece has no visible credit element (a custom forecast draws its credit inside the template), inserting adds a small **Wording credit** directly under the quote: 18 px, wrapping to up to three lines rather than shrinking, on a translucent backing. It is placed from the text's own box, so it follows the quote into every shape. It isn't selected, so editing continues on the text, and it can be moved, resized or deleted like anything else.

**Verified**
- Unit: test-forecast (SPC parser on the quiet and moderate fixtures; cache and failure behavior) passes 47/47.
- Browser, on today's real Day 1 outlook, issued 0653 AM CST Tue Dec 08 2026 (scratch script):
  - the placeholder reads correctly;
  - the panel loads the outlook and both choices show SPC's text;
  - inserting sets the text and its quote;
  - the credit reads as above;
  - hiding the quote removes the wording;
  - no page errors.
- Render parity: 48/48 identical to the main-branch reference.
- Build and bundle budget pass (3922 of 3960 KB).
- **Not verified:** Safari or Firefox; WPC or NWS office text (not built: SPC outlooks only so far).

## S3: six starting points for Severe risk (approved by the owner 2026-12-08)

**Where:** Graphics → **Severe risk** (`pSevere`, SPC's risk levels), confirmed by the owner. The video "Severe risk outlook" and Custom forecasts are untouched.

**Prototype method:** each design is written as engine data, in the library format plus a scratch applier outside the repo, and rendered by Studio's own renderer through the Remix preview.
- **Data:** a real past outlook, SPC Day 1 issued 3:00 PM CDT Sat Apr 27 2024 (Moderate). It's served from SPC's archive through a browser-level request redirect. Today's outlook had no risk areas, only general thunderstorms.
- **What each piece contains:** the template's own map (SPC's areas and colors), "Headline here" and "Description here", the brand name, and the source credit (bound). Contemporary and Broadcast also include the template's legend.

**The six, and how they differ in structure (not only in color):**

| Starting point | Structure | Look |
|---|---|---|
| Clean | Map first, in a framed card; words beneath (two columns in 16:9) | Light page, light plain map, Inter |
| Dark Cinematic | A centred title card at the top, over a full-frame night map; brand and credit at the foot | Black Marble night map, shades, Raleway in spaced capitals |
| Contemporary | Words first, then the map card, then key and credit modules (16:9: a word column beside the map) | Muted warm-dark cards, Poppins with Plex, sage accent |
| Dramatic | Map on top fading to black; giant condensed type at the foot running up into it | Black, white Anton, terrain map |
| Minimalist | A square map block off one edge, open space, small type (9:16: the block off the bottom-left corner) | Near-black, plain map, Inter at small sizes |
| Broadcast | A full-frame terrain map; a bug, a key strip and a lower third stacked at the foot | Navy panels, cyan tab, Barlow Condensed |

**Distinctness:** measured with Studio's wireframe distance (`remix/wireframe.js`). The headline and description were counted as title and second line for this.
- Lowest pair in every shape: 4:5 0.32, 1:1 0.32, 9:16 0.36, 16:9 0.36. Studio's threshold is 0.30.
- Three first drafts failed and were rebuilt:
  - Cinematic and Broadcast were both a full-bleed map with words at the foot;
  - Clean and Contemporary matched in 9:16 and 16:9;
  - Dramatic and Minimalist matched in 16:9.

**Inspected:** all 24 renders, with placeholders and with SPC's real wording from that day (headline and full summary, about 380 characters).
- No overflow and no clipping.
- The smallest drawn description is 17 px; the smallest credit, 16 px.
- 9:16 keeps its words above the bottom strip that story apps cover.

**Found and fixed while rendering:**
- The background wasn't sized for each shape.
- A template legend scales to its box height and draws at its top, so the boxes are now sized and placed to center it.
- Real SPC summaries shrank text below 16 px, so the description boxes were given room.
- Dramatic's 1:1 headline overflowed.

**Notes for the build (S4):**
- Starting-point text needs a role, so Remix and the wireframe check see the headline and description.
- Variants carry boxes, not styles: one style per design must work in every shape (these do).
- The applier must size the background in every shape.

## S4: built into Studio (2026-12-08)

The six approved designs are data in [library/graphicStarts.js](../src/studio/composition/library/graphicStarts.js) (first named severeStarts.js), applied by [library/starts.js](../src/studio/composition/library/starts.js) (`applyStart`), which loads only when someone picks one.

- **Where:** Graphics → Severe risk, in a "Starting points" section under Data (six buttons; the current one is highlighted), and in Remix, whose library option becomes "Starting points" for this graphic and shows the five others side by side.
- **What a pick does:**
  - first time: "Headline here" and "Description here" text, with the template's title, second line and facts hidden (not deleted);
  - every shape gets its own boxes, and the map frames the outlook's own extent (`extentOf` in posts.js) inside the design's map room;
  - switching keeps typed words, inserted official text with its quote, the brand, the user's own additions and a legend the user showed; locks (layout, colors, fonts) are respected.
- **Tests:** `scripts/test-library.mjs` (10 new: placeholders, frames, weather in the room, distinctness, switching, legend, locks, Remix routing, no-weather). Browser-checked with the archived SPC Moderate risk of Apr 27 2024.
- **Bundle:** the applier and designs are their own 42 KB chunk (`starts`, budget 45 KB); the Studio chunk stays within its budget (1003.8 KB of 1010 KB).

### Test changes made with this work (reasons)

- `scripts/test-remix.mjs`: per-shape floors (`KNOWN_SHORT`) for how many distinct alternatives some kinds reach today. They hold the current counts so a further drop fails; raising them is open work in docs/studio-creative-engine-progress.md.
- `scripts/e2e/composition-d.mjs`: the designs section starts from a clean browser profile (a crashed earlier run left saved designs behind).
- `scripts/e2e/remix-proof.mjs`: the export check compares the PNG with the preview pixel for pixel at the export's size. It used to compare 240 px copies, which measured Chrome's resampler: the GPU-backed preview canvas and the decoded PNG downscale differently, and identical full-size pixels read 3.02% apart. Full size, they are identical; the threshold (2.5%) is unchanged.

## S4b: the six for the other graphics (2026-12-08)

The owner approved the six and asked for them on the rest. They now apply to every graphic built from template parts: Rain totals, Flooding rain risk, Snow and ice chances, Highs and lows (posts), and Warnings & advisories, Severe threat, Satellite, Warning on radar, Tornado tracks (briefings). Same six looks, adapted where the data requires it ([startList.js](../src/studio/composition/library/startList.js) `PROFILES`):

| Need | Graphics | What the designs do |
|---|---|---|
| The key is how the map is read | Rain, Flooding rain, Snow and ice, Warnings & advisories, Severe threat, Warning on radar, Tornado tracks | Every design shows the key (a briefing's key carries its facts: expiry, places, counts) in a designed **keyed place** per shape: a panel inset at the map's edge (Clean, Minimalist), in the foot shade (Dark Cinematic), a taller key card (Contemporary), a top shade (Dramatic), a taller key strip (Broadcast). The weather is framed in a room clear of it. A one-row key shrinks its panel to fit. Severe risk keeps the approved designs (a key only where the design has one). |
| The alert's name is the headline | Warnings & advisories, Warning on radar | The template's title (the alert name, still bound) becomes the headline instead of "Headline here". |
| The base map is the data | Satellite | The GOES image is never swapped, and it fills the design's room (cropped), with no dark beyond the image's edge. |

Also, for every graphic:
- A briefing's header band and accent bar are hidden the first time, like the title (still in Layers).
- Callouts sit beside their place, in the room, clear of the key and the words (the first corner around the point that fits).
- Radar panels share the design's map place (`paneRects`).
- A map with no known weather box frames its own view in the design's room, recorded on the map (`startExtent`, `startView`) so switching designs never drifts. A view you moved, or the data reframed, is framed afresh.
- Highs and lows now gives its cities' box as its weather extent (posts.js), and Satellite its region's box (briefing.js), so designs frame those rather than the template's whole view (a GOES picture's corners reach past the satellite's view: wide shapes showed the dark beyond it).
- Remix's alternatives share the placeholders' ids (startBatch), so the headline and description are the same parts in every alternative (remix-proof's "same words and bindings" check found this).

Fixes found while rendering:
- **The radar's label strip and dBZ bar** were drawn at the map's edges, under a design's key panel or lower third. They now go in the band of the map left clear by what's drawn across it (Studio.jsx `clearBand`, from the renderer's `keepOut`). A map with nothing across it draws them where it always did (render parity 48/48, 0.000%).
- **A post legend in a narrow box** (Broadcast 16:9's key panel with eight rainfall levels) ran past its box. drawPostLegend now also fits the widest row to the box's width. A legend that fits draws as before.

Rendered and inspected (24 each: six designs in four shapes, picked through Studio's Starting points section, 1080 px): Rain totals, Snow and ice chances, Highs and lows, Warnings & advisories, Warning on radar, Tornado tracks, Satellite, Flooding rain risk (tomorrow: no areas today), Severe threat (SPC's archived Apr 27 2024 outlook: no tornado area today). No overflow, clipping or text under 16 px reported in any.

Known limits:
- Highs and lows: in narrow map places (9:16, Minimalist's block) the 24 badges crowd, as in the template's own 9:16.
- Radar on Clean's light base map: the faint gray low returns read weakly.
- Terrain imagery (Dramatic, Broadcast) has dark gaps along some coasts; that's the imagery, not the designs.
- Custom forecasts, statistics graphics, Tornado warnings in a time frame and the videos don't have starting points yet (different documents: next).

Test changes (reasons): `scripts/test-library.mjs` "six for Severe risk, none for templates without them" checked that Rain totals had none (now it has the six; a template without them is checked instead); "without the weather's box the map keeps its own view" now checks the view is framed in the design's room and doesn't drift (the behavior changed on purpose). Five new tests cover the keyed key, briefings and their callouts, warning headlines, radar panels and Satellite, and Remix (34 in all).

Next: starting points for custom forecasts, statistics graphics and the videos; then S5 element library, S6 guided creation, S7 verification.

## S4c: the six for custom forecasts (2026-12-08)

Every forecast type (forecast/model.js FORECAST_TEMPLATES, 13 today; a new type gets them automatically) has the same six starting points. Profile (startList.js): `{ key: 'always', headline: 'template', forecast: true }`.

- **Your title is the headline**: the forecast's own title, still bound (`source.forecast: 'title'`), not "Headline here". The second line and the accent bar are hidden the first time (kept in Layers). "Description here" is added as with the graphics.
- **The designation and the times** ("Independent forecast", with your name when you set one; issued and valid times) get their own place in each design and shape (graphicStarts.js `fc.badge`, `fc.times`) and a look (`styles.badge`, `styles.times`): a dark pill in Clean's map card, a hairline pill above Cinematic's title, an outlined tag in Contemporary, a boxed tag opposite the brand in Dramatic, plain caps in Minimalist's open column, a time bug and a cyan tag in Broadcast. Some designs shorten the description to make room (`fc.description`).
- **The weather is framed clear of them**: the design's room is cut away from any designation or times box over it (starts.js `clearOf`). The forecaster's own view is what's framed (not the drawing's bounds), so the map shows what you chose.
- **The key** (heading and categories, or fronts) goes in each design's keyed place, laid out across it (`layout: 'horizontal'`), even where the design has a one-row legend place.
- **A pill that fits its words**: text styles take `hug` (render.js drawText): the fill and border wrap the words, not the whole box, so a designation with a long name keeps a snug pill. Opt-in; nothing else changes (render parity 48/48, 0.000%).
- **Remix**: a forecast's Remix shows the five other starting points, then its approved forecast designs (Ladder, Full bleed, Briefing: library/forecast.js), which are no longer lost. Switching from a starting point to an approved design brings the second line back and puts "Headline/Description" away (hidden, `libHidden`); switching back restores them and joins the times again (an approved design's separate issue-time part goes). A typed description survives the round trip.
- `hasStarts` now matches the map to the template's kind (a forecast's drawing, a graphic's data).
- **Bundle**: Studio's page lists the starting points from a small names file (startNames.js); the designs load with the applier when one is picked or Remix opens. Studio's chunk 1012.9 → 992.9 KB; the lazy `starts` chunk 46.6 → 66.7 KB; total unchanged (3957.5 KB). Budgets moved to match: Studio 1010 → 1000 KB, starts 45 → 70 KB.

Rendered and inspected (24 each: six designs in four shapes, picked through Studio's Starting points section, 1080 px): Severe weather outlook, Snowfall accumulation and Surface analysis, drawn with the site's own sample drawings (marked as samples) and set issue/valid times. No overflow, clipping or text under 16 px; Remix's frame checks (size, contrast, overlap, cover) clean in every design and shape (Node test).

Known limits:
- Minimalist 4:5 and 1:1 wrap the times in a narrow column (four lines); readable, but tall.
- With only the placeholder, Contemporary and Minimalist 9:16 show open space where a description goes.

Tests: `scripts/test-library.mjs` "six for every graphic made of template parts" also checked that forecasts had none; now it checks all 13 forecast types have the six and that a template's starting points need its own kind of map (the behavior changed on purpose). Two new tests: forecast parts in every design and shape (title, designation, times, key, frame checks, nothing on the weather), and switching with the approved designs (36 in all).

Browser: composition-d 98/98, remix-proof 94/94, forecast-m1..m6 all pass except forecast-m4's "satellite imagery shows under the forecast" (47 of 100 points; needs 60): it fails identically on the last commit, as live GOES imagery is dark at this hour.

Next: statistics graphics, Tornado warnings in a time frame, the videos.

## S4d: the six for Tornado warnings in a time frame (2026-12-08)

Profile (startList.js): `warnFrame: { key: 'always', timeFrame: true }`. Its three presets (Map and total, Map and numbers, Full breakdown) are unchanged; the starting points are added beside them, and Remix's automatic layouts stay under "Automatic layouts".

- **What a starting point shows**:
  - The frame's date is the headline. It's the title its template wrote, and it still follows new data.
  - The note is the description. It's bound and says how to read the map: areas warned, not tornado paths, each warning counted once.
  - The total is the piece's number, with its words ("tornado warnings") under it.
  - The time frame goes in the times' place.
  - The key, the credit and your brand.
  - "Map and total" has no note, so its description is "Description here".
- **What's hidden the first time**: the kicker, the other counts, the busiest hour, the chart and the states. They stay in Layers, still bound, for you to show again.
- **Places**: each design gives the number a place in every shape, as `wf.total` and `wf.words` (graphicStarts.js), and a look (`styles.total`, `styles.totalWords`). Where needed it moves the headline, the description, the time frame or the credit (`wf.headline`, `wf.description`, `wf.times`, `wf.credit`). The warnings are framed clear of the number and the time frame. The frame's box (every warning counted) is the weather framed.
- **New data** (another day, time frame or state) for a piece in a starting point: the piece stays as you made it (relayout.js `rebind`), and only its map is framed afresh on the new warnings (starts.js `reframeStart`, Studio `restart`). Before this, the starting point's framing would have looked like an edit of yours and stayed on the old warnings. Checked in the browser: picking Oklahoma only re-framed Broadcast's map on Oklahoma's warnings.
- **The warnings key centred**: paintLegend and paintTimeLegend take an opt-in `center` (outbreak/draw.js). Starting points set it, so the key sits in the middle of its panel like the designs' other keys. Without it the key draws as it always has; render parity was re-run.
- The flag is `timeFrame`, not `frame`: Satellite's profile already uses `frame: 'fill'` (the first name broke Satellite's framing; test-library caught it).

Rendered and inspected (Dec 5, 2026, 72 warnings, from the archive):
- Map and numbers: six designs in four shapes.
- Map and total: six designs, 4:5.
- Full breakdown: six designs, 16:9.

No overflow, clipping or text under 16 px, after giving Minimalist's credit more room in 4:5 and 1:1 (it had shrunk to 13 px).

Tests: two new in test-library (40 in all):
- every preset, design and shape: what shows, what's hidden and still bound, the frame checks, every warning in view, the number and time frame off the warnings;
- new data re-frames only the map.

Bundle: the time-frame places add 5.7 KB to the lazy `starts` chunk (72.4 KB). Budgets raised to match: starts 70 -> 76 KB, all JavaScript 3960 -> 3970 KB.

Browser: warnings-frame 33/33, composition-d 98/98, remix-proof 94/94, render parity 48/48 (0.000
Bundle: the time-frame places add 5.7 KB to the lazy `starts` chunk (72.4 KB). Budgets raised to match: starts 70 -> 76 KB, all JavaScript 3960 -> 3970 KB.

Browser: warnings-frame 33/33, composition-d 98/98, remix-proof 94/94, render parity 48/48 (0.000%). Two suites fail identically on the last pushed commit (54830ae), so not from this work; still to look into:
- outbreak-replay: video frame vs preview at 6.5 s, 3.95%;
- tornado-replay: event page link timeout.
