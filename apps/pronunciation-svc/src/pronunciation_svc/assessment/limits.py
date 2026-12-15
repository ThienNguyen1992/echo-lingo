"""Keeps scoring from overloading the machine (research R9, constitution VII).

Scoring is CPU-bound, so only `concurrency` recordings run at once and `queue_max` may wait; the
next one is turned away at once with 503 `ASSESS_BUSY` instead of piling up. A run that takes
longer than the time budget answers 504 and frees its slot (the thread itself cannot be cancelled,
it finishes in the background).
"""

import asyncio

import numpy as np
from starlette.concurrency import run_in_threadpool

from pronunciation_svc.assessment.assessor import PronunciationAssessor, RawAssessment
from pronunciation_svc.errors import assess_busy, timed_out
from pronunciation_svc.practice.content import PracticeSentence


class ConcurrencyLimitedAssessor:
    """Decorator around a blocking engine: asynchronous, bounded and time limited."""

    def __init__(
        self,
        inner: PronunciationAssessor,
        *,
        concurrency: int,
        queue_max: int,
        timeout_sec: float,
    ) -> None:
        self._inner = inner
        self._slots = asyncio.Semaphore(concurrency)
        self._capacity = concurrency + queue_max
        self._timeout = timeout_sec
        self._in_flight = 0

    def warm_up(self) -> None:
        self._inner.warm_up()

    async def assess(self, samples: np.ndarray, sentence: PracticeSentence) -> RawAssessment:
        if self._in_flight >= self._capacity:
            raise assess_busy()
        self._in_flight += 1
        try:
            async with self._slots:
                try:
                    return await asyncio.wait_for(
                        run_in_threadpool(self._inner.assess, samples, sentence),
                        timeout=self._timeout,
                    )
                except TimeoutError:
                    raise timed_out() from None
        finally:
            self._in_flight -= 1
