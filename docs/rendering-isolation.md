# Rendering isolation (production hardening, milestone 11)

December 7, 2026. Studio draws everything through `src/studio/canvas.js`, which keeps its drawing settings in module-level variables. This maps that shared state, says which renders can overlap, and records the two interferences found, both fixed and each with a test that fails without the fix.

## What canvas.js shares

| State | Set by | What it is |
|---|---|---|
| `H`, `FW`, `FOOT_Y`, `CREDIT_W`, `FOOT_IN_MAP`, `STATE_LABELS`, `COL`, `COL_WHOLE`, `HEAD_H`, `BELOW_Y`, `BELOW_H`, `CARD_Y`, `BAR`, `US_CAMERA` | `setFrame(kind)` (video, post, briefing, forecast) | The frame's size and layout |
| `graphicFormat` | `setGraphicFormat` | A graphic's shape |
| `videoFormat`, `videoNoMap` | `setVideoFormat` | A video's shape |
| `PR` | `setPixelRatio` | Pixel ratio: 1 for the preview and normal files, 2 while a large image or video is made. Map caches and the map imagery's level follow it |
| `S` (style, fonts, caption position, accent) | `setStyle` | The piece's look |
| `LABELS` | `setMapLabels` | Names and tags on the map (off for a thumbnail's map) |
| `ROADS`, `roadViews` | `setRoads`; preloading a piece | Roads and towns |
| `camAdjust` | `setCamAdjust` (a framed post, scenes) | Your framing on top of the template's camera |
| `camLog` | `collectCams(run)` | Cameras drawn while gathering what to download |
| `tileImages`, `pinned`, `pending` | drawing; preloading | Map tiles (at most 240 plus the open video's), shared by every map |
| `countyLines`, `cities`, `towns`, `siteLogo` | first use | Loaded once, never changed after |

**Synchronous uses are safe.** JavaScript runs one task at a time, so a function that sets this state, draws and puts it back without an `await` in between can't be interrupted. That covers `renderThumb`, the per-shape layouts (`camIn`, `partsIn` with try/finally), `collectCams`, `drawAt` itself, and scenes' camera framing. Load-once data and the tile cache are shared on purpose.

**What can overlap:** saving a video or a large image. Both `await` (tiles, radar, video clips, the encoder) while the editor stays usable: you can scrub, edit, and add media. Meanwhile the preview redraws (its effect, a tile arriving, a clip loading) on the same canvas the file is being drawn on, with the same settings.

- **The file's pixels:** safe. Each frame or image is captured synchronously right after the export's own last draw: `new VideoFrame(canvas)` follows the frame's draw with only microtasks in between, and `toBlob` copies the canvas when it's called. A preview draw in between is drawn over.
- **Settings:** the preview's `drawAt` sets the same frame and style the export uses, and puts `camAdjust` back. The export's per-frame draw sets its own clock and mode. A forecast (whose "kept out of the file" layers depend on `video.mode`) is only ever an image, and each draw of the image sets the mode again.

## Interferences found and fixed

**1. Video clips in a saved video showed the preview's moment.** While a video is made, it draws clips from its own freshly loaded players (`exportEls`). But `ensureClip`, which both the export and the preview used to find a clip's player, returned those players to the preview too, so moving the preview seeked the players the video was being made from. Measured (`scripts/e2e/render-overlap.mjs`, timeline scrubbed between 1.0 and 1.5 s while saving): **7 of 59 frames with the clip showed it at 1.0 or 1.5 s** instead of their own moment. Most likely during an Outbreak Replay, whose frames wait up to 15 s for radar and tiles after their clips are placed.

Fixed in `Studio.jsx`: drawing still uses the export's players while one is made (`ensureClip`), but positioning clips is split. The preview positions only its own players (`previewClip`); the export only its own (`syncClips(t, true)`). After: 59 of 59 correct while scrubbed 145 to 167 times.

**2. A thumbnail edited while a large video was made came out at double scale.** `renderThumb` draws the video's frame into its own canvas at the normal size, but used the global pixel ratio, which is 2 during a large export. The thumbnail preview (redrawn on every edit and every move of the playhead), and a thumbnail saved then, were wrong.

The obvious fix, setting the ratio to 1 for the thumbnail and back, would have made the export's map caches resize and start over (`fitCaches`), throwing away its sharp radar views mid-export. So the thumbnail waits instead. While the pixel ratio is raised it isn't drawn; it's drawn as soon as the export ends. "Save thumbnail" stays available, says it will finish once the video is made, and does. Tested: the headline changed during a large export leaves the thumbnail untouched, and the thumbnail drawn afterwards is identical to one made at the normal ratio. Without the wait, the test fails.

## Parity

The 48-frame render parity set (`scripts/e2e/render-parity.mjs`: three history videos at three moments and three custom forecasts, four shapes each), captured from HEAD before this change and compared with it: **48 of 48 identical, 0 pixels different.**

## Not changed (and why)

- **The state itself stays module-level.** Turning canvas.js into instances (one per render) would touch every template and every drawing function: a rewrite the plan rules out. The shared state is only dangerous across an `await`, and the two places where that caused a real problem are fixed. The table above is the map for future work: anything that sets one of these and then awaits needs the same care.
- **The preview still draws on the export's canvas during an export.** It's always drawn over before a capture, so it costs a little time but never changes the file. Stopping the preview during exports would make the editor feel frozen.
- **Map caches are shared between the preview and the file.** They are keyed by view and size, and the export draws them again for its own views; they also make the export faster.
