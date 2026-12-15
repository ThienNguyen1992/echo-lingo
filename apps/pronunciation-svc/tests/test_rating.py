"""Word colours, sentence scores and the quality gate (T014, research R5, spec FR-025)."""

import pytest

from pronunciation_svc.assessment.assessor import RawAssessment, RawPhone, RawWord
from pronunciation_svc.assessment.rating import (
    assess_quality,
    rate_word,
    sentence_scores,
    to_word_results,
    word_score,
)

YELLOW, RED = 0.35, 0.60


def _word(confidence=0.0, *, missing=False, text="word") -> RawWord:
    return RawWord(text, confidence, missing, "wɜːd", "" if missing else "wɜːd", ())


def _raw(words=None, *, issues=(), reliable=True, reasons=(), scores=(80, 82, 78, 76)):
    words = tuple(words if words is not None else [_word() for _ in range(4)])
    return RawAssessment(*scores, words, tuple(issues), reliable, tuple(reasons), ())


@pytest.mark.parametrize(
    ("confidence", "rating"),
    [
        (0.0, "good"),
        (0.349, "good"),
        (0.35, "understandable"),
        (0.599, "understandable"),
        (0.60, "wrong"),
        (1.0, "wrong"),
    ],
)
def test_a_word_is_coloured_by_the_thresholds(confidence, rating) -> None:
    assert rate_word(_word(confidence), yellow=YELLOW, red=RED) == rating


def test_a_word_that_was_not_said_is_missing_whatever_its_confidence() -> None:
    assert rate_word(_word(0.0, missing=True), yellow=YELLOW, red=RED) == "missing"


def test_below_the_red_threshold_a_word_is_never_wrong() -> None:
    # spec FR-025: intelligibility over accent, nothing below RATING_RED is marked wrong
    for step in range(0, 600, 5):
        assert rate_word(_word(step / 1000), yellow=YELLOW, red=RED) != "wrong"


def test_the_thresholds_are_settings_not_constants() -> None:
    assert rate_word(_word(0.5), yellow=0.2, red=0.4) == "wrong"
    assert rate_word(_word(0.5), yellow=0.6, red=0.9) == "good"


@pytest.mark.parametrize(
    ("confidence", "score"), [(0.0, 100), (0.05, 95), (0.5, 50), (0.9, 10), (1.0, 0)]
)
def test_a_word_score_is_the_opposite_of_the_error_confidence(confidence, score) -> None:
    assert word_score(_word(confidence)) == score


def test_a_missing_word_scores_zero() -> None:
    assert word_score(_word(0.0, missing=True)) == 0


def test_word_results_keep_order_sounds_and_text() -> None:
    phones = (RawPhone("θ", "t", "wrong"), RawPhone("ɪ", "ɪ", "ok"))
    raw = _raw([RawWord("think", 0.9, False, "θɪ", "tɪ", phones), _word(0.1, text="is")])
    first, second = to_word_results(raw, yellow=YELLOW, red=RED)
    assert (first.index, first.text, first.rating, first.score) == (0, "think", "wrong", 10)
    assert (first.expected, first.heard) == ("θɪ", "tɪ")
    assert [(p.expected, p.heard, p.status) for p in first.phones] == [
        ("θ", "t", "wrong"),
        ("ɪ", "ɪ", "ok"),
    ]
    assert (second.index, second.rating) == (1, "good")


def test_sentence_scores_are_rounded_and_kept_inside_0_to_100() -> None:
    scores = sentence_scores(_raw(scores=(79.6, 100.4, -3, 50.5)))
    assert (scores.overall, scores.accuracy, scores.fluency, scores.prosody) == (80, 100, 0, 50)


def test_a_clean_recording_is_ok() -> None:
    verdict = assess_quality(_raw())
    assert (verdict.quality, verdict.reasons) == ("ok", ())


@pytest.mark.parametrize("issue", ["silent", "too_short"])
def test_silence_and_a_too_short_recording_are_unusable(issue) -> None:
    verdict = assess_quality(_raw(issues=[issue], reliable=False))
    assert (verdict.quality, verdict.reasons) == ("unusable", (issue,))


@pytest.mark.parametrize("issue", ["too_quiet", "noisy", "clipped"])
def test_a_poor_recording_is_scored_with_a_warning(issue) -> None:
    verdict = assess_quality(_raw(issues=[issue], reliable=False))
    assert (verdict.quality, verdict.reasons) == ("warning", (issue,))


def test_an_unreliable_result_without_a_known_cause_is_a_warning() -> None:
    verdict = assess_quality(_raw(reliable=False))
    assert (verdict.quality, verdict.reasons) == ("warning", ("unreliable",))


def test_the_engine_saying_the_text_does_not_match_is_unusable() -> None:
    verdict = assess_quality(_raw(reasons=["mismatch"]))
    assert (verdict.quality, verdict.reasons) == ("unusable", ("mismatch",))


def test_half_the_words_missing_means_another_sentence_was_read() -> None:
    words = [_word(missing=True), _word(missing=True), _word(), _word()]
    verdict = assess_quality(_raw(words))
    assert (verdict.quality, verdict.reasons) == ("unusable", ("mismatch",))


def test_a_third_of_the_words_missing_is_still_scored() -> None:
    words = [_word(missing=True), _word(), _word()]
    assert assess_quality(_raw(words)).quality == "ok"


def test_reasons_are_listed_once() -> None:
    verdict = assess_quality(_raw(issues=["noisy"], reasons=["noisy"], reliable=False))
    assert verdict.reasons == ("noisy",)
