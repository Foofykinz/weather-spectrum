# Content-Security-Policy

The full policy is served as **Content-Security-Policy-Report-Only** (public/_headers): browsers log what it would block, in the console only, and block nothing. There is no report endpoint, so nothing is sent anywhere; adding one is telemetry and waits for the owner's approval. The only enforced CSP directive is still `frame-ancestors 'self'`, as before.

Cloudflare Pages allows 2,000 characters per `_headers` line (developers.cloudflare.com/pages/configuration/headers). The policy line is about 1,350.

## Check

`node scripts/e2e/csp-report.mjs <scratch>` with `BASE` set to a built site (vite preview of `VITE_E2E=1 npx vite build --outDir dist-e2e`). Neither vite preview nor the dev server reads `_headers`, so the check adds the policy to every page and script response itself, through the DevTools protocol (`Fetch.fulfillRequest`; `continueResponse` doesn't apply a policy). A canary request to an unlisted host must be reported, otherwise the check proves nothing. It covers home, radar (Level III and Level II), lightning, broadcast, events, tornado warnings, the forecast map maker, Studio and admin, then home again with analytics accepted. Needs the internet.

Result, December 6, 2026 (built site at 4821a56 + later commits):

- OneSignal's SDK loads a JSONP script from `api.onesignal.com`. It was added to `script-src`.
- **Remaining violation:** with analytics accepted, `src/components/CookieConsent.jsx` starts Google Analytics with an inline script (`script2.innerHTML = ...`). Before the policy can be enforced, that code has to run in the module itself (define `window.dataLayer` and `gtag` in JS; only the external gtag.js stays a script element). This is a src/ change, scheduled for after the current src/ hold.

## Directives and why

| Directive | Allows | For |
|---|---|---|
| default-src | 'self' | everything not listed |
| script-src | 'self', cdn.onesignal.com, api.onesignal.com, www.googletagmanager.com, 'report-sample' | the app; push notifications (OneSignal SDK and its JSONP); analytics after consent. No 'unsafe-inline' and no 'unsafe-eval' |
| style-src | 'self', 'unsafe-inline', fonts.googleapis.com, onesignal.com | React style attributes and MapLibre/Leaflet inline styles need 'unsafe-inline'; Inter font CSS; OneSignal's prompt CSS |
| font-src | 'self', data:, fonts.gstatic.com | Inter; map glyphs embedded as data |
| img-src | 'self', data:, blob:, https: | map and radar tiles come from many public HTTPS servers (IEM, NOAA, USGS, NASA GIBS, OpenFreeMap); canvas snapshots are blob/data |
| media-src | 'self', data:, blob: | Studio's recorded and exported video, voiceovers |
| connect-src | 'self', data:, blob:, the data hosts below, both Workers, fonts, OneSignal, Google Analytics | every fetch the app makes |
| worker-src / child-src | 'self', blob: | radar decoders (same-origin module workers), MapLibre's blob worker, the OneSignal service worker |
| frame-src | onesignal.com, *.onesignal.com | OneSignal's subscription frame |
| object-src | 'none' | no plugins |
| base-uri, form-action, manifest-src, frame-ancestors | 'self' | |

connect-src data hosts: mesonet.agron.iastate.edu (IEM: archives, warnings, Level III mirror, storm attributes), api.weather.gov and www.weather.gov (NWS), www.spc.noaa.gov (SPC), mapservices.weather.noaa.gov and opengeo.ncep.noaa.gov (NOAA map services), the three Unidata NEXRAD buckets on s3.amazonaws.com, the GLM and notification Workers on workers.dev, tiles.openfreemap.org, gibs.earthdata.nasa.gov, basemap.nationalmap.gov.

## Before enforcing

1. Move the analytics init out of the inline script (above), and rerun the check.
2. Run the check across Studio's longer flows too (Outbreak Replay, tornado replay, video export, gallery). The page list above loads each page, but doesn't drive every feature.
3. Watch real browsers' consoles on a preview deploy for a few days, then rename the header to Content-Security-Policy, keeping the Report-Only line out.
4. A new external host in the app needs a line here and in the policy, or it breaks once enforced.
