"""The real scoring engine: OpenPronounce behind the `PronunciationAssessor` port (ADR-0013, R1).

What the spike found (research.md "Spike results") and this adapter does about it:

- `assess` takes the 16 kHz float32 waveform itself, so no file is ever written (FR-017).
- The default mode synthesises a reference voice through Google's TTS over the network. That would
  send text to a third party and need the internet, so the adapter always asks for
  `acoustic=False, transcription=False`: one checkpoint, no network, same trained scores and word
  reports. `prosody=False` too, because the engine's own pitch has no gaps and a 32 ms hop; the
  pitch comes from `extract_f0` below (gaps kept, `F0_HOP_SEC`).
- The word `confidence` stays near 0 even when one sound is clearly replaced (a /θ/ heard as /t/ got
  0.006 for the word and 0.60 for the sound), so a word's error confidence is the highest of its own
  and of its sounds that differ from the expected ones.
- A sound that differs is only an error when its own confidence reaches `PHONE_ERROR_MIN`; below
  that the engine is guessing and intelligibility comes before accent, so it is shown as right.
"""

import math
from collections.abc import Mapping, Sequence
from typing import Any, Protocol

import librosa
import numpy as np
import openpronounce

from pronunciation_svc.assessment.assessor import (
    F0_HOP_SEC,
    SILENCE_PEAK,
    RawAssessment,
    RawPhone,
    RawWord,
    silent_assessment,
)
from pronunciation_svc.assessment.openpronounce_endings import as_said, heard_in
from pronunciation_svc.practice.content import PracticeSentence
from pronunciation_svc.settings import PronunciationSettings

SAMPLE_RATE = 16_000
PHONE_ERROR_MIN = 0.5  # a sound that differs counts only when the engine is at least this sure
F0_MIN_HZ = 65.0
F0_MAX_HZ = 400.0  # above a high child's or soprano's speaking voice, below the pYIN octave errors
OPTIONS: Mapping[str, bool] = {"acoustic": False, "transcription": False, "prosody": False}
_WARM_UP_SECONDS = 1.0


class Engine(Protocol):
    """The part of the `openpronounce` module used here (a stub stands in for it in tests)."""

    def assess(self, waveform: np.ndarray, text: str, **options: Any) -> dict[str, Any]: ...


class EngineResultError(ValueError):
    """The engine answered with something this adapter cannot read."""


def extract_f0(samples: np.ndarray) -> tuple[float | None, ...]:
    """Pitch in Hz every `F0_HOP_SEC`; `None` where the voice is silent or unvoiced (never 0)."""
    hop = round(F0_HOP_SEC * SAMPLE_RATE)
    f0, _, _ = librosa.pyin(
        samples,
        fmin=F0_MIN_HZ,
        fmax=F0_MAX_HZ,
        sr=SAMPLE_RATE,
        frame_length=1024,
        hop_length=hop,
    )
    return tuple(None if math.isnan(hz) else float(hz) for hz in f0)


def _phone(raw: Mapping[str, Any]) -> RawPhone:
    expected, heard = str(raw["expected"]), str(raw.get("heard") or "")
    confident = float(raw.get("confidence", 0.0)) >= PHONE_ERROR_MIN
    if heard == expected or not confident:
        return RawPhone(expected, expected, "ok")
    return RawPhone(expected, heard or None, "wrong" if heard else "missing")


def _word(text: str, raw: Mapping[str, Any]) -> RawWord:
    pairs = [(p, _phone(p)) for p in raw.get("phones", ())]
    phones = tuple(phone for _, phone in pairs)
    expected = "".join(p.expected for p in phones) or "".join(raw.get("expected", ()))
    if raw.get("missing"):
        return RawWord(text, 1.0, True, expected, "", phones)
    heard = "".join(p.heard or "" for p in phones)
    sure = [float(r.get("confidence", 0.0)) for r, p in pairs if p.status != "ok"]
    confidence = max([float(raw.get("confidence", 0.0)), *sure])
    return RawWord(text, min(1.0, confidence), False, expected, heard, phones)


def _reasons(result: Mapping[str, Any]) -> tuple[str, ...]:
    """The engine's free-text reasons, reduced to the codes the service knows."""
    texts = [str(r) for r in result.get("reasons", ())]
    return ("mismatch",) if any("does not match the sentence" in t for t in texts) else ()


def to_raw(
    result: Mapping[str, Any], sentence: PracticeSentence, f0: Sequence[float | None]
) -> RawAssessment:
    scores = result.get("scores")
    words = result.get("differences", {}).get("words")
    if not scores or not words or len(words) != len(sentence.words):
        raise EngineResultError("the engine result has no scores or does not match the sentence")
    return RawAssessment(
        overall=float(scores["total"]),
        accuracy=float(scores["accuracy"]),
        fluency=float(scores["fluency"]),
        prosody=float(scores["prosodic"]),
        words=tuple(_word(w.text, raw) for w, raw in zip(sentence.words, words, strict=True)),
        issues=tuple(result.get("audio_quality", {}).get("issues", ())),
        reliable=bool(result.get("reliable", True)),
        reasons=_reasons(result),
        f0=tuple(f0),
    )


# Adapter pattern (https://refactoring.guru/design-patterns/adapter):
# OpenPronounce's result dictionary becomes the engine-neutral `RawAssessment`.
class OpenPronounceAssessor:
    def __init__(
        self, settings: PronunciationSettings | None = None, engine: Engine | None = None
    ) -> None:
        self._engine: Engine = engine or openpronounce  # type: ignore[assignment]
        self._settings = settings

    def warm_up(self) -> None:
        """Load the neural model (the slow first call) before the service says it is ready."""
        t = np.arange(int(SAMPLE_RATE * _WARM_UP_SECONDS)) / SAMPLE_RATE
        tone = np.sin(2 * np.pi * 180 * t).astype(np.float32)
        self._engine.assess(tone, "hello", **OPTIONS)

    def assess(self, samples: np.ndarray, sentence: PracticeSentence) -> RawAssessment:
        if samples.size == 0 or float(np.max(np.abs(samples))) < SILENCE_PEAK:
            return silent_assessment(sentence)
        waveform = np.ascontiguousarray(samples, dtype=np.float32)
        result = self._engine.assess(waveform, sentence.text, **OPTIONS)
        return to_raw(result, sentence, extract_f0(waveform))

    def as_said(self, samples: np.ndarray, text: str) -> str:
        return as_said(text, heard_in(np.ascontiguousarray(samples, dtype=np.float32)))
