# Tornado Replay: plan

A Studio video template that turns a tornado radar replay page (/events/<slug>) into an editable
video: the real scans from the event's own radar, the NWS warnings as they were in effect, the NWS's
own words at the moments they were issued, and the page's fast facts at the end. The owner asked
for it on 2026-12-06 ("this tornado replay page and all of the facts ... we should be able to make
this a video").

## Rules (as everywhere in Studio)

1. **Nothing invented.** Radar: the archived scans (NOAA NEXRAD Level III from April 2020, Level II
   before), each frame one real scan, its own time on screen; no blending. Warnings: the NWS
   products (IEM VTEC archive). Facts: only the event's `facts` in src/seo/events.js, which cite
   the NWS (an event without a survey says "Not yet rated", as its page does). Reports: NWS local
   storm reports, labeled preliminary.
2. **Times as they were**: every time in the event's zone, with its abbreviation (CDT/CST).
3. **What's missing is said.** A scan or statement that can't be loaded is listed and named in the
   credit; never filled in.
4. **The event, not a guess.** The time and place come from the event's own data: the window and
   path points (the NWS summaries; for a storm without a survey, the warning's own storm positions)
   that already drive the page's warning timeline.

## The pieces (reused, not duplicated)

| Need | From |
| --- | --- |
| The events, facts, sources, radar, zone | src/seo/events.js |
| Window and path points per event | moved from scripts/build-events.mjs to src/seo/eventPaths.js (both use it) |
| Scans (decoded `details`) | src/radar/archive.js `loadArchive` with the event page's products |
| Saved archive responses (no fetching from IEM for the lists) | public/replays/<slug>.json via src/radar/savedData.js |
| Warnings with every statement | src/studio/outbreak/archive.js (loadIssuances, loadLife) |
| Clock (opening, replay, closing), presets, shapes, kept data, relayout | src/studio/outbreak (clock, replay core, document, relayout) |
| Drawing a single radar's scan on a map | src/studio/canvas.js (`radar: { details }`) |

## Design

- **The template**: `tornadoReplay`, "Tornado replay", in Videos > History and engagement.
- **Data**: pick one of the events (the /events list). Loads: the warnings (tornado and severe
  thunderstorm) issued in the window that covered the path, with all their statements; the storm
  reports near the path; the scans of the product(s) the piece uses, from the event's radar.
- **The video**: opening (place, date, rating), the replay (scan by scan, the warnings in effect at
  each scan's time, the NWS's words as captions at the times they were issued), closing (the facts
  card, the sources in the credit).
- **Radar product per map**: Reflectivity, Velocity or Correlation coefficient; a map can switch
  product at a moment (the "debris" preset switches to correlation coefficient when the NWS first
  says a tornado was observed or confirmed, if the radar has dual-pol).
- **Presets** (every shape: 9:16, 16:9, 1:1, 4:5):
  - *Cinematic*: one big map, title, clock, captions, the facts card at the end.
  - *Side by side*: reflectivity and velocity together (the hook and the couplet), stacked in tall
    shapes.
  - *Debris signature*: reflectivity, then correlation coefficient from the confirmation on.
  - *Facts first*: the facts card beside the loop throughout.
- **Editable** like Outbreak Replay: every element, keyframes, cameras; the data kept with the
  project; changing the event keeps your layout (relayout.js).
- **Event pages**: a "Make a video" link to /studio?template=tornadoReplay&event=<slug>.

## Milestones

- **T1 Data**: eventPaths.js; `loadTornadoEvent(slug)`: warnings, reports, scans per product
  (progress, missing list), packed and kept with the project. Unit tests on the selection.
- **T2 Core**: the replay core with a single-site radar source (scan at or before the moment, the
  scan's time words, product per map, product switch at a moment), the timeline captions, the
  facts words. Unit tests.
- **T3 Template**: presets in every shape (identical element lists per shape), opening and closing,
  the facts card element, legend per product.
- **T4 Studio**: registry, event picker, controls (product, switch, captions on/off), the event page
  link, URL recipe.
- **T5 Review**: browser test (load, every preset and shape, export a short MP4 and compare a
  frame with the preview), the four-viewpoint visual review, docs/tornado-replay.md.
