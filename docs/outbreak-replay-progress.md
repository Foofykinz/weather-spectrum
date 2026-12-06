# Outbreak Replay: progress

Resume here. The plan is docs/outbreak-replay-plan.md. Nothing is pushed until the owner says so.

| Milestone | State |
|---|---|
| R1 Data | Done (src/studio/outbreak: vtec, lifecycle, clock, archive; scripts/test-outbreak.mjs, 31 tests) |
| R2 Radar and map drawing | Done (radar.js archived composite tiles; draw.js; canvas.js radar `paint`, city label size and density) |
| R3 Template, composition, presets, shapes | Core done (registry, Studio panel, document.js 5 presets x 4 shapes, `replay` element, bound text); inspector settings for the replay element pending |
| R4 Camera, holds, opening and closing | |
| R5 Export, persistence, performance | |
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
