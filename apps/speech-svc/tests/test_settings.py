"""speech-svc settings (FR-010): defaults, and a bad value stops the service naming the key."""

import json

import pytest

from py_common.settings import load_settings
from speech_svc.main import create_app
from speech_svc.settings import SpeechSettings


def _clear(monkeypatch) -> None:
    for key in SpeechSettings.model_fields:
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


def test_engine_defaults(monkeypatch) -> None:
    _clear(monkeypatch)
    settings = load_settings(SpeechSettings, "speech-svc")
    assert (settings.STT_ENGINE, settings.STT_MODEL, settings.TTS_ENGINE) == (
        "faster-whisper",
        "base.en",
        "kokoro",
    )
    assert settings.STT_MODEL_VI == "small"
    assert (settings.TTS_SLOW_SPEED, settings.TTS_NORMAL_SPEED, settings.TTS_CACHE_ENTRIES) == (
        0.8,
        1.0,
        256,
    )
    assert (settings.AUDIO_MAX_BYTES, settings.AUDIO_MAX_SECONDS) == (10 * 1024 * 1024, 60)
    assert (settings.STT_TIMEOUT_SEC, settings.TTS_TIMEOUT_SEC) == (20.0, 10.0)


def test_empty_engine_values_use_the_defaults(monkeypatch) -> None:
    _clear(monkeypatch)
    for key in ("STT_ENGINE", "TTS_ENGINE", "EMBED_ENGINE", "TTS_SLOW_SPEED", "TTS_CACHE_ENTRIES"):
        monkeypatch.setenv(key, "")
    settings = load_settings(SpeechSettings, "speech-svc")
    assert (settings.STT_ENGINE, settings.TTS_ENGINE, settings.TTS_SLOW_SPEED) == (
        "faster-whisper",
        "kokoro",
        0.8,
    )


def test_unknown_engine_and_out_of_range_speed_stop_the_service(monkeypatch, capsys) -> None:
    _clear(monkeypatch)
    monkeypatch.setenv("STT_ENGINE", "magic")
    monkeypatch.setenv("TTS_SLOW_SPEED", "9")
    monkeypatch.setenv("TTS_CACHE_ENTRIES", "-1")
    with pytest.raises(SystemExit):
        load_settings(SpeechSettings, "speech-svc")
    line = json.loads(capsys.readouterr().err.strip().splitlines()[-1])
    assert sorted(error["key"] for error in line["errors"]) == [
        "STT_ENGINE",
        "TTS_CACHE_ENTRIES",
        "TTS_SLOW_SPEED",
    ]
