# Production hardening: plan

Started December 6, 2026 from `b6c526f` (the independent review looked at `88576a4`; `69ba344` added the engineering skill and `b6c526f` changed Outbreak Replay's day-edge following, both after the review). Progress, results and decisions: docs/production-hardening-progress.md. Final report: docs/production-hardening-report.md.

## Scope

In: reliability, data integrity, security hardening of what exists (including the existing admin sign-in), CI prepared locally, observability prepared locally, performance and memory, Studio decomposition where it is low risk, rendering isolation, documentation.

Out (owner's instruction): customer accounts, Clerk, billing, payments, paywalls, cloud sync, paid services, advertising, new product features, other Spectrum repositories. No push, deploy, Cloudflare resource or production setting change. Optional visible source credits stay optional.

## Ground rules

- Nothing existing is removed, simplified or downgraded. Saved projects, recipes, backups and exports keep opening exactly as before.
- Every change is incremental, has a test that fails without it where the failure can be reproduced deterministically, and gets its own commit.
- Missing, stale, unavailable, preliminary and zero stay distinct.
- Unit suites after every change; affected browser suites and render parity after drawing changes.

## Milestones and acceptance criteria

| # | Milestone | Done when |
|---|---|---|
| 0 | Baseline and inventory | Commit, tests, build, bundle sizes, parity reference, dependencies, security posture and persistence written down (progress file, section "Baseline") |
| 1 | CI and release engineering | `.github/workflows/` with unit, build, bundle budget, Worker, offline browser (against the built site) and a separate live-data job; least privilege, timeouts, concurrency, artifacts; branch protection, deploy gating, rollback and preview steps documented. Not enabled remotely. |
| 2 | Replay reliability | Every tile and scan request has a deadline and is cancelled on dispose; every queued promise settles; no late result enters a disposed cache; bounded retries with backoff, jitter and Retry-After; temporary failures recover; decode failures counted; an export frame never passes with tiles it didn't get without saying so; loads are cancelled on project switch. Deterministic tests for stalls, bad images, partial bodies, 429, repeated cancels. |
| 3 | Live data resilience | Provider inventory with failure strategy per source; watches and warnings independent; each stream has last success, data time, freshness, availability, error and retry state; expired warnings never shown as active; Level II live chunk logic audited; failure-simulation tests. |
| 4 | Data gateway foundation | A Worker module (local only, not deployed) with allow-listed adapters, versioned contracts, coalescing, bounded cache, rate limits, health, validation, provenance, freshness, partial responses; browser keeps direct access as fallback; cost and spike strategy documented. |
| 5 | Data integrity | A versioned provenance contract; canonical warning identity including the year, with migration for saved replays; VTEC edge cases tested (New Year, leap year, DST, segments, partial cancels, corrections, upgrades, extensions, multipolygons, missing statements). |
| 6 | Scientific regression | Fixture corpus checked against raw data or an independent implementation; limits documented where no authority is available. |
| 7 | GLM lightning | Deadlines, overlap protection, per-satellite health, partial ingestion kept, missing vs zero distinct; storage design evaluated. |
| 8 | Security | Review of frontend and Workers; legacy admin path gets the same protections; migration plan; Report-Only CSP; dependency audit; obsolete cron resolved; Vite upgrade investigated (separate change). |
| 9 | Memory and performance | Audit; adaptive budgets; encoder backpressure; context-loss handling; measured before and after. |
| 10 | Studio decomposition | Boundaries mapped; the most valuable low-risk extractions made with characterization tests; the rest documented and deferred. |
| 11 | Isolated rendering | Shared mutable state in canvas.js mapped; overlapping-render tests; isolation introduced where it fixes a real interference; parity identical. |
| 12 | Operations center | Error reporting, build id, source health and freshness collected locally; admin diagnostics view behind the admin session; transmission off until approved; privacy documented. |
| 13 | Browser matrix | Matrix with what was actually run; nothing claimed for devices not tested. |
| 14 | Final regression | All unit suites, the browser suites touching changed code, parity, build, measurements. |
| 15 | Report | docs/production-hardening-report.md with the 22 sections asked for. |

## Order

0 → 2 → 3 → 5 (identity) → 1 → 8 → 7 → 4 → 9 → 11 → 12 → 6 → 10 → 13 → 14 → 15. Reliability and integrity defects first (they affect users now), then the release gate that protects them, then foundations.
