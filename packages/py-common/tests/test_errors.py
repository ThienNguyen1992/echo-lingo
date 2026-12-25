from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient
from pydantic import BaseModel

from py_common import install_correlation, install_error_handlers


class Body(BaseModel):
    text: str


def _client() -> TestClient:
    app = FastAPI()
    install_correlation(app)
    install_error_handlers(app)

    @app.get("/missing")
    def missing() -> None:
        raise HTTPException(status_code=404, detail="Sentence not found")

    @app.post("/assess")
    def assess(body: Body) -> dict[str, str]:
        return {"text": body.text}

    @app.get("/crash")
    def crash() -> None:
        raise RuntimeError("password=hunter2 in /srv/app/secret.py")

    return TestClient(app, raise_server_exceptions=False)


def _assert_error(res, status: int, code: str) -> dict:
    assert res.status_code == status
    body = res.json()
    assert set(body) <= {"code", "message", "requestId", "details"}
    assert body["code"] == code
    assert body["requestId"] == "py-error-0001"
    assert res.headers["x-request-id"] == "py-error-0001"
    return body


HEADERS = {"x-request-id": "py-error-0001"}


def test_http_exception_maps_to_not_found() -> None:
    body = _assert_error(_client().get("/missing", headers=HEADERS), 404, "NOT_FOUND")
    assert body["message"] == "Sentence not found"


def test_unknown_route_maps_to_not_found() -> None:
    _assert_error(_client().get("/nope", headers=HEADERS), 404, "NOT_FOUND")


def test_validation_error_lists_fields() -> None:
    res = _client().post("/assess", json={}, headers=HEADERS)
    body = _assert_error(res, 400, "VALIDATION_FAILED")
    assert body["details"]["issues"][0]["path"] == "body.text"


def test_unexpected_error_hides_details() -> None:
    body = _assert_error(_client().get("/crash", headers=HEADERS), 500, "INTERNAL_ERROR")
    assert body["message"] == "Internal server error"
    assert "hunter2" not in str(body)
    assert "Traceback" not in str(body)
