# ruff: noqa: E501
"""Known plumes added to the real 2024 scenes around Atherinolakkos.

    PYTHONPATH=.:audit .venv/bin/python audit/injection.py PATCH_DIR LAT LON OUT.jsonl

At the plant: does the estimate rise by what was added. At three points at sea 90 km or more
away, with the stored wind turned by 0, 90, 180 and 270 degrees: is an empty place rejected and
an added plume recovered, with real clouds, noise and background.
"""

import json
import math
import sys
import warnings
from pathlib import Path

import independent as ind
import numpy as np
from scipy.ndimage import gaussian_filter

from orbyt.modules.pollution_hunter import observe
from orbyt.modules.pollution_hunter.config import load_config
from orbyt.modules.pollution_hunter.core_math import daily_flux_density

warnings.simplefilter("ignore", RuntimeWarning)
D, LAT, LON, OUT = Path(sys.argv[1]), float(sys.argv[2]), float(sys.argv[3]), sys.argv[4]
CFG = load_config()["observe"]
T, Y = observe.grid(CFG["travel_hours"]), observe.grid(CFG["crosswind_km"])
days = [
    w
    for w in json.loads((D / "wind-500m.json").read_text())["days"]
    if w["day"].startswith("2024") and w["speed_ms"] >= 2
]
patch = []
for w in days:
    z = np.load(D / f"{w['day'].replace('-', '')}_{w['image_id']}.npz")
    patch.append((z["field"].astype(float), z["lats"], z["lons"]))


def run(where, turn, tonnes, tau, err, seed=0, n_boot=200):
    rng = np.random.default_rng(seed)
    lat, lon = (float(x) for x in ind.destination(LAT, LON, *where))
    a = math.radians(turn)
    flux = []
    for w, (f, la, lo) in zip(days, patch, strict=False):
        u = w["u_ms"] * math.cos(a) - w["v_ms"] * math.sin(a)
        v = w["u_ms"] * math.sin(a) + w["v_ms"] * math.cos(a)
        e = math.radians(rng.normal(0, err))
        s = rng.lognormal(0, 0.15 if err else 0)
        tu, tv = s * (u * math.cos(e) - v * math.sin(e)), s * (u * math.sin(e) + v * math.cos(e))
        g = f
        if tonnes:
            p = ind.scene(la, lo, lat, lon, ind.mol_per_second(tonnes), tau, tu, tv)
            g = f + gaussian_filter(p, (2.5 / 3.34, 2.5 / 2.73))
        flux.append(daily_flux_density(g, la, lo, lat, lon, u, v, T, Y))
    est, gates = observe.run_estimate(
        np.array(flux), T, Y, [w["speed_ms"] for w in days], {**CFG, "n_boot": n_boot}
    )
    row = dict(
        where=where,
        turn=turn,
        added=tonnes,
        tau_true=tau,
        err=err,
        t=est["nox_t_yr"],
        lo=est["ci95"][0],
        hi=est["ci95"][1],
        tau=est["tau"],
        t0=est["t0"],
        r2=est["r2"],
        gates=gates,
    )
    with open(OUT, "a") as fh:
        fh.write(json.dumps(row) + "\n")


for tonnes in (0, 3000, 10000):
    for err in (0, 15):
        if tonnes or not err:
            run((0, 0), 0, tonnes, 1.7, err)
for where in ((0, -95), (70, -70), (75, 55)):
    for turn in (0, 90, 180, 270):
        for tonnes in (0, 4000, 8000, 16000):
            run(where, turn, tonnes, 3.0, 15)
