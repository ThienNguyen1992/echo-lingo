"""When a recording is heard again by the Vietnamese model, with scripted models (no download)."""

from types import SimpleNamespace

import numpy as np
import pytest

from speech_svc.settings import SpeechSettings
from speech_svc.stt import faster_whisper_engine
from speech_svc.stt.factory import create_stt_engine
from speech_svc.stt.faster_whisper_engine import FasterWhisperEngine

RATE = 16_000
CLIP = np.ones(6 * RATE, np.float32)


class ScriptedModel:
    """Says `text`, one word each 0.5 s, and remembers how much audio it was given."""

    def __init__(self, text: str, probability: float) -> None:
        self.text, self.probability = text, probability
        self.heard_sec: list[float] = []

    def transcribe(self, samples: np.ndarray, **_options):
        self.heard_sec.append(samples.size / RATE)
        words = [
            SimpleNamespace(
                word=f" {w}", start=i / 2, end=(i + 1) / 2, probability=self.probability
            )
            for i, w in enumerate(self.text.split())
        ]
        return [SimpleNamespace(words=words)], None


@pytest.fixture
def engine_with(monkeypatch):
    def build(english: ScriptedModel, vietnamese: ScriptedModel | None, speech_end: float):
        monkeypatch.setattr(faster_whisper_engine, "end_of_speech", lambda _samples: speech_end)
        engine = FasterWhisperEngine("en", "models", vietnamese_model="vi")
        engine._model, engine._vietnamese = english, vietnamese
        return engine

    return build


def test_clear_english_never_waits_for_the_second_model(engine_with) -> None:
    second = ScriptedModel("không", 0.9)
    engine = engine_with(ScriptedModel("I like music", 0.9), second, speech_end=1.6)
    assert engine.transcribe(CLIP, language="en").text == "I like music"
    assert second.heard_sec == []


def test_an_unsure_recording_becomes_the_vietnamese_text(engine_with) -> None:
    second = ScriptedModel("bí mật tiếng Anh là gì", 0.7)
    engine = engine_with(ScriptedModel("the end of the week", 0.4), second, speech_end=3)
    result = engine.transcribe(CLIP, language="en")
    assert (result.text, result.words[0].start) == ("bí mật tiếng Anh là gì", 0)
    assert result.confidence == pytest.approx(0.7)
    assert second.heard_sec == [6]


def test_an_english_beginning_is_kept_and_only_the_rest_is_heard_again(engine_with) -> None:
    second = ScriptedModel("bí mật là gì", 0.7)
    engine = engine_with(ScriptedModel("How do you say", 0.9), second, speech_end=5)
    result = engine.transcribe(CLIP, language="en")
    assert result.text == "How do you say bí mật là gì"
    assert second.heard_sec == [4]  # after the 2 s of English
    assert (result.words[4].start, result.words[4].end) == (2, 2.5)


def test_unclear_english_stays_what_the_english_model_heard(engine_with) -> None:
    second = ScriptedModel("I think the right pot", 0.3)
    engine = engine_with(ScriptedModel("I thin tea", 0.45), second, speech_end=1.5)
    result = engine.transcribe(CLIP, language="en")
    assert (result.text, len(second.heard_sec)) == ("I thin tea", 1)


def test_silence_and_a_missing_second_model_need_no_second_pass(engine_with) -> None:
    second = ScriptedModel("không", 0.9)
    assert engine_with(ScriptedModel("", 0), second, 0).transcribe(CLIP, language="en").text == ""
    assert second.heard_sec == []
    alone = engine_with(ScriptedModel("the end", 0.4), None, 3)
    assert alone.transcribe(CLIP, language="en").text == "the end"


def test_a_second_model_that_cannot_be_loaded_leaves_english_working(monkeypatch) -> None:
    def load(_engine, name: str) -> ScriptedModel:
        if name == "vi":
            raise OSError("no network")
        return ScriptedModel("hello", 0.9)

    monkeypatch.setattr(FasterWhisperEngine, "_load", load)
    monkeypatch.setattr(faster_whisper_engine, "end_of_speech", lambda _samples: 0.5)
    engine = FasterWhisperEngine("en", "models", vietnamese_model="vi")
    engine.warm_up()
    assert engine.transcribe(CLIP, language="en").text == "hello"


@pytest.mark.parametrize(("value", "expected"), [("off", None), ("", "small"), ("tiny", "tiny")])
def test_the_setting_chooses_or_turns_off_the_second_model(monkeypatch, value, expected) -> None:
    monkeypatch.setenv("STT_ENGINE", "faster-whisper")
    monkeypatch.setenv("STT_MODEL_VI", value)
    assert create_stt_engine(SpeechSettings())._vietnamese_name == expected
