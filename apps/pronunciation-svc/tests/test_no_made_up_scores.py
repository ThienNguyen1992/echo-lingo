"""A score always comes from the engine on the learner's recording (T079, FR-024, SC-010)."""

import re
from pathlib import Path

import numpy as np
import pytest

from pronunciation_svc.assessment.assessor import RawAssessment
from pronunciation_svc.assessment.factory import EngineUnavailableError, create_assessor
from pronunciation_svc.assessment.fake_assessor import FakeAssessor
from pronunciation_svc.settings import PronunciationSettings

AMQP = "amqp://echo:pw@rabbitmq:5672"
USER = "6f1c7a52-2f0a-4d0c-9a39-3c5a1d2f7b10"
SOURCE = Path(__file__).parents[1] / "src" / "pronunciation_svc"
NO_SCORE_KEYS = {"overall", "accuracy", "fluency", "prosody", "words", "hints", "pitch", "rating"}


def _post(client, wav):
    return client.post(
        "/assess",
        files={"audio": ("take.wav", wav, "audio/wav")},
        data={"sentenceId": "th-sounds-01"},
        headers={"x-user-id": USER},
    )


class _Crashing(FakeAssessor):
    def assess(self, samples: np.ndarray, sentence) -> RawAssessment:
        raise RuntimeError("the model fell over on this recording")


def test_the_factory_refuses_the_fake_engine_in_production() -> None:
    settings = PronunciationSettings.model_construct(
        RABBITMQ_URL=AMQP, ASSESSOR_ENGINE="fake", NODE_ENV="production", FAKE_WRONG_WORDS=""
    )
    with pytest.raises(EngineUnavailableError, match="production"):
        create_assessor(settings)


def test_the_fake_engine_is_still_built_outside_production() -> None:
    settings = PronunciationSettings(RABBITMQ_URL=AMQP, ASSESSOR_ENGINE="fake", NODE_ENV="test")
    assert isinstance(create_assessor(settings), FakeAssessor)


def test_the_settings_refuse_the_fake_engine_in_production() -> None:
    with pytest.raises(ValueError, match="production"):
        PronunciationSettings(RABBITMQ_URL=AMQP, ASSESSOR_ENGINE="fake", NODE_ENV="production")


def test_an_engine_that_is_not_ready_gives_503_and_nothing_a_client_could_take_for_a_score(
    make_client, make_wav
) -> None:
    not_ready = FakeAssessor(warm_up_error=RuntimeError("model files missing"))
    with make_client(not_ready) as client:
        res = _post(client, make_wav(1.0))
    assert (res.status_code, res.json()["code"]) == (503, "UPSTREAM_UNAVAILABLE")
    assert NO_SCORE_KEYS.isdisjoint(res.json())


def test_an_engine_that_fails_while_scoring_gives_503_with_no_score(
    make_client, make_wav, reporter, capsys
) -> None:
    from py_common import configure_logging

    configure_logging("pronunciation-svc", "info")
    with make_client(_Crashing()) as client:
        res = _post(client, make_wav(1.0))
    body = res.json()
    assert (res.status_code, body["code"]) == (503, "UPSTREAM_UNAVAILABLE")
    assert NO_SCORE_KEYS.isdisjoint(body)
    assert set(body) <= {"code", "message", "requestId", "details"}
    assert reporter.reports == []  # nothing reaches progress either
    logs = capsys.readouterr()
    assert "RuntimeError" in logs.out + logs.err
    assert "fell over" not in logs.out + logs.err  # the failure text may hold learner content


def test_a_reading_the_engine_cannot_match_has_no_score_colour_or_tip(
    make_client, make_wav
) -> None:
    from pronunciation_svc.assessment.fake_assessor import FakeAssessor as Fake

    def lost(samples, sentence) -> RawAssessment:
        base = Fake().assess(samples, sentence)
        return RawAssessment(
            overall=90.0,
            accuracy=90.0,
            fluency=90.0,
            prosody=90.0,
            words=base.words,
            issues=(),
            reliable=False,
            reasons=("mismatch",),
            f0=base.f0,
        )

    with make_client(Fake(script=lost)) as client:
        body = _post(client, make_wav(1.0)).json()
    assert body["quality"] == "unusable"
    assert (body["overall"], body["accuracy"], body["fluency"], body["prosody"]) == (None,) * 4
    assert body["words"] == [] and body["hints"] == []


def test_no_code_path_scores_from_recognised_text() -> None:
    """The service never asks speech-to-text for words to score: it only fetches model audio."""
    forbidden = re.compile(r"/stt|transcri|whisper|speech[-_ ]to[-_ ]text", re.IGNORECASE)
    # The only mention allowed is the engine option that switches word transcription OFF.
    switched_off = re.compile(r"transcription\W{1,3}False")
    hits = [
        f"{path.relative_to(SOURCE)}:{number}"
        for path in SOURCE.rglob("*.py")
        for number, line in enumerate(path.read_text("utf-8").splitlines(), start=1)
        if forbidden.search(line) and not switched_off.search(line)
    ]
    assert hits == []
