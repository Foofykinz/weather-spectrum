# Accounts and cloud projects (design)

Milestone 4 of docs/commercial-readiness-plan.md, December 3, 2026. A design: nothing here is deployed, no account provider or Cloudflare resource was created. Studio stays local-first: everything works with no account, as today.

## Today

- Projects, designs, brand kits, files and kept product versions live in this browser (IndexedDB `ws-studio`, src/studio/db.js). Backups (format 2, src/studio/backup.js) move them between browsers by file.
- Studio is at /studio, noindex, not linked; the plan is to lock it with Cloudflare Access until launch (src/pages/Studio.jsx header).
- The only server-checked sign-in is the notification admin's (cloudflare-worker, HMAC sessions; Milestone 2).
- Since this milestone, every saved project carries `rev` (a new opaque id per save) and `baseRev` (the rev it replaced, read in the same transaction): the local half of sync.

## Identity: Clerk, as Hail Spectrum

Hail Spectrum uses Clerk (`@clerk/react` in the app, `@clerk/backend` in Workers through `@hail-spectrum/kernel/auth/server`), with roles as exact-boolean flags in `publicMetadata` read through one never-throwing loader (`loadPublicMetadata`), and the rule "checks in the browser only decide what renders; every privileged API re-checks on the server". Weather Spectrum should follow the same pattern (and could import the same kernel code if the repositories are joined; today they are separate).

Choice that needs the owner (**approval needed**):

| Option | For | Against |
|---|---|---|
| A. One Clerk application for both sites (theweatherspectrum.com as a satellite domain of the Hail Spectrum instance) | One account across both products; shared admin flags | Satellite domains are a paid Clerk feature on current plans (verify on the owner's plan); a Weather Spectrum outage of the Hail Spectrum instance affects both |
| B. A separate Clerk application for Weather Spectrum (**recommended to start**) | Independent; free tier covers early use (verify current limits); simplest | Two accounts for a person who uses both; joining later needs a user migration |

Either way: the publishable key in the site build (`VITE_CLERK_PUBLISHABLE_KEY`), the secret key only as a Worker secret, never in the repository.

## Storage

| What | Where | Why |
|---|---|---|
| Project metadata (id, owner, name, rev, baseRev, updated, size, deleted) | D1 `studio` database, table `projects` | Small rows, queries by owner; one indexed read lists a person's projects |
| Project body (the snapshot JSON, already compact) | R2 `studio-projects/<owner>/<id>/<rev>.json` | Bodies reach several MB; R2 has no per-row limit and versions are just keys (keep the last N revs) |
| Files (pictures, clips, sound) | R2 `studio-media/<owner>/<sha256>` | Content-addressed: the same file in ten projects is stored once; uploads skip what's already there |
| Brand kits, designs | D1 rows (JSON column), fonts and logos in R2 by hash | Small |

API (one Worker, `weather-spectrum-studio`, every route checks the Clerk session server-side and the owner of every id):

```
GET    /projects                        -> [{ id, name, rev, updated, size }]      (no bodies)
GET    /projects/:id                    -> { meta, body }                          (body from R2)
PUT    /projects/:id   { baseRev, body } -> 200 { rev } | 409 { rev, updated }    (conflict: someone saved since baseRev)
DELETE /projects/:id   { baseRev }      -> soft delete (kept 30 days)
POST   /media          (sha256, size, type) -> { upload: presigned R2 PUT | 'have' }
```

## Sync rules (local-first)

1. **The browser copy is always the working copy.** Saving writes IndexedDB first (as now); a background step pushes to the server when signed in and online. No save waits on the network.
2. **Conflicts by revision, never by clock.** A push sends `baseRev` (the server rev this copy started from). If the server's rev differs, someone else saved: the server answers 409 and nothing is overwritten. Studio keeps both: the local one stays, the server's comes down as "Name (from another device)". No silent last-write-wins, no merging of design documents.
3. **Pull** on sign-in and on focus: projects whose server rev differs from the local `rev` and that have no unpushed local change are replaced locally; ones with unpushed changes get the conflict rule.
4. **Files first, then the project**: a project is pushed only after every file it refers to (src/studio/mediaRefs.js, the one list) is on the server, so a project on the server never points at a missing file.
5. **Deleting** is soft on the server (30 days) and needs the current rev; a delete from an old copy is a conflict.
6. **Signed out** = today's Studio, exactly. Signing out never deletes local work.
7. **Two tabs** of one browser already share IndexedDB; with `rev`/`baseRev` a tab can detect that another tab saved the same project in between (follow-up: warn instead of overwriting; today the last save wins, as before this milestone).

## Privacy

- Projects and files are private to their owner; R2 objects are never public (served through the Worker after the owner check, or short-lived signed URLs).
- No project content in logs; logs carry ids and sizes only.
- Deleting an account deletes its D1 rows and R2 prefixes (a scheduled job; 30-day window for recovery, stated in the privacy policy).
- Studio's own data (official products, statistics) is not personal data; a person's uploads and brand kits are.

## Costs (to verify on the owner's account; no resources created)

D1, R2 and Workers on Cloudflare's paid Workers plan have usage-based pricing with free allowances; R2 has no egress charge. A Studio project body is typically 50 KB to 2 MB; files dominate (clips up to 300 MB). A storage limit per plan (Milestone 5: `cloud.storageBytes`) keeps cost bounded. Clerk: see the options above.

## What was built now (local, no server)

- `rev` / `baseRev` on every project save (src/studio/projects.js `revise`, read and written in one transaction); the project list index carries `rev`.
- One list of the files a project uses (src/studio/mediaRefs.js), needed for rule 4, also used today by Delete, the hourly cleanup and other tabs (Milestone 2).
- Backups format 2 (binary, checked): the same container could carry a project to the server.

## Approval needed

Clerk option A or B and its plan; creating D1 and R2 resources; the Worker's domain; storage limits per plan; the privacy policy text.
