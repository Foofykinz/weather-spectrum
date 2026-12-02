# Studio technical audit (December 2026)

A review of Weather Spectrum Studio before the next major phase (the object-based design canvas, then shared accounts and cloud projects). It covers memory, rendering speed, cleanup of files and players, data integrity, reference layers, saved projects and exports. Verified problems were fixed; everything else is written down with a recommendation.

Status: done, December 1, 2026.

## 1. Summary

| Area | Before | After |
|---|---|---|
| Undo history, 40 edits to a large forecast (300 areas, 90,000 points, 2 MB) | 82 MB held, +87 MB of memory | 2.3 MB held, +3.4 MB of memory |
| Each Studio update with that forecast open | 11.9 ms (p95 14.4 ms) | 4.1 ms (p95 4.4 ms) |
| Dragging a point on that forecast, per move (incl. two painted frames) | 96 ms (p95 111 ms) | 67 ms (p95 69 ms) |
| Undo to the next painted frame | 141 ms (worst 284 ms) | 113 ms (worst 174 ms) |
| Decoded sound kept after trying 5 songs | 5 songs, 165 MB | 2 songs, 66 MB (budget 96 MB) |
| Clip players kept after adding and removing 5 clips | 5, each holding its file | 0 |
| WPC rainfall download (days 1-5 / day 1) | 8.1 MB / 4.2 MB | 3.5 MB / 1.8 MB |
| Studio code downloaded on opening Studio | 442 KB (147 KB compressed) | 402 KB (136 KB compressed) |
| Saved "Warning on radar" projects | Lost the source, date, warning and panels | Kept and restored |
| Reference layers | Could stay "Loading" forever; Refresh could be overwritten by an older load; every radar visited kept | 45 s limit; Refresh wins; within a memory budget |
| Forecast image with a reference layer still loading | Saved without it, silently | Not saved until it loads (or is left out), with the reason |

Video playback was already smooth (59 frames a second, 3.6 ms per update) and is unchanged (59 frames a second, 3.2 ms).

## 2. How it was measured

- `scripts/e2e/audit-bench.mjs <scratch> [history|render|media|all] [--json file]` drives Studio in headless Chrome (the same harness as the other browser tests) and prints numbers. The table compares the code before and after on the same computer (Windows 11, Chrome, Vite dev server), in the same session. Absolute times depend on the computer; compare runs on one machine.
- Memory is the JavaScript heap after two forced garbage collections (Chrome DevTools Protocol). Decoded sound lives outside that heap, so it's counted directly from the buffers kept.
- "Held by undo" counts each stored string once, since steps share strings.
- Download sizes are bytes transferred (compressed), from `curl --compressed` against the live NOAA service on December 1, 2026; they change with the weather.
- Bundle sizes come from `npx vite build` (client build only).

The large forecast is the one the existing performance test uses (300 areas of 300 points each). Real forecasts are usually far smaller; it's the worst case worth planning for.

## 3. Findings and changes

### 3.1 Undo kept a full copy of everything per step (fixed)

**What:** the whole editor snapshot (data choices, wording, design, layers and the custom forecast) was turned into one JSON string on every update, and each undo step kept a whole string. With a 2 MB forecast, 100 steps (the limit) could hold about 200 MB, and every update spent about 8 ms making the string, even updates that changed nothing (a panel opening, a setting).

**Change:** `src/studio/undoHistory.js`. A snapshot is now an "entry": the small parts as one string, and the forecast's shapes and your layers as one string per item. An item's string is made once per item and shared by every step that still has it, so a step holds only what changed. Change detection compares strings that are usually the very same object, which is instant. The history also has a memory limit (48 MB; the oldest steps go first, the newest 5 always stay) on top of the 100-step limit.

This works because shapes and layers are never changed in place: an edit always makes a new object. The map renderer's caches already depend on that rule. `migrateForecast` now keeps a shape object as it is when it already has an id (it used to copy it), so a restored step keeps sharing.

Saved projects are written from the same entry, so what's saved is exactly what undo sees. Nothing about the stored project format changed.

**Tests:** `scripts/test-studio.mjs` (exact round trips including key order, fresh copies, change detection, sharing, trimming); `scripts/e2e/studio-audit.mjs` (12 edits to a big forecast are 12 steps under 60 KB each; undo and redo give back the forecast exactly; Ctrl+Z).

### 3.2 Decoded sound was never let go (fixed)

**What:** every music or voice file you tried was decoded and kept for the rest of the session. A 90-second song is 33 MB decoded; a 3-minute one 64 MB.

**Change:** a memory budget (`src/studio/budget.js`, 96 MB for decoded sound). The music, voiceover and clip sound in use are always kept; others go oldest first once the budget is full. If an undo brings back an earlier song, it's decoded again from this browser's storage.

### 3.3 Video clip players and picture files were held after use (fixed)

**What:** each clip you added got a hidden video player holding its file; removing the clip left the player and file in memory until the page closed. Pictures for layers and thumbnails were opened through links that were never closed.

**Change:** players whose clip is no longer in a scene or layer let go of their file; all players let go when Studio closes; a clip still in use gets its player ready ahead of time (so an undo that brings it back plays at once). Picture links are closed as soon as the picture has loaded. Layer pictures nothing uses go once their budget (192 MB decoded) is full.

**Tests:** `studio-audit.mjs` (a removed clip lets go; undo brings it back playable; sound stays within budget; an earlier song decodes again after undo).

### 3.4 "Warning on radar" projects lost their warning (fixed, data integrity)

**What:** the saved project left out the radar choices (in effect now or a past warning, the date, which warning, one panel or two, the loop's product). Reopening a project about a past tornado warning showed whatever warning was in effect now.

**Change:** they're saved and restored. If the warning picked before is no longer in effect (or isn't in the record for that date), the panel now says so instead of quietly showing the first one in the list. Older projects without these choices open as before.

**Tests:** `studio-audit.mjs` (save a past warning with both panels, reload, reopen: date and panels back).

### 3.5 Reference layers (fixed)

**What:**
- A reference layer that never answered stayed "Loading..." for the rest of the session and couldn't be retried without Refresh.
- After Refresh, an older load still under way could land afterwards and replace the newer data.
- Every radar the map had been near stayed in memory (each scan picture is about 4 MB plus its range bins).
- An error from a radar the map had already moved away from could show against the radar now in use.

**Change** (`useForecast.js`): a 45-second limit, after which it says so and can be tried again; loads started before a Refresh are set aside; loaded layers stay within a memory budget (96 MB), the ones on now always kept and the least recently used let go; status messages only come from the layer and radar actually shown.

### 3.6 A forecast image could be saved without a reference layer you'd asked for (fixed, export accuracy)

**What:** with a reference layer set to "In the saved image" but still loading, Save image saved without it, and nothing said so. The image's credit line was still honest (it only credits what's drawn), but it wasn't what you asked for.

**Change:** saving waits: "… is still loading. Wait for it, or turn off "In the saved image" for it." A layer that couldn't be loaded at all is named after saving ("Not in the image: …"). The every-shape zip skips with the same reason.

**Tests:** `studio-audit.mjs` (holds the SPC request open and checks saving waits with the reason).

### 3.7 Downloading far more detail than exists (fixed, server-side filtering)

**What:** WPC products (rain totals, flooding rain, snow and ice, and their reference layers) came from NOAA's map service with its default coordinates of about 15 decimal places, which is noise below a millimetre.

**Change:** the query asks the service to round to 5 decimal places (about 1 m), far finer than the 2.5 km grids these areas are drawn from, so nothing visible changes. Rain, days 1-5: 8.1 MB to 3.5 MB downloaded (and about half the memory and parsing).

### 3.8 Loading code before it's needed (changed)

The video encoder (`record.js` with `mp4-muxer`) now loads when you first save a video, and the brand kit editor when you first open it. Studio's code on opening went from 442 KB to 402 KB (147 KB to 136 KB compressed); the encoder (35 KB, 11 KB compressed) and the editor (11 KB, 3 KB compressed) arrive only when used. The bigger parts (the map renderer, templates, the forecast editor) are used as soon as Studio shows anything, so splitting them further would only move the wait.

## 4. Reviewed and left as they are

| Area | Finding | Recommendation |
|---|---|---|
| Map tile cache | Already bounded (240 tiles, about 60 MB, plus the current video's tiles) | Keep |
| Map renderer | Each graphic rebuild makes three map-size canvases (about 3.4 MB each at 1080 x 790) plus one per layer, and keeps up to 24 drawn radar views (about 80 MB at most) per renderer. Old ones are freed with the graphic. | When the canvas's map panel draws into any area (D1), pool these canvases and cap radar views by bytes across renderers |
| Undo redraw | The remaining ~110 ms per undo on the 2 MB forecast is redrawing 90,000 points, not the history | Fine for real forecasts; the canvas can redraw only the elements that changed |
| Project list | Opening "Projects" loads every project in full (including forecasts) to show names and pictures | With cloud projects, keep a small index (name, dates, picture) apart from the body; IndexedDB can do the same |
| Outline files | Alert briefings download every county (3.4 MB) and zone (2.7 MB) outline | Split by state, or serve only the outlines asked for from a Cloudflare Worker |
| Tornado warning archive | A year of tornado warnings comes whole from the IEM archive (already filtered to tornado warnings by the server) | Fine; a cache of past years on Cloudflare would make it faster and kinder to IEM |
| Video encoding | The MP4 is put together in memory (`ArrayBufferTarget`); a 60-second 1080 x 1920 video is about 60 MB | Fine for shorts; for long videos, stream to a file (`FileSystemWritableFileStream`) |
| Saved files | Media nothing saved uses is deleted after an hour, when Studio opens | A second Studio tab open for over an hour with unsaved files can have them deleted by the first; rare, worth a note when accounts arrive |
| Radar decoder | Used by most radar pieces and reference layers | Already in its own worker; not worth splitting further |

## 5. Ready for the canvas and for accounts

Nothing for those phases was built. These choices make them easier:

- **Elements and undo.** The canvas plan keeps a composition (a list of elements) in the project snapshot. If elements follow the same rule as shapes and layers (an edit makes a new element object), `undoHistory.js` can store them per element by adding one line to `encodeSnapshot`, and undo costs only what changed.
- **Budgets.** `budget.js` is general: element images, fonts and map panels can use the same "in use is kept, the rest within a budget" rule.
- **Saved projects.** The format and `SNAPSHOT_VERSION` are unchanged. For cloud storage, keep the small index (name, dates, picture) apart from the body, refer to media by id (a content hash later lets the cloud skip uploading the same file twice), and keep `migrateSnapshot` as the one way old projects come forward.
- **Reference layers** keep their source and issue time with the data, so a map panel bound to one can carry its own credit, as the canvas plan requires.

## 6. Remaining limitations

- The memory budgets are estimates (picture size times 4 bytes, sound samples times 4 bytes); the browser's own copies aren't counted.
- The undo memory limit counts shared strings once, but a long string the browser has made twice is counted twice.
- Times in section 1 are from one computer; slower phones will be slower, in proportion.
- A reference layer that fails to load can be tried again with Refresh; it isn't retried on its own.
- The radar warning notice can't bring back a live warning that has ended; the project shows the first warning in effect now, and says so.

## 7. Tests

| Run | What it covers |
|---|---|
| `node scripts/test-studio.mjs` | Undo history and budgets (11 tests) |
| `node scripts/test-forecast.mjs` | Custom forecast rules (37 tests) |
| `node scripts/e2e/studio-audit.mjs <scratch>` | What this audit corrected, in the browser |
| `node scripts/e2e/audit-bench.mjs <scratch>` | The numbers in section 1 |
| `scripts/e2e/forecast-m1.mjs` … `forecast-m6.mjs`, `forecast-seo.mjs` | The existing regression suite (README.md) |

Results on December 1, 2026, after the changes: `test-studio` 11 of 11, `test-forecast` 37 of 37, the browser regression suite (forecast-m1 to m6 and seo: every Studio template, PNG and MP4 saving, live NOAA reference layers, projects, phones, landing pages) 160 passed and none failed, `studio-audit` 15 of 15.
