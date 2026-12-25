"""Engine choice: fake from the settings, the real one only when it is installed (T012)."""

import sys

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


def test_the_real_engine_is_reported_unavailable_when_it_is_not_installed(monkeypatch) -> None:
    # A module set to None in sys.modules cannot be imported: the engine extra is "not installed".
    monkeypatch.setitem(sys.modules, "openpronounce", None)
    monkeypatch.delitem(
        sys.modules, "pronunciation_svc.assessment.openpronounce_assessor", raising=False
    )
    settings = PronunciationSettings(RABBITMQ_URL=AMQP, ASSESSOR_ENGINE="openpronounce")
    with pytest.raises(EngineUnavailableError, match="engine extra"):
        create_assessor(settings)


def test_the_real_engine_is_built_when_it_is_installed() -> None:
    pytest.importorskip("openpronounce")
    from pronunciation_svc.assessment.openpronounce_assessor import OpenPronounceAssessor

    settings = PronunciationSettings(RABBITMQ_URL=AMQP, ASSESSOR_ENGINE="openpronounce")
    assert isinstance(create_assessor(settings), OpenPronounceAssessor)
