"""Decoding failures of py_common become this service's codes (T008)."""

import pytest

from pronunciation_svc.errors import from_audio_error
from py_common.audio import AudioError, decode_audio

LIMITS = {"max_bytes": 10 * 1024 * 1024, "max_seconds": 30}


def _error_for(data: bytes, **limits) -> AudioError:
    with pytest.raises(AudioError) as error:
        decode_audio(data, **(LIMITS | limits))
    return error.value


def test_an_empty_recording_is_400_audio_invalid() -> None:
    error = from_audio_error(_error_for(b""), 10_485_760)
    assert (error.status, error.code) == (400, "AUDIO_INVALID")


def test_a_recording_over_the_size_cap_is_413(make_wav) -> None:
    data = make_wav(1.0)
    error = from_audio_error(_error_for(data, max_bytes=len(data) - 1), len(data) - 1)
    assert (error.status, error.code) == (413, "AUDIO_TOO_LARGE")


def test_a_recording_over_the_length_cap_is_400(make_wav) -> None:
    error = from_audio_error(_error_for(make_wav(3.0), max_seconds=2), 10_485_760)
    assert (error.status, error.code) == (400, "AUDIO_INVALID")
    assert "2 seconds" in error.message


def test_a_missing_decoder_is_503_upstream_unavailable() -> None:
    error = from_audio_error(AudioError("unavailable", "Audio decoding is not available"), 1)
    assert (error.status, error.code) == (503, "UPSTREAM_UNAVAILABLE")
