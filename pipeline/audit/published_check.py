# ruff: noqa: E501
"""Recompute every published figure that does not need a satellite patch, by other code.

    PYTHONPATH=.:audit .venv/bin/python audit/published_check.py RAW_EEA_CSV

The register is read with the csv module, footprints are grown by a breadth-first search.
"""

import csv
import json
import statistics
import sys
from collections import defaultdict
from pathlib import Path

import independent as ind
import numpy as np

ROOT = Path(__file__).resolve().parents[2]
V1 = ROOT / "web/public/data/v1"
PH, REG = V1 / "pollution-hunter", V1 / "register"
GAS = {
    "Nitrogen oxides (NOX)": "nox",
    "Carbon dioxide (CO2)": "co2",
    "Carbon dioxide (CO2) excluding biomass": "co2_excl_biomass",
}
bad = defaultdict(list)
ran = defaultdict(int)


def check(kind, ok, note=""):
    ran[kind] += 1
    if not ok:
        bad[kind].append(note)


def km(a, b):
    e, n = ind.offsets(a[0], a[1], np.asarray(b[0]), np.asarray(b[1]))
    return np.hypot(e, n)


kg = defaultdict(dict)  # (id, gas) -> {year: kg}
pos, sector = {}, {}
with open(sys.argv[1], encoding="utf-8-sig", newline="") as fh:
    for r in sorted(csv.DictReader(fh), key=lambda r: int(r["reportingYear"])):
        if r["Pollutant"] not in GAS or r["TargetRelease"] != "AIR":
            continue
        key, y = (r["FacilityInspireId"], GAS[r["Pollutant"]]), int(r["reportingYear"])
        if r["Releases"]:
            check("one register row per site, gas and year", y not in kg[key], (key, y))
            kg[key][y] = float(r["Releases"])
        if r["Latitude"] and r["Longitude"] and key[1] == "nox":
            pos[key[0]] = (float(r["Latitude"]), float(r["Longitude"]))
        if r["EPRTR_SectorName"]:
            sector[key[0]] = r["EPRTR_SectorName"]
nox = {k[0]: v for k, v in kg.items() if k[1] == "nox"}


def near_of(year):
    ids = [i for i, v in nox.items() if year in v and i in pos]
    lat = np.array([pos[i][0] for i in ids])
    lon = np.array([pos[i][1] for i in ids])
    return ids, lat, lon


NEAR = {y: near_of(y) for y in range(2022, 2025)}


def footprint(anchor, year, chain=True):
    ids, lat, lon = NEAR[year]
    seen, todo = {anchor}, [anchor]
    while todo:
        d = km(pos[todo.pop()], (lat, lon))
        for i in (ids[k] for k in np.flatnonzero(d <= 20)):
            if i not in seen:
                seen.add(i)
                if chain:
                    todo.append(i)
    return seen


payload = json.loads((PH / "findings.json").read_text())
for f in payload["findings"]:
    s, fid, y = f["subject"], f["id"], int(f["period"]["label"])
    d = json.loads((PH / "finding" / f"{fid}.json").read_text())
    obs, rid, got = f["observed"], s["register_id"], f["claimed"]["value"]
    if s["register"] == "EEA":
        many = "n_facilities" in f["claimed"]
        members = footprint(rid, y) if many else {rid}
        want = sum(nox[i][y] for i in members) / 1000
        check("reported total, year and unit", abs(want - got) <= 0.051, (fid, got, want))
        if many:
            check("facility count", len(members) == f["claimed"]["n_facilities"], fid)
        check("place", km(pos[rid], (s["lat"], s["lon"])) < 0.01, fid)
        near = sum(nox[i][y] for i in footprint(rid, y, chain=False)) / 1000
        want = got if many else max(near, got)
        check("detection footprint", abs(f["detection"]["footprint_t"] - want) <= 0.11, (fid, want))
        for p in d["reported_series"]:
            own = nox[rid].get(p["year"])
            if not many:
                check("reported series", abs(own / 1000 - p["value"]) <= 0.051, (fid, p))
            else:
                check("series year is the site's own", own is not None, (fid, p))
    check(
        "reliable flag", f["detection"]["reliable"] == (f["detection"]["footprint_t"] >= 6000), fid
    )
    prof = d.get("profile")
    check("profile when and only when there is a number", bool(prof) == bool(obs), fid)
    if obs:
        t = np.array(prof["t_h"])
        curve = np.array([np.nan if v is None else v for v in prof["flux_mol_s"]])
        mine = ind.fit(t, curve)
        mine["t"] = ind.tonnes_per_year(mine["q"])
        print(
            f"{s['name'][:28]:28} {y} published {obs['value']:6} refit {mine['t']:8.0f} "
            f"tau {mine['tau']:.2f} t0 {mine['t0']:+.2f} r2 {mine['r2']:.3f} "
            f"gates {ind.gates(mine, obs['n_days'], obs['lo'], obs['hi'])}"
        )
        check("refit within 1%", abs(mine["t"] / obs["value"] - 1) < 0.01, (fid, mine["t"]))
        check("days listed", len(d["days"]) == obs["n_days"], fid)
        check(
            "days in the year, once each",
            len({x["date"] for x in d["days"]}) == len(d["days"])
            and all(x["date"].startswith(str(y)) for x in d["days"]),
            fid,
        )
    comp = d.get("comparison")
    if comp:
        head = None
        for p in comp["periods"]:
            o, reported = p["observed"], p["reported_t"]
            if reported is None:
                check("no value, no pair", p["status"] == "unpaired", (fid, p["year"]))
                check("no value in the register", p["year"] not in nox[rid], (fid, p["year"]))
                continue
            want = sum(nox[i][p["year"]] for i in footprint(rid, p["year"])) / 1000
            check("period total", abs(want - reported) <= 0.051, (fid, p["year"], want))
            check(
                "members add up",
                abs(sum(m["reported_t"] for m in p["members"]) - reported) < 0.6,
                (fid, p["year"]),
            )
            head = p
            if o:
                r = ind.compare(o["value"], o["lo"], o["hi"], reported)
                same = all(
                    abs(a - p["ratio"][k]) < 0.0101
                    for a, k in zip(r, ("value", "lo", "hi"), strict=False)
                )
                check("ratio and interval", same, (fid, p["year"], r))
                check("period call", r[3] == p["status"], (fid, p["year"]))
            else:
                check("no number, inconclusive", p["status"] == "inconclusive", fid)
        check("headline is the newest paired year", head["year"] == y, fid)
        check("verdict", f["verdict"] == head["status"], fid)
        n = f["claimed"]["n_facilities"]
        flags = comp["flags"]
        g = (
            "C"
            if n > 1 or len(flags) > 1 or f.get("cluster")
            else "B"
            if flags or (head["observed"] or {"n_days": 0})["n_days"] < 80
            else "A"
        )
        check("grade", f["grade"] == (g if head["observed"] else None), (fid, g, f["grade"]))
        for w in d["rolling"]:
            a, b = w["start"], w["end"]
            months = (int(b[:4]) - int(a[:4])) * 12 + int(b[5:7]) - int(a[5:7])
            check("rolling window of 12 months", months == 12 and a[8:] == b[8:] == "01", (fid, a))
            check(
                "rolling number only when passed",
                (w["value"] is None) == bool(w["gates_failed"]),
                (fid, a),
            )
            for p in comp["periods"]:
                if w["calendar_year"] == p["year"] and p["observed"]:
                    check(
                        "calendar window equals the year", w["value"] == p["observed"]["value"], fid
                    )

# The register lookup.
index = json.loads((REG / "index.json").read_text())
details = {}
for p in (REG / "sites").glob("*.json"):
    details.update(json.loads(p.read_text()))
since = defaultdict(list)
listed = {i for (i, g), v in kg.items() if max(v) >= 2022}
for i, g in kg:
    if i in listed:
        since[g, sector.get(i)] += [v / 1000 for y, v in kg[i, g].items() if y >= 2022]
top = {k: float(np.quantile(v, 0.99)) for k, v in since.items() if v}
check("sites listed", {d["register_id"] for d in details.values()} == listed)
for sid, d in details.items():
    rid = d["register_id"]
    for g in GAS.values():
        raw = kg.get((rid, g), {})
        check(
            "register series",
            [x[0] for x in d[g]] == sorted(raw)
            and all(abs(raw[y] / 1000 - t) <= 0.00051 for y, t in d[g]),
            (sid, g),
        )
        marks = []
        for y in sorted(raw):
            v, others = raw[y] / 1000, [t / 1000 for k, t in raw.items() if k != y]
            if y < 2022:
                continue
            if len(others) >= 3:
                m = statistics.median(others)
                if m > 0 and (v > 10 * m or (v > 0 and v < m / 100)):
                    marks.append(y)
            elif v > top[g, d.get("sector")]:
                marks.append(y)
        check(
            "unusual flags",
            (d.get("unusual") or {}).get(g, []) == marks,
            (d["name"], g, marks, (d.get("unusual") or {}).get(g)),
        )
    a = d.get("surroundings")
    if a:
        y, own = max(kg[rid, "nox"]), kg[rid, "nox"][max(kg[rid, "nox"])] / 1000
        inside = footprint(rid, y, chain=False)
        total = sum(nox[i][y] for i in inside) / 1000
        check(
            "surroundings",
            a["year"] == y
            and abs(total - a["footprint_t"]) < 0.06
            and a["n_others"] == len(inside) - 1
            and abs(total - own - a["others_t"]) < 0.06,
            (sid, total, a),
        )
print("\nchecks run, problems:")
for k, n in ran.items():
    print(f"  {n:6} {k}: {len(bad[k])}")
    for b in bad[k][:5]:
        print("         ", b)
