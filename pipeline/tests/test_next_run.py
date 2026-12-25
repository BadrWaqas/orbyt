"""The next science run: sites chosen by rule, wind files, the 40% rule, and a rehearsal."""

import json
import math
from datetime import UTC, date, datetime, timedelta

import duckdb
import numpy as np
import pytest

from orbyt.modules.pollution_hunter import (
    compare,
    config,
    eu_run,
    eu_set,
    evidence,
    extract,
    next_run,
    next_sites,
    null_run,
    null_sites,
    observe,
    validation_set,
    windows,
)
from orbyt.modules.pollution_hunter.config import load_config
from orbyt.sources import campd, era5, era5_levels, gee


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


# --- Selection -----------------------------------------------------------------------------


def candidate(**kw):
    row = {
        "subject_anchor": "reg-1", "name": "Plant", "city": "Town", "country": "Spain",
        "lat": 40.0, "lon": 0.0, "year": 2024, "n_facilities": 1, "reported_t": 7000.0,
        "flag_sources": False, "flag_city_near": False, "flag_city_far": False,
        "flag_hotspot": True, "nearest_big_city": "", "hotspot_ratio": 0.5,
    }  # fmt: skip
    return {**row, **kw}


@pytest.mark.parametrize(
    ("change", "why"),
    [
        ({}, None),
        ({"flag_city_far": True}, None),
        ({"flag_city_near": True}, "fails the sources or city_near check"),
        ({"flag_sources": True}, "fails the sources or city_near check"),
        ({"reported_t": 5999.0}, "under 6,000 t"),
        ({"year": 2022}, "last register year 2022"),
        ({"lon": -40.0}, "outside the wind files on disk"),
    ],
)
def test_europe_selection_follows_the_written_rule(change, why):
    site = next_sites.rank_europe([candidate(**change)], load_config())[0]
    assert site["selected"] is (why is None)
    assert site["left_out_because"] == ([] if why is None else [why])


def test_the_committed_europe_list_obeys_the_rule_and_holds_no_site_already_run():
    done = {s["subject_id"] for s in read(eu_set.SUBJECTS_JSON)}
    sites = read(next_sites.EUROPE_JSON)
    assert not done & {s["subject_id"] for s in sites}
    chosen = next_run.europe_sites()
    assert len(chosen) == 9
    for s in chosen:
        assert set(s["failed_checks"]) <= {"city_far", "hotspot"} and s["failed_checks"]
        assert s["footprint_t"] >= 6000


def test_pass_rates_come_from_the_sites_already_run():
    rows = next_sites.tested(load_config())
    assert len(rows) == 96
    table = next_sites.pass_table(rows)
    assert table["city_far or hotspot", "6,000 t or more"]["passed"] == 1
    assert table["city_far or hotspot", "6,000 t or more"]["n"] == 11
    assert sum(c["passed"] for c in table.values()) == 12


def test_a_low_measured_share_is_forgiven_only_where_a_whole_state_has_none(tmp_path, monkeypatch):
    monkeypatch.setattr(extract, "MORE_US_PLANTS", tmp_path / "more.json")
    base = candidate(
        flag_hotspot=False, isolated=True, good_monitors=False, own_detectable=True,
        nox_t_2023=7000.0, nox_t_2024=7000.0, measured_share_2023=0.0, measured_share_2024=0.0,
        op_gap_2023=0.0, op_gap_2024=0.0, plant_ids="1",
    )  # fmt: skip
    rows = [
        {**base, "subject_anchor": "1", "city": "A, MT"},
        {**base, "subject_anchor": "2", "city": "B, PA"},
        {**base, "subject_anchor": "3", "city": "C, MT", "op_gap_2024": 0.05},
        {**base, "subject_anchor": "4", "city": "D, MT", "isolated": False},
    ]
    assert [c["subject_id"] for c in next_sites.more_us_plants(rows, {"MT"}, load_config())] == [
        "ph-us-1"
    ]


def test_the_added_plants_can_be_looked_up_and_are_not_in_the_first_validation():
    first = {p["subject_id"] for p in read(validation_set.PLANTS_JSON)}
    more = read(extract.MORE_US_PLANTS)
    assert not first & {p["subject_id"] for p in more}
    assert extract.load_subject("ph-us-6076").name == "Colstrip"
    assert all(p["tier"] == 1 and p["flags_failed"] == [] for p in more)


def test_us_site_years_take_the_size_of_that_year_and_never_the_first_66():
    plants = [{"subject_id": "ph-us-2167"}, {"subject_id": "ph-us-6076"}]
    totals = {
        ("ph-us-2167", 2023): (9000, 0), ("ph-us-2167", 2025): (6000, 0),
        ("ph-us-6076", 2023): (7849, 0), ("ph-us-6076", 2024): (5999, 0),
        ("ph-us-6076", 2025): (8000, 0.02),
    }  # fmt: skip

    def total(plant, year):
        return totals.get((plant["subject_id"], year), (0, 0))

    got = next_run.us_site_years(plants, [2023, 2024, 2025], load_config(), total)
    assert [(c["plant"]["subject_id"], c["year"]) for c in got] == [
        ("ph-us-2167", 2025),
        ("ph-us-6076", 2023),
    ]


# --- Wind files ----------------------------------------------------------------------------


def test_every_plant_is_inside_its_wind_box_and_no_request_is_refused_for_size():
    for p in next_run.us_plants():
        group = next_run.group_of(p)
        north, west, south, east = era5_levels.region_box(next_run.region_points(group))
        assert south <= round(p["lat"] * 4) / 4 <= north
        assert west <= round(p["lon"] * 4) / 4 <= east
    for group in ("us", "uswest"):
        req = next_run.request_for(group, 2025, 1, next_run.CHECK_HOURS[group])
        assert null_run.n_fields(req) <= 9114  # the largest the CDS has accepted


def test_a_fetch_that_ends_early_is_started_again(tmp_path, monkeypatch):
    monkeypatch.setattr(extract, "INTERIM_DIR", tmp_path)
    monkeypatch.setattr(next_run, "wind_path", lambda g, y, q: tmp_path / f"{g}{y}{q}.nc")
    monkeypatch.setattr(next_run, "wind_files", lambda chosen: [("us", 2025, 1), ("us", 2025, 2)])
    monkeypatch.setattr(next_run, "wind_hours", lambda *a: [18])
    monkeypatch.setattr(null_run, "MAX_TRIES", 2)
    calls = []

    class Proc:
        returncode = 1

        def poll(self):
            return 1

    def start(spec, hours, out):
        calls.append(spec)
        if spec[2] == 1 and calls.count(spec) == 2:
            (tmp_path / "us20251.nc").write_text("x")
        return Proc()

    never = next_run.fetch_winds([], start=start, sleep=lambda s: None)
    assert never == ["us20252.nc"]
    assert calls == [("us", 2025, 1)] * 2 + [("us", 2025, 2)] * 2


def test_a_lost_connection_gets_another_try_and_a_bad_site_does_not_stop_the_rest(
    tmp_path, monkeypatch
):
    monkeypatch.setattr(extract, "INTERIM_DIR", tmp_path)
    seen = []

    def work(name):
        seen.append(name)
        if name == "bad" or seen.count(name) == 1:
            raise TimeoutError("no answer")

    assert next_run._each([("bad", "bad"), ("slow", "slow")], work, 3) == [
        "bad: TimeoutError: no answer"
    ]
    assert seen == ["bad"] * 3 + ["slow"] * 2


def test_the_verdict_preview_reads_1_3_and_writes_only_its_copy(tmp_path, monkeypatch, method):
    method("ph-emg-1.3")
    monkeypatch.setattr(extract, "INTERIM_DIR", tmp_path)
    monkeypatch.setattr(compare.cities_src, "load_cities", lambda *a: None)
    monkeypatch.setattr(compare.eea, "WAREHOUSE_DIR", tmp_path)
    con = duckdb.connect(str(tmp_path / "orbyt.duckdb"))
    con.execute("create table facilities (facility_id varchar, name varchar, city varchar, "
                "country varchar, sector varchar, lon double, lat double)")  # fmt: skip
    con.execute("create table reported (facility_id varchar, year int, release_t double)")
    con.close()
    for s in read(eu_set.SUBJECTS_JSON):
        for y in (2023, 2024):
            folder = tmp_path / s["subject_id"]
            folder.mkdir(exist_ok=True)
            tonnes = s["latest_footprint_t"]
            (folder / observe.estimate_name(y)).write_text(json.dumps({
                "method": "ph-emg-1.3", "gates_failed": [], "days": {"used": 90},
                "observed": {"nox_t_yr": tonnes, "lo": tonnes * 0.8, "hi": tonnes * 1.2,
                             "lifetime_h": 3.0},
            }))  # fmt: skip
    before = evidence.FINDINGS.read_bytes()
    lines = next_run.verdict_lines()
    assert len(lines) == 3 + 15
    assert all("consistent" in line for line in lines[3:])
    assert evidence.FINDINGS.read_bytes() == before


# --- The 40% rule --------------------------------------------------------------------------


def rows_with_excess(excess, n, boot=0.2):
    """n estimates whose log scatter beyond the bootstrap is exactly ``excess``."""
    lr = np.array([1.0, -1.0] * (n // 2) + [0.0] * (n % 2))
    lr *= math.hypot(excess, boot) / lr.std(ddof=1)
    half = 1.96 * boot
    return [
        {"est_t_yr": 1e4 * math.exp(x), "lo": 1e4 * math.exp(x - half),
         "hi": 1e4 * math.exp(x + half), "v2_fp_ref_t_yr": 1e4}
        for x in lr
    ]  # fmt: skip


@pytest.mark.parametrize(
    ("excess", "n", "call", "value"),
    [
        (0.44, 8, "wider", 0.45),
        (0.62, 14, "wider", 0.65),
        (0.36, 14, "unchanged", 0.40),
        (0.33, 14, "unchanged", 0.40),
        (0.29, 14, "narrower", 0.35),
        (0.10, 14, "narrower", 0.35),
        (0.10, 11, "unchanged", 0.40),
    ],
)
def test_the_40_percent_rule(excess, n, call, value):
    rows = rows_with_excess(excess, n)
    out = next_run.u_sys_outcome(rows, rows, load_config())
    assert (out["call"], out["u_sys"]) == (call, value)


def test_the_added_plants_cannot_lower_the_figure_on_their_own():
    good, coded = rows_with_excess(0.1, 14), rows_with_excess(0.38, 8)
    assert next_run.u_sys_outcome(good, coded, load_config())["call"] == "unchanged"


# --- Rehearsal: the whole run on made-up data ----------------------------------------------


@pytest.fixture
def world(tmp_path, monkeypatch, method):
    """A laptop with one site of each kind, made-up patches, and no network."""
    method("ph-emg-1.2")  # restored by the fixture whatever the run sets
    interim, raw = tmp_path / "interim", tmp_path / "pl"
    raw.mkdir()
    for mod, name, value in (
        (extract, "INTERIM_DIR", interim),
        (eu_run, "LOG", interim / "log.jsonl"),
        (era5_levels, "REGION_DIR", raw),
        (null_run, "RETRY_S", 0),
        (null_run, "POLL_S", 0.01),
        (null_run, "HEARTBEAT_S", 1e9),
        (next_run, "LOCK_PORT", 47199),
        (gee, "init", lambda *a: None),
        (gee, "set_deadline", lambda s: None),
        (next_run, "verdict_lines", lambda: ["(verdicts)"]),
    ):
        monkeypatch.setattr(mod, name, value)
    monkeypatch.setenv("CDSAPI_KEY", "made-up")

    # One subject per list, so the rehearsal stays short.
    for mod, name, keep in (
        (validation_set, "PLANTS_JSON", ["ph-us-2167"]),
        (null_sites, "OUT_JSON", ["ph-null-01"]),
        (next_sites, "EUROPE_JSON", ["ph-eu-dd8199b7"]),
        (extract, "MORE_US_PLANTS", ["ph-us-6076"]),
    ):
        rows = [r for r in read(getattr(mod, name)) if r["subject_id"] in keep]
        path = tmp_path / f"{name}-{keep[0]}.json"
        path.write_text(json.dumps(rows), encoding="utf-8")
        monkeypatch.setattr(mod, name, path)
    monkeypatch.setattr(eu_run, "subject_ids", lambda: ["ph-eu-12a5336d"])
    spots = {
        "ph-eu-12a5336d": (35.0, 26.1), "ph-eu-dd8199b7": (28.97, -13.54),
        "ph-us-2167": (36.5, -89.6), "ph-us-6076": (45.9, -106.6), "ph-null-01": (32.9, 13.2),
    }  # fmt: skip
    monkeypatch.setattr(extract, "load_subject", lambda i: extract.Subject(i, i, *spots[i]))
    monkeypatch.setattr(extract, "WAREHOUSE_DB", tmp_path / "register.duckdb")
    con = duckdb.connect(str(tmp_path / "register.duckdb"))
    con.execute("create table facilities (facility_id varchar, name varchar, city varchar, "
                "country varchar, sector varchar, lon double, lat double)")  # fmt: skip
    con.execute("create table reported (facility_id varchar, year int, release_t double)")
    con.close()

    cfg = load_config()
    fast = {**cfg["observe"], "n_boot": 60}
    real_load = config.load_config.__wrapped__

    def load(path=config.CONFIG_PATH):
        out = real_load(path)
        return {**out, "observe": fast}

    monkeypatch.setattr(observe, "load_config", load)
    monkeypatch.setattr(windows, "load_config", load)
    monkeypatch.setattr(observe, "reported_tonnes", lambda i, **k: None)

    def flux(subject, days, *a):
        t, yr = observe.grid(fast["travel_hours"]), observe.grid(fast["crosswind_km"])
        rng = np.random.default_rng(len(days))
        out = rng.normal(0, 1e-6, (len(days), len(yr), len(t)))
        out[:, 30:51, 20:] += 5.0 * np.exp(-t[20:] / 3) / 42000
        out[::10] = np.nan  # one blind day in ten
        return out

    monkeypatch.setattr(observe, "daily_fluxes", flux)

    def patches(subject, start, end, out_dir, log, **kw):
        folder = out_dir / subject.subject_id
        folder.mkdir(parents=True, exist_ok=True)
        ops, day = [], start
        while day < end:
            (folder / f"{day:%Y%m%d}_img.npz").touch()
            ms = int(datetime(day.year, day.month, day.day, 12, tzinfo=UTC).timestamp() * 1000)
            ops.append({"image_id": "img", "start_ms": ms, "end_ms": None, "sza": 1.0,
                        "vza": 1.0, "saa": 1.0, "valid_frac": 1.0})  # fmt: skip
            day += timedelta(days=8)
        (folder / f"overpasses_{start}_{end}.json").write_text(json.dumps({"overpasses": ops}))

    def wind_rows(sid, years=None):
        hour = 20 if "-us-" in sid else 12
        days = sorted({p.name[:8] for p in (interim / sid).glob("*.npz")})
        return [
            era5.DayWind(d, "img", f"{d}T{hour}:30:00Z", "solar-geometry", f"{d}T{hour}:00:00Z",
                         3.0, 4.0, 5.0, 270.0)
            for d in (f"{x[:4]}-{x[4:6]}-{x[6:]}" for x in days)
            if years is None or int(d[:4]) in years
        ]  # fmt: skip

    def winds(sid, out_dir=None, log=print, level="100m", years=None, **kw):
        rows = wind_rows(sid, years)
        if level == "500m" and "-us-" in sid:
            for w in rows:
                q = (int(w.day[5:7]) - 1) // 3 + 1
                group = "us" if sid == "ph-us-2167" else "uswest"
                if not next_run.wind_path(group, int(w.day[:4]), q).exists():
                    raise RuntimeError(f"{w.day} has no wind file")
        return era5.write_winds(era5.wind_path(interim, sid, level), sid, rows,
                                load_config()["wind"], {"level": level})  # fmt: skip

    monkeypatch.setattr(extract, "extract_subject", patches)
    monkeypatch.setattr(era5, "winds_for_subject", winds)
    monkeypatch.setattr(
        era5_levels, "winds_500m", lambda s, out_dir=None, **kw: winds(s, level="500m", **kw)
    )

    # EPA hours and totals, and the inventory.
    warehouse = tmp_path / "warehouse"
    warehouse.mkdir()
    monkeypatch.setattr(campd, "WAREHOUSE_DIR", warehouse)
    monkeypatch.setattr(campd, "RAW_DIR", tmp_path)

    def annual(path, years):
        path.parent.mkdir(parents=True, exist_ok=True)
        rows = ",".join(f"({p}, {y}, 9000.0, 0, 100.0)" for p in (2167, 6076) for y in years)
        duckdb.sql(
            "copy (select * from (values " + rows + ") t(plant_id_eia, year, nox_t, "
            f"operating_nox_missing, unit_hours_operating)) to '{path}' (format parquet)"
        )

    def hourly(years):
        path = tmp_path / f"hourly_{years[0]}.parquet"
        duckdb.sql(
            f"copy (select 2167 plant_id_eia, timestamp '{years[0]}-01-01 20:00' "
            "+ to_months(cast(i as int)) hour_utc, 100.0 nox_mass_lbs from range(12) r(i)) "
            f"to '{path}' (format parquet)"
        )
        return path

    monkeypatch.setattr(campd, "hourly_path", lambda y=campd.YEARS, *a: tmp_path / f"hourly_{y[0]}.parquet")  # fmt: skip # noqa: E501
    monkeypatch.setattr(campd, "fetch_hourly", hourly)
    monkeypatch.setattr(campd, "write_annual", lambda d, y: annual(d / "campd_annual.parquet", y))
    annual(warehouse / "campd_annual.parquet", (2023, 2024))
    hourly((2023, 2024))
    monkeypatch.setattr(next_run.nei, "csv_path", lambda: warehouse)
    fp = {"unmonitored_t": 100.0, "largest": [], "power_gap_t": 0.0}
    rows_fn = next_run.us_rows
    monkeypatch.setattr(
        next_run, "us_rows", lambda: rows_fn(lambda e, r: {p["subject_id"]: fp for p in e})
    )
    for y in (2023, 2024):
        for q in (1, 2, 3, 4):
            (raw / f"eu_{y}-Q{q}.nc").touch()
            (raw / f"us_{y}-Q{q}.nc").touch()

    # What the first runs left behind, all of it from method 1.2.
    first = {"ph-eu-12a5336d": (date(2022, 7, 1), date(2024, 11, 6), []),
             "ph-us-2167": (date(2023, 1, 1), date(2025, 1, 1), [2023, 2024]),
             "ph-null-01": (date(2024, 1, 1), date(2025, 1, 1), [2024])}  # fmt: skip
    quiet = {"log": lambda m: None}
    for sid, (a, b, years) in first.items():
        patches(extract.load_subject(sid), a, b, interim, None)
        for level in ("100m", "500m"):
            winds(sid, level=level)
            for y in years:
                observe.observe_subject(sid, interim, year=y, level=level, **quiet)
    eu_run.estimate_subject("ph-eu-12a5336d", interim, **quiet)
    return interim, raw


def test_rehearsal_stalls_resumes_and_leaves_1_2_alone(world, monkeypatch, capsys):
    interim, raw = world
    before = {p: p.read_bytes() for p in interim.rglob("*") if p.name.startswith(("est", "rol"))}
    config.use_method("ph-emg-1.3")
    assert next_run.check(next_run.STEPS), capsys.readouterr().out
    assert not list(interim.rglob("*v1.3*"))  # the dry run writes nothing

    arrive = {"on": False}

    class Proc:
        returncode = 1

        def poll(self):
            return 1

    def start(spec, hours, out):
        assert hours == [20]
        if arrive["on"] or spec[1] == 2023:
            next_run.wind_path(*spec).touch()
        return Proc()

    monkeypatch.setattr(null_run, "MAX_TRIES", 2)
    fetch = next_run.fetch_winds
    monkeypatch.setattr(
        next_run, "fetch_winds", lambda c: fetch(c, start=start, sleep=lambda s: None)
    )

    # The queue stalls after 2023. What can be done is done, and the run says what is missing.
    with pytest.raises(null_run.Failed, match="never came"):
        next_run.run(next_run.STEPS)
    assert (interim / "ph-us-6076" / "estimate-2023-500m-v1.3.json").exists()
    assert not (interim / "ph-us-6076" / "estimate-2025-500m-v1.3.json").exists()
    text = (interim / "next_run" / "report.md").read_text(encoding="utf-8")
    assert "No answer on the 40% yet" in text and "## Missing" in text

    # The same command later finishes it, without doing the finished estimates again.
    done = {p: p.stat().st_mtime_ns for p in interim.rglob("estimate-*-v1.3.json")}
    arrive["on"] = True
    next_run.run(next_run.STEPS)
    assert all(p.stat().st_mtime_ns == t for p, t in done.items())
    for sid, year in (("ph-us-6076", 2025), ("ph-us-2167", 2025), ("ph-eu-dd8199b7", 2024)):
        assert read(interim / sid / f"estimate-{year}-500m-v1.3.json")["method"] == "ph-emg-1.3"
    text = (interim / "next_run" / "report.md").read_text(encoding="utf-8")
    assert "By the rule fixed before the run" in text and "## Missing" not in text
    assert {p: p.read_bytes() for p in before} == before


def test_the_run_refuses_to_start_without_its_inputs(tmp_path, monkeypatch, method):
    method("ph-emg-1.3")
    monkeypatch.setattr(extract, "INTERIM_DIR", tmp_path)
    assert next_run.check(("europe",)) is False
    with pytest.raises(null_run.Failed, match="missing inputs"):
        next_run.run(("method",))
