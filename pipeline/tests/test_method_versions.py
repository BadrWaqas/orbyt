"""Method 1.3 (owner decision 3): days without a reading are not counted. 1.2 stays as it was."""

import json

import numpy as np
import pytest

from orbyt.modules.pollution_hunter import config, observe, windows
from orbyt.modules.pollution_hunter.core_math import emg, fan_half_width
from orbyt.modules.pollution_hunter.extract import Subject
from orbyt.sources import era5

CFG = config.load_config()["observe"]
T = observe.grid(CFG["travel_hours"])
YR = observe.grid(CFG["crosswind_km"])


def scenes(n_good, n_blind):
    """Days in 2024 with a clean plume of 5 mol/s, then blind days, all NaN."""
    rng = np.random.default_rng(1)
    hw = fan_half_width(T, 5.0)
    n_in = (np.abs(YR)[:, None] <= hw[None, :]).sum(axis=0)
    plume = np.where(np.abs(YR)[:, None] <= hw, emg(T, 5.0, 3.0, 0.3, 0.0, 0.0) / n_in / 2000, 0)
    good = plume + rng.normal(0, 2e-6, (n_good, len(YR), len(T)))
    flux = np.concatenate([good, np.full((n_blind, len(YR), len(T)), np.nan)])
    days = [
        era5.DayWind(
            f"2024-{i // 28 + 1:02d}-{i % 28 + 1:02d}", "img", "", "solar-geometry", "",
            5.0, 0.0, 5.0, 270.0,
        )
        for i in range(n_good + n_blind)
    ]  # fmt: skip
    return days, flux


@pytest.fixture
def site(tmp_path, monkeypatch):
    """A cached site of 30 days with a plume and 12 blind ones."""
    days, flux = scenes(30, 12)
    (tmp_path / "ph-eu-x").mkdir()
    monkeypatch.setattr(observe.extract, "load_subject", lambda i: Subject(i, "X", 35.0, 25.0))
    monkeypatch.setattr(observe, "daily_fluxes", lambda *a: flux)
    monkeypatch.setattr(era5, "read_winds", lambda path: days)
    return tmp_path


def test_the_published_method_is_the_default():
    assert config.load_config()["method_version"] == "ph-emg-1.2"
    assert observe.estimate_name(2024) == "estimate-2024-500m.json"


def test_1_3_never_writes_over_1_2(method):
    method("ph-emg-1.3")
    assert observe.estimate_name(2024) == "estimate-2024-500m-v1.3.json"
    assert observe.estimate_name(2024, level="100m") == "estimate-2024-v1.3.json"
    assert windows.rolling_name() == "rolling-500m-v1.3.json"


def test_an_unknown_version_is_refused(method):
    method("ph-emg-9.9")
    with pytest.raises(ValueError, match="ph-emg-9.9"):
        config.load_config()


def test_blind_days_no_longer_carry_a_site_over_the_40_day_gate(site, method):
    docs = {}
    for version in ("ph-emg-1.2", "ph-emg-1.3"):
        method(version)
        path = observe.observe_subject("ph-eu-x", site, log=lambda m: None, year=2024)
        docs[version] = json.loads(path.read_text(encoding="utf-8"))
    old, new = docs["ph-emg-1.2"], docs["ph-emg-1.3"]
    assert old["days"]["used"] == 42 and "too_few_days" not in old["gates_failed"]
    assert "no_reading" not in old["days"]["dropped"]
    assert new["days"]["used"] == 30 and "too_few_days" in new["gates_failed"]
    assert new["days"]["dropped"]["no_reading"] == 12
    assert len(new["day_list"]) == 30
    assert new["observed"]["nox_t_yr"] == pytest.approx(old["observed"]["nox_t_yr"], rel=0.02)
    assert (site / "ph-eu-x" / "estimate-2024-500m.json").exists()


def test_the_calendar_year_window_still_equals_the_year_estimate(site, method):
    from datetime import date

    method("ph-emg-1.3")
    path = observe.observe_subject("ph-eu-x", site, log=lambda m: None, year=2024)
    doc = windows.estimate_windows(
        "ph-eu-x", [(date(2024, 1, 1), date(2025, 1, 1))], site, log=lambda m: None
    )
    row = doc["windows"][0]
    assert doc["method"] == "ph-emg-1.3"
    assert (row["n_days"], row["n_days_cached"]) == (30, 42)
    assert row["nox_t_yr"] == json.loads(path.read_text(encoding="utf-8"))["observed"]["nox_t_yr"]


def test_a_day_with_part_of_a_reading_is_kept():
    days, flux = scenes(1, 1)
    flux[0, :40] = np.nan
    kept, left, n = observe.drop_blind_days(days, flux, count_blind=False)
    assert (len(kept), len(left), n) == (1, 1, 1)
    assert observe.drop_blind_days([], flux[:0], count_blind=False)[2] == 0
