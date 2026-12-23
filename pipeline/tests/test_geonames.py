"""Tests for the towns file of the /near page. The records below are made up for the tests."""

from __future__ import annotations

import pytest

from orbyt.sources import geonames

REGIONS = {
    "DE.02": "Bavaria",
    "DE.02.A": "Upper Bavaria",
    "DE.02.B": "Lower Bavaria",
    "GB.ENG": "England",
    "GB.ENG.X": "City and Borough of Wakefield",
}


def city(id_, name, lat, lon, *, country="DE", admin1="02", population=6000, others=()):
    return {
        "geonameid": id_, "name": name, "latitude": lat, "longitude": lon,
        "countrycode": country, "admin1code": admin1, "population": population,
        "alternatenames": list(others),
    }  # fmt: skip


def county(c, admin2):
    return {"country": c["countrycode"], "name": c["name"], "lat": str(c["latitude"]),
            "lng": str(c["longitude"]), "admin2": admin2}  # fmt: skip


def build(cities, counties=()):
    return geonames.build_places(cities, list(counties), REGIONS, {"DE", "GB"})


def test_fold_gives_one_spelling_to_accents_and_umlauts():
    assert geonames.fold("Köln") == geonames.fold("Koeln") == geonames.fold("KOLN") == "koln"
    assert geonames.fold("Århus") == geonames.fold("Aarhus")
    assert geonames.fold("Łódź") == "lodz"
    assert geonames.fold("Saint-Denis") == "saint denis"


def test_only_the_registers_countries_are_kept_and_the_largest_comes_first():
    places = build([city(1, "A", 48, 11), city(2, "B", 48, 12, population=9000),
                    city(3, "C", 40, -74, country="US")])  # fmt: skip
    assert [p["id"] for p in places] == [2, 1]


def test_a_place_listed_twice_is_kept_once():
    places = build([city(1, "Aying", 48.0, 11.0), city(2, "Aying", 48.01, 11.0, population=2000)])
    assert [(p["id"], p["needs_id"]) for p in places] == [(1, False)]


def test_same_names_in_one_region_are_told_apart_by_county():
    a, b = city(1, "Aying", 48.0, 11.0), city(2, "Aying", 49.0, 12.0)
    places = build([a, b], [county(a, "A"), county(b, "B")])
    assert {p["region"] for p in places} == {"Upper Bavaria, Bavaria", "Lower Bavaria, Bavaria"}
    assert not any(p["needs_id"] for p in places)


def test_same_names_with_no_county_carry_their_geonames_id():
    places = build([city(1, "Aying", 48.0, 11.0), city(2, "Aying", 49.0, 12.0)])
    assert all(p["needs_id"] for p in places)
    packed = geonames.pack(places)
    assert packed["ids"] == [[0, 1], [1, 2]]


def test_british_towns_show_their_county():
    c = city(1, "Ossett", 53.68, -1.58, country="GB", admin1="ENG")
    assert build([c], [county(c, "X")])[0]["region"] == "Wakefield"


def test_a_county_named_like_its_town_gives_way_to_the_nation():
    c = city(1, "Wakefield", 53.68, -1.5, country="GB", admin1="ENG")
    assert build([c], [county(c, "X")])[0]["region"] == "England"


def test_aliases_keep_names_people_type_and_drop_codes():
    others = ["Cologne", "Koeln", "CGN", "Kel'n", "Кёльн", "gu long", "Colonia"]
    big = city(1, "Köln", 50.9, 6.9, population=1_000_000, others=others)
    assert build([big])[0]["aliases"] == ["Cologne", "Colonia"]
    small = city(1, "Köln", 50.9, 6.9, population=6000, others=others)
    assert build([small])[0]["aliases"] == []


@pytest.mark.parametrize(
    ("population", "expected"), [(0, 0), (99, 0), (100, 21), (5_400, 35), (1_024_621, 61)]
)
def test_rank_orders_by_size(population, expected):
    assert geonames.rank(population) == expected


def test_pack_is_columnar_and_counts_match():
    packed = geonames.pack(build([city(1, "A", 48.123, 11.456), city(2, "B", 49, 12)]))
    assert packed["regions"] == [["DE", "Bavaria", 2]]
    assert packed["names"] == "A\nB"
    assert packed["lat"] == [48123, 49000]
    assert packed["lon"] == [11456, 12000]
    assert packed["licence"] == "CC BY 4.0"
