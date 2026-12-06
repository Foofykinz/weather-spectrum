# Outbreak Replay: progress

Resume here. The plan is docs/outbreak-replay-plan.md. Nothing is pushed until the owner says so.

| Milestone | State |
|---|---|
| R1 Data | Done (src/studio/outbreak: vtec, lifecycle, clock, archive; scripts/test-outbreak.mjs, 31 tests) |
| R2 Radar and map drawing | In progress |
| R3 Template, composition, presets, shapes | |
| R4 Camera, holds, opening and closing | |
| R5 Export, persistence, performance | |
| R6 Other events, review, report | |

## Log

- December 6: inspected Studio and the archives (plan sections 1 and 2). December 5, 2026: 78 tornado warnings in IEM for 12-05 00Z to 12-06 12Z (SHV 26, OUN 23, TSA 11, LZK 11, MAF 3, JAN 2, FFC 1, LCH 1), 2 PDS at issuance, 5 OBSERVED at issuance, none with an emergency at issuance (statements not yet read); 10 tornado LSRs.
- December 6, R1: every statement of the 78 warnings read (scripts/fixtures/outbreak-2026-12-05.json, the IEM records): 78 issued, 82 continued, 37 partial cancellations (a CAN and a CON segment in one statement; the warning continues with the CON polygon), 22 cancelled, 20 expired, 6 corrected statements (the correction stands for its product). 36 warnings have no ending statement and end at their stated end time; every end matches the IEM's own. Checked by hand against the texts: PDS (CONSIDERABLE at any statement) 4: OUN 106, 107, 109 and SHV 80 (2 at issuance, 2 later); observed 21 (20 in the event); no CATASTROPHIC tag and no "tornado emergency" wording. OUN 109 dropped its PDS tag at 01:28Z; it still counts as a PDS warning (rule 3).
- The event found from the data (single-linkage groups by place, 250 km, and time, 2 hours; nearby groups within 400 km and 3 hours joined): 77 warnings, 19:52Z Dec 5 to 10:30Z Dec 6 (1:52 PM CST to 4:30 AM CST), box 101.47W to 90.15W, 31.22N to 36.50N. Left out and named: the Georgia warning (FFC 35, 10:45 to 11:15Z, a separate morning storm). Most in effect at once: 12, at 00:13Z (6:13 PM CST).
- Loading the whole day live takes about 4 seconds (78 lifecycle requests, 6 at a time). The event ended minutes before it was loaded: scans of the last 15 minutes are not called missing (they may not be archived yet), and the load is marked `ongoing` so the piece says "as of" its load time.
