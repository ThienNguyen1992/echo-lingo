"""Tells progress about a scored attempt, outside the request (research R8)."""

from dataclasses import dataclass
from typing import Protocol


@dataclass(frozen=True)
class AttemptScores:
    overall: int
    accuracy: int
    fluency: int
    prosody: int


# (expected, heard) of one sound; `heard` is "" for a sound left out.
Sounds = tuple[tuple[str, str], ...]


class AttemptReporter(Protocol):
    async def report(
        self, user_id: str, category: str, scores: AttemptScores, sounds: Sounds = ()
    ) -> None:
        """Never raises into the request: failures are logged by the adapter."""
        ...
