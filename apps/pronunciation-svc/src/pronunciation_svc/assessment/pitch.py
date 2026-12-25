"""The pitch line the browser draws: the voiced stretch of a recording, at most 80 points (R4).

The engine reports one F0 value per frame (`F0_HOP_SEC` apart, `None` where the voice is silent or
unvoiced). Here that becomes a short list the chart can draw: leading and trailing silence is cut
off, time is stretched to 0..1 so a learner and a model of different length share one axis, and a
long contour is averaged into bins so the answer stays small. Gaps stay `None`, never zero.
"""

from collections.abc import Sequence

from pronunciation_svc.assessment.model import MAX_PITCH_POINTS, PitchPoint


def _voiced_span(f0: Sequence[float | None]) -> Sequence[float | None]:
    voiced = [i for i, hz in enumerate(f0) if hz is not None and hz > 0]
    if not voiced:
        return []
    return f0[voiced[0] : voiced[-1] + 1]


def _bin_average(span: Sequence[float | None], bins: int) -> list[float | None]:
    """`bins` values, each the mean of the voiced frames it covers (None when it covers none)."""
    out: list[float | None] = []
    for b in range(bins):
        start = b * len(span) // bins
        stop = max(start + 1, (b + 1) * len(span) // bins)
        values = [hz for hz in span[start:stop] if hz is not None and hz > 0]
        out.append(sum(values) / len(values) if values else None)
    return out


def build_contour(
    f0: Sequence[float | None], max_points: int = MAX_PITCH_POINTS
) -> list[PitchPoint]:
    span = _voiced_span(f0)
    if not span:
        return []
    values = list(span) if len(span) <= max_points else _bin_average(span, max_points)
    last = len(values) - 1
    return [
        PitchPoint(
            t=round(i / last, 4) if last else 0.0,
            hz=round(hz, 1) if hz is not None and hz > 0 else None,
        )
        for i, hz in enumerate(values)
    ]
