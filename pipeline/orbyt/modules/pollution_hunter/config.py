"""Loads ``config.yaml``, the one place the Pollution Hunter constants live."""

from __future__ import annotations

import os
from functools import cache
from pathlib import Path
from typing import Any

import yaml

CONFIG_PATH = Path(__file__).with_name("config.yaml")
METHOD_ENV = "ORBYT_METHOD"


@cache
def load_config(path: Path = CONFIG_PATH) -> dict[str, Any]:
    """Parse the YAML file once. Callers must not modify the returned dict.

    ``ORBYT_METHOD`` replaces ``method_version`` for this process and the ones it starts, so a new
    version can be computed before it is published. Only versions listed under ``methods`` count.
    """
    cfg = yaml.safe_load(path.read_text(encoding="utf-8"))
    wanted = os.environ.get(METHOD_ENV)
    if wanted and "methods" in cfg:
        if wanted not in cfg["methods"]:
            raise ValueError(f"{METHOD_ENV}={wanted} is not one of {sorted(cfg['methods'])}")
        cfg["method_version"] = wanted
    return cfg


def wind_level() -> str:
    """The wind level the estimates use, ``100m`` or ``500m`` (``wind.level``)."""
    return load_config()["wind"]["level"]


def method_rules(version: str | None = None) -> dict[str, Any]:
    """The code switches of a method version (``methods``), by default the one in use."""
    cfg = load_config()
    return cfg["methods"][version or cfg["method_version"]]


def use_method(version: str) -> None:
    """Work with ``version`` from here on, in this process and in the ones it starts."""
    os.environ[METHOD_ENV] = version
    load_config.cache_clear()
    load_config()
