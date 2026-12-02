# Weather Spectrum Studio: assessment and roadmap

Working plan for turning Studio into a full creative platform. Updated as milestones land.

## 1. What exists today

**Rendering engine** (`src/studio/canvas.js`)
- A shared Canvas 2D renderer: map camera with Mercator projection, tile backdrops (Terrain, Night, Plain) with an LRU tile cache and pinned preloads, state outlines, Census city labels, layers, points, tracks, tags, header, footer and brand badge.
- Global frame and style state: `setFrame()` changes `H`, `MAP` and footer positions; `setStyle()` sets fonts, colors and sizes.

**Templates** (`src/studio/*.js`): each returns `{ title, duration, draw(ctx, t), script, preload, fileBase }`.

Videos (1080 x 1920):

| Group | Templates |
|---|---|
| Live | Warnings right now, One warning, Severe risk outlook, Storm reports |
| History | This day in weather history (tornadoes, Storm Events, hurricanes), Tornado tracks Reel |
| Statistics | Top 3 states, Busiest day, Where they happen in a month, Season sweep, Year vs year |

Graphics (1080 x 1350):
- Briefings: Warnings & advisories, Severe threat, Satellite, Tornado tracks. These have draggable callouts.
- Forecast posts: Severe risk, Rain totals, Flooding rain, Snow and ice, Highs and lows.

YouTube thumbnail (1280 x 720): made from any video at a chosen moment.

**Pipeline**
- `pacing.js` stretches each part so its script line can be read.
- `captions.js` splits lines into phrase captions with word-based timing.
- `record.js` makes the video: frame-by-frame H.264 through WebCodecs, falling back to a real-time MediaRecorder recording.
- `deliver()` saves on phones through the share sheet, with a "Save to phone" fallback.

**Data adapters**
- Live: NWS alerts, SPC outlooks, SPC storm reports, WPC products (NOAA map services), NWS point forecasts, GOES through NASA GIBS.
- Records: SPC tornado record (per-year files) matched to NWS DAT survey paths, Storm Events, HURDAT2 landfalls, IEM tornado warning archive, climatology files.
- Every template prints its source and issue time.

**Branding**: one brand (name, link, logo, colors) in localStorage (`src/brand/brand.js`). Text style (font, sizes, colors) is remembered separately.

## 2. Limits that block scale

1. **Fixed geometry** (solved for videos in milestone 8a). `videoLayout()` in canvas.js places each template's 1080-wide column and its map area for each shape; templates are unchanged. Graphics (posts and briefings) still use fixed layouts (8b).
2. **No scene model** (solved in milestone 6). Every template's `draw(ctx, t)` depends only on t, so scenes are an edit list over the template's own timeline (`scenes.js`): each script line's stretch is a scene, remapped in time. No template had to change.
3. **Camera baked in** (solved in milestone 7). The map renderer applies your framing (`setCamAdjust` / `viewCam` in canvas.js) to whatever camera a template asks for; callouts and labels placed outside the renderer use the same camera.
4. **Monolithic page.** `Studio.jsx` holds about 50 pieces of state. Undo/redo and saved projects need one project state (a reducer) that is split into data choices, user wording, design and export settings.
5. **Video only, no audio.** The encoder writes video only. Music and voiceover need WebCodecs `AudioEncoder` plus an audio track in `mp4-muxer`, mixed with `OfflineAudioContext`. Safari support must be tested, not assumed.
6. **One brand, in localStorage.** Brand kits (several logos, fonts, handles, caption style) belong in IndexedDB, which also holds saved projects and uploaded media.

## 3. Information architecture

```
Studio
  Video                                    Graphics
    History and engagement                   History and engagement
    Current and breaking                     Current and breaking
    Forecasts and briefings                  Forecasts and outlooks
                                             YouTube thumbnails
  Editor: library | preview + timeline | properties
  Properties: Content, Script and captions, Map, Text style, Branding, Export
```

Future additions to the library:
- My projects.
- Brand kits.
- Media (your clips, photos, music).

## 4. Design system

- Dark editor chrome (slate 950/900), sky accent for selection, the site spectrum gradient only on primary export buttons.
- No decorative icons, eyebrow labels or gradient text.
- One control vocabulary: chips for choices, selects for long lists, collapsible sections for progressive disclosure, a single primary action at the bottom of the properties panel.
- The preview is always the largest thing on screen and fits the window height.
- Data controls are separated from design controls, so a styling change can never alter what the map shows.

## 5. Data integrity rules (non-negotiable)

- Data, wording and design are kept apart in state. Your own wording (script edits, headlines, callouts) is marked as yours and is never saved as data.
- Every frame carries its source and issue time. Preliminary, forecast and observed data are labeled as such.
- Missing or stale data shows an error or a warning; nothing is filled in.
- Captions made from the script are called that, never a transcription. Real transcription, if added, is labeled separately.
- Camera and styling controls never change geometry, values, colors of risk categories or legends.

## 6. Roadmap

Each milestone is built, tested in headless Chrome against every template, previewed, then pushed with approval.

| # | Milestone | Status |
|---|---|---|
| 1 | Editor shell: Video and Graphics studios with categories, three-panel layout, collapsible properties, a timeline with script and caption tracks (click to jump), and caption files (.srt, .vtt) | Done, tested |
| 2 | Project state: split Studio into modules, one project reducer, undo/redo, autosaved projects in IndexedDB, "My projects" | Done, tested |
| 3 | Brand kits: several kits; brand name and handle; main logo and small mark; faint watermark; colors, text colors and an uploaded font; default map, header and captions; social handles; applied by picking a kit (undoable, kept in projects). Intro and outro preferences come with scenes (6) | Done, tested |
| 4 | Captions editor: edit any caption's words and start/end times, turn single captions off, add your own, drag captions on the timeline (move or resize), styles (box, outline, shadow, highlight), size, place (bottom or top of map), color; caption files follow the edits; edits kept in projects and undo, caption style in kits | Done, tested |
| 5 | Audio: music and voiceover upload, microphone recording while the video plays, volume, song start, fades, repeat, music lowered under the voice, voice clip dragged on the timeline with waveforms; mixed into the MP4 as AAC (WebCodecs) or recorded with the video where the browser can't encode; files kept in this browser with saved projects; captions lined up with the voice's spoken parts (found by pauses, not transcription) | Done, tested |
| 6 | Scenes: each script line's part of the template's own animation is a scene; reorder, copy, remove, lengthen (never shorter than its narration), transitions (cut, crossfade, fade to black), intro, title and outro cards on your branding; scenes row on the timeline, scene pictures, play one scene; script, captions and audio follow; kept in undo and projects. Built as an edit list over the template's timeline, so every template has scenes without being rewritten and each scene shows exactly its data | Done, tested |
| 7 | Camera: Frame the map (drag to move; wheel, pinch or buttons to zoom) for graphics and for each video scene; a scene keeps the template's camera, adjusts it, or moves between your own start and end views (smooth or steady); everything on the map goes through the camera drawn, so data and labels stay in place; map imagery for your framing downloads before a video is saved; kept in undo and projects | Done, tested |
| 8a | Video shapes: vertical 9:16, landscape 16:9 (YouTube), square 1:1, portrait 4:5 for every video template. The template's title and numbers column is placed and scaled as one piece; the map gets its own area (beside the column, or between title and numbers) and its camera is fitted to it; templates without a map are scaled whole. Captions, badge, credit, watermark, scenes, cards and camera follow; thumbnails now come from the landscape frame; shape kept in projects and undo; phone-app safe zones on vertical only | Done, tested |
| 8b | Graphic shapes: forecast posts and briefings in portrait 4:5, square 1:1, vertical 9:16 for stories (clear of the story apps' bars) and landscape 16:9 (map left, title and facts right); the map gets the room each shape has; callouts, framing and labels follow; shape kept in projects | Done, tested |
| 8c | Map detail: interstates, US and state routes (Census TIGER/Line 2025, simplified and split into squares a map loads as needed) with route shields, and towns of 300 to 9,999 people, appearing as the map zooms in; roads under the weather data, shields and labels kept off each other, the caption, badge and credit; credited when shown; on/off in the Map panel | Done, tested |
| 8d | Warning on radar (graphic): a warning's outline over the scan from the nearest NEXRAD site (live: the newest scan; past tornado warnings by day: the scan at issue time, from April 2020), reflectivity alone or with velocity (side by side or stacked to fit the shape), each panel naming its radar, product, tilt and scan time with its color scale; NOAA Level III files drawn bin by bin in the official colors, sharp for the exact view; roads and towns over the radar. Also as a video: the camera eases in to the warning and the last 10 real scans play twice (past warnings: centered on the issue time, the outline only from the first scan after it), reflectivity or velocity | Done, tested |
| 9 | Your layers: text, boxes, circles, arrows and images on any video or graphic; select, drag (snapping to the middle, edges and other layers, with guides), resize by the corners, arrow ends; forward and back, copy, hide, delete; color, outline, fill, opacity, shadow; on videos, the seconds each shows; measured on the map when placed on it (so they stay on the map in any shape); never in the saved file's outlines; the map and data stay locked; kept in undo and projects (images in this browser) | Done, tested |
| 10 | Thumbnail creator 2: four layouts (left, center, split, bottom band), second line, big number, outline, shadow, caps and headline color, your photo as an inset or the background, and the thumbnail at YouTube's small sizes to check it reads | Done, tested |
| 11 | Your footage: add a clip as its own scene (trim start and end, fill or fit, its sound on or off) or as a picture-in-picture layer; clips play in the preview and are drawn frame by frame into the saved video with their sound in the mix; kept in saved projects | Done, tested |
| 12 | Several at once: this video in other shapes; this graphic in every shape (one zip); today's forecast set (severe, rain, flooding rain, snow and ice, highs and lows, in one zip). Pieces with no data today are skipped and named; what you had on screen comes back after; phones share them together | Done, tested |
| 13 | Custom forecasts: a third studio for drawing your own forecast on a real map. Thirteen templates on one engine; geographic drawing (areas, freehand, smooth contours, lines, arrows, circles, points, labels, fronts, isobars, pressure centers); categories and a legend built from them; issue and valid times with time zones; "Independent forecast" on every image; optional official reference layers; GeoJSON in and out; next-forecast copies and your own templates. Details, tests and limitations: docs/custom-forecasts.md | Done, tested |

## 7. Dependencies and costs

- All processing stays in the browser: no new servers, storage or paid services.
- IndexedDB holds projects and media locally. Cloud sync is left for the account system in the paywall plan (R2 for media, D1 for project metadata), and costs will be estimated before anything is built.
- Browser limits:
  - WebCodecs H.264 encoding works in Chrome, Edge and recent Safari. Firefox falls back to WebM recording.
  - Audio encoding support differs by browser and will be tested per browser.
- In-browser speech transcription (a Whisper model) adds a download of 40 to 150 MB. It stays optional and is labeled when used.

## 8. Regression testing

- Headless Chrome (CDP) runs through every template:
  - each loads without an error,
  - frames are captured at fixed times,
  - the script exists.
- Live data uses fixture responses, so the results can be repeated.
- Export checks:
  - a short MP4 encode,
  - PNG saves,
  - the thumbnail,
  - caption files.
- Layout checks at desktop (1400 px) and phone (390 px) widths.
- Each milestone gets a full build and a preview before it is pushed.
- Technical audit (December 2026): memory, speed, cleanup, saved projects, reference layers and exports, with before-and-after numbers and the tests that guard them: docs/studio-audit.md.
