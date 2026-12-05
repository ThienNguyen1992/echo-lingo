"""speech-svc settings (FR-010): defaults, and a bad value stops the service naming the key."""

import json

import pytest

from py_common.settings import load_settings
from speech_svc.main import create_app
from speech_svc.settings import SpeechSettings


def _clear(monkeypatch) -> None:
    for key in ("PORT", "LOG_LEVEL", "MODEL_CACHE_DIR"):
        monkeypatch.delenv(key, raising=False)


def test_defaults(monkeypatch) -> None:
    _clear(monkeypatch)
    settings = load_settings(SpeechSettings, "speech-svc")
    assert (settings.PORT, settings.LOG_LEVEL, settings.MODEL_CACHE_DIR) == (
        8001,
        "info",
        "/models",
    )


def test_empty_values_use_the_defaults(monkeypatch) -> None:
    _clear(monkeypatch)
    monkeypatch.setenv("PORT", "")
    monkeypatch.setenv("MODEL_CACHE_DIR", "")
    settings = load_settings(SpeechSettings, "speech-svc")
    assert (settings.PORT, settings.MODEL_CACHE_DIR) == (8001, "/models")


def test_invalid_values_stop_the_service_naming_each_key(monkeypatch, capsys) -> None:
    _clear(monkeypatch)
    monkeypatch.setenv("PORT", "70000")
    monkeypatch.setenv("LOG_LEVEL", "loud")
    with pytest.raises(SystemExit) as exit_info:
        create_app()
    assert exit_info.value.code == 1
    line = json.loads(capsys.readouterr().err.strip().splitlines()[-1])
    assert line["level"] == "fatal"
    assert line["service"] == "speech-svc"
    assert sorted(error["key"] for error in line["errors"]) == ["LOG_LEVEL", "PORT"]
