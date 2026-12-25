"""build_contour: trim, resample, normalise time, keep gaps (T051, research R4)."""

import pytest

from pronunciation_svc.assessment.pitch import build_contour


def test_leading_and_trailing_silence_is_cut_off() -> None:
    points = build_contour([None, None, 200.0, 210.0, 220.0, None])
    assert [p.hz for p in points] == [200.0, 210.0, 220.0]


def test_time_runs_from_zero_to_one_over_the_voiced_stretch() -> None:
    points = build_contour([None, 100.0, 110.0, 120.0, 130.0, None])
    assert [p.t for p in points] == pytest.approx([0, 1 / 3, 2 / 3, 1], abs=1e-3)


def test_a_gap_inside_the_voice_stays_a_gap_not_zero() -> None:
    points = build_contour([200.0, None, None, 220.0])
    assert [p.hz for p in points] == [200.0, None, None, 220.0]


def test_a_long_contour_is_averaged_into_at_most_80_points() -> None:
    f0 = [100.0 + i for i in range(500)]
    points = build_contour(f0)
    assert len(points) == 80
    assert points[0].t == 0 and points[-1].t == 1
    assert [p.hz for p in points] == sorted(p.hz for p in points if p.hz is not None)
    assert points[0].hz == pytest.approx(103.0, abs=4)  # the mean of the first bin, not one frame


def test_a_bin_with_only_unvoiced_frames_is_a_gap() -> None:
    f0 = [150.0] * 10 + [None] * 200 + [150.0] * 10
    points = build_contour(f0, max_points=20)
    assert points[0].hz == 150.0 and points[-1].hz == 150.0
    assert any(p.hz is None for p in points[1:-1])


def test_no_voice_at_all_gives_an_empty_line() -> None:
    assert build_contour([]) == []
    assert build_contour([None, None, None]) == []
    assert build_contour([0.0, 0.0]) == []


def test_a_single_voiced_frame_is_one_point_at_time_zero() -> None:
    points = build_contour([None, 180.0, None])
    assert [(p.t, p.hz) for p in points] == [(0.0, 180.0)]


def test_values_are_rounded_for_a_small_answer() -> None:
    assert build_contour([123.456, 130.0])[0].hz == 123.5
