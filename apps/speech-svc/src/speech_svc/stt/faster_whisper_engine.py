"""Speech recogniser on faster-whisper (Adapter, Singleton).

https://refactoring.guru/design-patterns/adapter — the library's own types stay in this module;
callers see only `Transcription`. The model is loaded once by the app's `lifespan` (Singleton:
one engine object for the process) and warmed up, so no request pays for the load.
"""

import logging
import math
import re
from typing import Any

import numpy as np

from speech_svc.stt.engine import Transcription, Word

logger = logging.getLogger(__name__)

SAMPLE_RATE = 16_000
# Anything shorter than this cannot hold a word; skip the model.
MIN_SAMPLES = SAMPLE_RATE // 10


# Vietnamese in a recording leaves two traces in the English pass (docs/metrics.md, 2026-12-29):
# the words are unsure (0.48 at most, clear English 0.72 at least) ...
SURE_CONFIDENCE = 0.55
# ... or an English beginning is heard well and the speech after it gives no words at all.
MAX_UNHEARD_SEC = 1.0
VIETNAMESE_LETTERS = re.compile("[ăđĩũơư\u1ea0-\u1ef9]", re.IGNORECASE)


class FasterWhisperEngine:
    """English with a small, fast model. Only a recording that does not sound like clear English is
    heard again by `vietnamese_model`, so an English turn does not wait for the slower model.
    """

    def __init__(self, model: str, cache_dir: str, *, vietnamese_model: str | None = None) -> None:
        self._model_name = model
        self._vietnamese_name = vietnamese_model
        self._cache_dir = cache_dir
        self._model: Any = None
        self._vietnamese: Any = None

    def warm_up(self) -> None:
        """Load the models (downloads them into the cache on the first run) and run a tiny clip."""
        self._model = self._load(self._model_name)
        noise = (np.random.default_rng(0).standard_normal(SAMPLE_RATE) * 0.01).astype(np.float32)
        self.transcribe(noise, language="en")
        if self._vietnamese_name:
            try:
                self._vietnamese = self._load(self._vietnamese_name)
            except Exception:
                # English must go on without it.
                logger.exception("the Vietnamese model could not be loaded; only English is heard")
        logger.info("speech recognition ready")

    def _load(self, name: str) -> Any:
        # Imported here: the fake engine and the tests that never load a model skip the library.
        from faster_whisper import WhisperModel

        logger.info("loading speech recognition model %s", name)
        return WhisperModel(name, device="cpu", compute_type="int8", download_root=self._cache_dir)

    def transcribe(self, samples: np.ndarray, *, language: str) -> Transcription:
        if self._model is None:
            raise RuntimeError("the recognition model is not loaded")
        if samples.size < MIN_SAMPLES:
            return Transcription(text="", words=[], confidence=0.0)
        heard = recognise(self._model, samples, language)
        if self._vietnamese is None:
            return to_transcription(heard)
        speech_end = end_of_speech(samples)
        sure = bool(heard) and to_transcription(heard).confidence >= SURE_CONFIDENCE
        if speech_end == 0 or (sure and speech_end - heard[-1][0].end <= MAX_UNHEARD_SEC):
            return to_transcription(heard)
        # A clear English beginning is kept; only what comes after it is heard again.
        kept = heard if sure else []
        start = kept[-1][0].end if kept else 0.0
        rest = samples[int(start * SAMPLE_RATE) :]
        again = recognise(self._vietnamese, rest, "vi", detect_language=True)
        if not VIETNAMESE_LETTERS.search(to_transcription(again).text):
            return to_transcription(heard)
        later = [
            (Word(w.word, round(w.start + start, 3), round(w.end + start, 3)), p) for w, p in again
        ]
        return to_transcription(kept + later)


def recognise(
    model: Any, samples: np.ndarray, language: str, *, detect_language: bool = False
) -> list[tuple[Word, float]]:
    """The words with their probabilities."""
    segments, _info = model.transcribe(
        samples,
        language=language,
        # Detects inside the same pass; `language=None` would run the slow encoder twice.
        multilingual=detect_language,
        word_timestamps=True,
        # Skip silence and breathing before the model sees them: no invented text for them.
        vad_filter=True,
        beam_size=1,
        condition_on_previous_text=False,
        # One try: the retries took up to 9 s on Vietnamese and only invented other English.
        temperature=0.0,
    )
    words: list[tuple[Word, float]] = []
    # The generator does the work as it is consumed.
    for segment in segments:
        for item in segment.words or []:
            text = item.word.strip()
            if not text:
                continue
            start = round(max(0.0, float(item.start)), 3)
            end = round(max(0.0, float(item.end)), 3)
            words.append((Word(word=text, start=start, end=end), float(item.probability)))
    return words


def end_of_speech(samples: np.ndarray) -> float:
    """Second at which the last speech ends; 0 when there is none."""
    from faster_whisper.vad import get_speech_timestamps

    spoken = get_speech_timestamps(samples)
    return spoken[-1]["end"] / SAMPLE_RATE if spoken else 0.0


def to_transcription(heard: list[tuple[Word, float]]) -> Transcription:
    return Transcription(
        text=" ".join(word.word for word, _ in heard),
        words=[word for word, _ in heard],
        confidence=geometric_mean([probability for _, probability in heard]),
    )


def geometric_mean(values: list[float]) -> float:
    """The geometric mean of probabilities in 0..1; 0 for no words (also when any is 0)."""
    if not values or any(v <= 0 for v in values):
        return 0.0
    return min(1.0, math.exp(sum(math.log(v) for v in values) / len(values)))
