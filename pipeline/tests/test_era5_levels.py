"""Tests for the 500 m wind (pressure levels) and the wind-level file names."""

from __future__ import annotations

import json
from pathlib import Path

import numpy as np

from orbyt.modules.pollution_hunter import batch, observe
from orbyt.sources import era5, era5_levels


def test_target_pressure_is_55_hpa_below_the_surface_pressure():
    assert era5_levels.target_pressure_hpa(101_300.0, 55.0) == 1013.0 - 55.0


def test_interpolation_is_linear_in_pressure():
    levels = np.array([1000.0, 975.0, 950.0])
    u = np.array([2.0, 4.0, 6.0])
    assert era5_levels.interp_to_pressure(levels, u, 962.5) == 5.0
    # unsorted input gives the same answer
    assert era5_levels.interp_to_pressure(levels[::-1], u[::-1], 962.5) == 5.0


def test_interpolation_outside_the_levels_takes_the_nearest_one():
    levels = np.array([1000.0, 975.0])
    u = np.array([2.0, 4.0])
    assert era5_levels.interp_to_pressure(levels, u, 1020.0) == 2.0
    assert era5_levels.interp_to_pressure(levels, u, 900.0) == 4.0


def test_interpolation_with_a_gap_is_none():
    levels = np.array([1000.0, 975.0])
    assert era5_levels.interp_to_pressure(levels, np.array([1.0, np.nan]), 990.0) is None
    assert era5_levels.interp_to_pressure(levels, np.array([1.0, 2.0]), float("nan")) is None


def test_cell_is_the_nearest_quarter_degree():
    assert era5_levels._cell(40.13, -88.37) == (40.25, -88.25)
    assert era5_levels._cell(40.12, -88.38) == (40.0, -88.5)


def test_level_names_leave_the_100m_files_unchanged(tmp_path: Path):
    assert era5.wind_path(tmp_path, "s").name == "wind.json"
    assert era5.wind_path(tmp_path, "s", "500m").name == "wind-500m.json"
    assert observe.estimate_name(2024, level="100m") == "estimate-2024.json"
    assert observe.estimate_name(2024, level="500m") == "estimate-2024-500m.json"
    assert observe.estimate_name(None, "diagnostic", ".png", "500m") == "diagnostic-500m.png"


def test_estimates_default_to_the_configured_wind_level():
    from orbyt.modules.pollution_hunter import windows
    from orbyt.modules.pollution_hunter.config import wind_level

    assert wind_level() == "500m"
    assert observe.estimate_name(2024) == "estimate-2024-500m.json"
    assert windows.rolling_name() == "rolling-500m.json"
    assert windows.rolling_name("100m") == "rolling.json"


def test_eu_quarters_put_the_register_years_first_and_stop_at_the_last_month():
    from datetime import date

    qs = era5_levels.eu_quarters(date(2022, 7, 1), date(2026, 10, 1), [2023, 2024])
    assert [q[:2] for q in qs[:8]] == [(y, q) for y in (2023, 2024) for q in (1, 2, 3, 4)]
    assert qs[8] == (2022, 3, [7, 8, 9])
    assert qs[-1] == (2026, 4, [10])
    assert len(qs) == 18


def test_region_holds_cell_ignores_the_hours(tmp_path):
    import xarray as xr

    times = np.array(["2023-01-04T11:00"], dtype="datetime64[ns]")
    ds = xr.Dataset(
        {"u": (("valid_time", "latitude", "longitude"), np.zeros((1, 2, 2)))},
        coords={"valid_time": times, "latitude": [35.25, 35.0], "longitude": [26.0, 26.25]},
    )
    path = tmp_path / "eu_2023-Q1.nc"
    ds.to_netcdf(path, engine="h5netcdf")
    assert era5_levels.region_holds_cell(path, 35.0, 26.14)
    assert not era5_levels.region_holds_cell(path, 42.26, 26.13)


def test_wind_covers_checks_the_years(tmp_path: Path):
    path = tmp_path / "wind.json"
    assert not batch._wind_covers(path, [2024])
    path.write_text(json.dumps({"days": [{"day": "2024-05-01"}]}), encoding="utf-8")
    assert batch._wind_covers(path, [2024])
    assert not batch._wind_covers(path, [2023, 2024])


def test_region_box_holds_every_cell_with_a_margin():
    box = era5_levels.region_box([(32.26, -94.57), (45.38, -79.07)], margin_deg=0.5)
    assert box == [45.5 + 0.5, -94.5 - 0.5, 32.25 - 0.5, -79.0 + 0.5]


def test_region_covers_checks_the_cell_and_the_hours(tmp_path):
    from datetime import UTC, datetime

    import xarray as xr

    times = np.array(["2023-01-04T19:00", "2023-01-05T20:00"], dtype="datetime64[ns]")
    ds = xr.Dataset(
        {"u": (("valid_time", "latitude", "longitude"), np.zeros((2, 2, 2)))},
        coords={"valid_time": times, "latitude": [32.5, 32.25], "longitude": [-94.75, -94.5]},
    )
    path = tmp_path / "us_2023-Q1.nc"
    ds.to_netcdf(path, engine="h5netcdf")
    have = [datetime(2023, 1, 4, 19, tzinfo=UTC)]
    assert era5_levels.region_covers(path, 32.26, -94.57, have)
    assert not era5_levels.region_covers(path, 40.0, -94.57, have)  # cell outside the box
    missing = [datetime(2023, 1, 6, 19, tzinfo=UTC)]
    assert not era5_levels.region_covers(path, 32.26, -94.57, missing)


def test_wind_covers_needs_every_cached_day(tmp_path: Path):
    path = tmp_path / "wind.json"
    path.write_text(json.dumps({"days": [{"day": "2024-05-01"}]}), encoding="utf-8")
    (tmp_path / "20240501_a.npz").touch()
    assert batch._wind_covers(path, [2024])
    (tmp_path / "20240502_b.npz").touch()
    assert not batch._wind_covers(path, [2024])
    (tmp_path / "20240502_b.npz").rename(tmp_path / "20230502_b.npz")
    assert batch._wind_covers(path, [2024])  # another year's patches do not matter


def test_null_region_files_come_first_and_groups_are_null_sites(tmp_path: Path):
    for n in ("eu_2024-Q1.nc", "nullalps_2024-Q1.nc", "us_2024-Q1.nc", "eu_2024-Q2.nc"):
        (tmp_path / n).touch()
    names = [p.name for p in era5_levels.region_files(2024, 1, tmp_path)]
    assert names == ["nullalps_2024-Q1.nc", "eu_2024-Q1.nc", "us_2024-Q1.nc"]
    from orbyt.modules.pollution_hunter import null_sites

    ids = {s["subject_id"] for s in json.loads(null_sites.OUT_JSON.read_text(encoding="utf-8"))}
    grouped = [i for g in era5_levels.NULL_GROUPS.values() for i in g["ids"]]
    assert len(grouped) == len(set(grouped)) and set(grouped) <= ids
    for g in era5_levels.NULL_GROUPS.values():
        assert g["levels_hpa"] == sorted(g["levels_hpa"], reverse=True)
