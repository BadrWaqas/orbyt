"""Shared fixtures."""

import pytest

from orbyt.modules.pollution_hunter import config


@pytest.fixture
def method(monkeypatch):
    """Switch the method version inside one test, and back afterwards."""

    def use(version: str) -> None:
        monkeypatch.setenv(config.METHOD_ENV, version)
        config.load_config.cache_clear()

    yield use
    monkeypatch.undo()
    config.load_config.cache_clear()
