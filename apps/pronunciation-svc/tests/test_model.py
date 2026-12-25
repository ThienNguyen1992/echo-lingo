"""AssessmentResult: scores only for a recording that could be scored (T010)."""

import pytest
from pydantic import ValidationError

from pronunciation_svc.assessment.model import (
    AssessmentResult,
    Pitch,
    PitchPoint,
    Timings,
    WordResult,
)

TIMINGS = Timings(decode=1, assess=2, reference=0)
PITCH = Pitch(learner=[], reference=None)


def _result(quality="ok", **scores) -> AssessmentResult:
    values = {"overall": 80, "accuracy": 80, "fluency": 80, "prosody": 80} | scores
    return AssessmentResult(
        sentenceId="th-sounds-01",
        quality=quality,
        reasons=[],
        words=[],
        hints=[],
        pitch=PITCH,
        durationSec=1.2,
        timingsMs=TIMINGS,
        **values,
    )


def test_a_usable_result_carries_all_four_scores() -> None:
    assert _result().overall == 80
    assert _result("warning").prosody == 80


def test_an_unusable_result_carries_none() -> None:
    result = _result("unusable", overall=None, accuracy=None, fluency=None, prosody=None)
    assert result.overall is None


def test_an_unusable_result_with_a_score_is_refused() -> None:
    with pytest.raises(ValidationError, match="carries no score"):
        _result("unusable", overall=40, accuracy=None, fluency=None, prosody=None)


def test_a_usable_result_without_a_score_is_refused() -> None:
    with pytest.raises(ValidationError, match="all four scores"):
        _result("ok", fluency=None)


@pytest.mark.parametrize("field", ["overall", "accuracy", "fluency", "prosody"])
@pytest.mark.parametrize("bad", [-1, 101])
def test_scores_stay_between_0_and_100(field, bad) -> None:
    with pytest.raises(ValidationError):
        _result(**{field: bad})


def test_a_word_score_stays_between_0_and_100() -> None:
    kwargs = {
        "index": 0,
        "text": "a",
        "rating": "good",
        "expected": "a",
        "heard": "a",
        "phones": [],
    }
    assert WordResult(score=100, **kwargs).score == 100
    with pytest.raises(ValidationError):
        WordResult(score=101, **kwargs)


def test_a_pitch_curve_has_at_most_80_points_on_a_time_axis_of_0_to_1() -> None:
    points = [PitchPoint(t=i / 79, hz=None) for i in range(80)]
    assert len(Pitch(learner=points, reference=None).learner) == 80
    with pytest.raises(ValidationError):
        Pitch(learner=[*points, PitchPoint(t=1, hz=None)], reference=None)
    with pytest.raises(ValidationError):
        PitchPoint(t=1.1, hz=100)


def test_an_unvoiced_frame_is_a_gap_not_a_zero() -> None:
    assert PitchPoint(t=0.5, hz=None).hz is None
