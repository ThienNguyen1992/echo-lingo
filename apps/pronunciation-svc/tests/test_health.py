from fastapi.testclient import TestClient

from pronunciation_svc.main import app


def test_health_is_up() -> None:
    body = TestClient(app).get("/health").json()
    assert body["service"] == "pronunciation-svc"
    assert body["status"] == "up"
