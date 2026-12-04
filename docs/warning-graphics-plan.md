# High-end warning graphics: plan

Goal: warning graphics as polished as the best live-coverage accounts make, from either the
radar page's Post maker or Studio, in seconds, during an active event. Our own look (navy,
the spectrum accents, the logo), not a copy of anyone else's.

## What the references do well

Three examples studied (2026-12-04): an AguaCero-style radar card, a Weatherwise-style
"PDS Tornado Warning" board, and a radar app's warning popup.

- **One clear hierarchy.** First the event, then the place, then what's happening ("a
  considerable tornado is on the ground here"), then when it ends. Everything else is
  secondary and smaller.
- **Condensed, bold, mostly uppercase type.** It fits a lot into a phone-sized picture and
  still reads at a glance.
- **Panels that sit on the map.** Dark, slightly see-through, with a colored header and
  rounded corners: a warning card, an arrival board, a header bar.
- **Data that answers "is it coming to me?"** This is the storm's motion as an arrow, a
  ring around the circulation, and estimated arrival times for the towns in its path.
- **Restrained maps.** The basemap is dark and muted so the radar and the polygon stand
  out. Towns in the path are large and bold; other towns are small. Roads are faint but
  present. The radar is smooth, not blocky.
- **A polygon that pops.** A thick double stroke (dark edge plus color) or a soft glow, so it
  reads on any radar color.
- **Plain-language legends.** "Light, moderate, heavy, extreme" instead of dBZ numbers,
  for a general audience.
- **A small brand.** A chip in one corner, not a footer bar.

## What we already have

- **Live NWS warnings with their official tags:** tornado observed or radar indicated, the
  tornado and storm damage threats, max hail and max wind. The PDS and Tornado Emergency
  headlines are already detected (`warnings.js` `dangerOf`, `post.js` `warningName`).
- **Counties and expiration times.** The new `stormLocation()` also pulls the warning's
  "At 10:00 AM CST..." sentence.
- **Storm motion in every warning,** not used yet: `eventMotionDescription`
  ("...239DEG...28KT...32.2,-89.83"). That's the storm's position and the direction it's
  coming from at a stated time. It makes a track arrow and arrival times possible.
- **A town list with coordinates and population** (`public/data/towns.json`,
  `cities.json`).
- **The renderers:** the radar Post maker (`radar/post.js`) and Studio's Warning on radar
  post (`studio/radarWarning.js`), with Level III scans drawn bin by bin.
- **Fonts:** Oswald, Bebas Neue and Inter are already available.

## The plan

### 1. Warning facts (data, unit tested)

`src/warnings/facts.js`, shared by the radar page and Studio:

- `motionOf(w)`: { at, lat, lon, toward (degrees), mph, words: "NE at 32 mph" } from
  `eventMotionDescription`. The NWS gives the direction the storm comes *from*, so add 180°.
  Knots are converted to mph.
- `trackOf(w, minutes)`: the storm's projected position every 5 minutes until the warning
  expires.
- `arrivalsOf(w, towns)`: the towns inside the polygon (or within about 3 miles of the
  track) that the storm is moving toward. Each gets an estimated time and minutes from
  now; up to 5 are returned, nearest first. Towns already passed are dropped. Nothing past
  the expiration.
- `statusLine(w)`: the "what's happening" line, written only from official tags. Examples:
  "A confirmed tornado is on the ground" (OBSERVED), "Radar indicated rotation", "A
  considerable tornado is on the ground here" (PDS + observed), "Tornado emergency".
  Nothing is stated that the NWS didn't say.
- `expiresIn(w, now)`: "Expires 6:30 AM CT (52 min)".

**Accuracy rules:**
- Arrival times are always labeled as estimates from the NWS storm motion at its stated
  time, e.g. "Estimated from the NWS storm motion at 5:41 AM."
- They're hidden when the motion is more than 20 minutes old or the storm has no motion
  (flash flood warnings, for example).

### 2. A warning design kit (one look, drawn on canvas)

`src/warnings/kit.js`: shared drawing pieces, all following the brand kit (colors, logo,
font).

- **Header bar:** event name in the warning's color, plus the place ("BALDWIN COUNTY, AL").
  PDS and emergency versions get a stronger treatment (a solid color band and an icon).
- **Status strip:** the status line, with the key words in color, and the expiration
  with its countdown.
- **Warning card:** the AguaCero-style panel. Event, expires, the action line ("TAKE
  COVER NOW" for tornado warnings, from the NWS call to action), then hail, wind, tornado
  status, motion, counties and radar site.
- **Arrival board:** town, estimated time. The next town is highlighted, and later ones
  are dimmed.
- **Track arrow:** a wide translucent arrow from the storm's position along its motion,
  with optional 15/30/45-minute ticks.
- **Storm marker:** a ring at the NWS storm position.
- **Polygon style:** double stroke (dark outline plus warning color) or a glow, with a
  faint fill.
- **Tiered town labels:** towns in the path in large bold type; the rest small, uppercase
  and spaced out.
- **Plain legend:** light, moderate, heavy, extreme (reflectivity), or "toward / away"
  (velocity).
- **Brand chip and time chip:** a small logo and site in one corner; the radar site and
  scan time in another.
- **Typography:** add a condensed sans for headlines, e.g. Barlow Condensed (open license,
  Google Fonts). Inter stays for body text.

### 3. Map quality

- **"Broadcast" map for warning posts:** a dark, desaturated basemap; roads above the radar
  but faint (as of e0aa416, roads sit above the radar on the satellite map).
- **Smooth radar option:** interpolated rendering for posts (the raw bins stay available).
  The blocky look is the biggest thing separating our posts from the references.
- **Render posts at 2x** and scale down, for sharp text and lines.

### 4. Where it shows up

- **Radar page → Post:** new styles "Warning board" (header, status strip, arrival board)
  and "Radar card" (warning card on the map, track arrow). Each works in every size and in
  video (the raw replay can take the same overlays).
- **Studio → Warning on radar:** the same pieces as elements bound to the warning (moveable
  and restyleable in Customize layout), with presets in every shape.
- **Updates:** when the NWS updates the warning (new polygon, new motion), "Remake" picks
  up the newest version and says so ("Updated 5:52 AM").

### 5. Video (later)

The track arrow grows, the countdown ticks, and towns light up as the loop plays over the
radar replay.

## Order

1. Warning facts plus tests (motion, track, arrivals, status, countdown).
2. Design kit, then the "Radar card" style in the radar Post maker (fastest to use live).
3. "Warning board" style with the arrival board.
4. Smooth radar plus the broadcast basemap for posts.
5. Studio elements and presets.
6. Video animation.

## Open questions for the user

- Arrival times: comfortable showing estimates, clearly labeled?
- Look: our navy-and-spectrum brand, or a more neutral broadcast look that brand kits
  recolor?
- Headline font: a condensed font (Barlow Condensed or Oswald), or Inter for everything?
