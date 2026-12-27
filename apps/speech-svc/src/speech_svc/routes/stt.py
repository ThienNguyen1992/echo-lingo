"""POST /stt (SD-18): audio in, text with word times and confidence out."""

import logging
from typing import Annotated

from fastapi import APIRouter, Depends, File, Query, UploadFile
from pydantic import BaseModel, Field

from speech_svc.audio import DecodedAudio, decode_audio
from speech_svc.errors import audio_invalid, audio_too_large
from speech_svc.services import Services, get_services, run_blocking

logger = logging.getLogger(__name__)

router = APIRouter()


class WordOut(BaseModel):
    word: str
    start: float
    end: float


class SttOut(BaseModel):
    text: str
    words: list[WordOut]
    confidence: float = Field(ge=0, le=1)
    durationSec: float = Field(ge=0)  # noqa: N815 - the JSON name of the contract


ERRORS = {
    413: {"description": "AUDIO_TOO_LARGE: the file is over 10 MB"},
    422: {"description": "AUDIO_INVALID: not decodable, empty or longer than 60 s"},
    503: {"description": "UPSTREAM_UNAVAILABLE: the model is still loading"},
    504: {"description": "UPSTREAM_TIMEOUT: recognition took longer than the limit"},
}


@router.post("/stt", response_model=SttOut, responses=ERRORS, summary="Speech to text")
async def speech_to_text(
    audio: Annotated[UploadFile, File(description="opus in webm/ogg, wav, mp4/aac or mp3")],
    services: Annotated[Services, Depends(get_services)],
    language: Annotated[str, Query(min_length=2, max_length=8)] = "en",
) -> SttOut:
    limits = services.settings
    data = await audio.read(limits.AUDIO_MAX_BYTES + 1)
    if len(data) > limits.AUDIO_MAX_BYTES:
        raise audio_too_large(limits.AUDIO_MAX_BYTES)
    if not data:
        raise audio_invalid("The recording is empty")
    decoded = await _decode(data, services)
    result = await run_blocking(
        lambda: services.stt.transcribe(decoded.samples, language=language),
        timeout=limits.STT_TIMEOUT_SEC,
        what="Recognition",
    )
    # Never the words themselves: only what explains a "please say that again".
    logger.info(
        "recognised %d words, confidence %.2f, %.1f s of audio",
        len(result.words),
        result.confidence,
        decoded.duration_sec,
    )
    return SttOut(
        text=result.text,
        words=[WordOut(word=w.word, start=w.start, end=w.end) for w in result.words],
        confidence=result.confidence,
        durationSec=round(decoded.duration_sec, 3),
    )


async def _decode(data: bytes, services: Services) -> DecodedAudio:
    limits = services.settings
    return await run_blocking(
        lambda: decode_audio(
            data, max_bytes=limits.AUDIO_MAX_BYTES, max_seconds=limits.AUDIO_MAX_SECONDS
        ),
        timeout=limits.STT_TIMEOUT_SEC,
        what="Decoding",
    )
