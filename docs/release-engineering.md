# Release engineering: CI, gating, previews and rollback

December 6, 2026 (production hardening, milestone 1). Complements docs/release-checklist.md (the before-deploy list, smoke list and failure table). Nothing here has been switched on remotely: the workflows exist in this repository and run only once they are pushed to GitHub. **Pushing them is the owner's decision**: on a private repository each run uses the account's monthly allowance of GitHub Actions minutes (public repositories run free). Estimated use: about 25 minutes per push to `main` or pull request update (5 jobs; the browser job is most of it), plus about 15 minutes a day for the live-data run.

## Workflows

### `.github/workflows/ci.yml` (the gate)

Runs on pull requests, pushes to `main` and by hand. Read-only permissions, no secrets, no deploy. A newer push to the same pull request cancels the older run.

| Job | What fails it | Time limit |
|---|---|---|
| Unit suites and data | any unit suite (`node scripts/test-all.mjs`); any served JSON that doesn't parse, or statistics files that disagree with their index or the code's format (`node scripts/check-data.mjs`) | 15 min |
| Production build and bundle budget | the build, server render or prerender of the SEO pages (a broken import fails here); a chunk over its budget in `scripts/bundle-budget.json` or a new unnamed chunk over 30 KB (`node scripts/check-bundle.mjs`). The build log is kept as an artifact. | 15 min |
| Worker (notifications, GLM) | the Worker's tests; bundling it exactly as a deploy would (`wrangler deploy --dry-run`, no account used) | 10 min |
| Dependency audit | a high or critical advisory in a production dependency (what ships to browsers). Development tooling advisories are reported as an artifact, not blocking (see the report for the Vite and wrangler upgrade plan). | 10 min |
| Browser suites (offline, built site) | any browser suite that needs no outside service, run against the **production build** (with the test hooks, `VITE_E2E=1`) served by `vite preview`, not the development server. Screenshots of failures kept. | 60 min |

Upstream outages can't fail this workflow: the suites that read NOAA, the NWS or the IEM are not in it.

### `.github/workflows/live-data.yml` (the weather's own check)

Daily at 13:30 UTC and by hand: radar-smoke, outbreak-replay, tornado-replay and warnings-frame against the built site, after a reachability line for each upstream service (so a failure says which service was down). Never required for merging.

## Branch protection (to set on GitHub, owner's choice)

Settings > Branches > Add rule for `main`:

1. Require a pull request before merging (or allow the owner to push directly, if that's the working style; the checks still run on the push).
2. Require status checks: `Unit suites and data`, `Production build and bundle budget`, `Worker cloudflare-worker`, `Worker glm-worker`, `Dependency audit`, `Browser suites (offline, built site)`. Not `live-data`.
3. Require branches to be up to date before merging.
4. Do not allow force pushes or deletion.

## Deployment gating

The site host builds `main` (the site's `_headers`/`_redirects` files are in Cloudflare Pages' format; to be confirmed against the account). To make a deploy depend on CI rather than run on every push:

- **Cloudflare Pages**: keep automatic production deploys from `main` only if branch protection (above) is on, so nothing reaches `main` without green checks. Otherwise turn off automatic production deployments and promote a green preview by hand.
- **Workers** (notifications, GLM) are never deployed by CI. Deploy by hand after the Worker job is green: `cd <worker> && npm test && npx wrangler deploy`, in the order docs/release-checklist.md gives (a Worker before a site that needs its new route; secrets before the code that reads them).
- **Statistics data**: data and the code that reads it go out in one deploy; `check-data.mjs` fails a change where they disagree.

## Preview deployment verification

Every pull request gets a preview URL from Pages (`<hash>.<project>.pages.dev`). Before merging a change that touches drawing, radar or Studio saving:

1. `node scripts/test-all.mjs --e2e --base <preview URL> --only <suites touching the change>`; for drawing, render parity against a reference from the last release.
2. The smoke list in docs/release-checklist.md on the preview (10 minutes), including one replay and one video save.
3. Check the preview's response headers match `public/_headers` (`curl -sI <preview URL>`).

## Rollback

- **Site**: Cloudflare Pages > the project > Deployments > a previous production deployment > "Rollback to this deployment". Immediate, no rebuild. Then revert the commit on `main` (`git revert <sha>`), so the next deploy doesn't bring it back.
- **Worker**: `npx wrangler rollback` (to the previous version) or `npx wrangler deployments list` then `npx wrangler rollback <version-id>`.
- **Statistics data**: rolls back with the site (the files are part of the deploy). Browsers holding the newer version re-read the index once and say "reload" (store.js).
- **Saved work in browsers** (projects, backups) is never touched by a rollback: formats only ever add fields, and older code ignores what it doesn't know. A change that needs a new project or backup format must say how older code treats it before it ships.

## Running the same checks locally

```
node scripts/test-all.mjs
node scripts/check-data.mjs
npm run build && node scripts/check-bundle.mjs
VITE_E2E=1 npx vite build --outDir dist-e2e
npx vite preview --outDir dist-e2e --port 5200 --strictPort --host 127.0.0.1
node scripts/test-all.mjs --e2e --offline --base http://127.0.0.1:5200
```
