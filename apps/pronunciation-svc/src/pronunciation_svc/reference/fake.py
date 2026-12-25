"""Reference audio for tests: a short tone, no network."""

import io
import math
import struct
import wave

from pronunciation_svc.reference.port import Speed


def _tone(seconds: float = 0.5, rate: int = 16_000) -> bytes:
    frames = b"".join(
        struct.pack("<h", int(8000 * math.sin(2 * math.pi * 220 * i / rate)))
        for i in range(int(seconds * rate))
    )
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as writer:
        writer.setnchannels(1)
        writer.setsampwidth(2)
        writer.setframerate(rate)
        writer.writeframes(frames)
    return buffer.getvalue()


class FakeReferenceAudio:
    def __init__(self, *, fail_with: Exception | None = None) -> None:
        self._fail_with = fail_with
        self.requests: list[tuple[str, Speed]] = []

    async def fetch(self, text: str, speed: Speed) -> bytes:
        self.requests.append((text, speed))
        if self._fail_with is not None:
            raise self._fail_with
        return _tone()
