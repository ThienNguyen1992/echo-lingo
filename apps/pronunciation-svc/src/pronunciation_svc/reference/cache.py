"""Measures each model line once (Decorator; spec research R4).

The model voice never changes for a sentence and speed, so its pitch line is kept for the life of
the process: the first learner pays for it, everyone after gets it for free. Only successes are
kept, and two learners asking at the same time share one measurement.
"""

import asyncio
from collections import OrderedDict

from pronunciation_svc.assessment.model import PitchPoint
from pronunciation_svc.practice.content import PracticeSentence
from pronunciation_svc.reference.port import ReferenceContours, Speed

Key = tuple[str, Speed]


# Decorator pattern (https://refactoring.guru/design-patterns/decorator):
# the same `ReferenceContours` interface around another one,
# adding a memory of the model line per sentence and speed.
class CachedReferenceContours:
    def __init__(self, inner: ReferenceContours, max_entries: int = 128) -> None:
        self._inner = inner
        self._max = max_entries
        self._done: OrderedDict[Key, list[PitchPoint]] = OrderedDict()
        self._locks: dict[Key, asyncio.Lock] = {}

    async def contour(self, sentence: PracticeSentence, speed: Speed) -> list[PitchPoint]:
        key = (sentence.id, speed)
        if key in self._done:
            self._done.move_to_end(key)
            return self._done[key]
        lock = self._locks.setdefault(key, asyncio.Lock())
        async with lock:
            if key not in self._done:  # another request may have finished while this one waited
                try:
                    self._done[key] = await self._inner.contour(sentence, speed)
                finally:
                    self._locks.pop(key, None)
                while len(self._done) > self._max:
                    self._done.popitem(last=False)
            return self._done[key]
