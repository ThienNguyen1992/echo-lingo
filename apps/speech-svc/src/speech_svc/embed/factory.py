"""Chooses the text engine from `EMBED_ENGINE` (Factory Method)."""

from speech_svc.embed.engine import EmbeddingEngine
from speech_svc.embed.fake_engine import FakeEmbeddingEngine
from speech_svc.settings import SpeechSettings


def create_embedding_engine(settings: SpeechSettings) -> EmbeddingEngine:
    if settings.EMBED_ENGINE == "fake":
        return FakeEmbeddingEngine()
    # Imported here so the fake (tests, CI) never loads the model libraries.
    from speech_svc.embed.onnx_engine import OnnxEmbeddingEngine

    return OnnxEmbeddingEngine(settings.MODEL_CACHE_DIR)
