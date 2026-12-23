"""Check random published values against the raw register file, without the export's code.

    uv run python -m orbyt.modules.register.verify --csv PATH [--n 40] [--seed 1]

The export reads the CSV with DuckDB. This reads it again with Python's csv module and compares
``n`` random (site, gas, year) values, plus the number of years in every site's series, so a
mistake in the query cannot hide in both.
"""

from __future__ import annotations

import argparse
import csv
import json
import random
from collections import defaultdict
from pathlib import Path

DATA = Path(__file__).resolve().parents[4] / "web" / "public" / "data" / "v1" / "register"
GAS = {
    "Nitrogen oxides (NOX)": "nox",
    "Carbon dioxide (CO2)": "co2",
    "Carbon dioxide (CO2) excluding biomass": "co2_excl_biomass",
}


def main() -> None:
    parser = argparse.ArgumentParser(description="Check published values against the raw file")
    parser.add_argument("--csv", type=Path, required=True)
    parser.add_argument("--n", type=int, default=40)
    parser.add_argument("--seed", type=int, default=1)
    args = parser.parse_args()

    raw: dict[tuple[str, str], dict[int, float]] = defaultdict(dict)
    with args.csv.open(encoding="utf-8-sig", newline="") as fh:
        for r in csv.DictReader(fh):
            if r["Pollutant"] in GAS and r["Releases"]:
                key = (r["FacilityInspireId"], GAS[r["Pollutant"]])
                raw[key][int(r["reportingYear"])] = float(r["Releases"]) / 1000

    published: list[tuple[str, str, str, int, float]] = []
    counted = 0
    register_ids = set()
    for path in sorted((DATA / "sites").glob("*.json")):
        for d in json.loads(path.read_text(encoding="utf-8")).values():
            register_ids.add(d["register_id"])
            for gas in GAS.values():
                series, source = d[gas], raw.get((d["register_id"], gas), {})
                if [y for y, _ in series] != sorted(source):
                    raise SystemExit(f"{d['register_id']} {gas}: the years differ")
                counted += len(series)
                published += [(d["register_name"], d["register_id"], gas, y, t) for y, t in series]
    due = {rid for (rid, _), years in raw.items() if max(years) >= 2022}
    if due != register_ids:
        raise SystemExit(f"{len(due ^ register_ids)} sites differ from the raw file")

    wrong = 0
    for name, rid, gas, year, tonnes in random.Random(args.seed).sample(published, args.n):
        want = raw[rid, gas][year]
        ok = abs(want - tonnes) <= 0.0005
        wrong += not ok
        print(f"{'ok ' if ok else 'BAD'} {gas:17} {year} {tonnes:>14,.3f} {want:>14,.3f}  {name}")
    print(
        f"{args.n - wrong} of {args.n} match. {len(due)} sites and {counted} yearly rows present."
    )
    raise SystemExit(1 if wrong else 0)


if __name__ == "__main__":
    main()
