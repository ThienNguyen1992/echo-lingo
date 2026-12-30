"""Chooses the recogniser from `STT_ENGINE` (Factory Method)."""

from speech_svc.settings import SpeechSettings
from speech_svc.stt.engine import SttEngine
from speech_svc.stt.fake_engine import FakeSttEngine


def create_stt_engine(settings: SpeechSettings) -> SttEngine:
    if settings.STT_ENGINE == "fake":
        return FakeSttEngine(settings.STT_FAKE_TEXT)
    # Imported here so the fake (tests, CI) never loads the model libraries.
    from speech_svc.stt.faster_whisper_engine import FasterWhisperEngine

    vietnamese = None if settings.STT_MODEL_VI == "off" else settings.STT_MODEL_VI
    return FasterWhisperEngine(
        settings.STT_MODEL, settings.MODEL_CACHE_DIR, vietnamese_model=vietnamese
    )
