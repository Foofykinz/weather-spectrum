# Animation Corner — roadmap

Templated, data-driven weather animations inside Studio: pick a template, pick a place and time,
customize, preview, export MP4. Built on Studio's composition engine and export path; new code
lives in `src/studio/animation/`.

Status keys: **done** (built + tested), **partial**, **next**, **later**, **blocked**.

## P0 — Foundation
| # | Milestone | Acceptance | Status |
|---|---|---|---|
| A0 | Audit (Studio, GLM, Cloudflare, Hail Spectrum MESH) | findings in `infrastructure.md`, `data-sources.md` | done |
| A1 | Equal-area analysis grid + sparse grid container | round-trip + area tests | done |
| A2 | Deterministic timeline + accumulation engine (checkpoints) | same t → same state regardless of history; tests | done |
| A3 | Animation controller implementing Studio's replay contract (`mapData`/`words`/export hooks) | preview + export draw through existing `drawElementsIn` | done |

## P1 — Flagship
| # | Milestone | Acceptance | Status |
|---|---|---|---|
| L1 | GLM historical ingest (bounded, resumable, idempotent, coverage-accounted) | real week archived; manifest; tests | done (week 2025-05-15..21; manifest/D1 registry: next) |
| L2 | Lightning density renderer (log ramp, recent glow, legend, histogram, counter) | screenshots 16:9/9:16/4:5/1:1 | done |
| L3 | Animation Corner entry + gallery + lightning template; MP4 export verified with ffprobe | e2e suite | done (`scripts/e2e/animation.mjs`, 33 checks) |

## P2 — More products
| # | Milestone | Status |
|---|---|---|
| T1 | Tornado tracks accumulation + EF category reveal (Kansas default) | done |
| R1 | Hail / wind report accumulation templates (day-resolution; reports have no time of day) | done |
| H1 | MESH hail-day derived archive from Hail Spectrum daily fields (read-only) + hail swath accumulation (coverage, max size, hail days, repeat impacts) | done (Mar–Jun 2025 derived; distinct-event counts: later) |
| R2 | Hail by size reveal; significant hail / wind; smallest-report filter | done |
| G1 | Visual presets (4-6, done well) | done (5 presets, reviewed from renders) |

## P3 — Advanced
| # | Milestone | Status |
|---|---|---|
| W1 | Warning evolution | done as links to Outbreak Replay + time-frame warning map (no second warning system) |
| M1 | Highlights / milestones (deterministic, scoped, optional) | done |
| I1 | Archive Worker + D1 registry + uploader (local) | done; provisioned, uploaded and deployed 2026-12-23 |
| L4 | Daily lightning rollup (ranges past 62 days, up to a year a day at a time) | done; live 2026-12-23 (May 2025 uploaded) |
| H4 | Preliminary hail and wind reports for years after SPC's final files (2026), read in place from Hail Spectrum | done locally 2026-12-23; plugin deploy + push need approval |
| H3 | Hail plugin: Hail Spectrum's MESH and swaths read in place, all dates 2020-10-14 → today | done; deployed 2026-12-23 |
| H2 | Distinct hail storm swaths from Hail Spectrum's clustered EFC swaths (read-only) | done (Mar–Jun 2025 exported; count in the swath animation) |
| C1 | Racing bars / state and county rankings | later |
| C2 | Year-versus-year comparisons | later |
| S1 | Scheduled daily GLM ingest (cron Worker or local task) | later (design in infrastructure.md) |

## P4 — Refinement
| # | Milestone | Status |
|---|---|---|
| P1 | Bundle: measured (+8.9 KB gzip on Studio); lazy layout module | measured; lazy layout later |
| P2 | Density raster in a Web Worker / OffscreenCanvas | later (p95 66 ms scrubbing today) |
| M2 | Mobile: panel reachable under Properties > Data at 390 px, no overflow | checked in Chrome emulation; real devices not verified |
| A1 | Accessibility: panel controls labeled; color ramps lightness-monotone | partial (no screen-reader pass yet) |
| D1 | Cost model, provisioning plan, docs | done (infrastructure.md) |

## Next recommended milestone
Daily lightning rollup (L4) + a second bounded GLM sample (e.g. a whole month), then the approved
remote provisioning and upload, so Animation Corner's lightning works on the live site.
