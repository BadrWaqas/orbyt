"""Tests for the European comparison (M5.3): what is published and what is held back."""

from __future__ import annotations

import json
from math import exp

from orbyt.core import verdict as vd
from orbyt.modules.pollution_hunter import compare, observe
from orbyt.modules.pollution_hunter.config import load_config

RULES = vd.Rules(u_sys=0.35, higher_min=1.25, lower_max=0.80, min_periods=2, grade_a_min_days=80)


def _estimate(value, s_boot=0.1, gates=None, days=100):
    return {
        "method": "ph-emg-1.1",
        "observed": {
            "nox_t_yr": value,
            "lo": value * exp(-1.96 * s_boot),
            "hi": value * exp(1.96 * s_boot),
            "lifetime_h": 2.0,
        },
        "gates_failed": gates or [],
        "days": {"used": days},
        "profile": {"fit": {"t0": 0.1, "r2": 0.95}},
    }


def _subject(reported_by_year, n_facilities=1):
    years = {
        str(y): None
        if t is None
        else {"footprint_t": t, "members": [{"register_id": "x", "name": "X", "reported_t": t}]}
        for y, t in reported_by_year.items()
    }
    return {"subject_id": "ph-eu-test", "n_facilities": n_facilities, "years": years}


def _write(tmp_path, year, est):
    d = tmp_path / "ph-eu-test"
    d.mkdir(exist_ok=True)
    (d / observe.estimate_name(year)).write_text(json.dumps(est), encoding="utf-8")


CFG = {"europe": {"register_years": [2023, 2024]}, "method_version": "ph-emg-1.1"}


def _evaluate(tmp_path, ests, reported, flags=()):
    for y, e in ests.items():
        _write(tmp_path, y, e)
    return compare.evaluate(_subject(reported), {"flags": list(flags)}, tmp_path, RULES, CFG)


def test_two_years_far_above_the_register_are_higher_and_held(tmp_path):
    r = _evaluate(
        tmp_path,
        {2023: _estimate(30_000), 2024: _estimate(31_000)},
        {2023: 10_000.0, 2024: 10_000.0},
    )
    assert r["verdict"] == "higher"
    assert r["exceeds_higher"] == [2023, 2024]
    assert not compare.publish_side(r, approved=set())
    assert compare.publish_side(r, approved={"ph-eu-test"})


def test_consistent_result_is_published_without_review(tmp_path):
    r = _evaluate(
        tmp_path,
        {2023: _estimate(11_000), 2024: _estimate(9_000)},
        {2023: 10_000.0, 2024: 10_000.0},
    )
    assert r["verdict"] == "consistent"
    assert r["grade"] == "A"
    assert compare.publish_side(r, approved=set())


def test_failed_gate_publishes_no_number(tmp_path):
    r = _evaluate(
        tmp_path,
        {2023: _estimate(50_000, gates=["poor_fit"]), 2024: _estimate(50_000, gates=["poor_fit"])},
        {2023: 10_000.0, 2024: 10_000.0},
    )
    assert r["verdict"] == "inconclusive"
    assert r["grade"] is None
    assert not compare.publish_side(r, approved=set())
    period = compare.period_json(r["periods"][1])
    assert period["observed"] is None
    assert period["ratio"] is None
    assert period["gates_failed"] == ["poor_fit"]


def test_missing_register_year_is_unpaired_and_the_headline_moves_back(tmp_path):
    r = _evaluate(
        tmp_path,
        {2023: _estimate(10_000), 2024: _estimate(10_000)},
        {2023: 10_000.0, 2024: None},
    )
    assert r["headline"]["year"] == 2023
    assert r["periods"][1]["call"].status == "unpaired"
    assert r["verdict"] == "consistent"


def test_estimate_file_of_another_method_is_refused(tmp_path):
    import pytest

    bad = _estimate(10_000)
    bad["method"] = "ph-emg-1.0"
    _write(tmp_path, 2023, bad)
    _write(tmp_path, 2024, _estimate(10_000))
    with pytest.raises(SystemExit):
        compare.evaluate(
            _subject({2023: 10_000.0, 2024: 10_000.0}), {"flags": []}, tmp_path, RULES, CFG
        )


def test_merge_replaces_a_finding_and_drops_the_old_detail_file(tmp_path):
    payload = {"findings": [{"id": "ph-eu-test-2023", "subject": {"id": "ph-eu-test"}}]}
    (tmp_path / "ph-eu-test-2023.json").write_text("{}", encoding="utf-8")
    new = {"id": "ph-eu-test-2024", "subject": {"id": "ph-eu-test"}}
    compare.merge(payload, [(new, {"id": "ph-eu-test-2024"})], tmp_path)
    assert [f["id"] for f in payload["findings"]] == ["ph-eu-test-2024"]
    assert payload["count"] == 1
    assert not (tmp_path / "ph-eu-test-2023.json").exists()
    assert (tmp_path / "ph-eu-test-2024.json").exists()


def test_approved_ids_reads_the_review_file(tmp_path):
    path = tmp_path / "higher_review.json"
    assert compare.approved_ids(path) == set()
    path.write_text(json.dumps({"approved": ["ph-eu-a"]}), encoding="utf-8")
    assert compare.approved_ids(path) == {"ph-eu-a"}


def test_cluster_info_for_a_neighbour_cluster_and_a_merged_one():
    near = {
        "selection": "cluster",
        "n_facilities": 1,
        "neighbours": [{"name": "Big Plant", "reported_t": 3000.0, "distance_km": 41.2}],
    }
    assert compare.is_cluster(near)
    assert compare.cluster_info(near) == {
        "n_facilities": 1,
        "neighbour": {"name": "Big Plant", "reported_t": 3000.0, "distance_km": 41.2},
    }
    merged = {"selection": "isolated", "n_facilities": 4}
    assert not compare.is_cluster(merged)
    assert compare.cluster_info(merged) == {"n_facilities": 4}
    assert compare.cluster_info({"selection": "isolated", "n_facilities": 1}) is None


def test_a_neighbour_cluster_is_graded_c_even_with_one_facility(tmp_path):
    for y in (2023, 2024):
        _write(tmp_path, y, _estimate(10_000))
    subject = {**_subject({2023: 10_000.0, 2024: 10_000.0}), "selection": "cluster"}
    r = compare.evaluate(subject, {"flags": []}, tmp_path, RULES, CFG)
    assert r["verdict"] == "consistent"
    assert r["grade"] == "C"


def test_detail_drops_an_old_estimate_once_the_headline_fails(tmp_path):
    base = {"observed": {"value": 1}, "profile": {}, "days": [], "evidence": {}, "id": "x"}
    failed = _evaluate(
        tmp_path,
        {2023: _estimate(9_000, gates=["lifetime_out_of_range"]), 2024: _estimate(9_000)},
        {2023: 10_000.0, 2024: None},
    )
    doc = compare.detail_json(failed, dict(base), [], tmp_path, True, 0.4)
    assert not set(compare.SATELLITE_KEYS) & set(doc)
    passed = _evaluate(
        tmp_path,
        {2023: _estimate(11_000), 2024: _estimate(9_000)},
        {2023: 10_000.0, 2024: 10_000.0},
    )
    doc = compare.detail_json(passed, dict(base), [], tmp_path, True, 0.4)
    assert set(compare.SATELLITE_KEYS) <= set(doc)


def test_the_facility_count_is_that_of_the_year_shown(tmp_path):
    subject = {
        **_subject({2023: 10_000.0, 2024: 9_000.0}, n_facilities=3),
        **{"name": "X", "city": "c", "country": "Greece", "sector": "s"},
        **{"lat": 35.0, "lon": 26.0, "register_id": "x"},
    }
    two = [{"register_id": i, "name": i, "reported_t": 4_500.0} for i in "xy"]
    subject["years"]["2024"]["members"] = two
    for y in (2023, 2024):
        _write(tmp_path, y, _estimate(9_000))
    r = compare.evaluate(subject, {"flags": []}, tmp_path, RULES, CFG)
    f = compare.build_finding(r, None, 2024, {}, load_config())
    assert f["claimed"]["n_facilities"] == 2
    assert f["cluster"]["n_facilities"] == 2 and f["subject"]["kind"] == "cluster"

    subject["years"]["2024"]["members"] = two[:1]
    r = compare.evaluate(subject, {"flags": []}, tmp_path, RULES, CFG)
    f = compare.build_finding(r, None, 2024, {}, load_config())
    assert "cluster" not in f and f["subject"]["kind"] == "facility"
    assert r["grade"] == "A"
