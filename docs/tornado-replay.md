# Tornado replay (Studio)

A Studio video made from a tornado radar replay page (/events/<slug>): the event's own radar scan
by scan, the NWS warnings as they were in effect, the NWS's words at the times they were issued,
and the page's fast facts at the end. Plan and rules: docs/tornado-replay-plan.md.

## Opening it

- From an event page: **Make a video** (`/studio?template=tornadoReplay&event=<slug>`; `format=`
  works too).
- In Studio: Videos > History and engagement > **Tornado replay**, then pick the **Tornado event**.

## Where everything comes from

| On screen | Source |
| --- | --- |
| Place, date, rating, facts, sources | src/seo/events.js (the event page's own; "Not yet rated" until the NWS survey) |
| Time window, path | src/seo/eventPaths.js (shared with scripts/build-events.mjs) |
| Radar | the event's radar (`radar` in events.js): Level III from April 2020 (every low-level scan), Level II before (one scan per volume), from the NOAA NEXRAD archive; each frame is one scan, its own time on screen ("KINX reflectivity 12:36 AM CST") |
| Warnings and captions | NWS tornado and severe thunderstorm warnings over the path, with every statement (IEM VTEC archive); captions at each product's issued time |
| Reports | NWS local storm reports near the path, labeled preliminary |

Nothing is filled in. A scan that can't be loaded is listed in the credit and never replaced, and a
product the radar doesn't have (correlation coefficient before dual-pol) isn't offered.

## Presets (every shape: 9:16, 16:9, 1:1, 4:5)

- **Cinematic**: one big map, title and clock, captions, the facts card at the close.
- **Reflectivity and velocity**: two maps on the same ground, side by side (stacked in 9:16),
  under a band with the title, clock and captions.
- **Debris signature** (dual-pol radars only): reflectivity, then correlation coefficient from the
  NWS's first "tornado observed" or "confirmed".
- **Facts alongside**: the facts beside the loop all along, and on the closing card.

Every preset uses the same pieces in every shape, so a change made in one shape carries to the others.
The title, clock and scan time come in as the opening goes (the `body` role: they follow the playback's
Opening and Closing settings). Changing the event keeps your layout (relayout.js), and only the
template's own words and framing follow the new event.

## Code

- src/studio/tornado/data.js: `loadTornadoEvent(slug)` loads the warnings, reports and window.
- src/studio/tornado/siteRadar.js: one radar's scans per product, loaded when a preset needs them.
- src/studio/tornado/select.js: picks what's in the window and near the path, and the scan at a moment.
- src/studio/tornado/document.js: the presets and layouts.
- src/studio/outbreak/replay.js: the shared replay core (the single-radar branch, the scan words and the product per map).
- Tests: scripts/test-tornado.mjs (unit tests) and scripts/e2e/tornado-replay.mjs (browser: the event page link, presets, export against the preview, a Level II event).
