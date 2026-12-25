"""Tests for the UK register loader and its lookup (docs/uk-norway.md).

Every facility, place and quantity here is made up. No row comes from the UK register.
"""

from __future__ import annotations

import io
import json
import urllib.error

import pytest

from orbyt.core import publish
from orbyt.modules.register import export, export_uk
from orbyt.sources import uk_prtr

NS = "urn:eu:com:env:prtr:data:standard:2"


def release(code, kg, medium="AIR", unit=' unitCode="KGM"'):
    quantity = "" if kg is None else f"<r:TotalQuantity{unit}>{kg}</r:TotalQuantity>"
    return (
        f"<r:PollutantRelease><r:MediumCode>{medium}</r:MediumCode>"
        f"<r:PollutantCode>{code}</r:PollutantCode>{quantity}"
        "<r:AccidentalQuantity>0.00</r:AccidentalQuantity></r:PollutantRelease>"
    )


def facility(rid, *releases, name=None, previous=None, lat="54.5", lon="-2.5", annex="1.(c)"):
    before = f"<r:NationalID>{previous or rid}</r:NationalID><r:ReportingYear>1</r:ReportingYear>"
    return (
        f"<r:FacilityReport><r:NationalID>{rid}</r:NationalID>"
        f"<r:PreviousNationalID>{before}</r:PreviousNationalID>"
        f"<r:FacilityName>{name or f'Synthetic Works {rid}'}</r:FacilityName>"
        "<r:Address><r:CityName>Testville</r:CityName></r:Address>"
        f"<r:GeographicalCoordinate><r:LongitudeMeasure>{lon}</r:LongitudeMeasure>"
        f"<r:LatitudeMeasure>{lat}</r:LatitudeMeasure></r:GeographicalCoordinate>"
        "<r:Activity><r:RankingNumeric>2</r:RankingNumeric>"
        "<r:AnnexIActivityCode>5.(a)</r:AnnexIActivityCode></r:Activity>"
        "<r:Activity><r:RankingNumeric>1</r:RankingNumeric>"
        f"<r:AnnexIActivityCode>{annex}</r:AnnexIActivityCode></r:Activity>"
        f"{''.join(releases)}</r:FacilityReport>"
    )


def report(folder, year, *facilities, stated=None, system="EPSG:4326"):
    path = uk_prtr.raw_path(year, folder)
    path.write_text(
        f'<?xml version="1.0" encoding="UTF-8"?><r:PollutantReleaseAndTransferReport '
        f'xmlns:r="{NS}"><r:ReportingYear>{stated or year}</r:ReportingYear>'
        f"<r:CoordinateSystemID>{system}</r:CoordinateSystemID>"
        f"{''.join(facilities)}</r:PollutantReleaseAndTransferReport>",
        encoding="utf-8",
    )
    return path


NOX = release("NOX", 111000)


@pytest.fixture
def paths(tmp_path):
    """Three synthetic years: A has every gas, B only the second CO2 figure, C stopped early."""
    a = (NOX, release("CO2", 222000000), release("CO2 EXCL BIOMASS", 200000000))
    early = report(
        tmp_path,
        2021,
        facility("OLD-A", NOX, name="Synthetic Works, old name"),
        facility("C", NOX),
    )
    middle = report(
        tmp_path,
        2023,
        facility("A", release("NOX", 0), release("NOX", 5, medium="WATER"), previous="OLD-A"),
        facility("B", release("CO2 EXCL BIOMASS", 99000), annex="4.(b).(v)"),
        facility("X", NOX),
    )
    last = report(
        tmp_path,
        2024,
        facility("A", *a, release("SOX", 7), lat="54.123456"),
        facility("B", release("NOX", None), lat="0", lon="0"),
        facility("D", release("NOX", 5, unit=""), lat="--", lon="Not set"),
    )
    return {2021: early, 2023: middle, 2024: last}


def test_kilograms_to_air_become_tonnes_and_the_gases_stay_apart(paths):
    a = uk_prtr.read_sites(paths)["A"]
    assert a["nox"] == [[2021, 111], [2023, 0], [2024, 111]]  # a reported zero stays
    assert a["co2"] == [[2024, 222_000]]
    assert a["co2_excl_biomass"] == [[2024, 200_000]]
    assert (a["lat"], a["lon"], a["sector"]) == (54.12346, -2.5, "Energy sector")


def test_co2_excluding_biomass_never_stands_in_for_total_co2(paths):
    b = uk_prtr.read_sites(paths)["B"]
    assert b["co2"] == [] and b["co2_excl_biomass"] == [[2023, 99]]
    assert b["nox"] == []  # a withheld quantity is absent, not zero


def test_a_changed_id_keeps_one_series(paths):
    sites = uk_prtr.read_sites(paths)
    assert "OLD-A" not in sites
    assert sites["A"]["names"] == ["Synthetic Works A", "Synthetic Works, old name"]


def test_ids_of_split_or_merged_facilities_are_not_joined(tmp_path):
    split = {
        2022: report(tmp_path, 2022, facility("OLD", NOX)),
        2023: report(
            tmp_path, 2023, facility("P", NOX, previous="OLD"), facility("Q", NOX, previous="OLD")
        ),
    }
    assert set(uk_prtr.read_sites(split)) == {"OLD", "P", "Q"}
    merged = {
        2022: report(tmp_path, 2022, facility("OLD", NOX), facility("P", NOX)),
        2023: report(tmp_path, 2023, facility("P", NOX, previous="OLD")),
    }
    assert [y for y, _ in uk_prtr.read_sites(merged)["P"]["nox"]] == [2022, 2023]
    assert set(uk_prtr.read_sites(merged)) == {"OLD", "P"}


def test_a_chain_of_changed_ids_ends_at_the_latest(tmp_path):
    chain = {
        2022: report(tmp_path, 2022, facility("ONE", NOX)),
        2023: report(tmp_path, 2023, facility("TWO", NOX, previous="ONE")),
        2024: report(tmp_path, 2024, facility("THREE", NOX, previous="TWO")),
    }
    sites = uk_prtr.read_sites(chain)
    assert list(sites) == ["THREE"]
    assert [y for y, _ in sites["THREE"]["nox"]] == [2022, 2023, 2024]


def test_positions_that_are_blank_or_outside_the_uk_are_left_out(paths):
    sites = uk_prtr.read_sites(paths)
    assert sites["D"]["lat"] is None and sites["D"]["lon"] is None
    assert list(uk_prtr.read_year(paths[2024], 2024))[1]["lat"] is None


@pytest.mark.parametrize(
    "facilities, options, match",
    [
        ((), {}, "no FacilityReport"),
        ((facility("A", release("SOX", 1)),), {}, "no NOx release"),
        ((facility("A", NOX),), {"stated": 2020}, "covers 2020"),
        ((facility("A", NOX),), {"system": "EPSG:27700"}, "coordinate system"),
        ((facility("A", NOX), facility("A", NOX)), {}, "two reports"),
        ((facility("A", NOX, NOX),), {}, "listed twice"),
        ((facility("A", release("NOX", 1, unit=' unitCode="TNE"')),), {}, "not in KGM"),
        ((facility("A", release("NOX", "1,000")),), {}, "not a quantity"),
        ((facility("A", NOX, release("CO2 FOSSIL", 1)),), {}, "unknown pollutant code"),
    ],
)
def test_a_file_that_does_not_fit_stops_the_run(tmp_path, facilities, options, match):
    with pytest.raises(uk_prtr.LayoutError, match=match):
        uk_prtr.read_sites({2024: report(tmp_path, 2024, *facilities, **options)})


def test_the_uk_lookup_has_its_own_source_and_ids(paths):
    index, shards = export_uk.build(paths)
    rows = {r[1]: dict(zip(index.columns, r, strict=True)) for r in index.rows}
    assert (index.source, index.licence) == (uk_prtr.SOURCE, uk_prtr.LICENCE)
    assert "Synthetic Works C" not in rows  # silent since 2022
    a = rows["Synthetic Works A"]
    assert (a["country"], a["nox_t"], a["co2_t"], a["ph_id"]) == ("GB", 111, 222_000, None)
    assert a["id"] == export.site_id("UK-PRTR:A") != export.site_id("A")
    assert shards[a["id"][:2]][a["id"]].register_id == "A"
    assert rows["Synthetic Works B"]["co2_t"] is None


def test_the_written_lookup_is_valid_and_replaces_the_old_one(paths, tmp_path):
    out = tmp_path / "data" / "register-uk"
    (out / "sites").mkdir(parents=True)
    (out / "sites" / "zz.json").write_text("{}", encoding="utf-8")
    export_uk.write(*export_uk.build(paths), out)
    assert publish.validate_register(out, set()) == {"sites": 4}
    assert not (out / "sites" / "zz.json").exists()
    assert [p.name for p in out.parent.iterdir()] == ["register-uk"]


def test_an_id_that_the_eu_lookup_has_is_refused(paths, tmp_path):
    index, _ = export_uk.build(paths)
    export_uk.check_no_shared_ids(index)
    (tmp_path / "index.json").write_text(json.dumps({"rows": [index.rows[0]]}), encoding="utf-8")
    with pytest.raises(ValueError, match="both registers"):
        export_uk.check_no_shared_ids(index, tmp_path)


def test_the_command_reads_local_files_and_refuses_the_eu_folder(paths, tmp_path, monkeypatch):
    monkeypatch.setattr(uk_prtr, "MEDIA_IDS", dict.fromkeys(paths, "synthetic"))
    out = tmp_path / "register-uk"
    argv = ["orbyt", "--raw", str(tmp_path), "--out"]
    monkeypatch.setattr("sys.argv", [*argv, str(out)])
    export_uk.main()
    assert (out / "index.json").exists()
    monkeypatch.setattr("sys.argv", [*argv, str(export.OUT_DIR)])
    with pytest.raises(SystemExit):
        export_uk.main()


def test_download_keeps_what_is_there_and_explains_a_moved_file(tmp_path, monkeypatch):
    asked = []

    def fetched(url, timeout):
        asked.append(url)
        if "2024" in url:
            raise urllib.error.HTTPError(url, 404, "Not Found", None, None)
        return io.BytesIO(b"<synthetic/>")

    monkeypatch.setattr(uk_prtr.urllib.request, "urlopen", fetched)
    first = uk_prtr.download([2023], tmp_path)
    assert first[2023].read_bytes() == b"<synthetic/>"
    assert uk_prtr.download([2023], tmp_path) == first and len(asked) == 1
    with pytest.raises(RuntimeError, match="MEDIA_IDS"):
        uk_prtr.download([2024], tmp_path)
    assert not uk_prtr.raw_path(2024, tmp_path).exists()
