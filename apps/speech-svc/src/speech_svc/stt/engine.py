"""Speech-to-text port (Strategy pattern, https://refactoring.guru/design-patterns/strategy).

The service depends on this interface; the real recogniser and the fake used by tests and CI are
interchangeable engines chosen by `STT_ENGINE` (constitution Principle III).
"""

from dataclasses import dataclass
from typing import Protocol

import numpy as np


@dataclass(frozen=True)
class Word:
    word: str
    start: float  # seconds from the start of the recording
    end: float


@dataclass(frozen=True)
class Transcription:
    text: str  # "" when no speech was found
    words: list[Word]
    confidence: float  # 0..1, geometric mean of the word probabilities


class SttEngine(Protocol):
    def warm_up(self) -> None:
        """Load the model and run one tiny recognition so the first request is fast."""

    def transcribe(self, samples: np.ndarray, *, language: str) -> Transcription:
        """`samples`: float32 mono at 16 kHz. Blocking: the service runs it in a thread pool."""
