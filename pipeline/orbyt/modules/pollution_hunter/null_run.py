"""M4.5 at 500 m: finish the null-site wind files, estimate the 20 sites, write the report.

    uv run python -m orbyt.modules.pollution_hunter.null_run --check
    uv run python -m orbyt.modules.pollution_hunter.null_run

``--check`` is the dry run: which of the 12 wind files are there and sound, the exact CDS request
of each missing one, and nothing is sent, downloaded or written. Without it the command does
everything, in the foreground, and says every half hour that it is alive. It replaces the three
PowerShell scripts of 23 November (docs/null-500m.md says what they got wrong).

Resumable: run the same command again after a crash, a restart or a lost connection. Files,
winds and estimates that exist are kept. It exits with 0 only when the report is written, and
every other end says FAILED and why, on the screen and in ``data/interim/m45/null_run.txt``.
"""

from __future__ import annotations

import argparse
import json
import os
import socket
import subprocess
import sys
import time
from datetime import UTC, datetime
from pathlib import Path

import numpy as np

from orbyt.modules.pollution_hunter import extract, null_report, null_sites, observe
from orbyt.modules.pollution_hunter.config import load_config
from orbyt.sources import era5, era5_levels, gee

YEAR = 2024
QUARTERS = (1, 2, 3, 4)
# ERA5 has 700 and then 750 hPa. The nullalps request also names 725, which does not exist, so
# it is not asked of the file. Aosta is interpolated between 750 and 700.
NOT_IN_ERA5 = {725}
# Megabytes of one quarter, from the CDS downloads of 23 to 25 November 2026.
QUARTER_MB = {"nullalps": 1.4, "nulleast": 25.6, "nullwest": 29.0}
LOCK_PORT = 47124
POLL_S = 60
HEARTBEAT_S = 1800
RETRY_S = 300
MAX_TRIES = 20
STALL_S = 3600


class Failed(Exception):
    """The run cannot go on without the owner."""


def log_dir() -> Path:
    return extract.INTERIM_DIR / "m45"


def log(message: str) -> None:
    line = f"{datetime.now().isoformat(timespec='seconds')} {message}"
    print(line, flush=True)
    log_dir().mkdir(parents=True, exist_ok=True)
    with (log_dir() / "null_run.txt").open("a", encoding="utf-8") as fh:
        fh.write(line + "\n")


def _stamp(w: era5.DayWind) -> datetime:
    return datetime.fromisoformat(w.era5_hour_utc.replace("Z", "+00:00")).astimezone(UTC)


def file_problem(path: Path, group: str, quarter: int) -> str | None:
    """Why a wind file cannot be used, or None: cells, hours, levels and gaps, for every site."""
    try:
        for (lat, lon), sid in zip(
            era5_levels.null_points_hours(group)[0],
            era5_levels.NULL_GROUPS[group]["ids"],
            strict=True,
        ):
            winds = era5.read_winds(era5.wind_path(extract.INTERIM_DIR, sid))
            stamps = [s for s in map(_stamp, winds) if (s.month - 1) // 3 + 1 == quarter]
            if not era5_levels.region_covers(path, lat, lon, stamps):
                return f"does not hold the cell or every hour of {sid}"
            profiles, levels = era5_levels.read_profiles(path, lat, lon)
            wanted = set(era5_levels.NULL_GROUPS[group]["levels_hpa"]) - NOT_IN_ERA5
            lacking = sorted(wanted - {round(p) for p in levels})
            if lacking:
                return f"lacks the levels {lacking}"
            if any(np.isnan(profiles[int(s.timestamp() * 1000)]).any() for s in stamps):
                return f"has gaps at {sid}"
    except (OSError, ValueError, KeyError) as exc:
        return f"cannot be read ({type(exc).__name__}: {exc})"
    return None


def file_states() -> list[tuple[str, int, Path, str]]:
    """(group, quarter, path, state) of the 12 files. State is ok, missing or what is wrong."""
    out = []
    for group in sorted(era5_levels.NULL_GROUPS):
        for q in QUARTERS:
            path = era5_levels.region_path(group, YEAR, q, era5_levels.REGION_DIR)
            state = (file_problem(path, group, q) or "ok") if path.exists() else "missing"
            out.append((group, q, path, state))
    return out


def request_for(group: str, quarter: int) -> dict:
    """The CDS request ``era5_levels --null-region`` sends for one file."""
    points, hours = era5_levels.null_points_hours(group)
    return era5_levels.build_request(
        *points[0],
        YEAR,
        [3 * (quarter - 1) + m for m in (1, 2, 3)],
        list(range(1, 32)),
        hours,
        load_config()["wind"]["pressure_levels"],
        area=era5_levels.region_box(points),
        levels_hpa=era5_levels.NULL_GROUPS[group]["levels_hpa"],
    )


def n_fields(request: dict) -> int:
    n = 1
    for key in ("variable", "pressure_level", "month", "day", "time"):
        n *= len(request[key])
    return n


def missing_inputs() -> list[str]:
    """Files of the 100 m run that this run needs, and the CDS key."""
    out = []
    for s in json.loads(null_sites.OUT_JSON.read_text(encoding="utf-8")):
        folder = extract.INTERIM_DIR / s["subject_id"]
        for name in ("wind.json", observe.estimate_name(YEAR, level="100m")):
            if not (folder / name).exists():
                out.append(str(folder / name))
        if not any(folder.glob(f"{YEAR}*.npz")):
            out.append(str(folder / f"{YEAR}*.npz"))
    rc = Path(os.environ.get("CDSAPI_RC", Path.home() / ".cdsapirc"))
    if not rc.exists() and not os.environ.get("CDSAPI_KEY"):
        out.append(str(rc))
    return out


def check() -> bool:
    """Print the state and the missing requests. True when nothing stands in the way of a run."""
    absent = missing_inputs()
    for path in absent:
        print(f"MISSING INPUT {path}")
    if any(p.endswith("wind.json") for p in absent):
        return False
    states = file_states()
    for group, q, path, state in states:
        print(f"{path.name}: {state}")
        if state == "missing":
            req = request_for(group, q)
            print(f"  {n_fields(req)} fields, about {QUARTER_MB[group]} MB")
            print(f"  {json.dumps(req)}")
    n = sum(state == "missing" for *_, state in states)
    bad = [path for *_, path, state in states if state not in ("ok", "missing")]
    print(f"{n} of {len(states)} wind files to download, {len(bad)} unusable. Nothing was sent.")
    for path in bad:
        print(f"Move this file somewhere else, so that it is downloaded again: {path}")
    return not absent and not bad


def last_line(path: Path) -> str:
    text = path.read_text(encoding="utf-8", errors="replace").replace("\r", "\n")
    lines = [ln.strip() for ln in text.splitlines() if ln.strip()]
    return lines[-1][:300] if lines else "no output"


def start(module: str, args: list[str], out: Path) -> subprocess.Popen:
    """Run one of our modules, unbuffered, with its output added to ``out``."""
    with out.open("ab") as fh:
        return subprocess.Popen(
            [sys.executable, "-u", "-m", module, *args], stdout=fh, stderr=subprocess.STDOUT
        )


def stop(procs: list[subprocess.Popen]) -> None:
    for p in procs:
        if p.poll() is None:
            p.kill()
            p.wait()


def fetch(start=start, sleep=time.sleep) -> None:
    """Download the missing files, one process per group, each restarted when it ends early."""
    states = file_states()
    todo = sorted({g for g, _, _, s in states if s == "missing"})
    bad = [f"{p.name} {s}" for _, _, p, s in states if s not in ("ok", "missing")]
    if bad:
        raise Failed("unusable wind files, run --check: " + "; ".join(bad))
    outs = {g: log_dir() / f"null_run_{g}.txt" for g in todo}
    tries = dict.fromkeys(todo, 0)
    wait_until = dict.fromkeys(todo, 0.0)
    running: dict[str, subprocess.Popen] = {}
    failed: list[str] = []
    clock = beat = 0.0
    try:
        while todo:
            for g in list(todo):
                proc = running.get(g)
                if proc is None:
                    if clock >= wait_until[g]:
                        tries[g] += 1
                        log(f"{g}: asking the CDS, try {tries[g]} of {MAX_TRIES}")
                        args = ["--null-region", g]
                        running[g] = start("orbyt.sources.era5_levels", args, outs[g])
                    continue
                if proc.poll() is None:
                    continue
                del running[g]
                left = [(p.name, s) for gg, _, p, s in file_states() if gg == g and s != "ok"]
                if not left:
                    log(f"{g}: all 4 files are in")
                    todo.remove(g)
                    continue
                log(f"{g}: ended with code {proc.returncode}, not ready {left}, "
                    f"last output: {last_line(outs[g])}")  # fmt: skip
                if tries[g] >= MAX_TRIES or any(s != "missing" for _, s in left):
                    failed.append(g)
                    todo.remove(g)
                wait_until[g] = clock + RETRY_S
            if not todo:
                break
            sleep(POLL_S)
            clock += POLL_S
            if clock - beat >= HEARTBEAT_S:
                beat = clock
                n = sum(s == "ok" for *_, s in file_states())
                log(f"alive: {n} of 12 files, waiting for {', '.join(todo)}, {clock / 3600:.1f} h")
    finally:
        stop(list(running.values()))
    if failed:
        raise Failed(f"no complete wind files for {failed}. The files that came in are kept")


def early_winds() -> None:
    """The 500 m wind of the sites that need no new file, so a problem shows before the queue."""
    grouped = {i for g in era5_levels.NULL_GROUPS.values() for i in g["ids"]}
    problems = []
    for s in json.loads(null_sites.OUT_JSON.read_text(encoding="utf-8")):
        sid = s["subject_id"]
        if sid in grouped or era5.wind_path(extract.INTERIM_DIR, sid, "500m").exists():
            continue
        try:
            era5_levels.winds_500m(sid, log=lambda m, sid=sid: log(f"{sid}: {m}"))
        except Exception as exc:
            problems.append(f"{sid}: {exc}")
            log(problems[-1])
    if problems:
        raise Failed("no 500 m wind for " + "; ".join(problems))


def estimate(start=start, sleep=time.sleep) -> None:
    """The batch, killed and started again when it prints nothing for an hour (it has hung)."""
    out = log_dir() / "null_run_batch.txt"
    args = ["--set", "null", "--years", str(YEAR), "--levels", "500m"]
    for n in range(1, 4):
        log(f"estimating the 20 sites, try {n} of 3")
        proc = start("orbyt.modules.pollution_hunter.batch", args, out)
        size, quiet = -1, 0
        try:
            while proc.poll() is None and quiet < STALL_S:
                sleep(POLL_S)
                now = out.stat().st_size if out.exists() else 0
                quiet = 0 if now != size else quiet + POLL_S
                size = now
        finally:
            stop([proc])
        if proc.returncode == 0:
            return
        log(f"batch ended with code {proc.returncode}, last output: {last_line(out)}")
    raise Failed(f"the batch did not finish, see {out}")


def keep_awake() -> None:
    """Ask Windows not to sleep while this process lives. A closed lid still sleeps."""
    if sys.platform == "win32":
        import ctypes

        # ES_CONTINUOUS | ES_SYSTEM_REQUIRED
        ctypes.windll.kernel32.SetThreadExecutionState(0x80000001)


def run() -> None:
    absent = missing_inputs()
    if absent:
        raise Failed(f"missing inputs: {absent}")
    with socket.socket() as lock:  # held until the process ends, however it ends
        try:
            lock.bind(("127.0.0.1", LOCK_PORT))
        except OSError as exc:
            raise Failed("another null_run is running") from exc
        keep_awake()
        gee.init()
        early_winds()
        fetch()
        gee.init()
        estimate()
        code = null_report.write_report(YEAR, "500m")
        if code:
            raise Failed("the report was not written, see the lines above")
        log("DONE: docs/validation/null_test_500m.md is written. Read it, then commit it")


def main() -> None:
    parser = argparse.ArgumentParser(description="Finish the null test at 500 m")
    parser.add_argument("--check", action="store_true", help="dry run: print, send nothing")
    if parser.parse_args().check:
        raise SystemExit(0 if check() else 1)
    try:
        run()
    except KeyboardInterrupt:
        log("FAILED: stopped by hand. Run the same command to go on")
        raise SystemExit(1) from None
    except BaseException as exc:
        log(f"FAILED: {type(exc).__name__}: {exc}")
        raise SystemExit(1) from exc


if __name__ == "__main__":
    main()
