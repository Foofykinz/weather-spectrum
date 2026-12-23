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
| G1 | Visual presets (4-6, done well) | partial (5 presets; per-preset screenshots next) |

## P3 — Advanced
Warning evolution (reuse Outbreak Replay), racing bars / rankings, milestones/annotations,
year comparisons, archive Worker + D1 registry (local only), scheduled ingestion.

## P4 — Refinement
Performance passes, mobile, accessibility, cost model, provisioning scripts, docs.
