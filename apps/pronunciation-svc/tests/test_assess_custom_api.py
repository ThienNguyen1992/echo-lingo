"""POST /assess/custom on the fake engine (T049, feature 012, FR-023 to FR-025)."""

import tempfile

import pytest

from pronunciation_svc.assessment.assessor import RawAssessment, RawWord
from pronunciation_svc.assessment.fake_assessor import FakeAssessor

USER = "6f1c7a52-2f0a-4d0c-9a39-3c5a1d2f7b10"
TEXT = "Yesterday I went to the supermarket."
WORDS = ["Yesterday", "I", "went", "to", "the", "supermarket"]


def _post(client, wav, *, text=TEXT, user=USER, audio=True):
    headers = {"x-user-id": user} if user else {}
    files = {"audio": ("take.wav", wav, "audio/wav")} if audio else None
    return client.post("/assess/custom", files=files, data={"text": text}, headers=headers)


def _heard(missing: list[bool], reasons: tuple[str, ...] = ()):
    def script(_samples, sentence) -> RawAssessment:
        words = tuple(
            RawWord(w.text, 0.05, gone, w.ipa, "" if gone else w.ipa, ())
            for w, gone in zip(sentence.words, missing, strict=True)
        )
        return RawAssessment(88, 88, 88, 88, words, (), True, reasons, ())

    return script


def test_the_right_sentence_is_confirmed_and_scored_with_every_word(client, make_wav) -> None:
    res = _post(client, make_wav(1.5))
    assert res.status_code == 200
    body = res.json()
    assert body["matchesSentence"] is True
    assert body["quality"] == "ok"
    assert (body["overall"], body["accuracy"], body["fluency"], body["prosody"]) == (92, 92, 88, 85)
    assert [w["text"] for w in body["words"]] == WORDS
    assert body["sentenceId"] == "custom"
    assert body["pitch"]["reference"] is None  # no model line for a sentence of our own


def test_a_word_read_wrongly_is_marked_but_the_sentence_still_matches(
    make_client, make_wav
) -> None:
    with make_client(FakeAssessor(wrong_words=["supermarket"])) as client:
        body = _post(client, make_wav(1.0)).json()
    assert body["matchesSentence"] is True
    assert body["words"][-1]["rating"] == "wrong"


def test_a_different_sentence_is_not_a_match(make_client, make_wav) -> None:
    script = _heard([False] * 6, reasons=("mismatch",))
    with make_client(FakeAssessor(script)) as client:
        body = _post(client, make_wav(1.0)).json()
    assert body["matchesSentence"] is False


def test_too_few_words_heard_is_not_a_match(make_client, make_wav) -> None:
    with make_client(FakeAssessor(_heard([False, False, False, True, True, True]))) as client:
        body = _post(client, make_wav(1.0)).json()
    assert body["matchesSentence"] is False


def test_silence_is_unusable_never_a_match_and_carries_no_score(client, make_wav) -> None:
    body = _post(client, make_wav(1.0, level=0)).json()
    assert body["quality"] == "unusable"
    assert body["matchesSentence"] is False
    assert [body[k] for k in ("overall", "accuracy", "fluency", "prosody")] == [None] * 4


def test_an_empty_recording_is_audio_invalid(client) -> None:
    res = _post(client, b"")
    assert (res.status_code, res.json()["code"]) == (400, "AUDIO_INVALID")


def test_a_recording_over_the_length_cap_is_audio_invalid(make_client, make_wav) -> None:
    with make_client(ASSESS_MAX_SECONDS=1) as client:
        res = _post(client, make_wav(2.0))
    assert (res.status_code, res.json()["code"]) == (400, "AUDIO_INVALID")


@pytest.mark.parametrize("text", ["", "   ", "...", "a" * 201, "rất à"])
def test_a_text_that_is_empty_without_words_or_too_long_is_text_invalid(
    client, make_wav, text
) -> None:
    res = _post(client, make_wav(1.0), text=text)
    assert (res.status_code, res.json()["code"]) == (400, "TEXT_INVALID")


def test_a_text_of_exactly_200_characters_is_accepted(client, make_wav) -> None:
    text = ("word " * 40).strip()
    assert len(text) == 199
    assert _post(client, make_wav(1.0), text=text + "s").status_code == 200


def test_a_missing_text_is_text_invalid(client, make_wav) -> None:
    res = client.post(
        "/assess/custom",
        files={"audio": ("take.wav", make_wav(1.0), "audio/wav")},
        headers={"x-user-id": USER},
    )
    assert (res.status_code, res.json()["code"]) == (400, "TEXT_INVALID")


def test_without_the_user_header_it_is_401(client, make_wav) -> None:
    res = _post(client, make_wav(1.0), user="")
    assert (res.status_code, res.json()["code"]) == (401, "UNAUTHENTICATED")


def test_an_oversize_recording_is_413(make_client, make_wav) -> None:
    with make_client(AUDIO_MAX_BYTES=1000) as client:
        res = _post(client, make_wav(1.0))
    assert (res.status_code, res.json()["code"]) == (413, "AUDIO_TOO_LARGE")


def test_no_progress_event_is_published(make_client, make_wav, reporter) -> None:
    with make_client() as client:
        assert _post(client, make_wav(1.5)).status_code == 200
    assert reporter.reports == []


def test_nothing_about_the_attempt_is_logged_or_kept(
    make_client, make_wav, capsys, tmp_path, monkeypatch
) -> None:
    monkeypatch.setattr(tempfile, "tempdir", str(tmp_path))
    with make_client() as client:
        before = {p for p in tmp_path.rglob("*") if p.is_file()}
        res = _post(client, make_wav(1.5), text="My-secret-sentence about dentists.")
        assert res.status_code == 200
        after = {p for p in tmp_path.rglob("*") if p.is_file()}
    assert after - before == set(), "a recording was written"
    out = capsys.readouterr()
    logged = out.out + out.err
    assert "attempt scored" in logged  # counts and timings only
    for forbidden in ["secret", "dentists", "Secret", str(tmp_path)]:
        assert forbidden not in logged, f"{forbidden!r} reached the logs"


def test_the_practice_sentences_cannot_be_reached_through_it(client, make_wav) -> None:
    res = client.post(
        "/assess/custom",
        files={"audio": ("take.wav", make_wav(1.0), "audio/wav")},
        data={"text": TEXT, "sentenceId": "th-sounds-01"},
        headers={"x-user-id": USER},
    )
    assert res.json()["sentenceId"] == "custom"
