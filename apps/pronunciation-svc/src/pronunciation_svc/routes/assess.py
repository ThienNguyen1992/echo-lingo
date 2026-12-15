"""POST /assess: one recording of one practice sentence in, one scored result out."""

from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Depends, File, Form, Header, UploadFile

from pronunciation_svc.assessment.model import AssessmentResult
from pronunciation_svc.assessment.service import AssessmentService
from pronunciation_svc.errors import (
    audio_invalid,
    audio_too_large,
    sentence_not_found,
    unauthenticated,
)
from pronunciation_svc.services import Services, get_services

router = APIRouter()

ERRORS = {
    400: {"description": "AUDIO_INVALID: empty, undecodable or too long recording"},
    401: {"description": "UNAUTHENTICATED: the gateway sent no verified user"},
    404: {"description": "SENTENCE_NOT_FOUND: unknown sentenceId"},
    413: {"description": "AUDIO_TOO_LARGE: the file is over 10 MB"},
    503: {
        "description": "ASSESS_BUSY (header Retry-After) or UPSTREAM_UNAVAILABLE "
        "(the scoring engine is still loading)"
    },
    504: {"description": "UPSTREAM_TIMEOUT: scoring took longer than the limit"},
}


def current_user_id(
    x_user_id: Annotated[str | None, Header(alias="x-user-id", include_in_schema=False)] = None,
) -> str:
    """The gateway sets this from the verified token; the body is never trusted for it."""
    if not x_user_id:
        raise unauthenticated()
    return x_user_id


@router.post(
    "/assess",
    response_model=AssessmentResult,
    responses=ERRORS,
    summary="Score one recording of a practice sentence",
)
async def assess(
    audio: Annotated[UploadFile, File(description="opus in webm/ogg, wav, mp4/aac or mp3")],
    sentence_id: Annotated[str, Form(alias="sentenceId", min_length=1, max_length=80)],
    services: Annotated[Services, Depends(get_services)],
    user_id: Annotated[str, Depends(current_user_id)],
    background: BackgroundTasks,
) -> AssessmentResult:
    sentence = services.content.sentence(sentence_id)
    if sentence is None:
        raise sentence_not_found()
    limit = services.settings.AUDIO_MAX_BYTES
    data = await audio.read(limit + 1)
    if len(data) > limit:
        raise audio_too_large(limit)
    if not data:
        raise audio_invalid("The recording is empty")
    return await AssessmentService(services).assess(data, sentence, user_id, background)
