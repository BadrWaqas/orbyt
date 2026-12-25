# ruff: noqa: E501
"""Which error makes the synthetic lifetime short and the emission high. No noise, one error added
at a time, three years of 120 days each. Ratios to the truth.

    PYTHONPATH=.:audit .venv/bin/python audit/bias_cause.py
"""

import warnings

import coverage as cov
import independent as ind
import numpy as np

from orbyt.modules.pollution_hunter import observe

warnings.simplefilter("ignore", RuntimeWarning)
CLEAN = {**cov.BASE, "noise": 0.0, "dir_err": 0.0, "spd_err": 0.0, "daily": 0.001, "days": 120}
CASES = {
    "nothing wrong": {},
    "wind direction off by 8 degrees": dict(dir_err=8.0),
    "wind direction off by 15 degrees": dict(dir_err=15.0),
    "wind speed off by 15%": dict(spd_err=0.15),
    "both": dict(dir_err=15.0, spd_err=0.15),
    "both, true lifetime 1.2 h": dict(dir_err=15.0, spd_err=0.15, tau=1.2),
}
for name, change in CASES.items():
    p, q, tau, mine = {**CLEAN, **change}, [], [], []
    for seed in range(3):
        flux, speeds = cov.year(np.random.default_rng(seed), p)
        est, _ = observe.run_estimate(
            flux, cov.T, cov.Y, speeds, {**cov.CFG, "amf_correction": 1.0, "n_boot": 0}
        )
        q.append(est["nox_t_yr"] / p["size"])
        tau.append(est["tau"] / p["tau"])
        f = ind.fit(cov.T, ind.curve(flux, cov.T, cov.Y, np.mean(speeds)))
        mine.append(ind.tonnes_per_year(f["q"], 1.38, 1.0) / p["size"])
    print(
        f"{name:34} emission {np.mean(q):.3f} (second fit {np.mean(mine):.3f}) "
        f"lifetime {np.mean(tau):.3f}",
        flush=True,
    )
