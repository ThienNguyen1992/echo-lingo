"""The result of one scoring, as the browser receives it (data-model.md AssessmentResult).

Nothing here is stored: the objects live for one request. Scores are null only when the recording
cannot be scored (`quality = unusable`); the service never invents a number (spec FR-024).
"""

# ruff: noqa: N815 - JSON field names come from the contract

from typing import Literal

from pydantic import BaseModel, Field, model_validator

Quality = Literal["ok", "warning", "unusable"]
Rating = Literal["good", "understandable", "wrong", "missing"]
PhoneStatus = Literal["ok", "wrong", "missing", "extra"]
MAX_PITCH_POINTS = 80


class PhoneResult(BaseModel):
    expected: str
    heard: str | None
    status: PhoneStatus


class WordResult(BaseModel):
    index: int = Field(ge=0)
    text: str
    rating: Rating
    score: int = Field(ge=0, le=100)
    expected: str
    heard: str
    phones: list[PhoneResult]


class Hint(BaseModel):
    group: str
    severity: int = Field(ge=1)
    wordIndexes: list[int]
    messageVi: str
    titleVi: str


class Misheard(BaseModel):
    """A word that, as it was said, a listener might take for another word."""

    wordIndex: int = Field(ge=0)
    said: str
    saidVi: str | None
    heardAs: str
    heardAsVi: str


class PitchPoint(BaseModel):
    t: float = Field(ge=0, le=1)
    hz: float | None = Field(ge=0)


class Pitch(BaseModel):
    learner: list[PitchPoint] = Field(max_length=MAX_PITCH_POINTS)
    reference: list[PitchPoint] | None = Field(max_length=MAX_PITCH_POINTS)


class Timings(BaseModel):
    decode: int = Field(ge=0)
    assess: int = Field(ge=0)
    reference: int = Field(ge=0)


class AssessmentResult(BaseModel):
    sentenceId: str
    quality: Quality
    reasons: list[str]
    overall: int | None = Field(ge=0, le=100)
    accuracy: int | None = Field(ge=0, le=100)
    fluency: int | None = Field(ge=0, le=100)
    prosody: int | None = Field(ge=0, le=100)
    words: list[WordResult]
    hints: list[Hint]
    misheard: list[Misheard] = Field(default_factory=list)
    pitch: Pitch
    durationSec: float = Field(ge=0)
    timingsMs: Timings

    @model_validator(mode="after")
    def _scores_only_when_usable(self) -> "AssessmentResult":
        scores = (self.overall, self.accuracy, self.fluency, self.prosody)
        if self.quality == "unusable" and any(s is not None for s in scores):
            raise ValueError("an unusable recording carries no score")
        if self.quality != "unusable" and any(s is None for s in scores):
            raise ValueError("a usable recording carries all four scores")
        return self


class AsSaidResult(BaseModel):
    """The heard text as the learner said it: endings that were not said are taken off."""

    text: str


class CustomAssessmentResult(AssessmentResult):
    """A scoring of the learner's own sentence (Say it again): it also says whether the words
    heard are the sentence asked for, so a score is only shown for the right sentence."""

    matchesSentence: bool
