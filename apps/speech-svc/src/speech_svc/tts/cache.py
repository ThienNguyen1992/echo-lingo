"""In-memory LRU cache of synthesised sentences (research R7): the same sentence in the same
voice and speed is not made twice (replays, repeat phrases, voice samples)."""

import hashlib
import threading
from collections import OrderedDict

from speech_svc.tts.engine import Speech, TtsEngine


def cache_key(text: str, voice: str, speed: str) -> str:
    return hashlib.sha256(f"{voice}\x1f{speed}\x1f{text}".encode()).hexdigest()


class CachingTts:
    """Decorator pattern (https://refactoring.guru/design-patterns/decorator): adds the cache to
    any `TtsEngine` without changing it. Safe to call from several threads."""

    def __init__(self, engine: TtsEngine, max_entries: int) -> None:
        self._engine = engine
        self._max = max_entries
        self._entries: OrderedDict[str, Speech] = OrderedDict()
        self._lock = threading.Lock()

    def __len__(self) -> int:
        return len(self._entries)

    def synthesize(self, text: str, voice: str, speed: str, rate: float) -> tuple[Speech, bool]:
        """Returns the speech and whether it came from the cache."""
        key = cache_key(text, voice, speed)
        with self._lock:
            hit = self._entries.get(key)
            if hit is not None:
                self._entries.move_to_end(key)
                return hit, True
        speech = self._engine.synthesize(text, voice, rate)
        if self._max > 0:
            with self._lock:
                self._entries[key] = speech
                self._entries.move_to_end(key)
                while len(self._entries) > self._max:
                    self._entries.popitem(last=False)
        return speech, False
