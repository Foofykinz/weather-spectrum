# Shared Spectrum data: Hail Spectrum's storm report store and Studio's statistics

Milestone 3 of docs/commercial-readiness-plan.md. Written December 3, 2026 from Hail Spectrum at `origin/main` 59fe89b (read with `git show`; nothing in that repository was changed, run or deployed).

## What Hail Spectrum has (from its code and runbooks)

| Piece | Where | What it is |
|---|---|---|
| `hail-spectrum-storm-events` Worker | `workers/storm-events` | One D1 database (`STORM_EVENTS_DB`) with every storm report Hail Spectrum shows, from three sources layered: IEM Local Storm Reports (polled every 15 min), SPC preliminary reports (the last 3 convective days re-pulled hourly) and NCEI Storm Events (1950 onward, per-year Workflow, weekly upstream check). Raw rows verbatim (`raw_lsr_reports`, `raw_spc_reports`, `raw_ncei_events`, `raw_ncei_locations`), one derived `report_index` row per report, links between them (`report_links`), status (`confirmed` / `pending` / `unconfirmed`), estimated storm clusters. |
| HTTP surface of that Worker | `src/index.js` | `/health` and `/admin/ingestion/*` (Clerk admin session) only. |
| RPC surface | `StormEventsService` (`entrypoint.js`) | `queryReports`, `getReport`, `ensureLsrFresh`, `qualifyingDates`, `summarizePlaces`, `freshness`, reached by other Workers through the service binding `STORM_EVENTS_SERVICE`. |
| Public read API | `workers/cache-refresher/src/storm-reports.js` | `GET /storm-reports`, `/storm-reports/:id`, `/storms`, `/storms/:id`: filtered, cursor-paged report lists (default 50, at most 250 a page; totals stop at 10,000; without dates the window is the last 14 days). Strict parameter list (an unknown name is a 400). |
| State hail history | `report-index/query/state-history.js` | Read-only SQL for the state hail pages, run **offline** (`wrangler d1 execute --remote`) into committed snapshots, NCEI hail rows only. Its header: "an unindexed scan of report_index overloads the shared production D1". |
| Validation | `src/validation/` | Row-by-row schemas (SPC state codes, lat/lon, times; NCEI dates and coordinates), one-cell repair for SPC's malformed lines, rejected rows counted and alerted. |

**Implemented vs deployed vs populated.** The runbook states the LSR and SPC crons, the NCEI Workflow, reconciliation, the query RPC and the admin Explorer are live (phase 4), and gives how to verify a year (2024: 69,801 NCEI events). I did not query production: whether the 1950-to-now NCEI backfill has been run to completion, and what `ncei_years.covered_through` is today, is **not verified**. The runbook's own check (`SELECT ... FROM ncei_years`) answers it; it needs the owner's Cloudflare access. Both projects' Workers are on the same workers.dev account subdomain, so service bindings between them are possible (same Cloudflare account), which is also unverified against the dashboard.

## The scientific difference: these are different datasets

Studio's statistics (src/studio/stats, public/data/stats) are built from **SPC's severe weather database** (`1950-2025_all_tornadoes.csv`, `1955-2025_hail.csv`, `1955-2025_wind.csv`). Hail Spectrum's history is **NCEI Storm Events**. They overlap in origin (both come from NWS Storm Data) but are not interchangeable:

| | SPC database (Studio today) | NCEI Storm Events (Hail Spectrum) |
|---|---|---|
| Tornado unit | One record per tornado, plus state segments (Studio counts nationally once, by state per segment) | One event per county segment: a tornado through three counties is three events (`tor_other_cz_*` links them) |
| Date | Local standard time (CST) date | Hail Spectrum groups by convective day, 12Z to 12Z UTC |
| Coverage | Tornadoes 1950-, hail and wind 1955-; the final year arrives the next spring | Same event years, plus all event types from 1996; months published with a lag (`covered_through`); event types in NCEI group 4 not stored |
| Wind | Knots, magnitude type MG/EG/MS/ES from 2006 | Knots, `magnitude_type` |
| Corrections | SPC re-issues the whole file | NCEI re-issues per year (`c_date`); Hail Spectrum re-syncs and prunes |
| Preliminary | None (final data only) | SPC preliminary and LSR rows for days NCEI doesn't cover yet, with confirmed / pending / unconfirmed status |

Counts from the two **will differ** for the same question (most for tornadoes by county or state). Rules for any integration:

1. **Never add, average or rank across the two sources.** A statistic is from one source, and says which.
2. **Never fill a gap in one source with the other silently.** A "this year so far" figure from preliminary reports is a different statistic from a final count, labeled preliminary, never placed in the same series or the same average as final years.
3. **Comparisons only within a source.** "This year vs the 1991-2020 average" may only compare preliminary to preliminary (which has no long history), or final to final. The honest form for the current year is the one Studio's report already recommended: show the preliminary count as its own figure beside the final history, not inside it.
4. **Units and dates converted at one place** (convective day vs CST date; mph for LSR wind vs knots elsewhere) and stated in Source and method.

## What to use Hail Spectrum for

| Use | Worth it | Why |
|---|---|---|
| Replace Studio's historical SPC statistics with NCEI | **No** | Studio's numbers are validated against SPC's raw files (test-stats 58/58); NCEI counts would change every tornado figure and need a new validation. The SPC files are small (42 MB of compact records) and static between yearly releases: duplicating them in D1 queries brings cost and risk, not value. |
| The current year, preliminary (what docs/studio-stats.md left for a decision) | **Yes** | Hail Spectrum already ingests, validates, dedupes and reconciles SPC preliminary and LSR reports. Studio rebuilding that would duplicate infrastructure. |
| Individual reports on maps (this week's hail, a storm's reports) | Yes | `/storm-reports` already serves it, paged and capped. |
| Live statistics by querying D1 per Studio request | **No** | Aggregations over decades scan `report_index`; Hail Spectrum's own state pages avoid it (offline snapshots) because it overloads the shared D1. |

## Proposed read-only API (needs a Hail Spectrum change: not made)

A summary for the current year's preliminary reports, computed on a schedule, never per viewer:

```
StormEventsService.preliminarySummary({ year, hazard })    // new RPC method, read-only
  -> {
       source: 'hail-spectrum-preliminary',               // never 'spc-database'
       hazard, year,
       through: '2026-12-02',                             // last convective day included
       ncei_covered_through: '2026-08',                   // months NCEI has confirmed
       generated: ISO time,
       rows: [{ state: 'TX', month: 5, n, n_confirmed, n_unconfirmed, max_magnitude, unit }],
       version: <hash of the rows>
     }
```

- Reads `report_index` with `type IN ('SPC_PRELIM')` (SPC preliminary only: LSRs double-count the same storms; links collapse them only partly) through the existing `idx_ri_time (hazard, ts_utc, type, id)` (or `idx_ri_day (convective_day, hazard)`): one hazard and one year is a range on the index, with `type` checked from the index itself; one year at a time. The same statement needs a SQLite query-plan test like `state-history.sqlite.test.js`.
- Run by the existing hourly cron (`7 * * * *`) after the SPC re-pull, written as one JSON object to R2 or KV; the RPC returns the stored object. A viewer never triggers a D1 scan.
- Weather Spectrum side: a small Worker (or a Pages Function) with a service binding to `hail-spectrum-storm-events`, caching the object for 15 minutes, serving `GET /stats/preliminary?year=&hazard=` to the site. Studio shows it as its own figure: "2026 so far (preliminary, SPC reports through Dec 2): 1,204 tornado reports", never in the yearly series.
- Failure: the source unavailable is an error the piece shows ("Preliminary reports unavailable right now"), never zero.

**Approval needed:** the RPC method, the cron step and the R2 or KV key are changes to Hail Spectrum's production Worker; the binding is a change to Weather Spectrum's Cloudflare configuration. None was made. Estimated size: about 120 lines plus tests in Hail Spectrum, about 80 in Weather Spectrum.

## Versioning

Studio's statistics already check every file against the index's version and recompute after a mid-session update (Milestone 1). The preliminary summary carries its own `version` and `generated`; a piece showing it caches by version and says when it was generated. Final and preliminary never share a version.

## Not verified

- Production row counts, `covered_through`, and whether every NCEI year imported (needs the owner's Cloudflare access; the runbook's queries answer it).
- The query plan on production D1 (the schema has `idx_ri_time (hazard, ts_utc, type, id)` and `idx_ri_day (convective_day, hazard)`, which should serve it; a SQLite query-plan test is part of the proposal).
- Clerk, D1 and R2 plan limits and prices on the owner's account.
