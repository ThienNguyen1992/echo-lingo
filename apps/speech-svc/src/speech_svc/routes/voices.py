"""GET /voices: the voices a learner can pick (same ids as the profile)."""

from typing import Literal

from fastapi import APIRouter
from pydantic import BaseModel

from speech_svc.tts.engine import VOICES

router = APIRouter()


class VoiceOut(BaseModel):
    id: str
    name: str
    gender: Literal["female", "male"]


@router.get("/voices", response_model=list[VoiceOut], summary="Available voices")
async def list_voices() -> list[VoiceOut]:
    return [VoiceOut(id=v.id, name=v.name, gender=v.gender) for v in VOICES]
