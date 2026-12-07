"""Independent reference for the Level III corpus: what MetPy (Unidata's Python library) reads
from each file, for scripts/test-corpus.mjs --metpy to compare with our decoder.

    python scripts/corpus/metpy-reference.py scripts/corpus/level3 > reference.json

Needs metpy (pip install metpy); not part of the site or of CI. Per file: location, scan time,
elevation, radial and gate counts, radial start angles, a SHA-256 of the data levels as one
byte per gate (radials in file order, short radials padded with 0), the value MetPy gives
each data level 0-255 (null where it masks the level), and the product header's own maximum.
"""
import hashlib, json, math, os, sys
import numpy as np
from metpy.io import Level3File

out = {}
folder = sys.argv[1]
for name in sorted(os.listdir(folder)):
    f = Level3File(os.path.join(folder, name))
    blk = f.sym_block[0][0]
    rows = blk['data']
    nbins = max(len(r) for r in rows)
    grid = np.zeros((len(rows), nbins), dtype=np.uint8)
    for i, r in enumerate(rows):
        grid[i, :len(r)] = np.asarray(r, dtype=np.uint8)
    # (MetPy's table can be shorter than 256 levels: the levels past it have no value.)
    lut = np.ma.filled(np.ma.asarray(f.map_data.lut, dtype=float), np.nan).reshape(-1)
    table = [round(float(lut[i]), 6) if i < len(lut) and math.isfinite(float(lut[i])) else None for i in range(256)]
    md = f.metadata
    out[name] = {
        'product': int(f.prod_desc.prod_code),
        'lat': round(float(f.lat), 3),
        'lon': round(float(f.lon), 3),
        'vcp': int(f.prod_desc.vcp),
        'scanTime': md['vol_time'].strftime('%Y-%m-%dT%H:%M:%S.000Z'),
        'elevation': float(md['el_angle']) if 'el_angle' in md else None,
        'nrad': len(rows),
        'nbins': int(nbins),
        'firstStarts': [round(float(a), 1) for a in blk['start_az'][:3]],
        'dataSha256': hashlib.sha256(grid.tobytes()).hexdigest(),
        'table': table,
        'headerMax': md.get('max'),
    }
json.dump(out, sys.stdout, indent=1)
