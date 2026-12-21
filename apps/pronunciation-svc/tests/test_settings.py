"""pronunciation-svc settings: defaults, ranges and the production guard (spec FR-024, SC-010)."""

import json

import pytest

from pronunciation_svc.main import create_app
from pronunciation_svc.settings import PronunciationSettings
from py_common.settings import load_settings

SERVICE = "pronunciation-svc"


def _clear(monkeypatch) -> None:
    for key in PronunciationSettings.model_fields:
        monkeypatch.delenv(key, raising=False)
    monkeypatch.setenv("RABBITMQ_URL", "amqp://echo:pw@rabbitmq:5672")


def test_defaults_follow_the_contract(monkeypatch) -> None:
    _clear(monkeypatch)
    s = load_settings(PronunciationSettings, SERVICE)
    assert (s.PORT, s.ASSESSOR_ENGINE) == (8002, "openpronounce")
    assert (s.ASSESS_CONCURRENCY, s.ASSESS_QUEUE_MAX) == (1, 2)
    assert (s.ASSESS_TIMEOUT_SEC, s.ASSESS_MAX_SECONDS) == (20, 30)
    assert (s.RATING_YELLOW, s.RATING_RED) == (0.35, 0.60)
    assert (s.REFERENCE_VOICE, s.SPEECH_TIMEOUT_SEC) == ("af_heart", 10)
    assert str(s.SPEECH_SVC_URL) == "http://localhost:8001/"
    assert s.MODEL_CACHE_DIR == "/models"


def test_empty_values_use_the_defaults(monkeypatch) -> None:
    _clear(monkeypatch)
    monkeypatch.setenv("ASSESS_TIMEOUT_SEC", "")
    monkeypatch.setenv("REFERENCE_VOICE", "")
    s = load_settings(PronunciationSettings, SERVICE)
    assert (s.ASSESS_TIMEOUT_SEC, s.REFERENCE_VOICE) == (20, "af_heart")


def test_invalid_values_stop_the_service_naming_each_key(monkeypatch, capsys) -> None:
    _clear(monkeypatch)
    monkeypatch.setenv("ASSESS_CONCURRENCY", "0")
    monkeypatch.setenv("ASSESS_MAX_SECONDS", "900")
    monkeypatch.setenv("ASSESSOR_ENGINE", "magic")
    with pytest.raises(SystemExit) as exit_info:
        create_app()
    assert exit_info.value.code == 1
    line = json.loads(capsys.readouterr().err.strip().splitlines()[-1])
    assert {e["key"] for e in line["errors"]} == {
        "ASSESS_CONCURRENCY",
        "ASSESS_MAX_SECONDS",
        "ASSESSOR_ENGINE",
    }


def test_red_must_be_above_yellow(monkeypatch, capsys) -> None:
    _clear(monkeypatch)
    monkeypatch.setenv("RATING_YELLOW", "0.7")
    monkeypatch.setenv("RATING_RED", "0.5")
    with pytest.raises(SystemExit):
        load_settings(PronunciationSettings, SERVICE)
    line = json.loads(capsys.readouterr().err.strip().splitlines()[-1])
    assert [e["key"] for e in line["errors"]] == ["RATING_RED"]


def test_the_fake_engine_is_refused_in_production(monkeypatch, capsys) -> None:
    _clear(monkeypatch)
    monkeypatch.setenv("ASSESSOR_ENGINE", "fake")
    monkeypatch.setenv("NODE_ENV", "production")
    with pytest.raises(SystemExit):
        load_settings(PronunciationSettings, SERVICE)
    line = json.loads(capsys.readouterr().err.strip().splitlines()[-1])
    assert [e["key"] for e in line["errors"]] == ["ASSESSOR_ENGINE"]


@pytest.mark.parametrize("env", ["development", "test"])
def test_the_fake_engine_is_allowed_outside_production(monkeypatch, env) -> None:
    _clear(monkeypatch)
    monkeypatch.setenv("ASSESSOR_ENGINE", "fake")
    monkeypatch.setenv("NODE_ENV", env)
    assert load_settings(PronunciationSettings, SERVICE).ASSESSOR_ENGINE == "fake"


@pytest.mark.parametrize("voice", ["af_heart", "am_michael", "bf_emma", "bm_george"])
def test_reference_voice_accepts_every_contract_voice(monkeypatch, voice: str) -> None:
    _clear(monkeypatch)
    monkeypatch.setenv("REFERENCE_VOICE", voice)
    assert load_settings(PronunciationSettings, SERVICE).REFERENCE_VOICE == voice


def test_fake_wrong_words_are_split_and_lower_cased(monkeypatch) -> None:
    _clear(monkeypatch)
    monkeypatch.setenv("FAKE_WRONG_WORDS", " Think, path ,,")
    assert load_settings(PronunciationSettings, SERVICE).fake_wrong_words == {"think", "path"}
