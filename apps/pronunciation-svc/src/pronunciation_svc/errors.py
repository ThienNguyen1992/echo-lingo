"""Errors of pronunciation-svc, answered in the uniform ErrorResponse body (FR-009)."""

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from py_common import error_response
from py_common.audio import AudioError

RETRY_AFTER_SEC = 3


class PronunciationError(Exception):
    """A failure with a stable machine-readable code; the message never contains audio or text."""

    def __init__(
        self, status: int, code: str, message: str, headers: dict[str, str] | None = None
    ) -> None:
        super().__init__(message)
        self.status = status
        self.code = code
        self.message = message
        self.headers = headers or {}


def audio_invalid(reason: str) -> PronunciationError:
    return PronunciationError(400, "AUDIO_INVALID", reason)


def audio_too_large(limit_bytes: int) -> PronunciationError:
    return PronunciationError(
        413, "AUDIO_TOO_LARGE", f"Audio is larger than {limit_bytes // 1_000_000} MB"
    )


def from_audio_error(error: AudioError, limit_bytes: int) -> PronunciationError:
    """Maps a decoding failure of py_common to this service's codes."""
    if error.kind == "too_large":
        return audio_too_large(error.limit_bytes or limit_bytes)
    if error.kind == "unavailable":
        return PronunciationError(503, "UPSTREAM_UNAVAILABLE", error.message)
    return audio_invalid(error.message)


def unauthenticated() -> PronunciationError:
    return PronunciationError(401, "UNAUTHENTICATED", "Sign in to practise")


def text_invalid(reason: str) -> PronunciationError:
    return PronunciationError(400, "TEXT_INVALID", reason)


def sentence_not_found() -> PronunciationError:
    return PronunciationError(404, "SENTENCE_NOT_FOUND", "There is no such practice sentence")


def category_not_found() -> PronunciationError:
    return PronunciationError(404, "CATEGORY_NOT_FOUND", "There is no such practice group")


def assess_busy() -> PronunciationError:
    return PronunciationError(
        503,
        "ASSESS_BUSY",
        "Scoring is busy, try again in a moment",
        {"Retry-After": str(RETRY_AFTER_SEC)},
    )


def not_ready() -> PronunciationError:
    return PronunciationError(503, "UPSTREAM_UNAVAILABLE", "The scoring engine is still loading")


def engine_failed() -> PronunciationError:
    """The engine raised while scoring: the learner gets a message, never a made-up score."""
    return PronunciationError(
        503, "UPSTREAM_UNAVAILABLE", "The scoring engine could not score this"
    )


def timed_out() -> PronunciationError:
    return PronunciationError(504, "UPSTREAM_TIMEOUT", "Scoring took too long")


async def _pronunciation_error(request: Request, exc: PronunciationError) -> JSONResponse:
    response = error_response(request, exc.status, exc.code, exc.message)
    response.headers.update(exc.headers)
    return response


async def _invalid_request(request: Request, exc: RequestValidationError) -> JSONResponse:
    # Contract: a missing part or a bad query is 422 here (the shared handler answers 400).
    issues = [
        {"path": ".".join(str(part) for part in err["loc"]), "message": err["msg"]}
        for err in exc.errors()
    ]
    return error_response(
        request, 422, "VALIDATION_FAILED", "Validation failed", {"issues": issues}
    )


def install_pronunciation_error_handlers(app: FastAPI) -> None:
    """Call after `install_error_handlers`: these override its validation handler."""
    app.add_exception_handler(PronunciationError, _pronunciation_error)
    app.add_exception_handler(RequestValidationError, _invalid_request)
