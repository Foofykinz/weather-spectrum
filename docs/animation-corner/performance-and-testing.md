# Animation Corner — performance and testing

## Measured (2026-12-23, this Windows PC, Chrome headless, Vite dev server, 1920×1080 preview)
| Template | Load (data + layout) | Frame draw while scrubbing: median / p95 | Data |
|---|---|---|---|
| Lightning, 7 days hourly (national) | 1.9 s | 32 / 66 ms | 14 archive files, ~1.2 MB |
| Hail swaths (MESH), 7 days | 2.5 s | 28 / 43 ms | 14 files, ~0.1 MB |
| Kansas tornado reveal, 1950-2025 | 0.8 s | 8 / 13 ms | 76 record files, 5.8 MB |
| Wind reports, national 2024 | 1.7 s | 9 / 117 ms | 1 file, 0.7 MB (20,046 reports) |

- MP4 export (Studio's WebCodecs path, 1080p30): 31 s lightning video in 30 s; 10.5 s in 10-12 s.
  ffprobe: 931 frames for 930 expected (Studio's encoder adds the final frame), 1920×1080, 30 fps.
- Page heap after the lightning week: ~213 MB for the whole Studio page (not isolated).
- Production build: Studio chunk 1,035 KB (354.7 KB gzip); Animation Corner adds lazy chunks
  (AnimationPanel 9.7 KB, lightning 8.4 KB, lightningView 6.2 KB, eventsView 11.5 KB, mesh 2.3 KB,
  meshView 6.4 KB, events 2.3 KB). The Studio chunk's own growth is the controller/document/
  timeline modules it imports eagerly (not separately measured against the pre-change build).

Techniques in use: sorted time indexes + binary search (reports, tracks); prefix sums/maxima for
running statistics; accumulator checkpoints within a byte budget (48 MB lightning, 24 MB ×2
MESH); typed arrays and reused buffers; a cached screen→cell lookup (≤ 0.7 MP) per camera;
Studio's layer cache keyed by time and look (no repaint when nothing changed); bounded,
deduplicated archive fetches; no per-frame network.

Not done yet: Web Worker / OffscreenCanvas for the density raster (p95 66 ms is fine for
scrubbing; export is not real time), mobile-device measurements (only Chrome desktop is automated).

## Tests
| Suite | What | Result |
|---|---|---|
| `node scripts/test-animation.mjs` | grid equal-area and round trip; sparse format and damage refusal; deterministic accumulation, reconciled totals, partial bins; timeline (compression flagged, reveal stages); regions; lightning crop/gaps; density placement; ramps; layout in every shape (no overlap, inside frame, variants); closing timing; 1.4 M-cell grid; uploader safety and gaps | 27/27 |
| `node archive-worker/test/run.test.mjs` | key allowlist, caching policy, 404 = gap never cached, 304, CORS, 503 | 8/8 |
| `node scripts/e2e/animation.mjs <scratch>` | every template opens; reveal stage order and sum = total; scrub determinism; monotone counts; reports ≠ storms wording; lightning labels and credit; missing days named; one undo step per look; MP4 frames/size/fps; file frames vs preview (< 1%) ×3; MESH union wording; 4 shapes | 33/33 (also 33/33 through the local archive Worker) |
| `node scripts/test-all.mjs` | all unit suites | 22/22 |
| e2e `studio-home` | (expected path count raised 6 → 7: Animation Corner added) | 50/50 |
| e2e `stats-events`, `render-parity` | regressions in shared drawing / records | 17/17; parity max 0.000% |

Not run: the full 40-50 minute browser run; Safari, Firefox, iOS, Android (not verified).
