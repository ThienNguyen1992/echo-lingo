"""pronunciation-svc settings (contracts/routing-and-logging.md)."""

from pydantic import AmqpDsn, Field

from py_common.settings import ServiceSettings


class PronunciationSettings(ServiceSettings):
    PORT: int = Field(default=8002, ge=1, le=65535)
    MODEL_CACHE_DIR: str = "/models"
    # Scores are published as events (SD-08): the broker is required.
    RABBITMQ_URL: AmqpDsn
