# Visual storytelling, cartography and motion for weather

**Sourcing.** Standard information-design and cartographic practice, adapted to Studio, plus the award organizations' stated values (cited in `quality-evaluation.md` and `sources.md`). The Reuters Graphics index was reachable, but its individual graphics (on reuters.com) refuse automated fetches. Weather examples from the index are listed in `sources.md` for a person to study directly; nothing here describes their contents.

Contents: 1. The message comes first · 2. Story structures · 3. Cartography for weather · 4. Annotation · 5. Uncertainty and time · 6. Motion and video

---

## 1. The message comes first

A weather piece is read in seconds, on a phone, often by someone deciding whether to act. Before layout, write:

- **What, where, when**, in one line: "Tornado Warning · Moore and Norman · until 7:45 PM CST".
- **So what**: the single most useful thing the viewer gains, such as where it's heading, how big, or how unusual.
- **Proof**: which element shows it (the map, a value, a chart).

If the piece can't be summarized in one line, it is two pieces. In video, they can be two scenes.

## 2. Story structures

| Structure | Order | Fits |
|---|---|---|
| Inverted pyramid | message, then evidence, then detail | live warnings, outlooks |
| Look then read | image first, words land after | dramatic radar, satellite, replays |
| Then, now, next | past, present, forecast | event coverage, recaps |
| Scale first | a number, then where, then context | statistics, records, outbreak counts |
| Zoom | region, then locality (inset) | warnings within a larger outbreak |
| Compare | A vs B with an identical scale | year vs year, before and after |
| Path | along a track or axis | tornado tracks, storm motion with estimated arrivals |

Pick the structure, *then* the recipe (or a new archetype) that expresses it. Two candidates with the same structure and a different look are not two directions (SKILL.md step 3).

## 3. Cartography for weather

- **Framing is editorial.** The view says where the story is. Frame the warned area, the outlook's risk or the storm, with enough surrounding geography for the viewer to find themselves: a known city, a state line, an interstate. In Studio the framing is the map's `view` (lon/lat). A layout may move the panel's box; it must not crop the story out of the view.
- **North stays up; maps never rotate** (engine rule).
- **Locator and inset.** For a local story, a small regional inset answers "where is this?". Studio has a region-with-inset map set and linked maps.
- **Labels.** City labels are wayfinding. Keep the cities that matter to the story and let others go (`labels` settings). Your type must not land on them.
- **Basemap.** Plain, terrain or night. Muted basemaps make radar read. Don't put a colorful terrain under colorful radar.
- **Legend.** One per map, matching it exactly, close to it, ordered like the data (low to high, or by severity). It is required, so design it as part of the composition, not a sticker.
- **Scale and units.** Distances and speeds come from the source. Arrival times are estimates and say so.
- **Several maps.** Use the same projection, scale and legend when the maps compare. Otherwise the comparison lies. Linked maps share one view.
- **Radar specifics.** One site's scan per panel (Studio enforces this per radar site). Scan time is shown. Smoothing and color tables come from published sources.

## 4. Annotation

- **Annotate on the data where it happens.** A short label with a leader line at the place (Studio `callout`, which follows its lon/lat through view changes) beats a numbered key.
- Annotations state **observations or official statements**, such as "Confirmed tornado (NWS)". They never state speculation as fact.
- **Three to five annotations at most** per frame. Each one competes with the weather.
- Leader lines are thin, quiet and straight or single-elbow. They point at the place, not near it.

## 5. Uncertainty and time

- **Show uncertainty the way the source does.** For example, SPC probabilities as probability contours, and NHC cones as the cone. Never invent a visual of uncertainty the source didn't publish, and never make a probabilistic product look deterministic (no sharp "it will hit here" lines).
- **Every piece is timestamped.** Issue, valid, scan, or "kept as it was on …". Place the time where it is read with the map, not only in the footer. In video, the clock or radar time is part of the frame.
- **Kept or pinned data** shows its own time. A design that makes old data look live (a "LIVE" badge, a pulsing dot) is a defect.

## 6. Motion and video (`animate.js`; studio-engine §6)

- **Motion orders reading.** What enters first is read first. Bring in the message, then the evidence, then the detail. Required information is present and still from the frame it first appears in.
- **Entrances**: fade, rise, drop, left, right or pop, at about 0.3 to 0.6 s. One entrance style per piece, plus at most one accent, reads as a system; six styles read as a demo reel.
- **Holds**: after the last element lands, hold long enough to read everything twice (typography §8). Social viewers pause on a held frame, so make the held frame a complete graphic.
- **Camera moves** (map `view` keys): slow, eased, purposeful (region to locality, along a track). Never move the camera and animate many words at once, because the eye can only follow one.
- **Radar loops**: the loop is the motion. Keep the design static around it.
- **Scenes**: each scene has one message. Transitions are the same type throughout, unless a change marks a change of section (then, now, next).
- **First and last frames** are thumbnails and the final impression. Inspect both as stills (SKILL.md step 7).
- **Sound and captions**: captions have their own zone (`captionSpot`). Keep headline and required information clear of it.
