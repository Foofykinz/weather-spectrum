# Data provenance

Two separate things:

- **The visible credit**: the source line in a graphic or video. It's the user's choice whether to show it, and how. That stays a product decision.
- **Provenance**: where every piece of loaded data came from, kept by the app whatever the credit says or whether it's shown. It is never drawn and never sent anywhere.

## The contract

Any feature that shows meteorological data keeps, for that data:

1. **Source**: the publisher (NWS, NOAA, SPC...) and what it came through (IEM archive, Unidata on AWS...).
2. **Identity**: what exactly was read, so it can be found again. For warnings that's the canonical key (office.phenomenon.significance.ETN.year) plus the NWS product IDs of the issuance and each statement. For radar it's the site and product, or the composite, plus the scan count.
3. **Time**: when it was loaded, and "as of" for an archive that was still filling in.
4. **Gaps**: what should have been there and wasn't (radar scans, warnings shown from the issuance only, stretches of warnings that couldn't be loaded). Missing is said, never filled in.
5. **Derived**: what the app computed instead of reading (counts, warnings in effect, storm chains, event groupings). Labeled as derived.

It's plain JSON (`format: 'ws-provenance'`, `version`), and it is recorded even for layers that aren't shown.

## Where it's kept (December 2026)

| Feature | Provenance |
|---|---|
| Outbreak Replay, time frames, storm focus, tornado replay | `replay.provenance()` (src/studio/outbreak/replay.js). Saved with the project as `provenance`, next to its state, on every project save, and carried into project backups. The kept event (packEvent) keeps the full data, product IDs included. |
| Warnings (all) | Each life keeps `product` on every step; `key` is canonical and `legacyKey` is kept (docs/production-hardening-progress.md, M5). |
| Lightning (GLM) | Worker `health` and `gaps` per satellite; the browser store passes gaps and failing satellites to the status line. |
| Live warnings and watches | Each stream's last success, data time, status and error (src/radar/providers/warnings.js). |
| Studio statistics | Already documented per dataset (docs/studio-stats.md). Not changed here. |

## Not yet covered

- Graphics and videos saved as files carry the visible credit only, if it's shown. A sidecar or embedded-metadata copy of the provenance would need a decision about the file format. It's listed for the owner rather than chosen here.
- Other Studio templates (forecast maps, outlooks, reports) have their credits, but no structured record yet. Same contract, next step.
