# Animation Corner — architecture

Animation Corner is a set of Studio templates (`uses: 'anim'`) whose composition is drawn by a
deterministic animation controller. It adds no new editor, renderer or encoder: preview,
scrubbing, layout editing, undo/redo, projects, backups and MP4 export are Studio's own.

```
template (templates.js) ── defaultSpec ──► doc.anim (in the composition: saved, undoable)
          │
          ▼
useAnimation (React hook) ── loadAnimation(spec) ──► product loader ──► view
          │                                (lightning.js / mesh.js / events.js)
          │                                         │
          ▼                                         ▼
createAnimation(view, spec)  ◄──────────────  view: timeline(spec), mapData, words, paint
  = Studio's replay contract (mapData / words / paintElement / export hooks)
          │
          ▼
Studio canvas + composition renderer + record.js (WebCodecs MP4, MediaRecorder fallback)
```

## Layers (one responsibility each)
| Layer | Files | Notes |
|---|---|---|
| Acquisition (offline) | `scripts/animation/glm-archive.mjs`, `mesh-derive.mjs` | bounded, resumable, idempotent; never in the browser |
| Archive format | `archive/grid.js`, `archive/sparse.js` | LAEA 5 km grid; `.wsgrid` sparse frames (varint-delta) gzipped |
| Delivery | `archive-worker/`, `archive/fetch.js` | deterministic keys; edge cache; browser LRU (48 entries / 96 MB) |
| Registry (offline) | `archive-worker/migrations`, `archive-upload.mjs` | D1: one row per dataset-day, gaps, jobs; never per flash/cell |
| Dataset adapters | `products/lightning.js`, `mesh.js`, `events.js` | crop to the region window; gaps recorded, never zero-filled |
| Temporal index | `timeline.js` | segments (intro/run/reveal/hold/outro); optional activity warp, flagged |
| Accumulation | `accumulate.js` | sum / max / count-over-threshold, checkpoints within a memory budget |
| Views (products) | `products/*View.js` | the meteorology: what counts, the words, the legends |
| Rendering | `render/density.js`, `render/charts.js` | density raster (bilinear, LUT ramps, cosmetic glow pass); histogram, legends, bars |
| Composition | `document.js`, `presets.js` | one layout per shape as variants; every element editable |
| UI | `useAnimation.js`, `components/studio/AnimationPanel.jsx` | lazy panel; settings write `doc.anim` |

## Determinism
`at(t)` (timeline) and `stateAt(ms)` (accumulator) are pure functions of time and the loaded
data. Checkpoints only speed up the same computation. A frame counts once the data clock passes
its end (`t1`); the frame in progress only feeds the cosmetic "recent" glow. The same project at
the same video time shows the same grid, counts and words in preview, after any scrubbing, and in
export (e2e checks: scrub-away-and-back, monotone counts, file frames within 1% of the preview).

## Supported data shapes
- **Density grids** (lightning, MESH): sparse frames on the equal-area grid.
- **Tracks** (tornadoes): start-end lines from SPC/NCEI records; per-state segments decide inclusion.
- **Points** (hail/wind reports): day resolution (the records carry no time of day).
- **Time series**: per-bar values (histograms), with `null` = missing (drawn as a stub, never as zero).
Polygons over time (warnings) stay in Outbreak Replay (`src/studio/outbreak/`), which already
implements identity-aware warning lives; Animation Corner links to it rather than duplicating it.

## Extending (a new product)
1. An adapter that returns frames/items plus `gaps` (missing ≠ zero).
2. A view: `timeline(spec)`, `mapData(el, m, ctx)`, `words(kind, m)`, `paint(kind, c, box, m, style, k)`, `credit()`.
3. A template in `templates.js` (collection, defaults) — the layout comes from `document.js`.
4. Tests: a unit test for the counting rule and a step in `scripts/e2e/animation.mjs`.
