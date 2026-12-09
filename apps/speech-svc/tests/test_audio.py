"""Audio decoding (T012): limits first, then WAV in Python; other formats need ffmpeg."""

import shutil

import pytest

from speech_svc.audio import SAMPLE_RATE, decode_audio
from speech_svc.errors import SpeechError

LIMITS = {"max_bytes": 10 * 1024 * 1024, "max_seconds": 60}


def test_a_wav_becomes_16k_mono_floats(make_wav) -> None:
    decoded = decode_audio(make_wav(1.5, rate=16_000), **LIMITS)
    assert decoded.samples.dtype.name == "float32"
    assert decoded.samples.size == int(1.5 * SAMPLE_RATE)
    assert decoded.duration_sec == pytest.approx(1.5, abs=0.01)
    assert 0.1 < float(abs(decoded.samples).max()) <= 1.0


def test_other_sample_rates_and_stereo_are_converted(make_wav) -> None:
    decoded = decode_audio(make_wav(1.0, rate=48_000, channels=2), **LIMITS)
    assert decoded.samples.size == pytest.approx(SAMPLE_RATE, abs=2)
    assert decoded.duration_sec == pytest.approx(1.0, abs=0.01)


def test_an_empty_upload_is_invalid() -> None:
    with pytest.raises(SpeechError) as error:
        decode_audio(b"", **LIMITS)
    assert (error.value.status, error.value.code) == (422, "AUDIO_INVALID")


def test_over_the_size_limit_is_413(make_wav) -> None:
    data = make_wav(1.0)
    with pytest.raises(SpeechError) as error:
        decode_audio(data, max_bytes=len(data) - 1, max_seconds=60)
    assert (error.value.status, error.value.code) == (413, "AUDIO_TOO_LARGE")


def test_over_the_length_limit_is_invalid(make_wav) -> None:
    with pytest.raises(SpeechError) as error:
        decode_audio(make_wav(3.0), max_bytes=10_000_000, max_seconds=2)
    assert (error.value.status, error.value.code) == (422, "AUDIO_INVALID")
    assert "2 seconds" in error.value.message


def test_a_wav_with_no_frames_is_invalid(make_wav) -> None:
    with pytest.raises(SpeechError) as error:
        decode_audio(make_wav(0.0), **LIMITS)
    assert error.value.code == "AUDIO_INVALID"


@pytest.mark.skipif(shutil.which("ffmpeg") is None, reason="ffmpeg is not installed")
def test_garbage_that_is_not_audio_is_invalid() -> None:
    with pytest.raises(SpeechError) as error:
        decode_audio(b"this is definitely not audio" * 40, **LIMITS)
    assert (error.value.status, error.value.code) == (422, "AUDIO_INVALID")


@pytest.mark.skipif(shutil.which("ffmpeg") is not None, reason="ffmpeg is installed")
def test_without_ffmpeg_a_compressed_format_is_reported_unavailable() -> None:
    with pytest.raises(SpeechError) as error:
        decode_audio(b"OggS" + b"\x00" * 100, **LIMITS)
    assert (error.value.status, error.value.code) == (503, "UPSTREAM_UNAVAILABLE")


def test_a_corrupt_wav_header_falls_back_instead_of_crashing(make_wav) -> None:
    data = bytearray(make_wav(0.5))
    data[20:22] = b"\x99\x99"  # unknown audio format
    with pytest.raises(SpeechError) as error:
        decode_audio(bytes(data), **LIMITS)
    assert error.value.code in {"AUDIO_INVALID", "UPSTREAM_UNAVAILABLE"}
