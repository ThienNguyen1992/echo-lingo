"""POST /stt, POST /tts and GET /voices (T015), with the fake engines."""

import time

import numpy as np
import pytest
from fastapi.testclient import TestClient

from speech_svc.health import WarmUp
from speech_svc.main import create_app
from speech_svc.tts.engine import VOICE_IDS

JSON = {"text": "Hello there", "voice": "af_heart", "speed": "normal"}


@pytest.fixture
def client():
    with TestClient(create_app()) as client:
        yield client


def upload(client, data: bytes, mime="audio/wav", **params):
    return client.post("/stt", files={"audio": ("clip", data, mime)}, params=params)


def test_stt_returns_text_words_confidence_and_duration(client, make_wav) -> None:
    res = upload(client, make_wav(2.0))
    assert res.status_code == 200
    body = res.json()
    assert body["text"].startswith("Hello") and body["words"][0]["word"] == "Hello,"
    assert set(body["words"][0]) == {"word", "start", "end"}
    assert 0 <= body["confidence"] <= 1
    assert body["durationSec"] == pytest.approx(2.0, abs=0.01)


def test_stt_of_silence_has_empty_text_and_no_words(client, make_wav) -> None:
    body = upload(client, make_wav(1.0, level=0)).json()
    assert (body["text"], body["words"], body["confidence"]) == ("", [], 0)


def test_stt_accepts_a_language_and_refuses_a_bad_one(client, make_wav) -> None:
    assert upload(client, make_wav(1.0), language="en").status_code == 200
    res = upload(client, make_wav(1.0), language="x")
    assert res.status_code == 422 and res.json()["code"] == "VALIDATION_FAILED"


def test_stt_errors_use_the_uniform_body_with_the_request_id(client, make_wav) -> None:
    res = client.post(
        "/stt",
        files={"audio": ("clip", b"", "audio/wav")},
        headers={"x-request-id": "req-12345678"},
    )
    assert res.status_code == 422
    assert res.json() == {
        "code": "AUDIO_INVALID",
        "message": "The recording is empty",
        "requestId": "req-12345678",
    }


def test_stt_without_a_file_is_a_validation_error(client) -> None:
    res = client.post("/stt")
    assert res.status_code == 422 and res.json()["code"] == "VALIDATION_FAILED"


def test_stt_over_the_size_limit_is_413(monkeypatch, make_wav) -> None:
    monkeypatch.setenv("AUDIO_MAX_BYTES", "2048")
    with TestClient(create_app()) as client:
        res = upload(client, make_wav(1.0))
    assert res.status_code == 413 and res.json()["code"] == "AUDIO_TOO_LARGE"


def test_stt_over_the_length_limit_is_422(monkeypatch, make_wav) -> None:
    monkeypatch.setenv("AUDIO_MAX_SECONDS", "1")
    with TestClient(create_app()) as client:
        res = upload(client, make_wav(2.5))
    assert res.status_code == 422 and res.json()["code"] == "AUDIO_INVALID"


class SlowStt:
    def warm_up(self) -> None: ...

    def transcribe(self, samples: np.ndarray, *, language: str):
        time.sleep(1.4)


def test_stt_over_the_time_limit_is_504(monkeypatch, make_wav) -> None:
    monkeypatch.setenv("STT_TIMEOUT_SEC", "1")
    with TestClient(create_app(stt=SlowStt())) as client:
        res = upload(client, make_wav(1.0))
    assert res.status_code == 504 and res.json()["code"] == "UPSTREAM_TIMEOUT"


def test_tts_returns_ogg_with_duration_and_cache_headers(client) -> None:
    first = client.post("/tts", json=JSON)
    again = client.post("/tts", json=JSON)
    assert first.status_code == 200 and first.headers["content-type"] == "audio/ogg"
    assert first.content.startswith(b"OggS")
    assert int(first.headers["x-audio-duration-ms"]) >= 300
    assert (first.headers["x-cache"], again.headers["x-cache"]) == ("miss", "hit")
    assert again.content == first.content


def test_tts_slow_is_not_a_cache_hit_for_normal(client) -> None:
    client.post("/tts", json=JSON)
    assert client.post("/tts", json={**JSON, "speed": "slow"}).headers["x-cache"] == "miss"


@pytest.mark.parametrize(
    "bad",
    [
        {"voice": "xx_unknown"},
        {"speed": "fast"},
        {"text": ""},
        {"text": "a" * 501},
        {"voice": None},
    ],
)
def test_tts_refuses_bad_bodies_with_422(client, bad) -> None:
    res = client.post("/tts", json={**JSON, **bad})
    assert res.status_code == 422 and res.json()["code"] == "VALIDATION_FAILED"


@pytest.mark.parametrize("voice", VOICE_IDS)
def test_tts_accepts_every_profile_voice(client, voice: str) -> None:
    res = client.post("/tts", json={**JSON, "voice": voice})
    assert res.status_code == 200 and res.headers["content-type"] == "audio/ogg"


def test_tts_accepts_500_characters(client) -> None:
    assert client.post("/tts", json={**JSON, "text": "a" * 500}).status_code == 200


def test_voices_are_the_profile_voices(client) -> None:
    res = client.get("/voices")
    assert res.status_code == 200
    body = res.json()
    assert [v["id"] for v in body] == list(VOICE_IDS)
    assert {v["gender"] for v in body} == {"female", "male"}
    assert [v["accent"] for v in body] == ["american", "american", "british", "british"]


def test_routes_answer_503_until_the_models_are_ready(make_wav) -> None:
    app = create_app(warm_up=WarmUp())
    client = TestClient(app)  # no lifespan: nothing was loaded
    res = client.post("/tts", json=JSON)
    assert res.status_code == 503 and res.json()["code"] == "UPSTREAM_UNAVAILABLE"
    assert upload(client, make_wav(1.0)).status_code == 503


def test_the_openapi_document_lists_the_three_routes(client) -> None:
    paths = client.get("/openapi.json").json()["paths"]
    assert {"/stt", "/tts", "/voices", "/health"} <= set(paths)
    assert set(paths["/stt"]["post"]["responses"]) >= {"200", "413", "422", "503", "504"}
