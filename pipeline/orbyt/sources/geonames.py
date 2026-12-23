"""Towns of the register's countries, from GeoNames, for the search on the /near page.

The site has no server and calls no geocoder, so the page searches a list of towns that it
downloads. This module builds that list from two packages that carry GeoNames data (CC BY 4.0,
https://www.geonames.org/export/):

- ``geonamescache`` (PyPI): ``cities1000.json``, every populated place above 1,000 people and the
  seats of small municipalities, with coordinates, population and other names.
- ``cities.json`` (npm): the names of the regions and counties, which tell two towns with the same
  name apart.

    mkdir -p data/raw/geonames && cd data/raw/geonames
    pip download geonamescache==3.0.2 --no-deps
    npm pack cities.json@1.1.67
    cd ../../../pipeline && uv run python -m orbyt.sources.geonames

It writes ``towns.json`` (5,000 people and more, with other names for the larger ones) and
``villages.json`` (the rest), which the page loads only when they are needed. The shape is
columnar and described in docs/near-me.md. Coordinates are rounded to 0.001 degrees, about 100 m.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import math
import re
import tarfile
import unicodedata
import zipfile
from collections import defaultdict
from pathlib import Path

from orbyt.sources.eea import COUNTRY_ISO2, REPO_ROOT

RAW_DIR = REPO_ROOT / "data" / "raw" / "geonames"
OUT_DIR = REPO_ROOT / "web" / "public" / "data" / "v1" / "places"
CITIES_WHEEL = "geonamescache-3.0.2-py3-none-any.whl"
REGIONS_TARBALL = "cities.json-1.1.67.tgz"
SHA256 = {
    CITIES_WHEEL: "b830e8942f2d58c7e68782dcf4dff2ffe8c4104a35ee881ed1ad4023cefcdba4",
    REGIONS_TARBALL: "212a63794a465757634675b023363f772d2b2321eb397ba9b93ad8fa2bbdcb5d",
}

SOURCE = "GeoNames (geonamescache 3.0.2 and cities.json 1.1.67)"
SOURCE_URL = "https://www.geonames.org/"
LICENCE = "CC BY 4.0"

TOWN_MIN_POPULATION = 5_000
ALIAS_MIN_POPULATION = 20_000
SAME_PLACE_KM = 3.0  # the same name in the same region this close is one place listed twice
COUNTY_COUNTRIES = {"GB", "IE"}  # "Newport, England" says too little, so the county is used
ALIAS_MAX_LENGTH = 28

# Letters that Unicode does not decompose. The page's own folding (web/src/near/search.ts) uses
# the same table.
FOLD = str.maketrans({"ł": "l", "ø": "o", "ß": "ss", "đ": "d", "æ": "ae", "œ": "oe", "ð": "d",
                      "þ": "th", "ħ": "h", "ı": "i", "ς": "σ"})  # fmt: skip
LATIN = re.compile(r"[A-Za-z\u00c0-\u024f\u1e00-\u1eff .\-]+")
LOCAL_SCRIPT = {
    "GR": re.compile(r"[\u0370-\u03ff\u1f00-\u1fff .\-]+"),
    "CY": re.compile(r"[\u0370-\u03ff\u1f00-\u1fff .\-]+"),
    "BG": re.compile(r"[\u0400-\u04ff .\-]+"),
    "RS": re.compile(r"[\u0400-\u04ff .\-]+"),
}
COUNCIL = re.compile(r"^(City and )?(County |Royal |Metropolitan )?Borough of |^City of |"
                     r"( City and)?( County)? Council$")  # fmt: skip


def fold(text: str) -> str:
    """Lower case, no accents, single spaces, and one spelling for umlauts and the Nordic aa."""
    text = unicodedata.normalize("NFKD", text.lower().translate(FOLD))
    text = "".join(c for c in text if not unicodedata.combining(c)).translate(FOLD)
    text = re.sub(r"[\W_]+", " ", text).strip()
    return re.sub("aa", "a", re.sub("([aou])e", r"\1", text))


def distance_km(a: dict, b: dict) -> float:
    mean_lat = math.radians((a["lat"] + b["lat"]) / 2)
    return 111.2 * math.hypot(a["lat"] - b["lat"], (a["lon"] - b["lon"]) * math.cos(mean_lat))


def aliases_of(city: dict) -> list[str]:
    """Other names a visitor might type: Latin letters, and Greek or Cyrillic where it is local."""
    seen = {fold(city["name"])}
    kept = []
    for name in city["alternatenames"]:
        local = LOCAL_SCRIPT.get(city["countrycode"])
        if not (LATIN.fullmatch(name) or (local and local.fullmatch(name))):
            continue
        airport_code = len(name) == 3 and name.isupper()
        if airport_code or len(name) > ALIAS_MAX_LENGTH or not name[0].isupper():
            continue
        folded = fold(name)
        if len(folded) > 1 and folded not in seen:
            seen.add(folded)
            kept.append(name)
    return kept


def build_places(
    cities: list[dict], counties: list[dict], region_names: dict[str, str], countries: set[str]
) -> list[dict]:
    """One record per place, the largest first, with a region that tells same names apart."""
    county_code = {
        (c["country"], c["name"], round(float(c["lat"]), 3), round(float(c["lng"]), 3)): c["admin2"]
        for c in counties
        if c["country"] in countries
    }
    places = []
    for c in cities:
        country = c["countrycode"]
        if country not in countries:
            continue
        key = (country, c["name"], round(c["latitude"], 3), round(c["longitude"], 3))
        region = region_names.get(f"{country}.{c['admin1code']}", "")
        county = region_names.get(f"{country}.{c['admin1code']}.{county_code.get(key, '')}", "")
        county = COUNCIL.sub("", county)
        # "Newport, Newport" says nothing, "Newport, Wales" does.
        use_county = country in COUNTY_COUNTRIES and county and fold(county) != fold(c["name"])
        places.append(
            {
                "id": c["geonameid"],
                "name": c["name"].strip(),
                "country": country,
                "region": county if use_county else region,
                "county": county,
                "lat": c["latitude"],
                "lon": c["longitude"],
                "population": c["population"],
                "aliases": aliases_of(c) if c["population"] >= ALIAS_MIN_POPULATION else [],
                "needs_id": False,
            }
        )
    places.sort(key=lambda p: (-p["population"], p["id"]))

    def groups() -> list[list[dict]]:
        by_key = defaultdict(list)
        for p in places:
            by_key[(p["country"], fold(p["region"]), fold(p["name"]))].append(p)
        return [g for g in by_key.values() if len(g) > 1]

    dropped = set()
    for group in groups():
        kept: list[dict] = []
        for p in group:
            if any(distance_km(p, k) <= SAME_PLACE_KM for k in kept):
                dropped.add(p["id"])
            else:
                kept.append(p)
    places = [p for p in places if p["id"] not in dropped]
    for group in groups():
        labels = {p["county"] for p in group}
        if "" not in labels and len(labels) == len(group) and group[0]["region"] not in labels:
            for p in group:
                p["region"] = f"{p['county']}, {p['region']}"
    for group in groups():
        for p in group:
            p["needs_id"] = True
    return places


def rank(population: int) -> int:
    """Population as one digit of size and one of value: 1,024,621 is 61, below 100 is 0.

    Enough to put the larger of two matches first. No population is shown on the site.
    """
    if population < 100:
        return 0
    power = int(math.log10(population))
    return power * 10 + int(population / 10**power)


def pack(places: list[dict]) -> dict:
    """The columnar file. Places are grouped by country and region, so those are stored once."""
    places = sorted(places, key=lambda p: (p["country"], p["region"], p["name"], p["id"]))
    regions: list[list] = []
    for p in places:
        if regions and regions[-1][:2] == [p["country"], p["region"]]:
            regions[-1][2] += 1
        else:
            regions.append([p["country"], p["region"], 1])
    return {
        "source": SOURCE,
        "source_url": SOURCE_URL,
        "licence": LICENCE,
        "regions": regions,
        "names": "\n".join(p["name"] for p in places),
        "lat": [round(p["lat"] * 1000) for p in places],
        "lon": [round(p["lon"] * 1000) for p in places],
        "rank": [rank(p["population"]) for p in places],
        "aliases": [[i, "|".join(p["aliases"])] for i, p in enumerate(places) if p["aliases"]],
        "ids": [[i, p["id"]] for i, p in enumerate(places) if p["needs_id"]],
    }


def _checked(path: Path) -> Path:
    if not path.exists():
        raise SystemExit(f"{path} is missing. See the top of {__file__} for how to fetch it")
    digest = hashlib.sha256(path.read_bytes()).hexdigest()
    if digest != SHA256[path.name]:
        raise SystemExit(f"{path.name} is not the expected file (sha256 {digest})")
    return path


def read_raw(raw_dir: Path) -> tuple[list[dict], list[dict], dict[str, str]]:
    with zipfile.ZipFile(_checked(raw_dir / CITIES_WHEEL)) as wheel:
        cities = list(json.loads(wheel.read("geonamescache/data/cities1000.json")).values())
    with tarfile.open(_checked(raw_dir / REGIONS_TARBALL)) as tar:

        def member(name: str) -> list[dict]:
            return json.loads(tar.extractfile(f"package/{name}").read())

        names = {r["code"]: r["name"] for part in ("admin1.json", "admin2.json")
                 for r in member(part)}  # fmt: skip
        return cities, member("cities.json"), names


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--raw", type=Path, default=RAW_DIR)
    parser.add_argument("--out", type=Path, default=OUT_DIR)
    args = parser.parse_args()
    places = build_places(*read_raw(args.raw), set(COUNTRY_ISO2.values()))
    args.out.mkdir(parents=True, exist_ok=True)
    towns = [p for p in places if p["population"] >= TOWN_MIN_POPULATION]
    villages = [p for p in places if p["population"] < TOWN_MIN_POPULATION]
    for name, part in (("towns", towns), ("villages", villages)):
        path = args.out / f"{name}.json"
        text = json.dumps(pack(part), ensure_ascii=False, separators=(",", ":"))
        path.write_text(text + "\n", encoding="utf-8")
        print(f"{path}: {len(part)} places, {path.stat().st_size:,} bytes")


if __name__ == "__main__":
    main()
