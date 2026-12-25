import json
import re

from fastapi import FastAPI
from fastapi.testclient import TestClient

from py_common import configure_logging, create_health_router, install_correlation
from py_common.correlation import current_request_id

UUID_V4 = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$")


def _app() -> FastAPI:
    app = FastAPI()
    install_correlation(app)
    app.include_router(create_health_router("speech-svc", "1.0.0"))

    @app.get("/echo")
    def echo() -> dict[str, str | None]:
        return {"requestId": current_request_id()}

    return app


def test_valid_request_id_is_kept_echoed_and_visible_in_handlers() -> None:
    res = TestClient(_app()).get("/echo", headers={"x-request-id": "py-trace-0001"})
    assert res.headers["x-request-id"] == "py-trace-0001"
    assert res.json() == {"requestId": "py-trace-0001"}


def test_missing_or_invalid_request_id_is_replaced_by_a_uuid() -> None:
    client = TestClient(_app())
    for headers in ({}, {"x-request-id": "bad id!"}, {"x-request-id": "short"}):
        res = client.get("/echo", headers=headers)
        assert UUID_V4.match(res.headers["x-request-id"])
        assert res.json()["requestId"] == res.headers["x-request-id"]


def test_request_log_is_json_with_required_keys(capsys) -> None:
    configure_logging("speech-svc", "info")
    TestClient(_app()).get("/echo", headers={"x-request-id": "py-trace-0002"})
    lines = [json.loads(line) for line in capsys.readouterr().out.splitlines() if line]
    completed = [line for line in lines if line.get("msg") == "request completed"]
    assert completed, lines
    record = completed[-1]
    assert record["service"] == "speech-svc"
    assert record["level"] == "info"
    assert record["requestId"] == "py-trace-0002"
    assert record["time"].endswith("Z")
    assert record["statusCode"] == 200


def test_health_checks_without_request_id_are_not_logged(capsys) -> None:
    configure_logging("speech-svc", "info")
    client = TestClient(_app())
    client.get("/health")
    assert "request completed" not in capsys.readouterr().out
    client.get("/health", headers={"x-request-id": "gateway-call-01"})
    assert "gateway-call-01" in capsys.readouterr().out
