# Studio: custom forecasts

A workspace in the Studio for drawing your own forecast on a real map and saving it as a branded graphic. It sits beside Video and Graphics as a third tab, "Custom forecasts". Built December 1, 2026 in six milestones, each tested before the next.

## 1. What it does

- **Thirteen templates on one engine:** severe weather outlook; tornado, hail and damaging wind chances; snowfall; ice; rainfall; flash flood risk; highs and lows; storm arrival timing; surface analysis; winter precipitation type; and a blank map. A template only sets the starting title, categories, legend heading and tool. Every template starts with nothing drawn.
- **Drawing:**
  - Shapes: areas by clicking or freehand, smooth contours, lines and freehand lines, arrows, circles with a radius on the ground, points and labels.
  - Analysis symbols: cold, warm, stationary and occluded fronts, drylines, troughs and isobars, plus high and low pressure centers, temperatures, storm motion and wind arrows.
  - Editing: select, move, reshape (drag, add or remove points), duplicate, delete, reorder, lock and hide.
  - Controls: keyboard shortcuts, undo and redo, mouse and touch (two fingers move the map).
- **Categories and legend:** name, label, value or range, units, color, fill opacity, outline and draw order. Each area takes its look from its category. The legend is built from the categories on the map, with options for layout, position, font, size, panel, swatches, ranges and the full scale.
- **Times and identity:** issue time and valid period with an explicit time zone. Every image shows "Independent forecast" (or "Forecast by" your name), the times, and "Not a National Weather Service product".
- **Map:**
  - Framing: regions, a city search, and zooming around the pointer.
  - Layers: state and county lines, cities, small towns, interstates, highways and state names.
  - Colors: lines, names, land and water.
  - Basemaps: the existing Terrain, Night and Plain.
- **Official reference layers** (optional, read-only), each with its source and issue time:
  - Storm Prediction Center: outlooks and probabilities.
  - Weather Prediction Center: rainfall, excessive rainfall and winter outlooks.
  - National Weather Service: warnings.
  - NEXRAD radar and GOES satellite.
- **Everything else the Studio has:**
  - Brand kits, your own layers, all four graphic shapes, PNG export and "this graphic in every shape".
  - Saved projects, "Start the next forecast", your own forecast templates, and GeoJSON import and export.

## 2. Architecture

All new code is in modules. Studio.jsx only wires them in: about 250 added lines, mostly passing the pointer and adding the new panel sections.

| File | Role |
|---|---|
| `src/studio/projection.js` | The one Mercator projection: lon/lat to world to frame pixels and back; pointer (CSS pixels) to frame pixels; framing box to camera and back. `canvas.js` now takes `toWorld` from here. |
| `src/studio/forecast/geo.js` | Pure geometry: distances and geodesic circles, areas, crossings, splitting crossed outlines, Douglas-Peucker simplification that keeps area, smoothing, splines, spacing along a line, validation, fitting a box. |
| `src/studio/forecast/model.js` | The forecast document, templates, regions, new-document defaults, migration, "next period" and template copies. |
| `src/studio/forecast/categories.js` | Presets, range text, category validation. |
| `src/studio/forecast/times.js` | Wall-clock times in a time zone, formatting with the right abbreviation, time checks. |
| `src/studio/forecast/integrity.js` | Wording rules, the publish checklist, the designation and disclaimer. |
| `src/studio/forecast/render.js` | Draws the forecast as a Studio graphic (`{ still, draw, overlay, cam, preload, fileBase }`). |
| `src/studio/forecast/symbols.js` | Fronts, arrows, points, labels, legend swatches. |
| `src/studio/forecast/editor.js` | The editor: tools, drawing, hit testing, reshaping, keys. No React. |
| `src/studio/forecast/references.js` | Official reference layers, reusing the existing SPC, WPC, NWS, NEXRAD and GOES loaders. |
| `src/studio/forecast/geojson.js` | GeoJSON export and validated import. |
| `src/components/studio/forecast/` | `useForecast` (state, pointer routing, reference loading), `ForecastToolbar`, `ForecastPanel` (all the panel sections), `ForecastGuide` (first-time steps). |

### Geometry and coordinates

- **Storage:** every feature is a GeoJSON Feature in lon/lat (6 decimals, about 10 cm). Outer rings run counterclockwise and are closed. Circles are stored as a center and a radius in meters, and exported as their outline on the ground.
- **The camera is computed from geography.** A forecast stores its framing as a lon/lat box. For each shape, the camera is the box fitted to that shape's map area. Every place therefore lands in the right spot in portrait, square, story and landscape, and the framing never stacks on another adjustment: the older "your framing" offset isn't used for forecasts at all.
- **Pointer path:** client pixels go to frame pixels (by the canvas's on-screen size), then through the camera to world coordinates and lon/lat. The canvas keeps the export size, so the device pixel ratio never enters and the preview is the export.
- **Smooth shapes** store the points you placed (so they stay editable) and are drawn and exported as a curve through them.

### Drawing order and overlaps

Bottom to top:
1. Map imagery, counties and roads.
2. Official reference layers.
3. Your areas.
4. State lines and place names.
5. Your lines, symbols and labels.
6. The legend.
7. Your Studio layers.
8. Last: the designation, the times and the credit.

Each area first clears what's under it, then fills. Where areas overlap, the higher category shows, exactly in its legend color. Areas draw in category order, so nested contours work without cutting holes.

### State, undo and saving

- **Where the forecast lives:** the document is part of Studio's editor snapshot (`state.forecast`), so undo, redo and saved projects needed no new machinery.
- **Versioning:** snapshots are now version 2, and `migrateSnapshot` brings version 1 projects up to date. The forecast document has its own `schema` and `migrateForecast`.
- **Undo during drags:** the canvas redraws from the newest geometry straight away, and React state catches up once per frame. A drag counts as one undo step even when it is slow.
- **Times are never carried over by accident.** "Next forecast" copies, "Start the next forecast" and your templates all start with empty times. GeoJSON imports never bring times in.

## 3. Data integrity

These are rules, not settings:

- **Saving is blocked** until the forecast has:
  - an issue time, a valid period that runs forward, and a time zone;
  - something drawn;
  - categories that are valid (a chance stays between 0 and 100%; the low end is below the high end);
  - a legend that lists every category on the map;
  - no official alert names ("Tornado Warning", "Winter Storm Watch", "Particularly Dangerous Situation") and no claim that an agency issued or approved it;
  - at most four reference layers in the image (four is what the credit line can hold in full).
- **Agency names:** the title, legend heading and category names can't name an agency at all, so the product's own name never reads as official. Labels on the map may mention one as commentary.
- **The designation, times and credit** are drawn after your layers, so nothing can cover them.
- **Official layers are never copied into a forecast.** Only the choice (on, opacity, in the image) is saved. Each layer's source and issue or scan time is named on the map and in the credit, which shrinks its type rather than ever cutting attribution.
- **No automatic forecasting.** Nothing fills in areas, values or chances. Templates start empty.
- **Examples:** the landing pages' example images are sample drawings. The image itself says "Sample drawing, not a forecast", and the times line says where your times would go.

## 4. Testing (December 1, 2026)

- **Node unit tests** (`node scripts/test-forecast.mjs`): 37 pass. They cover:
  - projection round trips (about a millionth of a degree, under 0.01 px in every shape);
  - geodesic circles; splitting crossings; simplification keeping area within 1%; splines;
  - validation; categories; times across daylight saving; the wording rules and the publish checklist;
  - migrations; "next period"; templates; GeoJSON round trips and hostile input.
- **Browser tests** (`scripts/e2e`, headless Chrome), all passing:
  - **M1, 26 checks:** clicks land within 1.5 px; pixel-checked alignment either side of an edge at 4 zoom levels, after panning and in all 4 shapes; vertex editing; undo and redo.
  - **M2, 21 checks:** a PNG at 1080 x 1350, and every shape in one zip; a project restored byte for byte; a project saved before this feature opens normally.
  - **M3, 38 checks, including a phone:** freehand area kept within 1% (0.73%); circle radius exact to the meter.
  - **M4, 20 checks:** live WPC, SPC, NEXRAD (KTLX) and GOES-East layers, with "in the saved image" verified by comparing preview and export pixels.
  - **M5, 13 checks.**
  - **Landing pages, 14 checks** on a computer and a phone.
- **Regression:**
  - every existing video and graphic template still loads and draws (one shows an honest "no radar scans" message for the radar nearest a live warning);
  - an existing graphic still saves as PNG;
  - an existing video still saves as an 8.8 MB MP4.
- **Performance, production build:**
  - 300 areas with 90,000 points redraw in 32 ms;
  - dragging a point with all of them on the map takes 77 ms per move, including two display frames;
  - undo takes 270 ms.
- **Build:** `npm run build` passes, and the new page prerenders with its title, description, canonical URL and structured data.

## 5. Known limitations

- **US-centered map.** Coordinates work worldwide (longitude -180 to 180, latitude -85 to 85), but the basemaps, state lines, cities and roads are for the US. Shapes can't cross the 180th meridian.
- **Overlaps are resolved when drawing, not in the data.** Nested areas are exported to GeoJSON as drawn (one inside another), not cut into rings.
- **Crossing outlines** are split into separate areas automatically when you finish drawing. When an edit makes an outline cross itself, you get a warning and a "Fix crossing" button rather than an automatic fix.
- **Front symbols** are spaced in pixels on the image, not in miles on the ground.
- **Satellite** replaces the map imagery while it's on. Its "strength" fades it toward dark rather than blending it with another basemap.
- **Radar** comes from the single radar nearest the middle of the map, newest scan. There is no mosaic, and reference layers show today's products only, not archives.
- **Storage is this browser only.** Projects, brand kits and your forecast templates stay where they were made; there is no account sync yet (see the paywall plan).
- **Undo memory.** History keeps up to 100 steps of the whole editor. For very large forecasts (tens of thousands of points) that can use a lot of memory. Typical forecasts are a few hundred to a few thousand points.
- **Daylight saving.** A wall-clock time in the skipped hour when clocks spring forward is read as the hour after.
- **Place search** covers the cities in the map's city list, not every address.
- **Phones.** Drawing, two-finger zoom and the panels work on phones, but precise point editing is easiest with a mouse or pen.
- **Videos.** Custom forecasts are graphics only for now (see below).

## 6. Next steps

- **Video and animation:** `buildForecastGraphic` already draws from a document and a camera with no time dependence. A forecast scene could become a Studio video scene (the camera system already moves between views), and a sequence of documents could become an animated forecast timeline.
- **Verification:** compare a saved forecast with what happened (storm reports, observed snowfall) for your own scorecards.
- **Sharing and sync:** projects, brand kits and templates could follow you between devices once accounts exist.
- **Drawing aids:** snapping to county or state borders, and contouring from point values you enter.
