"""The app wiring: services exist only once the engine is loaded (T016)."""

from fastapi import Depends, FastAPI
from fastapi.testclient import TestClient

from pronunciation_svc.assessment.fake_assessor import FakeAssessor
from pronunciation_svc.errors import PronunciationError, assess_busy
from pronunciation_svc.main import create_app
from pronunciation_svc.reference.fake import FakeReferenceAudio
from pronunciation_svc.reporting.fake import FakeAttemptReporter
from pronunciation_svc.services import Services, get_services

RID = "0b7a1f7e-4f55-4c4f-9a53-0d2f1f5a6c11"


async def _ok() -> None:
    return None


def _app_with_probe_routes(settings, **ports) -> FastAPI:
    app = create_app(settings, probe=_ok, **ports)

    @app.get("/_services")
    async def services_route(services: Services = Depends(get_services)) -> dict:  # noqa: B008
        return {
            "engine": type(services.assessor).__name__,
            "reference": services.reference is not None,
            "reporter": services.reporter is not None,
            "has_content": len(services.content.categories) > 0,
        }

    @app.get("/_busy")
    async def busy_route() -> None:
        raise assess_busy()

    @app.get("/_down")
    async def down_route() -> None:
        raise PronunciationError(503, "UPSTREAM_UNAVAILABLE", "x")

    @app.get("/_needs/{number}")
    async def needs_route(number: int) -> dict:
        return {"number": number}

    return app


def test_services_are_built_once_the_engine_is_loaded(settings) -> None:
    ports = {
        "assessor": FakeAssessor(),
        "reference": FakeReferenceAudio(),
        "reporter": FakeAttemptReporter(),
    }
    with TestClient(_app_with_probe_routes(settings, **ports)) as client:
        body = client.get("/_services").json()
    assert body == {
        "engine": "ConcurrencyLimitedAssessor",
        "reference": True,
        "reporter": True,
        "has_content": True,
    }


def test_the_engine_is_chosen_by_the_settings_when_none_is_given(settings) -> None:
    with TestClient(_app_with_probe_routes(settings)) as client:
        body = client.get("/_services").json()
    assert (body["engine"], body["reference"], body["reporter"]) == (
        "ConcurrencyLimitedAssessor",
        True,  # speech-svc over HTTP is the default source of the model voice
        True,  # and RabbitMQ the way attempts reach progress
    )


def test_before_the_engine_is_loaded_the_routes_answer_503_with_no_score(settings) -> None:
    failing = FakeAssessor(warm_up_error=RuntimeError("model files missing"))
    with TestClient(_app_with_probe_routes(settings, assessor=failing)) as client:
        res = client.get("/_services")
    assert res.status_code == 503
    body = res.json()
    assert body["code"] == "UPSTREAM_UNAVAILABLE"
    assert set(body) == {"code", "message", "requestId"}  # nothing a client could take for a score


def test_a_busy_answer_carries_retry_after(settings) -> None:
    with TestClient(_app_with_probe_routes(settings)) as client:
        res = client.get("/_busy")
    assert (res.status_code, res.json()["code"], res.headers["retry-after"]) == (
        503,
        "ASSESS_BUSY",
        "3",
    )


def test_errors_use_the_uniform_body_with_the_request_id(settings) -> None:
    with TestClient(_app_with_probe_routes(settings)) as client:
        res = client.get("/_down", headers={"x-request-id": RID})
    assert res.json() == {"code": "UPSTREAM_UNAVAILABLE", "message": "x", "requestId": RID}
    assert res.headers["x-request-id"] == RID


def test_a_bad_parameter_is_422_validation_failed(settings) -> None:
    with TestClient(_app_with_probe_routes(settings)) as client:
        res = client.get("/_needs/abc")
    assert (res.status_code, res.json()["code"]) == (422, "VALIDATION_FAILED")
    assert res.json()["details"]["issues"][0]["path"] == "path.number"
