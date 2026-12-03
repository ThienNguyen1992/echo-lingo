from fastapi.testclient import TestClient

from pronunciation_svc.main import create_app


async def _ok() -> None:
    return None


async def _refused() -> None:
    raise ConnectionRefusedError(111, "Connect call failed ('10.0.0.9', 5672)")


def test_health_is_up_when_rabbitmq_answers() -> None:
    res = TestClient(create_app(rabbitmq_probe=_ok)).get("/health")
    assert res.status_code == 200
    body = res.json()
    assert body["service"] == "pronunciation-svc"
    assert body["status"] == "up"
    assert body["checks"][0]["name"] == "rabbitmq"
    assert body["checks"][0]["status"] == "up"


def test_health_is_down_with_503_when_rabbitmq_is_unreachable() -> None:
    res = TestClient(create_app(rabbitmq_probe=_refused)).get("/health")
    assert res.status_code == 503
    body = res.json()
    assert body["status"] == "down"
    assert body["checks"][0]["status"] == "down"
    assert body["checks"][0]["error"] == "ConnectionRefusedError"


def test_missing_rabbitmq_url_is_named(monkeypatch) -> None:
    monkeypatch.delenv("RABBITMQ_URL", raising=False)
    body = TestClient(create_app()).get("/health").json()
    assert body["checks"][0]["error"] == "RABBITMQ_URL is not set"
