"""The next science run: method 1.3 beside 1.2, new European sites, more US plants.

    uv run python -m orbyt.modules.pollution_hunter.next_run --check
    uv run python -m orbyt.modules.pollution_hunter.next_run

``--check`` is the dry run: which inputs are there, which sites and years, which wind files are
missing and the request of each. Nothing is sent, downloaded or written. Without it the steps run
in this order, in the foreground:

  method  the 15 European subjects, 33 US footprints and 20 empty sites again with method 1.3,
          from the patches and winds on disk. No network.
  europe  the sites of next_europe_sites.json, 2023 and 2024. Earth Engine, no wind queue.
  us      the isolated US footprints in the years their monitors reach the size, 2025 included.
          Earth Engine, the EPA hours of 2025, and the CDS wind queue.
  report  ``data/interim/next_run/report.md``.

Nothing that is published is touched: method 1.3 has its own file names, and the report and the
new sites stay under ``data/interim``, which git ignores. docs/next-run.md has the plan, the rules
fixed in advance and what to do afterwards.

Resumable: run the same command again. Patches, winds, wind files and estimates that exist are
kept. It ends with 0 only when every step asked for is complete.
"""

from __future__ import annotations

import argparse
import json
import math
import os
import shutil
import socket
import subprocess
import time
from datetime import UTC, date, datetime
from pathlib import Path
from typing import Any

import duckdb

from orbyt.modules.pollution_hunter import (
    batch,
    compare,
    config,
    eu_run,
    eu_set,
    evidence,
    extract,
    next_sites,
    null_run,
    null_sites,
    observe,
    validate,
    validation_set,
    windows,
)
from orbyt.modules.pollution_hunter.config import load_config
from orbyt.modules.pollution_hunter.grids import CALL_DEADLINE_S
from orbyt.sources import campd, era5, era5_levels, gee, nei

STEPS = ("method", "europe", "us", "report")
LEVEL = "500m"
OLD, LOCK_PORT = "ph-emg-1.2", 47125
QUARTERS = (1, 2, 3, 4)
NET_TRIES = 3
# UTC hours of the passes, as the 100 m winds of the first US run had them, for --check only.
# The run reads them from the winds. West: a pass at 13:30 solar time, 7 to 7.5 h behind UTC,
# with an hour either side.
CHECK_HOURS = {"us": [18, 19, 20, 21], "uswest": [19, 20, 21, 22]}


def run_dir() -> Path:
    return extract.INTERIM_DIR / "next_run"


def log(message: str) -> None:
    line = f"{datetime.now().isoformat(timespec='seconds')} {message}"
    print(line, flush=True)
    run_dir().mkdir(parents=True, exist_ok=True)
    with (run_dir() / "next_run.txt").open("a", encoding="utf-8") as fh:
        fh.write(line + "\n")


def _read(path: Path) -> Any:
    return json.loads(path.read_text(encoding="utf-8"))


# --- Which sites and years -----------------------------------------------------------------


def europe_sites() -> list[dict[str, Any]]:
    return [s for s in _read(next_sites.EUROPE_JSON) if s["selected"]]


def us_plants() -> list[dict[str, Any]]:
    """The isolated US footprints: tier 1 of the validation, then the ones added for this run."""
    first = [p for p in _read(validation_set.PLANTS_JSON) if p["tier"] == 1]
    return first + _read(extract.MORE_US_PLANTS)


def annual_file(year: int) -> Path:
    """Monitor totals. 2025 gets a file of its own, the one of 2023 and 2024 is not rewritten."""
    if year in campd.YEARS:
        return campd.WAREHOUSE_DIR / "campd_annual.parquet"
    return run_dir() / str(year) / "campd_annual.parquet"


def hourly_file(year: int) -> Path:
    return campd.hourly_path(campd.YEARS if year in campd.YEARS else (year,))


def footprint_year(plant: dict[str, Any], year: int) -> tuple[float, float]:
    """(t NOx of the monitors, worst share of operating hours without a value) of one year."""
    ids = ",".join(str(int(i)) for i in plant["plant_ids_eia"])
    path = str(annual_file(year)).replace("\\", "/")
    row = (
        duckdb.connect()
        .execute(
            f"select sum(nox_t), max(operating_nox_missing / nullif(unit_hours_operating, 0)) "
            f"from read_parquet('{path}') where year = {int(year)} and plant_id_eia in ({ids})"
        )
        .fetchone()
    )
    return float(row[0] or 0.0), float(row[1] or 0.0)


def us_site_years(
    plants: list[dict[str, Any]], years: list[int], cfg: dict[str, Any], totals=footprint_year
) -> list[dict[str, Any]]:
    """Every plant and year of the rule: monitors at the size or above, with almost no gaps, and
    not one of the 66 estimates of the first validation."""
    first = {p["subject_id"] for p in _read(validation_set.PLANTS_JSON)}
    out = []
    for p in plants:
        for y in years:
            if p["subject_id"] in first and y in cfg["validation"]["years"]:
                continue
            tonnes, gap = totals(p, y)
            if (
                tonnes >= cfg["candidates"]["reliable_min_t"]
                and gap <= cfg["validation"]["max_operating_gap"]
            ):
                out.append({"plant": p, "year": y, "monitors_t": tonnes})
    return out


# --- Wind files ----------------------------------------------------------------------------


def us_box() -> tuple[float, float, float, float]:
    plants = _read(validation_set.PLANTS_JSON)
    return tuple(era5_levels.region_box([(p["lat"], p["lon"]) for p in plants]))


def group_of(plant: dict[str, Any]) -> str:
    """``us`` when the box of the first US run holds the plant's cell, else ``uswest``."""
    north, west, south, east = us_box()
    lat, lon = round(plant["lat"] * 4) / 4, round(plant["lon"] * 4) / 4
    return "us" if south <= lat <= north and west <= lon <= east else "uswest"


def region_points(group: str) -> list[tuple[float, float]]:
    """The places a wind box is drawn around. Fixed lists, so a file never depends on which
    plants reached the size: the 33 plants of the first run, or every added plant west of them."""
    if group == "us":
        rows = _read(validation_set.PLANTS_JSON)
    else:
        rows = [p for p in _read(extract.MORE_US_PLANTS) if group_of(p) == "uswest"]
    return [(p["lat"], p["lon"]) for p in rows]


def region_levels(group: str) -> list[int]:
    cfg = load_config()
    if group == "us":
        return cfg["wind"]["pressure_levels"]["levels_hpa"]
    return cfg["next_run"]["west_levels_hpa"]


def wind_files(chosen: list[dict[str, Any]]) -> list[tuple[str, int, int]]:
    """(group, year, quarter) of every wind file the site years need, in the order asked for."""
    need = {(group_of(c["plant"]), c["year"]) for c in chosen}
    return [(g, y, q) for g, y in sorted(need, key=lambda k: (k[1], k[0])) for q in QUARTERS]


def wind_path(group: str, year: int, quarter: int) -> Path:
    return era5_levels.region_path(group, year, quarter, era5_levels.REGION_DIR)


def wind_hours(group: str, year: int, chosen: list[dict[str, Any]]) -> list[int]:
    """Every ERA5 hour that the 100 m winds of the chosen plants use, in that year."""
    hours = set()
    for c in chosen:
        if group_of(c["plant"]) == group and c["year"] == year:
            sid = c["plant"]["subject_id"]
            for w in era5.read_winds(era5.wind_path(extract.INTERIM_DIR, sid)):
                if w.era5_hour_utc.startswith(str(year)):
                    hours.add(int(w.era5_hour_utc[11:13]))
    return sorted(hours)


def request_for(group: str, year: int, quarter: int, hours: list[int]) -> dict[str, Any]:
    points = region_points(group)
    return era5_levels.build_request(
        *points[0],
        year,
        [3 * (quarter - 1) + m for m in (1, 2, 3)],
        list(range(1, 32)),
        hours,
        load_config()["wind"]["pressure_levels"],
        area=era5_levels.region_box(points),
        levels_hpa=region_levels(group),
    )


def fetch_one(group: str, year: int, quarter: int, hours: list[int]) -> Path:
    """One file, in a process of its own (``--fetch``), so a lost one never stops the run."""
    return era5_levels.fetch_region(
        group,
        region_points(group),
        hours,
        year,
        quarter,
        load_config()["wind"]["pressure_levels"],
        levels_hpa=region_levels(group),
    )


def start_fetch(spec: tuple[str, int, int], hours: list[int], out: Path) -> subprocess.Popen:
    args = ["--fetch", *map(str, spec), *map(str, hours)]
    return null_run.start("orbyt.modules.pollution_hunter.next_run", args, out)


def fetch_winds(chosen: list[dict[str, Any]], start=start_fetch, sleep=time.sleep) -> list[str]:
    """Ask the CDS for the missing files, one after the other. Returns the ones that never came.

    A request can wait for hours without a word. It is never stopped for that, because a new one
    would start at the end of the queue. A process that ends without its file is started again.
    """
    todo = [f for f in wind_files(chosen) if not wind_path(*f).exists()]
    log(f"{len(todo)} wind files to ask the CDS for")
    never = []
    for spec in todo:
        name = wind_path(*spec).name
        hours = wind_hours(spec[0], spec[1], chosen)
        for n in range(1, null_run.MAX_TRIES + 1):
            log(f"{name}: asking the CDS, hours {hours}, try {n} of {null_run.MAX_TRIES}")
            out = run_dir() / "cds.txt"
            proc, waited = start(spec, hours, out), 0
            try:
                while proc.poll() is None:
                    sleep(null_run.POLL_S)
                    waited += null_run.POLL_S
                    if waited % null_run.HEARTBEAT_S == 0:
                        log(f"alive: {name} has waited {waited / 3600:.1f} h")
            finally:
                null_run.stop([proc])
            if wind_path(*spec).exists():
                log(f"{name}: is in after {waited / 60:.0f} min")
                break
            last = null_run.last_line(out) if out.exists() else "no output"
            log(f"{name}: ended with code {proc.returncode}, last output: {last}")
            if n < null_run.MAX_TRIES:
                sleep(null_run.RETRY_S)
        else:
            never.append(name)
    return never


# --- The steps -----------------------------------------------------------------------------


def _estimate(subject_id: str, year: int, level: str = LEVEL) -> None:
    path = extract.INTERIM_DIR / subject_id / observe.estimate_name(year, level=level)
    if not path.exists():
        observe.observe_subject(subject_id, extract.INTERIM_DIR, log=lambda m: None, year=year,
                                level=level)  # fmt: skip


def _each(items: list[tuple[str, Any]], work, tries: int = 1) -> list[str]:
    """Do ``work`` for every item. One bad site is written down and does not stop the others.

    ``tries`` is for the steps that need the network: what is on disk already is kept, so a
    second try goes on where a lost connection ended the first.
    """
    bad = []
    for n, (name, arg) in enumerate(items, start=1):
        for k in range(1, tries + 1):
            t0 = time.time()
            try:
                work(arg)
                log(f"{n}/{len(items)} {name}: done in {time.time() - t0:.0f} s")
                break
            except (Exception, SystemExit) as exc:
                why = f"{name}: {type(exc).__name__}: {exc}"
                log(f"{n}/{len(items)} FAILED, try {k} of {tries}, {why}")
        else:
            bad.append(why)
    return bad


def old_sites() -> list[tuple[str, list[int], tuple[str, ...]]]:
    """(id, years, wind levels) of the US plants and empty sites already estimated with 1.2."""
    us = [
        (p["subject_id"], load_config()["validation"]["years"], ("100m", LEVEL))
        for p in _read(validation_set.PLANTS_JSON)
    ]
    return us + [
        (s["subject_id"], [null_run.YEAR], ("100m", LEVEL)) for s in _read(null_sites.OUT_JSON)
    ]


def step_method() -> list[str]:
    def european(sid: str) -> None:
        if not (extract.INTERIM_DIR / sid / windows.rolling_name()).exists():
            eu_run.estimate_subject(sid, extract.INTERIM_DIR, log=lambda m: None)

    def other(site: tuple[str, list[int], tuple[str, ...]]) -> None:
        for year in site[1]:
            for level in site[2]:
                _estimate(site[0], year, level)

    bad = _each([(s, s) for s in eu_run.subject_ids()], european)
    return bad + _each([(s[0], s) for s in old_sites()], other)


def _patches(subject_id: str, years: list[int]) -> None:
    subject = extract.load_subject(subject_id)
    for y in years:
        extract.extract_subject(
            subject, date(y, 1, 1), date(y + 1, 1, 1), out_dir=extract.INTERIM_DIR,
            log=lambda m: None,
        )  # fmt: skip
    if not batch._wind_covers(era5.wind_path(extract.INTERIM_DIR, subject_id), years):
        era5.winds_for_subject(subject_id, extract.INTERIM_DIR, log=lambda m: None)


def _wind_and_estimates(subject_id: str, years: list[int], group: str) -> None:
    path = era5.wind_path(extract.INTERIM_DIR, subject_id, LEVEL)
    if not batch._wind_covers(path, years):
        # Every year whose four files are in, and no other: a day without wind stops the site.
        days = era5.read_winds(era5.wind_path(extract.INTERIM_DIR, subject_id))
        ready = [
            y
            for y in sorted({int(d.day[:4]) for d in days})
            if all(wind_path(group, y, q).exists() for q in QUARTERS)
        ]
        era5_levels.winds_500m(
            subject_id, extract.INTERIM_DIR, log=lambda m: None, region_only=True, strict=True,
            years=ready,
        )  # fmt: skip
    for y in years:
        _estimate(subject_id, y)


def step_europe() -> list[str]:
    years = load_config()["next_run"]["europe_years"]

    def work(sid: str) -> None:
        _patches(sid, years)
        _wind_and_estimates(sid, years, "eu")

    return _each([(ascii(s["city"]), s["subject_id"]) for s in europe_sites()], work, NET_TRIES)


def fetch_monitors(year: int) -> None:
    """The EPA hours and totals of one more year. Stops when the year is not complete."""
    if annual_file(year).exists():
        return
    hourly = campd.fetch_hourly((year,))
    n = duckdb.connect().execute(
        f"select count(distinct month(hour_utc)) from read_parquet('{hourly.as_posix()}') "
        f"where nox_mass_lbs is not null and year(hour_utc) = {int(year)}"
    ).fetchone()[0]  # fmt: skip
    if n != 12:
        hourly.unlink()
        raise null_run.Failed(f"{campd.SOURCE} holds {n} months of {year}, not 12")
    campd.write_annual(annual_file(year).parent, (year,))


def by_plant(chosen: list[dict[str, Any]]) -> list[tuple[str, tuple[str, list[int]]]]:
    years: dict[str, list[int]] = {}
    names = {c["plant"]["subject_id"]: c["plant"]["name"] for c in chosen}
    for c in chosen:
        years.setdefault(c["plant"]["subject_id"], []).append(c["year"])
    return [(names[sid], (sid, ys)) for sid, ys in years.items()]


def step_us() -> list[str]:
    cfg = load_config()
    years = cfg["next_run"]["us_years"]
    for y in years:
        if y not in campd.YEARS:
            fetch_monitors(y)
    chosen = us_site_years(us_plants(), years, cfg)
    names = [f"{c['plant']['name']} {c['year']} ({c['monitors_t']:,.0f} t)" for c in chosen]
    log("US site years by the rule: " + ", ".join(names))
    bad: list[str] = []
    plant_of = {c["plant"]["subject_id"]: c["plant"] for c in chosen}
    # Year by year, so the first years are finished before the queue for the next one starts.
    for y in years:
        part = [c for c in chosen if c["year"] == y]
        bad += _each(by_plant(part), lambda a: _patches(*a), NET_TRIES)
        ready = [c for c in part if era5.wind_path(extract.INTERIM_DIR,
                                                   c["plant"]["subject_id"]).exists()]  # fmt: skip
        never = fetch_winds(ready)
        if never:
            bad.append(f"wind files that never came: {never}")
        gee.init()
        lacking = {g for g, yy, q in wind_files(ready) if not wind_path(g, yy, q).exists()}
        ready = [c for c in ready if group_of(c["plant"]) not in lacking]
        bad += _each(by_plant(ready),
                     lambda a: _wind_and_estimates(*a, group_of(plant_of[a[0]])))  # fmt: skip
    return bad


# --- The report ----------------------------------------------------------------------------


def round_up(x: float, step: float) -> float:
    return round(math.ceil(x / step - 1e-9) * step, 4)


def u_sys_outcome(pooled: list[dict], measured: list[dict], cfg: dict[str, Any]) -> dict[str, Any]:
    """What the rule fixed in config.yaml says about ``verdict.u_sys``. Never changes it.

    ``pooled`` holds every passing estimate, ``measured`` the ones whose monitors are coded as
    measured. The larger answer of the two counts, so the added plants cannot lower the figure
    on their own.
    """
    now, rule = cfg["verdict"]["u_sys"], cfg["next_run"]["u_sys"]
    stats = [validate.systematic_scatter(rows, "v2_fp_ref_t_yr") for rows in (pooled, measured)]
    if any(s["n"] < 3 for s in stats):
        return {"n": stats[0]["n"], "u_sys": now, "call": "too few estimates", "stats": stats}
    raw = max(round_up(s["excess"], rule["step"]) for s in stats)
    if raw > now:
        call, value = "wider", raw
    elif stats[0]["n"] >= rule["min_estimates_to_lower"] and raw <= now - 2 * rule["step"] + 1e-9:
        call, value = "narrower", round(now - rule["step"], 4)
    else:
        call, value = "unchanged", now
    return {"n": stats[0]["n"], "rounded": raw, "u_sys": value, "call": call, "stats": stats}


def _doc(subject_id: str, year: int, version: str, level: str = LEVEL) -> dict | None:
    tag = config.method_rules(version)["file_tag"]
    mine = config.method_rules()["file_tag"]
    name = observe.estimate_name(year, level=level).replace(f"{mine}.json", f"{tag}.json")
    path = extract.INTERIM_DIR / subject_id / name
    return _read(path) if path.exists() else None


def _cell(doc: dict | None) -> str:
    if doc is None:
        return "not there | |"
    est = doc["observed"]
    value = "" if est is None else f"{est['nox_t_yr']:,.0f}"
    return f"{doc['days']['used']} | {value} | {', '.join(doc['gates_failed']) or 'none'}"


def method_rows(level: str = LEVEL) -> list[dict[str, Any]]:
    sites = [(s, load_config()["europe"]["register_years"]) for s in eu_run.subject_ids()]
    sites += [(s, years) for s, years, _ in old_sites()]
    new = load_config()["method_version"]
    return [
        {"id": s, "year": y, "old": _doc(s, y, OLD, level), "new": _doc(s, y, new, level)}
        for s, years in sites
        for y in years
    ]


def method_lines(rows: list[dict[str, Any]]) -> tuple[list[str], list[str]]:
    lines = ["## Method 1.2 against 1.3", "",
             "Only sites where the day count or the gates differ.", "",
             "| site | year | days 1.2 | t 1.2 | gates 1.2 | days 1.3 | t 1.3 | gates 1.3 |",
             "|---|---|---|---|---|---|---|---|"]  # fmt: skip
    gone = [f"{r['id']} {r['year']}" for r in rows if r["new"] is None]
    flips, blind = [], 0
    for r in rows:
        old, new = r["old"], r["new"]
        if old is None or new is None:
            continue
        blind += new["days"]["dropped"].get("no_reading", 0)
        if bool(old["gates_failed"]) != bool(new["gates_failed"]):
            flips.append(f"{r['id']} {r['year']}")
        if old["days"]["used"] != new["days"]["used"] or old["gates_failed"] != new["gates_failed"]:
            lines.append(f"| {r['id']} | {r['year']} | {_cell(old)} | {_cell(new)} |")
    null = [r for r in rows if r["id"].startswith("ph-null-") and r["new"]]
    passed = [r["id"] for r in null if not r["new"]["gates_failed"]]
    lines += [
        "",
        f"- {blind} days without a reading in {len(rows) - len(gone)} estimates.",
        f"- Pass or fail changed at: {', '.join(flips) or 'none'}.",
        f"- Empty sites that pass every gate with 1.3: {', '.join(passed) or 'none'} "
        f"of {len(null)}. Any name here means 1.3 must not be published.",
    ]
    return lines, [f"no 1.3 estimate for {g}" for g in gone]


def window_lines() -> list[str]:
    lines = ["", "| European subject | windows 1.2 | last 1.2 | passing | windows 1.3 | last 1.3 "
             "| passing |", "|---|---|---|---|---|---|---|"]  # fmt: skip
    tag = config.method_rules()["file_tag"]
    for sid in eu_run.subject_ids():
        cells = []
        for name in (windows.rolling_name().replace(tag, ""), windows.rolling_name()):
            path = extract.INTERIM_DIR / sid / name
            rows = _read(path)["windows"] if path.exists() else []
            last = rows[-1]["label"] if rows else ""
            cells.append(f"{len(rows)} | {last} | {sum(windows.passing(w) for w in rows)}")
        lines.append(f"| {sid} | {cells[0]} | {cells[1]} |")
    return lines


def verdict_lines() -> list[str]:
    """The verdicts 1.3 would give, worked out on a copy of the published files."""
    copy = run_dir() / "preview"
    shutil.rmtree(copy, ignore_errors=True)
    (copy / "finding").mkdir(parents=True)
    shutil.copy2(evidence.FINDINGS, copy / "findings.json")
    results = compare.run(
        interim_dir=extract.INTERIM_DIR,
        findings_path=copy / "findings.json",
        review_dir=copy / "review",
        with_evidence=False,
        log=lambda m: None,
    )
    now = {f["subject"]["id"]: f for f in _read(evidence.FINDINGS)["findings"]}
    lines = ["", "| European subject | verdict on the site | verdict with 1.3 | ratio on the site "
             "| ratio with 1.3 |", "|---|---|---|---|---|"]  # fmt: skip
    for r in results:
        f = now.get(r["subject"]["subject_id"], {})
        ratio = (f.get("ratio") or {}).get("value", "")
        call = r["headline"]["call"].ratio if r["head_passes"] else None
        lines.append(f"| {r['subject']['subject_id']} | {f.get('verdict')} | {r['verdict']} | "
                     f"{ratio} | {'' if call is None else round(call.value, 2)} |")  # fmt: skip
    return lines


def europe_lines() -> tuple[list[str], list[str]]:
    lines = ["", "## New European sites, not for publication", "",
             "Each fails a city or hotspot check, so gas from elsewhere can be in the number. In "
             "the US such sites read a median 2.45 times their footprint. A number here is no "
             "finding about an operator.", "",
             "| site | year | register footprint t | days | estimate t | gates failed |",
             "|---|---|---|---|---|---|"]  # fmt: skip
    con = duckdb.connect(str(extract.WAREHOUSE_DB), read_only=True)
    cfg, gone, passed, n = load_config(), [], 0, 0
    for y in cfg["next_run"]["europe_years"]:
        rows = eu_set.year_rows(con, y)
        for s in europe_sites():
            fp = eu_set.footprint_in_year(rows, s["register_id"], cfg["candidates"]["footprint_km"])
            doc = _doc(s["subject_id"], y, cfg["method_version"])
            if doc is None:
                gone.append(f"no estimate for {ascii(s['city'])} {y}")
                continue
            n, passed = n + 1, passed + (not doc["gates_failed"])
            tonnes = "none" if fp is None else f"{fp['footprint_t']:,.0f}"
            lines.append(f"| {s['city']} | {y} | {tonnes} | {_cell(doc)} |")
    lines += ["", f"{passed} of {n} pass every gate. In the US 1 of 11 such estimates did."]
    return lines, gone


def us_rows(inventory=validate.nei_by_subject) -> tuple[list[dict], list[dict], list[str]]:
    """Validation rows of the first 66 estimates and of the new ones, and what is missing."""
    cfg = load_config()
    first, plants = _read(validation_set.PLANTS_JSON), us_plants()
    chosen = us_site_years(plants, cfg["next_run"]["us_years"], cfg)
    nei_fp = inventory(first + _read(extract.MORE_US_PLANTS), cfg["candidates"]["footprint_km"])
    con = duckdb.connect()

    def row(entry: dict, year: int) -> dict[str, Any]:
        return validate.estimate_row(
            entry, year, LEVEL, extract.INTERIM_DIR, hourly_file(year), annual_file(year), con,
            nei_fp[entry["subject_id"]], cfg["validation"]["nei"]["flag_frac"],
        )  # fmt: skip

    old = [row(p, y) for p in first for y in cfg["validation"]["years"]]
    new = [row(c["plant"], c["year"]) for c in chosen]
    gone = [f"no 1.3 estimate for {r['name']} {r['year']}"
            for r in old + new if r["gates_failed"] is None]  # fmt: skip
    return old, new, gone


def us_lines() -> tuple[list[str], list[str]]:
    cfg = load_config()
    old, new, gone = us_rows()
    validate.write_table(old + new, run_dir() / "us_table.csv")
    lines = ["", "## More US plants", "",
             "| plant | year | code | monitors t | footprint t | days | estimate t | ratio | "
             "gates failed |", "|---|---|---|---|---|---|---|---|---|"]  # fmt: skip
    for r in new:
        if r["gates_failed"] is None:
            continue
        ref, est = r["v2_fp_ref_t_yr"], r["est_t_yr"]
        lines.append(
            f"| {r['name']} | {r['year']} | {'measured' if r['measured_share'] else 'calculated'} "
            f"| {r['v2_ref_t_yr']:,.0f} | {ref:,.0f} | {r['days_used']} | "
            f"{'' if est is None else f'{est:,.0f}'} | {'' if est is None else f'{est / ref:.2f}'}"
            f" | {r['gates_failed'] or 'none'} |"
        )
    pooled = [r for r in old + new if validate.passed(r)]
    out = u_sys_outcome(pooled, [r for r in pooled if r["measured_share"]], cfg)
    lines += ["", "| set | n | footprints | mean ratio | scatter | bootstrap | excess | upper |",
              "|---|---|---|---|---|---|---|---|"]  # fmt: skip
    for name, rows, s in zip(("all", "coded as measured only"),
                             (pooled, [r for r in pooled if r["measured_share"]]),
                             out["stats"], strict=True):  # fmt: skip
        if s["n"] >= 3:
            lines.append(
                f"| {name} | {s['n']} | {len({r['subject_id'] for r in rows})} | "
                f"{math.exp(s['mean_log_ratio']):.2f} | {s['observed']:.2f} | {s['boot']:.2f} | "
                f"{s['excess']:.2f} | {s['upper95']:.2f} |"
            )
    if gone:
        lines += ["", "**No answer on the 40% yet: estimates are missing.**"]
    else:
        lines += ["", f"**By the rule fixed before the run: {out['call']}, u_sys "
                  f"{out['u_sys']:.2f} (now {cfg['verdict']['u_sys']:.2f}), from {out['n']} "
                  "estimates.** config.yaml is not changed by this report."]  # fmt: skip
    return lines, gone


def step_report(steps: tuple[str, ...] = STEPS) -> list[str]:
    new = load_config()["method_version"]
    lines = [f"# Next science run, {new}", "",
             f"Written {datetime.now(UTC):%Y-%m-%d %H:%M} UTC by next_run.py. Nothing here is "
             "published. Keep it out of the repository: it holds numbers for named European "
             "sites that the site would not show.", ""]  # fmt: skip
    gone: list[str] = []
    if "method" in steps:
        more, missing = method_lines(method_rows())
        lines += more + window_lines()
        gone += missing
        if not missing:
            lines += verdict_lines()
    for name, part in (("europe", europe_lines), ("us", us_lines)):
        if name in steps:
            more, missing = part()
            lines += more
            gone += missing
    if gone:
        lines += ["", "## Missing", "", *[f"- {g}" for g in gone]]
    run_dir().mkdir(parents=True, exist_ok=True)
    (run_dir() / "report.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
    log(f"wrote {run_dir() / 'report.md'}")
    return gone


# --- Dry run and main ----------------------------------------------------------------------


def missing_inputs(steps: tuple[str, ...]) -> list[str]:
    """What has to be on disk before the steps start."""
    need: list[Path] = [extract.WAREHOUSE_DB]
    if "method" in steps:
        tag = config.method_rules()["file_tag"]
        for sid in eu_run.subject_ids():
            folder = extract.INTERIM_DIR / sid
            need += [folder / "wind.json", folder / windows.rolling_name().replace(tag, "")]
            if not any(folder.glob("overpasses_*.json")):
                need.append(folder / "overpasses_*.json")
        for sid, years, levels in old_sites():
            for lv in levels:
                need.append(era5.wind_path(extract.INTERIM_DIR, sid, lv))
                need += [
                    extract.INTERIM_DIR / sid / observe.estimate_name(y, level=lv).replace(tag, "")
                    for y in years
                ]
        ids = [(s, 2023) for s in eu_run.subject_ids()] + [(s, y[0]) for s, y, _ in old_sites()]
        need += [
            extract.INTERIM_DIR / sid / f"{y}*.npz"
            for sid, y in ids
            if not any((extract.INTERIM_DIR / sid).glob(f"{y}*.npz"))
        ]
    if "europe" in steps:
        need += [wind_path("eu", y, q) for y in load_config()["next_run"]["europe_years"]
                 for q in QUARTERS]  # fmt: skip
    if "us" in steps:
        need += [annual_file(2024), hourly_file(2024), nei.csv_path()]
        rc = Path(os.environ.get("CDSAPI_RC", Path.home() / ".cdsapirc"))
        if not os.environ.get("CDSAPI_KEY"):
            need.append(rc)
    return [str(p) for p in dict.fromkeys(need) if not p.exists()]


def check(steps: tuple[str, ...]) -> bool:
    """Print the plan and what is missing. True when nothing stands in the way."""
    cfg = load_config()
    print(f"Method {cfg['method_version']}, steps {' '.join(steps)}. Nothing is sent or written.")
    print(f"Free disk: {shutil.disk_usage(gee.REPO_ROOT).free / 1e9:.0f} GB")
    if "method" in steps:
        n = sum(len(y) * len(lv) for _, y, lv in old_sites())
        print(f"method: {len(eu_run.subject_ids())} European subjects with their rolling windows, "
              f"{n} US and empty-site estimates, from disk")  # fmt: skip
    if "europe" in steps:
        print(f"europe: years {cfg['next_run']['europe_years']}, {len(europe_sites())} sites")
        for s in europe_sites():
            print(f"  {s['subject_id']} {s['footprint_t']:6,d} t {ascii(s['city'])[:24]:24s} "
                  f"fails {', '.join(s['failed_checks'])}")  # fmt: skip
    if "us" in steps and annual_file(2024).exists():
        known = [y for y in cfg["next_run"]["us_years"] if annual_file(y).exists()]
        later = [y for y in cfg["next_run"]["us_years"] if y not in known]
        chosen = us_site_years(us_plants(), known, cfg)
        print(f"us: {len(chosen)} site years known")
        for c in chosen:
            print(f"  {c['plant']['subject_id']} {c['year']} {c['monitors_t']:6,.0f} t "
                  f"{c['plant']['name']}")  # fmt: skip
        if later:
            print(f"  {later}: decided by the same rule when the EPA hours are in, among "
                  f"{len(us_plants())} isolated footprints")  # fmt: skip
        files = wind_files(chosen) + [(g, y, q) for y in later for g in CHECK_HOURS
                                      for q in QUARTERS]  # fmt: skip
        todo = [f for f in files if not wind_path(*f).exists()]
        print(f"  {len(todo)} wind files to ask the CDS for, at most")
        for group, year in dict.fromkeys((g, y) for g, y, _ in todo):
            quarters = [q for g, y, q in todo if (g, y) == (group, year)]
            req = request_for(group, year, quarters[0], CHECK_HOURS[group])
            print(f"  {group} {year} Q{quarters}: {null_run.n_fields(req)} fields each, for "
                  f"example\n    {json.dumps(req)}")  # fmt: skip
    absent = missing_inputs(steps)
    for path in absent[:12]:
        print(f"MISSING INPUT {path}")
    if len(absent) > 12:
        print(f"MISSING INPUT and {len(absent) - 12} more")
    print("READY" if not absent else f"NOT READY: {len(absent)} inputs are missing")
    return not absent


def run(steps: tuple[str, ...]) -> None:
    absent = missing_inputs(steps)
    if absent:
        raise null_run.Failed(f"{len(absent)} missing inputs, run --check: {absent[:3]}")
    with socket.socket() as lock:  # held until the process ends, however it ends
        try:
            lock.bind(("127.0.0.1", LOCK_PORT))
        except OSError as exc:
            raise null_run.Failed("another next_run is running") from exc
        null_run.keep_awake()
        if {"europe", "us"} & set(steps):
            gee.init()  # a lost login shows now and not after an hour
            # The first US batch hung after downloads (M4.3): a dropped call waited for ever.
            gee.set_deadline(CALL_DEADLINE_S)
        work = {"method": step_method, "europe": step_europe, "us": step_us}
        bad: list[str] = []
        for name in STEPS[:3]:
            if name in steps:
                log(f"step {name}")
                try:
                    bad += work[name]()
                except null_run.Failed as exc:
                    bad.append(f"{name}: {exc}")
        if "report" in steps:
            log("step report")
            try:
                bad += step_report(tuple(s for s in steps if s != "report"))
            except (Exception, SystemExit) as exc:
                bad.append(f"report: {type(exc).__name__}: {exc}")
        if bad:
            raise null_run.Failed(f"{len(bad)} things are not complete: " + "; ".join(bad))
        log(f"DONE: read {run_dir() / 'report.md'}")


def main() -> None:
    parser = argparse.ArgumentParser(description="The next science run (docs/next-run.md)")
    parser.add_argument("--check", action="store_true", help="dry run: print, send nothing")
    parser.add_argument("--steps", nargs="+", choices=STEPS, default=list(STEPS))
    parser.add_argument("--fetch", nargs="+", help=argparse.SUPPRESS)
    args = parser.parse_args()
    config.use_method(load_config()["next_run"]["method"])
    if args.fetch:
        group, year, quarter, *hours = args.fetch
        print(f"wrote {fetch_one(group, int(year), int(quarter), [int(h) for h in hours])}")
        return
    steps = tuple(s for s in STEPS if s in args.steps)
    if args.check:
        raise SystemExit(0 if check(steps) else 1)
    try:
        run(steps)
    except KeyboardInterrupt:
        log("FAILED: stopped by hand. Run the same command to go on")
        raise SystemExit(1) from None
    except BaseException as exc:
        log(f"FAILED: {type(exc).__name__}: {exc}")
        raise SystemExit(1) from exc


if __name__ == "__main__":
    main()
