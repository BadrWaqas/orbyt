"""Export the register lookup: a compact search index and small detail files per site.

    uv run python -m orbyt.modules.register.export [--csv PATH]

Reads the EEA facility air release table (sources/eea.py) and writes, under
``web/public/data/v1/register/``:

- ``index.json``: one row per site that reported NOx or CO2 in ``min_year`` or later, with the
  latest reported value of each and its year.
- ``sites/<xx>.json``: the full yearly series, sharded by the first two characters of the id.

Rules kept here:
- "Carbon dioxide (CO2)" and "Carbon dioxide (CO2) excluding biomass" are two series. They are
  never added together and one never stands in for the other.
- A year that was not reported is absent and a gas that was never reported is null. A reported
  zero stays a zero.
- Values are the register's, in tonnes. A figure far out of line with the site's other years is
  marked in ``unusual`` and is not changed.
"""

from __future__ import annotations

import argparse
import json
from collections import Counter, defaultdict
from collections.abc import Callable, Collection, Mapping
from pathlib import Path
from statistics import median
from types import MappingProxyType
from typing import Any

import duckdb
import numpy as np
import yaml

from orbyt.core import contracts as c
from orbyt.core.geo import haversine_km
from orbyt.modules.pollution_hunter.config import load_config
from orbyt.sources import eea

CO2 = "Carbon dioxide (CO2)"
CO2_EXCL = "Carbon dioxide (CO2) excluding biomass"
GASES = {eea.NOX: "nox", CO2: "co2", CO2_EXCL: "co2_excl_biomass"}

SOURCE_URL = (
    "https://www.eea.europa.eu/en/datahub/datahubitem-view/9405f714-8015-4b5b-a63c-280b82861b3d"
)
LICENCE = "Reuse with attribution to the European Environment Agency"
CONFIG = Path(__file__).with_name("config.yaml")
OUT_DIR = eea.REPO_ROOT / "web" / "public" / "data" / "v1" / "register"

Series = list[list[float]]


def load_register_config(path: Path = CONFIG) -> dict[str, Any]:
    return yaml.safe_load(path.read_text(encoding="utf-8"))


def site_id(register_id: str) -> str:
    """The hash part of the subject id, so both use one function."""
    return eea.subject_id(register_id).removeprefix("ph-eu-")


def read_sites(csv_path: Path, con: duckdb.DuckDBPyConnection) -> dict[str, dict[str, Any]]:
    """Every facility with its three series and its names, keyed by register id."""
    path = str(csv_path).replace("\\", "/").replace("'", "''")
    rows = con.execute(
        f"""
        select FacilityInspireId, cast(reportingYear as integer) as year, Pollutant,
               try_cast(Releases as double) / 1000.0, trim(facilityName), trim(city),
               countryName, EPRTR_SectorName, try_cast(Latitude as double),
               try_cast(Longitude as double)
        from read_csv('{path}', all_varchar=true, sample_size=-1)
        where TargetRelease = 'AIR' and Pollutant in (select unnest(?))
        order by FacilityInspireId, year, Pollutant
        """,
        [list(GASES)],
    ).fetchall()
    sites: dict[str, dict[str, Any]] = {}
    for rid, year, gas, tonnes, name, city, country, sector, lat, lon in rows:
        site = sites.setdefault(
            rid,
            {
                "names": [],
                "sector": None,
                "lat": None,
                "lon": None,
                **{key: [] for key in GASES.values()},
            },
        )
        # Rows come oldest first, so the latest year's name, city and sector are the ones kept.
        site.update(name=name, city=city or None, country=country)
        site["sector"] = sector or site["sector"]
        if name in site["names"]:
            site["names"].remove(name)
        site["names"].insert(0, name)
        if lat is not None and lon is not None:
            site.update(lat=round(lat, 5), lon=round(lon, 5))
        if tonnes is not None:
            site[GASES[gas]].append([year, round(tonnes, 3)])
    return sites


def recent(site: dict[str, Any], min_year: int) -> bool:
    return any(site[key] and site[key][-1][0] >= min_year for key in GASES.values())


def unusual_years(
    series: Series, short_limit: float, cfg: dict[str, Any], min_year: int
) -> list[int]:
    """Years since ``min_year`` whose value stands out: far above or far below the site's other
    years, or, with too few of those to judge by, above ``short_limit``, the top of its sector.
    A reported zero is a statement of its own and is never marked as too low."""
    out = []
    for i, (year, value) in enumerate(series):
        if year < min_year:
            continue
        others = [v for j, (_, v) in enumerate(series) if j != i]
        if len(others) >= cfg["min_other_years"]:
            middle = median(others)
            high = value > cfg["jump_factor"] * middle
            low = 0 < value * cfg["drop_factor"] < middle
            if middle > 0 and (high or low):
                out.append(int(year))
        elif value > short_limit:
            out.append(int(year))
    return out


def tested_members(findings: dict[str, Any], detail_dir: Path) -> dict[str, tuple[str, str]]:
    """Register facilities inside a footprint that was tested, as (subject id, subject name)."""
    out: dict[str, tuple[str, str]] = {}
    for f in findings["findings"]:
        subject = f["subject"]
        if subject["register"] != "EEA" or not f.get("verdict"):
            continue
        path = detail_dir / f"{f['id']}.json"
        comparison = json.loads(path.read_text(encoding="utf-8")).get("comparison") or {}
        for period in comparison.get("periods", []):
            if str(period["year"]) != f["period"]["label"]:
                continue
            for member in period["members"]:
                if member["register_id"] != subject["register_id"]:
                    name = subject.get("display_name") or subject["name"]
                    out[member["register_id"]] = (subject["id"], name)
    return out


class Surroundings:
    """The NOx reported around a site in one year, from every facility with coordinates."""

    def __init__(self, sites: dict[str, dict[str, Any]], ccfg: dict[str, Any]):
        self.ccfg = ccfg
        rows: dict[int, list[tuple[str, str, float, float, float]]] = defaultdict(list)
        for rid, s in sites.items():
            if s["lat"] is None:
                continue
            for year, tonnes in s["nox"]:
                rows[year].append((rid, s["name"], s["lat"], s["lon"], tonnes))
        self.rows = rows
        self.arrays = {
            y: tuple(np.array([r[k] for r in rs], dtype=float) for k in (2, 3, 4))
            for y, rs in rows.items()
        }

    def around(self, rid: str, site: dict[str, Any]) -> c.RegisterSurroundings:
        year, own = site["nox"][-1]
        rows = self.rows[year]
        lat, lon, tonnes = self.arrays[year]
        km = haversine_km(site["lat"], site["lon"], lat, lon)
        inside = km <= self.ccfg["footprint_km"]
        ring = (km > self.ccfg["source_min_km"]) & (km <= self.ccfg["source_max_km"])
        neighbour = None
        if ring.any():
            i = int(np.argmax(np.where(ring, tonnes, -1.0)))
            if tonnes[i] > self.ccfg["source_frac"] * tonnes[inside].sum():
                neighbour = c.ClusterNeighbour(
                    name=rows[i][1],
                    reported_t=round(float(tonnes[i]), 1),
                    distance_km=round(float(km[i]), 1),
                )
        return c.RegisterSurroundings(
            year=int(year),
            footprint_km=self.ccfg["footprint_km"],
            footprint_t=round(float(tonnes[inside].sum()), 1),
            min_reliable_t=self.ccfg["reliable_min_t"],
            n_others=int(inside.sum()) - 1,
            others_t=round(max(float(tonnes[inside].sum()) - own, 0.0), 1),
            neighbour=neighbour,
        )


def no_check_reason(
    site: dict[str, Any],
    around: c.RegisterSurroundings | None,
    part_of: tuple[str, str] | None,
    ccfg: dict[str, Any],
    min_year: int,
) -> c.NoCheckReason:
    """Why this site has no satellite estimate of its own. Read only when no finding has one.

    The limits are the ones the estimates use (pollution_hunter/config.yaml, ``candidates``). The
    city and NO2 map checks need data this export does not read, so a site that gets as far as
    ``not_tested`` may still fail them.
    """
    if part_of:
        return c.NoCheckReason.part_of_tested
    if not site["nox"] or site["nox"][-1][0] < min_year:
        return c.NoCheckReason.no_recent_nox
    if around is None:
        return c.NoCheckReason.no_location
    if around.footprint_t < ccfg["reliable_min_t"]:
        return c.NoCheckReason.too_small
    if around.neighbour or around.others_t > ccfg["source_frac"] * site["nox"][-1][1]:
        return c.NoCheckReason.near_others
    return c.NoCheckReason.not_tested


def build(
    csv_path: Path,
    findings: dict[str, Any],
    detail_dir: Path,
    con: duckdb.DuckDBPyConnection | None = None,
) -> tuple[c.RegisterIndex, dict[str, dict[str, c.RegisterDetail]]]:
    return assemble(
        read_sites(csv_path, con or duckdb.connect()),
        source=eea.SOURCE,
        source_url=SOURCE_URL,
        licence=LICENCE,
        subjects={f["subject"]["id"] for f in findings["findings"]},
        members=tested_members(findings, detail_dir),
    )


def assemble(
    everyone: dict[str, dict[str, Any]],
    *,
    source: str,
    source_url: str,
    licence: str,
    subjects: Collection[str] = (),
    members: Mapping[str, tuple[str, str]] = MappingProxyType({}),
    id_key: Callable[[str], str] = str,
) -> tuple[c.RegisterIndex, dict[str, dict[str, c.RegisterDetail]]]:
    """The lookup of one register, from the sites as ``read_sites`` gives them.

    Never pass sites of two registers in one call: each has its own index, source and licence.
    ``id_key`` gives the text that is hashed into the site id.
    """
    cfg = load_register_config()
    ccfg = load_config()["candidates"]
    min_year = cfg["min_year"]
    listed = {rid: s for rid, s in everyone.items() if recent(s, min_year)}
    display = eea.load_display_names()
    surroundings = Surroundings(everyone, ccfg)
    values: dict[tuple[str, str | None], list[float]] = defaultdict(list)
    for s in listed.values():
        for key in GASES.values():
            values[key, s["sector"]] += [v for y, v in s[key] if y >= min_year]
    quantile = cfg["unusual"]["short_series_quantile"]
    short_limits = {k: float(np.quantile(v, quantile)) for k, v in values.items() if v}

    rows, shards = [], defaultdict(dict)
    other_names: dict[str, list[str]] = {}
    stands_out: dict[str, list[str]] = {}
    for rid, s in listed.items():
        sid = site_id(id_key(rid))
        shard = shards[sid[:2]]
        if sid in shard:
            raise ValueError(f"two register ids share the site id {sid}")
        name = display.get(rid, s["name"])
        nox, co2 = (s[key][-1] if s[key] else None for key in ("nox", "co2"))
        subject = eea.subject_id(id_key(rid))
        part_of = members.get(rid)
        has_nox = bool(s["nox"]) and s["nox"][-1][0] >= min_year
        around = surroundings.around(rid, s) if has_nox and s["lat"] is not None else None
        unusual = {
            key: years
            for key in GASES.values()
            if (limit := short_limits.get((key, s["sector"]))) is not None
            and (years := unusual_years(s[key], limit, cfg["unusual"], min_year))
        }
        others = [n for n in s["names"] if n != name]
        if others:
            other_names[sid] = others
        country = eea.COUNTRY_ISO2.get(s["country"], s["country"])
        ph_id = subject if subject in subjects else None
        flagged = [g for g in ("nox", "co2") if s[g] and s[g][-1][0] in unusual.get(g, [])]
        if flagged:
            stands_out[sid] = flagged
        shard[sid] = c.RegisterDetail(
            name=name,
            city=s["city"],
            country=country,
            sector=s["sector"],
            lat=s["lat"],
            lon=s["lon"],
            ph_id=ph_id,
            register_id=rid,
            register_name=s["name"],
            names=others,
            nox=s["nox"],
            co2=s["co2"],
            co2_excl_biomass=s["co2_excl_biomass"],
            unusual=unusual or None,
            no_check=no_check_reason(s, around, part_of, ccfg, min_year),
            surroundings=around,
            part_of=c.RegisterPartOf(ph_id=part_of[0], name=part_of[1]) if part_of else None,
        )
        place = (s["city"], country, s["sector"], s["lat"], s["lon"])
        rows.append((sid, name, *place, *(nox or (None, None)), *(co2 or (None, None)), ph_id))
    twins = Counter((r[1], r[2]) for r in rows)
    register_ids = {sid: d.register_id for shard in shards.values() for sid, d in shard.items()}
    same_name = {r[0]: register_ids[r[0]] for r in rows if twins[r[1], r[2]] > 1}
    rows.sort(key=lambda r: (r[1].casefold(), r[0]))  # by name: this list ranks nobody
    index = c.RegisterIndex(
        source=source,
        source_url=source_url,
        licence=licence,
        latest_year=max(y for s in listed.values() for key in GASES.values() for y, _ in s[key]),
        columns=list(c.REGISTER_COLUMNS),
        rows=rows,
        other_names=dict(sorted(other_names.items())),
        unusual=dict(sorted(stands_out.items())),
        same_name=dict(sorted(same_name.items())),
    )
    return index, {k: dict(sorted(v.items())) for k, v in sorted(shards.items())}


def _write(path: Path, data: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    text = json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n"
    path.write_text(text, encoding="utf-8", newline="\n")


def compact(value: float) -> float | int:
    """Whole numbers without the trailing .0, which is most of them."""
    return int(value) if float(value).is_integer() else value


def write(
    index: c.RegisterIndex,
    shards: dict[str, dict[str, c.RegisterDetail]],
    out_dir: Path = OUT_DIR,
) -> None:
    payload = index.model_dump(mode="json")
    # Tonnes only: ids, names and coordinates stay as they are.
    at = [c.REGISTER_COLUMNS.index(k) for k in ("nox_t", "co2_t")]
    for row in payload["rows"]:
        for i in at:
            row[i] = None if row[i] is None else compact(row[i])
    _write(out_dir / "index.json", payload)
    sites = out_dir / "sites"
    wanted = {f"{k}.json" for k in shards}
    for stale in sites.glob("*.json"):
        if stale.name not in wanted:
            stale.unlink()
    for key, details in shards.items():
        dumped = {}
        for sid, detail in details.items():
            d = detail.model_dump(mode="json", exclude_none=True)
            for gas in GASES.values():
                d[gas] = [[y, compact(t)] for y, t in d[gas]]
            dumped[sid] = d
        _write(sites / f"{key}.json", dumped)


def main() -> None:
    parser = argparse.ArgumentParser(description="Export the register lookup")
    parser.add_argument("--csv", type=Path, help="use this file and do not download")
    parser.add_argument("--out", type=Path, default=OUT_DIR)
    args = parser.parse_args()
    findings_path = eea.DEFAULT_FINDINGS
    findings = json.loads(findings_path.read_text(encoding="utf-8"))
    index, shards = build(args.csv or eea.download(), findings, findings_path.parent / "finding")
    write(index, shards, args.out)
    reasons = defaultdict(int)
    for shard in shards.values():
        for d in shard.values():
            reasons[d.no_check.value] += 1
    print(f"{len(index.rows)} sites in {len(shards)} files. No satellite check: {dict(reasons)}")


if __name__ == "__main__":
    main()
