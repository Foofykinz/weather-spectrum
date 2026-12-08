# Studio art direction: diagnosis, five designs, and the route into Remix

December 8, 2026. The owner's request:
- stop growing the recipe library;
- find out why Remix output looked worse than the original;
- design five compositions of one severe outlook by hand, to a publishing standard;
- work out how Remix can reproduce that quality.

Scratch renders are kept in the session scratch folder, not in the repository. Nothing here is committed, pushed or deployed.

## 1. Why the Remix outputs failed, by layer

Each finding is labelled as a confirmed defect, an architectural risk or a speculative improvement.

| Layer | Finding | Status |
|---|---|---|
| Element constraints / rendering | Several element renderers ignored their box width. The post's "Legend and facts" strip and the replay legends drew a full-width strip, centred, whatever the box. In a column they ran off the frame or across the map: the overlapping legends the owner saw. | Confirmed defect. Fixed for the facts strip (`drawBriefingFacts` lays out in narrow boxes). Replay legends were not re-checked in this pass. |
| Quality validation | `validateRemix` checks boxes and `style.size`, never the drawn pixels. A note shrunk to 9 px, a pill whose padding halves its text, or a clipped line all passed. | Confirmed defect. The renderer now reports what it drew (`report.drawn`: id, drawn size, lines). The gate does not read it yet (§4). |
| Text measurement | Remix lays out in Node from region fractions. It sizes text from the box height without measuring words. The results were awkward wraps ("Valid Tue, Dec 8, 5 AM to Wed, / Dec 9"), headlines squeezed or stretched to fit a slot, and orphaned words. | Architectural risk. Partly mitigated: times now wrap only at " · " and never split "5 AM", "AM CST" or "Tue, Dec 8". |
| Map framing (Remix rules) | Remix keeps the map's view and changes the box's shape. In a tall or wide box the view shows a lot of empty territory, and the outlook sits small in one corner. The 12% cover rule measures the whole view, not where the data is. | Architectural risk. Not fixed in Remix; see the decision in §5. The five designs frame on the outlook's own extent. |
| Recipes | Equal slot weights flattened hierarchy: four numbers the same size, a legend as loud as the headline. Recipes were offered where they couldn't work, for example numbers-led layouts on a piece with no numbers. | Confirmed defect. Fixed for fit (`picture` and `numbers` needs) and for the worst recipes (headline-led, spotlight, floating, hero). Hierarchy is still generic. |
| Map labels | City and state labels drew under the words laid over the map. Labels on light maps had black halos. | Confirmed defect. Fixed: labels skip any word box over the map (`keepOut`) and use light halos on light maps. |
| Map labels vs. features | A city label can sit under the motion arrow: "Shreveport" in the swiss design. | Confirmed defect, open. |
| Fonts | Bebas elements drew in the system font, because `fontFamilyOf` returned the body face. Every Remix "Cinematic" title was affected. | Confirmed defect. Fixed. |
| Legend style | The forecast legend heading ignored the element's colour and font. It was also always vertically centred. | Confirmed defect. Fixed (`ownColor`, `valign`). |
| Sample band | Recomposing a sample document drops its "Sample drawing" band. | Low impact (only the examples script sets `sample`). Open. |

In short, Remix guaranteed that the weather was visible and the required words were present. Nothing measured whether the result was well set: drawn size, wraps, framing, hierarchy. A structurally different layout passed even when it was worse.

## 2. Five art-directed designs (4:5, 1080 × 1350)

**Data:**
- The sample independent severe outlook: four zones centred on Tulsa, motion NE 35 mph.
- Issue and valid times were set in the browser through the piece's own buttons ("Issued now", 24 hours).
- Every design reuses the piece's own elements by name: title, second line, map, legend, designation, times, brand, credit. They stay bound to the forecast and editable.
- The only new elements are abstract decor: shades, rules and hairlines.
- Data colours, legend swatches and wording are untouched. No map is rotated, and no zone is cropped.

Each map's view is computed from the outlook's extent and the box's own proportions (`viewFor` in the scratch `designs.mjs`). The whole outlook is always in frame, placed deliberately.

| # | Design | Archetype / grid | Focal point → path | Art statement (short) |
|---|---|---|---|---|
| 1 | Broadcast | Full-bleed map, words on shade top and foot | Headline → zones → legend → times | Satellite as the stage, two dark shades carry the words. The outlook sits in the clear middle third. |
| 2 | Editorial | Manuscript head and key column; map off the foot | Serif headline → key → times → map | A paper page. Display serif, hairline rules, the key as a column beside the headline. The map bleeds off the bottom like a photograph. |
| 3 | Poster | Hierarchical; the headline is the image | Headline → map inset → key | Condensed type at 3× the usual scale. The map is the evidence, set as an inset beside its key. |
| 4 | Swiss | Modular: map framed to the outlook's shape, three columns on hairlines | Map → title → key → times | The map is the hero, framed exactly on the outlook. Below it, title, key and times sit as equal modules on a strict baseline. |
| 5 | Cinematic | Symmetrical, centred | Headline → widescreen map → centred key | Black bands and a letterspaced subtitle. The outlook is a widescreen shot over night lights, centred. |

**Wireframe distances:**
- Studio's own `wireDistance`, distinct at 0.30 or more. All ten pairs are distinct.
- The nearest pair is broadcast and editorial at 0.35: both are mostly map, but the map's relation to the frame differs (full-bleed versus off the foot).
- The farthest pair is poster and swiss at 0.85.

**Rounds:** three render-inspect-fix rounds, then a final re-render on the current engine.

Flaws found and fixed:
- Round 1:
  - the cinematic title in the system font (the font bug);
  - the poster and editorial legend headings unstyled;
  - the times wrapping mid-phrase;
  - the pill text shrunk to about 12 px by padding;
  - city labels under the headline shade;
  - black label halos on the paper map.
- Round 2:
  - the editorial key centred instead of top-aligned;
  - the swiss times wrapping awkwardly;
  - the broadcast outlook too low behind the foot shade;
  - the ghost Houston and New Orleans labels at the editorial foot.

**Final renderer report:** no overflow, no clipping and no missing required information for all five.

**Scores** (1–5, from the final 4:5 renders; the integrity gate passes for all five):

| Design | Message | Hierarchy | Grid/space | Type | Colour | Map craft | Remaining flaws seen |
|---|---|---|---|---|---|---|---|
| Broadcast | 5 | 5 | 4 | 5 | 4 | 4 | Milwaukee and New Orleans half-faded under the shades. Zone colours read muted over satellite. |
| Editorial | 5 | 5 | 5 | 5 | 4 | 4 | A paper ground departs from the dark-navy house look (owner's call). "El Paso" sits at the map's left edge. |
| Poster | 4 | 5 | 4 | 5 | 5 | 3 | The map is small (640 px). "MISS. ALA." crowds the arrow. There is an empty area right of the headline's last line. |
| Swiss | 4 | 4 | 5 | 4 | 5 | 4 | The arrow crosses "Shreveport". There is a 60 px dead band above the footer rule. |
| Cinematic | 5 | 4 | 5 | 5 | 5 | 4 | The El Paso dot sits on the state line. The credit is grey at about 17 px: it passes, but it's the weakest text on the page. |

**Phone check:** all five were scaled to 360 px wide and inspected. The headline, the zones, the legend and the times read on all five. The credit and designation lines are about 6–7 px at that size on every design. That is expected for small print, but none should get smaller.

**Not rendered:** 1:1, 9:16 and 16:9 versions of these five. The request was for five compositions. Each would need its own layout per shape, not a scaled copy.

## 3. What the owner's reference screenshots teach

These are mechanisms only, never looks or brands. The source is eight social-media weather graphics the owner supplied on Dec 8, 2026; they were seen as images, not fetched.

1. **The headline carries the number and its context** ("61 tornado warnings in Alabama", plus a record line). Statistics pieces should lead with the figure plus one official comparison, not a generic title.
2. **The legend doubles as a count table:** swatch, label and count. That fits the warnings-in-a-time-frame piece, which already has the counts.
3. **Numbered map markers keyed to a ranked list** (damage surveys: number, rating, path length). This would be a new structure for tornado and replay pieces, and is one of the missing "annotated map" structures noted in the progress doc.
4. **Callout labels with leader lines** pointing at real places. This needs a callout element that keeps its lon/lat.
5. **A floating alert card** with the facts and a prominent expiry, beside the warned area rather than over it.
6. **Tight framing on the area that matters:** the state or the outlook, not a fixed regional view. That is the same lesson as §1's map framing.
7. **A header band plus an "updated" time.** Time stated explicitly, as our rules already require.

Two mechanisms do not transfer:
- Hype wording.
- Lower-third tickers in a static post.

## 4. How Remix can reproduce this quality

Generic region fractions produced the failures. Hand-set compositions produced the quality. So the route is to make Remix choose among art-directed designs and prove each result in the renderer:

1. **Art-directed presets replace the generic recipes as Remix's offer.**
   - A preset is a hand-tuned composition for one content type and one shape. It is built and measured in the browser the way these five were, then stored as engine data (regions in pixels, type sizes, decor, a view-framing rule).
   - Fewer, better: about 5 to 8 per content type and shape, each passing the gate below. The existing recipes stay available for anyone who wants them; nothing saved breaks.
2. **A render-based quality gate.** Remix only offers a candidate after the renderer has drawn it and confirmed:
   - no `overflow` or `clipped`;
   - every required element's drawn size at least 16 px at 1080;
   - the headline's drawn size at least 1.6× the body (hierarchy);
   - no line of one or two words in headlines;
   - the data extent filling at least about 45% of its map box;
   - no city label under a drawn feature.
   
   This runs in the existing preview path (`renderComposition` + `report.drawn`) in the browser, so it adds no server or cost.
3. **View framing on the data extent.** When Remix changes a map box's shape, it frames the view on the product's own extent (the outlook zones, the warning polygon, the replay's tracks), as `viewFor` does. This changes what the map shows, so it needs the owner's approval (§5).
4. **Text measured in layout.** The layout step gets a measuring function (canvas `measureText` in the browser), so sizes and wraps are chosen, not discovered afterwards.
5. **Label and feature collision.** City labels avoid arrows, callouts and markers, as they now avoid words.
6. **Hierarchy rules.** Slots carry weights: one primary, then secondary, then tertiary. Equal-weight slots are only allowed for true peers.

The proposed order:
- (2) the gate, first, because it stops bad output immediately even with today's recipes;
- (3) and (4);
- (1) the presets, starting with the severe outlook's five above, adapted per shape;
- then warning, replay and statistics.

## 5. Decisions (owner, 2026-12-08)

- **Frame maps on the data extent when Remix reshapes them:** approved.
- **Art-directed presets replace Remix's offer** (recipes remain underneath): approved.
- **Style:** not the paper look. The owner wants modern, futuristic, sleek: a new direction to explore and show before it becomes a default.

## 6. Built after the decisions (December 8, 2026)

Steps 2 and 3 of §4 are in, plus the defects they exposed. Nothing is committed.

**The quality gate** ([remix/quality.js](../src/studio/composition/remix/quality.js)). Remix offers an alternative only after Studio has drawn it and the gate passes what was drawn.

It checks:
- nothing overflows or is cut off;
- required information is drawn at 16 px or more at 1080 wide;
- the brand is at least 14 px and credits at least 13;
- the headline is at least 1.5× the supporting words;
- the headline isn't shrunk below 55% of its own size;
- the headline's last line isn't a runt;
- the times wrap to two lines at most;
- a credit doesn't wrap into a column too narrow for it;
- a map's weather fills at least 30% of a framed map, or 18% of a full-bleed one. These floors are calibrated on the five designs in §2.

How it applies:
- A remix is judged only on what it adds. Your own note that already overflowed is yours. Map fill is always judged, because Remix frames the map.
- The panel draws twice as many alternatives as it shows. When the gate holds too many back, it draws up to two more deterministic batches.
- It keeps compositions distinct across batches. In Transform, a look not yet shown comes first.
- Thumbnails are drawn 720 px wide. At 360 px, whole-pixel font sizes made a 17 px pill measure 11.

**Framing on the weather** ([remix/views.js](../src/studio/composition/remix/views.js) `weatherExtent`, `frameOn`):
- A map's view is set so its weather fills the room the words leave.
- The weather is a forecast's areas and arrows (Studio passes their bounds), within what the map showed before. Without bounds, it is the view as framed.
- The validator now checks that the weather stays whole in every shape (`crop`), instead of requiring views unchanged.
- Maps with callouts, camera groups and moving cameras keep the old behaviour (the box moves, the view stays).
- Fixed along the way: decor drawn under a map (a mat) was counted as covering it.

**Defects the gate exposed, fixed in layout:**
- A horizontal footer gave the times a third of its width, so they wrapped to four or five lines. They now take a full-width row.
- A small region (the "Independent forecast" pill) squeezed beside a locked element of yours was cut to a sliver, shrinking its words to 6–15 px. It now moves past the element whole, when the frame and the other regions allow.

**Map labels** ([veils.js](../src/studio/composition/veils.js)):
- Place names keep out from under panels and shades drawn over a map, as well as words.
- For a shade, only its span at least 35% opaque counts.
- This fixes the half-faded "Milwaukee" and "New Orleans" (§2 broadcast) and the ghost labels at the editorial foot.

**Tests:**
- The remix suite is 24 of 25: the distinctness count fails on purpose. Three tests changed for the approved view behaviour, and gate and framing tests were added.
- Composition: 96 of 96 (veils added).
- Studio, forecast and the remix fixtures pass.
- Remix proof (warning, forecast, replay → save as copy → reopen → export): 85 of 85. Its view checks now compare candidates without views, and a saved copy with them.
- Render parity against HEAD: 48 of 48 identical.

**Not done yet:**
- Step 4, text measured in layout.
- Step 1, art-directed presets.
- Label and feature collision: "NE 35 mph" still sits over "ARK.", and the arrow still crosses "Shreveport".

**Modern, futuristic, sleek: a style exploration.** The renders are in the session scratch folder.

The shared principles:
- Design palette: deep navy, cyan #22d3ee and violet #a78bfa. These never take the outlook's green, yellow, orange or red.
- Type: Exo 2 display, IBM Plex Sans for data.
- Surfaces: hairlines and faint glass.

The three directions:
- **Glass HUD:** night map full-bleed, with brackets at the outlook's real place.
- **Monolith:** a keynote page, the outlook in a dark rounded card.
- **Instrument:** a framed map over three glass modules.

They are one look on known structures: HUD is the broadcast layout (0.16 apart), Instrument the swiss (0.19), Monolith close to cinematic (0.30).

No new outside reference research was done for this pass.

Owner's call: whether it becomes a style family (and a default).

## 7. Prototype versus engine (December 8, 2026)

One severe outlook graphic was designed freely on a plain canvas, then rebuilt with Studio's own editable elements. Both used the same sample outlook, the same times and the same fonts. Every discrepancy was classified.

**What the engine matched exactly:**
- Text measurement: identical widths on every string (title 727 and 478 px, kicker 388, designation 198, brand 332, credit 451).
- Fonts, letter spacing and the map's framing.
- The pill, headline, kicker and footer: 0–4% of pixels differ, all at glyph edges.

**What it couldn't do (architectural):**
- There is no bound "places in each area". Typed text goes stale when the forecast changes.
- The legend's layout is fixed: its order (Low → High), item spacing by width, and a scale fitted to the box rather than pixel sizes. Lists placed under it had to be hand-measured, and moved 12–47 px when its heading was removed.
- The legend's heading and swatch are forecast-wide settings, not the element's.
- The times are one fixed string ("Issued … · Valid …").
- Map labels are chosen by population and zoom: no places from the forecast, no hierarchy, no font of the element's own. Oklahoma City was left out.
- Arrow labels can't be styled or placed from the composition.
- Text is placed by box, not baseline: 50 px of trial and error.

**Design failures (the prototype's):**
- The stacked area colors blended, so they no longer matched the legend. Studio's exact-color areas are correct but read as olive and brown at 55% over navy.
- The headline's descender crowds the kicker.

**Follow-up:** the owner adopted the design-first workflow. See [studio-design-library-plan.md](studio-design-library-plan.md).
