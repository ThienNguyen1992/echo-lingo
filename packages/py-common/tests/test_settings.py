import json

import pytest
from pydantic import AmqpDsn, Field

from py_common.settings import ServiceSettings, load_settings


class DemoSettings(ServiceSettings):
    RABBITMQ_URL: AmqpDsn
    PORT: int = Field(default=8002, ge=1, le=65535)
    MODEL_CACHE_DIR: str = "/models"


def _fail(monkeypatch, capsys, **env: str) -> dict:
    for key in ("RABBITMQ_URL", "PORT", "MODEL_CACHE_DIR", "LOG_LEVEL"):
        monkeypatch.delenv(key, raising=False)
    for key, value in env.items():
        monkeypatch.setenv(key, value)
    with pytest.raises(SystemExit) as exit_info:
        load_settings(DemoSettings, "pronunciation-svc")
    assert exit_info.value.code == 1
    return json.loads(capsys.readouterr().err.strip().splitlines()[-1])


def test_defaults_and_valid_values(monkeypatch) -> None:
    monkeypatch.setenv("RABBITMQ_URL", "amqp://echo:pw@rabbitmq:5672")
    monkeypatch.delenv("PORT", raising=False)
    settings = load_settings(DemoSettings, "pronunciation-svc")
    assert settings.PORT == 8002
    assert settings.MODEL_CACHE_DIR == "/models"
    assert settings.LOG_LEVEL == "info"


def test_missing_and_invalid_keys_are_all_named(monkeypatch, capsys) -> None:
    line = _fail(monkeypatch, capsys, PORT="abc", LOG_LEVEL="loud")
    assert line["level"] == "fatal"
    assert line["service"] == "pronunciation-svc"
    keys = [error["key"] for error in line["errors"]]
    assert sorted(keys) == ["LOG_LEVEL", "PORT", "RABBITMQ_URL"]
    assert "RABBITMQ_URL is required but not set" in line["msg"]


def test_empty_string_counts_as_missing(monkeypatch, capsys) -> None:
    line = _fail(monkeypatch, capsys, RABBITMQ_URL="")
    assert line["errors"] == [{"key": "RABBITMQ_URL", "problem": "is required but not set"}]


def test_wrong_url_scheme_is_named_without_the_value(monkeypatch, capsys) -> None:
    line = _fail(monkeypatch, capsys, RABBITMQ_URL="http://echo:secret-pw@rabbitmq:5672")
    assert line["errors"][0]["key"] == "RABBITMQ_URL"
    assert "secret-pw" not in json.dumps(line)
