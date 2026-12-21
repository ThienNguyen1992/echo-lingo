"""POST /tts (SD-19): text in, opus audio out."""

from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Response
from pydantic import BaseModel, Field

from speech_svc.services import Services, get_services, run_blocking
from speech_svc.tts.engine import VOICE_IDS

router = APIRouter()

TTS_TEXT_MAX = 500
VoiceIdName = Literal["af_heart", "am_michael", "bf_emma", "bm_george"]
assert set(VOICE_IDS) == set(VoiceIdName.__args__)  # noqa: S101 - keep the two lists in step


class TtsIn(BaseModel):
    text: str = Field(min_length=1, max_length=TTS_TEXT_MAX)
    voice: VoiceIdName
    speed: Literal["slow", "normal"]


ERRORS = {
    422: {"description": "VALIDATION_FAILED: unknown voice or speed, empty or too long text"},
    503: {"description": "UPSTREAM_UNAVAILABLE: the model is still loading"},
    504: {"description": "UPSTREAM_TIMEOUT: synthesis took longer than the limit"},
}


@router.post(
    "/tts",
    responses={
        200: {
            "description": "Opus in Ogg; X-Audio-Duration-Ms and X-Cache (hit | miss) headers",
            "content": {"audio/ogg": {"schema": {"type": "string", "format": "binary"}}},
        },
        **ERRORS,
    },
    response_class=Response,
    summary="Text to speech",
)
async def text_to_speech(
    body: TtsIn, services: Annotated[Services, Depends(get_services)]
) -> Response:
    speech, hit = await run_blocking(
        lambda: services.tts.synthesize(
            body.text, body.voice, body.speed, services.speed_rate(body.speed)
        ),
        timeout=services.settings.TTS_TIMEOUT_SEC,
        what="Synthesis",
    )
    return Response(
        content=speech.audio,
        media_type=speech.mime,
        headers={
            "X-Audio-Duration-Ms": str(speech.duration_ms),
            "X-Cache": "hit" if hit else "miss",
            "Cache-Control": "no-store",
        },
    )
