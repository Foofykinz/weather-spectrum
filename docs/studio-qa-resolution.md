# Studio QA audit: resolution of the confirmed issues

The production QA audit of December 4, 2026 (Chrome desktop, bundle
Studio-82d37baa.js) listed confirmed issues ST-001 to ST-015, ST-113 and
ST-114. This file records, per issue, the underlying cause, what changed, and
the permanent regression test. Tests live in `scripts/e2e/studio-qa.mjs`
(browser; it opens the files Studio actually saves) unless noted.

## ST-001 (P0) Stale tab overwrites newer saved edits

**Cause.** Two things together. (1) `putProject` wrote unconditionally: every
save recorded a revision (`rev`, `baseRev`) but nothing compared it, so the
last tab to save won. (2) Studio autosaved after *any* snapshot change,
including the ones made by opening a project and its data loading, so a tab
that had only opened a project still wrote it. (3) A change made in the first
1.5 s after the page loaded counted as the user's own (the "last user action"
clock started at 0, the page's own start), so a fresh tab looked edited.

**Fix.**
- `src/studio/projects.js`: `putProject(p, { expectRev })` reads the stored
  project and writes only if its revision is still the one this tab loaded or
  last saved, in the same IndexedDB transaction (no gap between check and
  write). Otherwise it writes nothing and throws `ProjectConflict` with the
  newer project.
- `src/pages/Studio.jsx`: the tab keeps the revision it has (`projRev`), saves
  run one after another (`saveChain`, so a tab never conflicts with itself),
  and only changes made by the user are autosaved (`changes` counter: changes
  made vs. covered by the last save). On a conflict: if this tab has changes,
  they are saved as a new project "<name> (changes from this tab)" and the tab
  carries on there, with a message saying so; the other tab's newer save is
  untouched. If this tab has no changes, it shows the newer save.
- The user-action clock starts at `-Infinity`, as do restores.

**Test.** Two tabs on one project: A saves a change, then stale B saves
another: A's stays, B's is a copy, both tabs carry on saving normally.

## ST-002 (P0) Unsaved edits disappear without warning

**Cause.** New project and Open replaced the editor's state directly; there was
no notion of "changed since saved" to check, and a saved project's pending
autosave (1.2 s debounce) was simply dropped.

**Fix.** The same `changes` counter as ST-001. `beforeReplacing` runs before
New project and Open: a saved project's pending change is saved first; an
untitled piece with changes asks **Keep editing / Discard changes / Save, then
continue** (Save proceeds only after the save succeeded). Leaving the page with
unsaved untitled changes, or a save still pending, triggers the browser's
leave-page warning.

**Test.** Untitled draft: asked on New project and on Open; Keep editing keeps
it, Discard replaces it and saves nothing, Save saves it and then opens. A saved
project: the last change is saved before New project, with no question. An
untouched piece: no question.

## ST-003 (P0) Hail data credit can disappear from exported files

**Decision (owner, December 4, 2026): source credits stay optional.** On
December 3 credits were made optional on purpose (commit 5e146b3) so that they
never stop a save; the owner reviewed this finding and chose to keep that. A
credit can be hidden, deleted, faded or covered, and the file is saved without
it. Valid times, the "Independent forecast" designation and legends are still
required (`REQUIRED_TYPES`, composition/document.js).

**What changed** is the honesty of the status around it (ST-005): nothing says
the credit is in place when it isn't.

**Test.** Hiding Data sources on Largest hail in each state still saves (the
decision), and nothing claims a credit is present.

## ST-005 (P0) Hidden forecast attribution still exports; "ready" claims credit

**Cause.** The forecast's "Ready to save" line was computed from the forecast
document's own checks (`fx.problems`) and named the credit, while the export
decision used another list (`frameIssues`: off-edge, covered, too small, data
loading). The two could disagree, and the line named a credit that was
optional (ST-003).

**Fix.** One list, `saveIssues` (Studio.jsx), is the frame checks the export
runs (contrast is added at export, measured on the frame being saved). The
forecast checklist shows `fx.problems.errors` plus `saveIssues`, and says
"Ready to save" only when both are empty. Its wording no longer mentions the
credit: "Ready to save: valid times, designation and legend are in place."
Graphics other than forecasts show the first item of the same list by the Save
button.

**Test.** Customized severe outlook: hide Source credit: the ready line never
mentions a credit; move the designation off the image: the ready line goes,
the problem shows, and Save reports the same problem.

## ST-004 (P1) This year vs last year -> Warning on radar crashes Studio

**Cause.** The template's data lives in state and is replaced by an effect
after the render. For one render after any template or setting change, every
consumer read the *previous* template's data. "This year vs last year" data has
a `list` (of tornado warnings without areas), so the warning picker of
"Warning on radar" mapped it and read `w.area.slice` of undefined; the error
took the editor down ("Check your connection").

**Fix.** Stored data is tagged with the load it belongs to (`key: loadKey`, on
loading, success and error). The `data` every consumer reads is the stored data
only when its key is the current `loadKey`; otherwise it is
`{ status: 'loading' }`. No consumer can read another template's or setting's
data, not only the picker.

**Test.** Video: This year vs last year -> Warning on radar, twice: the editor
stays mounted, the radar template draws, and no exception is logged.

## ST-008 (P2) Designation outside the canvas: "Ready" and the warning together

Same cause and fix as ST-005: readiness and the export decision now come from
one list.

## ST-113 (P3) State profile: Save looks available while county records load

**Cause.** "Still loading" problems were only discovered when Save was clicked.

**Fix.** Loading problems carry `loading: true` (Studio `dataIssues`, stats
`statIssues`). While any is present the Save button is disabled and reads
"Loading data..."; it becomes "Save image" when the records arrive.

**Test.** State profile: sampled while it loads, the button never offers "Save
image" while a "still loading its records" problem is showing; once loaded it
saves a PNG.

## ST-006 (P2) Forecast map moves down when an area's first point is placed

**Cause.** The "Close area / Cancel" buttons were inserted into the toolbar row
above the map when drawing started, and the hint line under it changed length;
both pushed the map down by about one row (25.5 px measured), so the next click
landed somewhere else.

**Fix.** `ForecastToolbar.jsx`: for click-to-draw tools the buttons are always
laid out and only shown (`invisible` otherwise, out of the tab order) while
drawing; the hint line keeps a two-line minimum height. Nothing above the map
changes size when drawing starts, finishes or is cancelled.

**Test.** Blank map, Area tool: the map's on-screen rectangle is the same
before and after the first click; the area closes with "Close area".

## ST-007 (P2) "No category" is called "removed" and blocks export

**Cause.** The "New areas" category choice is kept across forecasts. On a
forecast without that category (Blank map has none) the picker correctly shows
"No category", but new shapes were still given the leftover id, which the
checks then reported as "a category that was removed".

**Fix.** `forecast/editor.js` `newCategory()`: a new area, smooth line or
circle gets the chosen category only if this forecast has it, otherwise none,
exactly what the picker shows. The message for a category that really is
missing now says so accurately and how to fix it ("isn't in this forecast ...
pick a category, or No category").

**Tests.** Unit (`test-forecast.mjs`): No category passes, a missing category
gets the new message. Browser: pick a category on Severe outlook, switch to
Blank map, draw an area: it has no category, and the map saves.

## ST-009 (P1) "Save layout as my design" creates an entry that can't be used

**Cause.** Whether a saved layout could be applied was decided by three cases
only: a component, a layout over a template, or a customized forecast. A
customized or blank Graphics layout (`kind: 'graphic'`) matched none, so Apply
was always disabled, and the tooltip blamed a custom forecast regardless.

**Fix.** `composition/designs.js`: a design records where it was made
(`studio`) and, when its elements follow a template's data (title, facts,
map), the kind of template (`partsKind`: post, briefing, statistics).
`designFits(design, here)` is the one rule for Apply and its explanation:
components anywhere; layouts over a template wherever a template shows;
forecast layouts in Custom forecasts; template-bound layouts on that kind of
template; a layout of its own elements anywhere in the studio it was made in.
Older records (no `studio`) are judged from their elements, so the layouts the
audit saved work now. The reason shows under the layout, not only as a
tooltip. Applying a whole layout keeps the template hidden under it
(`layoutOn`), so switching to another template shows that template again.

**Tests.** Unit: the rules above, including a record saved before the change.
Browser: save a Blank statistics layout, Apply it in the same template and in
Tornadoes by month (its element arrives); in Custom forecasts it says to open
Graphics.

## ST-010 (P2) Hail years 1950-1954 offered without records

**Cause.** The statistics year list ran from a fixed 1950 for every template.

**Fix.** The list starts at the first year covered by the record types the
template's elements query (`HAZARDS[h].first` in `stats/catalog.js`: tornadoes
1950, hail and wind 1955). A project saved on an earlier year shows that year as
a disabled "(no records before 1955)" entry instead of another value.

**Test.** Largest hail in each state: the earliest year offered is 1955.

## ST-011 (P2) Locked elements still editable

**Cause.** The lock was enforced only by the canvas (a locked element can't be
picked or dragged). The inspector, menus and keys called the editor's actions,
which didn't check it.

**Fix.** `composition/editor.js`: every editing action (update, update the
selection, typed position/size/rotation, delete, motion keys) refuses an
element that is locked itself or through its group, and says "... is locked.
Unlock it to change it." Lock/unlock, show/hide and renaming still work. The
inspector says the element is locked and disables its settings
(`fieldset disabled`); Unlock stays available.

**Tests.** Unit: text, width, style, delete and nudge refused on a locked
element; rename and hide allowed; unlocked it edits again. Browser: the
inspector shows the lock with its fields disabled, and width and text edits
are refused.

## ST-012 (P1) The first export after choosing a font uses Inter

**Cause.** `elementFontsReady()` (load every font the elements use) existed but
was never called. Exports waited only for the template's main font, so an
element's newly chosen font was often still downloading when the first file
was drawn.

**Fix.** `fontsForExport()` runs at the start of every image export (single,
every shape, batches) and video export. It loads each font the visible
elements use, at the weights they're drawn in, then the frame is drawn. A font
that can't load stops the save with a plain message instead of a silent
fallback.

**Test.** Blank statistics graphic: a text element saved in Inter, then set to
Orbitron and saved at once: the first Orbitron file differs from the Inter one
in the text's area and matches a second Orbitron save.

## ST-013 (P1) "Nothing is cut off" while the output clips

**Cause.** The inspector's overflow note always ended "Nothing is cut off": it
was about the text box, not the image, and nothing measured whether letters
fell outside the image.

**Fix.** `composition/render.js` `drawText` measures each line's ink
(`actualBoundingBox*`, plus outline width) through the canvas's current
transform (rotation, groups, the shape's scale) and reports `cut` when any of
it is outside the image (`report.clipped`). The inspector says plainly when
part of the text is outside the image and won't be in the file; the box
overflow note no longer claims nothing is cut off, and says when "Shrink to
fit" has reached its limit (half the set size). After saving, the message names
any text cut by the edge. This doesn't block saving (a bleed can be on
purpose). "One line" is renamed "No wrap" ("each line you type stays one line").

**Test.** The audit's case (205 x 64 box at the bottom-right, four lines,
Inter Heavy 65): the inspector says it runs off the edge, and the save message
says part of it is cut off.

## ST-014 (P3) A saved match and "Nothing matches" at once

**Cause.** The Elements search decided "nothing matches" from the stock pieces
only, ignoring your saved designs listed above them.

**Fix.** `Library.jsx`: the empty state shows only when neither your designs
nor the stock pieces match, with a Clear search button.

**Test.** Searching a saved layout's name shows it without "No elements
match"; a search with no results says so.

## ST-015 (P3) Template search with no results is a blank panel

**Fix.** The Templates list says "No templates match ..." with Clear search,
which brings the list back.

**Test.** As described.

## ST-114 (P3) One Undo reverts several typed values and clears the selection

**Cause.** Typed values commit when the field is left; values typed in quick
succession fell into one undo step (steps are grouped per gesture and within
600 ms), and Undo restored the snapshot with the selection cleared.

**Fix.** A typed position, size or rotation (`setBox`) first closes the current
undo step (`host.boundary`), so each is its own step. Undo and Redo keep the
selection (the elements still there).

**Tests.** Unit: three typed values make three steps. Browser: X then Y typed
quickly; one Undo takes back only Y, and the element stays selected.

## Also fixed while verifying

- **The first 1.5 s after the page loads counted as the user's own changes.**
  The "last user action" clock started at 0 (the page's start), so changes made
  by loading looked like edits: a stray undo step, and (with ST-001/002) a
  fresh tab that seemed to have unsaved changes. It now starts at `-Infinity`.

- **Opening a project saved by an older version still upgrades it.** With
  autosave limited to your own changes (ST-001), opening an older-format project
  counts as a change to save, so it's stored in the current form as before;
  that save goes through the same revision check.
- **Tests confirm "Leave site?".** Studio now warns before unsaved work is left
  (ST-002); the test driver (`scripts/e2e/cdp.mjs`) accepts that prompt when a
  test navigates away, as a person choosing to leave would.
- **composition-b** deselects before using the Add bar (since the click-to-edit
  panel, a selected element's settings replace the list).

## Running the tests

- Unit: `node scripts/test-composition.mjs`, `node scripts/test-forecast.mjs`.
- Browser: `node scripts/e2e/studio-qa.mjs <scratch>` with `BASE` set to the
  dev server (`QA_FROM=stats` starts at the statistics sections). It is in
  `scripts/test-all.mjs` as `studio-qa`.
