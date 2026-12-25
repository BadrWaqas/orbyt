"""Tests for the rolling 12-month windows (M5.2): month arithmetic and which windows exist."""

from __future__ import annotations

import json
from datetime import date, datetime

from orbyt.modules.pollution_hunter import windows
from orbyt.sources.era5 import DayWind


def test_add_months_crosses_years_both_ways():
    assert windows.add_months(date(2022, 7, 1), 12) == date(2023, 7, 1)
    assert windows.add_months(date(2022, 11, 1), 3) == date(2023, 2, 1)
    assert windows.add_months(date(2023, 1, 1), -1) == date(2022, 12, 1)


def test_first_incomplete_month():
    # Data to 5 November: November is not complete, so October is the last whole month.
    assert windows.first_incomplete_month(date(2026, 11, 5)) == date(2026, 11, 1)
    # Data to the last day of October: October is complete.
    assert windows.first_incomplete_month(date(2026, 10, 31)) == date(2026, 11, 1)
    assert windows.first_incomplete_month(date(2026, 12, 31)) == date(2027, 1, 1)


def test_rolling_windows_first_and_last():
    wins = windows.rolling_windows(date(2022, 7, 1), date(2026, 11, 5))
    assert wins[0] == (date(2022, 7, 1), date(2023, 7, 1))
    assert wins[-1] == (date(2025, 11, 1), date(2026, 11, 1))
    # One window per month from the one ending June 2023 to the one ending October 2026.
    assert len(wins) == 41
    assert all(b > a and windows.add_months(a, 12) == b for a, b in wins)


def test_rolling_windows_none_before_a_full_year():
    assert windows.rolling_windows(date(2022, 7, 1), date(2023, 5, 20)) == []


def test_calendar_year_windows_are_found():
    wins = windows.rolling_windows(date(2022, 7, 1), date(2026, 11, 5))
    years = [windows.is_calendar_year(a, b) for a, b in wins]
    assert [y for y in years if y] == [2023, 2024, 2025]
    assert windows.is_calendar_year(date(2023, 2, 1), date(2024, 2, 1)) is None


def test_window_label_names_first_and_last_month():
    assert windows.window_label(date(2023, 1, 1), date(2024, 1, 1)) == "Jan 2023 to Dec 2023"
    assert windows.window_label(date(2022, 7, 1), date(2023, 7, 1)) == "Jul 2022 to Jun 2023"


def test_passing_needs_an_estimate_and_no_failed_gate():
    ok = {"nox_t_yr": 5000.0, "gates_failed": []}
    assert windows.passing(ok)
    assert not windows.passing({"nox_t_yr": 5000.0, "gates_failed": ["poor_fit"]})
    assert not windows.passing({"nox_t_yr": None, "gates_failed": ["no_fit"]})


def _listing(folder, end, *days):
    ops = [
        {
            "image_id": d,
            "start_ms": int(datetime.fromisoformat(f"{d}T11:00:00+00:00").timestamp() * 1000),
            "end_ms": None,
            "sza": 40.0,
            "vza": 10.0,
            "saa": 180.0,
            "valid_frac": 1.0,
        }
        for d in days
    ]
    folder.mkdir(exist_ok=True)
    path = folder / f"overpasses_2022-07-01_{end}.json"
    path.write_text(json.dumps({"overpasses": ops}), encoding="utf-8")


def _wind(day):
    return DayWind(day, "img", "", "solar-geometry", "", 3.0, 0.0, 3.0, 270.0)


def test_a_cloudy_end_of_month_costs_a_window_up_to_1_2_and_not_in_1_3(tmp_path, method):
    # The north has no clear day after 18 October, but the south shows the images came in.
    _listing(tmp_path / "north", "2026-11-06", "2024-05-01", "2026-10-18")
    _listing(tmp_path / "south", "2026-11-06", "2024-05-01", "2026-11-05")
    winds = [_wind("2024-05-01"), _wind("2026-10-18")]
    last = {}
    for version in ("ph-emg-1.2", "ph-emg-1.3"):
        method(version)
        end = windows.data_end(tmp_path, "north", winds)
        last[version] = windows.rolling_windows(date(2022, 7, 1), end)[-1][1]
    assert last == {"ph-emg-1.2": date(2026, 10, 1), "ph-emg-1.3": date(2026, 11, 1)}


def test_a_later_listing_of_another_site_is_no_proof(tmp_path, method):
    # The south was listed again later. That says nothing about what had arrived for the north.
    _listing(tmp_path / "north", "2026-11-06", "2026-10-18")
    _listing(tmp_path / "south", "2026-12-20", "2026-12-15")
    method("ph-emg-1.3")
    assert windows.newest_image_day(tmp_path, "north") == date(2026, 10, 18)
    assert windows.data_end(tmp_path, "gone", [_wind("2026-10-18")]) == date(2026, 10, 18)
