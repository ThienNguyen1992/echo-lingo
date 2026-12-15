"""Decoding of the audio a browser records (research R3).

The decoder itself lives in `py_common.audio` (shared with pronunciation-svc, refactoring R-011);
this module keeps speech-svc's contract: every failure is a `SpeechError` with the same status, code
and message as before the move (FR-004, FR-009).
"""

from py_common.audio import SAMPLE_RATE, AudioError, DecodedAudio
from py_common.audio import decode_audio as _decode_audio
from speech_svc.errors import SpeechError, audio_invalid, audio_too_large

__all__ = ["SAMPLE_RATE", "DecodedAudio", "decode_audio"]


def decode_audio(data: bytes, *, max_bytes: int, max_seconds: int) -> DecodedAudio:
    try:
        return _decode_audio(data, max_bytes=max_bytes, max_seconds=max_seconds)
    except AudioError as error:
        if error.kind == "too_large":
            raise audio_too_large(error.limit_bytes or max_bytes) from None
        if error.kind == "unavailable":
            raise SpeechError(503, "UPSTREAM_UNAVAILABLE", error.message) from None
        raise audio_invalid(error.message) from None
