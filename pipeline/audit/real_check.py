# ruff: noqa: E501
"""Atherinolakkos 2024 from its raw patches, with independent.py and with the pipeline."""

import json
import sys
from pathlib import Path

import independent as ind
import numpy as np

from orbyt.modules.pollution_hunter import core_math as cm

D = Path(sys.argv[1])
LAT0, LON0 = (float(x) for x in sys.argv[2:4])
hours, left = np.linspace(-2, 6, 81), np.linspace(-80, 80, 81)

for name in ("wind-500m.json", "wind.json"):
    w = [d for d in json.loads((D / name).read_text())["days"] if d["day"].startswith("2024")]
    w = [d for d in w if d["speed_ms"] and d["speed_ms"] >= 2]
    a, b = [], []
    for d in w:
        z = np.load(D / f"{d['day'].replace('-', '')}_{d['image_id']}.npz")
        g = (z["field"].astype(float), z["lats"], z["lons"], LAT0, LON0, d["u_ms"], d["v_ms"])
        a.append(ind.day_flux(*g, hours, left))
        b.append(cm.daily_flux_density(*g, hours, left))
    a, b = np.array(a), np.array(b)
    print(name, "days", len(w), "blind", int((~np.isfinite(a)).all(axis=(1, 2)).sum()))
    print(" max |flux diff| / 99th pct", np.nanmax(np.abs(a - b)) / np.nanpercentile(b, 99))
    sp = np.mean([d["speed_ms"] for d in w])
    ca = ind.curve(a, hours, left, sp)
    cb = cm.stack_profile(b, left, cm.fan_half_width(hours, sp))
    print(" max curve diff / peak", np.nanmax(np.abs(ca - cb)) / np.nanmax(cb))
    fa, fb = ind.fit(hours, ca), cm.fit_emg(hours, cb)
    print(" mine", {k: round(v, 4) for k, v in fa.items()}, round(ind.tonnes_per_year(fa["q"]), 1))
    print(
        " code",
        {k: round(v, 4) for k, v in fb.items()},
        round(cm.nox_tonnes_per_year(fb["q"], 1.38, 1.61), 1),
    )
    rng, bs = np.random.default_rng(12345), []
    for _ in range(1000):
        f = ind.fit(
            hours,
            ind.curve(a[rng.integers(0, len(a), len(a))], hours, left, sp),
            [(1, 2, 0.5, 0, 0)],
        )
        bs.append(ind.tonnes_per_year(f["q"]))
    lo, hi = np.percentile(bs, [2.5, 97.5])
    fa["t"] = ind.tonnes_per_year(fa["q"])
    print(" my interval, 1000 draws", round(lo), round(hi), "gates", ind.gates(fa, len(w), lo, hi))
    print(" against 7600 t:", ind.compare(fa["t"], lo, hi, 7600), flush=True)
