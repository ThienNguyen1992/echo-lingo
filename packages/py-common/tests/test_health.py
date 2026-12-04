import asyncio

from fastapi import FastAPI
from fastapi.testclient import TestClient

from py_common import HealthCheck, ServiceHealth, create_health_router, describe_error


async def _ok() -> None:
    return None


async def _fail() -> None:
    raise RuntimeError("cannot reach amqp://echo:s3cret@rabbitmq:5672")


async def _slow() -> None:
    await asyncio.sleep(1)


def _client(checks=(), is_ready=lambda: True) -> TestClient:
    app = FastAPI()
    app.include_router(create_health_router("speech-svc", "1.2.3", checks, is_ready))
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


def test_health_is_starting_while_not_ready() -> None:
    assert _client(is_ready=lambda: False).get("/health").json()["status"] == "starting"


def test_required_check_down_makes_the_service_down_with_503() -> None:
    res = _client([HealthCheck("models", _ok), HealthCheck("rabbitmq", _fail)]).get("/health")
    assert res.status_code == 503
    body = res.json()
    assert body["status"] == "down"
    assert body["checks"][0]["status"] == "up"
    assert body["checks"][1]["status"] == "down"
    assert "s3cret" not in body["checks"][1]["error"]


def test_optional_check_down_does_not_make_the_service_down() -> None:
    res = _client([HealthCheck("models", _fail, required=False)]).get("/health")
    assert res.status_code == 200
    assert res.json()["status"] == "up"


def test_slow_check_times_out() -> None:
    check = HealthCheck("minio", _slow, timeout_s=0.05)
    body = _client([check]).get("/health").json()
    assert body["checks"][0]["error"] == "timed out after 50 ms"


def test_describe_error_masks_credentials_and_truncates() -> None:
    assert "s3cret" not in describe_error(RuntimeError("amqp://echo:s3cret@rabbitmq:5672 down"))
    assert "amqp://***@rabbitmq:5672" in describe_error(RuntimeError("amqp://u:p@rabbitmq:5672"))
    assert len(describe_error(RuntimeError("x" * 500))) <= 120
