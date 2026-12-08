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

The six approved designs are data in [library/severeStarts.js](../src/studio/composition/library/severeStarts.js), applied by [library/starts.js](../src/studio/composition/library/starts.js) (`applyStart`), which loads only when someone picks one.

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

Next: the same approach for the other graphic types (prototype first), then S5 element library, S6 guided creation, S7 verification.
