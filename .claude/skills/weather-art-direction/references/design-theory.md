# Design theory, applied to weather pieces

**Sourcing.** The principle list in §1 follows Figma's resource-library article *13 core graphic design principles* (alignment, contrast, balance, hierarchy, color, white space, proportion, repetition, rhythm, movement, emphasis, proximity, unity), read 2026-12-07. Each principle's short definition is paraphrased from that article. The "In a weather piece" column is this project's adaptation. Color guidance in §2 combines standard practice with this project's own rules.

## 1. Thirteen principles, and what each means here

| Principle | Figma's gist (paraphrased) | In a weather piece |
|---|---|---|
| Alignment | Arrange elements to a shared edge, center or baseline; use a layout grid | Every element aligns to a region edge or a flowline (composition-systems §1). The legend aligns with the map's edge, not just "near" it. Big type aligns optically: round letters and caps overshoot the edge, so nudge them. |
| Contrast | A clear difference in color, size, weight, shape or alignment draws the eye; put the most contrast on what matters, and avoid so much that it jars | The data already has the strongest contrast (alert colors, radar). Design contrast goes to the **message**, and to the data only through framing. Two loud things cancel each other out. |
| Balance | Symmetrical or asymmetrical distribution of visual weight; use white space against clutter | A dense radar field is heavy, so balance it with open space or one strong type block, not more boxes. Asymmetry is usually more natural for maps, whose weather is rarely centered. |
| Hierarchy | Order by importance; most important first, emphasis for key details | Message, then evidence (map, values), then accountability (times, credit). Check the actual eye path on the render. |
| Color | Color theory and color psychology; check accessibility for color-vision deficiencies | See §2: two palettes, and the data palette is not yours. |
| White space | The amount depends on purpose; information-dense designs use less | Weather pieces are often dense; white space then lives in *consistent gutters and margins* rather than big empty areas. In a live warning, empty space around the alert is a feature. |
| Proportion | Relative size and weight signal importance; balance heavy with light | The map's share of the frame states its importance. A map squeezed to 30% of a radar graphic says the words matter more than the weather. Is that the intent? |
| Repetition | Reuse colors, shapes and fonts for cohesion; use a design system | One look across every piece and shape, the radar Post maker and Studio alike (owner rule). Repetition lives in tokens (families), not copy-paste. |
| Rhythm | Spacing of repeated elements: regular, random, flowing or progressive | Rows of facts, a timeline's ticks, small multiples: use regular rhythm for comparison. A track's arrival list can use progressive rhythm (spacing growing with time) only when the spacing *is* the data's timing. Otherwise it fakes data. |
| Movement | Guide the eye, using Z, F or layer-cake reading patterns | Social feeds are read top-down and fast (F, layer cake). 16:9 broadcast is scanned in a Z. Place the message where the pattern starts. In video, movement is literal: entrances order the reading. |
| Emphasis | Make the focal point stand out through color, contrast, white space or proportion | **One** focal point per frame. If the headline and a count both shout, pick one. |
| Proximity | Group related items; separate unrelated groups with space | Value with label, time with the thing it times, legend with its map. A credit floating away from its map invites misattribution. |
| Unity | All the principles working together; consistent colors, fonts and shapes | A family's tokens applied whole. Mixed radii, three gray tones and two accent hues are the commonest unity failures in generated layouts. |

## 2. Color: two palettes

**The data palette** is fixed by sources and by Studio:

- NWS alert colors;
- radar color tables (published, citable);
- SPC category colors and product colors;
- statistics ramps;
- legend swatches.

The design never changes these values, never recolors them for harmony, and never builds a gradient or decor out of them that a viewer could read as data.

**The design palette** is free within a family's tokens: `bg`, `surface`, `surface2`, `line`, `text`, `sub`, `faint`, `accent`, `accent2`. Rules:

- **Don't impersonate data.** No decor in a hue a viewer could read as a warning, a radar return or a risk category. An accent the same red as a Tornado Warning polygon makes the warning harder to see and suggests danger where there is none.
- **Recede when data is loud.** Over radar, use neutral surfaces and one restrained accent. Save saturated accents for pieces without colorful data (statistics, typographic posters).
- **Use the signal deliberately.** Recipes can tint a region or bar with the data's color (`color: 'signal'`, `ink: 'signal'`). That ties the frame to the alert, but only one tie is needed. Repeated signal color turns the frame into the warning.
- **Design for color-vision deficiencies.** Never encode meaning by hue alone in your design layer; use position, labels and shape too. Check renders with a deficiency simulation (Chrome DevTools rendering emulation) when the piece leans on color.
- **Dark and light.** Dark families (broadcast, cinematic) keep radar luminous; light families (editorial, minimal, scientific) look printed but can make radar look garish. Pick by register, then check the specific product. Satellite and terrain basemaps change everything, so render on the real background.
- **Brand.** Weather Spectrum's own look is dark navy with the logo's rainbow spectrum as accent (the Hail Spectrum reference). Because a spectrum is itself data-like, keep it to identity marks (logo, a thin rule, a button), never near a legend.
- **Contrast.** Required information needs at least 3:1 against what's drawn behind it (enforced). Aim for 4.5:1 or better for body text.

## 3. Restraint, by register

| Register | Expressive budget |
|---|---|
| Live warning | Near zero. The alert, the map, the times. Design is clarity, alignment and type quality. |
| Forecast or outlook | Low to medium. A clear structure, one accent, calm surfaces. |
| Recap, replay or statistic | Medium to high. Editorial structure, a stronger typographic voice, a break of the grid if it earns it. |
| Feature or explainer | High. Narrative construction and art direction. Integrity still applies in full. |

Canvas-design's advice holds at every level: before adding something, ask how to make what's there more exact. In weather graphics the best "craft" is usually invisible: a perfectly framed map, consistent spacing, a headline broken by sense.
