# Studio: sixteen starting points, three creative libraries, layered maps

The owner's brief, 2026-12-08. Progress: docs/studio-sixteen-progress.md.

## What's asked

1. **Sixteen starting points**: the six existing ones (Clean, Dark Cinematic, Contemporary, Dramatic, Minimalist, Broadcast) stay as they are. Ten new ones are added: Editorial, Technical, Infographic, Photographic, Retro, High Impact, Geographic, Modern Luxury, Split Perspective, Documentary.
   - Each has its own identity and composition, in all four shapes.
   - No colorways of one layout.
2. **Three creative libraries**, kept separate:
   - **Starting points**: sparse, editable, with placeholders and the graphic's own products.
   - **Elements**: previews of interchangeable parts, all properties customizable.
   - **Inspiration gallery**: finished Studio pieces, graphics and videos, that open as editable compositions.
3. **Layered maps**:
   - **Four map modes**: full, muted (adjustable opacity), transparent (boundaries, labels and weather only) and data only.
   - **Per-layer controls**: land, water, imagery, state lines, county lines, roads, city labels and weather each get visibility, opacity and their own styling.
   - **Label readability**: label color, outline and shadow.
   - **Shaping the map**: gradients, edge fades and masks.
   - **Real transparency**: what's under the map shows through, in the preview, image export and video export.
4. **Creative experience**:
   - Remix previews compatible starting points. There is no return to algorithmic rearrangement as the default.
   - All three libraries are easy to find in the editor.
   - Blank canvas and fast publishing stay.
   - Optional things stay optional.
   - A non-blocking warning appears when missing information would make an export misleading.

## Fixed constraints

- **Weather and geography are never altered**: geography, forecast geometry, official categories, legend colors, data bindings and times.
- **Existing pieces don't change**: saved projects, `.wsbackup` and exports render exactly as before. Render parity is 0.000% on the reference set, and every new map setting is opt-in.
- **Data colors stay**: transparency never changes a data color. A weather layer's opacity is the only weather setting, and it's labeled as such.
- **One renderer**: the preview, images and video all use `renderComposition` and the map panels, so they can't drift.
- **Statistics**: the current options stay. Starting points are added alongside them (owner, 2026-12-08).
- **No pushing or deploying** without approval.

## Milestones

| | Milestone | Accepted when |
|---|---|---|
| L1 | **Layered map engine.** `map.layers2` (opt-in) with modes full, muted, transparent and data. Each base layer gets visibility, opacity and color; boundaries get width; labels get color, outline and shadow. The map also gets an edge fade, a gradient overlay and a mask (rounded, circle, arch). | Transparent maps show a photo or gradient behind them in the preview, a PNG export and a video export. Old documents render at 0.000% parity. Node tests cover the look model and its migration (none needed: absent means as before). |
| L2 | **Map controls in the Inspector.** Mode, a per-layer panel (visibility, opacity, color, width) and labels. | Every control does what it says in the preview, and Undo covers each change. Browser test. |
| L3 | **Ten new starting points**, built on graphicStarts. | Wireframes are distinct from each other and from the six, with `DISTINCT` checked. Every design is rendered in four shapes for several graphics, inspected, and passes the frame checks. They use layering where it serves (Photographic, Geographic, Luxury, Documentary, Technical). |
| L4 | **Remix with sixteen.** Previews are compatible starting points only; automatic layouts stay a deliberate choice. | remix-proof passes. Content, locks and bindings are kept. |
| L5 | **Element library.** Real previews by category: headlines, legends, arrows, charts, cards, gradients, shapes, annotations, map arrangements, broadcast elements. Insert or replace, then edit. | Each element inserts editable and replaces in place where it applies. Browser test. |
| L6 | **Inspiration gallery.** Finished Studio graphics and videos (`gallery.js` extended) that open as editable compositions. | Opening one gives a normal editable piece. Every example is made in Studio from real archived data, with its date and source stated. |
| L7 | **Misleading-export warnings.** Non-blocking. A piece without its time, without a legend for colored data, or with a placeholder still in it says so before saving. | A warning, never a block. A test covers each case. |
| L8 | **Verification.** Contact sheets, full browser run, parity, bundle budget, docs. | Everything is reported honestly. Pre-existing failures are named separately. |

## L5a: the state map, with your choice of data (owner, 2026-12-08)

The owner sent a preliminary damage-survey graphic as an example, then widened it: "it doesn't have to be damage survey, could just be a state on the canvas and the user can choose the data." Its mechanisms are the target, not its look:

- the counties of one state, shaded by the data;
- short paths drawn on top;
- a hatched "pending" pattern;
- a ranked table beside the map;
- a status banner.

The pieces:

1. **A state on the canvas.** Insert "State map", pick any state or DC, and it's framed on that state.
   - **Showing only that state** is a layering option: the other states are hidden, so the state floats on whatever is behind it.
   - **A neighbor's county can be added** when the data reaches across the border (the example's Lincoln, Tenn.).
   - County lines, labels for chosen counties and a few anchor cities use the layering label controls.
2. **Choose the data.** A picker on the map offers county shading from:
   - **NWS warnings in a time frame**: counties warned, or how many times. From the IEM VTEC archive, by county code.
   - **Local storm reports**: counts by county and type, labeled preliminary.
   - **NWS damage surveys**: the highest rating per county, with paths as strokes. This is the current-year survey data Studio's statistics already read, labeled preliminary until final.
   - **SPC outlook category**: the highest category per county.
   - **Your own values**: you set each county's category and the legend yourself. It's labeled as yours, never as an official product.

   Official colors and categories come from the product. "Pending", "no data" and zero are drawn differently: hatched, plain and the lowest color.
3. **Parts bound to the same data** (in the element library):
   - a ranked table (badge, place, county, value);
   - a legend;
   - a count banner ("Preliminary: 2 EF-2 · 4 EF-1 · 6 EF-0");
   - a findings card.
   
   They update when the data or the date changes.
4. **Time and source are explicit.** The credit names the product and its issue or valid times. Kept data says when it was kept.

Accepted when:
- each data choice shades a state correctly against a fixture (node tests);
- the table and banner match the map;
- pending, no data and zero render differently;
- the preview and exports agree;
- a browser test inserts a state, switches data and saves.

## The ten new starting points

These are intents only. Structure comes first: wireframes, then the distance check. The ten:

1. **Editorial.** An asymmetric magazine page. A tall map column off-center, a serif headline across the gutter, a narrow deck column, a folio line and hairline rules. The map is muted on a paper tone.
2. **Technical.** A scientific plate. The map is boundaries only (transparent) on a dark field, inside a measured frame. A monospace caption block, the key as a labeled column, and annotations with leader lines.
3. **Infographic.** Figure-led. The key (or the piece's number) is the hero, as large stacked values. The map is the proof beside it, and the facts are in modules.
4. **Photographic.** Your photo full frame. The weather is drawn over it in transparent or data-only mode, with an edge fade, and the words sit on a scrim. The photo is a placeholder until you add yours.
5. **Retro.** A vintage almanac or broadcast board. A cream field, a double-rule frame, a slab or serif face, a sepia muted map and a boxed key.
6. **High Impact.** Type as the image. An oversized stacked headline over a data-only map on a strong gradient, with one bold color block.
7. **Geographic.** An immersive full-bleed map with a vignette fade. Words float in small cards, and annotations point to their places.
8. **Modern Luxury.** Generous space and a soft gradient. The map is in an arch or circle mask with a feathered edge, with fine serif type and a centered axis.
9. **Split Perspective.** An overview map and a closer view of the same data in two panes (one legend, identical colors), beside an information column.
10. **Documentary.** Restrained and atmospheric. A desaturated muted map full frame, a letterbox, a small lower-left text block and a thin rule.

## Risks

- **Transparency and labels**: city names on a photo need outline or shadow. The label controls are part of L1, not polish.
- **Video export of transparent maps**: the map panel caches its base. A transparent base must clear each frame, never reuse an opaque cache. The video export is tested.
- **A second map of the same data** (Split Perspective): the template's data layer must draw in two maps. It's verified before the design is built; if it can't, the second pane is your image instead.
- **Fonts**: IBM Plex Mono and Cormorant Garamond are added to the font list, loaded only when used.
- **Size**: the design data loads lazily (the `starts` chunk). The budget grows only with stated reasons.
