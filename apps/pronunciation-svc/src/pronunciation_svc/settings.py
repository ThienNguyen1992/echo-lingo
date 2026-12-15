"""pronunciation-svc settings (contracts/routing-and-logging.md, specs/008 pronunciation-api.md)."""

from typing import Literal

from pydantic import AmqpDsn, AnyHttpUrl, Field, ValidationInfo, field_validator

from py_common.settings import ServiceSettings

AssessorEngineName = Literal["openpronounce", "fake"]


class PronunciationSettings(ServiceSettings):
    PORT: int = Field(default=8002, ge=1, le=65535)
    # Downloaded scoring models live here (the `model-cache` volume).
    MODEL_CACHE_DIR: str = "/models"
    # Scores are published as events (SD-08): the broker is required.
    RABBITMQ_URL: AmqpDsn
    # Only used to refuse the fake engine in production (spec FR-024, SC-010).
    NODE_ENV: str = "development"

    # `fake` returns scripted numbers: tests, CI and demos of the interface only.
    ASSESSOR_ENGINE: AssessorEngineName = "openpronounce"
    # Words the fake engine pronounces wrongly, comma separated (e2e runs only).
    FAKE_WRONG_WORDS: str = ""
    # true loads one scoring checkpoint instead of the full set: faster, a little less exact.
    PRONUNCIATION_FAST: bool = False

    # Scoring slots, waiting room and time budget (research R9).
    ASSESS_CONCURRENCY: int = Field(default=1, ge=1, le=8)
    ASSESS_QUEUE_MAX: int = Field(default=2, ge=0, le=20)
    ASSESS_TIMEOUT_SEC: float = Field(default=20.0, ge=1, le=120)
    # Limits of a practice recording (the size cap is the one of speech-svc).
    ASSESS_MAX_SECONDS: int = Field(default=30, ge=1, le=120)
    AUDIO_MAX_BYTES: int = Field(default=10 * 1024 * 1024, ge=1024)

    # Word rating thresholds on the engine's error confidence (research R5).
    RATING_YELLOW: float = Field(default=0.35, ge=0, le=1)
    RATING_RED: float = Field(default=0.60, ge=0, le=1)

    # Model reading (speech-svc /tts), used for the reference pitch.
    REFERENCE_VOICE: str = Field(default="af_heart", min_length=1, max_length=40)
    SPEECH_SVC_URL: AnyHttpUrl = AnyHttpUrl("http://localhost:8001")
    SPEECH_TIMEOUT_SEC: float = Field(default=10.0, ge=1, le=60)

    @field_validator("RATING_RED")
    @classmethod
    def _red_above_yellow(cls, value: float, info: ValidationInfo) -> float:
        yellow = info.data.get("RATING_YELLOW")
        if yellow is not None and value <= yellow:
            raise ValueError("must be higher than RATING_YELLOW")
        return value

    @field_validator("ASSESSOR_ENGINE")
    @classmethod
    def _no_fake_in_production(
        cls, value: AssessorEngineName, info: ValidationInfo
    ) -> AssessorEngineName:
        if value == "fake" and info.data.get("NODE_ENV") == "production":
            raise ValueError("fake is not allowed when NODE_ENV=production")
        return value

    @property
    def fake_wrong_words(self) -> frozenset[str]:
        return frozenset(w.strip().lower() for w in self.FAKE_WRONG_WORDS.split(",") if w.strip())
