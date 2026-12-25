"""The reference-audio and reporting ports have fakes that tests can inspect (T015)."""

import io
import wave

import pytest

from pronunciation_svc.reference.fake import FakeReferenceAudio
from pronunciation_svc.reporting.fake import FakeAttemptReporter
from pronunciation_svc.reporting.port import AttemptScores

pytestmark = pytest.mark.anyio


async def test_the_fake_reference_is_a_readable_wav_and_remembers_the_requests() -> None:
    reference = FakeReferenceAudio()
    data = await reference.fetch("I think so.", "slow")
    with wave.open(io.BytesIO(data)) as reader:
        assert (reader.getnchannels(), reader.getframerate()) == (1, 16_000)
        assert reader.getnframes() == 8_000
    assert reference.requests == [("I think so.", "slow")]


async def test_the_fake_reference_can_fail() -> None:
    reference = FakeReferenceAudio(fail_with=ConnectionError("speech-svc is down"))
    with pytest.raises(ConnectionError):
        await reference.fetch("hello", "normal")
    assert reference.requests == [("hello", "normal")]


async def test_the_fake_reporter_records_each_attempt() -> None:
    reporter = FakeAttemptReporter()
    scores = AttemptScores(overall=80, accuracy=82, fluency=78, prosody=76)
    await reporter.report("user-1", "th-sounds", scores)
    assert reporter.reports == [("user-1", "th-sounds", scores)]
