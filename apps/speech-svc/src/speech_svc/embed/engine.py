"""Text to vectors (feature 016): the port the routes use; the engines live beside it."""

from typing import Protocol

DIMENSIONS = 384


class EmbeddingEngine(Protocol):
    def warm_up(self) -> None:
        """Load the model and turn one short text into a vector, so the first request is fast."""

    def embed(self, texts: list[str]) -> list[list[float]]:
        """Blocking: the service runs it in a thread pool. One vector of length 1 per text, in the
        same order: the dot product of two vectors is their cosine similarity."""
