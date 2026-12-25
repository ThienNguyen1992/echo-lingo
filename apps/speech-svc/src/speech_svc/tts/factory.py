"""Chooses the voice engine from `TTS_ENGINE` (Factory Method)."""

from speech_svc.settings import SpeechSettings
from speech_svc.tts.engine import TtsEngine
from speech_svc.tts.fake_engine import FakeTtsEngine


def create_tts_engine(settings: SpeechSettings) -> TtsEngine:
    if settings.TTS_ENGINE == "fake":
        return FakeTtsEngine()
    # Imported here so the fake (tests, CI) never loads the model libraries.
    from speech_svc.tts.kokoro_engine import KokoroEngine

    return KokoroEngine(settings.MODEL_CACHE_DIR)
