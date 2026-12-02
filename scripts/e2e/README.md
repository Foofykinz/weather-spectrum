# Browser tests for custom forecasts

End-to-end tests that drive the Studio in headless Chrome through the Chrome
DevTools Protocol (`cdp.mjs`, no extra packages; Node 22 has `WebSocket`).

They use test hooks (`window.__fx`, `window.__studio`) that exist only in the
dev server or in a build made with `VITE_E2E=1`. The site's real build
(`npm run build`) never includes them.

## Running

1. Start the dev server: `npx vite --port 5199 --strictPort --host 127.0.0.1`
2. Run a test, giving it a scratch folder for browser profiles, downloads and screenshots:
   `node scripts/e2e/forecast-m1.mjs <scratch folder>`

| Script | What it checks |
|---|---|
| `forecast-m1.mjs` | Polygon drawing, clicks land within 1.5 px, alignment at several zoom levels, after panning and in all four shapes (by reading canvas pixels either side of an edge), vertex move, insert and remove, moving a shape, undo and redo, Escape, Ctrl+Z inside a drawing, self-crossing split, Delete |
| `forecast-m2.mjs` | Categories, overlap shows only the top category in its legend color, category edits, legend contents, save blocked without times, official alert names refused, designation drawn over your layers, PNG export, every-shape zip, project save and restore, older projects, next-forecast copies, brand kit byline |
| `forecast-m3.mjs` | Freehand areas (area kept within 3%), freehand lines, smooth contours, labels, points, arrows, circles (radius checked on the ground), lock, duplicate, delete, nudge, every template; on an emulated phone: finger drawing and two-finger zoom |
| `forecast-m4.mjs` | Fronts, dryline, trough, isobar, pressure centers, temperatures, storm motion, flip, legend key; live NOAA reference layers (WPC, SPC, NEXRAD, GOES) with credit and issue time, "in the saved image" on and off |
| `forecast-m5.mjs` | GeoJSON export and import (through the file picker), your own templates, "Start the next forecast" |
| `forecast-m6.mjs <scratch> sweep\|video\|perf` | Every existing Studio template still loads, a graphic still saves, a video still saves (MP4); performance with 300 areas and 90,000 points |
| `forecast-seo.mjs` | The two landing pages on a computer and a phone, and their links into the Studio |
| `studio-audit.mjs` | What the December 2026 audit corrected: incremental undo, radar choices in saved projects, clip players and decoded sound let go, reference layers never saved half-loaded, lazily loaded parts (docs/studio-audit.md) |
| `composition-a.mjs` | Compositions: two and four independent map panels, geography by pixel, clipping, isolation from the shared layout, determinism, memory, protected pass, text overflow (docs/studio-composition.md) |
| `composition-b.mjs` | Your elements in Studio: old layers look identical as elements in all shapes; add, drag, resize, rotate, marquee, group, typed numbers, keys, undo, save and reopen, old projects |
| `render-parity.mjs <scratch> capture\|compare <dir>` | Existing templates draw exactly as before (48 frames, pixel by pixel) |
| `audit-bench.mjs <scratch> [history\|render\|media\|all] [--json file]` | Performance and memory numbers (prints numbers, not pass/fail) |
| `make-forecast-examples.mjs <scratch> <public/examples/studio>` | Makes the landing pages' sample images (marked "Sample drawing, not a forecast") |

For performance numbers that match the live site, test a production build:
`VITE_E2E=1 npx vite build --outDir dist-e2e`, then `npx vite preview --outDir dist-e2e --port 5200` and `BASE=http://127.0.0.1:5200 node scripts/e2e/forecast-m6.mjs <scratch> perf`.

The geometry, time, category, integrity and GeoJSON rules have their own
Node tests: `node scripts/test-forecast.mjs`. The undo history and memory
budgets: `node scripts/test-studio.mjs`. Compositions: `node scripts/test-composition.mjs`.
