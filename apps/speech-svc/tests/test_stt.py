"""Speech-to-text port, the fake engine and the factory (T013)."""

import numpy as np
import pytest

from speech_svc.settings import SpeechSettings
from speech_svc.stt.factory import create_stt_engine
from speech_svc.stt.fake_engine import FakeSttEngine

TONE = (np.sin(np.linspace(0, 2000, 32_000)) * 0.3).astype(np.float32)  # 2 s at 16 kHz


def test_silence_gives_no_text_and_no_words() -> None:
    result = FakeSttEngine("hello there").transcribe(np.zeros(16_000, np.float32), language="en")
    assert (result.text, result.words, result.confidence) == ("", [], 0.0)


def test_empty_samples_count_as_silence() -> None:
    assert FakeSttEngine("hello").transcribe(np.zeros(0, np.float32), language="en").text == ""


def test_any_sound_gives_the_scripted_text_with_ordered_word_times() -> None:
    result = FakeSttEngine("I went to the market").transcribe(TONE, language="en")
    assert result.text == "I went to the market"
    assert [w.word for w in result.words] == ["I", "went", "to", "the", "market"]
    starts = [w.start for w in result.words]
    assert starts == sorted(starts) and result.words[-1].end == 2.0
    assert 0 < result.confidence <= 1


def test_the_factory_builds_the_fake_engine_from_the_settings(monkeypatch) -> None:
    monkeypatch.setenv("STT_FAKE_TEXT", "Good morning")
    engine = create_stt_engine(SpeechSettings())
    assert isinstance(engine, FakeSttEngine)
    assert engine.transcribe(TONE, language="en").text == "Good morning"


def test_confidence_is_the_geometric_mean_of_the_word_probabilities() -> None:
    from speech_svc.stt.faster_whisper_engine import geometric_mean

    assert geometric_mean([]) == 0.0
    assert geometric_mean([0.9, 0.0]) == 0.0
    assert geometric_mean([0.5, 0.5]) == pytest.approx(0.5)
    assert geometric_mean([1.0, 0.25]) == pytest.approx(0.5)


def test_the_real_engine_refuses_to_run_before_warm_up() -> None:
    from speech_svc.stt.faster_whisper_engine import FasterWhisperEngine

    with pytest.raises(RuntimeError, match="not loaded"):
        FasterWhisperEngine("base.en", "models").transcribe(TONE, language="en")
