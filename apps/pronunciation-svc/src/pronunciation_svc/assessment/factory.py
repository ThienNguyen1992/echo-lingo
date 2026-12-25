"""Chooses the scoring engine from `ASSESSOR_ENGINE` (Factory Method)."""

from pronunciation_svc.assessment.assessor import PronunciationAssessor
from pronunciation_svc.assessment.fake_assessor import FakeAssessor
from pronunciation_svc.settings import PronunciationSettings


class EngineUnavailableError(RuntimeError):
    """The chosen engine cannot be built here (not installed or not implemented yet)."""


# Factory Method pattern (https://refactoring.guru/design-patterns/factory-method):
# the engine is chosen by `ASSESSOR_ENGINE`, not by
# an `if` at each place that needs one.
def create_assessor(settings: PronunciationSettings) -> PronunciationAssessor:
    if settings.ASSESSOR_ENGINE == "fake":
        # The settings already refuse this; checked again so no other caller can slip past it.
        if settings.NODE_ENV == "production":
            raise EngineUnavailableError("the fake engine is not allowed when NODE_ENV=production")
        return FakeAssessor(wrong_words=settings.fake_wrong_words)
    try:
        # Imported here so the fake (tests, CI) never loads the model libraries.
        from pronunciation_svc.assessment.openpronounce_assessor import OpenPronounceAssessor
    except ImportError as error:
        raise EngineUnavailableError(
            "ASSESSOR_ENGINE=openpronounce needs the engine extra (feature 008 phase 3)"
        ) from error
    return OpenPronounceAssessor(settings)
