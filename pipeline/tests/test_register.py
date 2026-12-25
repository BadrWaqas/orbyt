"""Tests for the register lookup (docs/company-check.md)."""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from orbyt.core import contracts as c
from orbyt.core import publish
from orbyt.modules.register import export
from orbyt.sources import eea

# Real rows of the v16 table, 2016 to 2024, NOx and both CO2 lines, plus some 2024 SOx rows that
# must be left out.
FIXTURE = Path(__file__).parent / "fixtures" / "eea_register_sample.csv"
ATHERINOLAKKOS = "EL.CAED/100037.FACILITY"
HERNING = "DK.CAED/000104657.FACILITY"
CONFIDENTIAL = "IT.CAED/239002006.FACILITY"
POLANIEC = "PL.MŚ/000000468.FACILITY"
MIELEC = "PL.MŚ/000000212.FACILITY"
IDEX = "FR.CAED/13332.FACILITY"
UK_OFFSHORE = "UK.CAED/BEISOffsh-Alba-Northern.FACILITY"
AURIVO = "IE.CAED/P0802.FACILITY"


@pytest.fixture(scope="module")
def built(tmp_path_factory):
    """The export of the fixture, with one tested cluster: Polaniec, which counts Mielec in."""
    details = tmp_path_factory.mktemp("finding")
    subject = {
        "id": eea.subject_id(POLANIEC),
        "register": "EEA",
        "register_id": POLANIEC,
        "name": "ENEA",
        "display_name": "Polaniec Power Station",
    }
    finding = {
        "id": f"{subject['id']}-2024",
        "subject": subject,
        "period": {"label": "2024"},
        "verdict": "inconclusive",
    }
    members = [{"register_id": POLANIEC}, {"register_id": MIELEC}]
    comparison = {"periods": [{"year": 2024, "members": members}]}
    (details / f"{finding['id']}.json").write_text(json.dumps({"comparison": comparison}))
    index, shards = export.build(FIXTURE, {"findings": [finding]}, details)
    rows = {r[0]: dict(zip(index.columns, r, strict=True)) for r in index.rows}
    found = {sid: d for shard in shards.values() for sid, d in shard.items()}
    return index, shards, rows, found


def row(built, register_id):
    return built[2][export.site_id(register_id)]


def detail(built, register_id) -> c.RegisterDetail:
    return built[3][export.site_id(register_id)]


def test_ids_are_the_hash_part_of_the_subject_ids():
    assert "ph-eu-" + export.site_id(ATHERINOLAKKOS) == eea.subject_id(ATHERINOLAKKOS)
    assert export.site_id(ATHERINOLAKKOS) == "12a5336d"


def test_latest_values_are_in_tonnes_with_their_year(built):
    r = row(built, ATHERINOLAKKOS)
    assert (r["year_nox"], r["nox_t"], r["year_co2"], r["co2_t"]) == (2024, 7600, 2024, 710_000)
    assert r["name"] == "Atherinolakkos Power Station"
    assert r["country"] == "GR"
    assert detail(built, ATHERINOLAKKOS).register_name == "PPC S.A. SES ATHERINOLAKKOY"
    assert detail(built, ATHERINOLAKKOS).names == ["PPC S.A. SES ATHERINOLAKKOY"]


def test_the_two_co2_lines_stay_apart(built):
    d = dict(detail(built, HERNING).co2)
    e = dict(detail(built, HERNING).co2_excl_biomass)
    assert d[2024] == 332_741 and e[2024] == pytest.approx(327_727.852)
    assert row(built, HERNING)["co2_t"] == 332_741


def test_only_the_excluding_biomass_line_leaves_total_co2_null_and_not_zero(built):
    r = row(built, AURIVO)
    assert r["co2_t"] is None and r["year_co2"] is None and r["nox_t"] is None
    assert detail(built, AURIVO).co2_excl_biomass[-1] == (2024, 19_844)


def test_a_reported_zero_stays_and_a_missing_year_is_absent(built):
    assert dict(detail(built, HERNING).co2)[2022] == 0
    assert [y for y, _ in detail(built, IDEX).co2] == [2023]


def test_sites_silent_since_2022_are_left_out(built):
    assert export.site_id(UK_OFFSHORE) not in built[2]
    assert export.site_id(UK_OFFSHORE) not in built[3]


def test_a_confidential_site_has_no_place_and_says_so(built):
    r = row(built, CONFIDENTIAL)
    assert r["lat"] is None and r["lon"] is None
    assert detail(built, CONFIDENTIAL).no_check == c.NoCheckReason.no_location


def test_unusual_values_are_marked_and_not_changed(built):
    assert detail(built, HERNING).unusual.co2 == [2023, 2024]
    assert dict(detail(built, HERNING).co2)[2023] == pytest.approx(287_407.817)
    assert detail(built, ATHERINOLAKKOS).unusual is None
    assert built[0].unusual == {export.site_id(HERNING): ["co2"]}


def test_unusual_years_rules():
    cfg = {"jump_factor": 10, "drop_factor": 100, "min_other_years": 3}
    steady = [[2020, 100], [2021, 110], [2022, 90], [2023, 1100]]
    assert export.unusual_years(steady, 1e9, cfg, 2022) == [2023]
    assert export.unusual_years(steady, 1e9, cfg, 2024) == []
    # Too few years to compare: only a value above the sector's top is marked.
    # Thousand tonnes entered as tonnes is marked. A zero and a halving are not.
    usual = [[2019, 216020], [2020, 209732], [2021, 236857]]
    assert export.unusual_years([*usual, [2022, 191.734]], 1e9, cfg, 2022) == [2022]
    assert export.unusual_years([*usual, [2022, 0]], 1e9, cfg, 2022) == []
    assert export.unusual_years([*usual, [2022, 100000]], 1e9, cfg, 2022) == []
    assert export.unusual_years([[2023, 500]], 400, cfg, 2022) == [2023]
    assert export.unusual_years([[2023, 300]], 400, cfg, 2022) == []


def test_reasons_without_a_satellite_check(built):
    assert detail(built, MIELEC).no_check == c.NoCheckReason.part_of_tested
    assert detail(built, MIELEC).part_of.ph_id == eea.subject_id(POLANIEC)
    assert detail(built, POLANIEC).no_check == c.NoCheckReason.too_small
    assert detail(built, IDEX).no_check == c.NoCheckReason.no_recent_nox
    assert detail(built, ATHERINOLAKKOS).no_check == c.NoCheckReason.not_tested
    assert detail(built, ATHERINOLAKKOS).surroundings.footprint_t == 7600
    assert row(built, POLANIEC)["ph_id"] == eea.subject_id(POLANIEC)
    assert row(built, MIELEC)["ph_id"] is None


def _site(nox):
    return {"nox": nox}


def _around(**kw):
    base = {
        "year": 2024,
        "footprint_km": 20,
        "footprint_t": 9000,
        "min_reliable_t": 6000,
        "n_others": 0,
        "others_t": 0,
    }
    return c.RegisterSurroundings(**{**base, **kw})


def test_a_big_site_among_others_is_near_others():
    ccfg = {"reliable_min_t": 6000, "source_frac": 0.25}
    site = _site([[2024, 7000]])
    reason = export.no_check_reason(site, _around(others_t=2000), None, ccfg, 2022)
    assert reason == c.NoCheckReason.near_others
    neighbour = c.ClusterNeighbour(name="X", reported_t=5000, distance_km=30)
    reason = export.no_check_reason(site, _around(neighbour=neighbour), None, ccfg, 2022)
    assert reason == c.NoCheckReason.near_others
    old = export.no_check_reason(_site([[2019, 7000]]), None, None, ccfg, 2022)
    assert old == c.NoCheckReason.no_recent_nox


def test_the_written_files_pass_the_publish_check(built, tmp_path):
    index, shards, _, _ = built
    export.write(index, shards, tmp_path)
    ids = {eea.subject_id(POLANIEC)}
    assert publish.validate_register(tmp_path, ids) == {"sites": len(index.rows)}
    with pytest.raises(ValueError, match="not published"):
        publish.validate_register(tmp_path, set())
    next((tmp_path / "sites").glob("*.json")).unlink()
    with pytest.raises(ValueError, match="different sites"):
        publish.validate_register(tmp_path, ids)


def test_the_published_lookup_is_valid_and_agrees_with_the_findings():
    findings = json.loads(eea.DEFAULT_FINDINGS.read_text(encoding="utf-8"))["findings"]
    ids = {f["subject"]["id"] for f in findings}
    assert publish.validate_register(export.OUT_DIR, ids)["sites"] > 2000
    index = c.RegisterIndex.model_validate_json((export.OUT_DIR / "index.json").read_bytes())
    linked = {r[-1]: r for r in index.rows if r[-1]}
    for f in findings:
        if f["subject"]["register"] != "EEA":
            continue
        r = linked[f["subject"]["id"]]
        assert r[1] == (f["subject"]["display_name"] or f["subject"]["name"])
        # A cluster's finding holds the footprint total. The lookup holds the site's own figure.
        # 0.051: findings round to one decimal.
        assert r[8] <= f["claimed"]["value"] + 0.051
        if (f["claimed"].get("n_facilities") or 1) == 1:
            assert r[8] == pytest.approx(f["claimed"]["value"], abs=0.051)
