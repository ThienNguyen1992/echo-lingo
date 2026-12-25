"""Model reading of a sentence or word, from speech-svc (research R4)."""

from typing import Literal, Protocol

from pronunciation_svc.assessment.model import PitchPoint
from pronunciation_svc.practice.content import PracticeSentence

Speed = Literal["normal", "slow"]


class ReferenceAudio(Protocol):
    async def fetch(self, text: str, speed: Speed) -> bytes:
        """The model voice as audio bytes (opus in Ogg); raises when speech-svc cannot answer."""
        ...


class ReferenceContours(Protocol):
    async def contour(self, sentence: PracticeSentence, speed: Speed) -> list[PitchPoint]:
        """The model's pitch line for a sentence; raises when it cannot be made."""
        ...
