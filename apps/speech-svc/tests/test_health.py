from fastapi.testclient import TestClient

from speech_svc.health import WarmUp
from speech_svc.main import create_app


def test_health_is_starting_until_warm_up_is_done() -> None:
    warm_up = WarmUp()
    client = TestClient(create_app(warm_up=warm_up))

    res = client.get("/health")
    assert res.status_code == 200
    body = res.json()
    assert body["service"] == "speech-svc"
    assert body["status"] == "starting"
    [models] = body["checks"]
    assert (models["name"], models["status"], models["error"]) == ("models", "down", "warming up")

    warm_up.mark_ready()
    body = client.get("/health").json()
    assert body["status"] == "up"
    assert body["checks"][0]["name"] == "models"
    assert body["checks"][0]["status"] == "up"


def test_app_warms_up_on_startup() -> None:
    # Entering the client runs the lifespan, which marks the (not yet existing) models ready.
    with TestClient(create_app()) as client:
        assert client.get("/health").json()["status"] == "up"
