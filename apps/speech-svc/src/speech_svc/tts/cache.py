"""In-memory LRU cache of synthesised sentences (research R7): the same sentence in the same
voice and speed is not made twice (replays, repeat phrases, voice samples)."""

import hashlib
import threading
from collections import OrderedDict

from speech_svc.errors import timed_out
from speech_svc.tts.engine import Speech, TtsEngine


def cache_key(text: str, voice: str, speed: str) -> str:
    return hashlib.sha256(f"{voice}\x1f{speed}\x1f{text}".encode()).hexdigest()


class CachingTts:
    """Decorator pattern (https://refactoring.guru/design-patterns/decorator): adds the cache to
    any `TtsEngine` without changing it. Safe to call from several threads."""

    def __init__(self, engine: TtsEngine, max_entries: int, max_wait_sec: float = 10.0) -> None:
        self._engine = engine
        self._max = max_entries
        self._max_wait_sec = max_wait_sec
        self._entries: OrderedDict[str, Speech] = OrderedDict()
        self._lock = threading.Lock()
        # One sentence at a time keeps the first sentence fast when several are asked together.
        self._turn = threading.Lock()

    def __len__(self) -> int:
        return len(self._entries)

    def synthesize(self, text: str, voice: str, speed: str, rate: float) -> tuple[Speech, bool]:
        """Returns the speech and whether it came from the cache."""
        key = cache_key(text, voice, speed)
        if (hit := self._get(key)) is not None:
            return hit, True
        # Who waited this long was already answered 504: making the sentence anyway would only
        # take the processor from the learners (and the recognition) still waiting.
        if not self._turn.acquire(timeout=self._max_wait_sec):
            raise timed_out("Synthesis")
        try:
            # The same sentence may have been made while this one waited ("listen again" twice).
            if (hit := self._get(key)) is not None:
                return hit, True
            speech = self._engine.synthesize(text, voice, rate)
            self._put(key, speech)
            return speech, False
        finally:
            self._turn.release()

    def _get(self, key: str) -> Speech | None:
        with self._lock:
            hit = self._entries.get(key)
            if hit is not None:
                self._entries.move_to_end(key)
            return hit

    def _put(self, key: str, speech: Speech) -> None:
        if self._max <= 0:
            return
        with self._lock:
            self._entries[key] = speech
            while len(self._entries) > self._max:
                self._entries.popitem(last=False)
