"""Tests for finishing the null test at 500 m. Every wind and estimate here is made up."""

from __future__ import annotations

import csv
import json
import shutil
import subprocess
import sys
from pathlib import Path

import numpy as np
import pytest

from orbyt.modules.pollution_hunter import extract, null_report, null_run, null_sites, observe
from orbyt.modules.pollution_hunter.config import load_config
from orbyt.sources import era5, era5_levels

SITES = json.loads(null_sites.OUT_JSON.read_text(encoding="utf-8"))
BY_ID = {s["subject_id"]: s for s in SITES}
DAYS = ("2024-02-03", "2024-05-03", "2024-08-03", "2024-11-03")
SEA_LEVEL_PA = 101_300.0


@pytest.fixture
def laptop(tmp_path: Path, monkeypatch):
    """data/ with the 100 m winds of the 20 sites, one day a quarter at 12 UTC, no wind files."""
    interim, regions = tmp_path / "interim", tmp_path / "era5_pl"
    regions.mkdir()
    cfg = load_config()["wind"]
    for s in SITES:
        sid = s["subject_id"]
        (interim / sid).mkdir(parents=True)
        rows = [
            era5.DayWind(d, "x", f"{d}T12:00:00Z", "solar-geometry", f"{d}T12:00:00Z", 3, 0, 3, 270)
            for d in DAYS
        ]
        era5.write_winds(era5.wind_path(interim, sid), sid, rows, cfg)
    monkeypatch.setattr(extract, "INTERIM_DIR", interim)
    monkeypatch.setattr(era5_levels, "REGION_DIR", regions)
    monkeypatch.setattr(null_run.gee, "init", lambda *a: None)
    return tmp_path


def surface(monkeypatch, pa: float) -> None:
    monkeypatch.setattr(
        era5, "sample_bands", lambda la, lo, hours, bands, cfg: dict.fromkeys(hours, (pa, 0.0))
    )


def write_nc(
    root: Path, name: str, quarter: int, ids: list[str], levels: list[int], u: float = 5.0
) -> Path:
    """A regional file with the cells of ``ids`` and the quarter's one hour, u the same all over."""
    import xarray as xr

    n, w, s, e = era5_levels.region_box([(BY_ID[i]["lat"], BY_ID[i]["lon"]) for i in ids])
    lats, lons = np.arange(n, s - 0.1, -0.25), np.arange(w, e + 0.1, 0.25)
    shape = (1, len(levels), len(lats), len(lons))
    dims = ("valid_time", "pressure_level", "latitude", "longitude")
    time = np.array([f"{DAYS[quarter - 1]}T12:00"], dtype="datetime64[ns]")
    ds = xr.Dataset(
        {k: (dims, np.full(shape, v, dtype="float32")) for k, v in (("u", u), ("v", 0.0))},
        coords={
            "valid_time": time,
            "pressure_level": np.array(levels, float),
            "latitude": lats,
            "longitude": lons,
        },
    )
    path = era5_levels.region_path(name, 2024, quarter, root / "era5_pl")
    ds.to_netcdf(path, engine="h5netcdf")
    return path


def write_group(root: Path, group: str, quarter: int) -> Path:
    g = era5_levels.NULL_GROUPS[group]
    levels = [p for p in g["levels_hpa"] if p != 725]  # what the CDS can return
    return write_nc(root, group, quarter, g["ids"], levels)


def test_a_missing_alpine_file_never_falls_back_to_the_european_one(laptop, monkeypatch):
    surface(monkeypatch, 80_000.0)
    eu = load_config()["wind"]["pressure_levels"]["eu_levels_hpa"]
    for q in (1, 2, 3, 4):
        write_nc(laptop, "eu", q, ["ph-null-07"], eu, u=9.0)
    for q in (1, 2, 3):
        write_group(laptop, "nullalps", q)
    with pytest.raises(RuntimeError, match="Q4: no nullalps file"):
        era5_levels.winds_500m("ph-null-07", log=lambda m: None)
    write_group(laptop, "nullalps", 4)
    path = era5_levels.winds_500m("ph-null-07", log=lambda m: None)
    assert [w.speed_ms for w in era5.read_winds(path)] == [5.0] * 4


def test_a_null_site_whose_target_is_below_the_levels_writes_nothing(laptop, monkeypatch):
    surface(monkeypatch, 80_000.0)  # target 745 hPa, the file stops at 850
    for q in (1, 2, 3, 4):
        write_nc(laptop, "eu", q, ["ph-null-01"], [1000, 925, 850])
    with pytest.raises(RuntimeError, match="under 850 hPa"):
        era5_levels.winds_500m("ph-null-01", log=lambda m: None)
    assert not era5.wind_path(extract.INTERIM_DIR, "ph-null-01", "500m").exists()
    surface(monkeypatch, SEA_LEVEL_PA)
    assert era5_levels.winds_500m("ph-null-01", log=lambda m: None).exists()


def test_other_subjects_do_not_read_the_null_files(laptop, monkeypatch):
    surface(monkeypatch, SEA_LEVEL_PA)
    site = BY_ID["ph-null-12"]
    sid = "ph-us-test"
    monkeypatch.setattr(
        extract, "load_subject", lambda i: extract.Subject(i, "t", site["lat"], site["lon"])
    )
    shutil.copytree(extract.INTERIM_DIR / "ph-null-12", extract.INTERIM_DIR / sid)
    for q in (1, 2, 3, 4):
        write_group(laptop, "nulleast", q)
        write_nc(laptop, "us", q, ["ph-null-12"], [1000, 950, 900], u=7.0)
    path = era5_levels.winds_500m(sid, log=lambda m: None)
    assert {w.speed_ms for w in era5.read_winds(path)} == {7.0}


def test_file_problem_finds_missing_levels_hours_gaps_and_broken_files(laptop):
    path = write_group(laptop, "nullalps", 1)
    assert null_run.file_problem(path, "nullalps", 1) is None
    assert "every hour" in null_run.file_problem(path, "nullalps", 2)
    ids = era5_levels.NULL_GROUPS["nullalps"]["ids"]
    path = write_nc(laptop, "nullalps", 1, ids, [875, 850])
    assert "lacks the levels [700" in null_run.file_problem(path, "nullalps", 1)
    levels = [875, 850, 825, 800, 775, 750, 700]
    path = write_nc(laptop, "nullalps", 1, ids, levels, u=float("nan"))
    assert "gaps" in null_run.file_problem(path, "nullalps", 1)
    path.write_bytes(b"half a file")
    assert "cannot be read" in null_run.file_problem(path, "nullalps", 1)


def test_the_dry_run_prints_the_request_that_is_sent(laptop, monkeypatch, capsys):
    import cdsapi

    monkeypatch.setattr(null_run, "missing_inputs", lambda: [])
    for group in era5_levels.NULL_GROUPS:
        for q in (1, 2, 3):
            write_group(laptop, group, q)
    for q in (4,):
        write_group(laptop, "nulleast", q)
        write_group(laptop, "nullwest", q)
    before = sorted(laptop.rglob("*"))
    assert null_run.check()
    printed = capsys.readouterr().out
    assert "1 of 12 wind files to download" in printed
    assert sorted(laptop.rglob("*")) == before

    sent = []

    class FakeClient:
        def __init__(self, **kw):
            pass

        def retrieve(self, dataset, request, target):
            sent.append(request)
            Path(target).write_bytes(b"x")

    monkeypatch.setattr(cdsapi, "Client", FakeClient)
    # fetch_region keeps the folder it was defined with, so give it this one
    real = era5_levels.fetch_region
    monkeypatch.setattr(
        era5_levels, "fetch_region", lambda *a, **k: real(*a, raw_dir=laptop / "era5_pl", **k)
    )
    era5_levels.fetch_null_region(["nullalps"], log=lambda m: None)
    assert len(sent) == 1  # the three files that exist are not asked for again
    assert json.dumps(sent[0]) in printed


def test_field_counts_stay_under_the_largest_accepted_request(laptop, monkeypatch):
    # hours from the November log
    hours = {"nullalps": [11, 12, 13], "nulleast": [17, 18, 19, 20], "nullwest": [20, 21, 22]}
    real = era5_levels.null_points_hours
    monkeypatch.setattr(era5_levels, "null_points_hours", lambda g: (real(g)[0], hours[g]))
    boxes = {
        "nullalps": [47.75, 6.75, 45.25, 10.0],
        "nulleast": [47.25, -92.5, 41.0, -70.75],
        "nullwest": [46.5, -124.25, 36.5, -112.0],
    }
    fields = {}
    for g, box in boxes.items():
        req = null_run.request_for(g, 4)
        assert req["area"] == box  # the November boxes, so the 7 files on disk stay valid
        fields[g] = null_run.n_fields(req)
    assert fields == {"nullalps": 4464, "nulleast": 5208, "nullwest": 6138}
    assert max(fields.values()) < 9114


class FakeProc:
    def __init__(self, code: int):
        self.returncode = code

    def poll(self):
        return self.returncode


def test_fetch_restarts_a_group_that_dies_and_keeps_its_files(laptop, monkeypatch):
    for group in ("nulleast", "nullwest"):
        for q in (1, 2, 3, 4):
            write_group(laptop, group, q)
    calls = []

    def start(module, args, out):
        calls.append(args)
        out.write_text("ConnectionError: gone\n", encoding="utf-8")
        for q in (1, 2) if len(calls) == 1 else (3, 4):
            write_group(laptop, "nullalps", q)
        return FakeProc(1 if len(calls) == 1 else 0)

    null_run.fetch(start, sleep=lambda s: None)
    assert calls == [["--null-region", "nullalps"]] * 2
    text = (null_run.log_dir() / "null_run.txt").read_text(encoding="utf-8")
    assert "ConnectionError: gone" in text and "all 4 files are in" in text


def test_fetch_gives_up_loudly(laptop, monkeypatch):
    def start(module, args, out):
        out.write_text("401 Unauthorized\n", encoding="utf-8")
        return FakeProc(1)

    with pytest.raises(null_run.Failed, match="nullalps.*nulleast.*nullwest"):
        null_run.fetch(start, sleep=lambda s: None)


def test_a_batch_that_hangs_is_killed_and_started_again(laptop, monkeypatch):
    procs = []

    def start(module, args, out):
        out.write_text("--- 1/20\n", encoding="utf-8")
        code = "import time; time.sleep(600)" if not procs else "pass"
        procs.append(subprocess.Popen([sys.executable, "-c", code]))
        if len(procs) == 2:
            procs[1].wait()
        return procs[-1]

    null_run.estimate(start, sleep=lambda s: None)
    assert len(procs) == 2 and procs[0].returncode != 0


def write_estimates(interim: Path, passing: tuple[str, ...] = (), level: str = "500m") -> None:
    for s in SITES:
        sid = s["subject_id"]
        for lv in ("100m", level):
            doc = {
                "method": load_config()["method_version"],
                "wind_level": lv,
                "gates_failed": [] if sid in passing and lv == level else ["poor_fit"],
                "days": {"used": 80, "cached": 100, "dropped": {"no_wind": 0, "calm": 20}},
                "observed": {"nox_t_yr": 100.0},
            }
            path = interim / sid / observe.estimate_name(2024, level=lv)
            path.write_text(json.dumps(doc), encoding="utf-8")


@pytest.mark.parametrize(("passing", "word"), [((), "PASS"), (("ph-null-05",), "FAIL")])
def test_the_500m_report_goes_next_to_the_published_one(laptop, passing, word):
    out = laptop / "out"
    write_estimates(extract.INTERIM_DIR, passing)
    assert null_report.write_report(2024, "500m", out=out) == 0
    assert sorted(p.name for p in out.iterdir()) == ["null_test_500m.csv", "null_test_500m.md"]
    text = (out / "null_test_500m.md").read_text(encoding="utf-8")
    assert f"**{word}** by the criteria" in text
    assert f"false positives) | 0 | {len(passing)} |" in text
    assert "| sites that fail poor_fit | 16 |" in text  # the published 100 m count


@pytest.mark.parametrize(
    ("change", "why"),
    [
        (None, "no estimate-2024-500m.json"),
        ({"method": "ph-emg-1.1"}, "made with ph-emg-1.1"),
        ({"days": {"used": 70, "cached": 100, "dropped": {"no_wind": 3}}}, "3 days without wind"),
        ({"days": {"used": 70, "cached": 90, "dropped": {"no_wind": 0}}}, "90 days, 100 at"),
    ],
)
def test_an_incomplete_run_writes_no_report(laptop, capsys, change, why):
    write_estimates(extract.INTERIM_DIR)
    path = extract.INTERIM_DIR / "ph-null-09" / observe.estimate_name(2024, level="500m")
    doc = json.loads(path.read_text(encoding="utf-8"))
    path.unlink()
    if change:
        path.write_text(json.dumps(doc | change), encoding="utf-8")
    assert null_report.write_report(2024, "500m", out=laptop / "out") == 1
    assert f"ph-null-09: {why}" in capsys.readouterr().out
    assert not (laptop / "out").exists()


def test_the_published_100m_table_still_renders_the_same():
    with (null_report.OUT_DIR / "null_test.csv").open(newline="", encoding="utf-8") as fh:
        rows = list(csv.DictReader(fh))
    for r in rows:
        r["est_t_yr"] = float(r["est_t_yr"])
        r["n_gates_failed"] = int(r["n_gates_failed"])
        r["passes_all_gates"] = r["passes_all_gates"] == "True"
    text = (null_report.OUT_DIR / "null_test.md").read_text(encoding="utf-8")
    assert null_report.report_markdown(rows, 2024, "100m") == text


def test_upper_bound_matches_the_published_14_percent():
    assert round(100 * null_report.upper_bound_95(0, 20)) == 14
