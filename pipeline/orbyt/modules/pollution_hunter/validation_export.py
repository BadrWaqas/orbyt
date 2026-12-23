"""Publish the US validation as /data/v1/pollution-hunter/validation.json (PLAN.md 2.5, M4.6).

    uv run python -m orbyt.modules.pollution_hunter.validation_export

Reads docs/validation/validation_table.csv, the table validate.py writes, and publishes one wind
level of it: the level the estimates use (``wind.level``). Nothing is estimated here. The
statistics come from ``validate.compare_stats`` on the same rows, so they equal
docs/validation/validation_summary.csv.

An estimate that failed a quality gate is published as failed, with its gates and its monitor
value but without its number (METHODS.md 4). Its number stays in the table in the repository, and
the statistics over every estimate say what the set looks like without the gates.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any

from orbyt.core import contracts as c
from orbyt.modules.pollution_hunter import us_public, validate
from orbyt.modules.pollution_hunter.config import load_config
from orbyt.sources import nei

FILE_NAME = "validation.json"
TABLE = validate.OUT_DIR / "validation_table.csv"
MODULE_DIR = Path(__file__).resolve().parents[4] / "web/public/data/v1/pollution-hunter"
# Published name of a reference, and its column in the table. Both cover the three whole hours
# before each satellite pass, on the days the estimate used (V1 and V1f in METHODS.md 7).
REFERENCES = (("monitors", "v1_ref_t_yr"), ("all_sources", "v1_fp_ref_t_yr"))
GROUPS = (("isolated", {1}), ("all", {1, 2}))
SOURCES = [us_public.CLAIMED_SOURCE + ", via PUDL", nei.SOURCE, "Copernicus Sentinel-5P", "ERA5"]


def _whole(x: str) -> int | None:
    return None if x in ("", None) else round(float(x))


def estimate(row: dict[str, str]) -> dict[str, Any]:
    """One plant and year. The estimate and its interval are null when a gate failed."""
    gates = [g for g in row["gates_failed"].split(",") if g]
    passed = row["est_t_yr"] != "" and not gates
    return {
        "subject_id": row["subject_id"],
        "name": row["name"],
        "place": row["state"],
        "isolated": row["tier"] == "1",
        "year": int(row["year"]),
        "passed": passed,
        "gates_failed": gates,
        "days": _whole(row["days_used"]),
        "estimate_t": _whole(row["est_t_yr"]) if passed else None,
        "lo": _whole(row["lo"]) if passed else None,
        "hi": _whole(row["hi"]) if passed else None,
        "monitors_t": _whole(row["v1_ref_t_yr"]),
        "all_sources_t": _whole(row["v1_fp_ref_t_yr"]),
        "unmonitored_t": _whole(row["nei_unmonitored_t_yr"]),
        "unmonitored_flag": row["flag_unmonitored_industry"] == "True",
    }


def statistics(rows: list[dict[str, str]]) -> list[dict[str, Any]]:
    """Bias, correlation and ratio range per reference, for the passing set and for every row."""
    out = []
    for reference, column in REFERENCES:
        for group, tiers in GROUPS:
            for passed_only in (True, False):
                sel = [
                    (float(r["est_t_yr"]), float(r[column]))
                    for r in rows
                    if int(r["tier"]) in tiers
                    and r["est_t_yr"] != ""
                    and r[column] != ""
                    and not (passed_only and r["gates_failed"])
                ]
                s = validate.compare_stats([e for e, _ in sel], [r for _, r in sel])
                if not s["n"]:
                    continue
                ratios = [e / r for e, r in sel]
                pearson = s.get("pearson")
                out.append(
                    {
                        "reference": reference,
                        "group": group,
                        "passed_only": passed_only,
                        "n": s["n"],
                        "bias_pct": round(s["bias_pct"], 1),
                        "correlation": None if pearson is None else round(pearson, 2),
                        "ratio_min": round(min(ratios), 2),
                        "ratio_max": round(max(ratios), 2),
                    }
                )
    return out


def build(rows: list[dict[str, str]], cfg: dict) -> c.ValidationPayload:
    """The payload for one wind level, passing estimates first, then by monitor value."""
    estimates = [estimate(r) for r in rows]
    estimates.sort(
        key=lambda e: (not e["passed"], not e["isolated"], -(e["monitors_t"] or 0), e["year"])
    )
    return c.ValidationPayload.model_validate(
        {
            "module": "pollution-hunter",
            "method_version": cfg["method_version"],
            "wind_level": cfg["wind"]["level"],
            "unit": "t NOx/yr",
            "interval_basis": "sampling",
            "hours_before_pass": validate.HOURS_BEFORE,
            "years": sorted({e["year"] for e in estimates}),
            "n_sites": len({e["subject_id"] for e in estimates}),
            "u_sys": cfg["verdict"]["u_sys"],
            "sources": SOURCES,
            "statistics": statistics(rows),
            "estimates": estimates,
        }
    )


def write(module_dir: Path = MODULE_DIR, table: Path = TABLE) -> Path:
    cfg = load_config()
    by_subject = us_public.read_table(table, cfg["wind"]["level"])
    rows = [row for years in by_subject.values() for row in years.values()]
    payload = build(rows, cfg).model_dump(mode="json")
    path = module_dir / FILE_NAME
    path.write_text(
        json.dumps(payload, ensure_ascii=False, indent=1) + "\n", encoding="utf-8", newline="\n"
    )
    return path


def main() -> None:
    parser = argparse.ArgumentParser(description="Publish the US validation for the site")
    parser.add_argument("--table", type=Path, default=TABLE)
    parser.add_argument("--module-dir", type=Path, default=MODULE_DIR)
    args = parser.parse_args()
    print(f"wrote {write(args.module_dir, args.table)}")


if __name__ == "__main__":
    main()
