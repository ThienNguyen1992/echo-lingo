"""One scoring from start to finish (Facade): decode, score, rate, report.

Nothing about the audio, the sentence words or the recognised sounds is logged or kept: the objects
here live for one request (spec FR-017, SC-005). The one exception, agreed on 2026-12-26: for a
practice sentence, what was heard for each sound goes to progress, which keeps the latest outcomes
per sound (no word, no sentence). Hints come from the rules in `hints/`; the pitch lines (the
learner's and the model's) are built here too.
"""

import time
from collections.abc import Sequence

from fastapi import BackgroundTasks
from starlette.concurrency import run_in_threadpool

from pronunciation_svc.assessment.assessor import RawAssessment
from pronunciation_svc.assessment.misheard import find_misheard
from pronunciation_svc.assessment.model import (
    AssessmentResult,
    CustomAssessmentResult,
    Hint,
    Pitch,
    PitchPoint,
    Timings,
    WordResult,
)
from pronunciation_svc.assessment.pitch import build_contour
from pronunciation_svc.assessment.rating import (
    Scores,
    assess_quality,
    matches_sentence,
    sentence_scores,
    to_word_results,
)
from pronunciation_svc.errors import from_audio_error
from pronunciation_svc.hints.rule import AttemptView
from pronunciation_svc.practice.content import PHONES, PracticeSentence
from pronunciation_svc.reporting.port import AttemptScores, Sounds
from pronunciation_svc.services import Services
from py_common import get_logger
from py_common.audio import AudioError, DecodedAudio, decode_audio

_log = get_logger("pronunciation-svc.assessment")


def _elapsed_ms(started: float) -> int:
    return round((time.perf_counter() - started) * 1000)


def heard_sounds(words: Sequence[WordResult]) -> Sounds:
    """What was heard for each sound. A word not said at all says nothing about its sounds."""
    return tuple(
        (
            phone.expected,
            "" if phone.heard is None else phone.heard if len(phone.heard) <= 4 else "?",
        )
        for word in words
        if word.rating != "missing"
        for phone in word.phones
        if phone.expected in PHONES
    )


# Facade pattern (https://refactoring.guru/design-patterns/facade):
# one call hides decoding, scoring, rating, hints, the pitch lines
# and the report to progress behind `assess`.
class AssessmentService:
    def __init__(self, services: Services) -> None:
        self._services = services

    def _hints(
        self, sentence: PracticeSentence, words: list[WordResult], prosody: int
    ) -> list[Hint]:
        return self._services.hints.hints(AttemptView.of(sentence, words, prosody))

    async def _pitch(
        self, f0: Sequence[float | None], sentence: PracticeSentence
    ) -> tuple[Pitch, int]:
        """The learner's line, and the model's when it can be had (never an error)."""
        learner = build_contour(f0)
        contours = self._services.reference
        if not learner or contours is None:
            return Pitch(learner=learner, reference=None), 0
        started = time.perf_counter()
        try:
            model: list[PitchPoint] | None = await contours.contour(sentence, "normal")
        except Exception:  # noqa: BLE001 - any failure only means "no model line"
            _log.warning("model pitch unavailable", category=sentence.category)
            model = None
        return Pitch(learner=learner, reference=model or None), _elapsed_ms(started)

    async def assess(
        self,
        data: bytes,
        sentence: PracticeSentence,
        user_id: str,
        background: BackgroundTasks,
    ) -> AssessmentResult:
        result, scores, _raw = await self._score(data, sentence, with_reference=True)
        if result.quality == "ok" and scores is not None and self._services.reporter is not None:
            background.add_task(
                self._services.reporter.report,
                user_id,
                sentence.category,
                AttemptScores(
                    overall=scores.overall,
                    accuracy=scores.accuracy,
                    fluency=scores.fluency,
                    prosody=scores.prosody,
                ),
                heard_sounds(result.words),
            )
        return result

    async def assess_custom(
        self, data: bytes, sentence: PracticeSentence
    ) -> CustomAssessmentResult:
        """Scores the learner's own sentence (Say it again, feature 012, research R7).

        Nothing is reported to progress and no model line is fetched: the sentence is not in the
        practice set, so there is nothing to count it against or to cache it under.
        """
        result, _scores, raw = await self._score(data, sentence, with_reference=False)
        matches = result.quality != "unusable" and matches_sentence(raw)
        return CustomAssessmentResult(**result.model_dump(), matchesSentence=matches)

    async def as_said(self, data: bytes, text: str) -> str:
        """The heard text without the endings the learner did not say (nothing is kept)."""
        started = time.perf_counter()
        decoded = await self._decode(data)
        said = await self._services.assessor.as_said(decoded.samples, text)
        _log.info("endings checked", changed=said != text, ms=_elapsed_ms(started))
        return said

    async def _decode(self, data: bytes) -> DecodedAudio:
        settings = self._services.settings
        try:
            return await run_in_threadpool(
                decode_audio,
                data,
                max_bytes=settings.AUDIO_MAX_BYTES,
                max_seconds=settings.ASSESS_MAX_SECONDS,
            )
        except AudioError as error:
            raise from_audio_error(error, settings.AUDIO_MAX_BYTES) from None

    async def _score(
        self, data: bytes, sentence: PracticeSentence, *, with_reference: bool
    ) -> tuple[AssessmentResult, "Scores | None", RawAssessment]:
        settings = self._services.settings
        started = time.perf_counter()
        decoded = await self._decode(data)
        decode_ms = _elapsed_ms(started)

        started = time.perf_counter()
        raw = await self._services.assessor.assess(decoded.samples, sentence)
        assess_ms = _elapsed_ms(started)

        verdict = assess_quality(raw)
        usable = verdict.quality != "unusable"
        scores = sentence_scores(raw) if usable else None
        words = (
            to_word_results(raw, yellow=settings.RATING_YELLOW, red=settings.RATING_RED)
            if usable
            else []
        )
        pitch, reference_ms = await self._pitch(
            raw.f0 if usable and with_reference else (), sentence
        )
        result = AssessmentResult(
            sentenceId=sentence.id,
            quality=verdict.quality,
            reasons=list(verdict.reasons),
            overall=scores.overall if scores else None,
            accuracy=scores.accuracy if scores else None,
            fluency=scores.fluency if scores else None,
            prosody=scores.prosody if scores else None,
            words=words,
            hints=self._hints(sentence, words, scores.prosody) if scores else [],
            misheard=find_misheard(words, self._services.content),
            pitch=pitch,
            durationSec=round(decoded.duration_sec, 3),
            timingsMs=Timings(decode=decode_ms, assess=assess_ms, reference=reference_ms),
        )
        # Counts and timings only: never the sentence, the words or the sounds heard.
        _log.info(
            "attempt scored",
            quality=result.quality,
            category=sentence.category,
            decodeMs=decode_ms,
            assessMs=assess_ms,
        )
        return result, scores, raw
