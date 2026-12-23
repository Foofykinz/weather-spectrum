# Animation Corner — product direction and rendering

## Workflow
Studio home → **Animation Corner** → a template opens laid out with real data → the panel sets
look (preset), area (Lower 48 / states / around a point / box), dates, step, timing (opening, main
part or per-rating time, hold, closing, optional uneven time), ramp, mode, glow, persistence,
outline → preview and scrub → Save video (Studio's own export). Every on-screen piece is an
ordinary element: move, resize, restyle, hide or delete it.

## Templates (all functional, real data)
| Template | Data | Notes |
|---|---|---|
| Lightning accumulation | GOES GLM archive | week of May 15-21 2025 by default; hourly / 10-minute / daily steps |
| Hail swaths | MRMS MESH via Hail Spectrum | largest estimated hail per place; area ≥ 1 in as "at least" |
| Kansas tornadoes by rating | SPC/NCEI 1950-2025 | all → F/EF0 … F/EF5 → unknown → summary |
| A year of tornadoes | SPC/NCEI 2024 | tracks accumulate, recent ones glow |
| A year of hail reports / damaging wind reports | SPC 2024 | reports sized and colored by class; wind: filled measured, ring estimated |

## Presets (look)
Dark cinematic, Modern broadcast, Scientific (color-vision-safe ramp), Neon density, Clean
minimal. A preset changes type, colors, ramp and glow; data and measurements never change.

## Rendering
- Map: Studio's map element (plain basemap: land, water, state lines), camera = Web Mercator view
  of the area for the shape's map band; landscape keeps a reading column on the left.
- Density: a screen→cell lookup (bilinear) per camera, log color scale with a LUT ramp; accumulated
  (completed bins) and recent (fading over N steps) drawn separately; glow is a blurred additive
  copy of the recent layer only — analytical values are never blurred.
- Tracks/reports: canvas strokes and dots, weakest first so the strongest sit on top; cross-border
  track parts outside the chosen states dimmed.
- Charts: progressive histogram (missing bars as stubs), peak marker once reached, log ramp legend
  with non-overlapping ticks, category bars that fill stage by stage.

## Future extensions (documented, not built)
Hurricane tracks (HURDAT2 as tracks + wind radii polygons), wildfire progression (NIFC perimeters
as time-dependent polygons), rainfall/snowfall accumulation (MRMS QPE / NOHRSC as density frames on
the same grid), temperature change (anomaly frames), SPC outlook evolution (polygons by issuance),
model animations (forecast frames), side-by-side years (two controllers in one composition),
climatology (daily stats from the registry), exposure analysis (grid × county/ZIP overlays).
