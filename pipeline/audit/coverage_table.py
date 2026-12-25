# ruff: noqa: E501
"""The tables of docs/science-audit.md from the output of coverage.py and injection.py."""

import json
import math
import sys
from collections import defaultdict
from pathlib import Path

import numpy as np

rows = [json.loads(x) for f in sys.argv[2:] for x in Path(f).read_text().splitlines()]
if sys.argv[1] == "coverage":
    by = defaultdict(list)
    for r in rows:
        by[r["scenario"]].append(r)
    print(
        "| Case | Runs | Passed every gate | Mean / truth, all | Mean / truth, passed | "
        "Sampling interval holds the truth | With the 40% | Fitted lifetime | Not consistent |"
    )
    print("|---|---|---|---|---|---|---|---|---|")
    total = defaultdict(int)
    for name, rs in by.items():
        ok = [r for r in rs if not r["gates"]]
        q = np.array([r["t"] / r["truth"] for r in ok])
        inside = sum(r["lo"] <= r["truth"] <= r["hi"] for r in ok)
        wide = 0
        for r in ok:
            s = math.hypot(math.log(r["hi"] / r["lo"]) / 3.92, 0.4)
            wide += abs(math.log(r["t"] / r["truth"])) <= 1.96 * s
        odd = sum(r["call"] in ("higher", "lower") for r in rs)
        for k, v in (("n", len(ok)), ("in", inside), ("wide", wide), ("odd", odd)):
            total[k] += v
        print(
            f"| {name} | {len(rs)} | {len(ok)} | {np.mean([r['t'] / r['truth'] for r in rs]):.2f} | "
            + (
                f"{q.mean():.2f} (scatter {q.std():.2f}) | {inside} of {len(ok)} | {wide} of {len(ok)} | "
                f"{np.median([r['tau'] for r in ok]):.1f} h | {odd} |"
                if len(ok)
                else "| | | | |"
            )
        )
    print(dict(total))
else:
    for r in rows:
        print(
            r["where"],
            r["turn"],
            "added",
            r["added"],
            "err",
            r["err"],
            "->",
            round(r["t"]),
            f"({r['lo']:.0f} to {r['hi']:.0f})",
            f"tau {r['tau']:.1f} t0 {r['t0']:.2f}",
            r["gates"],
        )
