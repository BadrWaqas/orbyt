"""Tests for the orbyt command (PLAN.md 2.3)."""

from __future__ import annotations

import sys
from importlib import import_module

import pytest

from orbyt import cli


@pytest.mark.parametrize("words, module", [(w, m) for w, m, _ in cli.COMMANDS])
def test_every_command_names_a_module_with_a_main(words, module):
    assert callable(import_module(module).main), words


def test_the_rest_of_the_line_goes_to_the_stage():
    words, module, rest = cli.find(["ph", "observe", "--id", "x"])
    assert (words, rest) == ("ph observe", ["--id", "x"])
    assert module.endswith(".observe")


def test_no_command_hides_another():
    for words, module, _ in cli.COMMANDS:
        assert cli.find(words.split())[1] == module


def test_a_stage_gets_its_own_arguments(monkeypatch, capsys):
    monkeypatch.setattr(sys, "argv", ["orbyt", "ph", "validation-page", "--help"])
    with pytest.raises(SystemExit) as stop:
        cli.main()
    assert stop.value.code == 0
    assert "orbyt ph validation-page" in capsys.readouterr().out


def test_an_unknown_command_lists_the_known_ones(monkeypatch, capsys):
    monkeypatch.setattr(sys, "argv", ["orbyt", "nope"])
    with pytest.raises(SystemExit) as stop:
        cli.main()
    assert stop.value.code == 2
    assert "orbyt publish" in capsys.readouterr().err
