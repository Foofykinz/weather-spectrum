# Upstream data providers: deadlines and failure behavior

Every request to an outside service ends: with data, an error the page says, or a deadline. Deadlines cover reading the body, not only the headers (`src/utils/fetchTimeout.js`: `fetchBuffered` and `fetchTimed`, **20 s by default**). Read from the code on December 7, 2026.

| Data | Host | Module | Deadline | When it fails |
|---|---|---|---|---|
| Live warnings, watches | api.weather.gov | radar/providers/warnings.js | 20 s | Each stream (warnings, watches, county outlines) fails alone; the status says which; expired warnings pruned on a timer; "none in effect" only from a current feed (5 min) |
| Past warnings (radar loop, replays) | mesonet.agron.iastate.edu (IEM) | warnings.js, outbreak/archive.js | 20 s, 30 s | archive.js: up to 3 tries, Retry-After honored, jittered backoff; a warning whose statements can't be read is drawn from its issuance and listed |
| Level III scans | unidata-nexrad-level3 (AWS) | radar/providers/level3.js | 20 s listing, 30 s file | Error said; listing cache bounded (400 hours) |
| Level II archive | unidata-nexrad-level2 (AWS) | providers/level2.js, level2/worker.js | 90 s, 120 s whole volume, 45 s | Error said ("unavailable"), never endless waiting (radar-smoke covers the source being down) |
| Level II real time | unidata-nexrad-level2-chunks (AWS) | level2/live.js | 20 s listing, 30 s chunk | A failed chunk is retried next update; the volume stays partial until every chunk is in (f710e75) |
| Composite radar tiles (replays) | IEM | outbreak/radar.js | 20 s per tile and decode | 3 tries, 429/503 Retry-After pauses the queue, 404 missing for good, other failures cool down 30 s; an export frame drawn without a tile says so |
| Storm attributes | IEM | providers/storms.js | 30 s, 45 s | Error said; span cache bounded (8) |
| Mesoscale discussions | spc.noaa.gov, mapservices.weather.noaa.gov | radar/mesoscale.js | 20 s | Error said |
| Storm reports | IEM | studio/reports.js | 20 s | Error said |
| Broadcast screen data | api.weather.gov, spc.noaa.gov, IEM | broadcast/*.js | 20 s | Each part fails alone |
| Studio briefing and posts | api.weather.gov, spc.noaa.gov, gibs.earthdata.nasa.gov, mapservices | studio/briefing.js, posts.js | 20 s | Error said per part |
| Tornado tracks, damage surveys | services.dat.noaa.gov | studio/tornadoTracks.js, stats/prelim.js | 20 s (tracks); 45 s per page of surveys | Error said ("didn't answer within 45 s" on a timeout) |
| Lightning | GLM Worker (workers.dev), which reads noaa-goes19/18 (AWS) | radar/providers/glm.js, glm-worker | 20 s browser; Worker 10 s listing, 15 s file | Missing chunks and periods listed as gaps, a failing satellite said (c158f63, 0d61840) |
| Map style | openfreemap / own files | climatology/mapStyle.js; components/radar/VectorBasemap.jsx | 20 s | No basemap; the error goes to the page (onError) and the radar still draws |
| Notifications (admin) | notification Worker | components/AdminNotificationPanel.jsx | 30 s | On a timeout the panel says it may still have gone out; sending again is safe, the server refuses a duplicate (409) and says when it went |

The site's own static files (/data/*.json, /replays/*.json) are fetched without a deadline in several places (Studio, canvas.js, roads.js, TornadoSeason). They come from the same host as the page, so they're left as they are.

## Found without a deadline (December 7), now fixed

- `studio/stats/store.js` and `stats/prelim.js`: the NWS Damage Assessment Toolkit query (services.dat.noaa.gov). The store passed its own plain fetch, so the deadline is set there as well as in prelim.js's default. Checked against the live service: 1,327 surveys for 2026 read through both paths.
- `components/radar/VectorBasemap.jsx`: the map style.
- `components/AdminNotificationPanel.jsx`: sending. Covered by admin-auth (15 pass).
