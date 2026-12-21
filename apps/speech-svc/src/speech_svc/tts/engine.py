"""Text-to-speech port (Strategy pattern); engines are chosen by `TTS_ENGINE`."""

from dataclasses import dataclass
from typing import Literal, Protocol

Gender = Literal["female", "male"]
Accent = Literal["american", "british"]


@dataclass(frozen=True)
class Voice:
    id: str
    name: str
    gender: Gender
    accent: Accent


# Bốn giọng đọc của bạn AI (Anh–Mỹ và Anh–Anh);
# danh sách id khớp với `VOICE_IDS` ở packages/contracts.
VOICES: tuple[Voice, ...] = (
    Voice("af_heart", "Heart", "female", "american"),
    Voice("am_michael", "Michael", "male", "american"),
    Voice("bf_emma", "Emma", "female", "british"),
    Voice("bm_george", "George", "male", "british"),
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
