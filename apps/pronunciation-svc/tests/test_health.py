import json

import pytest
from fastapi.testclient import TestClient

from pronunciation_svc.main import create_app
from pronunciation_svc.settings import PronunciationSettings

SETTINGS = PronunciationSettings(RABBITMQ_URL="amqp://echo:pw@rabbitmq:5672")


async def _ok() -> None:
    return None


async def _refused() -> None:
    raise ConnectionRefusedError(111, "Connect call failed ('10.0.0.9', 5672)")


def test_health_is_up_when_rabbitmq_answers() -> None:
    res = TestClient(create_app(SETTINGS, probe=_ok)).get("/health")
    assert res.status_code == 200
    body = res.json()
    assert body["service"] == "pronunciation-svc"
    assert body["status"] == "up"
    assert body["checks"][0]["name"] == "rabbitmq"
    assert body["checks"][0]["status"] == "up"


def test_health_is_down_with_503_when_rabbitmq_is_unreachable() -> None:
    res = TestClient(create_app(SETTINGS, probe=_refused)).get("/health")
    assert res.status_code == 503
    body = res.json()
    assert body["status"] == "down"
    assert body["checks"][0]["status"] == "down"
    assert body["checks"][0]["error"] == "ConnectionRefusedError"


def test_does_not_start_without_rabbitmq_url(monkeypatch, capsys) -> None:
    monkeypatch.delenv("RABBITMQ_URL", raising=False)
    with pytest.raises(SystemExit) as exit_info:
        create_app()
    assert exit_info.value.code == 1
    line = json.loads(capsys.readouterr().err.strip().splitlines()[-1])
    assert line["errors"] == [{"key": "RABBITMQ_URL", "problem": "is required but not set"}]
