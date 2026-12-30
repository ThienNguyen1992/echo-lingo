"""The scoring engine behind a port (research R1): the rest of the service sees only this.

`RawAssessment` is engine-neutral: the OpenPronounce adapter (phase 3) and the fake both fill it,
and `rating.py` turns it into the `AssessmentResult` the browser receives. Confidence here is the
engine's confidence that a word was mispronounced, 0 (clearly fine) to 1 (clearly wrong).
"""

from dataclasses import dataclass
from typing import Protocol

import numpy as np

from pronunciation_svc.assessment.model import PhoneStatus
from pronunciation_svc.practice.content import PracticeSentence

F0_HOP_SEC = 0.02  # the spacing of the pitch frames every engine reports


@dataclass(frozen=True)
class RawPhone:
    expected: str
    heard: str | None
    status: PhoneStatus


@dataclass(frozen=True)
class RawWord:
    text: str
    error_confidence: float
    missing: bool
    expected: str
    heard: str
    phones: tuple[RawPhone, ...]


@dataclass(frozen=True)
class RawAssessment:
    overall: float
    accuracy: float
    fluency: float
    prosody: float
    words: tuple[RawWord, ...]
    issues: tuple[str, ...]  # audio quality codes: silent, too_short, too_quiet, noisy, clipped
    reliable: bool
    reasons: tuple[str, ...]  # engine-level codes such as `mismatch`
    f0: tuple[float | None, ...]  # Hz per frame of F0_HOP_SEC, None where unvoiced


SILENCE_PEAK = 1e-4  # a recording whose loudest sample is below this has no sound in it


def silent_assessment(sentence: PracticeSentence) -> RawAssessment:
    """What a recording without sound gets, whatever the engine: no score, every word missing."""
    words = tuple(
        RawWord(
            w.text,
            1.0,
            True,
            w.ipa,
            "",
            tuple(RawPhone(p, None, "missing") for p in split_phones(w.ipa)),
        )
        for w in sentence.words
    )
    return RawAssessment(0, 0, 0, 0, words, ("silent",), False, (), ())


def split_phones(ipa: str) -> list[str]:
    """One entry per sound; a length mark stays with the sound it follows."""
    phones: list[str] = []
    for char in ipa.replace(" ", ""):
        if char == "ː" and phones:
            phones[-1] += char
        else:
            phones.append(char)
    return phones


# Strategy pattern (https://refactoring.guru/design-patterns/strategy):
# the scoring engine is swappable behind this interface
# (`FakeAssessor` for tests and CI, the real engine in production).
class PronunciationAssessor(Protocol):
    """Scores one recording against the sentence it should contain (blocking, CPU-bound)."""

    def warm_up(self) -> None: ...

    def assess(self, samples: np.ndarray, sentence: PracticeSentence) -> RawAssessment: ...

    def as_said(self, samples: np.ndarray, text: str) -> str:
        """`text`, as recognised, without the -ed and -s endings the speaker did not say."""
        ...
