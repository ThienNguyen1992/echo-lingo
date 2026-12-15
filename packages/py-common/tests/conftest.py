"""Shared fixtures of the py-common tests."""

import io
import wave

import numpy as np
import pytest


def _make_wav(
    seconds: float, *, level: float = 0.3, rate: int = 16_000, channels: int = 1
) -> bytes:
    """A PCM WAV: a 440 Hz tone at `level` (0 = silence)."""
    t = np.arange(int(seconds * rate)) / rate
    tone = (np.sin(2 * np.pi * 440 * t) * level * 32767).astype("<i2")
    if channels == 2:
        tone = np.repeat(tone, 2)
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as writer:
        writer.setnchannels(channels)
        writer.setsampwidth(2)
        writer.setframerate(rate)
        writer.writeframes(tone.tobytes())
    return buffer.getvalue()


@pytest.fixture
def make_wav():
    """Builds a PCM WAV: `make_wav(seconds, level=0.3, rate=16000, channels=1)`."""
    return _make_wav
