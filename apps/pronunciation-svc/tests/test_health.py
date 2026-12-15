import json

import pytest
from fastapi.testclient import TestClient

from pronunciation_svc.assessment.fake_assessor import FakeAssessor
from pronunciation_svc.main import create_app
from py_common import WarmUp


async def _ok() -> None:
    return None


async def _refused() -> None:
    raise ConnectionRefusedError(111, "Connect call failed ('10.0.0.9', 5672)")


def test_health_is_up_when_rabbitmq_answers_and_the_engine_is_ready(settings) -> None:
    with TestClient(create_app(settings, probe=_ok)) as client:
        res = client.get("/health")
    assert res.status_code == 200
    body = res.json()
    assert body["service"] == "pronunciation-svc"
    assert body["status"] == "up"
    assert [c["name"] for c in body["checks"]] == ["rabbitmq", "models"]
    assert [c["status"] for c in body["checks"]] == ["up", "up"]


def test_health_is_starting_until_the_engine_is_loaded(settings) -> None:
    client = TestClient(create_app(settings, WarmUp(), probe=_ok))  # no lifespan: not loaded yet
    body = client.get("/health").json()
    assert body["status"] == "starting"
    models = next(c for c in body["checks"] if c["name"] == "models")
    assert (models["status"], models["error"]) == ("down", "warming up")


def test_health_is_down_with_503_when_rabbitmq_is_unreachable(settings) -> None:
    with TestClient(create_app(settings, probe=_refused)) as client:
        res = client.get("/health")
    assert res.status_code == 503
    body = res.json()
    assert body["status"] == "down"
    rabbit = next(c for c in body["checks"] if c["name"] == "rabbitmq")
    assert (rabbit["status"], rabbit["error"]) == ("down", "ConnectionRefusedError")


def test_an_engine_that_fails_to_load_leaves_the_service_starting(settings) -> None:
    engine = FakeAssessor(warm_up_error=RuntimeError("model files missing"))
    with TestClient(create_app(settings, assessor=engine, probe=_ok)) as client:
        assert client.get("/health").json()["status"] == "starting"


def test_does_not_start_without_rabbitmq_url(monkeypatch, capsys) -> None:
    monkeypatch.delenv("RABBITMQ_URL", raising=False)
    with pytest.raises(SystemExit) as exit_info:
        create_app()
    assert exit_info.value.code == 1
    line = json.loads(capsys.readouterr().err.strip().splitlines()[-1])
    assert line["errors"] == [{"key": "RABBITMQ_URL", "problem": "is required but not set"}]
