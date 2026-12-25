"""One entry point for every pipeline stage (PLAN.md 2.3).

    uv run orbyt                          # list the commands
    uv run orbyt ph validate --help       # the options of one stage

Each command runs the ``main()`` of one module with the arguments that follow it, so
``orbyt ph compare`` is the same as ``python -m orbyt.modules.pollution_hunter.compare``. A stage
is imported only when it is asked for. To add a command, add a line to ``COMMANDS``.
"""

from __future__ import annotations

import sys
from importlib import import_module

PH = "orbyt.modules.pollution_hunter"

# In the order the stages run. (words, module, what it does)
COMMANDS: tuple[tuple[str, str, str], ...] = (
    ("ingest eea", "orbyt.sources.eea", "load the EEA register and export the reported side"),
    ("ingest campd", "orbyt.sources.campd", "fetch the US stack monitors"),
    ("ingest nei", "orbyt.sources.nei", "fetch the US emissions inventory"),
    ("ingest cities", "orbyt.sources.cities", "fetch the populated places"),
    ("ingest night", "orbyt.sources.black_marble", "fetch and recolour the night lights"),
    ("ingest wind", "orbyt.sources.era5", "ERA5 100 m wind at the overpass"),
    ("ingest wind-levels", "orbyt.sources.era5_levels", "ERA5 wind about 500 m up"),
    ("ph candidates", f"{PH}.candidates", "score the footprints and their isolation"),
    ("ph subjects", f"{PH}.eu_set", "write the list of European subjects"),
    ("ph site-flags", f"{PH}.site_flags", "coast and terrain flags"),
    ("ph extract", f"{PH}.extract", "download the NO2 patches of one subject"),
    ("ph observe", f"{PH}.observe", "estimate the emission of one subject"),
    ("ph run-eu", f"{PH}.eu_run", "extract and observe every European subject"),
    ("ph run-us", f"{PH}.batch", "extract and observe the US plants or the empty sites"),
    ("ph next-sites", f"{PH}.next_sites", "choose the sites of the next science run, by rule"),
    ("ph next-run", f"{PH}.next_run", "the next science run, --check first (docs/next-run.md)"),
    ("ph validate", f"{PH}.validate", "compare the US estimates with the monitors"),
    ("ph null-test", f"{PH}.null_report", "report the empty sites"),
    ("ph compare", f"{PH}.compare", "pair estimates with the register, verdicts"),
    ("ph us-sites", f"{PH}.us_public", "put the US plants on the map"),
    ("ph evidence", f"{PH}.evidence", "plume images and curves of one subject"),
    ("ph layers", f"{PH}.layers", "NO2 map tiles"),
    ("ph validation-page", f"{PH}.validation_export", "write validation.json"),
    ("register uk", "orbyt.modules.register.export_uk", "fetch the UK register, write its lookup"),
    ("publish", "orbyt.core.publish", "validate the published data, write the manifest"),
)


def usage() -> str:
    width = max(len(words) for words, _, _ in COMMANDS)
    lines = [f"  orbyt {words:<{width}}  {text}" for words, _, text in COMMANDS]
    return "\n".join(["Usage: orbyt <command> [options]", "", *lines])


def find(argv: list[str]) -> tuple[str, str, list[str]] | None:
    """(command, module, its arguments) for a command line, or None when nothing matches."""
    for words, module, _ in COMMANDS:
        parts = words.split()
        if argv[: len(parts)] == parts:
            return words, module, argv[len(parts) :]
    return None


def main() -> None:
    argv = sys.argv[1:]
    if not argv or argv[0] in ("-h", "--help"):
        print(usage())
        return
    found = find(argv)
    if found is None:
        print(f"Unknown command: {' '.join(argv)}\n\n{usage()}", file=sys.stderr)
        raise SystemExit(2)
    words, module, rest = found
    sys.argv = [f"orbyt {words}", *rest]
    import_module(module).main()


if __name__ == "__main__":
    main()
