"""GET /health for Python services - mirrors data-model.md ServiceHealth (packages/contracts)."""

import asyncio
import re
import time
from collections.abc import Awaitable, Callable, Sequence
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Literal

from fastapi import APIRouter
from fastapi.responses import JSONResponse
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
DependencyName = Literal["postgres", "redis", "rabbitmq", "minio", "models"]

DEPENDENCY_TIMEOUT_S = 2.0
_URL_CREDENTIALS = re.compile(r"([a-z][a-z0-9+.-]*://)[^\s/@]+@", re.IGNORECASE)
_MAX_ERROR_LENGTH = 120


class DependencyCheck(BaseModel):
    name: DependencyName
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


@dataclass(frozen=True)
class HealthCheck:
    """One dependency: `probe` returns when it answers and raises otherwise.

    A `required` check that is down makes the whole service `down`; an optional one (e.g. models
    still loading) is only reported.
    """

    name: DependencyName
    probe: Callable[[], Awaitable[None]]
    required: bool = True
    timeout_s: float = DEPENDENCY_TIMEOUT_S


class WarmUp:
    """Readiness flag of a service that loads models at start-up (`starting` until it is ready)."""

    def __init__(self) -> None:
        self._ready = False

    @property
    def ready(self) -> bool:
        return self._ready

    def mark_ready(self) -> None:
        self._ready = True

    def models_check(self) -> HealthCheck:
        async def probe() -> None:
            if not self._ready:
                raise RuntimeError("warming up")

        # Optional: models still loading means `starting`, not `down`.
        return HealthCheck("models", probe, required=False)


def describe_error(error: BaseException) -> str:
    """Short, safe text for DependencyCheck.error (no credentials, no stack trace)."""
    if isinstance(error, OSError):
        return type(error).__name__
    text = str(error) or type(error).__name__
    text = _URL_CREDENTIALS.sub(r"\1***@", text)
    return text if len(text) <= _MAX_ERROR_LENGTH else text[: _MAX_ERROR_LENGTH - 1] + "…"


async def run_check(check: HealthCheck) -> DependencyCheck:
    started = time.perf_counter()
    try:
        await asyncio.wait_for(check.probe(), timeout=check.timeout_s)
        status, error = "up", None
    except TimeoutError:
        status, error = "down", f"timed out after {round(check.timeout_s * 1000)} ms"
    except Exception as exc:  # noqa: BLE001 - any failure means the dependency is down
        status, error = "down", describe_error(exc)
    latency = round((time.perf_counter() - started) * 1000)
    return DependencyCheck(name=check.name, status=status, latencyMs=latency, error=error)


def overall_status(
    checks: Sequence[HealthCheck], results: Sequence[DependencyCheck], ready: bool
) -> ServiceStatus:
    """data-model.md ServiceHealth.status: down > starting > up."""
    if any(c.required and r.status == "down" for c, r in zip(checks, results, strict=True)):
        return "down"
    return "up" if ready else "starting"


def create_health_router(
    service: ComponentName,
    version: str,
    checks: Sequence[HealthCheck] = (),
    is_ready: Callable[[], bool] = lambda: True,
) -> APIRouter:
    """Build the /health router: 200 when up or starting, 503 when down.

    `is_ready` lets a service report `starting` while it warms up (e.g. loading models).
    """
    router = APIRouter()
    started_at = time.monotonic()

    @router.get("/health", response_model=ServiceHealth, response_model_exclude_none=True)
    async def health() -> JSONResponse:
        results = list(await asyncio.gather(*(run_check(c) for c in checks)))
        report = ServiceHealth(
            service=service,
            status=overall_status(checks, results, is_ready()),
            version=version,
            uptimeSec=int(time.monotonic() - started_at),
            checks=results,
            timestamp=datetime.now(UTC).isoformat(timespec="milliseconds").replace("+00:00", "Z"),
        )
        return JSONResponse(
            report.model_dump(exclude_none=True),
            status_code=503 if report.status == "down" else 200,
        )

    return router
