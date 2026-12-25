"""A recogniser without a model, for tests and CI: silence → no text, any sound → a fixed text."""

import numpy as np

from speech_svc.stt.engine import Transcription, Word

# Below this root-mean-square level (full scale = 1.0) a clip counts as silence.
SILENCE_RMS = 0.005


class FakeSttEngine:
    def __init__(self, text: str, confidence: float = 0.9) -> None:
        self._text = text.strip()
        self._confidence = confidence

    def warm_up(self) -> None:
        return None

    def transcribe(self, samples: np.ndarray, *, language: str) -> Transcription:
        del language
        if samples.size == 0 or float(np.sqrt(np.mean(np.square(samples)))) < SILENCE_RMS:
            return Transcription(text="", words=[], confidence=0.0)
        tokens = self._text.split()
        duration = samples.size / 16_000
        step = duration / max(len(tokens), 1)
        words = [
            Word(word=token, start=round(i * step, 3), end=round((i + 1) * step, 3))
            for i, token in enumerate(tokens)
        ]
        return Transcription(text=self._text, words=words, confidence=self._confidence)
