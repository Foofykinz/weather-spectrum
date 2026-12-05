# Studio compositions: architecture

How a composition is stored, changed, undone, migrated and drawn. Grows with each milestone of docs/studio-platform-plan.md. Code: `src/studio/composition/`.

## Document (`document.js`)

```
{
  schema: 1, id, name, kind: 'graphic' | 'forecast' | 'video', created, updated,
  canvas: { w, h, format: '9x16' | '16x9' | '1x1' | '4x5' | 'thumb' | 'custom', background },
  elements: [ element, ... ],            // drawing order: later on top
  variants: { format: { size: [w, h], boxes: { elementId: box } } },
  maps: { linkId: { view } },            // linked cameras (Milestone C)
  bindings: { id: binding },             // data bindings (Milestone C)
  assets: [ { id, kind, name } ],        // references; the files live in the asset store
  brand: { kitId, overrides },
  scenes: [], timeline: { duration }, captions, audio,   // Milestone E
  integrity: { independent, issued, validFrom, validTo, tz },
  export: { format, background, scale },
}
```

Element (every type):

```
{ id, type, name, box: { x, y, w, h }, rotation (degrees), opacity, locked, hidden,
  parent (a group's id or null), time: { from, to } | null (videos), style: {...}, ... }
```

| Type | Own fields |
|---|---|
| `text` | `text`; style: font, size, weight, color, align, valign, lineHeight, letterSpacing, case, fill, padding, radius, stroke, strokeW, shadow, fit (`wrap`, `shrink`, `none`) |
| `rect`, `ellipse` | style: fill, gradient, stroke, strokeW, radius, shadow |
| `line` | `points` (fractions of the box, tail to tip); style: stroke, strokeW, head, tail (`arrow` or `none`), dash, shadow |
| `image`, `clip` | `asset` (an asset id); style: fit (`cover`, `contain`, `fill`), focus, radius, stroke; clips: trimIn, sound |
| `map` | `map`: view (lon/lat box), basemap, look, layers, link, labels, roads; style: radius, stroke |
| `credit`, `validity`, `designation`, `legend` | `source` (what they're bound to); protected (see below) |
| `group` | none: its members point to it with `parent` and follow it in order |
| `template` | `template` (a template id): a template's whole graphic, drawn by the template until it's converted (Milestone D) |

Units are canvas pixels of the composition's own size. Custom sizes are limited to 64 to 4,096 pixels a side and 9.4 million pixels in all (`validSize`): what browsers reliably allow for a canvas and for H.264 encoding.

Kept out of the document: selection, tools, pointer state, viewport zoom, loading states, decoded media, caches, open panels. Never: DOM objects, canvases, players, promises, callbacks.

## Changes (`commands.js`)

`applyCommand(doc, cmd)` returns a new document; untouched elements keep their objects (structural sharing); a command that changes nothing returns the same document. Commands: `add`, `update`, `updateMany`, `remove`, `move`, `setBox`, `order` (front, back, forward, backward), `group`, `ungroup`, `duplicate`, `setCanvas`, `setVariantBox`, `setMeta`, `setIntegrity`, `setBinding`, `setAssets`.

Protected elements (`credit`, `validity`, `designation`) can be moved and restyled; removing or hiding them, or fading them under 60% opacity, throws `CommandRefused` with the reason to show.

## Geometry (`geometry.js`)

Rotation-aware corners and bounds, hit testing (lines by distance, ellipses by shape, topmost first, hidden and locked skipped, through groups), marquee, align, distribute, snapping to the canvas and other elements, handle resizing that keeps the opposite side fixed when rotated, rotation with 15° steps.

## Undo (`undoHistory.js`)

A snapshot's composition elements are stored one string per element object, like forecast shapes and layers; steps share unchanged elements. Limits: 100 steps; 48 MB, while always keeping the newest 5; an absolute 160 MB, past which fewer than 5 (at least one) are kept for exceptionally large documents.

## Migration (`migrate.js`)

Snapshot v1 and v2 (layers over a template) become v3, which carries a composition: a locked `template` element filling the canvas, then one element per layer in the same order. A layer's box (a fraction of the frame or of the template's map, different per shape) becomes canvas pixels in the project's shape, and its exact box in every other shape is stored as that shape's variant, so every shape looks as before. Arrows keep their tail and tip; pictures keep their proportions; video timing (`from`, `to`) is kept. Asset references are collected from layers, audio, the thumbnail photo and clip scenes. Ids come from the layers' own ids, so migration is deterministic, and the old snapshot is never changed.

Milestone B switches Studio's saved projects to v3; until then the migration is in place and tested, and Studio keeps saving v2.

## Rendering (`render.js`)

```
const rc = createRenderContext({ ctx, mode: 'preview' | 'export', time, format, resources });
const report = renderComposition(rc, doc); // { overflow: [{ id, lines }], missing: [{ id, what }] }
```

- Everything comes from the context: the canvas, the mode, the time, the shape and the resources (images, videos, map panels, template drawing, bound text, fonts). Nothing is read from or written to shared module state.
- The preview and every export use the same function. The editor draws selection, guides and safe zones afterwards, on top; they never reach a file.
- Protected information is drawn in a last pass, over everything.
- Text is never dropped: `wrap` draws every line (reported when it runs past its box), `shrink` brings the size down until it fits (to half at most).
- Groups' rotation and opacity apply to their members.

### Map panels

`createMapPanels({ states, data, accent, budget })` gives each map element its own isolated map renderer (`canvas.js createMapRenderer` with a `panel` option): its own area, camera, basemap, labels and cached canvases, and none of the shared layout (`MAP`, caption band, label switches, a template's framing). The camera is fitted to the panel's lon/lat view (`projection.js camForBox`), so resizing a panel refits the camera and never changes where anything is on the ground. Panels removed from the document let go of their canvases at the next frame; panels not drawn lately stay within a memory budget (160 MB by default). `ready()` loads what labels need before an export. Use one `createMapPanels` per composition being drawn.

Map panels don't rotate: a rotated map would make north misleading.

Existing templates still draw through the shared layout (`setFrame`); `canvas.js` takes that path when no `panel` is given, and render parity (`scripts/e2e/render-parity.mjs`) proves their output is unchanged.

## In Studio (Milestone B)

- Studio's state holds the composition (`cdoc`); saved projects are snapshot v3 with `composition` and no `layers`. Opening a v1 or v2 project runs `toSnapshotV3` with Studio's own layouts (`compEnv`: each shape's frame and the template's map area from `canvas.js graphicLayout` and `videoLayout`). Autosave stores it as v3 only after that has succeeded.
- The template's graphic is the locked `template` element; Studio draws it as before (`video.draw`), then your elements through `renderComposition` (the same call for the preview, PNG and video frames), then a forecast's protected overlay, captions, and (preview only) the editor overlay (`overlay.js`).
- The shape shown is the shape edited (`shapeNow`). A composition with nothing but its template takes the shape you're in as its own; elements added in another shape keep their exact box there and get a mapped box in the composition's own shape.
- Pointer: an element or a selection handle gets the pointer first; then briefing callouts; an empty spot starts a marquee (a click clears the selection). In custom forecasts, elements are picked with the Select tool; drawing tools keep the pointer, and the panel says so when elements exist.
- Keys (unless typing in a field): arrows nudge (Shift: 10 px), Delete, Ctrl+D, Ctrl+C, Ctrl+X, Ctrl+V, Ctrl+A, Ctrl+G and Ctrl+Shift+G, Ctrl+] and Ctrl+[ (Shift: to front or back), Escape. Undo and redo stay Studio's (Ctrl+Z, Ctrl+Shift+Z, Ctrl+Y); a drag is one step.
- Panel (`components/studio/composition`): the Add bar (it says why when adding isn't possible yet), the layer list (select, Shift to add, show or hide, lock, up and down) and the inspector (position and size in this shape, rotation, align to canvas; text, font, size, weight, alignment, case, fit, line height, spacing, color, background, padding, outline; fill or gradient, outline, corners; line color, width, arrowheads, dash; picture fit, focus, corners, border; clip start; opacity, shadow; when it shows in a video; arrange: order, duplicate, group, lock, hide, delete).
- Groups (QA ST-E01): a selected group gets handles on the box around its members (`groupOf` in editor.js). Resizing is always in proportion (`scaleMembers` in geometry.js: boxes, and the sizes in `SCALED_STYLE`, only in the composition's own shape); turning moves each member's middle round the group's and adds the turn to it (`turnMembers`). Not with a locked member; no turning with a map in it. Typed: `actions.setGroup(id, { x, y, w | h })`, `actions.turnGroup(id, deg)`.
- `keepRatio` on an element (`keepsRatio(el)`: its own setting, else true for image and clip): resize handles and typed W or H keep its proportions; Shift while dragging does the opposite.
- The element panel's "Layers" keeps `LayerList` (with `follow`) above the settings (`ws.studio.layersPinned`).
- Media: pictures and clips are referenced by asset id (`asset`); the media cleanup (`audio.js sweepMedia`) keeps every asset a saved composition uses.

## Workspace (Milestone B)

- **Viewport** (`components/studio/workspace/Viewport.jsx`): Fit (as before) or a zoom from 10% to 400% (buttons, Ctrl+wheel around the pointer, 100% = actual size); zoomed, the canvas scrolls inside the viewport and Space+drag (or the middle button) moves around. One element tree in both modes, so the canvas is never remounted. Rulers (canvas pixels) and a grid (54 px) are HTML over the canvas, never in a file. View zoom only changes the size on screen: the map's framing and the file are untouched (tested). Pointer positions go through the canvas's on-screen box, so editing is exact at any zoom (tested at 150%).
- **Panels**: the library and properties widths are dragged on their edges (200 to 420 px, 300 to 560 px) and remembered; the library collapses to a strip ("Expand canvas" or «).
- **Library** (`workspace/Library.jsx`): Templates (the catalog, searchable), Elements (design pieces from `composition/presets.js`, each tile drawn by the composition renderer: headline, subtitle, body text, box, panel, circle, arrow, divider, lower third, breaking banner, location label, callout, number badge, forecast card, branded header), Media (add an image or clip; files used in this project, to use again). Words and numbers in presets are typed by you; data-bound pieces come in Milestone C.
- **Element menu**: right-click an element (or a selection) for duplicate, copy, paste, group, ungroup, order, center on the canvas, lock, delete.
- **Phones**: the canvas stays in view; a bottom bar opens the library or the properties (and the export buttons) as drawers.

## Maps and data in Studio (Milestone C)

- **Map panels** (Elements > Maps: one map, two side by side, four, a region with a local inset): each is a `map` element with its own view (a lon/lat box from `forecast/model.js REGIONS`, or your framing), background (plain, terrain, night), labels, roads, and official products from `forecast/references.js` (SPC outlooks and probabilities, WPC rainfall, excessive rainfall, snow and ice, NWS warnings, NEXRAD radar at the nearest site, GOES satellite as the background), each with its opacity.
- **Move the map**: double-click a map (or the button) to move its geography: drag pans, the wheel zooms around the pointer, Escape or a click outside ends it; an amber edge marks it (preview only). The panel's box and its drawn geometry never change; only its view does. **Linked maps** (select two or more, "Link these maps") share one view and move together; Unlink in the inspector.
- **Data** (`composition/mapData.js`): one load per product shared by every panel (radar per radar site, so a panel never shows another site's scan); states loading, ready, failed (with the reason); a 45 s limit; automatic retries after 15 s, 60 s and 4 min, then only on Refresh; a refresh sets aside anything still loading; within a 96 MB budget, products not shown let go first.
- **Credits**: every map gets its own protected `credit` element bound to it (`source: { map }`), whose words are built from what the map actually draws: each ready product's credit with its issue time, the background imagery's credit, and Census when roads show. It can be moved and restyled, not deleted on its own; deleting the map takes it along.
- **Exports**: a product still loading blocks saving ("... is still loading on a map"); a failed product (or a forecast reference layer) gets a choice before anything is saved: try again, leave it out of this image, or cancel; the result says what was left out. Videos get the same checks.
- **Final-frame checks** (`composition/integrity.js`): before any image or video is saved, required information (your compositions' credits, valid times and designation, and every template's own credit) must be fully on the canvas, at least 16 px at 1080 wide (scaled to the shape), at least 60% opaque, at least 3:1 contrast against what is actually drawn behind it (sampled just before the protected pass), and not covered by anything you added. Problems are listed live in the panel (click one to select the element) and block the export with the reason.
- **Saved warnings and events**: a project's saved warning (Warning on radar, One warning) or history event that's no longer available is shown as unavailable with "Choose a warning" in the list; nothing is put in its place. Changing the date clears the picked event.
- **Wording**: SPC being unreachable is reported as unreachable, not as "no areas", and a failed request is no longer cached as an answer (Try again really tries again).
- **Weather values and tables** (`composition/bindings.js`; Elements > Weather data): a `value` element shows one official value (tornado, severe thunderstorm or flash flood warnings in effect, or all; SPC day 1 highest risk and tornado, wind and hail probabilities; a city's NWS forecast high or low for today, tomorrow or day 3) styled like text; a `table` lists NWS forecast highs or lows by city (rows, order). Words before and after and units are yours; the value comes from the source and can't be typed over (for your own numbers, use a text element). **Live** shows the newest value with its issue or retrieval time; **Pin this value** keeps exactly that value with its times (plain JSON in the project), shown the same on every reopen and credited as kept from then. A value that's loading or unavailable is said as such in the preview (never a zero or a stand-in: SPC probabilities that couldn't be loaded are unavailable, not 0%), listed before saving, and never exported. The first value or table adds one required **Data sources** credit, placed above the template's credit and built from every value's source and time.
- **Wording on any piece**: independent forecasts keep the forecast rules (no official alert names) in every text element you add; everything else may talk about real official products ("A Tornado Warning was issued by the NWS for Moore") but can't present itself as official or as made, issued, approved or endorsed by an agency (`forecast/integrity.js impersonationProblem`). Checked in text elements, your hook, titles, script and caption edits, title cards and thumbnail words; problems are listed and block saving.
- **Your forecast on a map** (Custom forecasts only; Elements > Maps): a map panel whose layer is this project's forecast (`map.layers: [{ forecast: true }]`), a second view of the same document, framed on its own (a region and a local inset, say). Its areas, fronts, lines, points and labels are drawn by the forecast renderer (`paintForecastAreas`, `drawForecastMarks`) into the panel, in its categories' colors. Drawing on the panel draws your forecast through that panel's view (`useForecast setTarget`), stored in lon/lat as always (a point clicked at −88, 41 is stored at −88.000002, 41.000002); the wheel and the Move tool over the panel change that panel's view only. It comes with its own **legend** (a `legend` element bound to the panel and the forecast: required, movable and restylable, gone with its map; horizontal or vertical) and its credit. The designation and times are added too when nothing else shows them (a custom forecast template already prints both, protected). One forecast document per project: every forecast panel shows the same forecast, so separate forecasts, categories or periods can't be mixed.
- **Forecast titles**: a title too long for one line goes to two lines sized to clear the designation badge; past two lines it's narrowed; no word is dropped.

## Templates as editable parts (Milestone D)

- **Customize layout** (Custom forecasts, in "Your elements"): `composition/convert.js forecastParts` breaks the forecast graphic into elements, each placed where the template draws it in the shape you're in (`layouts.js graphicLayout`): background (gradient), accent bar, title and second line (still the forecast's own words: `source: { forecast: 'title' | 'subtitle' }`), the map (a panel showing your forecast with its framing, map style and the reference layers set to be in the image), the legend (bound; its Size, layout and alignment in the inspector), the "Independent forecast" designation (a badge), the issue and valid times, your logo or name, and the credit (the independent-forecast line, imagery, and each product shown with its issue time). The template stops drawing itself; your own elements stay on top. Undo puts the template back.
- How close the parts look to the template (`composition-d.mjs`, plain map, pixels differing by more than 40 of 255): 4:5 3.0%, 1:1 3.8%, 9:16 2.1%, 16:9 1.6%. The differences: the times sit on one line (shrunk to fit) where the template uses two when long; the map panel's edge vignette; the badge's width is estimated from its words.
- The data stays bound and the rules stay on: drawing on the customized map stores lon/lat (tested after moving and resizing it), the forecast's checklist still blocks saving until it's finished, and the required pieces are checked on the final frame.
- **Every shape at once**: customizing in one shape lays out the other three too, each as its template arranges it there (stored as that shape's variant, with its own type scale `variants[f].k`), so switching shape after customizing looks like that shape's template (measured: 1:1 3.8%, 9:16 2.1%, 16:9 1.6%); adjusting one shape never moves another.
- **Forecast posts as parts** (Graphics: severe risk, rain totals, flooding rain, snow and ice, highs and lows): `posts.js makePost` now also returns its `parts` (title, second line, map layers, points and camera, legend items, facts, credit, marks drawn on the map); `convert.js postParts` places each where the template draws it, in every shape. Everything stays bound to the template's current build (`source: { template }`), so a data refresh updates the words, map, legend and facts. The legend and the map marks (the temperature bubbles) are drawn by the template's own code in the element's box (`drawPostLegend`; `extra(ctx, cam, M)` now takes the map area, the template's own by default). Because the template frames its map for each shape, each shape keeps the template's camera there as its own view of the map (`variants[f].views`); moving the map in a shape changes that shape's view. Measured against the template (plain map): Highs and lows 1.7 to 3.6%, Rain totals 2.3 to 4.6% of pixels.
- **Briefings as parts** (warnings and advisories, severe threat, satellite, tornado tracks: `briefing.js makeBriefing` returns its `parts`; `convert.js briefingParts`): header band (bar or banner, as you chose), title and second line (yours when you've typed them, else the template's), the map (with your framing), the legend chips and facts (drawn by the template's own `factsStrip` in the element's box: `drawBriefingFacts`), name or logo, and the credit. **Callouts** become `callout` elements: the label box is yours to move; the pointer goes to its lon/lat through its map's view in that shape (and isn't drawn while its place is off the map), so moving or zooming the map keeps it on its place. Measured: Warnings and advisories 2.8 to 6.1%, Satellite 1.6 to 3.6%. A callout's box sits at the same spot on the map in every shape (the template picks a free corner per shape instead). **Warning on radar** (`radarWarning.js` returns the same briefing `parts` plus `panes` and `outlines`): one map element per radar scan (`layers: [{ template: true, pane: i }]`; `layouts.js paneRects` places them side by side or stacked as the template does). Each panel draws its scan, the warning's outline and the template's dimming; its label strip and color bar follow the panel's box. Measured: 1.8 to 4.1%.
- **Media library** (Library > Media; `audio.js listMedia, renameMedia, mediaUsers, deleteMediaSafely`): every file kept in this browser with a preview, size and search; rename (Enter or leaving the field); Use puts a picture (or, in videos, a clip) in the piece; delete only when nothing uses it, saying what does (this piece, saved projects, your designs). Files stay referenced by id in compositions and designs, never copied into them.
- **Brand**: your brand kit's colors (primary, accent, and its text style's colors) are offered as swatches under every color field (`fields.jsx PaletteContext`); **Apply my brand** (in Arrange) sets the kit's font and title color on text, its accent on values, outlines, lines and callout pointers. Brand styling never changes data, credits or the required pieces' rules.
- `Studio.jsx buildPiece()`: building the piece from the data is a function (the `video` memo calls it), so a customized layout can ask what the template does in another shape.
- **Your designs and components** (`composition/designs.js`, stored in IndexedDB `designs`, database version 4): "Save layout as my design" keeps every element of yours and each shape's boxes; "Save selection as a component" keeps an element or group. Neither holds data, times or kept values: a pinned weather value goes back to live, and a forecast's title, legend, designation and times stay bound, so they're filled from the forecast you apply it to. Applying makes fresh copies (new ids; maps' credits and legends follow their own maps; linked maps get a new link). A layout made over a template applies over any template (replacing your elements there); a customized forecast layout needs Custom forecasts. They're listed under Elements > Yours (apply or insert, delete after asking). The media cleanup keeps pictures a saved design uses.
- Required pieces may not cover one another (a designation dropped on the times is flagged and blocks saving).
- `layouts.js`: the shapes and template layouts (`FORMATS`, `videoLayout`, `graphicLayout`, `captionSpot`) moved out of `canvas.js` (which re-exports them) so Node tests can use them. Render parity unchanged.
- Readable size now follows the image's shorter side (16 px at 1080), so landscape images aren't held to a stricter minimum than the templates themselves use.

## Video compositions (Milestone E)

- **Motion** (`composition/animate.js`, pure, tested in Node): `windowAt(el, t, { scene, duration })` says whether an element shows at t and on which clock (the video's, or its scene's); `poseAt(el, window)` gives its offset, size, rotation, opacity and (maps) view at that moment; `posedBox` and `poseFor` convert between that pose and a box in any shape (offsets are composition pixels, scaled with the shape's own scale). Stills are never animated (no clock), so a design with motion looks the same in a graphic.
- `el.anim`: `in` and `out` (fade, rise, drop, from/to the left or right, pop or shrink; with a length) and `keys` (`{ t, dx, dy, sx, sy, rotation, opacity, view }`; each property glides, eased, between the keys that set it, and holds before the first and after the last). A map's `view` keys are a camera move (center on the Mercator map, size evenly in scale: `mixView`); callouts follow their map's moving view.
- Commands `setAnim`, `setKey` (a key near an existing one, within 0.05 s, changes it; a new one starts from how the element looks there, so nothing jumps), `removeKey`. Required information, groups and templates refuse motion: required pieces stay put and fully shown for as long as they show.
- **Editing at a moment**: the editor's host gives `pose(el)` (where it is now, or null when it isn't showing), `keyTime(el)` and `shapeK()`. What isn't on screen at the preview's moment can't be picked; selection outlines are where things are drawn. Moving, resizing, nudging or turning an element that has keyframes records a key at that moment (its own box doesn't change); moving a map with camera keys records its view. The inspector's **Motion** section sets how it comes in and goes out, adds a keyframe at the moment the preview is on, lists the keys (go to one, remove one, opacity at the one you're on).
- **Your scenes** (`scenes.js` item `{ type: 'layout', name, len, bg, transition }`): a scene of your own in the scene list, between template scenes, cards and clips; reorder, length (up to 30 s), transitions, name and background as for the others. Its elements are the composition's elements with `scene: uid`: their times and motion count from the scene's start, they show only while it plays, and the scene list draws them itself (`compose(..., layout)`), so crossfades and fades to black include them. Elements without a scene stay over the whole video (a logo, say). What you add while your scene is on screen belongs to it (`adopt`; pasted elements too). Copy copies its elements (`copyScene`: required pieces stay required, maps, callouts and credits stay linked, each shape's boxes and views follow); Remove removes them (`removeScene`); Reset scenes keeps yours at the end.
- **From a design**: "Scene from a design..." makes a scene from one of your layouts (sized for this video's shape, its own shape's boxes when it has them). Elements tied to the design's own template or forecast (that template's title, legend or map data) can't show in another video, so they're left out and the message names them. A scene from a custom forecast needs that forecast's data in the video: not offered (a saved image of the forecast can be put in a scene from the media library).
- Narration and captions: your scenes add no script lines, so lines before them keep their times and lines after them move later by exactly the scene's length (as with cards). Saving a video checks required information on the first frame and on a frame inside each of your scenes. Data kept with a project: scene items with the script edits (a changed script sets the template's scene edits aside but keeps your scenes, at the end), their elements in the composition.
- Fixed on the way: the scene pictures' redraw put the preview back at the moment it had been on when they were scheduled, not the current one.

## Storage and exports (Milestone F)

- **Project index** (`db.js` version 5, store `projectIndex`; `projects.js`): the project list reads only { id, name, label, template, dates, preview, forecast }, never project bodies, so it stays quick however large the projects are; a body loads when a project is opened or copied. Saving writes the body and its index entry in one transaction (both or neither). Upgrading from version 4 builds the index from the saved projects inside the upgrade itself; a project without an entry (written by an older copy of Studio in another tab) is indexed when the list is read.
- **Storage full** (`db.js`): a failed save because the browser's storage is full says so, with how much is used and what to do (delete projects or files, or save a backup). My projects shows the storage used and allowed and whether the browser keeps it when space runs low, and can ask it to ("Keep my work in this browser", `navigator.storage.persist`).
- **Backups** (`backup.js`, My projects > Storage and backups): a `.wsbackup` file (format 2, binary): a 28-byte header (`WS-STUDIO-BACKUP`, version, manifest length, manifest CRC-32), a JSON manifest with every project, design, brand kit and kept product version, then (optionally) your files' bytes as they are, each with its offset, size and CRC-32. Making one references the stored files instead of copying them into text; raw bytes in records (a kit's font) stay `{ $bytes }` in the manifest. Format 1 files (one JSON file, files as base64, made before December 2026) still restore. Restoring checks everything first (`readBackup` / `checkBackup`: header, manifest check, a file cut short refused whole, format and version, each project's snapshot readable and its composition valid, each file complete, within Studio's size limit and passing its CRC-32) and says what it leaves out and why; then it writes in one transaction, so a failure adds nothing. It only adds: a project whose id is already here comes back as a copy ("restored"); a file, design, kit or kept version already here is left as it is.
- **Several tabs** (`inUse.js`): each open Studio tab keeps a list of the files (and kept product versions) its work uses in localStorage, refreshed every 30 s and removed when the tab closes; an entry not refreshed for 90 s belongs to a tab that's gone. The cleanup of unsaved files (`sweepMedia`), "Delete" in the media library (which says "work open in another Studio tab") and the cleanup of kept versions leave those alone.
- **Kept product versions** (`snapshots.js`, store `snapshots`): "Keep this version" on an official product on a map panel stores it as it is now (areas whole; a radar scan as its NOAA archive key, loaded again; a satellite picture as that time's imagery address) and the layer gets `pin`; the map then loads `pin:<id>` from the store, never the newest, and shows "Kept as it was on …". Its credit keeps its own issue or scan time, so it never passes as current. "Use the newest" goes back to live. Versions no saved project, design or open tab uses are deleted a day after they were made. This completes "live and pinned" for map products (C).
- **Image types**: Save as PNG, JPEG (quality 0.92, smaller) or PNG with a transparent background. Transparent is offered once the piece is all your elements (after Customize layout): the canvas background and the full-size background box (`role: 'background'`, or a converted layout's locked "Background") are left out; the required-information checks run on the full frame first.
- **Batches** ("This graphic in every shape", every forecast, every shape of a video): Studio is locked while they're made (a dialog with progress), so nothing can change between files; Cancel stops it and nothing is saved; the summary says how many of how many were made and what was skipped and why. **Saving a video** can be cancelled too (`record.js` stops encoding and keeps nothing).
- Not done: making a batch's files off screen (the editor shows each shape as it's made, locked). (Large 2× images are done: see Limitations.) Making files off screen needs each template built and drawn outside the editor's shared drawing state. Both are written down in docs/studio-platform-progress.md.

## Statistics (src/studio/stats; docs/studio-stats.md, docs/studio-stats-plan.md)

- **Element types** `chart`, `statmap` and `stat` (data card) keep their statistic in `el.data = { q, qy, mode: 'live' | 'pinned', pinned }`: `q` is a query for the engine (`query.js`), `qy` a second one (the scatter's other measure). "Keep these" pins the result with its data version and date (`elements.js pinData`), so the element draws without the records and its credit says the values were kept. Drawing is `draw.js drawStatElement`, called from `render.js` with `R.stat(el)` (the element's state) and `R.statGeo(el)` (outlines, loaded only when a map needs them).
- **A statistics map's legend** is a protected legend with `source: { map, stat: true }`: required while its map is there, deleted with it, copied and duplicated with it (`commands.js withCompanions`, `cloneElements`).
- **Data sources credit** (`source: { data: true }`): one for the piece, added with the first weather value, table or statistic; it lists each statistic's source once with its status and update date (`statCredit`).
- **Design presets** (`themes.js`): six looks; "Use on the whole piece" restyles every statistic, its legends and the words made in a role (`statRole`), keeping sizes (`themePatches`).
- **Templates** (`templates.js`, Graphics > Statistics): the composition is the piece; its template element is hidden; `doc.statsTemplate` holds the settings (preset, year, state, event dates) and each shape has its own layout as a variant. Leaving the template keeps your elements and shows the template layer again.
- **Storm records on map panels** (`events.js`): a layer `{ events: { hazard, from, to, states, min, measured }, opacity, key }` in `el.map.layers`, painted as one of the map renderer's own layers (under its labels, cached per view) with keys over the panel; the panel's credit gives the scope and source.
- **Before saving**: statistics still loading, unavailable (with the reason and "Try again"), or drawn in a misleading form (`chartProblem`: a pie of a maximum, a pie of tornadoes by state, a pie of years) hold the save, as do storm-record layers loading or refused.

## Resource management (all limits in one place)

- Map panels (`render.js createMapPanels`): 160 MB of panel canvases per composition being drawn; panels not drawn this frame are let go least recently used first; panels removed from the document go at once. Radar views: 24 per map renderer.
- Official products on maps (`mapData.js`): 96 MB, shared by every panel; products on screen are always kept.
- Undo (`undoHistory.js`): 48 MB and 100 steps (at least 5 kept), elements stored once per change; 160 MB hard ceiling.
- Decoded sound: 96 MB (two songs typical). Clip players and picture files are let go when nothing uses them.
- Statistics (`stats/store.js`): summaries (one per hazard, about 1 to 1.5 MB each) and outlines stay once loaded; a year's records 48 MB (least recently used first); 64 results cached by query; Studio keeps 96 element states and 48 storm-record layers. Storm-record layers: 30 years of tornadoes or 5 years of reports at once.
- Files in this browser: unsaved files are deleted an hour after they were added, unless a saved project, a design or an open Studio tab uses them; kept product versions a day after, on the same rules.

## Browser support

- Needs: Canvas 2D with `roundRect`, IndexedDB, ES modules (current Chrome, Edge, Safari 16+, Firefox 112+). Without IndexedDB (some private windows) Studio still makes pieces but can't save projects, and says so.
- Videos: MP4 made frame by frame where the browser has WebCodecs H.264 (`VideoEncoder`: Chrome and Edge; recent Safari); otherwise recorded in real time with MediaRecorder (WebM or MP4, whichever the browser offers).
- "Keep my work in this browser" uses `navigator.storage.persist` where it exists (Chrome asks nothing; Firefox asks; Safari decides itself).
- What was actually tested: headless Chrome on Windows 11 (every browser test in this repository), phone layouts by Chrome's device emulation. Safari, Firefox and real phones were not tested in this overhaul.

## Known limitations

- Charts are built from the historical records (statistics); charts of live weather values are not.
- Large (2×) images: `canvas.js setPixelRatio(r)`. Every return to frame units (`toFrame`, `inColumn`, `absolute`, `drawBackground`), the map renderer's caches (sized and pre-scaled at the ratio, drawn back at their size in units) and the imagery's zoom level follow it; the composition renderer follows the canvas's own size. Studio sets it only while a large image or a large (4K) video is made; `scenes.js` (cards, footage scenes, crossfades) follows it too. Large videos are encoded at H.264 level 5.1 (`record.js codecsFor`), frame by frame only. Checked by `scripts/e2e/hires-export.mjs` and `scripts/e2e/video-large.mjs`.
- Batches of files are made one after another in the editor (locked, cancellable), not off screen: templates draw through shared drawing state (`canvas.js` frame, style, camera), so drawing one outside the editor needs that state passed in per draw.
- A video scene can't be made from a custom forecast (its map, legend and times need that forecast's data in the video); a saved image of it can go in a scene.
- Scene list changes (adding, reordering, removing your scenes) aren't part of undo; the elements in them are.
- A converted callout keeps the same spot on its map in every shape (the template picks a free corner per shape), so in a few shapes it can sit near a city label until moved.
- Transparent PNGs keep required-information checks against the drawn frame (the checks can't know what the image will be placed on).

## Future accounts (Clerk) and cloud projects: where they plug in

- Identity: Clerk on the site; Studio reads the signed-in user for an `owner` on every record (projects, designs, brand kits, files, kept versions). Nothing in the document model needs to change: compositions refer to files and kept versions by id.
- Repositories: `projects.js` (list from the index, get, put, delete), `designStore.js`, `brandKits.js`, `audio.js` (files), `snapshots.js` are the only places that touch storage. A cloud version implements the same functions against a server, with the browser store as a cache: the index apart from bodies maps directly onto a "list my projects" endpoint and a "get project" endpoint.
- Files and kept versions: upload once by content hash to object storage; the ids already in compositions become the keys. The in-use lists across tabs become server-side references (a file is deleted only when no project of the account uses it).
- Conflicts across devices: projects carry `updated`; a server version would add a revision number and refuse an older write (the same read-then-write rule this repository's tools use), offering "keep both".
- Backups: the backup file format (`backup.js`) doubles as import and export between the browser and an account (moving browser-only work into the cloud on first sign-in).
- Paid features (branding behind a paywall): checked on the server when a project with that branding is exported or synced; the browser-only checks today are for honesty of content, not entitlement.

## Tests

- `node scripts/test-composition.mjs`: document, commands, geometry, migration, undo, the editor engine, presets.
- `node scripts/e2e/composition-a.mjs <scratch>`: two and four map panels, geography by pixel, clipping, isolation from the shared layout, determinism, resizing, memory, protected pass, text overflow, rotation, preview and export parity.
- `node scripts/e2e/composition-b.mjs <scratch>`: old layers identical as elements in all shapes; editing with the mouse; the workspace (zoom, menu, library, phone drawers); saving and reopening; old projects.
- `node scripts/e2e/composition-c.mjs <scratch>`: unavailable saved warnings, the failed-reference choice, unreachable wording, long titles, map panels (products with credits, regions, linking, moving the geography, credit rules), template credit protection.
- `node scripts/e2e/composition-d.mjs <scratch>`: Customize layout in every shape (closeness measured, images kept), undo, drawing on the moved map, bound title, required designation, overlaps, saving.
- `node scripts/e2e/composition-e.mjs <scratch>`: entrances and exits drawn and edited at a moment, keyframes recorded by moving, your scenes (added, its elements, its clock, copy, remove, from a design), narration timing, and a saved MP4 as long as the timeline.
- `node scripts/e2e/composition-f.mjs <scratch>`: projects of the previous storage version indexed on upgrade, the list without bodies, backup and restore (and restoring twice), another tab's files kept, JPEG and transparent PNG, a batch locked, cancelled and summarized, a product kept and back to live, a video cancelled.
- `node scripts/e2e/render-parity.mjs <scratch> compare <refDir>`: existing templates unchanged.
- `node scripts/test-stats.mjs [SPC csv folder]`: the statistics engine against hand-made records and (with the folder) SPC's own files; drawing math; elements, legends, pinning, credit, presets, templates; storm-record layers against the summaries.
- `node scripts/e2e/stats-studio.mjs <scratch>`: statistics in Studio (library, inspector, provenance, presets, pinning, undo, legend rules, refusals, shapes, a failed load, saving and reopening offline).
- `node scripts/e2e/stats-events.mjs <scratch>`: storm records on a map (tracks drawn, key and credit words, filters, refusals, undo, two layers, saving).
- `node scripts/e2e/stats-templates.mjs <scratch> [filter] [shapes] [preset]`: renders the ten statistics templates for review.
