"""PCM → Ogg Opus with ffmpeg (research R3), for engines that produce raw samples."""

import shutil
import subprocess

import numpy as np

from speech_svc.errors import SpeechError

_FFMPEG_TIMEOUT_SEC = 10


def encode_opus(samples: np.ndarray, sample_rate: int) -> bytes:
    """`samples`: float32 mono in -1..1. Voice bitrate (24 kbit/s) keeps a sentence under 20 KB."""
    ffmpeg = shutil.which("ffmpeg")
    if ffmpeg is None:
        raise SpeechError(503, "UPSTREAM_UNAVAILABLE", "Audio encoding is not available")
    pcm = (np.clip(samples, -1.0, 1.0) * 32767.0).astype("<i2").tobytes()
    command = [
        ffmpeg, "-nostdin", "-loglevel", "error",
        "-f", "s16le", "-ar", str(sample_rate), "-ac", "1", "-i", "pipe:0",
        "-c:a", "libopus", "-b:a", "24k", "-application", "voip", "-f", "ogg", "pipe:1",
    ]  # fmt: skip
    try:
        done = subprocess.run(  # noqa: S603 - fixed argument list, samples go through stdin
            command, input=pcm, capture_output=True, timeout=_FFMPEG_TIMEOUT_SEC, check=False
        )
    except subprocess.TimeoutExpired:
        raise SpeechError(504, "UPSTREAM_TIMEOUT", "Audio encoding took too long") from None
    if done.returncode != 0 or not done.stdout:
        raise SpeechError(503, "UPSTREAM_UNAVAILABLE", "Audio encoding failed")
    return done.stdout
