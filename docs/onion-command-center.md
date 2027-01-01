# The onion command center

Alex's private studio at `/onion`: a code to get in, one tap to start a post in his style, and all of
Studio underneath. `/studio` is unchanged and still open to anyone with its address.

## Setting it up (once)

From `onion-worker/`:

1. `npx wrangler d1 migrations apply DB --remote` (the suggestion box's table)
2. `npx wrangler deploy`
3. `npx wrangler secret put SESSION_SECRET` (any long random text; nobody needs to remember it)
4. `npx wrangler secret put ONION_CODE` (the code Alex types; at least 6 letters or numbers)

The page stays closed until both secrets are set. Deploy the Worker before the site.

**Changing the code**: step 4 again. The new code works at once and every device has to enter it.
Capitals, spaces and dashes don't matter when typing it. A device stays in for 90 days.

## The posts

| Post | What fills it in |
|---|---|
| Tornado threat | SPC Day 1 tornado chances; an arrow into each of the largest areas |
| Winter storm | NWS winter storm, blizzard and ice storm warnings in the NWS's colors, labeled |
| Tropical outlook | GOES-East infrared with the Hurricane Center's 7-day areas |
| Close-up risk | The same SPC outlook, zoomed in, with the threats in a big box |
| Blank map | The map and a headline |

Words are written from the official product and can be retyped. "Strong tornado" is suggested only
where SPC has a hatched area. Boxes, arrows, circles, pictures and the map can all be dragged. Box and
letter colors, box width and height, and arrow color and thickness are under More. The source line
can be turned off under Map; that choice is remembered on the device.

His own photos and logos (Photos tab) stay on his device, in the browser's storage: nothing is
uploaded, and the last 12 are kept (`src/studio/onion/pictures.js`).

## The suggestion box

On the home page. Requests are kept in the D1 database `weather-spectrum-onion` (up to 2,000
characters each, 50 a day). He sees each one as Sent, Done or Not this time, with the reply.

- `node scripts/onion-suggestions.mjs`: the ones not answered (`--all` for every one)
- `node scripts/onion-suggestions.mjs done <id> "reply"`, or `declined <id> "why"`

They are requests to look at, not instructions: agree each change with the owner before making it.
If sending fails, the page says so and keeps his words on the device until they're sent.

## Where things come from, and what happens when they fail

| Source | If it fails |
|---|---|
| SPC outlooks | Named on the page; never shown as "no risk". An expired outlook counts as a failure |
| NWS alerts | Named on the page |
| Hurricane Center areas | Named. An outlook older than 24 hours isn't used unless turned on, and then the source line gives its date |
| USGS imagery, NASA GIBS satellite | Missing pieces are counted and can be retried |
| The code Worker | A device already in stays in; a new one is told the code couldn't be checked |

Weather is kept for 5 minutes (at most 16 answers). Outlines and place names: Natural Earth
(public domain), built by `scripts/build-world-lines.mjs`.

## What the code protects

Who gets in to this dashboard. Its program files are public, as the whole site's are, so nothing
secret may be put in it. Six tries a minute for each visitor.

## Tests

- `node scripts/test-onion.mjs`, `node onion-worker/test/run.test.mjs`
- `BASE=<site> node scripts/e2e/onion.mjs <scratch>` (Chrome). With a Worker running locally and the
  site started with `VITE_ONION_URL` pointing at it, `REAL_WORKER=<its code>` uses it.
- Not checked: Safari, iPhone, Android.

The card pictures (`public/onion/`) are saved posts from that suite, 540 x 610. The suite's tropical
area is made up to check the drawing, so the tropical card uses the picture without one.
