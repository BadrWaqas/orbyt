"""UK Pollutant Release and Transfer Register (UK PRTR) loader: reported releases to air.

Defra publishes one file per reporting year. This reads the XML and not the CSV, for two reasons
seen in the publisher's own previews (docs/uk-norway.md): the 2022 and 2023 CSVs have room for one
pollutant per facility, so the others are lost, and the 2024 CSV has different columns.

    uv run orbyt register uk     # fetch, build and write the UK lookup

What the loader relies on:
- The E-PRTR reporting layout: ``FacilityReport`` elements that hold ``PollutantRelease`` elements
  with ``MediumCode``, ``PollutantCode`` and ``TotalQuantity``. Source: the E-PRTR XML user manual,
  https://www.eionet.europa.eu/schemas/eprtr/EPRTRUserManual.pdf. The columns of the UK CSVs carry
  the same names. The UK XML files themselves had not been opened when this was written, so
  anything that does not fit stops the run with a message. Nothing is guessed.
- Quantities are kilograms ("KGM") per year.
- "CO2" is total carbon dioxide and "CO2 EXCL BIOMASS" is a second, optional figure. They stay two
  series, as in the EEA register.

This register is separate from the EEA one. Its rows never go into the EEA tables.
"""

from __future__ import annotations

import re
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET
from collections.abc import Iterable, Iterator
from pathlib import Path
from typing import Any

from orbyt.sources import eea

SOURCE = "UK Pollutant Release and Transfer Register (Defra), July 2026 release"
SOURCE_URL = (
    "https://www.gov.uk/government/publications/"
    "download-industrial-emissions-and-waste-transfer-uk-prtr-data"
)
LICENCE = (
    "Open Government Licence v3.0. Contains public sector information, Crown copyright (Defra)"
)

# The media id changes whenever Defra replaces a file. All of these were read from SOURCE_URL in
# December 2026. After a new release, copy the new "XML" links from that page and update SOURCE.
MEDIA_URL = "https://assets.publishing.service.gov.uk/media/{media}/uk_prtr_dataset_{year}.xml"
MEDIA_IDS = {
    2007: "6a3d06544c7605ab56723a53",
    2008: "6a3d06774c7605ab56723a55",
    2009: "6a3d068ed52550a19950f469",
    2010: "6a3d06a54c7605ab56723a56",
    2011: "6a3d06c430b491f55b3c49a6",
    2012: "6a3d0833da47783d87723a7a",
    2013: "6a3d0848eaee00074150f4c8",
    2014: "6a3d059430b491f55b3c499f",
    2015: "6a3d088bda47783d87723a7b",
    2016: "6a3d08a233bc5beefd3c49f8",
    2017: "6a3d08ba30b491f55b3c49b2",
    2018: "6a3d08daeaee00074150f4c9",
    2019: "6a3d08ed4c7605ab56723a60",
    2020: "6a3d09034c7605ab56723a61",
    2021: "6a3d09224c7605ab56723a62",
    2022: "6a3d093feaee00074150f4cb",
    2023: "6a3d095530b491f55b3c49b4",
    2024: "6a3d096c4c7605ab56723a63",
}

RAW_DIR = eea.REPO_ROOT / "data" / "raw" / "uk_prtr"

# Codes with the spaces taken out: the UK writes "CO2 EXCL BIOMASS", the EIONET code list
# "CO2EXCLBIOMASS" (dd.eionet.europa.eu/vocabulary/EPRTRandLCP/EPRTRPollutantCodeValue).
GASES = {"NOX": "nox", "CO2": "co2", "CO2EXCLBIOMASS": "co2_excl_biomass"}

# The first digit of an Annex I activity code ("1.(c)") is its sector. The names are the EEA
# table's, which uses the same annex, so a sector means the same in both registers.
SECTORS = {
    "1": "Energy sector",
    "2": "Production and processing of metals",
    "3": "Mineral industry",
    "4": "Chemical industry",
    "5": "Waste and wastewater management",
    "6": "Paper and wood production and processing",
    "7": "Intensive livestock production and aquaculture",
    "8": "Animal and vegetable products from the food and beverage sector",
    "9": "Other activities",
}

# How the UK files write an empty field.
BLANK = {"", "--", "not set", "none specified"}
NAME_WITHHELD = "Name withheld by the register"
# WGS84 and ETRS89, which differ by less than a metre here.
DEGREE_SYSTEMS = {"4326", "4258"}
# The UK and its offshore installations. A position outside is a slip, so it is left out.
LAT_RANGE = (48.5, 63.5)
LON_RANGE = (-13.0, 4.0)


class LayoutError(ValueError):
    """The file is not what this loader was written for."""


def url(year: int) -> str:
    return MEDIA_URL.format(media=MEDIA_IDS[year], year=year)


def raw_path(year: int, raw_dir: Path = RAW_DIR) -> Path:
    return raw_dir / f"uk_prtr_dataset_{year}.xml"


def download(years: Iterable[int], raw_dir: Path = RAW_DIR, force: bool = False) -> dict[int, Path]:
    """Fetch the yearly XML files (about 15 MB each). A file already there is not fetched again."""
    raw_dir.mkdir(parents=True, exist_ok=True)
    paths = {}
    for year in years:
        path = raw_path(year, raw_dir)
        if force or not path.exists():
            tmp = path.with_suffix(".part")
            try:
                with urllib.request.urlopen(url(year), timeout=120) as resp, tmp.open("wb") as fh:
                    while chunk := resp.read(1 << 20):
                        fh.write(chunk)
            except urllib.error.HTTPError as err:
                raise RuntimeError(
                    f"{url(year)} answered {err.code}. Defra may have replaced the file: copy the "
                    f"new XML link for {year} from {SOURCE_URL} into MEDIA_IDS."
                ) from err
            tmp.replace(path)
        paths[year] = path
    return paths


def _local(tag: str) -> str:
    return tag.rsplit("}", 1)[-1]


def _child(node: ET.Element | None, name: str) -> ET.Element | None:
    if node is None:
        return None
    return next((c for c in node if _local(c.tag) == name), None)


def _text(node: ET.Element | None, *path: str) -> str | None:
    """The trimmed text at a path of child names, or None when absent or a blank marker."""
    for name in path:
        node = _child(node, name)
    text = " ".join((node.text or "").split()) if node is not None else ""
    return None if text.casefold() in BLANK else text


def _number(text: str, where: str) -> float:
    try:
        value = float(text)
    except ValueError:
        value = -1.0
    if not 0 <= value < float("inf"):
        raise LayoutError(f"{where}: {text!r} is not a quantity")
    return value


def _releases(facility: ET.Element, where: str) -> dict[str, float]:
    """Tonnes to air by gas. A quantity the register withholds is absent, not zero."""
    out: dict[str, float] = {}
    for release in facility:
        if _local(release.tag) != "PollutantRelease" or _text(release, "MediumCode") != "AIR":
            continue
        code = (_text(release, "PollutantCode") or "").upper()
        gas = GASES.get(code.replace(" ", ""))
        if gas is None:
            if "CO2" in code or "NOX" in code or "CARBON DIOXIDE" in code or "NITROGEN OX" in code:
                raise LayoutError(f"{where}: unknown pollutant code {code!r}")
            continue
        quantity = _child(release, "TotalQuantity")
        text = _text(release, "TotalQuantity")
        if text is None:
            continue
        unit = quantity.get("unitCode")
        if unit not in (None, "KGM"):
            raise LayoutError(f"{where}: {code} is in {unit}, not in KGM (kilograms)")
        if gas in out:
            raise LayoutError(f"{where}: {code} to air is listed twice")
        out[gas] = round(_number(text, f"{where} {code}") / 1000.0, 3)
    return out


def _position(facility: ET.Element) -> tuple[float | None, float | None]:
    place = _child(facility, "GeographicalCoordinate")
    try:
        lat = float(_text(place, "LatitudeMeasure") or "")
        lon = float(_text(place, "LongitudeMeasure") or "")
    except ValueError:
        return None, None
    if LAT_RANGE[0] <= lat <= LAT_RANGE[1] and LON_RANGE[0] <= lon <= LON_RANGE[1]:
        return round(lat, 5), round(lon, 5)
    return None, None


def _sector(facility: ET.Element) -> str | None:
    """The sector of the main activity, the one the facility ranks first."""
    ranked = []
    for activity in facility:
        code = _text(activity, "AnnexIActivityCode") if _local(activity.tag) == "Activity" else None
        if code:
            rank = _text(activity, "RankingNumeric") or ""
            ranked.append((int(rank) if rank.isdigit() else 99, code))
    if not ranked:
        return None
    number = re.match(r"\d+", min(ranked)[1])
    return SECTORS.get(number.group()) if number else None


def _facility(node: ET.Element, year: int) -> dict[str, Any]:
    rid = _text(node, "NationalID")
    if rid is None:
        raise LayoutError(f"{year}: a FacilityReport without a NationalID")
    where = f"{year} {rid}"
    lat, lon = _position(node)
    return {
        "id": rid,
        "previous_id": _text(node, "PreviousNationalID", "NationalID"),
        "name": _text(node, "FacilityName") or NAME_WITHHELD,
        "city": _text(node, "Address", "CityName"),
        "sector": _sector(node),
        "lat": lat,
        "lon": lon,
        "releases": _releases(node, where),
    }


def read_year(path: Path, year: int) -> Iterator[dict[str, Any]]:
    """Every facility report of one yearly file."""
    found = 0
    for _, node in ET.iterparse(path, events=("end",)):
        name = _local(node.tag)
        if name == "FacilityReport":
            found += 1
            yield _facility(node, year)
            node.clear()
        elif name == "PollutantReleaseAndTransferReport":
            stated = _text(node, "ReportingYear")
            if stated not in (None, str(year)):
                raise LayoutError(f"{path.name} says it covers {stated}, not {year}")
            system = _text(node, "CoordinateSystemID")
            if system and not DEGREE_SYSTEMS & set(re.findall(r"\d+", system)):
                raise LayoutError(f"{path.name}: unknown coordinate system {system!r}")
    if not found:
        raise LayoutError(f"{path.name} has no FacilityReport element. The layout has changed.")


def _current_ids(years: dict[int, dict[str, dict[str, Any]]]) -> dict[str, str]:
    """Old id to the latest one, for facilities whose id changed.

    A year's report may name the id the facility had before. The two are joined only when no
    other facility claims that old id and the two never reported in the same year, so facilities
    that were split or merged stay apart.
    """
    active: dict[str, set[int]] = {}
    claims: dict[str, set[str]] = {}
    for year, reports in years.items():
        for rid, f in reports.items():
            active.setdefault(rid, set()).add(year)
            if f["previous_id"] not in (None, rid):
                claims.setdefault(f["previous_id"], set()).add(rid)
    current: dict[str, str] = {}
    # Newest first, so a chain of changes ends at the latest id.
    for old in sorted(claims.keys() & active.keys(), key=lambda i: (-max(active[i]), i)):
        if len(claims[old]) > 1:
            continue
        (claimed_by,) = claims[old]
        latest = current.get(claimed_by, claimed_by)
        if max(active[old]) < min(active[latest]):
            current[old] = latest
            active[latest] |= active[old]
    return current


def read_sites(paths: dict[int, Path]) -> dict[str, dict[str, Any]]:
    """Every facility with its three series, in the shape the register export works on.

    The same shape as ``modules/register/export.read_sites`` gives for the EEA table, keyed by
    the UK register's own latest id.
    """
    years: dict[int, dict[str, dict[str, Any]]] = {}
    for year, path in paths.items():
        reports: dict[str, dict[str, Any]] = {}
        for facility in read_year(path, year):
            if facility["id"] in reports:
                raise LayoutError(f"{year} {facility['id']}: two reports for one facility")
            reports[facility["id"]] = facility
        if not any("nox" in f["releases"] for f in reports.values()):
            raise LayoutError(f"{path.name} has no NOx release to air. The layout has changed.")
        years[year] = reports
    current = _current_ids(years)
    sites: dict[str, dict[str, Any]] = {}
    for year in sorted(years):
        for rid, f in years[year].items():
            if not f["releases"]:
                continue
            site = sites.setdefault(
                current.get(rid, rid),
                {"names": [], "sector": None, "lat": None, "lon": None}
                | {gas: [] for gas in GASES.values()},
            )
            # Oldest first, so the latest year's name, city and sector are the ones kept.
            site.update(name=f["name"], city=f["city"], country="United Kingdom")
            site["sector"] = f["sector"] or site["sector"]
            if f["name"] in site["names"]:
                site["names"].remove(f["name"])
            site["names"].insert(0, f["name"])
            if f["lat"] is not None:
                site.update(lat=f["lat"], lon=f["lon"])
            for gas, tonnes in f["releases"].items():
                site[gas].append([year, tonnes])
    return sites
