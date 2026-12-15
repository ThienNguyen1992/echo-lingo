"""Model reading of a sentence or word, from speech-svc (research R4)."""

from typing import Literal, Protocol

Speed = Literal["normal", "slow"]


class ReferenceAudio(Protocol):
    async def fetch(self, text: str, speed: Speed) -> bytes:
        """WAV bytes of the model voice; raises when speech-svc cannot answer."""
        ...
