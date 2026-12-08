# Studio starting points: plan

The owner's brief (2026-12-08): Studio should give six distinct creative starting points per graphic type, plus a rich library of elements. These are not finished templates. The user decides the final composition. Remix switches between the starting points and keeps the user's weather, branding and own content. It never rearranges anything at random.

## Owner decisions (2026-12-08)

1. **Outlooks first.** That covers SPC's official convective outlooks (the "Severe risk outlook" template and the severe-risk post) and the user's own outlooks (Custom forecasts: severe, tornado, hail, wind). Both use one set of six starting points. Other graphic types follow the same method later.
2. **Only disclosures required by law or license stay mandatory.** Each goes in small text at the bottom, where it makes sense, and the user can move and resize it. The project's own disclaimer is now an editable default (see Disclosures). Legends, valid and issue times, headlines and the rest become optional additions. They don't block saving.
3. **No babysitting.** Placeholder text such as "Headline here" doesn't block export. There are no nag warnings.

## Disclosures (owner decision, 2026-12-08)

The "Not a National Weather Service product" line was the project's own policy. No law or agency requires it, and the owner scrapped it as a requirement.

- **Independent outlooks:** the line starts as an editable default, in small text at the bottom. People can edit it, move it, resize it or delete it.
- **The large "Independent forecast" badge** is no longer required.
- **Official products:** the source line is likewise an editable default.
- **The only disclosure that stays mandatory:** a map tile credit, where the tile license requires attribution. It's small, movable and resizable.

**Scientific integrity stays fixed.** It isn't a warning; it's the data:
- an official outlook's categories, colors and legend swatches always match the product;
- areas are never edited, recolored or relabeled;
- times are shown as issued, whenever they're shown.

## The six starting points (outlooks)

Each starting point is a layout plus a look, in 4:5, 1:1, 9:16 and 16:9. It's sparse: the map, a headline placeholder, a description placeholder and the disclosure. Nothing else is placed unless it defines the composition.

| Starting point | Idea |
|---|---|
| Clean | Light, sharp colors. The map leads. |
| Dark Cinematic | Dark and atmospheric. An immersive map, with gradients and elements that fade into it. |
| Contemporary | Muted, balanced. Even spacing; elements distributed. |
| Dramatic | High contrast and big type. A map-led canvas with overlays placed to leave room. |
| Minimalist | Restrained. The map takes about half the canvas, with open space for text. |
| Broadcast | TV-style: sharp type, a cinematic map, structured panels and a lower third. |

Method, from this session's work:
1. Design each starting point as a prototype first.
2. Rebuild it in the composition engine (`library/`).
3. Render and inspect every shape.

The three forecast designs from earlier today become raw material. Full bleed is close to Dark Cinematic; Ladder is close to Dramatic; Briefing is close to Minimalist and Contemporary. They get stripped down to starting points.

Placeholders are "Headline here" and "Description here". Each has **Insert official text**, which inserts the product's own wording (the SPC outlook summary, or the risk headline). The inserted text is the official wording, bound and credited.

## Element library

Everything is individually editable, and each element shows a real preview, drawn by Studio from the user's own data:
- legend arrangements (columns, rows, card, inline, pill);
- headline and text treatments;
- arrows and annotations;
- charts;
- information cards;
- official product text;
- shapes, gradients and backgrounds;
- map frames and arrangements;
- banners and lower thirds.

The existing Elements panel and saved designs are extended, not replaced.

## Workflow

1. **Pick a graphic type:** see its six starting points, with previews of your own outlook, plus **Blank canvas**.
2. **Remix:** preview and switch among the six. Your weather, branding, own elements and text are kept. Locks still apply. Recipe "Automatic layouts" stays available.
3. **Guided creation:** an optional short interactive tour of the products, elements and customization tools. The existing Learn center is reused.

## Milestones

| | Milestone | Accepted when |
|---|---|---|
| S1 | Disclosure and blocker changes | Disclaimers are editable defaults; license-required credits are small, movable and resizable but can't be deleted. Legends and times are optional. No placeholder blocking. Existing projects open unchanged. Tests are updated with the reason stated. |
| S2 | Placeholders and "Insert official text" | Official wording is inserted bound and credited, for SPC and for your own outlooks |
| S3 | Six outlook starting points | Each prototyped, rebuilt in all four shapes, rendered and inspected. They're distinct from each other (wireframe distance). |
| S4 | Type-first picker and Remix between the six | Your content is kept across switches. Locks are honored. Undo, save as copy and compare are unchanged. |
| S5 | Element library with real previews | The categories above. Each element is editable and inserted where it fits. |
| S6 | Guided creation | Optional, skippable, and never shown again once dismissed |
| S7 | Verification | Render parity for existing pieces, e2e remix and starting points, bundle budget, docs |

## Risks

- **Changing what blocks a save is a behavior change.** The owner approved it here. Existing saved projects must open and export exactly as before.
- **Light "Clean" against the dark brand default.** Data colors have to be checked on light backgrounds (contrast of the yellow "Marginal" and similar categories).
- **Six looks × four shapes is 24 layouts per graphic type.** Quality over count: a starting point that doesn't hold up in a shape is fixed before it ships.
