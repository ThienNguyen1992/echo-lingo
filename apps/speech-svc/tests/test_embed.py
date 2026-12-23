"""The fake text engine and the factory (feature 016)."""

import numpy as np

from speech_svc.embed.engine import DIMENSIONS
from speech_svc.embed.factory import create_embedding_engine
from speech_svc.embed.fake_engine import FakeEmbeddingEngine
from speech_svc.settings import SpeechSettings


def test_vectors_have_the_agreed_size_and_length_1() -> None:
    vectors = np.array(FakeEmbeddingEngine().embed(["I have a dog", "…"]))
    assert vectors.shape == (2, DIMENSIONS)
    assert np.allclose(np.linalg.norm(vectors, axis=1), 1)


def test_the_same_text_gives_the_same_vector_and_shared_words_are_closer() -> None:
    engine = FakeEmbeddingEngine()
    dog, again, brown_dog, exam = np.array(
        engine.embed(["I have a dog", "I have a dog", "a brown dog", "next exam is Friday"])
    )
    assert np.array_equal(dog, again)
    assert dog @ brown_dog > dog @ exam


def test_the_factory_follows_the_setting(monkeypatch) -> None:
    assert isinstance(create_embedding_engine(SpeechSettings()), FakeEmbeddingEngine)
    monkeypatch.setenv("EMBED_ENGINE", "onnx")
    engine = create_embedding_engine(SpeechSettings())
    assert type(engine).__name__ == "OnnxEmbeddingEngine"  # built, not loaded: no download here
