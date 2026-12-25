"""POST /embeddings (feature 016), with the fake engine."""

import logging

import pytest
from fastapi.testclient import TestClient

from speech_svc.embed.fake_engine import FakeEmbeddingEngine
from speech_svc.main import create_app


class BrokenEngine:
    def warm_up(self) -> None:
        raise OSError("no network")

    def embed(self, texts: list[str]) -> list[list[float]]:
        raise AssertionError("never asked")


@pytest.fixture
def client():
    with TestClient(create_app()) as client:
        yield client


def test_one_vector_per_text_in_the_same_order(client) -> None:
    texts = ["I have a dog", "Tôi học ở Đà Nẵng"]
    res = client.post("/embeddings", json={"texts": texts})
    assert res.status_code == 200
    assert res.json() == {"vectors": FakeEmbeddingEngine().embed(texts), "dimensions": 384}


@pytest.mark.parametrize("texts", [[], [""], ["x" * 1_001], ["x"] * 33])
def test_a_bad_list_of_texts_is_422(client, texts) -> None:
    res = client.post("/embeddings", json={"texts": texts})
    assert (res.status_code, res.json()["code"]) == (422, "VALIDATION_FAILED")


def test_the_largest_allowed_request_is_accepted(client) -> None:
    res = client.post("/embeddings", json={"texts": ["x" * 1_000] * 32})
    assert len(res.json()["vectors"]) == 32


def test_without_the_text_model_speech_goes_on(make_wav) -> None:
    with TestClient(create_app(embedder=BrokenEngine())) as client:
        res = client.post("/embeddings", json={"texts": ["hello"]})
        assert (res.status_code, res.json()["code"]) == (503, "UPSTREAM_UNAVAILABLE")
        assert client.get("/health").json()["status"] == "up"
        assert client.post("/stt", files={"audio": ("a", make_wav(1.0))}).status_code == 200
        said = client.post("/tts", json={"text": "Hi", "voice": "af_heart", "speed": "normal"})
        assert said.status_code == 200


def test_the_text_never_reaches_the_logs(client, caplog) -> None:
    # The app replaced the root handlers when it started, so caplog's is added again.
    logging.getLogger().addHandler(caplog.handler)
    client.post("/embeddings", json={"texts": ["my secret hobby"]})
    client.post("/embeddings", json={"texts": ["my secret hobby", ""]})
    logging.getLogger().removeHandler(caplog.handler)
    logged = [str(vars(record)) for record in caplog.records]
    assert any("/embeddings" in line for line in logged)  # the request itself is logged
    assert not any("secret hobby" in line for line in logged)
