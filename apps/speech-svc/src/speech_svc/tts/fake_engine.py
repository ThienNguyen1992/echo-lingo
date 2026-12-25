"""A voice without a model, for tests and CI: silence as long as the text would take to say."""

from speech_svc.tts.engine import Speech
from speech_svc.tts.ogg import silent_opus_ogg

_MS_PER_CHAR = 60  # roughly 16 characters per second at normal speed
_MIN_MS = 300
_MAX_MS = 8_000


class FakeTtsEngine:
    def warm_up(self) -> None:
        return None

    def synthesize(self, text: str, voice: str, rate: float) -> Speech:
        del voice
        wanted = min(_MAX_MS, max(_MIN_MS, round(len(text) * _MS_PER_CHAR / rate)))
        audio, duration_ms = silent_opus_ogg(wanted)
        return Speech(audio=audio, mime="audio/ogg", duration_ms=duration_ms)
