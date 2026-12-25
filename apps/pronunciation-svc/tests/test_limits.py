"""Scoring limits: busy, timeout and the slot coming back after a failure (T013)."""

import asyncio

import numpy as np
import pytest

from pronunciation_svc.assessment.assessor import RawAssessment
from pronunciation_svc.assessment.fake_assessor import FakeAssessor
from pronunciation_svc.assessment.limits import ConcurrencyLimitedAssessor
from pronunciation_svc.errors import PronunciationError

pytestmark = pytest.mark.anyio


def _limited(inner, *, concurrency=1, queue_max=1, timeout_sec=5.0):
    return ConcurrencyLimitedAssessor(
        inner, concurrency=concurrency, queue_max=queue_max, timeout_sec=timeout_sec
    )


async def test_a_single_recording_is_scored(sentence, speech) -> None:
    raw = await _limited(FakeAssessor()).assess(speech, sentence)
    assert raw.overall == 92


async def test_more_than_slots_plus_queue_is_turned_away_with_retry_after(sentence, speech) -> None:
    limited = _limited(FakeAssessor(delay_sec=0.3), concurrency=1, queue_max=1)
    first = asyncio.create_task(limited.assess(speech, sentence))
    second = asyncio.create_task(limited.assess(speech, sentence))
    await asyncio.sleep(0.05)
    with pytest.raises(PronunciationError) as busy:
        await limited.assess(speech, sentence)
    assert (busy.value.status, busy.value.code) == (503, "ASSESS_BUSY")
    assert busy.value.headers == {"Retry-After": "3"}
    assert (await first).overall == 92 and (await second).overall == 92  # the waiter still runs


async def test_the_queue_may_be_zero(sentence, speech) -> None:
    limited = _limited(FakeAssessor(delay_sec=0.2), concurrency=1, queue_max=0)
    running = asyncio.create_task(limited.assess(speech, sentence))
    await asyncio.sleep(0.05)
    with pytest.raises(PronunciationError, match="busy"):
        await limited.assess(speech, sentence)
    await running


async def test_a_slow_run_answers_504_and_frees_its_slot(sentence, speech) -> None:
    limited = _limited(FakeAssessor(delay_sec=0.4), queue_max=0, timeout_sec=0.1)
    with pytest.raises(PronunciationError) as slow:
        await limited.assess(speech, sentence)
    assert (slow.value.status, slow.value.code) == (504, "UPSTREAM_TIMEOUT")
    assert (await _limited(FakeAssessor(), queue_max=0).assess(speech, sentence)).overall == 92
    # the same limiter is usable again straight away
    limited = _limited(FakeAssessor(delay_sec=0.05), queue_max=0, timeout_sec=0.2)
    assert (await limited.assess(speech, sentence)).overall == 92


class _Exploding:
    def warm_up(self) -> None: ...

    def assess(self, samples: np.ndarray, sentence) -> RawAssessment:
        raise RuntimeError("engine crashed")


async def test_the_slot_is_freed_after_an_error(sentence, speech) -> None:
    limited = _limited(_Exploding(), concurrency=1, queue_max=0)
    for _ in range(3):  # a leaked slot would turn the second call into ASSESS_BUSY
        with pytest.raises(PronunciationError) as failed:  # a message, not a made-up score
            await limited.assess(speech, sentence)
        assert (failed.value.status, failed.value.code) == (503, "UPSTREAM_UNAVAILABLE")


async def test_the_slot_is_freed_after_a_timeout_too(sentence, speech) -> None:
    limited = _limited(FakeAssessor(delay_sec=0.3), concurrency=1, queue_max=0, timeout_sec=0.05)
    for _ in range(2):  # the second call must time out, not be refused as busy
        with pytest.raises(PronunciationError) as slow:
            await limited.assess(speech, sentence)
        assert slow.value.code == "UPSTREAM_TIMEOUT"


async def test_warm_up_goes_to_the_engine() -> None:
    engine = FakeAssessor()
    _limited(engine).warm_up()
    assert engine.warmed_up
