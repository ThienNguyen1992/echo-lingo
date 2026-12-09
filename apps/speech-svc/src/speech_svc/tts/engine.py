"""Text-to-speech port (Strategy pattern); engines are chosen by `TTS_ENGINE`."""

from dataclasses import dataclass
from typing import Literal, Protocol

Gender = Literal["female", "male"]


@dataclass(frozen=True)
class Voice:
    id: str
    name: str
    gender: Gender


# The two voices of the profile; ids equal `VOICE_IDS` in packages/contracts (a test compares).
VOICES: tuple[Voice, ...] = (
    Voice("af_heart", "Heart", "female"),
    Voice("am_michael", "Michael", "male"),
)
VOICE_IDS: tuple[str, ...] = tuple(voice.id for voice in VOICES)


@dataclass(frozen=True)
class Speech:
    audio: bytes  # opus in an ogg container
    mime: str
    duration_ms: int


class TtsEngine(Protocol):
    def warm_up(self) -> None:
        """Load the model and synthesise one tiny phrase so the first request is fast."""

    def synthesize(self, text: str, voice: str, rate: float) -> Speech:
        """Blocking: the service runs it in a thread pool. `rate` 1.0 = normal speed."""
