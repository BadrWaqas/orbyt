"""METHODS.md section 9 says which null sites the regional wind boxes hold. Keep it true."""

import json
from pathlib import Path

from orbyt.modules.pollution_hunter import null_sites
from orbyt.sources import era5_levels

METHODS = Path(__file__).resolve().parents[2] / "METHODS.md"
# The US box as requested from the CDS (docs/null-500m.md): north, west, south, east.
US_BOX = (46.0, -102.25, 29.0, -78.5)


def test_methods_names_the_us_null_sites_inside_and_outside_the_us_box():
    north, west, south, east = US_BOX
    inside, outside = [], []
    for s in json.loads(null_sites.OUT_JSON.read_text(encoding="utf-8")):
        if s["region"] != "us":
            continue
        held = south <= s["lat"] <= north and west <= s["lon"] <= east
        (inside if held else outside).append(s["name"].split(",")[0])
    text = METHODS.read_text(encoding="utf-8")
    assert f"{len(inside)} sit inside the US box ({', '.join(inside)})" in text
    assert f"{len(outside)} outside it ({', '.join(outside)})" in text


def test_sites_outside_the_us_box_have_a_wind_group_of_their_own():
    ids = {i for g in ("nullwest", "nulleast") for i in era5_levels.NULL_GROUPS[g]["ids"]}
    assert len(ids) == 6
