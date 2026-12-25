"""The real voices (T045). Needs the model (a ~115 MB download on first use), so it only runs
with `REAL_SPEECH=1`; the rest of the suite uses the fake engine (research R10).

    REAL_SPEECH=1 uv run pytest apps/speech-svc/tests/test_tts_real.py
"""

import os
import shutil

import numpy as np
import pytest

from speech_svc.tts.engine import VOICE_IDS
from speech_svc.tts.kokoro_engine import KokoroEngine

pytestmark = [
    pytest.mark.slow,
    pytest.mark.skipif(os.environ.get("REAL_SPEECH") != "1", reason="set REAL_SPEECH=1 to run"),
]


@pytest.fixture(scope="module")
def engine(tmp_path_factory: pytest.TempPathFactory) -> KokoroEngine:
    cache = os.environ.get("MODEL_CACHE_DIR") or str(tmp_path_factory.mktemp("models"))
    engine = KokoroEngine(cache)
    engine.warm_up()
    return engine


@pytest.mark.parametrize("voice", VOICE_IDS)
def test_each_profile_voice_says_a_sentence(engine: KokoroEngine, voice: str) -> None:
    samples, rate = engine.render("Nice to meet you. How was your day?", voice, 1.0)
    seconds = samples.size / rate
    assert 1.0 < seconds < 6.0
    assert float(np.sqrt(np.mean(np.square(samples)))) > 0.01  # not silence


def test_slow_speed_takes_longer_than_normal(engine: KokoroEngine) -> None:
    text = "I usually go to the market on Saturday morning with my sister."
    normal, rate = engine.render(text, "af_heart", 1.0)
    slow, _ = engine.render(text, "af_heart", 0.8)
    assert slow.size > normal.size * 1.1
    assert rate == 24_000


def test_rendering_before_warm_up_is_refused() -> None:
    with pytest.raises(RuntimeError, match="not loaded"):
        KokoroEngine("models").render("Hi.", "af_heart", 1.0)


@pytest.mark.skipif(shutil.which("ffmpeg") is None, reason="ffmpeg is not installed")
def test_the_speech_is_opus_in_ogg(engine: KokoroEngine) -> None:
    speech = engine.synthesize("Hello there.", "af_heart", 1.0)
    assert speech.audio.startswith(b"OggS")
    assert speech.mime == "audio/ogg"
    assert 400 < speech.duration_ms < 3_000
