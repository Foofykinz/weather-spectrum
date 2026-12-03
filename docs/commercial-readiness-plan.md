# Studio: production hardening and commercial readiness (plan)

Started December 3, 2026, from commit `62229e0` (the revision the independent engineering review looked at). Progress, test results and the next step: docs/commercial-readiness-progress.md. Final report: docs/commercial-readiness-report.md (written at the end).

This phase hardens what exists. It is not a rewrite and adds no creative features.

## Ground rules

- Nothing is pushed or deployed. No production database, Cloudflare resource, secret or admin access is changed. No paid service, billing or charge.
- Hail Spectrum (`Foofykinz/hail-spectrum`) is read only: it is inspected from its remote branch (`git show origin/main:...`), never edited in place. Proposed changes to it are written as separate, tested patches.
- Confirmed defects get a failing test first, then the fix.
- Existing projects, templates, undo and render parity are kept. Saved "kept" (pinned) values never change.
- Local commits per finished, tested step. The uncommitted `docs/design-canvas-plan.md` belongs to the user and is left alone.

## Milestones

| # | Milestone | What gets built here (locally) | What needs the owner |
|---|---|---|---|
| 1 | Statistical correctness | Fixes and tests for: same-dates averages, F/EF scale filtering, wind measurement types, magnitude limits on maxima, map vs statistics rating rule, missing data, dataset version checks; validation against SPC's original CSV files | — |
| 2 | Reliability and security | Server-checked admin sign-in (worker code, not deployed), radar worker timeouts and recovery, request timeouts and stale/failed states for upstream data, a streaming backup format (old backups still restore), dependency audit, focused Studio.jsx extractions, measured memory | Deploying the worker; rotating the admin password |
| 3 | Shared Spectrum data | Assessment of Hail Spectrum's storm-events service; design of a read-only statistics API; a tested patch if one is needed | Deploying anything to Hail Spectrum |
| 4 | Accounts and cloud projects | Architecture (Clerk as Hail Spectrum uses it, D1 metadata, R2 media, revisions, sync rules); local-first pieces that need no server | Account provider setup, Cloudflare resources |
| 5 | Subscriptions and entitlements | A capability-based entitlement module with tests (configurable plans, no prices); provider evaluation; webhook design | Prices, plans, provider account, launch |
| 6 | Release engineering | One test runner that reports incomplete runs as incomplete; a CI workflow ready to enable; device checklist; monitoring design | Enabling CI; any monitoring service |

## Review findings to verify (Milestone 1 and 2)

Each is reproduced, disproved or found already fixed; the progress file says which.

1. Average comparisons use a continuous range across years filtered by month (whole months in middle years).
2. Count queries ignore an F-only or EF-only scale.
3. "Highest measured gust" includes measured sustained winds (`MS`).
4. Maxima from the summaries can be below the requested minimum.
5. Tornado event maps and statistics apply a state's rating limit differently.
6. Data files aren't checked against the dataset version they were loaded with.
7. Admin sign-in marks the user signed in before the server checks the password.
8. Radar worker requests have no error handling, timeout or cleanup.
9. Studio.jsx is about 5,700 lines with many effects.
10. The statistics store's memory budget is an estimate, not a limit on the page's memory.
11. Backups are one JSON string with base64 media.

## Decisions taken in this phase

Recorded as they're made in the progress file, and listed in the final report.
