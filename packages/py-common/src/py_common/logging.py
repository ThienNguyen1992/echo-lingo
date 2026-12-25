"""JSON logs for Python services - same keys as Nest (data-model.md LogRecord).

Every line: `time` (ISO, UTC), `level`, `service`, `msg`, plus `requestId` inside a request
(bound by the correlation middleware). stdlib loggers (uvicorn, libraries) go through the same
formatter, so a container only ever prints JSON.
"""

import logging
import sys

import structlog
from structlog.typing import EventDict, Processor, WrappedLogger

# data-model.md LogRecord.level uses pino's names.
_LEVEL_NAMES = {"warning": "warn", "critical": "fatal", "exception": "error"}
_STDLIB_LEVELS = {
    "trace": logging.DEBUG,
    "debug": logging.DEBUG,
    "info": logging.INFO,
    "warn": logging.WARNING,
    "error": logging.ERROR,
    "fatal": logging.CRITICAL,
}


def _normalise_level(_logger: WrappedLogger, _name: str, event: EventDict) -> EventDict:
    level = str(event.get("level", "info")).lower()
    event["level"] = _LEVEL_NAMES.get(level, level)
    return event


def configure_logging(service: str, level: str = "info") -> None:
    def add_service(_logger: WrappedLogger, _name: str, event: EventDict) -> EventDict:
        event.setdefault("service", service)
        return event

    shared: list[Processor] = [
        structlog.contextvars.merge_contextvars,
        structlog.stdlib.add_log_level,
        _normalise_level,
        structlog.processors.TimeStamper(fmt="iso", utc=True, key="time"),
        add_service,
    ]
    structlog.configure(
        processors=[*shared, structlog.stdlib.ProcessorFormatter.wrap_for_formatter],
        logger_factory=structlog.stdlib.LoggerFactory(),
        wrapper_class=structlog.stdlib.BoundLogger,
        cache_logger_on_first_use=False,
    )
    formatter = structlog.stdlib.ProcessorFormatter(
        foreign_pre_chain=shared,
        processors=[
            structlog.stdlib.ProcessorFormatter.remove_processors_meta,
            structlog.processors.format_exc_info,
            structlog.processors.EventRenamer("msg"),
            structlog.processors.JSONRenderer(),
        ],
    )
    handler = logging.StreamHandler(sys.stdout)
    handler.setFormatter(formatter)
    root = logging.getLogger()
    root.handlers = [handler]
    root.setLevel(_STDLIB_LEVELS.get(level.lower(), logging.INFO))
    # uvicorn's own handlers would print plain text; let its records reach the root handler.
    for name in ("uvicorn", "uvicorn.error", "uvicorn.access"):
        logging.getLogger(name).handlers = []
        logging.getLogger(name).propagate = True


def get_logger(name: str | None = None) -> structlog.stdlib.BoundLogger:
    return structlog.stdlib.get_logger(name)
