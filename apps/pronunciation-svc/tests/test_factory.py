"""Engine choice: fake from the settings, the real one only when it is installed (T012)."""

import pytest

from pronunciation_svc.assessment.factory import EngineUnavailableError, create_assessor
from pronunciation_svc.assessment.fake_assessor import FakeAssessor
from pronunciation_svc.settings import PronunciationSettings

AMQP = "amqp://echo:pw@rabbitmq:5672"


def test_fake_gives_the_scripted_engine_with_the_wrong_words_of_the_settings(
    sentence, speech
) -> None:
    settings = PronunciationSettings(
        RABBITMQ_URL=AMQP, ASSESSOR_ENGINE="fake", FAKE_WRONG_WORDS="think"
    )
    engine = create_assessor(settings)
    assert isinstance(engine, FakeAssessor)
    words = engine.assess(speech, sentence).words
    assert [w.error_confidence > 0.5 for w in words][1] is True


def test_the_real_engine_is_reported_unavailable_until_it_is_installed() -> None:
    settings = PronunciationSettings(RABBITMQ_URL=AMQP, ASSESSOR_ENGINE="openpronounce")
    with pytest.raises(EngineUnavailableError, match="engine extra"):
        create_assessor(settings)
