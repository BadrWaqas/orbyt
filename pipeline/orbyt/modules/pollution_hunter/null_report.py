"""M4.5: summarise the null test (PLAN.md 4.9, V3).

    uv run python -m orbyt.modules.pollution_hunter.null_report

Reads ``null_sites.json`` and each site's 2024 estimate at the wind level the estimates use.
``--level 100m`` (the M4.5 run) writes ``docs/validation/null_test.md`` and ``null_test.csv``.
Any other level writes ``null_test_500m.md`` and ``.csv``, next to them, compares the sites with
the published 100 m table, and is only written when all 20 estimates are complete. The pass mark
is that no site passes every gate. A site that does is a false positive and needs a manual look.
"""

from __future__ import annotations

import argparse
import csv
import json
from pathlib import Path
from typing import Any

from scipy.stats import beta

from orbyt.modules.pollution_hunter import extract, null_sites, observe
from orbyt.modules.pollution_hunter.config import load_config, wind_level

# Fixed on 23 December 2026, before any 500 m null estimate existed. Not to be edited afterwards.
CRITERIA = (
    "PASS: all 20 sites have a complete estimate and none passes every gate.",
    "FAIL: one site or more passes every gate. It counts whatever a later look at the site finds.",
    "NO RESULT: a site has no estimate, another method or wind level, or a day without wind that "
    "had wind at 100 m. No report is written then.",
    "Failing `too_few_days` alone counts as rejected, and such sites are named, because they say "
    "nothing about the other gates.",
    "Gate counts, near misses (one gate failed) and changes since 100 m are described, not judged.",
    "No gate, constant, site or wind level changes because of this result alone.",
)

OUT_DIR = Path(__file__).resolve().parents[4] / "docs" / "validation"
GATES = (
    "too_few_days",
    "poor_fit",
    "source_offset",
    "lifetime_out_of_range",
    "low_signal_to_noise",
)


def site_row(
    site: dict[str, Any], year: int, out_dir: Path, level: str | None = None
) -> dict[str, Any]:
    path = out_dir / site["subject_id"] / observe.estimate_name(year, level=level)
    row: dict[str, Any] = {
        "subject_id": site["subject_id"],
        "name": site["name"],
        "region": site["region"],
        "stratum": site["stratum"],
        "nearest_big_city": site["nearest_big_city"],
        "days_used": None,
        "est_t_yr": None,
        "gates_failed": None,
        "n_gates_failed": None,
        "passes_all_gates": None,
    }
    if not path.exists():
        return row
    doc = json.loads(path.read_text(encoding="utf-8"))
    failed = doc["gates_failed"]
    row["days_used"] = doc["days"]["used"]
    row["est_t_yr"] = None if doc["observed"] is None else doc["observed"]["nox_t_yr"]
    row["gates_failed"] = ",".join(failed)
    row["n_gates_failed"] = len(failed)
    row["passes_all_gates"] = not failed and doc["observed"] is not None
    return row


def gate_counts(rows: list[dict]) -> dict[str, int]:
    counts = dict.fromkeys(GATES, 0)
    for r in rows:
        for g in (r["gates_failed"] or "").split(","):
            if g in counts:
                counts[g] += 1
    return counts


def report_markdown(rows: list[dict], year: int, level: str | None = None) -> str:
    level = level or wind_level()
    done = [r for r in rows if r["gates_failed"] is not None]
    passing = [r for r in done if r["passes_all_gates"]]
    lines = [
        "# Null test at 20 empty sites (M4.5, PLAN.md 4.9 V3)",
        "",
        f"Estimates for {year}, {level.removesuffix('m')} m wind, the same pipeline and gates as "
        "for real sources. "
        "Pass mark: no site passes every gate.",
        "",
        f"**{len(done)} of {len(rows)} sites ran. {len(passing)} passed every gate.**",
        "",
        "| site | region | stratum | days used | gates failed | estimate t/yr |",
        "|---|---|---|---|---|---|",
    ]
    for r in rows:
        est = "" if r["est_t_yr"] is None else f"{r['est_t_yr']:.0f}"
        g = r["gates_failed"]
        failed = "did not run" if g is None else g or "NONE"
        lines.append(
            f"| {r['subject_id']} {r['name']} | {r['region']} | {r['stratum']} | "
            f"{r['days_used'] if r['days_used'] is not None else ''} | "
            f"{failed} | {est} |"
        )
    lines += ["", "## Gates failed, count of sites", "", "| gate | sites |", "|---|---|"]
    lines += [f"| {g} | {n} |" for g, n in gate_counts(done).items()]
    lines += [
        "",
        "## By stratum",
        "",
        "| region | stratum | sites | passed all gates | mean gates failed |",
    ]
    lines.append("|---|---|---|---|---|")
    for region in ("europe", "us"):
        for stratum in ("far", "shadow"):
            cell = [r for r in done if r["region"] == region and r["stratum"] == stratum]
            if cell:
                mean = sum(r["n_gates_failed"] for r in cell) / len(cell)
                n_pass = sum(bool(r["passes_all_gates"]) for r in cell)
                lines.append(f"| {region} | {stratum} | {len(cell)} | {n_pass} | {mean:.1f} |")
    return "\n".join(lines) + "\n"


def incomplete(site: dict[str, Any], year: int, in_dir: Path, level: str) -> str | None:
    """Why a site's estimate does not count as a run of the test, or None."""
    docs = []
    for lv in (level, "100m"):
        path = in_dir / site["subject_id"] / observe.estimate_name(year, level=lv)
        if not path.exists():
            return f"no {path.name}"
        docs.append(json.loads(path.read_text(encoding="utf-8")))
    doc, base = docs
    if doc.get("method") != load_config()["method_version"] or doc.get("wind_level") != level:
        return f"made with {doc.get('method')} and wind {doc.get('wind_level')}"
    if doc["days"]["cached"] != base["days"]["cached"]:
        return f"{doc['days']['cached']} days, {base['days']['cached']} at 100 m"
    if doc["days"]["dropped"]["no_wind"] > base["days"]["dropped"]["no_wind"]:
        return f"{doc['days']['dropped']['no_wind']} days without wind"
    return None


def upper_bound_95(passed: int, n: int) -> float:
    """One-sided 95% upper bound of the false positive rate (Clopper-Pearson)."""
    return 1.0 if passed >= n else float(beta.ppf(0.95, passed + 1, n - passed))


def comparison_markdown(rows: list[dict], base: list[dict]) -> str:
    """Verdict by CRITERIA, then the sites and gates of both levels side by side.

    ``base`` is the published 100 m table as csv rows, so every value in it is text.
    """
    old = {b["subject_id"]: b for b in base}
    if set(old) != {r["subject_id"] for r in rows}:
        raise ValueError("the 100 m table holds other sites")
    names = [r["subject_id"] for r in rows if r["passes_all_gates"]]
    old_names = [i for i, b in old.items() if b["passes_all_gates"] == "True"]
    bounds = [100 * upper_bound_95(len(x), len(rows)) for x in (old_names, names)]
    lines = ["", "## Verdict and comparison with the 100 m wind", ""]
    lines += [f"**{'FAIL' if names else 'PASS'}** by the criteria fixed before the run:", ""]
    lines += [f"- {c}" for c in CRITERIA]
    lines += [
        "",
        "| | 100 m | 500 m |",
        "|---|---|---|",
        f"| sites that pass every gate (false positives) | {len(old_names)} | {len(names)} |",
        f"| which | {', '.join(old_names) or 'none'} | {', '.join(names) or 'none'} |",
        f"| 95% upper bound of the rate | {bounds[0]:.0f}% | {bounds[1]:.0f}% |",
    ]
    before, after = gate_counts(base), gate_counts(rows)
    lines += [f"| sites that fail {g} | {before[g]} | {after[g]} |" for g in GATES]
    near = [r["subject_id"] for r in rows if r["n_gates_failed"] == 1]
    only_days = [r["subject_id"] for r in rows if r["gates_failed"] == "too_few_days"]
    lines += [
        "",
        f"Near misses at 500 m (one gate failed): {', '.join(near) or 'none'}. "
        f"Rejected by too_few_days alone: {', '.join(only_days) or 'none'}.",
        "",
        "| site | gates failed 100 m | gates failed 500 m | t/yr 100 m | t/yr 500 m |",
        "|---|---|---|---|---|",
    ]
    for r in rows:
        b = old[r["subject_id"]]
        t_old = f"{float(b['est_t_yr']):.0f}" if b["est_t_yr"] else ""
        t_new = "" if r["est_t_yr"] is None else f"{r['est_t_yr']:.0f}"
        lines.append(
            f"| {r['subject_id']} {r['name']} | {b['gates_failed'] or 'NONE'} | "
            f"{r['gates_failed'] or 'NONE'} | {t_old} | {t_new} |"
        )
    return "\n".join(lines) + "\n"


def write_report(year: int, level: str, in_dir: Path | None = None, out: Path | None = None) -> int:
    """Write the table and the report of one level. Returns 0, or 1 when nothing was written."""
    in_dir, out = in_dir or extract.INTERIM_DIR, out or OUT_DIR
    sites = json.loads(null_sites.OUT_JSON.read_text(encoding="utf-8"))
    rows = [site_row(s, year, in_dir, level) for s in sites]
    text = report_markdown(rows, year, level)
    stem = "null_test"
    if level != "100m":
        problems = [(s["subject_id"], incomplete(s, year, in_dir, level)) for s in sites]
        problems = [f"{sid}: {why}" for sid, why in problems if why]
        if problems:
            print("NO RESULT, nothing written.", *problems, sep="\n")
            return 1
        with (OUT_DIR / "null_test.csv").open(newline="", encoding="utf-8") as fh:
            text += comparison_markdown(rows, list(csv.DictReader(fh)))
        stem = f"null_test_{level}"
    out.mkdir(parents=True, exist_ok=True)
    with (out / f"{stem}.csv").open("w", newline="", encoding="utf-8") as fh:
        writer = csv.DictWriter(fh, fieldnames=list(rows[0]))
        writer.writeheader()
        writer.writerows(rows)
    (out / f"{stem}.md").write_text(text, encoding="utf-8")
    print(text)
    return 0


def main() -> None:
    parser = argparse.ArgumentParser(description="Summarise the null test")
    parser.add_argument("--year", type=int, default=2024)
    parser.add_argument("--in-dir", type=Path, default=extract.INTERIM_DIR)
    parser.add_argument("--out", type=Path, default=OUT_DIR)
    parser.add_argument("--level", default=None, choices=["100m", "500m"], help="wind level")
    args = parser.parse_args()
    raise SystemExit(write_report(args.year, args.level or wind_level(), args.in_dir, args.out))


if __name__ == "__main__":
    main()
