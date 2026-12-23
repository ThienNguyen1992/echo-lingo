"""The real text model (feature 016). Needs the model (a ~128 MB download on first use), so it only
runs with `REAL_SPEECH=1`; the rest of the suite uses the fake engine.

    REAL_SPEECH=1 uv run pytest apps/speech-svc/tests/test_embed_real.py
"""

import os

import numpy as np
import pytest

from speech_svc.embed.engine import DIMENSIONS
from speech_svc.embed.onnx_engine import OnnxEmbeddingEngine

pytestmark = [
    pytest.mark.slow,
    pytest.mark.skipif(os.environ.get("REAL_SPEECH") != "1", reason="set REAL_SPEECH=1 to run"),
]


@pytest.fixture(scope="module")
def engine(tmp_path_factory: pytest.TempPathFactory) -> OnnxEmbeddingEngine:
    cache = os.environ.get("MODEL_CACHE_DIR") or str(tmp_path_factory.mktemp("models"))
    engine = OnnxEmbeddingEngine(cache)
    engine.warm_up()
    return engine


def test_the_same_meaning_in_vietnamese_and_english_is_closer(engine: OnnxEmbeddingEngine) -> None:
    english, vietnamese, other = np.array(
        engine.embed(["I have a dog named Rex.", "Tôi nuôi một chú chó tên Rex.", "He is a nurse."])
    )
    assert english.shape == (DIMENSIONS,)
    assert np.isclose(np.linalg.norm(english), 1)
    assert english @ vietnamese > 0.7
    assert english @ vietnamese > english @ other + 0.3


def test_a_text_alone_and_beside_a_longer_one_get_the_same_vector(
    engine: OnnxEmbeddingEngine,
) -> None:
    # Padding must not change the mean; int8 rounding depends on the batch, hence the tolerance.
    alone = np.array(engine.embed(["I like tea."])[0])
    beside = np.array(engine.embed(["I like tea.", "word " * 300])[0])
    assert alone @ beside > 0.98


def test_embedding_before_warm_up_is_refused() -> None:
    with pytest.raises(RuntimeError, match="not loaded"):
        OnnxEmbeddingEngine("models").embed(["Hi."])
