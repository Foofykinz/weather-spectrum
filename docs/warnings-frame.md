# Tornado warnings in a time frame (Studio still graphic)

Template `warnFrame` (Graphics > History and engagement). It shows every NWS tornado warning issued in one day or one time frame, mapped and counted. It is laid out by one of three presets in every graphic shape. Each piece is an ordinary Studio element, so you can edit, move, restyle or delete it, and undo, projects and shapes work as everywhere else.

## Data

The data uses the same archive and the same reading of the warnings as Outbreak Replay (`src/studio/outbreak/`).

- **Warnings issued in the frame:** IEM `geojson/sbw.py`, issuances only.
- **Each warning's whole life:** IEM `json/vtec_event.py`, the warning text and every statement. A warning upgraded to PDS or emergency, a tornado observed in a later statement, a partial cancellation, a correction: each is read from the statement that says it (`vtec.js`). If a warning's statements can't be loaded, it is still counted from its issuance. The panel and the credit both say how many warnings this happened to.
- **Which warnings count:** a warning counts if it was issued in the frame, `[start, end)`, and it counts once, however many statements it had. A warning issued before the start that was still in effect is not counted. "Most in effect at once" counts among the warnings issued in the frame.
- **Frames:**
  - A day is local midnight to midnight in the chosen time zone. A day when the clocks change is 23 or 25 hours long.
  - A custom frame is two wall-clock times in a zone (`archive.js`: `wallToUtc`, `frameRange`). It can be up to 7 days, because each warning's statements are read one by one.
  - With the time zone set to automatic, the zone is chosen by where most of the warnings were (`zones.js`). The panel says which zone that is.
- **One state:** limits the frame to warnings that covered part of that state, read from the counties in each statement.
- **Recent frames:** a frame that is under way, or that ended less than 2 hours ago, says "so far (as of ...)".
- **Kept with the project:** the data as loaded is stored with the project, like Outbreak Replay's. A reopened project shows exactly what was saved. "Load the archive again" reads the archive afresh.

## What it shows

All of these come from the data. None of it is typed in.

- **Map:** each warning's area as issued (its first polygon; later statements only take area away).
  - Colored by type: red, with each tagged statement's own polygon drawn over it. A white line marks a tornado observed, a dashed one PDS, and violet an emergency. An upgrade is never painted onto area it didn't cover.
  - Or colored by time of issue: a ramp from the frame's start to its end, with a legend.
  - Every warning counted is in view, in every shape.
- **Counts:**
  - the total
  - most in effect at once
  - warnings with a tornado observed
  - PDS warnings
  - tornado emergencies (shown only when there were some)
- **Busiest hour:** "6 to 7 PM CST, 11 warnings issued". For frames over 2 days it is the busiest day instead.
- **Chart:** warnings issued each local hour, or each day for frames over 2 days.
- **By state:** a warning that covered two states counts in each.
- **Note and credit:** both say the shaded areas are where warnings were, not tornado paths.

## Presets

- **Map and total:** the warned areas and one number.
- **Map and numbers:** the counts and the busiest hour.
- **Full breakdown:** adds the hourly chart and the states. In 4:5 and 1:1 these sit in a column beside the map, and in 16:9 in a strip under it.

## Tests

- Unit (`scripts/test-outbreak.mjs`):
  - wall-clock times and daylight saving
  - frame limits
  - loading against the December 5, 2026 fixture: day, state, custom frame, under way, future
  - hourly bins and states
  - the layouts of all presets in all shapes, inside the frame with no text overlapping
- Browser (`scripts/e2e/warnings-frame.mjs`, internet): 26 checks.
  - the live archive's December 5: 72 warnings in Central time
  - presets and shapes; colors with undo; one state; a custom frame; a refused frame
  - save and reopen; the image file
