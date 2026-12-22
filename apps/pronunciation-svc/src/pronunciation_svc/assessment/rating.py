"""From the engine's numbers to what the learner sees (research R5, spec FR-007, FR-015, FR-025).

Pure functions, so the thresholds are easy to test and to tune on the acceptance recordings.
Intelligibility comes before accent: a word is `wrong` only when the engine is clearly sure it was
mispronounced (error confidence at or above `red`); anything below that is yellow at worst.
"""

from dataclasses import dataclass

from pronunciation_svc.assessment.assessor import RawAssessment, RawPhone, RawWord
from pronunciation_svc.assessment.model import PhoneResult, Quality, Rating, WordResult

UNUSABLE_ISSUES = frozenset({"silent", "too_short"})
WARNING_ISSUES = frozenset({"too_quiet", "noisy", "clipped"})
MISSING_SHARE_UNUSABLE = 0.5  # this many words missing means the wrong sentence was read


@dataclass(frozen=True)
class Scores:
    overall: int
    accuracy: int
    fluency: int
    prosody: int


@dataclass(frozen=True)
class QualityVerdict:
    quality: Quality
    reasons: tuple[str, ...]


def _clamp(value: float) -> int:
    return max(0, min(100, round(value)))


def word_score(word: RawWord) -> int:
    return 0 if word.missing else _clamp((1 - word.error_confidence) * 100)


def rate_word(word: RawWord, *, yellow: float, red: float) -> Rating:
    if word.missing:
        return "missing"
    if word.error_confidence >= red:
        return "wrong"
    if word.error_confidence >= yellow:
        return "understandable"
    return "good"


def _phone(phone: RawPhone) -> PhoneResult:
    return PhoneResult(expected=phone.expected, heard=phone.heard, status=phone.status)


def to_word_results(raw: RawAssessment, *, yellow: float, red: float) -> list[WordResult]:
    return [
        WordResult(
            index=index,
            text=word.text,
            rating=rate_word(word, yellow=yellow, red=red),
            score=word_score(word),
            expected=word.expected,
            heard=word.heard,
            phones=[_phone(p) for p in word.phones],
        )
        for index, word in enumerate(raw.words)
    ]


def sentence_scores(raw: RawAssessment) -> Scores:
    return Scores(
        overall=_clamp(raw.overall),
        accuracy=_clamp(raw.accuracy),
        fluency=_clamp(raw.fluency),
        prosody=_clamp(raw.prosody),
    )


def assess_quality(raw: RawAssessment) -> QualityVerdict:
    reasons = list(dict.fromkeys([*raw.issues, *raw.reasons]))
    missing = sum(1 for word in raw.words if word.missing)
    if (
        raw.words
        and missing / len(raw.words) >= MISSING_SHARE_UNUSABLE
        and "mismatch" not in reasons
    ):
        reasons.append("mismatch")
    if any(r in UNUSABLE_ISSUES or r == "mismatch" for r in reasons):
        return QualityVerdict("unusable", tuple(reasons))
    if not raw.reliable and not any(r in WARNING_ISSUES for r in reasons):
        reasons.append("unreliable")
    if not raw.reliable or any(r in WARNING_ISSUES for r in reasons):
        return QualityVerdict("warning", tuple(reasons))
    return QualityVerdict("ok", tuple(reasons))


MATCH_SHARE = 0.8  # at least this share of the words asked for must have been heard
# The engine can "hear" most words in another sentence, but then scores it under 18; the right one,
# even with every final sound dropped, gets 47 or more (ADR-0014, synthetic voices).
MATCH_MIN_OVERALL = 30


def matches_sentence(raw: RawAssessment) -> bool:
    """Whether the learner said the sentence asked for (research R7).

    True when the engine did not report a `mismatch`, at least 80 % of the words were heard and the
    overall score is not that of another sentence.
    Contractions and punctuation do not matter: the words were compared after the same
    normalisation as the practice sentences (`custom_sentence`).
    """
    if "mismatch" in raw.reasons or not raw.words or raw.overall < MATCH_MIN_OVERALL:
        return False
    heard = sum(1 for word in raw.words if not word.missing)
    return heard / len(raw.words) >= MATCH_SHARE
