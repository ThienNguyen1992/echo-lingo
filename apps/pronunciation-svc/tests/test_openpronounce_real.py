"""The real engine on synthetic clips (T021). Needs the model (a 1.2 GB download on first
use), so it only runs with `REAL_PRONUNCIATION=1`; the rest of the suite uses the fake engine.

    REAL_PRONUNCIATION=1 MODEL_CACHE_DIR=<folder> uv run --package pronunciation-svc \
        --extra engine --extra test pytest apps/pronunciation-svc/tests/test_openpronounce_real.py

The clips say "I think this is the right path." (clean), "I tink dis is de right pat." and
"I thin thi i the righ pa.", read by the offline Windows voice Microsoft David (16 kHz mono): a
synthetic voice, not a learner, so they prove the wiring and the order of the scores, not accuracy.
The two "stopped" clips say "He stop at a cafe ..." and "He stopped at a cafe ..." (Kokoro).
"""

import os
import wave
from pathlib import Path

import numpy as np
import pytest

from pronunciation_svc.assessment.rating import assess_quality, rate_word
from pronunciation_svc.practice.content import PracticeSentence, PracticeWord

pytestmark = [
    pytest.mark.slow,
    pytest.mark.skipif(
        os.environ.get("REAL_PRONUNCIATION") != "1", reason="set REAL_PRONUNCIATION=1 to run"
    ),
]

FIXTURES = Path(__file__).parent / "fixtures"
SENTENCE = PracticeSentence(
    id="th-sounds-01",
    category="th-sounds",
    text="I think this is the right path.",
    words=[
        PracticeWord(text=t, ipa=i, focus=False)
        for t, i in [
            ("I", "aɪ"),
            ("think", "θɪŋk"),
            ("this", "ðɪs"),
            ("is", "ɪz"),
            ("the", "ðə"),
            ("right", "raɪt"),
            ("path", "pæθ"),
        ]
    ],
)


def _clip(name: str) -> np.ndarray:
    return _wav(f"th-sounds-01-{name}")


def _wav(name: str) -> np.ndarray:
    with wave.open(str(FIXTURES / f"{name}.wav")) as wav:
        pcm = np.frombuffer(wav.readframes(wav.getnframes()), dtype=np.int16)
    return pcm.astype(np.float32) / 32768


@pytest.fixture(scope="module")
def engine():
    from pronunciation_svc.assessment.openpronounce_assessor import OpenPronounceAssessor

    os.environ.setdefault("HF_HOME", os.path.join(os.environ.get("MODEL_CACHE_DIR", ""), "hf"))
    assessor = OpenPronounceAssessor()
    assessor.warm_up()
    return assessor


def test_a_clean_clip_scores_above_the_clips_with_deliberate_errors(engine) -> None:
    clean = engine.assess(_clip("clean"), SENTENCE)
    th_as_t = engine.assess(_clip("th-as-t"), SENTENCE)
    dropped = engine.assess(_clip("dropped-final"), SENTENCE)
    assert clean.overall > th_as_t.overall > dropped.overall
    assert clean.reliable


def test_the_word_with_a_th_heard_as_t_is_not_good(engine) -> None:
    think = engine.assess(_clip("th-as-t"), SENTENCE).words[1]
    assert (think.phones[0].expected, think.phones[0].heard) == ("θ", "t")
    assert rate_word(think, yellow=0.35, red=0.60) != "good"


def test_a_pitch_line_with_gaps_comes_with_every_result(engine) -> None:
    f0 = engine.assess(_clip("clean"), SENTENCE).f0
    assert len(f0) > 50 and any(hz is not None for hz in f0)


def test_an_empty_clip_is_unusable(engine) -> None:
    raw = engine.assess(np.zeros(16_000, np.float32), SENTENCE)
    assert assess_quality(raw).quality == "unusable"


def test_an_ending_the_recogniser_added_is_taken_off_and_a_spoken_one_kept(engine) -> None:
    heard = "He stopped at a cafe on the way home yesterday."
    assert engine.as_said(_wav("stopped-dropped"), heard) == heard.replace("stopped", "stop")
    assert engine.as_said(_wav("stopped-said"), heard) == heard
