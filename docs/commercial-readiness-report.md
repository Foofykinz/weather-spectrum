# Weather Spectrum Studio: production hardening and commercial readiness (report)

For the project owner. December 3, 2026. The work started from commit `62229e0` (the commit the independent review looked at) and ended at the commits listed in section 20. Everything is in local commits. **Nothing was pushed or deployed**, no production data or Cloudflare setting was touched, no paid service was added, and Hail Spectrum was only read.

Details are in these files: docs/commercial-readiness-progress.md (findings, tests and decisions, kept as the work went), docs/spectrum-data-integration.md, docs/accounts-and-cloud.md, docs/entitlements.md and docs/release-checklist.md.

## 1. Confirmed findings from the original review

I checked all eleven findings against the code at 62229e0, and all eleven were confirmed:

1. Average comparisons over a date range included whole months in the middle years. Severe: one example showed 179.9 where the right answer is 35.4.
2. Counts ignored the F-only and EF-only choice.
3. "Highest measured gust" included measured sustained winds.
4. Maximum values could be below the minimum that was asked for.
5. Maps and statistics applied a state's rating limit differently.
6. Data files were not checked against the dataset version.
7. Admin sign-in showed the panel before the server checked the password.
8. Radar worker requests had no error handling, timeout or cleanup.
9. Studio.jsx is about 5,700 lines long.
10. The statistics store's memory budget is an estimate.
11. Backups were one JSON string with the media as base64.

## 2. Defects reproduced and how they were resolved

| Defect | Reproduced as | Resolution |
|---|---|---|
| Same-dates averages (1) | April 25-28, 2011 against 1991-2020 gave 179.9 (correct: 35.4). A period ending on a leap day failed. A period across New Year was refused. | Each year is now added up over its exact date window. February 29 counts only in leap years. Years outside the records are left out and named. The divisor is the number of years actually used. |
| Scale filter (2) | EF-only counts for 2000-2010 gave 14,081 (correct: 5,279) | Only dates rated on the chosen scale are kept, for every measure |
| Measured gust (3) | New York 2017 showed 88 kt; that was a sustained wind. The highest measured gust was 70 kt. | Wind values are kept per measurement type (summary format 2). New "Measured as" filter. Names follow the type. |
| Maximum under the minimum (4) | A 2010 map of hail "4 in. or larger" by state showed smaller hail in 35 states | Shown as "none" under the minimum; the legend says "None this large" |
| Rating limit by place (5) | Maps used the whole-track rating, statistics used the state segment. National 2011 "EF2 or weaker" counted 1,624 (correct: 1,620). | One rule by place: the overall rating nationally, the segment within a state, the highest within an area. Stated in Source and method. |
| Versions (6) | Nothing read the version on the files | Versioned file addresses, each file's version checked, one recompute after a mid-session update |
| Admin sign-in (7) | Any password opened the panel. The password stayed in the tab and was sent with every notification. | Sign-in checked by the server, with signed 4-hour sessions, a limit on failed attempts and an audit log. The password is no longer kept. |
| Radar workers and upstream requests (8) | A crashed or silent decoder left "Checking for the latest scan" on screen forever. Requests to NOAA, IEM, NWS and SPC had no deadline. | Every worker request ends with an answer, an error or a timeout, and a broken worker is replaced. Every upstream request has a deadline that covers reading the body. Storm-report lists that hit the service's limit are refused instead of counted short. |
| Files a piece uses (found under 9) | Delete in the media library could remove a clip or thumbnail photo that the open, unsaved piece still used. Three separate lists disagreed. | One list (mediaRefs.js), used by all three places |
| Backups (11) | A 100 MB clip peaked at about 220 MB of memory while making the backup. A failed restore left part of the backup restored. | Format 2: a binary file with each file checked. It uses about 0 MB of extra memory, and a restore saves all of it or none. Old backups still restore. |
| Post text (owner report) | The Severe risk graphic (and every forecast post graphic) gave no text to post with it | "Text for your post" under Title: title and second line, facts, source, your site; editable, Copy post text |
| Outlook rings' opacity (owner report) | After Customize layout the template's rings had no opacity setting; an added official product's opacity disappeared once anything else was selected | "Template's weather areas" opacity; every map's settings also in the Map section, so they never disappear |
| Night map (owner report) | After Customize layout, Map > Night changed nothing | The Map section sets every map panel |
| Legend (found with the owner) | The official SPC outlook's general thunderstorm area wasn't in the legend | "General thunderstorms" added when it's on the map |
| Microphone (found) | The site's security header from November 28 turned the microphone off, which the voiceover recording added November 29 needs. Invisible in development. | The microphone is now allowed for the site itself |

## 3. Findings disproved or already resolved

None of the eleven were disproved. Two were confirmed, but the risk was smaller than the finding suggested:

- **Finding 10:** the store's own description already said the budget limits its cache, not the whole page. Measuring it showed the estimate is accurate (section 13).
- **Finding 9:** the file is long, but a rewrite was not justified. One extraction was made, where it fixed a real defect.

The warnings status display was already honest about unavailable data. One existing SPC test encoded the same wrong assumption as the code (finding 3), so it was rewritten from the raw files.

## 4. Statistical accuracy verification

Executed: test-stats passes 58 of 58 checks. Its SPC checks compute their expected values from SPC's raw CSV files (`1950-2025_all_tornadoes.csv`, `1955-2025_hail.csv`, `1955-2025_wind.csv`, downloaded December 3) and never from Studio's code. They cover:

- the same-dates average for April 25-28, 2011;
- EF-only and F-only counts for 2000-2010;
- the highest measured gust (Texas 2006-2025, New York 2017, and measured sustained winds kept apart);
- hail of 4 in. or larger in every state in 2010;
- national (E)F2-or-weaker tornadoes in 2011.

Rebuilding the data from those files gave identical record counts (73,458 / 413,661 / 560,779) and byte-identical year files.

## 5. Security findings and remaining risks

**Fixed:**
- Admin sign-in is checked by the server: sessions instead of a stored password, a constant-time comparison, limits on failed attempts, audit lines, and notification text checked on the server.
- Census lookup no longer makes up population figures.
- The microphone header.
- Worker tooling updated within wrangler 4.

**No vulnerabilities in the shipped dependencies** (`npm audit --omit=dev`).

**Remaining risks:**
- Vite 4.5's development server has known advisories. This affects development only; the fix is a major upgrade to Vite 8, done as its own fully tested change.
- There is no full Content-Security-Policy.
- Until you set `ALLOW_LEGACY_ADMIN_PASSWORD=false`, the old password path is still accepted.
- Consider rotating `ADMIN_PASSWORD` after the switch, since the old page kept it in the browser.
- Any paywall enforced in the browser can be bypassed (section 10).

## 6. Architectural changes and why

All the changes are incremental. There was no rewrite and no new runtime library.

- **Summary format 2 and versioned files:** needed for the wind measurement types and to stay consistent through a mid-session deploy.
- **workerClient.js and fetchTimeout.js:** one place for "every request ends".
- **Admin sessions in the existing worker:** server-side checking without a new service.
- **Backup format 2:** keeps memory low, checks every file, and restores all or nothing.
- **mediaRefs.js:** one list, so the three places can't disagree again.
- **Project revisions (`rev` / `baseRev`):** the local half of sync.
- **entitlements.js:** capabilities, not plan names, so plans can change without touching features.
- **test-all.mjs:** one command with an exit code, ready for CI.

## 7. Hail Spectrum integration

It's feasible and worth doing for one thing: **the current year's preliminary reports**. Hail Spectrum already collects, checks and reconciles SPC preliminary and local storm reports.

It is not a replacement for Studio's history. Hail Spectrum's history is NCEI Storm Events: it records a tornado once per county, groups by convective day in UTC, and arrives with a lag. Studio's history is SPC's database: one record per tornado, dated in CST. The counts will differ, so the two must never be added, averaged or used to fill each other's gaps.

Proposed: a read-only preliminary summary, computed on Hail Spectrum's hourly cron and stored as one object. Weather Spectrum would reach it through a service binding with a 15-minute cache, so no viewer ever triggers a database scan; Hail Spectrum's own notes say such scans overload the shared database. This needs a change to Hail Spectrum, which I have not made.

Not verified: what is actually populated in production (needs your Cloudflare access).

## 8. Authentication and accounts

Use Clerk, following Hail Spectrum's pattern: access flags in `publicMetadata`, read through one loader, and every privileged API checked again on the server. I recommend starting with a separate Clerk application for Weather Spectrum. A shared instance would need satellite domains, which are a paid Clerk feature (verify on your plan).

Signed-out Studio stays exactly as it is today.

## 9. Cloud project storage

- **Project list:** D1 rows (owner, name, rev).
- **Project bodies:** R2, one object per revision.
- **Files:** R2, addressed by content hash, so a file is stored once however many projects use it.
- **Sync:** the browser copy is always the working copy. Conflicts are detected by revision, never by clock: a 409 keeps both versions, so nothing is silently overwritten. Files are uploaded before the project that uses them, and deletes are soft for 30 days.

Built now: revisions on every save, and the single list of files a project uses.

## 10. Subscriptions and entitlements

The module is built and tested, but nothing uses it yet:
- 15 capabilities, set by configurable plans.
- Subscription states are handled: a grace period after a failed payment, and access until the end of the period after cancelling.
- Bad input never gives more than the free plan.
- Saving a finished piece can be gated; opening, editing, saving in the browser and backing up never are.

Limit: anything checked only in the browser can be bypassed, so cloud and paid server features must be checked on the server, using the same module.

Provider: I recommend annual plans and a merchant of record (Paddle or Lemon Squeezy), which handle sales tax and VAT for you. At $1.99 a month, the fixed fee per charge takes about 18-30% of the price.

Webhook design: verify the signature, ignore events already handled, read the subscription's current state from the provider rather than the event body, and never let an older write replace a newer one.

## 11. Estimated infrastructure costs

These use Cloudflare's published list prices as I know them (mid-2026); check them before relying on them. Nothing was created.

Assumptions: 1,000 paying users, each with 20 projects (1 MB per body, last 5 revisions kept) and 500 MB of files, syncing 50 saves a day.

| Item | Estimate |
|---|---|
| Workers Paid plan | $5/month base (includes 10M requests; this load is about 1.5M) |
| R2 storage | about 600 GB × $0.015 per GB-month ≈ **$9/month**. Writes: about 1.5M Class A operations ≈ $7/month. No egress fees. |
| D1 | Well within the included reads and writes; storage under 1 GB ≈ $0 |
| Clerk | Free tier at this size if it still covers 1,000+ monthly users (verify); Pro if satellite domains are needed |
| Payment provider | About 5% + 50¢ per charge (merchant of record), or 2.9% + 30¢ plus Billing (Stripe) |
| **Total** | **About $20-25 a month in Cloudflare costs at 1,000 users, plus payment fees.** Files dominate, so a storage limit per plan keeps costs bounded. |

## 12. Test results (executed)

**Unit tests** (`npm test`):

| Suite | Passed |
|---|---|
| test-stats (with the SPC files) | 58 |
| test-composition | 82 |
| test-studio | 13 |
| test-forecast | 37 |
| test-radar | 12 |
| test-entitlements | 9 |
| worker | 10 |

All pass.

**Browser suites:**

| Suite | Result |
|---|---|
| stats-studio | 35/35 |
| stats-events | 17/17 |
| admin-auth | 11/11 (every request answered by the test; no notification sent) |
| radar-smoke | 3/3 (live NOAA data, and with the Level II source cut off) |
| forecast-m6 | 34/34 |
| studio-audit | 15/15 |
| composition-f | 29/29 |
| composition-d | 95/96 in a full run, see below |

The one composition-d failure was a timing wait for a preview picture under load. The test now waits for the picture, and that section passed 9 of 9 twice; the full suite was not rerun after that fix.

**After the owner's Studio fixes (December 3, final run):** composition-a 20, -b 31, -c 39, -d 96, -e 24, -f 29, forecast-m6 38, inline-text 18, stats-studio 35, studio-audit 15, studio-tour 27: all passed; unit suites 7/7.

**Not run in this work:** composition-a, -b, -c and -e; forecast-m1 to m5; forecast-seo; inline-text; studio-tour. None of them covers code changed after Milestone 1. The full suite of all browser tests takes 40-50 minutes; run it before a deploy (`npm test -- --e2e --base <url>`).

## 13. Performance and memory

| | Baseline (62229e0) | Now |
|---|---|---|
| Studio chunk | 737.6 KB (249.1 KB gzipped) | 747.8 KB (252.7 KB gzipped) |
| Main chunk | 444.6 KB | 447.1 KB |
| Build time | 23 s | 24 s |
| Backup of a 100 MB clip, peak memory | about 220 MB | about 0 MB (restoring too) |

**Statistics store** (finding 10), loading wind years 1955 to 2025 with a 48 MB budget:

| Years loaded through | Store's estimate | Measured heap growth |
|---|---|---|
| 2000 | 13.9 MB | 14.1 MB |
| 2025 | 47.9 MB (57 years kept) | 46.0 MB |

The estimate is within about 4% and the budget holds.

## 14. Render parity

48 frames rendered with the final code, compared with a reference captured from 62229e0: **0.000% of pixels differ in every frame.**

## 15. Browser and device testing still needed

Only Chrome on Windows is automated. Still to check by hand (the matrix is in docs/release-checklist.md):
- Safari on macOS and on iPhone and iPad: video encoding, the backup download, memory on large videos;
- Firefox;
- Chrome on Android;
- voiceover recording with a real microphone in every browser.

## 16. Existing functionality preserved

- Render parity is identical.
- Old backups restore.
- Old saved queries still work (with one deliberate exception: "measured" wind now means measured gusts, which changes one known value, New York 2017).
- Statistics data is byte-identical apart from the wind summary.
- The admin page keeps working during the switch-over.
- Signed-out Studio is unchanged.

## 17. Known limitations

- Two tabs editing the same project: the last save still wins. Revisions now make a warning possible, but it isn't built.
- Paid features enforced only in the browser can be bypassed (deterrence only).
- There is no current-year preliminary data yet (it needs the Hail Spectrum change).
- No full CSP; Vite 4.5 (dev only).
- Studio.jsx is still about 5,670 lines.
- Browser errors aren't collected anywhere (a free design is in the release checklist).
- The CI workflow has never run.
- The notification worker's 5-minute cron has no handler, so it runs nothing.

## 18. Decisions made without your guidance

All of them are in the progress file. The main ones:
- How average comparisons work: they use the years the dates start in, a period must be shorter than a year, and February 29 counts only in leap years.
- The rating-limit rule by place.
- "Measured" wind now means measured gusts.
- Versioning: one version deployed at a time.
- Admin sessions last 4 hours, with 5 failed attempts allowed per 10 minutes, and the legacy password stays on until you switch it off.
- The request deadlines (20 to 120 s).
- Backups are made in format 2 only.
- Revisions are recorded from now on.
- The plans in the entitlement module are only an example.
- Census lookup returns no population instead of an estimate.

## 19. Decisions needing your approval

1. Deploying the Worker and site changes, in the documented order. This includes setting `ADMIN_SESSION_SECRET` and then `ALLOW_LEGACY_ADMIN_PASSWORD=false`.
2. Rotating `ADMIN_PASSWORD`.
3. The Hail Spectrum change for preliminary data, and the service binding.
4. Clerk: a separate application or a shared instance, and which plan.
5. Creating the D1 and R2 resources.
6. Plans, prices, the payment provider, trial length, grace period, refund policy and grandfathering.
7. Terms of service and a privacy policy.
8. Enabling CI.
9. A browser-error endpoint.
10. Upgrading to Vite 8.
11. Whether "measured" wind keeps its new meaning.

## 20. Local commits (none pushed)

| Commit | What |
|---|---|
| `6affa69` | Statistics correctness (findings 1-6) |
| `6f1e0de` | Admin sign-in checked by the server |
| `e2a7370` | Radar and data requests always end |
| `39cdf2e` | Backups format 2 |
| `d379e6c` | Microphone header, worker tooling |
| `dfacfa8` | One list of files a piece uses; project revisions |
| `8487f5f` | Milestone 3-6 designs, entitlement module, test runner |
| `90f58f0` | This report |
| `338ff95` | Post text; outlook rings' opacity; Night map in customized layouts |
| `cc463d2` | A map's settings stay in the Map section |
| `99638bf` | Legend names general thunderstorms |

These were pushed to `main` on December 3, 2026, with the owner's approval, after the browser suites below passed. The notification Worker is not deployed (section 21).

## 21. Production deployment prerequisites

1. Run `npm test` and the browser suites against a preview deploy.
2. Set `ADMIN_SESSION_SECRET` on the notification Worker. Optionally bind an `ADMIN_KV` namespace (otherwise `SENT_ALERTS` is used).
3. Deploy the Worker **before** the site.
4. Deploy the site. The statistics data (format 2) and the code that reads it must go out together.
5. Run the smoke list in docs/release-checklist.md on the live site, including voiceover recording.
6. Set `ALLOW_LEGACY_ADMIN_PASSWORD=false`, then rotate `ADMIN_PASSWORD`.

## 22. Commercial launch checklist (in priority order)

1. Deploy this work (section 21) and test by hand in Safari, on iPhone and on Android (section 15).
2. Settle the open product decisions: plans, prices and provider (section 19, item 6).
3. Write the terms of service, privacy policy and refund policy.
4. Accounts: create the Clerk application, then the Studio Worker with server-side session checks.
5. Billing in the provider's test mode: checkout, webhook (as designed), customer portal. Replay every lifecycle event in tests.
6. Connect the entitlement module to Studio's save actions; enforce cloud features on the server.
7. Cloud sync (D1/R2), with conflicts handled by revision and a storage limit per plan.
8. The preliminary current-year data via Hail Spectrum (with your approval of its change).
9. Observability: Workers Logs, the browser-error endpoint and an alert on failed webhooks.
10. A Content-Security-Policy (start with Report-Only), the Vite 8 upgrade, and enabling CI.
11. A pricing page that is public and indexable. Studio stays noindex, and no public content goes behind sign-in.
12. A soft launch to a small group with live payments, then open it to everyone.
