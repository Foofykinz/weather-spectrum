# Memory and performance (production hardening, milestone 9)

December 7, 2026. What holds memory, what was changed, and what was measured. Earlier Studio work is in docs/studio-audit.md (undo history, render times) and docs/production-hardening-progress.md (Outbreak Replay export time).

## What holds memory

| Cache | Where | Budget on a computer | What happens at the budget |
|---|---|---|---|
| Decoded audio | Studio.jsx (budget.js `AUDIO_BUDGET`) | 96 MB | Sounds not in the piece go first; loaded again from the project when needed |
| Layer pictures | Studio.jsx (`IMAGE_BUDGET`) | 192 MB | Pictures not in the piece go first |
| Forecast reference layers | useForecast.js (`REFERENCE_BUDGET`) | 96 MB | Least recently used first |
| Map panel data, twice | composition/mapData.js (`MAP_DATA_BUDGET`) | 96 MB each | Least recently used first, never what's on screen |
| Map panel drawings | composition/render.js (`MAP_PANEL_BUDGET`) | 160 MB | Panels not drawn this frame first |
| Statistics year records | stats/store.js (`STATS_BUDGET`) | 48 MB | Least recently used first |
| Outbreak Replay radar tiles, compressed | outbreak/radar.js (`OUTBREAK_TILE_BUDGET`) | 160 MB | Oldest first; downloaded again if needed |
| Outbreak Replay radar tiles, decoded | outbreak/radar.js (`OUTBREAK_DECODED`) | 320 bitmaps (about 84 MB) | Least recently used first, never an export frame's |
| Undo history | undoHistory.js | 48 MB, 100 steps (always 5) | Oldest steps first. **Not scaled**: smaller would mean fewer undo steps |
| Radar page scans | RadarMap / GLRadarLayer | the loop's frames | Released with the layer |

Together, the scaled caches can hold about 940 MB on a computer. Each budget only ever drops what isn't in use.

## Changes

**Budgets follow the device's memory** (`src/studio/budget.js` `memoryScale()`). Chromium browsers report the device's memory (`navigator.deviceMemory`, 0.25 to 8 GB, rounded). With 8 GB or more the budgets are as above; with 4 GB, half; with 2 GB or less, a quarter. Safari and Firefox don't report memory, so a touch-screen phone or small tablet gets half and anything else the full size. That's our own rule of thumb, not a browser limit. Decoded radar tiles never go below 128 (two frames' worth, about 47 tiles each, with room to spare). Effect: on a smaller device, things not in use are loaded again sooner; nothing in use is let go.

**Video encoding: a deadline on backpressure, and the encoders always closed** (`src/studio/record.js`).
- Each frame already waited for the encoder's queue to drain (at most 6 frames, or 10 audio pieces), but the wait had no end, and neither did `flush()`. If the encoder stopped (a hung hardware encoder, or a GPU process that went away), the export waited forever.
- Now a queue that hasn't moved for 30 s, or a flush that doesn't finish in 30 s, is an error that says so.
- An encoder error, a frame that couldn't be made, or cancelling used to leave the encoders open (a hardware encoder is a limited resource) and could report "InvalidStateError" instead of the real cause. Now every way out closes both encoders and every video frame, and reports the encoder's own error.

**Radar on the GPU survives a lost graphics context** (`src/radar/gl/GLRadarLayer.js`, `RadarMap.jsx`). The browser can take the context away at any time: the GPU resets, a phone reclaims memory in the background, or too many contexts are open and it drops the oldest. Before, the radar went blank for good, with no message, and a layer that couldn't get a context at all crashed while being added. Now:
- The layer keeps the context restorable and stops drawing.
- When the browser gives it back, the layer rebuilds its program and textures from the scans it holds and redraws the same picture.
- If the context isn't back within 5 s, or there was none to begin with, GPU drawing is marked unavailable for the page session and the scan is drawn on the CPU. That path draws sharply from the same scan data, so no detail is lost.

## Measured

**Outbreak Replay tile cache** (`scripts/e2e/memory-budgets.mjs`). The December 5-6 replay, moved through start to end in 73 steps, each waiting for its tiles, in desktop Chrome on this computer. The second run had the browser report 2 GB (`navigator.deviceMemory`), as a 2 GB Android phone's Chrome does.

| | Computer (as is) | Reporting 2 GB |
|---|---|---|
| Budget scale | 1 | 0.25 |
| Tiles downloaded | 4,708 | 4,708 |
| Compressed tiles kept | 4,708, 68.9 MB | 2,547, 40.0 MB (the budget) |
| Decoded tiles kept | 320, about 84 MB | 128, about 34 MB |
| The two together | about 153 MB | about 74 MB |
| JavaScript heap after collection | 21.9 MB | 22.1 MB |

Moving forward through the replay downloaded nothing extra at the smaller budget. Going back over a stretch already seen would download those tiles again. Tiles live outside the JavaScript heap (in blob storage and as bitmaps), which is why the heap doesn't change. The sizes are the store's own counts (compressed bytes; decoded at 256 x 256 x 4 bytes), not the browser process's memory. The run times (253 s and 197 s) mostly reflect the network, not the budgets.

**Encoder and GPU changes.** Correctness, not speed. The video export suites (composition-e, composition-f and video-large, which includes 4K) pass with the real encoder. `scripts/e2e/radar-gl.mjs` loses the context with the browser's `WEBGL_lose_context` extension: restored, the picture is identical (6,823 radar pixels before and after); not restored, the scan is drawn on the CPU 5 s later and the page keeps working. Against the old code the same test fails: the radar stays blank after the restore. The encoder deadline and cleanup are tested with a fake encoder in `scripts/test-studio.mjs`, which fails on the old error handling.

## Not changed (and why)

- **The finished video is held in memory** (the MP4 is assembled in memory, then copied into a Blob): about two to three times the file's size at the end. At 4K (24 Mbit/s) that's about 3 MB per second of video for the file itself. Writing to disk as it goes would need the File System Access API, which only Chromium on computers has. Left as is; worth doing if long 4K videos become common.
- **2D canvases losing their memory** (Chrome can discard a background canvas's pixels and fires `contextlost` on it). Studio's preview is drawn again from the document whenever something changes or plays, so a discarded canvas comes back then; until then it can show blank. Not handled separately.
- **Phones:** none of this was tried on a phone. Reporting 2 GB in desktop Chrome shows that our caches stay within their scaled budgets, not how a phone's browser behaves near its own limits.
