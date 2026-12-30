"""POST /assess: one recording of one practice sentence in, one scored result out."""

from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Depends, File, Form, Header, UploadFile

from pronunciation_svc.assessment.model import (
    AsSaidResult,
    AssessmentResult,
    CustomAssessmentResult,
)
from pronunciation_svc.assessment.service import AssessmentService
from pronunciation_svc.errors import (
    audio_invalid,
    audio_too_large,
    sentence_not_found,
    text_invalid,
    unauthenticated,
)
from pronunciation_svc.practice.content import CUSTOM_TEXT_MAX, can_be_scored, custom_sentence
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


async def _read(audio: UploadFile, services: Services) -> bytes:
    limit = services.settings.AUDIO_MAX_BYTES
    data = await audio.read(limit + 1)
    if len(data) > limit:
        raise audio_too_large(limit)
    if not data:
        raise audio_invalid("The recording is empty")
    return data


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
    data = await _read(audio, services)
    return await AssessmentService(services).assess(data, sentence, user_id, background)


CUSTOM_ERRORS = {
    **ERRORS,
    400: {"description": "AUDIO_INVALID (recording) or TEXT_INVALID (the sentence to say)"},
}
CUSTOM_ERRORS.pop(404)


@router.post(
    "/assess/custom",
    response_model=CustomAssessmentResult,
    responses=CUSTOM_ERRORS,
    summary="Score one recording of a sentence the learner chose (Say it again)",
)
async def assess_custom(
    audio: Annotated[UploadFile, File(description="opus in webm/ogg, wav, mp4/aac or mp3")],
    services: Annotated[Services, Depends(get_services)],
    _user_id: Annotated[str, Depends(current_user_id)],
    text: Annotated[
        str | None, Form(description="The sentence to say, 1 to 200 characters")
    ] = None,
) -> CustomAssessmentResult:
    """Nothing is kept or reported: the recording and the sentence live for this request only."""
    sentence_text = (text or "").strip()
    if len(sentence_text) > CUSTOM_TEXT_MAX or not can_be_scored(sentence_text):
        raise text_invalid(f"The text must be 1 to {CUSTOM_TEXT_MAX} characters of English words")
    data = await _read(audio, services)
    return await AssessmentService(services).assess_custom(data, custom_sentence(sentence_text))


@router.post(
    "/assess/endings",
    response_model=AsSaidResult,
    responses=CUSTOM_ERRORS,
    summary="The text heard in a recording, without the -ed and -s endings that were not said",
)
async def assess_endings(
    audio: Annotated[UploadFile, File(description="opus in webm/ogg, wav, mp4/aac or mp3")],
    services: Annotated[Services, Depends(get_services)],
    _user_id: Annotated[str, Depends(current_user_id)],
    text: Annotated[str, Form(description="What speech recognition heard", max_length=2000)],
) -> AsSaidResult:
    """Speech recognition repairs grammar; this gives the correction what was really said."""
    if not can_be_scored(text):
        raise text_invalid("The text must be English words")
    said = await AssessmentService(services).as_said(await _read(audio, services), text)
    return AsSaidResult(text=said)
