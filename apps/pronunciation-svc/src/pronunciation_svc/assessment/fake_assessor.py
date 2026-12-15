"""A scripted scoring engine for tests, CI and demos of the interface (never in production).

Settings refuse `ASSESSOR_ENGINE=fake` when `NODE_ENV=production` (spec FR-024, SC-010), so numbers
made up here cannot reach a real learner.
"""

import math
import time
from collections.abc import Callable, Iterable

import numpy as np

from pronunciation_svc.assessment.assessor import (
    F0_HOP_SEC,
    RawAssessment,
    RawPhone,
    RawWord,
)
from pronunciation_svc.practice.content import PracticeSentence, PracticeWord

Script = RawAssessment | Callable[[np.ndarray, PracticeSentence], RawAssessment]
_SAMPLE_RATE = 16_000
_SILENCE = 1e-4
_SUBSTITUTES = {"θ": "t", "ð": "d", "ʃ": "s", "æ": "e", "ɪ": "i", "ʊ": "u"}


def split_phones(ipa: str) -> list[str]:
    """One entry per sound; a length mark stays with the sound it follows."""
    phones: list[str] = []
    for char in ipa.replace(" ", ""):
        if char == "ː" and phones:
            phones[-1] += char
        else:
            phones.append(char)
    return phones


def _word(word: PracticeWord, *, wrong: bool) -> RawWord:
    expected = split_phones(word.ipa)
    if not wrong:
        phones = tuple(RawPhone(p, p, "ok") for p in expected)
        return RawWord(word.text, 0.05, False, word.ipa, word.ipa, phones)
    swapped = next((i for i, p in enumerate(expected) if p in _SUBSTITUTES), None)
    phones_out: list[RawPhone] = []
    heard: list[str] = []
    for i, phone in enumerate(expected):
        if i == swapped:
            substitute = _SUBSTITUTES[phone]
            phones_out.append(RawPhone(phone, substitute, "wrong"))
            heard.append(substitute)
        elif swapped is None and i == len(expected) - 1:
            phones_out.append(RawPhone(phone, None, "missing"))  # the last sound is dropped
        else:
            phones_out.append(RawPhone(phone, phone, "ok"))
            heard.append(phone)
    return RawWord(word.text, 0.9, False, word.ipa, "".join(heard), tuple(phones_out))


def _contour(samples: np.ndarray) -> tuple[float | None, ...]:
    frames = max(5, round(samples.size / _SAMPLE_RATE / F0_HOP_SEC))
    edge = max(1, frames // 10)
    return tuple(
        None if i < edge or i >= frames - edge else round(180 + 30 * math.sin(i / frames * 6.28), 1)
        for i in range(frames)
    )


class FakeAssessor:
    """`script` replaces the answer; otherwise words listed in `wrong_words` are mispronounced."""

    def __init__(
        self,
        script: Script | None = None,
        *,
        wrong_words: Iterable[str] = (),
        delay_sec: float = 0.0,
        warm_up_error: Exception | None = None,
    ) -> None:
        self._script = script
        self._wrong = frozenset(w.lower() for w in wrong_words)
        self._delay = delay_sec
        self._warm_up_error = warm_up_error
        self.warmed_up = False
        self.calls = 0

    def warm_up(self) -> None:
        if self._warm_up_error is not None:
            raise self._warm_up_error
        self.warmed_up = True

    def assess(self, samples: np.ndarray, sentence: PracticeSentence) -> RawAssessment:
        self.calls += 1
        if self._delay:
            time.sleep(self._delay)
        if samples.size == 0 or float(np.max(np.abs(samples))) < _SILENCE:
            return self._silent(sentence)
        if self._script is not None:
            return self._script(samples, sentence) if callable(self._script) else self._script
        words = tuple(_word(w, wrong=w.text.lower() in self._wrong) for w in sentence.words)
        wrong = sum(1 for w in words if w.error_confidence > 0.5)
        accuracy = float(max(0, 92 - 18 * wrong))
        return RawAssessment(
            overall=accuracy,
            accuracy=accuracy,
            fluency=88.0,
            prosody=85.0,
            words=words,
            issues=(),
            reliable=True,
            reasons=(),
            f0=_contour(samples),
        )

    @staticmethod
    def _silent(sentence: PracticeSentence) -> RawAssessment:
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
