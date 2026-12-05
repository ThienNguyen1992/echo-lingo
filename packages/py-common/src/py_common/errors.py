"""Uniform error bodies for Python services (data-model.md ErrorResponse, FR-009)."""

from http import HTTPStatus
from typing import Any

import structlog
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from py_common.correlation import REQUEST_ID_HEADER, current_request_id, resolve_request_id

_log = structlog.stdlib.get_logger("py_common.errors")

CODE_BY_STATUS = {
    400: "VALIDATION_FAILED",
    401: "UNAUTHENTICATED",
    404: "NOT_FOUND",
    422: "VALIDATION_FAILED",
    429: "RATE_LIMITED",
    502: "UPSTREAM_UNAVAILABLE",
    503: "UPSTREAM_UNAVAILABLE",
    504: "UPSTREAM_TIMEOUT",
}


def _request_id(request: Request) -> str:
    return (
        getattr(request.state, "request_id", None)
        or current_request_id()
        or resolve_request_id(request.headers.get(REQUEST_ID_HEADER))
    )


def error_response(
    request: Request,
    status: int,
    code: str,
    message: str,
    details: dict[str, Any] | None = None,
) -> JSONResponse:
    request_id = _request_id(request)
    body: dict[str, Any] = {"code": code, "message": message, "requestId": request_id}
    if details:
        body["details"] = details
    return JSONResponse(body, status_code=status, headers={REQUEST_ID_HEADER: request_id})


def _code_for(status: int) -> str:
    if status in CODE_BY_STATUS:
        return CODE_BY_STATUS[status]
    return HTTPStatus(status).name if status < 500 else "INTERNAL_ERROR"


async def _http_error(request: Request, exc: StarletteHTTPException) -> JSONResponse:
    status = exc.status_code
    if status >= 500 and status not in CODE_BY_STATUS:
        return error_response(request, status, "INTERNAL_ERROR", "Internal server error")
    detail = exc.detail
    message = detail if isinstance(detail, str) and detail else HTTPStatus(status).phrase
    return error_response(request, status, _code_for(status), message)


async def _validation_error(request: Request, exc: RequestValidationError) -> JSONResponse:
    issues = [
        {"path": ".".join(str(part) for part in err["loc"]), "message": err["msg"]}
        for err in exc.errors()
    ]
    return error_response(
        request, 400, "VALIDATION_FAILED", "Validation failed", {"issues": issues}
    )


async def _unexpected_error(request: Request, exc: Exception) -> JSONResponse:
    # Full detail (with traceback) goes to the logs only, never to the client.
    _log.error("unhandled error", exc_info=exc, requestId=_request_id(request))
    return error_response(request, 500, "INTERNAL_ERROR", "Internal server error")


def install_error_handlers(app: FastAPI) -> None:
    app.add_exception_handler(StarletteHTTPException, _http_error)
    app.add_exception_handler(RequestValidationError, _validation_error)
    app.add_exception_handler(Exception, _unexpected_error)
