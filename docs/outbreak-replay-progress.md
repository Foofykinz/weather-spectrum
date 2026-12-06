# Outbreak Replay: progress

Resume here. The plan is docs/outbreak-replay-plan.md. Nothing is pushed until the owner says so.

| Milestone | State |
|---|---|
| R1 Data | Done (src/studio/outbreak: vtec, lifecycle, clock, archive; scripts/test-outbreak.mjs, 31 tests) |
| R2 Radar and map drawing | Done (radar.js archived composite tiles; draw.js; canvas.js radar `paint`, city label size and density) |
| R3 Template, composition, presets, shapes | Core done (registry, Studio panel, document.js 5 presets x 4 shapes, `replay` element, bound text); inspector settings for the replay element pending |
| R4 Camera, holds, opening and closing | done |
| R5 Export, persistence, performance | done, except export speed (below) |
| R6 Other events, review, report | |

## Log

- December 6: inspected Studio and the archives (plan sections 1 and 2). December 5, 2026: 78 tornado warnings in IEM for 12-05 00Z to 12-06 12Z (SHV 26, OUN 23, TSA 11, LZK 11, MAF 3, JAN 2, FFC 1, LCH 1), 2 PDS at issuance, 5 OBSERVED at issuance, none with an emergency at issuance (statements not yet read); 10 tornado LSRs.
- December 6, R1: every statement of the 78 warnings read (scripts/fixtures/outbreak-2026-12-05.json, the IEM records): 78 issued, 82 continued, 37 partial cancellations (a CAN and a CON segment in one statement; the warning continues with the CON polygon), 22 cancelled, 20 expired, 6 corrected statements (the correction stands for its product). 36 warnings have no ending statement and end at their stated end time; every end matches the IEM's own. Checked by hand against the texts: PDS (CONSIDERABLE at any statement) 4: OUN 106, 107, 109 and SHV 80 (2 at issuance, 2 later); observed 21 (20 in the event); no CATASTROPHIC tag and no "tornado emergency" wording. OUN 109 dropped its PDS tag at 01:28Z; it still counts as a PDS warning (rule 3).
- The event found from the data (single-linkage groups by place, 250 km, and time, 2 hours; nearby groups within 400 km and 3 hours joined): 77 warnings, 19:52Z Dec 5 to 10:30Z Dec 6 (1:52 PM CST to 4:30 AM CST), box 101.47W to 90.15W, 31.22N to 36.50N. Left out and named: the Georgia warning (FFC 35, 10:45 to 11:15Z, a separate morning storm). Most in effect at once: 12, at 00:13Z (6:13 PM CST).
- Loading the whole day live takes about 4 seconds (78 lifecycle requests, 6 at a time). The event ended minutes before it was loaded: scans of the last 15 minutes are not called missing (they may not be archived yet), and the load is marked `ongoing` so the piece says "as of" its load time.
- December 6, R2: radar comes as map tiles from the IEM's archive of the national composite (`cache/tile.py/1.0.0/ridge::USCOMP-N0Q-YYYYMMDDHHMM/z/x/y.png`), checked against the WMS for the same box (0.04% of pixels differ, at echo edges). Web Mercator, 256 px, open CORS, 1 to 20 KB a tile; the event's area at full detail is about 108 tiles (1 MB) a scan, 1.4 to 3 s cold. So only the tiles the camera sees are fetched, kept compressed (160 MB budget) and decoded at most 320 at a time. The preview shows the newest scan that is complete for the view (never a mix of two scans) and the clock's radar stamp says which; an export frame waits for its exact scan and is drawn again (`exact()` / `settle()`).
- The pulse for a new warning was first an enlarged copy of its polygon: a shape nobody issued. It is now a circle swelling from the warning's middle (a marker), or a glow along its own outline, or a flash of its fill.
- A count of warnings with the OBSERVED tag was first labeled "Tornado observed", which reads as a number of tornadoes (one tornado can have several warnings). It is "Tornado-observed warnings"; the closing says "20 with a tornado observed" after "77 tornado warnings".
- Studio: template "Outbreak Replay" (Video > History). The composition is the piece (like statistics templates): `doc.replay` holds the date, preset, playback, look and layers; `doc.replayTemplate` the layout's ids. Text elements bound with `source.replay` (clock, date, scan, issued, active, peak, observed, pds, emergencies, reports, range, total, totalWords, summary, note); the credit (`source.replay`) names exactly the sources drawn, the missing scans and the "as of" time. New element type `replay` (timeline, legend). Maps take `map.replay`; `panelData(el, rc)` now gets the frame's context. Map panels accept a view from their data (automatic cameras, R4) and two label settings (`cityScale`, `cityThin`).
- Frames checked by eye (16:9 cinematic, 9:16 vertical): opening, mid-event, closing with the footprint. City names were too many and too large over the data: replay maps use smaller, sparser names and no state abbreviations (except Broadcast and Detailed).

### R4 (2026-12-06)
- Cameras (`src/studio/outbreak/camera.js`): fixed (or keyframes), follow the warnings, drift toward new warnings, overview then highlights. Each is sampled every 0.2 s of video and smoothed over time, so the same moment always gets the same view (preview equals export). Tour visits group PDS and emergency warnings (or, if there are none, the first observed ones) that are within an hour and about 4 degrees of each other. A visit that would overlap the one before is left out, never delayed, so the camera never arrives after its warnings have ended.
- Playback: Pause at key moments (1.5 s holds), Slow the busiest hour (plus or minus 45 min at half speed), Hold here; the opening and closing can each be turned on or off.
- Callouts: the newest significant statement, in the NWS's own wording, placed where that statement put the storm. A callout shows for 3 s of video, and for no more than 45 event-minutes after its statement.

### R5 (2026-12-06)
- Kept event: the event as loaded is stored with the project (gzipped JSON in the media store, counted as a project reference). A reopened project shows exactly what was saved, not the live archive. If the kept copy is gone, it says so and offers Load the archive again, and never substitutes today's data.
- Browser test `scripts/e2e/outbreak-replay.mjs` (internet): 32 checks.
  - The event found from the archive; the bound clock, counts, closing, credit and callout.
  - Five presets, four shapes.
  - Length with undo, camera, key moments.
  - Save and reopen identical.
  - A 10 s MP4: 301 frames; a frame against the preview at 6.5 s differs by 2.07% on average (H.264 compression and scaling).
- Open: export speed. A 10 s 1080p video takes about 6 minutes, because each frame waits for its own radar scan. To do: prefetch the next frames' tiles during export.
