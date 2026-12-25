"""Which sites the next science run takes, by rules written before any of its results exist.

    uv run python -m orbyt.modules.pollution_hunter.next_sites

Reads the candidate tables in ``data/warehouse``, the European subjects and the published gate
results, and writes two files next to this one. No satellite estimate of the new sites is used,
because none exists.

Europe. Every footprint that passes all four isolation checks, or fails only the sources check,
has been run already (eu_subjects.json). What is left fails a city or hotspot check. The
exploratory list ``next_europe_sites.json`` takes the ones that fail nothing but
``next_run.europe_may_fail`` (the tier 2 rule of the US validation), hold at least
``candidates.reliable_min_t``, have a register row in a compared year, and lie inside the Europe
wind box, so they need no new wind file. It is a test of the checks. Nothing in it is published.

US. ``validation_more_plants.json`` holds the footprints that pass all four isolation checks and
were left out of the validation only because EPA codes their NOx mass as calculated. That code
follows the state and not the plant: in 16 states every plant has a measured share of exactly
zero in both years. A plant outside those states with a low share stays out.
"""

from __future__ import annotations

import csv
import json
from pathlib import Path
from typing import Any

import duckdb

from orbyt.modules.pollution_hunter import candidates, eu_set, extract, validation_set
from orbyt.modules.pollution_hunter.config import load_config
from orbyt.sources import eea, era5_levels, gee

EUROPE_JSON = Path(__file__).with_name("next_europe_sites.json")
DETAIL_DIR = gee.REPO_ROOT / "web" / "public" / "data" / "v1" / "pollution-hunter" / "finding"
TABLE = gee.REPO_ROOT / "docs" / "validation" / "validation_table.csv"
FLAGS = ("sources", "city_near", "city_far", "hotspot")


def read_parquet(path: Path) -> list[dict[str, Any]]:
    cur = duckdb.connect().execute("select * from read_parquet(?)", [str(path).replace("\\", "/")])
    names = [d[0] for d in cur.description]
    return [dict(zip(names, row, strict=True)) for row in cur.fetchall()]


def failed(row: dict[str, Any]) -> set[str]:
    return {f for f in FLAGS if row[f"flag_{f}"]}


def class_of(fails: set[str], tonnes: float, cfg: dict[str, Any]) -> tuple[str, str]:
    """(isolation class, size class), the two things that sorted passes from failures."""
    if not fails:
        kind = "isolated"
    elif fails == {"sources"}:
        kind = "sources only"
    elif fails <= set(cfg["next_run"]["europe_may_fail"]):
        kind = "city_far or hotspot"
    else:
        kind = "other"
    big = tonnes >= cfg["candidates"]["reliable_min_t"]
    return kind, "6,000 t or more" if big else "under 6,000 t"


def tested(cfg: dict[str, Any], table: Path = TABLE, details: Path = DETAIL_DIR) -> list[dict]:
    """Every site and year run at 500 m: region, class, days and whether it passed every gate."""
    out = []
    flags = {
        p["subject_id"]: set(p["flags_failed"])
        for p in json.loads(validation_set.PLANTS_JSON.read_text(encoding="utf-8"))
    }
    with table.open(newline="", encoding="utf-8") as fh:
        for r in csv.DictReader(fh):
            if r["level"] == "500m":
                kind, size = class_of(flags[r["subject_id"]], float(r["v2_fp_ref_t_yr"]), cfg)
                out.append({"region": "us", "kind": kind, "size": size,
                            "passed": r["gates_failed"] == ""})  # fmt: skip
    for s in json.loads(eu_set.SUBJECTS_JSON.read_text(encoding="utf-8")):
        path = next(details.glob(f"{s['subject_id']}-*.json"))
        for w in json.loads(path.read_text(encoding="utf-8"))["rolling"]:
            year = w["calendar_year"]
            if year not in cfg["europe"]["register_years"]:
                continue
            fp = s["years"][str(year)]
            tonnes = fp["footprint_t"] if fp else s["latest_footprint_t"]
            kind, size = class_of(set(s["failed_checks"]), tonnes, cfg)
            out.append({"region": "europe", "kind": kind, "size": size, "passed": w["passed"]})
    return out


def pass_table(rows: list[dict]) -> dict[tuple[str, str], dict[str, int]]:
    """Passes and runs per class, both regions and each on its own."""
    out: dict[tuple[str, str], dict[str, int]] = {}
    for r in rows:
        c = out.setdefault(
            (r["kind"], r["size"]), {"n": 0, "passed": 0, "n_europe": 0, "passed_europe": 0}
        )
        c["n"] += 1
        c["passed"] += r["passed"]
        if r["region"] == "europe":
            c["n_europe"] += 1
            c["passed_europe"] += r["passed"]
    return out


def in_europe_box(lat: float, lon: float) -> bool:
    """Whether the cell of the site is in the wind files of ``era5_levels --eu-region``."""
    subs = json.loads(eu_set.SUBJECTS_JSON.read_text(encoding="utf-8"))
    north, west, south, east = era5_levels.region_box([(s["lat"], s["lon"]) for s in subs])
    clat, clon = round(lat * 4) / 4, round(lon * 4) / 4
    return south <= clat <= north and west <= clon <= east


def rank_europe(rows: list[dict], cfg: dict[str, Any]) -> list[dict[str, Any]]:
    """The candidates not yet run, best class first, then by size, each with why it is in or out.

    ``rows`` is candidates.parquet. The class rate comes from the sites already run, so the order
    says no more than those few passes do.
    """
    rates = pass_table(tested(cfg))
    done = {s["register_id"] for s in json.loads(eu_set.SUBJECTS_JSON.read_text(encoding="utf-8"))}
    out = []
    for r in rows:
        if r["subject_anchor"] in done:
            continue
        kind, size = class_of(failed(r), r["reported_t"], cfg)
        c = rates.get((kind, size), {"n": 0, "passed": 0})
        reasons = []
        if kind == "other":
            reasons.append("fails the sources or city_near check")
        if r["reported_t"] < cfg["candidates"]["reliable_min_t"]:
            reasons.append("under 6,000 t")
        if r["year"] not in cfg["next_run"]["europe_years"]:
            reasons.append(f"last register year {r['year']}")
        if not in_europe_box(r["lat"], r["lon"]):
            reasons.append("outside the wind files on disk")
        out.append(
            {
                "subject_id": eea.subject_id(r["subject_anchor"]),
                "register_id": r["subject_anchor"],
                "name": r["name"],
                "city": r["city"],
                "country": r["country"],
                "lat": round(r["lat"], 5),
                "lon": round(r["lon"], 5),
                "footprint_t": round(r["reported_t"]),
                "register_year": r["year"],
                "n_facilities": r["n_facilities"],
                "failed_checks": sorted(failed(r)),
                "nearest_big_city": r["nearest_big_city"],
                "hotspot_ratio": None
                if r["hotspot_ratio"] is None
                else round(r["hotspot_ratio"], 1),
                "class": f"{kind}, {size}",
                "class_passed": c["passed"],
                "class_run": c["n"],
                "selected": not reasons,
                "left_out_because": reasons,
            }
        )
    order = ("isolated", "sources only", "city_far or hotspot", "other")
    out.sort(
        key=lambda s: (
            -(s["class_passed"] / s["class_run"] if s["class_run"] else 0.0),
            order.index(s["class"].split(",")[0]),
            -s["footprint_t"],
        )
    )
    return out


def uncoded_states(annual: Path = validation_set.ANNUAL) -> set[str]:
    """States where no plant has any NOx coded as measured in any year of the table."""
    rows = read_parquet(annual)
    share: dict[str, float] = {}
    for r in rows:
        if r["nox_t"]:
            share[r["state"]] = max(share.get(r["state"], 0.0), r["measured_share"] or 0.0)
    return {s for s, m in share.items() if m == 0.0}


def more_us_plants(
    rows: list[dict], uncoded: set[str], cfg: dict[str, Any]
) -> list[dict[str, Any]]:
    """Isolated footprints left out for the measurement code alone, in the plants-file format."""
    vcfg = cfg["validation"]
    years = vcfg["years"]
    picked = []
    for r in rows:
        gap_ok = all(r[f"op_gap_{y}"] <= vcfg["max_operating_gap"] for y in years)
        state = r["city"].rsplit(", ", 1)[1]
        if r["isolated"] and not r["good_monitors"] and gap_ok and state in uncoded:
            picked.append({**r, "good_monitors": True})
    path = extract.MORE_US_PLANTS
    chosen = validation_set.write_plants(picked, vcfg, path)
    for c in chosen:
        c["nox_mass_code"] = "calculated in the whole state"
    path.write_text(json.dumps(chosen, indent=1) + "\n", encoding="utf-8")
    return chosen


def main() -> None:
    cfg = load_config()
    table = pass_table(tested(cfg))
    print("Passed of run at 500 m, both regions (Europe alone):")
    for (kind, size), c in sorted(table.items()):
        print(f"  {kind:20s} {size:16s} {c['passed']:2d} of {c['n']:2d} "
              f"({c['passed_europe']} of {c['n_europe']})")  # fmt: skip
    ranked = rank_europe(read_parquet(candidates.OUT_PARQUET), cfg)
    EUROPE_JSON.write_text(
        json.dumps(ranked, ensure_ascii=False, indent=1) + "\n", encoding="utf-8"
    )
    print(f"{len(ranked)} European footprints not yet run, "
          f"{sum(s['selected'] for s in ranked)} selected, wrote {EUROPE_JSON}")  # fmt: skip
    for s in ranked:
        if s["selected"]:
            print(f"  {s['subject_id']} {s['footprint_t']:6,d} t {ascii(s['city'])[:24]:24s} "
                  f"fails {','.join(s['failed_checks'])}")  # fmt: skip
    uncoded = uncoded_states()
    chosen = more_us_plants(read_parquet(validation_set.OUT_PARQUET), uncoded, cfg)
    print(f"{len(uncoded)} states with nothing coded as measured: {' '.join(sorted(uncoded))}")
    print(f"{len(chosen)} more isolated US footprints, wrote {extract.MORE_US_PLANTS}")
    for c in chosen:
        print(f"  {c['subject_id']} {c['nox_t_2023']:6,d} {c['nox_t_2024']:6,d} t  {c['name']}")


if __name__ == "__main__":
    main()
