# Dependency audit and the Vite upgrade (investigation, December 7, 2026)

## Audit

| Scope | Result |
|---|---|
| Production dependencies (what ships to browsers): `npm audit --omit=dev` | 0 vulnerabilities |
| Development tooling | 2: **vite 4.5.14** (high: the dev server can serve files outside the allowed set) and **esbuild** through it (moderate: any website can send requests to the dev server and read the response) |
| Notification Worker, GLM Worker | reported by CI's audit job (uploaded as artifacts); wrangler is dev-only |

Both findings affect only `npm run dev`, the local development server, and only while it runs. Neither is in the built site. Until the upgrade, the dev server should stay bound to 127.0.0.1 (the default; the test scripts use `--host 127.0.0.1`). The fix is Vite 8 (`npm audit fix --force` would install it), a major upgrade four versions on.

## Trying Vite 8

Done in a throwaway copy of the repository (vite 8.4.1, @vitejs/plugin-react 6.3.1, Node 22.17). Nothing in the repository was upgraded.

What it found, in order:

1. **CSS minification refused a junk rule.** Vite 8 minifies CSS with Lightning CSS, which rejected `.\[-\:T\]{-: T}`. Tailwind generated that rule from a regular expression in src/studio/outbreak/radar.js (`/[-:T]/g` reads like an arbitrary-property class). Vite 4 shipped it in the live CSS. **Fixed on main** (97e890b): the regex is now `/\D/g`, with the same output.
2. **The prerender crash**, `window is not defined` from Leaflet after all pages were written. It turned out not to be a Vite 8 problem: **main's own build has failed the same way since d258772** (on origin/main). **Fixed on main** (26e0d34): browser-only lazy parts are never loaded during the server render, and the prerender uses React's production renderer. That second change also stopped React's development build writing a debug message and stack trace (with the build machine's file paths) into 32 pages.
3. **Chunk hash format.** Rolldown names chunks `name-<8 base64url>.js` (`-` and `_` included), not `name-<8 hex>.js`, so the bundle budget didn't recognize any chunk. **Fixed on main** (4843d08): both formats are recognized.

With those three, the Vite 8 build passes: client, server render and all 40 prerendered pages, the bundle budget, and no page carries paths or stacks. Sizes are slightly smaller than with Vite 4:

Same commit (4843d08), same machine:

| | Vite 4.5.14 | Vite 8.4.1 |
|---|---|---|
| Studio chunk | 963.6 KB | 929.8 KB |
| index chunk | 469.1 KB | 463.8 KB |
| All JavaScript | 3,771.4 KB (50 chunks) | 3,710.2 KB (51 chunks) |
| npm run build (client, server render, prerender) | 27 s | about 9 s |

Other changes in the Vite 8 output: an INEFFECTIVE_DYNAMIC_IMPORT notice for src/studio/reports.js (imported both statically by Studio and dynamically by the outbreak and tornado loaders, so it stays in Studio's chunk). A notice about chunking, not an error.

## Browser suites on Vite 8

The CI set (unit suites, plus every browser suite that needs no outside service), run against a VITE_E2E=1 Vite 8 build served by Vite 8's preview, and Vite 8's dev server for suites that import source files:

- Unit suites: all pass (test-outbreak 101, test-tornado 21, test-live 13, the rest unchanged). glm-worker first failed with ERR_MODULE_NOT_FOUND because the throwaway copy hadn't installed glm-worker's own packages; installed, 13 pass. Not Vite.
- Browser: forecast-m1, m2, m3, m5, forecast-seo, stats-studio (35), stats-events (17), admin-auth (15) pass.
- forecast-m4: first run crashed on an NOAA map service timeout (mapservices.weather.noaa.gov, 20 s); rerun, 19 pass and 1 fails, **the same check failing the same way on Vite 4** ("left out of the image when that is off": the pixel compared reads a live forecast reference layer; cause not investigated). Not Vite.
- Not run on Vite 8: the suites that need the internet (Studio replays and video export, radar, composition, gallery). Video export (WebCodecs, the replay's frame matching) is the largest remaining risk and needs those before the upgrade lands.

## Recommendation

Upgrade, as its own change, after the owner agrees: vite ^8.4, @vitejs/plugin-react ^6.3, nothing else in package.json. The three fixes it needed are already on main and are right with Vite 4 too. Before merging: run the internet suites (`node scripts/test-all.mjs --e2e` without --offline) on the upgraded tree, and a preview deploy to look at the radar page, Studio export and the broadcast screen in a real browser. Vite 8 requires Node ^20.19.0 or >=22.12.0 (its package engines); CI uses 22. The vulnerabilities fixed are in the development server only; the built site has none either way, so this isn't urgent, and it isn't worth doing in a hurry.
