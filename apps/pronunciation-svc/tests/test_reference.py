"""The model voice: HTTP adapter, contour, cache and failure handling (T052)."""

import json

import httpx
import pytest
import respx

from pronunciation_svc.assessment.fake_assessor import FakeAssessor
from pronunciation_svc.assessment.limits import ConcurrencyLimitedAssessor
from pronunciation_svc.errors import PronunciationError
from pronunciation_svc.reference.cache import CachedReferenceContours
from pronunciation_svc.reference.contours import AudioReferenceContours
from pronunciation_svc.reference.fake import FakeReferenceAudio
from pronunciation_svc.reference.http import HttpReferenceAudio

BASE = "http://speech:8001"


@pytest.fixture
def scorer() -> ConcurrencyLimitedAssessor:
    return ConcurrencyLimitedAssessor(FakeAssessor(), concurrency=1, queue_max=2, timeout_sec=5)


def _contours(audio, scorer) -> AudioReferenceContours:
    return AudioReferenceContours(audio, scorer, max_bytes=10_000_000, max_seconds=30)


@pytest.mark.anyio
@respx.mock
async def test_the_http_adapter_sends_only_text_voice_and_speed() -> None:
    route = respx.post(f"{BASE}/tts").mock(return_value=httpx.Response(200, content=b"OggS-audio"))
    audio = HttpReferenceAudio(BASE, "af_heart", 5)
    assert await audio.fetch("I think so.", "normal") == b"OggS-audio"
    assert json.loads(route.calls[0].request.content) == {
        "text": "I think so.",
        "voice": "af_heart",
        "speed": "normal",
    }


@pytest.mark.anyio
@respx.mock
async def test_a_timeout_is_504_and_other_failures_are_503() -> None:
    audio = HttpReferenceAudio(BASE, "af_heart", 5)
    respx.post(f"{BASE}/tts").mock(side_effect=httpx.ReadTimeout("slow"))
    with pytest.raises(PronunciationError) as slow:
        await audio.fetch("x", "normal")
    assert (slow.value.status, slow.value.code) == (504, "UPSTREAM_TIMEOUT")

    respx.post(f"{BASE}/tts").mock(side_effect=httpx.ConnectError("down"))
    with pytest.raises(PronunciationError) as down:
        await audio.fetch("x", "normal")
    assert (down.value.status, down.value.code) == (503, "UPSTREAM_UNAVAILABLE")

    respx.post(f"{BASE}/tts").mock(return_value=httpx.Response(503))
    with pytest.raises(PronunciationError) as bad:
        await audio.fetch("x", "normal")
    assert bad.value.status == 503


@pytest.mark.anyio
async def test_the_contour_is_the_pitch_of_the_model_audio(scorer, sentence) -> None:
    points = await _contours(FakeReferenceAudio(), scorer).contour(sentence, "normal")
    assert 0 < len(points) <= 80
    assert points[0].t == 0 and points[-1].t == 1


@pytest.mark.anyio
async def test_the_cache_asks_speech_svc_once_per_sentence_and_speed(scorer, sentence) -> None:
    audio = FakeReferenceAudio()
    cached = CachedReferenceContours(_contours(audio, scorer))
    first = await cached.contour(sentence, "normal")
    again = await cached.contour(sentence, "normal")
    assert first == again and len(audio.requests) == 1
    await cached.contour(sentence, "slow")
    assert [speed for _, speed in audio.requests] == ["normal", "slow"]


@pytest.mark.anyio
async def test_a_failure_is_not_cached_so_the_next_attempt_tries_again(scorer, sentence) -> None:
    audio = FakeReferenceAudio(fail_with=RuntimeError("down"))
    cached = CachedReferenceContours(_contours(audio, scorer))
    with pytest.raises(RuntimeError):
        await cached.contour(sentence, "normal")
    audio._fail_with = None  # speech-svc is back
    assert await cached.contour(sentence, "normal")
    assert len(audio.requests) == 2


@pytest.mark.anyio
async def test_the_cache_keeps_at_most_max_entries(scorer, sentence) -> None:
    audio = FakeReferenceAudio()
    cached = CachedReferenceContours(_contours(audio, scorer), max_entries=1)
    await cached.contour(sentence, "normal")
    await cached.contour(sentence, "slow")  # pushes "normal" out
    await cached.contour(sentence, "normal")
    assert len(audio.requests) == 3
