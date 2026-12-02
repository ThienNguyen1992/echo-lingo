from fastapi import FastAPI
from fastapi.testclient import TestClient

from py_common import ServiceHealth, create_health_router


def _client(status: str = "up") -> TestClient:
    app = FastAPI()
    app.include_router(create_health_router("speech-svc", "1.2.3", lambda: status))
    return TestClient(app)


def test_health_returns_service_health_shape() -> None:
    res = _client().get("/health")
    assert res.status_code == 200
    body = ServiceHealth.model_validate(res.json())
    assert body.service == "speech-svc"
    assert body.status == "up"
    assert body.version == "1.2.3"
    assert body.checks == []
    assert body.timestamp.endswith("Z")


def test_health_reports_starting_from_provider() -> None:
    assert _client("starting").get("/health").json()["status"] == "starting"
