"""Vectors without a model, for tests and CI: texts that share words get closer vectors."""

import hashlib
import re

import numpy as np

from speech_svc.embed.engine import DIMENSIONS


def _slot(word: str) -> int:
    # Not hash(): that one changes with every process.
    return int.from_bytes(hashlib.sha256(word.encode()).digest()[:4]) % DIMENSIONS


class FakeEmbeddingEngine:
    def warm_up(self) -> None:
        return None

    def embed(self, texts: list[str]) -> list[list[float]]:
        vectors = np.zeros((len(texts), DIMENSIONS))
        for row, text in enumerate(texts):
            for word in re.findall(r"\w+", text.lower()) or [text]:
                vectors[row, _slot(word)] += 1
        return (vectors / np.linalg.norm(vectors, axis=1, keepdims=True)).tolist()
