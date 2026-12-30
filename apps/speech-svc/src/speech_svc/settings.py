"""speech-svc settings (contracts/routing-and-logging.md, specs/004 contracts/speech-api.md)."""

from typing import Literal

from pydantic import Field

from py_common.settings import ServiceSettings

SttEngineName = Literal["faster-whisper", "fake"]
TtsEngineName = Literal["kokoro", "fake"]
EmbedEngineName = Literal["onnx", "fake"]


class SpeechSettings(ServiceSettings):
    PORT: int = Field(default=8001, ge=1, le=65535)
    # Downloaded STT/TTS/text models live here (the `model-cache` volume, FR-018).
    MODEL_CACHE_DIR: str = "/models"

    # Engines: `fake` needs no model and is used by tests and CI (research R10).
    STT_ENGINE: SttEngineName = "faster-whisper"
    STT_MODEL: str = "base.en"
    # Hears again what does not sound like clear English; `off` = English only.
    STT_MODEL_VI: str = "small"
    TTS_ENGINE: TtsEngineName = "kokoro"
    # Engine rate of the two profile speeds (`speechRate`: slow | normal).
    TTS_SLOW_SPEED: float = Field(default=0.8, ge=0.5, le=2.0)
    TTS_NORMAL_SPEED: float = Field(default=1.0, ge=0.5, le=2.0)
    # Synthesised sentences kept in memory (LRU); 0 turns the cache off.
    TTS_CACHE_ENTRIES: int = Field(default=256, ge=0, le=10_000)

    # Texts to vectors for the learner memory (feature 016).
    EMBED_ENGINE: EmbedEngineName = "onnx"

    # Limits of a spoken turn (voice-api.md "Limits and codes").
    AUDIO_MAX_BYTES: int = Field(default=10 * 1024 * 1024, ge=1024)
    AUDIO_MAX_SECONDS: int = Field(default=60, ge=1, le=300)
    # Time budgets; going over answers 504.
    STT_TIMEOUT_SEC: float = Field(default=20.0, ge=1, le=120)
    TTS_TIMEOUT_SEC: float = Field(default=10.0, ge=1, le=60)
    # What the fake recogniser "hears" in any audio that is not silence.
    STT_FAKE_TEXT: str = "Hello, I would like to practise my English today."
