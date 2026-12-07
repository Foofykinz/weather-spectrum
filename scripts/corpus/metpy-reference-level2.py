"""Independent reference for the Level II corpus: what MetPy (Unidata's Python library) reads
from each volume, for scripts/test-corpus.mjs to compare with our decoder.

    python scripts/corpus/metpy-reference-level2.py scripts/corpus/.cache > scripts/corpus/level2-metpy.json

Needs metpy (pip install metpy); not part of the site or of CI. Per sweep (MetPy's grouping,
in file order): the elevation number and angle, the radial count, and per moment our decoder
reads (REF, VEL, SW, ZDR, RHO): gates, first gate and gate width (km), and over all radials
the count of gates with a value (MetPy gives NaN for below threshold and range folded) and
their minimum, maximum and mean. ZDR also as our decoder keeps it (the 8-bit range of NOAA's
Level III ZDR: 1/16 dB steps, -7.875 to +7.9375 dB, values beyond it at its ends): 'as8bit',
with how many gates were beyond the range ('clipped').
"""
import json, math, os, sys
import numpy as np
from metpy.io import Level2File

WANT = ['REF', 'VEL', 'SW', 'ZDR', 'RHO']
out = {}
folder = sys.argv[1]
for name in sorted(os.listdir(folder)):
    f = Level2File(os.path.join(folder, name))
    sweeps = []
    for sw in f.sweeps:
        hdr = sw[0][0]
        moments = {}
        for r in sw:
            data = r[-1]
            for k, (h, d) in data.items():
                key = k.decode().strip() if isinstance(k, bytes) else k.strip()
                if key not in WANT:
                    continue
                m = moments.setdefault(key, {'gates': int(h.num_gates), 'firstKm': round(float(h.first_gate), 4), 'widthKm': round(float(h.gate_width), 4), 'n': 0, 'sum': 0.0, 'min': math.inf, 'max': -math.inf})
                v = np.asarray(d, dtype=float)
                v = v[np.isfinite(v)]
                if v.size:
                    m['n'] += int(v.size)
                    m['sum'] += float(v.sum())
                    m['min'] = min(m['min'], float(v.min()))
                    m['max'] = max(m['max'], float(v.max()))
                    if key == 'ZDR':
                        q = np.clip(np.floor(v * 16 + 0.5), -126, 127) / 16
                        a = m.setdefault('as8bit', {'sum': 0.0, 'min': math.inf, 'max': -math.inf, 'clipped': 0})
                        a['sum'] += float(q.sum())
                        a['min'] = min(a['min'], float(q.min()))
                        a['max'] = max(a['max'], float(q.max()))
                        a['clipped'] += int(((v * 16 + 0.5) < -126).sum() + ((v * 16 + 0.5) >= 128).sum())
        for m in moments.values():
            if 'as8bit' in m:
                a = m['as8bit']
                a['mean'] = round(a.pop('sum') / m['n'], 6)
                a['min'], a['max'] = round(a['min'], 4), round(a['max'], 4)
            m['mean'] = round(m.pop('sum') / m['n'], 6) if m['n'] else None
            m['min'] = round(m['min'], 4) if m['n'] else None
            m['max'] = round(m['max'], 4) if m['n'] else None
        sweeps.append({'elNum': int(hdr.el_num), 'elevation': round(float(hdr.el_angle), 2), 'nrad': len(sw), 'moments': moments})
    out[name] = {'time': f.dt.strftime('%Y-%m-%dT%H:%M:%S'), 'sweeps': sweeps}
json.dump(out, sys.stdout, indent=1)
