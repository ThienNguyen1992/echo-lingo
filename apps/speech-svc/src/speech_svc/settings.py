"""speech-svc settings (contracts/routing-and-logging.md)."""

from pydantic import Field

from py_common.settings import ServiceSettings


class SpeechSettings(ServiceSettings):
    PORT: int = Field(default=8001, ge=1, le=65535)
    # Downloaded STT/TTS models live here (the `model-cache` volume, FR-018).
    MODEL_CACHE_DIR: str = "/models"
