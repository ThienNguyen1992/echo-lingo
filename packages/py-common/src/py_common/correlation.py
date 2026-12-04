"""x-request-id for Python services (data-model.md RequestContext.requestId).

A pure ASGI middleware: keeps a valid incoming id or creates a UUID v4, stores it in a
contextvar (and in structlog's context for logs), echoes it in the response header and logs one
"request completed" line per request.
"""

import re
import time
import uuid
from contextvars import ContextVar

import structlog
from fastapi import FastAPI
from starlette.types import ASGIApp, Message, Receive, Scope, Send

REQUEST_ID_HEADER = "x-request-id"
REQUEST_ID_PATTERN = re.compile(r"^[A-Za-z0-9-]{8,64}$")

_request_id: ContextVar[str | None] = ContextVar("request_id", default=None)
_log = structlog.stdlib.get_logger("py_common.request")


def resolve_request_id(value: str | None) -> str:
    return value if value and REQUEST_ID_PATTERN.match(value) else str(uuid.uuid4())


def current_request_id() -> str | None:
    """The id of the request being handled (None outside a request)."""
    return _request_id.get()


def _header(scope: Scope, name: bytes) -> str | None:
    for key, value in scope.get("headers", []):
        if key.lower() == name:
            return value.decode("latin-1")
    return None


class CorrelationMiddleware:
    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        incoming = _header(scope, REQUEST_ID_HEADER.encode())
        request_id = resolve_request_id(incoming)
        scope.setdefault("state", {})["request_id"] = request_id
        token = _request_id.set(request_id)
        structlog.contextvars.bind_contextvars(requestId=request_id)
        started = time.perf_counter()
        status = 500

        async def send_with_id(message: Message) -> None:
            nonlocal status
            if message["type"] == "http.response.start":
                status = message["status"]
                headers = [
                    (k, v) for k, v in message.get("headers", []) if k.lower() != b"x-request-id"
                ]
                headers.append((REQUEST_ID_HEADER.encode(), request_id.encode()))
                message["headers"] = headers
            await send(message)

        try:
            await self.app(scope, receive, send_with_id)
        finally:
            path = scope.get("path", "")
            # Docker probes /health every few seconds without an id: not worth a log line.
            if not (path.startswith("/health") and incoming != request_id):
                _log.info(
                    "request completed",
                    method=scope.get("method"),
                    path=path,
                    statusCode=status,
                    durationMs=round((time.perf_counter() - started) * 1000),
                )
            structlog.contextvars.unbind_contextvars("requestId")
            _request_id.reset(token)


def install_correlation(app: FastAPI) -> None:
    app.add_middleware(CorrelationMiddleware)
