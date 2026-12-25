"""Decoding of the audio a browser records (speech-svc research R3, pronunciation-svc research R3).

Opus in webm/ogg, mp4/aac, mp3 and wav go in; 16 kHz mono float32 comes out, which is what both the
recogniser and the pronunciation scorer want. WAV is read in Python (no process to start);
everything else goes through ffmpeg, which the service images ship. Size and length limits are
checked here. Failures are `AudioError`s: each service maps them to its own error codes
(refactoring R-011: this module used to live in speech-svc, see docs/refactoring-log.md).
"""

import io
import shutil
import subprocess
import wave
from dataclasses import dataclass
from typing import Literal

import numpy as np

SAMPLE_RATE = 16_000
_FFMPEG_TIMEOUT_SEC = 15

AudioErrorKind = Literal["invalid", "too_large", "unavailable"]


class AudioError(Exception):
    """A recording that cannot be decoded. The message never contains audio."""

    def __init__(
        self, kind: AudioErrorKind, message: str, *, limit_bytes: int | None = None
    ) -> None:
        super().__init__(message)
        self.kind = kind
        self.message = message
        self.limit_bytes = limit_bytes


def audio_invalid(reason: str) -> AudioError:
    return AudioError("invalid", reason)


def audio_too_large(limit_bytes: int) -> AudioError:
    return AudioError(
        "too_large", f"Audio is larger than {limit_bytes // 1_000_000} MB", limit_bytes=limit_bytes
    )


@dataclass(frozen=True)
class DecodedAudio:
    samples: np.ndarray  # float32, mono, SAMPLE_RATE
    duration_sec: float


def decode_audio(data: bytes, *, max_bytes: int, max_seconds: int) -> DecodedAudio:
    if not data:
        raise audio_invalid("The recording is empty")
    if len(data) > max_bytes:
        raise audio_too_large(max_bytes)
    samples = _decode_wav(data) if _looks_like_wav(data) else None
    if samples is None:
        samples = _decode_with_ffmpeg(data)
    if samples.size == 0:
        raise audio_invalid("The recording has no sound")
    duration = samples.size / SAMPLE_RATE
    if duration > max_seconds:
        raise audio_invalid(f"The recording is longer than {max_seconds} seconds")
    return DecodedAudio(samples=samples, duration_sec=duration)


def _looks_like_wav(data: bytes) -> bool:
    return data[:4] == b"RIFF" and data[8:12] == b"WAVE"


def _decode_wav(data: bytes) -> np.ndarray | None:
    """PCM WAV → mono 16 kHz; None when the file needs ffmpeg (e.g. float or compressed WAV)."""
    try:
        with wave.open(io.BytesIO(data)) as reader:
            width, channels, rate = (
                reader.getsampwidth(),
                reader.getnchannels(),
                reader.getframerate(),
            )
            frames = reader.readframes(reader.getnframes())
    except (wave.Error, EOFError):
        return None
    dtype = {1: np.uint8, 2: np.int16, 4: np.int32}.get(width)
    if dtype is None or channels < 1 or rate < 1:
        return None
    pcm = np.frombuffer(frames[: len(frames) // width * width], dtype=dtype).astype(np.float32)
    if width == 1:
        pcm = (pcm - 128.0) / 128.0
    else:
        pcm /= float(np.iinfo(dtype).max) + 1.0
    pcm = pcm[: pcm.size // channels * channels].reshape(-1, channels).mean(axis=1)
    return _resample(pcm, rate)


def _resample(samples: np.ndarray, rate: int) -> np.ndarray:
    if rate == SAMPLE_RATE or samples.size == 0:
        return samples.astype(np.float32, copy=False)
    target = round(samples.size * SAMPLE_RATE / rate)
    positions = np.linspace(0, samples.size - 1, num=max(target, 1))
    return np.interp(positions, np.arange(samples.size), samples).astype(np.float32)


def _decode_with_ffmpeg(data: bytes) -> np.ndarray:
    ffmpeg = shutil.which("ffmpeg")
    if ffmpeg is None:
        raise AudioError("unavailable", "Audio decoding is not available")
    command = [
        ffmpeg, "-nostdin", "-loglevel", "error", "-i", "pipe:0",
        "-f", "f32le", "-ac", "1", "-ar", str(SAMPLE_RATE), "pipe:1",
    ]  # fmt: skip
    try:
        done = subprocess.run(  # noqa: S603 - fixed argument list, audio goes through stdin
            command, input=data, capture_output=True, timeout=_FFMPEG_TIMEOUT_SEC, check=False
        )
    except subprocess.TimeoutExpired:
        raise audio_invalid("The recording could not be read in time") from None
    if done.returncode != 0:
        raise audio_invalid("The recording could not be read")
    out = done.stdout
    return np.frombuffer(out[: len(out) // 4 * 4], dtype=np.float32).copy()
