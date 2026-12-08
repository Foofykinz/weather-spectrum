# Studio sixteen: progress

Plan: [docs/studio-sixteen-plan.md](studio-sixteen-plan.md). Resume from the first milestone not marked done.

| | Milestone | State |
|---|---|---|
| L1 | Layered map engine | Done, committed (67e25ef) |
| L2 | "Layers and transparency" controls | Done, committed (aa81b83) |
| L3 | Ten new starting points | Done (this commit) |
| L4 | Remix with sixteen | Next |
| L5 | Element library | Not started |
| L6 | Inspiration gallery | Not started |
| L7 | Misleading-export warnings | Not started |
| L8 | Verification | Not started |

Nothing in this plan is pushed or deployed.

## L1: layered map engine

- [src/studio/mapLayering.js](../src/studio/mapLayering.js) holds the model. `map.layering` is opt-in: when it's absent, the map draws exactly as before.
  - **Modes**: full, muted, transparent and data.
  - **Per-layer settings** for land, water, imagery, counties, states, roads, cities, state labels and weather: show, opacity, color, width.
  - **Labels**: color, outline and shadow.
  - **Map treatment**: gray, edge shade, frame, edge fade, mask (rect, circle, ellipse, arch) and color wash.
- **Weather**: the only settings are visibility and opacity, with an opacity floor of 0.35. It never takes a color, so data colors stay the data.
- **Renderer**: [canvas.js](../src/studio/canvas.js) and [render.js](../src/studio/composition/render.js). With layering, the base layers draw on their own into transparent caches, so what's under the map shows through.
  - **Mask**: clips the panel.
  - **Fade**: drawn through an offscreen canvas.
  - The preview and both exports share one path.
- **Tests**: `scripts/test-layering.mjs` (unit). Render parity is 48/48 at 0.000% against the pre-L1 reference.

## L2: controls

- [MapLayers.jsx](../src/components/studio/composition/MapLayers.jsx) adds a "Layers and transparency" group in the Inspector for every map. It has:
  - a mode control and a ground slider;
  - per-layer eye, opacity, color and width;
  - place names;
  - shape and edges;
  - color wash;
  - a "Standard map" reset;
  - a warning when the weather is hidden.
- `scripts/e2e/map-layers.mjs` passes 23/23. It covers the controls and undo, and checks pixels in the preview and in 1× and 2× saved images.

## L3: ten new starting points

- **Files**:
  - [graphicStarts2.js](../src/studio/composition/library/graphicStarts2.js): the ten designs.
  - [startKit.js](../src/studio/composition/library/startKit.js): helpers shared with the six.
  - [startNames.js](../src/studio/composition/library/startNames.js): names and blurbs.
- **Order**: the six approved designs are unchanged and come first.
- **New decor kinds** in [starts.js](../src/studio/composition/library/starts.js):
  - **Photo slot**: an image placeholder for your photo, which stays when you switch designs.
  - **Closer view**: a second map of the same data, framed on the weather's heart. It's a real map you can edit, and it's listed in Layers.
  - **Label**: a text tag.
- **Fonts**: IBM Plex Mono and Cormorant Garamond were added to the font list.
- **Composition per design.** Every design has its own layout in each shape, not a scaled copy.

  | Design | Composition |
  |---|---|
  | Editorial | A masthead, a deck column and a bleeding map. 16:9 is a three-column spread. |
  | Technical | A measured plate with ticks, and a spec column beside it. |
  | Infographic | A head block and modules. 9:16 puts the map module beside a side module. |
  | Photographic | Your photo is the hero, with a headline mid-frame on a scrim and the map as a framed inset. |
  | Retro | A masthead with a panoramic map window inside double rules. |
  | High Impact | A type slab over a full-width map band. |
  | Geographic | A full-bleed map with a title card or sidebar. The card's position differs by shape, so it never collides with Broadcast or Cinematic. |
  | Modern Luxury | A small arch map with centered serif type. |
  | Split Perspective | The overview and a closer view of the same data, labeled. |
  | Documentary | A letterboxed still, with the title as a chapter card in the top bar. |

- **Distinctness**: Studio's own `wireframe(doc)` was run on a real piece (Severe risk) in every shape. Every pair of the sixteen is at or above `DISTINCT` (0.3), and `test-library` checks this.
- **Tests changed** because the intended behavior changed (sixteen designs, not six):
  - The catalog test now expects the six, then the ten.
  - Remix's explore order is the other fifteen in catalog order.
  - A pRain batch has sixteen.
  - The "same placeholder parts" test leaves out a design's own parts: decor, and Split's closer view, which is a real map.
- **Bundle**: three budgets were raised on purpose.

  | Budget | Measured | New budget | Why |
  |---|---|---|---|
  | `starts` | 114.8 KB | 125 KB | The ten designs. The chunk loads only when a starting point is picked. |
  | `Studio` | 1011 KB | 1040 KB | Mostly the L1 and L2 layered maps. |
  | Total | 4023.7 KB | 4080 KB | |

- **Rendered and inspected** in Studio, Chrome only, at all four shapes:
  - Rain totals, Warning on radar, Warnings & advisories: 120 renders;
  - a custom severe forecast: 40;
  - Tornado warnings in a time frame (Full breakdown): 40.
  
  Studio's report found no overflow, no clipping and no words under 16 px.
- **Fixed from the renders**:
  - Photographic's scrims now sit under the map. They had dimmed the weather.
  - Geographic uses an edge fade on every side. A round fade erased the weather's room in 9:16.
  - Technical 1:1's forecast times had been at 15 px.
  - Geographic's brand, Split's tags and the time frame's note had shrunk in several shapes.
  - Nine keys were too small for a briefing's facts.
- **Remaining weak spots** (left for later):
  - **Photographic**: with no photo added, the top of the frame is plain.
  - **Infographic**: the 16:9 middle card and the 9:16 map module look sparse with placeholder text.
  - **Geographic**: in 1:1 and 9:16, the weather's room sits low to clear the title card, so the top of the frame shows open map to the north.
- **Known, pre-existing**: on the bare Severe-risk fixture, the probe reports a hidden legend's contrast for light designs (the approved Clean included), and words over the whole map when no weather box is given. Neither is a save blocker, and neither is new.

## Next: L4

- Remix offers all fifteen other starting points. Check that the Remix panel's previews stay quick with fifteen, then run `remix-proof`.
