"""speech-svc keeps its error contract after the decoder moved (T006, refactoring R-011)."""

import pytest

from speech_svc.audio import SAMPLE_RATE, decode_audio
from speech_svc.errors import SpeechError

LIMITS = {"max_bytes": 10 * 1024 * 1024, "max_seconds": 60}


def test_a_wav_still_decodes_to_16k_mono(make_wav) -> None:
    decoded = decode_audio(make_wav(1.0), **LIMITS)
    assert decoded.samples.size == SAMPLE_RATE
    assert decoded.duration_sec == pytest.approx(1.0, abs=0.01)


def test_an_empty_upload_is_still_422_audio_invalid() -> None:
    with pytest.raises(SpeechError) as error:
        decode_audio(b"", **LIMITS)
    assert (error.value.status, error.value.code) == (422, "AUDIO_INVALID")
    assert error.value.message == "The recording is empty"


def test_over_the_size_limit_is_still_413(make_wav) -> None:
    data = make_wav(1.0)
    with pytest.raises(SpeechError) as error:
        decode_audio(data, max_bytes=len(data) - 1, max_seconds=60)
    assert (error.value.status, error.value.code) == (413, "AUDIO_TOO_LARGE")


def test_over_the_length_limit_is_still_422(make_wav) -> None:
    with pytest.raises(SpeechError) as error:
        decode_audio(make_wav(3.0), max_bytes=10_000_000, max_seconds=2)
    assert (error.value.status, error.value.code) == (422, "AUDIO_INVALID")
    assert "2 seconds" in error.value.message
