"""The real recogniser (T023). Needs the model (a download on first use), so it only runs with
`REAL_SPEECH=1`; the rest of the suite uses the fake engine (research R10).

    REAL_SPEECH=1 uv run pytest apps/speech-svc/tests/test_stt_real.py
"""

import os
import wave
from pathlib import Path

import numpy as np
import pytest

from speech_svc.stt.faster_whisper_engine import FasterWhisperEngine

pytestmark = [
    pytest.mark.slow,
    pytest.mark.skipif(os.environ.get("REAL_SPEECH") != "1", reason="set REAL_SPEECH=1 to run"),
]

# "Yesterday I went to the market with my sister." (spoken by the Windows voice, 16 kHz mono)
SENTENCE = Path(__file__).parent / "fixtures" / "sentence.wav"


@pytest.fixture(scope="module")
def engine(tmp_path_factory: pytest.TempPathFactory) -> FasterWhisperEngine:
    cache = os.environ.get("MODEL_CACHE_DIR") or str(tmp_path_factory.mktemp("models"))
    engine = FasterWhisperEngine(os.environ.get("STT_MODEL", "base.en"), cache)
    engine.warm_up()
    return engine


def _samples(path: Path) -> np.ndarray:
    with wave.open(str(path), "rb") as reader:
        assert reader.getframerate() == 16_000 and reader.getnchannels() == 1
        pcm = np.frombuffer(reader.readframes(reader.getnframes()), dtype="<i2")
    return (pcm.astype(np.float32) / 32768.0).copy()


def test_a_short_sentence_is_transcribed_with_word_times_and_confidence(engine) -> None:
    samples = _samples(SENTENCE)
    result = engine.transcribe(samples, language="en")

    spoken = result.text.lower()
    for word in ("yesterday", "market", "sister"):
        assert word in spoken
    assert 0.3 < result.confidence <= 1.0
    assert len(result.words) >= 6
    starts = [w.start for w in result.words]
    assert starts == sorted(starts)
    assert all(w.end >= w.start for w in result.words)
    assert result.words[-1].end <= samples.size / 16_000 + 0.5


def test_silence_gives_empty_text(engine) -> None:
    result = engine.transcribe(np.zeros(32_000, np.float32), language="en")
    assert (result.text, result.words, result.confidence) == ("", [], 0.0)


def test_a_clip_too_short_for_a_word_is_empty(engine) -> None:
    assert engine.transcribe(np.zeros(100, np.float32), language="en").text == ""
