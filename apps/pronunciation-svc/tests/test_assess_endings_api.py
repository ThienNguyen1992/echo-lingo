"""POST /assess/endings on the fake engine: the transcript as the learner said it."""

from pronunciation_svc.assessment.fake_assessor import FakeAssessor

USER = "6f1c7a52-2f0a-4d0c-9a39-3c5a1d2f7b10"
TEXT = "Last night I watched a film."


def _post(client, wav, *, text=TEXT, user=USER):
    return client.post(
        "/assess/endings",
        files={"audio": ("take.wav", wav, "audio/wav")},
        data={"text": text},
        headers={"x-user-id": user} if user else {},
    )


def test_the_answer_is_the_text_as_said(make_client, make_wav) -> None:
    with make_client(FakeAssessor(said="Last night I watch a film.")) as client:
        res = _post(client, make_wav(1.0))
    assert (res.status_code, res.json()) == (200, {"text": "Last night I watch a film."})


def test_a_text_said_in_full_comes_back_unchanged(client, make_wav) -> None:
    assert _post(client, make_wav(1.0)).json() == {"text": TEXT}


def test_a_bad_request_is_refused(client, make_wav) -> None:
    assert _post(client, make_wav(1.0), user=None).status_code == 401
    assert _post(client, b"").json()["code"] == "AUDIO_INVALID"
    assert _post(client, b"not audio").json()["code"] == "AUDIO_INVALID"
    assert _post(client, make_wav(1.0), text="à").json()["code"] == "TEXT_INVALID"


def test_neither_the_text_nor_the_change_is_logged(make_client, make_wav, capsys) -> None:
    with make_client(FakeAssessor(said="Last night I watch a film.")) as client:
        _post(client, make_wav(1.0))
    logged = capsys.readouterr()
    assert "watch" not in logged.out + logged.err
