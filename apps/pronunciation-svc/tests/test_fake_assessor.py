"""The scripted engine: deterministic numbers for tests and for the e2e run (T011)."""

import numpy as np
import pytest

from pronunciation_svc.assessment.assessor import RawAssessment
from pronunciation_svc.assessment.fake_assessor import FakeAssessor, split_phones
from pronunciation_svc.practice.content import PracticeSentence, PracticeWord


def test_a_clean_reading_has_no_wrong_word(sentence, speech) -> None:
    raw = FakeAssessor().assess(speech, sentence)
    assert [w.text for w in raw.words] == [w.text for w in sentence.words]
    assert all(w.error_confidence < 0.35 and not w.missing for w in raw.words)
    assert (raw.issues, raw.reliable) == ((), True)
    assert raw.overall == 92


def test_listed_words_are_pronounced_wrongly(sentence, speech) -> None:
    raw = FakeAssessor(wrong_words=["Think", "path"]).assess(speech, sentence)
    wrong = [w.text for w in raw.words if w.error_confidence > 0.5]
    assert wrong == ["think", "path"]
    assert raw.overall == 92 - 2 * 18


def test_a_th_sound_is_heard_as_t(sentence, speech) -> None:
    raw = FakeAssessor(wrong_words=["think"]).assess(speech, sentence)
    think = raw.words[1]
    assert think.heard.startswith("t") and think.expected.startswith("θ")
    first = think.phones[0]
    assert (first.expected, first.heard, first.status) == ("θ", "t", "wrong")


def test_a_word_without_a_swappable_sound_loses_its_last_sound(speech) -> None:
    pairs = [("He", "hiː"), ("took", "tʊk"), ("the", "ðə"), ("red", "red"), ("cap", "kæp")]
    sentence = PracticeSentence(
        id="final-consonants-01",
        category="final-consonants",
        text="He took the red cap.",
        words=[PracticeWord(text=t, ipa=i, focus=False) for t, i in pairs],
    )
    red = FakeAssessor(wrong_words=["red"]).assess(speech, sentence).words[3]
    assert red.heard == "re"
    assert red.phones[-1].status == "missing" and red.phones[-1].heard is None


def test_silence_is_reported_as_silent_with_every_word_missing(sentence) -> None:
    raw = FakeAssessor().assess(np.zeros(16_000, dtype=np.float32), sentence)
    assert raw.issues == ("silent",)
    assert raw.reliable is False
    assert all(w.missing for w in raw.words)
    assert raw.overall == 0


def test_an_empty_recording_counts_as_silence(sentence) -> None:
    assert FakeAssessor().assess(np.zeros(0, dtype=np.float32), sentence).issues == ("silent",)


def test_a_script_replaces_the_answer(sentence, speech) -> None:
    scripted = RawAssessment(10, 20, 30, 40, (), ("noisy",), False, (), ())
    assert FakeAssessor(scripted).assess(speech, sentence) is scripted
    assert FakeAssessor(lambda s, sent: scripted).assess(speech, sentence) is scripted


def test_the_pitch_contour_has_gaps_at_both_ends(sentence, speech) -> None:
    f0 = FakeAssessor().assess(speech, sentence).f0
    assert len(f0) == 50
    assert f0[0] is None and f0[-1] is None
    assert all(isinstance(v, float) for v in f0[5:-5])


def test_warm_up_is_recorded_and_can_fail() -> None:
    engine = FakeAssessor()
    engine.warm_up()
    assert engine.warmed_up
    with pytest.raises(RuntimeError, match="boom"):
        FakeAssessor(warm_up_error=RuntimeError("boom")).warm_up()


def test_length_marks_stay_with_their_sound() -> None:
    assert split_phones("hiː") == ["h", "iː"]
    assert split_phones("ðɪs ɪz") == ["ð", "ɪ", "s", "ɪ", "z"]
