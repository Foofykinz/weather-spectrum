# Scientific regression corpus (radar)

Real NOAA radar files, read by our decoders and checked against an independent reader, **MetPy** (Unidata's Python library for meteorology). A change to a decoder that alters a single data level, a scaling, a radial or a gate fails the test. Built December 7, 2026.

Run: `node scripts/test-corpus.mjs` (Level III always; Level II when its volumes are downloaded) or `node scripts/test-corpus.mjs --net` (downloads them first). `node scripts/test-all.mjs` includes it; CI runs it with the volumes (cached between runs).

## What's in it

| File | What | Format |
|---|---|---|
| `level3/DGX_{N0B,N0G,N0C,N0X,N0K,DVL,EET}_2026_12_06_13_18_22` | Brandon, MS (Jackson) radar, December 6, 2026 13:18:22 UTC, at the PDS tornado warning near Phoenix, MS: super-res reflectivity and velocity, CC, ZDR, KDP, digital VIL, enhanced echo tops | Level III, products 153, 154, 161, 159, 163, 134, 135 |
| `level3/PAH_{N0Q,N0U}_2021_12_11_03_27_33` | Paducah radar, December 11, 2021 03:27:33 UTC, the Mayfield tornado | Level III, the older products 94 and 99 the app still falls back to |
| `KDGX20261206_131822_V06` (downloaded) | The same KDGX scan as the Level III files | Level II, message 31, dual-pol, VCP 212, 14.5 MB |
| `KTLX19990504_001223.gz` (downloaded) | Oklahoma City radar, May 4, 1999 00:12:23 UTC, the Bridge Creek-Moore F5 over Moore | Level II, message 1 (pre-2008), gzip, VCP 11, 2.4 MB |

All from NOAA's NEXRAD archive on AWS (Unidata's buckets, public). The Level III files (about 1 MB together) are in the repository; the Level II volumes are listed in `level2.json` with their URL, size and SHA-256 and downloaded into `scripts/corpus/.cache` (ignored by git), so a changed or damaged file fails as such, never as a decoder change.

## What is checked

**Level III, against MetPy** (`level3-metpy.json`, made by `metpy-reference.py`): product, location, VCP, scan time, elevation, radial and gate counts, the first radial angles; every data level, byte for byte (SHA-256 of the grid); and the value of every data level the file uses, compared with MetPy's table. Then our highest value against the **product header's own maximum**, written by NOAA's processor, in its units: velocity in knots, echo tops in feet, reflectivity in whole dBZ, digital VIL as its highest data level.

**Level II, against MetPy** (`level2-metpy.json`, made by `metpy-reference-level2.py`): every sweep and every moment our decoder reads (REF, VEL, SW, ZDR, RHO): radials, gates, the first gate's center and the gate width, the number of gates with a value, and their minimum, maximum and mean.

**Across the two:** the Level III reflectivity has exactly the gates with a value (332,451) and the peak (62.5 dBZ) of one Level II cut of the same scan.

## Results (December 7, 2026; MetPy 1.7.1, NumPy 2.5.5)

- Level III: all 9 files identical to MetPy: headers, every data level, and the scaling of the 1,717 distinct levels in use. Header maximums agree: N0B 62.5 vs 62 dBZ, N0Q 64.5 vs 65, N0G 59 m/s (114.7 kt) vs 115 kt, N0U 63 m/s (122.5 kt) vs 122 kt, CC 1.052 vs 1.05228, KDP 8.2 vs 8.2, ZDR 7.94 vs 7.9, echo tops 44 kft vs 44,000 ft, digital VIL level 217 vs 217 (30.7 kg/m²).
- Level II, 1999 (message 1): all 42 sweep-moments identical.
- Level II, 2026 (message 31): 74 of 91 sweep-moments identical as read; the other 17, every ZDR, differ by design: see below. Compared with MetPy's ZDR re-coded the way our decoder keeps it, all 91 agree.
- The test fails when the decoder is broken on purpose (each tried and put back): reflectivity and velocity scaling off by half a step (3 Level III files fail), Level II gates placed one gate out (both volumes fail), ZDR re-coded at 1/8 dB (the 2026 volume fails).
- Velocity: Level II's raw velocity peaks at 24 and 26 m/s here, below the Level III 59 m/s, as expected: raw velocity folds at the Nyquist velocity; Level III velocity has been dealiased by the radar's processor.

## Finding: Level II ZDR is kept in 8 bits

The decoder re-codes Level II ZDR to 1/16 dB steps in 8 bits, NOAA's Level III ZDR encoding, which holds -7.875 to +7.9375 dB. The data runs from about -13 to +20 dB: on the lowest KDGX sweep, 7,497 of 322,437 gates with a value (2.3%) are beyond that range and are kept at its ends. Colors are unaffected: the NWS color table's top band starts at 7.938 dB and its bottom band covers everything below -4 dB. The tap readout said, for example, "ZDR 7.94 dB" for a gate at 20 dB. Fixed: the end levels of 8-bit ZDR (Level II, and Level III product 159, whose encoding is the same) now read "ZDR 7.94 dB or more" and "-7.88 dB or less" (`scaling.js` `limit()`, shown by RadarMap). Keeping Level II ZDR at full range would mean a 16-bit layer through the decoder, worker and drawing: not done here.

## Adding to it

1. Put a Level III file in `scripts/corpus/level3/`, or add a Level II volume to `level2.json` (name, URL, bytes, SHA-256; a pre-2008 file without a location needs `site`).
2. Regenerate the references with MetPy (a throwaway virtual environment is enough: `python -m venv v && v/Scripts/pip install metpy`):
   `python scripts/corpus/metpy-reference.py scripts/corpus/level3 > scripts/corpus/level3-metpy.json` and
   `python scripts/corpus/metpy-reference-level2.py scripts/corpus/.cache > scripts/corpus/level2-metpy.json`
3. `node scripts/test-corpus.mjs --net`. A difference is a finding: work out which reader is right before changing either.

## Not covered

Real-time Level II chunks (their assembly is tested in test-radar), the national composite tiles (images from IEM, not decoded), and products the decoders refuse (those are refused by design and not guessed). MetPy is one independent reader; where it and NOAA's header agree with us, that's two.
