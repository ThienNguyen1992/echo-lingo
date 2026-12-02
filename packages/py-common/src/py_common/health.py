"""GET /health for Python services - mirrors data-model.md ServiceHealth (packages/contracts)."""

import time
from collections.abc import Callable
from datetime import UTC, datetime
from typing import Literal

from fastapi import APIRouter
from pydantic import BaseModel, Field

ComponentName = Literal[
    "web",
    "api-gateway",
    "user-svc",
    "conversation-svc",
    "media-svc",
    "speech-svc",
    "pronunciation-svc",
]
ServiceStatus = Literal["up", "starting", "down"]


class DependencyCheck(BaseModel):
    name: Literal["postgres", "redis", "rabbitmq", "minio", "models"]
    status: Literal["up", "down"]
    latencyMs: int | None = Field(default=None, ge=0)  # noqa: N815 - JSON field name from contract
    error: str | None = None


class ServiceHealth(BaseModel):
    service: ComponentName
    status: ServiceStatus
    version: str = Field(min_length=1)
    uptimeSec: int = Field(ge=0)  # noqa: N815 - JSON field name from contract
    checks: list[DependencyCheck]
    timestamp: str


def create_health_router(
    service: ComponentName,
    version: str,
    status_provider: Callable[[], ServiceStatus] = lambda: "up",
) -> APIRouter:
    """Build the /health router.

    `status_provider` lets a service report `starting` while it warms up (e.g. loading models).
    """
    router = APIRouter()
    started_at = time.monotonic()

    @router.get("/health", response_model=ServiceHealth, response_model_exclude_none=True)
    def health() -> ServiceHealth:
        return ServiceHealth(
            service=service,
            status=status_provider(),
            version=version,
            uptimeSec=int(time.monotonic() - started_at),
            checks=[],
            timestamp=datetime.now(UTC).isoformat(timespec="milliseconds").replace("+00:00", "Z"),
        )

    return router
