"""Observation glue: grids, day selection, the reported value and the output document."""

import json
from dataclasses import asdict

import numpy as np
import pytest

from orbyt.modules.pollution_hunter import observe
from orbyt.modules.pollution_hunter.config import load_config
from orbyt.modules.pollution_hunter.diagnostic import draw_diagnostic
from orbyt.modules.pollution_hunter.extract import Subject
from orbyt.sources.era5 import DayWind

CFG = load_config()["observe"]


def day(date, speed):
    return DayWind(
        date, "img", "", "solar-geometry", "", speed and 1.0, speed and 0.0, speed, 270.0
    )


def test_grids_match_the_core_math_tests():
    yr = observe.grid(CFG["crosswind_km"])
    t = observe.grid(CFG["travel_hours"])
    assert (yr[0], yr[-1], len(yr)) == (-80.0, 80.0, 81)
    assert t[0] == pytest.approx(-2.0) and t[-1] == pytest.approx(6.0) and len(t) == 81


def test_constants_are_the_planned_ones():
    assert (CFG["nox_to_no2"], CFG["amf_correction"]) == (1.38, 1.61)
    assert load_config()["wind"]["min_speed_ms"] == 2.0


def test_select_days_drops_calm_and_missing_wind_and_counts_them():
    days = [day("2024-05-01", 5.0), day("2024-05-02", 1.9), day("2024-05-03", 2.0)]
    days.append(DayWind("2024-05-04", "img", "", "solar-geometry", "", None, None, None, None))
    kept, dropped = observe.select_days(days, 2.0)
    assert [d.day for d in kept] == ["2024-05-01", "2024-05-03"]
    assert dropped == {"no_wind": 1, "calm": 1}


def test_background_constants_reach_the_document():
    assert CFG["flank_km"] == 60.0
    assert CFG["upwind_box_km"] == [-70.0, -20.0]


@pytest.mark.parametrize(
    ("from_deg", "name"),
    [(0.0, "N"), (44.9, "N"), (45.0, "E"), (134.9, "E"), (180.0, "S"), (270.0, "W"), (359.0, "N")],
)
def test_sector_of_covers_the_compass(from_deg, name):
    assert observe.sector_of(from_deg) == name


def test_sector_profiles_only_draw_quarters_with_enough_days():
    t = observe.grid(CFG["travel_hours"])
    yr = observe.grid(CFG["crosswind_km"])
    days = [day(f"2024-05-{i + 1:02d}", 5.0) for i in range(4)]  # all from 270, the west
    flux = np.ones((4, len(yr), len(t)))
    hw = np.full(len(t), 20.0)
    rows = {r["wind_from"]: r for r in observe.sector_profiles(flux, days, yr, hw, min_days=3)}
    assert rows["W"]["n_days"] == 4 and rows["W"]["flux_mol_s"] is not None
    assert rows["W"]["flux_mol_s"][0] == pytest.approx(21 * 2000.0)  # 21 cells of 2 km
    assert rows["N"]["n_days"] == 0 and rows["N"]["flux_mol_s"] is None
    none = observe.sector_profiles(flux, days, yr, hw, min_days=5)
    assert all(r["flux_mol_s"] is None for r in none)


def test_reported_tonnes_reads_the_subject_or_returns_none(tmp_path):
    path = tmp_path / "findings.json"
    assert observe.reported_tonnes("ph-eu-x", path) is None
    doc = {"findings": [{"subject": {"id": "ph-eu-x"}, "claimed": {"value": 1234.5}}]}
    path.write_text(json.dumps(doc), encoding="utf-8")
    assert observe.reported_tonnes("ph-eu-x", path) == 1234.5
    assert observe.reported_tonnes("ph-eu-y", path) is None


def test_an_estimate_is_only_set_against_the_reported_value_of_its_own_year(tmp_path, monkeypatch):
    path = tmp_path / "findings.json"
    finding = {
        "subject": {"id": "ph-us-2167"},
        "period": {"label": "2024"},
        "claimed": {"value": 1616.0},
    }
    path.write_text(json.dumps({"findings": [finding]}), encoding="utf-8")
    assert observe.reported_tonnes("ph-us-2167", path, 2024) == 1616.0
    assert observe.reported_tonnes("ph-us-2167", path, 2023) is None

    monkeypatch.setattr(observe, "REPO_FINDINGS", path)
    folder = tmp_path / "ph-us-2167"
    folder.mkdir()
    doc = {"days": [asdict(day("2023-05-01", 1.0)), asdict(day("2024-05-01", 1.0))]}
    (folder / "wind-500m.json").write_text(json.dumps(doc), encoding="utf-8")

    def reported(year):
        out = observe.observe_subject(
            "ph-us-2167", tmp_path, log=lambda s: None, year=year, level="500m"
        )
        return json.loads(out.read_text(encoding="utf-8"))["reported_t_yr"]

    assert reported(2024) == 1616.0
    assert reported(2023) is None  # the register value of 2024 says nothing about 2023
    assert reported(None) is None  # two years of days, and one year's total


def test_clean_turns_numpy_and_nan_into_json():
    out = observe._clean({"a": np.array([1.0, np.nan]), "b": np.float32(2.0), "c": (np.int64(3),)})
    assert out == {"a": [1.0, None], "b": 2.0, "c": [3]}
    json.dumps(out)


def test_no_fit_is_reported_as_a_failed_gate_and_still_draws(tmp_path):
    t = observe.grid(CFG["travel_hours"])
    yr = observe.grid(CFG["crosswind_km"])
    flux = np.full((3, len(yr), len(t)), np.nan)
    est, gates = observe.run_estimate(flux, t, yr, [4.0, 5.0, 6.0], CFG)
    assert est is None and gates == ["no_fit"]
    subject = Subject("ph-eu-test", "Test plant", 51.0, 19.0)
    profile, hw = observe.profile_of(flux, t, yr, [4.0, 5.0, 6.0])
    doc = observe.build_document(
        subject,
        [day("2024-05-01", 4.0)],
        1,
        {"no_wind": 0, "calm": 0},
        est,
        gates,
        t,
        profile,
        1000.0,
        CFG,
    )
    assert doc["observed"] is None and doc["ratio"] is None
    assert doc["gates_failed"] == ["no_fit"]
    json.dumps(doc)
    png = draw_diagnostic(tmp_path / "d.png", doc, flux, t, yr, hw)
    assert png.stat().st_size > 1000


@pytest.mark.parametrize("ci", [(float("nan"), float("nan")), (0.0, 13_000.0)])
def test_an_estimate_without_a_usable_interval_fails_a_gate(monkeypatch, ci):
    est = {"n_days": 90, "r2": 0.95, "t0": 0.0, "tau": 3.0, "ci95": ci, "nox_t_yr": 10_000.0}
    monkeypatch.setattr(observe, "estimate_emission", lambda *a, **k: dict(est))
    t, yr = observe.grid(CFG["travel_hours"]), observe.grid(CFG["crosswind_km"])
    _, gates = observe.run_estimate(np.zeros((1, len(yr), len(t))), t, yr, [5.0], CFG)
    assert gates == ["low_signal_to_noise"]


def test_a_year_with_no_usable_day_is_no_fit(tmp_path):
    sid = "ph-us-2167"  # any subject that is in a JSON list, so no warehouse is needed
    (tmp_path / sid).mkdir()
    doc = {"days": [asdict(day("2024-05-01", 1.0))]}
    wind = tmp_path / sid / "wind-500m.json"
    wind.write_text(json.dumps(doc), encoding="utf-8")
    path = observe.observe_subject(sid, tmp_path, log=lambda s: None, year=2024, level="500m")
    out = json.loads(path.read_text(encoding="utf-8"))
    assert out["gates_failed"] == ["no_fit"] and out["observed"] is None
    assert out["days"] == {"cached": 1, "used": 0, "dropped": {"no_wind": 0, "calm": 1}}
