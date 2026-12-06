# Outbreak Replay: plan

A premium historical video experience in Studio: a severe weather event reconstructed from archived radar, NWS warnings and storm reports, as an editable composition. First demonstration: December 5, 2026. Written December 6, 2026 after inspecting Studio and the archives. Progress: docs/outbreak-replay-progress.md. Report: docs/outbreak-replay-report.md.

## 1. What exists (inspected) and what is reused

| Need | Existing piece | Use |
|---|---|---|
| Editable layout, every shape, undo, projects, groups, layers, brand kits, credits | Composition editor (`studio/composition/*`, `components/studio/composition/*`), statistics templates as the model (the composition *is* the piece; `statsDocument` lays it out per shape) | The replay is a composition. Its elements are ordinary elements; new data-bound ones are a new element type rendered by the same renderer |
| Maps | `createMapPanels` / `createMapRenderer` (canvas.js): Web Mercator in degrees, basemaps (Plain, Terrain/USGS imagery, Night), cities, towns, roads, county lines, caches, pixel ratio; `panelData(el, rc)` gives each map its data per frame, with `after(ctx, cam, box)` to draw over it | Radar, warnings and reports are drawn through `panelData` for the map's `rc.time` |
| Camera | Map views (`map.view`) with keyframes (`animate.js`, glide between keys) | Manual and keyframed camera as is; automatic modes computed per frame and fed in as the view |
| Video | Video templates give `duration` and `draw`; elements have time windows; the frame-by-frame MP4 path (`record.js renderMp4`) awaits each frame (`draw` may return a promise); 2× and 4K; captions | Export waits for each frame's radar image, so the file is exact; the preview uses the same frames |
| Warnings | `radar/providers/warnings.js` (types, colors, danger tags; IEM `sbw.py?ts=` snapshots) | Types, colors and wording reused; event lifecycles need more (below) |
| Reports | `studio/reports.js` (IEM LSR GeoJSON); `studio/tornadoTracks.js` (SPC record through 2025; NWS Damage Assessment Toolkit surveys for the current year, preliminary) | Tornado reports (preliminary) and surveyed tornadoes (confirmed by survey, preliminary ratings) as separate layers and statistics |
| Time zones | `live.js` `zoneForStates`, `timeIn` | Local time with the zone's abbreviation; date shown when the event crosses midnight |
| Credits | Protected `credit` elements, optional (owner's decision) | One credit naming exactly the sources drawn |

## 2. Data sources (verified December 6, 2026)

- **Warnings, which exist:** IEM `geojson/sbw.py?sts&ets` returns every issuance polygon in a range (78 tornado warnings for 2026-12-05 00Z to 12-06 12Z; it returns issuances only, status NEW).
- **Warning lifecycles:** IEM `json/vtec_event.py?wfo&year&phenomena&significance&etn` returns the warning text and every statement (`svs`: text, valid time, product id). Each statement carries its VTEC action (CON, CAN, EXP, EXT, EXA, EXB, UPG, COR), the updated polygon (`LAT...LON`), `TIME...MOT...LOC` (the storm's position and motion), `TORNADO...RADAR INDICATED / OBSERVED` and `TORNADO DAMAGE THREAT...CONSIDERABLE / CATASTROPHIC` (PDS / emergency). Example: OUN 109 (Ada, OK) was issued PDS, upgraded to OBSERVED at 01:15Z, went back to RADAR INDICATED at 01:28Z, expired 01:44Z. Corrections (`-RRA`) replace the statement they correct.
- **Radar:** IEM WMS-T `cgi-bin/wms/nexrad/n0q-t.cgi` (layer `nexrad-n0q-wmst`, `TIME=`), the national NEXRAD base reflectivity composite every 5 minutes, any box, `SRS=EPSG:3857` (Studio's projection exactly), CORS open. A 1500 × 1100 frame took 1.6 s and 460 KB. Scan list: `json/radar.py?operation=list&radar=USCOMP&product=N0Q`.
- **Storm reports:** IEM `geojson/lsr.geojson?sts&ets` (10 tornado reports for the event window; sources: spotters, chasers, broadcast media, emergency managers). Preliminary by nature.
- **Surveyed tornadoes:** NWS DAT (via tornadoTracks.js). Surveys appear days after an event; for the demonstration they may not exist yet, and the piece must say so rather than imply confirmation.
- **Velocity:** the national composite is reflectivity only. Velocity is per radar (Level III, already decoded in Studio). A velocity layer for one radar is possible later; not in the first version (section 9).

## 3. Scientific rules (enforced in code, unit-tested)

1. Nothing is drawn that isn't in the archive: every radar frame is one real 5-minute composite, shown at its own time (no blending by default; an optional crossfade is labeled in the credit); every polygon is the NWS's own, at its own times.
2. A warning is counted once: its key is office.phenomenon.significance.event number. Continuations, corrections, extensions and polygon updates change its shape and tags, never the count. Cancellations and expirations end it; a partial cancellation keeps the remaining polygon.
3. Tags are counted per warning, at the time they were issued: "PDS warnings" = warnings that carried CONSIDERABLE at any statement up to that moment, "Emergencies" = CATASTROPHIC, "Observed" = OBSERVED. Never counted twice.
4. Warning polygons are never called tracks. Labels say "warning", and the closing summary says warnings are areas warned, not where tornadoes went.
5. Reports: LSR tornado reports are "preliminary reports". Surveyed tornadoes are "surveyed (NWS damage surveys, preliminary ratings)" for the current year. Neither is added to the other or to the warnings.
6. Missing data is shown, not hidden: a radar scan that can't be loaded leaves the previous frame with its time (the clock says the scan time), and the credit lists missing scans; a warning whose statements can't be read is drawn from its issuance polygon only and listed.
7. Times: everything is UTC internally; shown in the event's local zone with its abbreviation (CST/CDT), with the date when the event crosses midnight. The on-screen clock is the event time the frame represents; the radar stamp is the scan's own time.
8. Preview and export draw from the same loaded data (one store per project, kept with "Keep this version" so a reopened project shows the same event).

## 4. Architecture

```
src/studio/outbreak/
  vtec.js       parse NWS warning products and statements -> lifecycle steps (pure)
  lifecycle.js  warnings in effect at a time, their state (new, active, ending), tags; stats; event extent (pure)
  clock.js      video time <-> event time: opening, replay (with holds and slow passages), closing (pure)
  camera.js     automatic cameras: fixed, follow, focus on new warnings, overview then highlights (pure)
  archive.js    loading: warnings, statements, reports, surveys, radar scan list; retries; one store per event
  radar.js      radar frames: WMS requests per scan for the boxes the camera needs, compressed cache, decoded LRU, prefetch
  document.js   the default compositions (5 presets x 4 shapes), laid out per shape, not cropped
  draw.js       drawing: radar, warnings (pulse, active, fade, footprint), reports, and the replay elements
```

- **Composition document:** `doc.replay = { event: { date, start, end, region, zone, hazards, layers }, playback: { open, replay, close, holds: [{ at, len }], slow: [{ from, to, rate }] }, look: { warnings, footprint, pulse, reports } }`. Maps carry `map.replay = { radar, warnings, reports, camera: { mode, ... } }`. Data-bound elements are type `replay` with `bind.kind` (clock, date, elapsed, counter, timeline, legend, summary) and `bind.metric`.
- **Rendering:** `panelData(el, rc)` returns the radar frame for the event time of `rc.time` and an `after` that draws polygons and reports; `drawElement` gets `case 'replay'`. The template's `draw` paints only the background.
- **Performance:** radar kept as compressed PNG blobs (about 0.3 to 0.5 MB each), decoded into at most 12 bitmaps (LRU); requests at most 4 at a time; the export awaits the frame it needs, the preview draws the nearest loaded scan and says "loading" until the right one arrives. Lifecycle state is precomputed into a sorted transition list, so any time is answered by binary search.

## 5. User journey

Library > Video > History > **Outbreak Replay**. The panel asks for the date, the region (found from the data: the largest cluster of warnings that day, editable; or the whole country), the time range (found from the data, editable) and the layers (radar, warnings: tornado alone or with severe thunderstorm and flash flood, reports, surveyed tornadoes). It loads, builds the default composition for the chosen preset and shape, and plays. Everything after that is Studio: Edit the design, Elements, the inspector, keyframes, Save video.

## 6. Presets (each laid out for 16:9, 9:16, 1:1 and 4:5)

Cinematic Outbreak Replay (default), Broadcast Weather Coverage, Minimalist Radar Replay, Detailed Storm Analysis, Vertical Social Media Replay (9:16 first), Raw (added 2026-12-06 on request: only the radar and the tornado warnings, full frame, no words, reports, opening or closing; made in 9:16 it follows the warnings; offered only on the owner's own copy, the dev server, never on the site), and Warnings only (the public bare preset: the tornado warnings on the terrain map, steady with no pulse, the whole event held, no radar, no words). Switching away from Raw or Warnings only puts back the timing, layers and pulse they set. Vertical layouts stack: map full-bleed with the clock and counts in the top and bottom safe zones, never a cropped landscape.

## 7. Milestones

| | Milestone | Done when |
|---|---|---|
| R1 | Data: vtec.js, lifecycle.js, clock.js, archive.js, with unit tests on real December 5 texts (fixtures) | Lifecycle and statistics for Dec 5 computed and checked by hand against the products |
| R2 | Radar frames and map drawing: radar.js, draw.js, the map layers | A map in Studio plays the event with warnings |
| R3 | Template and composition: registry, start panel, document.js presets and shapes, `replay` elements, inspector | The default piece builds and plays in all shapes |
| R4 | Camera modes, holds and slow passages, opening and closing sequences, callouts | |
| R5 | Export, persistence, undo, credits; performance pass | MP4 of Dec 5 made, project reopens the same |
| R6 | Tests on other events (2024-04-26/27, 2025-03-14/15), visual review, report | |

## 8. Decisions taken now (recorded in the progress doc as they're made)

- Radar is reflectivity from the national composite: a regional story needs every radar at once, and it is the only archive that gives that in one image per time.
- No blending of radar scans by default.
- The region and times are found from the data and always shown, never assumed.
- A day's event is the 36 hours from 00Z on the date; an outbreak still producing tornado warnings within 3 hours of either edge is followed into the day before or after, up to two days each way (2026-12-06, after the December 5-6 outbreak ran past 12Z Dec 6). The day's own event leads: what another day adds joins it, never replaces it. A day that can't be loaded is never guessed at: what was loaded stays, and the panel and the credit say the event may have run longer. Tested with the saved December 5 records served offline (scripts/test-outbreak.mjs).

## 9. Not in the first version (and why)

Velocity (per radar; a later "storm close-up" scene with one radar's Level III velocity); lightning (no free historical archive in Studio); watches as areas over time (possible from the NWS API history already used by the radar page; later).
