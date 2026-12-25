"""Speech recogniser on faster-whisper (Adapter, Singleton).

https://refactoring.guru/design-patterns/adapter — the library's own types stay in this module;
callers see only `Transcription`. The model is loaded once by the app's `lifespan` (Singleton:
one engine object for the process) and warmed up, so no request pays for the load.
"""

import logging
import math
from typing import Any

import numpy as np

from speech_svc.stt.engine import Transcription, Word

logger = logging.getLogger(__name__)

SAMPLE_RATE = 16_000
# Anything shorter than this cannot hold a word; skip the model.
MIN_SAMPLES = SAMPLE_RATE // 10


class FasterWhisperEngine:
    def __init__(self, model: str, cache_dir: str, *, cpu_threads: int = 0) -> None:
        self._model_name = model
        self._cache_dir = cache_dir
        self._cpu_threads = cpu_threads
        self._model: Any = None

    def warm_up(self) -> None:
        """Load the model (downloads it into the cache on the first run) and run one tiny clip."""
        # Imported here: the fake engine and the tests that never load a model skip the library.
        from faster_whisper import WhisperModel

        logger.info("loading speech recognition model %s", self._model_name)
        self._model = WhisperModel(
            self._model_name,
            device="cpu",
            compute_type="int8",
            download_root=self._cache_dir,
            cpu_threads=self._cpu_threads,
        )
        noise = (np.random.default_rng(0).standard_normal(SAMPLE_RATE) * 0.01).astype(np.float32)
        self.transcribe(noise, language="en")
        logger.info("speech recognition model ready")

    def transcribe(self, samples: np.ndarray, *, language: str) -> Transcription:
        if self._model is None:
            raise RuntimeError("the recognition model is not loaded")
        if samples.size < MIN_SAMPLES:
            return Transcription(text="", words=[], confidence=0.0)
        segments, _info = self._model.transcribe(
            samples,
            language=language,
            word_timestamps=True,
            # Skip silence and breathing before the model sees them: no invented text for them.
            vad_filter=True,
            beam_size=1,
            condition_on_previous_text=False,
        )
        words: list[Word] = []
        probabilities: list[float] = []
        # The generator does the work as it is consumed.
        for segment in segments:
            for item in segment.words or []:
                text = item.word.strip()
                if not text:
                    continue
                words.append(
                    Word(
                        word=text,
                        start=round(max(0.0, float(item.start)), 3),
                        end=round(max(0.0, float(item.end)), 3),
                    )
                )
                probabilities.append(float(item.probability))
        return Transcription(
            text=" ".join(w.word for w in words),
            words=words,
            confidence=geometric_mean(probabilities),
        )


def geometric_mean(values: list[float]) -> float:
    """The geometric mean of probabilities in 0..1; 0 for no words (also when any is 0)."""
    if not values or any(v <= 0 for v in values):
        return 0.0
    return min(1.0, math.exp(sum(math.log(v) for v in values) / len(values)))
