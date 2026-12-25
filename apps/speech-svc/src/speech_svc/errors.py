"""Errors of speech-svc, answered in the uniform ErrorResponse body (FR-009)."""

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from py_common import error_response


class SpeechError(Exception):
    """A failure with a stable machine-readable code; the message never contains audio or text."""

    def __init__(self, status: int, code: str, message: str) -> None:
        super().__init__(message)
        self.status = status
        self.code = code
        self.message = message


def audio_too_large(limit_bytes: int) -> SpeechError:
    return SpeechError(
        413, "AUDIO_TOO_LARGE", f"Audio is larger than {limit_bytes // 1_000_000} MB"
    )


def audio_invalid(reason: str) -> SpeechError:
    return SpeechError(422, "AUDIO_INVALID", reason)


def not_ready() -> SpeechError:
    return SpeechError(503, "UPSTREAM_UNAVAILABLE", "The speech models are still loading")


def text_model_unavailable() -> SpeechError:
    return SpeechError(503, "UPSTREAM_UNAVAILABLE", "The text model could not be loaded")


def timed_out(what: str) -> SpeechError:
    return SpeechError(504, "UPSTREAM_TIMEOUT", f"{what} took too long")


async def _speech_error(request: Request, exc: SpeechError) -> JSONResponse:
    return error_response(request, exc.status, exc.code, exc.message)


async def _invalid_request(request: Request, exc: RequestValidationError) -> JSONResponse:
    # Contract: a bad body or query is 422 here (the shared handler answers 400).
    issues = [
        {"path": ".".join(str(part) for part in err["loc"]), "message": err["msg"]}
        for err in exc.errors()
    ]
    return error_response(
        request, 422, "VALIDATION_FAILED", "Validation failed", {"issues": issues}
    )


def install_speech_error_handlers(app: FastAPI) -> None:
    """Call after `install_error_handlers`: these override its validation handler."""
    app.add_exception_handler(SpeechError, _speech_error)
    app.add_exception_handler(RequestValidationError, _invalid_request)
