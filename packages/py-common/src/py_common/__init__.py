"""Shared building blocks for EchoLingo Python services: health, JSON logs, request id, errors."""

from py_common.correlation import (
    CorrelationMiddleware,
    current_request_id,
    install_correlation,
    resolve_request_id,
)
from py_common.errors import error_response, install_error_handlers
from py_common.full_speed import run_at_full_speed
from py_common.health import (
    ComponentName,
    DependencyCheck,
    HealthCheck,
    ServiceHealth,
    ServiceStatus,
    WarmUp,
    create_health_router,
    describe_error,
    run_check,
)
from py_common.logging import configure_logging, get_logger

__all__ = [
    "ComponentName",
    "CorrelationMiddleware",
    "DependencyCheck",
    "HealthCheck",
    "ServiceHealth",
    "ServiceStatus",
    "WarmUp",
    "configure_logging",
    "create_health_router",
    "current_request_id",
    "describe_error",
    "error_response",
    "get_logger",
    "install_correlation",
    "install_error_handlers",
    "resolve_request_id",
    "run_at_full_speed",
    "run_check",
]
