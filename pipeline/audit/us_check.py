# ruff: noqa: E501
"""The US validation recomputed from its table, and the pass times recomputed from the sun."""

import csv
import json
import math
import statistics as st
import sys
from collections import Counter
from datetime import UTC, datetime, timedelta
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
rows = list(csv.DictReader((ROOT / "docs/validation/validation_table.csv").open()))
num = lambda r, k: float(r[k]) if r[k] else None  # noqa: E731
for level in ("100m", "500m"):
    at = [r for r in rows if r["level"] == level]
    ok = [r for r in at if not r["gates_failed"] and r["est_t_yr"]]
    print(level, len(at), "estimates,", len(ok), "pass", Counter(r["tier"] for r in ok))
    for name, ref in (
        ("V1", "v1_ref_t_yr"),
        ("V2", "v2_ref_t_yr"),
        ("V1f", "v1_fp_ref_t_yr"),
        ("V2f", "v2_fp_ref_t_yr"),
    ):
        for who, sel in (("tier 1", [r for r in ok if r["tier"] == "1"]), ("both", ok)):
            x = [math.log(num(r, "est_t_yr") / num(r, ref)) for r in sel]
            s = [math.log(num(r, "hi") / num(r, "lo")) / 3.92 for r in sel]
            sums = sum(num(r, "est_t_yr") for r in sel) / sum(num(r, ref) for r in sel) - 1
            boot = math.sqrt(st.mean(v * v for v in s))
            print(
                f"  {name:3} {who:6} n {len(x)} geo {math.exp(st.mean(x)):.2f} scatter {st.stdev(x):.2f} "
                f"boot {boot:.2f} excess {math.sqrt(max(st.variance(x) - boot**2, 0)):.2f} "
                f"max |ln| {max(map(abs, x)):.2f} bias {sums:+.0%}"
            )
    for a, b in ((0, 4000), (4000, 6000), (6000, 1e9)):
        sel = [r for r in at if a <= num(r, "v2_fp_ref_t_yr") < b]
        print("  size", a, b, "n", len(sel), "pass", sum(r in ok for r in sel))
    for r in ok:
        inside = num(r, "lo") <= num(r, "v2_fp_ref_t_yr") <= num(r, "hi")
        print(
            "   ",
            r["name"],
            r["year"],
            round(num(r, "est_t_yr")),
            "to footprint",
            round(num(r, "v2_fp_ref_t_yr")),
            "in sampling interval" if inside else "OUTSIDE",
        )


# Sun position by the low precision formulas of the Astronomical Almanac, not by a Fourier series.
def sun(when, lat, lon):
    n = (when - datetime(2000, 1, 1, 12, tzinfo=UTC)).total_seconds() / 86400
    g = math.radians(357.528 + 0.9856003 * n)
    lam = math.radians(280.460 + 0.9856474 * n + 1.915 * math.sin(g) + 0.020 * math.sin(2 * g))
    eps = math.radians(23.439 - 4e-7 * n)
    dec = math.asin(math.sin(eps) * math.sin(lam))
    ra = math.atan2(math.cos(eps) * math.sin(lam), math.cos(lam))
    h = math.radians((280.46062 + 360.98564737 * n + lon) % 360) - ra
    p = math.radians(lat)
    z = math.acos(math.sin(p) * math.sin(dec) + math.cos(p) * math.cos(dec) * math.cos(h))
    solar = (12 + math.degrees(h) / 15) % 24
    return math.degrees(z), solar


if len(sys.argv) > 1:
    d, lat, lon = Path(sys.argv[1]), float(sys.argv[2]), float(sys.argv[3])
    dz, solar, off, src = [], [], [], Counter()
    for w in json.loads((d / "wind-500m.json").read_text())["days"]:
        p = d / f"{w['day'].replace('-', '')}_{w['image_id']}.npz"
        if not p.exists():
            continue
        meta = json.loads(str(np.load(p)["meta"]))
        t = datetime.fromisoformat(w["pass_utc"].replace("Z", "+00:00"))
        z, s = sun(t, lat, lon)
        src[w["pass_source"]] += 1
        if w["pass_source"] == "solar-geometry":
            dz.append(z - meta["sza"])
        solar.append(s)
        hour = datetime.fromisoformat(w["era5_hour_utc"].replace("Z", "+00:00"))
        off.append(abs((hour - t) / timedelta(minutes=1)))
        assert datetime.fromtimestamp(meta["start_ms"] / 1000, UTC).date().isoformat() == w["day"]
        sp = math.hypot(w["u_ms"], w["v_ms"])
        assert abs(sp - w["speed_ms"]) < 1e-9
        assert (
            abs(
                (math.degrees(math.atan2(w["u_ms"], w["v_ms"])) + 180 - w["from_deg"] + 180) % 360
                - 180
            )
            < 1e-6
        )
    print("days", len(solar), src, "zenith error deg", max(map(abs, dz)), "hour gap min", max(off))
    print("local solar time of the pass, 5/50/95 %", np.percentile(solar, [5, 50, 95]).round(2))
