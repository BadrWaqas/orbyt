"""Tests for validation.json, the data behind the /validation page (M4.6)."""

from __future__ import annotations

import csv
import json

import pytest

from orbyt.core import contracts as c
from orbyt.modules.pollution_hunter import validate, validation_export
from orbyt.modules.pollution_hunter.config import load_config

ROW = {
    "subject_id": "ph-us-1",
    "name": "Plant",
    "state": "County, ST",
    "tier": "1",
    "year": "2023",
    "level": "500m",
    "nei_unmonitored_t_yr": "30.4",
    "flag_unmonitored_industry": "False",
    "est_t_yr": "1100.4",
    "lo": "900.0",
    "hi": "1500.0",
    "gates_failed": "",
    "days_used": "80",
    "v1_ref_t_yr": "1000.0",
    "v1_fp_ref_t_yr": "1030.4",
}


def test_a_passing_estimate_keeps_its_number_and_interval():
    e = validation_export.estimate(ROW)
    assert (e["passed"], e["estimate_t"], e["lo"], e["hi"]) == (True, 1100, 900, 1500)
    assert (e["monitors_t"], e["all_sources_t"], e["isolated"]) == (1000, 1030, True)


def test_a_failed_estimate_is_published_without_its_number():
    e = validation_export.estimate({**ROW, "gates_failed": "poor_fit,source_offset"})
    assert e["passed"] is False
    assert e["gates_failed"] == ["poor_fit", "source_offset"]
    assert e["estimate_t"] is None and e["lo"] is None and e["hi"] is None
    assert e["monitors_t"] == 1000


def test_no_plume_at_all_is_not_a_pass():
    assert validation_export.estimate({**ROW, "est_t_yr": ""})["passed"] is False


def test_statistics_use_only_the_rows_they_name():
    rows = [
        ROW,
        {**ROW, "est_t_yr": "5000", "gates_failed": "poor_fit"},
        {**ROW, "tier": "2", "est_t_yr": "2000"},
    ]
    stats = {
        (s["reference"], s["group"], s["passed_only"]): s
        for s in validation_export.statistics(rows)
    }
    assert stats["monitors", "isolated", True]["n"] == 1
    assert stats["monitors", "isolated", True]["bias_pct"] == 10.0
    assert stats["monitors", "isolated", True]["correlation"] is None
    assert stats["monitors", "isolated", False]["n"] == 2
    assert stats["monitors", "all", True]["ratio_max"] == 2.0
    assert stats["monitors", "all", False]["n"] == 3


def test_the_published_file_is_the_committed_table(tmp_path):
    fresh = validation_export.write(tmp_path)
    published = validation_export.MODULE_DIR / validation_export.FILE_NAME
    assert published.read_text(encoding="utf-8") == fresh.read_text(encoding="utf-8"), (
        "validation.json is out of date, run validation_export"
    )


def test_the_published_statistics_match_the_validation_summary():
    """The page and docs/validation must never disagree."""
    path = validation_export.MODULE_DIR / validation_export.FILE_NAME
    payload = c.ValidationPayload.model_validate(json.loads(path.read_text(encoding="utf-8")))
    level = load_config()["wind"]["level"]
    with (validate.OUT_DIR / "validation_summary.csv").open(encoding="utf-8") as fh:
        summary = {
            (r["comparison"], r["group"], r["subset"]): r
            for r in csv.DictReader(fh)
            if r["level"] == level
        }
    comparison = {"monitors": "V1", "all_sources": "V1f"}
    group = {"isolated": "tier 1", "all": "pooled"}
    assert len(payload.statistics) == 8
    for s in payload.statistics:
        subset = "gates passed" if s.passed_only else "all"
        expected = summary[comparison[s.reference], group[s.group], subset]
        assert s.n == int(expected["n"])
        assert s.bias_pct == pytest.approx(float(expected["bias_pct"]), abs=0.051)
        assert s.correlation == pytest.approx(float(expected["pearson"]), abs=0.0051)


def test_every_estimate_of_the_validation_is_listed():
    path = validation_export.MODULE_DIR / validation_export.FILE_NAME
    payload = json.loads(path.read_text(encoding="utf-8"))
    assert len(payload["estimates"]) == payload["n_sites"] * len(payload["years"])
    assert payload["method_version"] == load_config()["method_version"]
    shown = [e for e in payload["estimates"] if e["estimate_t"] is not None]
    assert all(e["passed"] and e["lo"] <= e["estimate_t"] <= e["hi"] for e in shown)
