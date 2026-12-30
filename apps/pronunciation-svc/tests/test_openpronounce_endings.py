"""Which -ed and -s endings count as not said, on a scripted sound model."""

import math

import pytest

pytest.importorskip("openpronounce")

from pronunciation_svc.assessment.openpronounce_endings import as_said, bare_form  # noqa: E402


@pytest.mark.parametrize(
    ("word", "bare"),
    [
        ("watched", "watch"),
        ("liked", "like"),
        ("lived", "live"),
        ("loved", "love"),
        ("cooked", "cook"),
        ("called", "call"),
        ("carried", "carry"),
        ("died", "die"),
        ("hoped", "hope"),
        ("closed", "close"),
        ("guided", "guide"),
        ("visited", "visit"),
        ("controlled", "control"),
        ("tried", "try"),
        ("stopped", "stop"),
        ("robbed", "rob"),
        ("waited", "wait"),
        ("added", "add"),
        ("friends", "friend"),
        ("classes", "class"),
        ("bosses", "boss"),
        ("houses", "house"),
        ("movies", "movie"),
        ("cities", "city"),
        ("likes", "like"),
    ],
)
def test_a_word_with_a_spoken_ending_has_its_bare_form(word: str, bare: str) -> None:
    assert bare_form(word) == bare


@pytest.mark.parametrize(
    "word",
    "need speed news was his this yes bus class miss always sometimes clothes physics red bed"
    " used Watched James went".split(),
)
def test_a_word_without_one_is_left_alone(word: str) -> None:
    assert bare_form(word) is None


def _hears(*sounds: str):
    """A recording that fits a reading better the more of its words sound like `sounds`."""
    return lambda groups: float(sum("".join(g) in sounds for g in groups))


def test_only_the_endings_that_were_not_said_are_taken_off() -> None:
    text = "Yesterday, we watched a film and she cooked; it rained."
    said = as_said(text, _hears("wɑːtʃ", "kʊkt", "ɹeɪn"))
    assert said == "Yesterday, we watch a film and she cooked; it rain."


def test_a_reading_that_fits_equally_well_changes_nothing() -> None:
    assert as_said("We watched a film.", lambda _groups: -40.0) == "We watched a film."


def test_an_ending_the_next_word_swallows_is_never_judged() -> None:
    def never(_groups):
        raise AssertionError("nothing to judge here, so the sound model must not run")

    text = "I liked to swim, asked them, and my friends say so."
    assert as_said(text, never) == text


def test_a_recording_too_short_for_the_text_changes_nothing() -> None:
    def fits_only_less(groups):
        return -5.0 if "wɑːtʃ" in ["".join(g) for g in groups] else -math.inf

    assert as_said("We watched a film.", fits_only_less) == "We watched a film."
