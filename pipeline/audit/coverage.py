# ruff: noqa: E501
"""Recovery and interval coverage on synthetic years with known truth (docs/science-audit.md).

    PYTHONPATH=.:audit .venv/bin/python audit/coverage.py OUT.jsonl WORKER N_WORKERS N_REPS

The scenes come from independent.py (great-circle geometry), with cloud gaps, pixel blur, noise,
a tilted regional background, a prevailing wind and a wrong reanalysis wind. The estimate is the
pipeline's own (daily_flux_density, run_estimate), c = 1 and f = 1.38 on both sides.
"""

import json
import math
import sys
import warnings
import zlib

import independent as ind
import numpy as np
from scipy.ndimage import gaussian_filter

from orbyt.core import verdict as vd
from orbyt.modules.pollution_hunter import extract, observe
from orbyt.modules.pollution_hunter.config import load_config
from orbyt.modules.pollution_hunter.core_math import daily_flux_density

CFG = load_config()["observe"]
RULES = vd.rules_from_config(load_config())
T, Y = observe.grid(CFG["travel_hours"]), observe.grid(CFG["crosswind_km"])

BASE = dict(
    size=8000.0,
    tau=3.0,
    wind=6.0,
    days=170,
    lat=38.0,
    noise=1.0,
    dir_err=15.0,
    spd_err=0.15,
    spd_bias=1.0,
    daily=0.3,
    seasons=False,
)
SCENARIOS = {
    "base": {},
    "2,000 t": dict(size=2000.0),
    "4,000 t": dict(size=4000.0),
    "15,000 t": dict(size=15000.0),
    "30,000 t": dict(size=30000.0),
    "lifetime 1.2 h": dict(tau=1.2),
    "lifetime 2 h": dict(tau=2.0),
    "lifetime 6 h": dict(tau=6.0),
    "wind 4 m/s": dict(wind=4.0),
    "wind 9 m/s": dict(wind=9.0),
    "60 days": dict(days=60),
    "latitude 65.8": dict(lat=65.8),
    "wind direction error 30": dict(dir_err=30.0),
    "wind speed read 20% high": dict(spd_bias=1.2),
    "lifetime 1.5 to 6 h over the year": dict(seasons=True),
    "low noise": dict(noise=0.3),
}


def year(rng, p):
    lats, lons = extract.patch_grid(p["lat"], 20.0, 180, 0.03)
    dy, dx = 3.336, 3.336 * math.cos(math.radians(p["lat"]))
    lo, la = np.meshgrid(lons, lats)
    e, n = ind.offsets(p["lat"], 20.0, la, lo)
    true = ind.mol_per_second(p["size"], 1.38, 1.0)
    prevailing = rng.uniform(0, 2 * np.pi)
    out, speeds = [], []
    while len(out) < p["days"]:
        w = rng.weibull(2.2) * p["wind"] / 0.8856
        th = prevailing + rng.normal(0, 0.8) if rng.random() < 0.6 else rng.uniform(0, 2 * np.pi)
        we = w * p["spd_bias"] * rng.lognormal(0, p["spd_err"])
        if we < 2 or w < 0.7:
            continue
        te = th + math.radians(rng.normal(0, p["dir_err"]))
        q = true * rng.gamma(1 / p["daily"] ** 2, p["daily"] ** 2)
        tau = 3.75 - 2.25 * math.cos(2 * math.pi * rng.random()) if p["seasons"] else p["tau"]
        f = ind.scene(lats, lons, p["lat"], 20.0, q, tau, w * math.cos(th), w * math.sin(th))
        blur = (2.5 / dy, 2.5 / dx)
        f = gaussian_filter(f, blur)
        f = f + 25e-6 + 4e-6 * e / 200 + 3e-6 * n / 200
        fine = gaussian_filter(rng.normal(size=f.shape), blur)
        wide = gaussian_filter(rng.normal(size=f.shape), (12 / dy, 12 / dx))
        f = f + p["noise"] * (7e-6 * fine / fine.std() + 3e-6 * wide / wide.std())
        cloud = gaussian_filter(rng.normal(size=f.shape), (25 / dy, 25 / dx))
        f[cloud > np.quantile(cloud, 1 - rng.uniform(0, 0.6))] = np.nan
        out.append(
            daily_flux_density(
                f, lats, lons, p["lat"], 20.0, we * math.cos(te), we * math.sin(te), T, Y
            )
        )
        speeds.append(we)
    return np.array(out), speeds


def main():
    path, worker, workers, reps = sys.argv[1], *(int(x) for x in sys.argv[2:5])
    cfg = {**CFG, "amf_correction": 1.0}
    warnings.simplefilter("ignore", RuntimeWarning)
    k = 0
    for rep in range(reps):
        for name, change in SCENARIOS.items():
            k += 1
            if k % workers != worker:
                continue
            p = {**BASE, **change}
            flux, speeds = year(np.random.default_rng([rep, zlib.crc32(name.encode())]), p)
            est, gates = observe.run_estimate(flux, T, Y, speeds, cfg)
            row = dict(scenario=name, rep=rep, truth=p["size"], gates=gates)
            if est:
                row |= dict(
                    t=est["nox_t_yr"],
                    lo=est["ci95"][0],
                    hi=est["ci95"][1],
                    tau=est["tau"],
                    t0=est["t0"],
                    r2=est["r2"],
                    sigma=est["sigma"],
                )
                call = vd.call_period("x", est["nox_t_yr"], *est["ci95"], p["size"], gates, RULES)
                row["call"] = call.status
            with open(path, "a") as fh:
                fh.write(json.dumps(row) + "\n")


if __name__ == "__main__":
    main()
