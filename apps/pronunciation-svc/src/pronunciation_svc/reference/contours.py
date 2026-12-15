"""The model's pitch line for a sentence: speak it, score the speech once, keep its F0."""

from typing import Protocol

import numpy as np
from starlette.concurrency import run_in_threadpool

from pronunciation_svc.assessment.assessor import RawAssessment
from pronunciation_svc.assessment.model import PitchPoint
from pronunciation_svc.assessment.pitch import build_contour
from pronunciation_svc.practice.content import PracticeSentence
from pronunciation_svc.reference.port import ReferenceAudio, Speed
from py_common.audio import decode_audio


class _Scorer(Protocol):
    async def assess(self, samples: np.ndarray, sentence: PracticeSentence) -> RawAssessment: ...


class AudioReferenceContours:
    """Uses the same engine as the learner's recording, so both lines come from one measurement."""

    def __init__(
        self, audio: ReferenceAudio, scorer: _Scorer, *, max_bytes: int, max_seconds: int
    ) -> None:
        self._audio = audio
        self._scorer = scorer
        self._max_bytes = max_bytes
        self._max_seconds = max_seconds

    async def contour(self, sentence: PracticeSentence, speed: Speed) -> list[PitchPoint]:
        data = await self._audio.fetch(sentence.text, speed)
        decoded = await run_in_threadpool(
            decode_audio, data, max_bytes=self._max_bytes, max_seconds=self._max_seconds
        )
        raw = await self._scorer.assess(decoded.samples, sentence)
        return build_contour(raw.f0)
