"""`matches_sentence`, `custom_sentence` and `can_be_scored` (T050, feature 012, research R7)."""

from dataclasses import replace

import pytest

from pronunciation_svc.assessment.assessor import RawAssessment, RawWord
from pronunciation_svc.assessment.rating import matches_sentence
from pronunciation_svc.practice.content import can_be_scored, custom_sentence


def _raw(missing: list[bool], reasons: tuple[str, ...] = ()) -> RawAssessment:
    words = tuple(RawWord(f"w{i}", 0.05, gone, "", "", ()) for i, gone in enumerate(missing))
    return RawAssessment(90, 90, 90, 90, words, (), True, reasons, ())


def test_every_word_heard_matches() -> None:
    assert matches_sentence(_raw([False] * 5))


def test_exactly_eighty_percent_heard_matches() -> None:
    assert matches_sentence(_raw([False, False, False, False, True]))


def test_less_than_eighty_percent_heard_does_not_match() -> None:
    assert not matches_sentence(_raw([False, False, False, True, True]))


def test_a_mismatch_reported_by_the_engine_never_matches_even_with_every_word_heard() -> None:
    assert not matches_sentence(_raw([False] * 5, reasons=("mismatch",)))


def test_the_score_of_another_sentence_never_matches_even_with_every_word_heard() -> None:
    assert not matches_sentence(replace(_raw([False] * 5), overall=18))
    assert matches_sentence(replace(_raw([False] * 5), overall=47))


def test_no_words_never_match() -> None:
    assert not matches_sentence(_raw([]))


def test_other_engine_reasons_do_not_block_a_match() -> None:
    assert matches_sentence(_raw([False] * 4, reasons=("low_confidence",)))


@pytest.mark.parametrize(
    ("text", "words"),
    [
        (
            "Yesterday I went to the supermarket.",
            ["Yesterday", "I", "went", "to", "the", "supermarket"],
        ),
        ("A well-known place - really", ["A", "well", "known", "place", "really"]),
        ("I'm here.", ["I'm", "here"]),
        ("I'm happy!", ["I'm", "happy"]),
        ("I’m happy, really?", ["I'm", "happy", "really"]),
        ("  She doesn't like coffee.  ", ["She", "doesn't", "like", "coffee"]),
        ("Hello", ["Hello"]),
    ],
)
def test_a_contraction_stays_one_word_and_punctuation_is_dropped(
    text: str, words: list[str]
) -> None:
    sentence = custom_sentence(text.strip())
    assert [w.text for w in sentence.words] == words
    assert sentence.category == "custom"
    assert sentence.id == "custom"


def test_a_custom_sentence_has_no_sound_group_and_no_focus_words() -> None:
    sentence = custom_sentence("I went to the shop.")
    assert sentence.focus == []
    assert not any(w.focus for w in sentence.words)


def test_a_short_sentence_is_allowed_though_the_practice_files_would_refuse_it() -> None:
    assert len(custom_sentence("Hi.").words) == 1


@pytest.mark.parametrize(
    ("text", "ok"), [("Hi.", True), ("...", False), ("?!", False), ("7", True)]
)
def test_can_be_scored_needs_english_words(text: str, ok: bool) -> None:
    assert can_be_scored(text) is ok


def test_the_engine_is_given_straight_apostrophes() -> None:
    assert custom_sentence("It doesn’t matter.").text == "It doesn't matter."
