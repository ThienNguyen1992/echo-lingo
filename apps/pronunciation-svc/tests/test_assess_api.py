"""POST /assess on the fake engine (T023, contracts/pronunciation-api.md)."""

import numpy as np
import pytest

from pronunciation_svc.assessment.fake_assessor import FakeAssessor
from pronunciation_svc.assessment.model import PhoneResult, WordResult
from pronunciation_svc.assessment.service import heard_sounds
from pronunciation_svc.practice.content import PHONES

USER = "6f1c7a52-2f0a-4d0c-9a39-3c5a1d2f7b10"
SENTENCE = "th-sounds-01"
WORDS = ["I", "think", "this", "is", "the", "right", "path"]


def _post(client, wav, *, sentence=SENTENCE, user=USER, name="take.wav"):
    headers = {"x-user-id": user} if user else {}
    return client.post(
        "/assess",
        files={"audio": (name, wav, "audio/wav")},
        data={"sentenceId": sentence},
        headers=headers,
    )


def test_a_clean_reading_returns_scores_and_every_word_in_order(client, make_wav) -> None:
    res = _post(client, make_wav(1.5))
    assert res.status_code == 200
    body = res.json()
    assert body["sentenceId"] == SENTENCE
    assert body["quality"] == "ok"
    assert (body["overall"], body["accuracy"], body["fluency"], body["prosody"]) == (92, 92, 88, 85)
    assert [w["text"] for w in body["words"]] == WORDS
    assert [w["index"] for w in body["words"]] == list(range(7))
    assert {w["rating"] for w in body["words"]} == {"good"}
    assert body["durationSec"] == pytest.approx(1.5, abs=0.01)
    assert body["hints"] == []


def test_a_word_read_wrongly_is_marked_with_the_sounds_heard(make_client, make_wav) -> None:
    with make_client(FakeAssessor(wrong_words=["think"])) as client:
        body = _post(client, make_wav(1.0)).json()
    think = body["words"][1]
    assert (think["rating"], think["score"]) == ("wrong", 10)
    assert (think["expected"], think["heard"][0]) == ("θɪŋk", "t")
    assert think["phones"][0] == {"expected": "θ", "heard": "t", "status": "wrong"}
    assert body["overall"] == 74


def test_silence_is_unusable_and_carries_no_score(client, make_wav) -> None:
    body = _post(client, make_wav(1.0, level=0)).json()
    assert body["quality"] == "unusable"
    assert body["reasons"][0] == "silent"
    assert [body[k] for k in ("overall", "accuracy", "fluency", "prosody")] == [None] * 4
    assert body["words"] == []


def test_a_poor_recording_is_scored_with_a_warning(make_client, make_wav) -> None:
    from pronunciation_svc.assessment.assessor import RawAssessment

    noisy = RawAssessment(70, 70, 70, 70, (), ("noisy",), False, (), ())
    with make_client(FakeAssessor(noisy)) as client:
        body = _post(client, make_wav(1.0)).json()
    assert (body["quality"], body["reasons"], body["overall"]) == ("warning", ["noisy"], 70)


def test_an_unknown_sentence_is_404(client, make_wav) -> None:
    res = _post(client, make_wav(1.0), sentence="th-sounds-99")
    assert (res.status_code, res.json()["code"]) == (404, "SENTENCE_NOT_FOUND")


def test_a_missing_part_is_422(client, make_wav) -> None:
    res = client.post("/assess", data={"sentenceId": SENTENCE}, headers={"x-user-id": USER})
    assert (res.status_code, res.json()["code"]) == (422, "VALIDATION_FAILED")
    res = client.post(
        "/assess",
        files={"audio": ("a.wav", make_wav(1.0), "audio/wav")},
        headers={"x-user-id": USER},
    )
    assert res.status_code == 422


def test_a_request_without_the_gateway_user_is_401(client, make_wav) -> None:
    res = _post(client, make_wav(1.0), user=None)
    assert (res.status_code, res.json()["code"]) == (401, "UNAUTHENTICATED")


def test_an_empty_recording_is_400(client) -> None:
    res = _post(client, b"")
    assert (res.status_code, res.json()["code"]) == (400, "AUDIO_INVALID")


def test_audio_that_cannot_be_decoded_is_400(client) -> None:
    res = _post(client, b"RIFF" + b"\x00" * 40)
    assert (res.status_code, res.json()["code"]) in {
        (400, "AUDIO_INVALID"),
        (503, "UPSTREAM_UNAVAILABLE"),
    }


def test_a_recording_longer_than_the_limit_is_400(make_client, make_wav) -> None:
    with make_client(ASSESS_MAX_SECONDS=2) as client:
        res = _post(client, make_wav(3.0))
    assert (res.status_code, res.json()["code"]) == (400, "AUDIO_INVALID")
    assert "2 seconds" in res.json()["message"]


def test_a_recording_over_the_size_cap_is_413(make_client, make_wav) -> None:
    data = make_wav(2.0)
    with make_client(AUDIO_MAX_BYTES=len(data) - 1) as client:
        res = _post(client, data)
    assert (res.status_code, res.json()["code"]) == (413, "AUDIO_TOO_LARGE")


def test_a_busy_engine_is_503_with_retry_after(make_client, make_wav) -> None:
    import concurrent.futures

    slow = FakeAssessor(delay_sec=0.4)
    with make_client(slow, ASSESS_CONCURRENCY=1, ASSESS_QUEUE_MAX=0) as client:
        with concurrent.futures.ThreadPoolExecutor(2) as pool:
            first = pool.submit(_post, client, make_wav(1.0))
            second = pool.submit(_post, client, make_wav(1.0))
            answers = sorted([first.result(), second.result()], key=lambda r: r.status_code)
    assert [r.status_code for r in answers] == [200, 503]
    busy = answers[1]
    assert (busy.json()["code"], busy.headers["retry-after"]) == ("ASSESS_BUSY", "3")


def test_a_slow_scoring_is_504(make_client, make_wav) -> None:
    with make_client(FakeAssessor(delay_sec=1.2), ASSESS_TIMEOUT_SEC=1) as client:
        res = _post(client, make_wav(1.0))
    assert (res.status_code, res.json()["code"]) == (504, "UPSTREAM_TIMEOUT")


def test_while_the_engine_loads_there_is_no_score_at_all(make_client, make_wav) -> None:
    failing = FakeAssessor(warm_up_error=RuntimeError("model files missing"))
    with make_client(failing) as client:
        res = _post(client, make_wav(1.0))
    assert (res.status_code, res.json()["code"]) == (503, "UPSTREAM_UNAVAILABLE")
    assert set(res.json()) <= {"code", "message", "requestId", "details"}


def test_only_an_ok_attempt_is_reported_to_progress(client, reporter, make_wav) -> None:
    _post(client, make_wav(1.0, level=0))  # silence: unusable
    assert reporter.reports == []
    _post(client, make_wav(1.0))
    [(user, category, scores)] = reporter.reports
    assert (user, category) == (USER, "th-sounds")
    assert (scores.overall, scores.accuracy, scores.fluency, scores.prosody) == (92, 92, 88, 85)


def test_the_samples_reach_the_engine_as_16k_mono_floats(make_client, make_wav) -> None:
    seen: list[np.ndarray] = []

    def spy(samples, sentence):
        seen.append(samples)
        return FakeAssessor().assess(samples, sentence)

    with make_client(FakeAssessor(spy)) as client:
        _post(client, make_wav(1.0))
    assert seen[0].dtype == np.float32 and seen[0].size == 16_000


def test_think_heard_as_tink_gets_the_th_tip_for_that_word(make_client, make_wav) -> None:
    with make_client(FakeAssessor(wrong_words=["think"])) as client:
        body = _post(client, make_wav(1.0)).json()
    assert [(h["group"], h["wordIndexes"]) for h in body["hints"]] == [("th-sounds", [1])]
    hint = body["hints"][0]
    assert (hint["severity"], hint["titleVi"]) == (1, "Âm th")
    assert "/θ/ nghe như /t/" in hint["messageVi"]


def test_a_dropped_final_sound_gets_the_final_consonant_tip(make_client, make_wav) -> None:
    with make_client(FakeAssessor(wrong_words=["red"])) as client:
        body = _post(client, make_wav(1.0), sentence="final-consonants-01").json()
    red = body["words"][2]
    assert (red["text"], red["rating"]) == ("red", "wrong")
    assert [(h["group"], h["wordIndexes"]) for h in body["hints"]] == [("final-consonants", [2])]
    assert "/d/" in body["hints"][0]["messageVi"]


def test_both_problems_come_most_serious_first_with_one_hint_per_group(
    make_client, make_wav
) -> None:
    with make_client(FakeAssessor(wrong_words=["the", "red"])) as client:
        body = _post(client, make_wav(1.0), sentence="final-consonants-01").json()
    hints = body["hints"]
    assert [h["severity"] for h in hints] == [1, 2]
    assert sorted(h["group"] for h in hints) == ["final-consonants", "th-sounds"]
    assert len({h["group"] for h in hints}) == len(hints)


def test_an_unusable_recording_has_no_hints(client, make_wav) -> None:
    assert _post(client, make_wav(1.0, level=0)).json()["hints"] == []


def test_the_result_carries_the_learner_and_the_model_pitch(client, make_wav) -> None:
    body = _post(client, make_wav(1.5)).json()
    learner, model = body["pitch"]["learner"], body["pitch"]["reference"]
    assert 0 < len(learner) <= 80 and 0 < len(model) <= 80
    assert learner[0]["t"] == 0 and learner[-1]["t"] == 1
    assert all(0 <= p["t"] <= 1 for p in learner + model)
    assert body["timingsMs"]["reference"] >= 0


def test_the_model_line_is_measured_once_for_many_attempts(
    make_client, reference_audio, make_wav
) -> None:
    with make_client() as client:
        for _ in range(3):
            _post(client, make_wav(1.0))
    assert len(reference_audio.requests) == 1
    assert reference_audio.requests[0] == ("I think this is the right path.", "normal")


def test_when_the_model_voice_fails_the_rest_of_the_result_is_intact(make_client, make_wav) -> None:
    from pronunciation_svc.reference.fake import FakeReferenceAudio

    with make_client(reference=FakeReferenceAudio(fail_with=RuntimeError("down"))) as client:
        res = _post(client, make_wav(1.0))
    body = res.json()
    assert res.status_code == 200 and body["quality"] == "ok" and body["overall"] == 92
    assert body["pitch"]["reference"] is None
    assert len(body["pitch"]["learner"]) > 0


def test_an_unusable_recording_has_no_pitch_and_asks_nothing_of_the_model(
    make_client, reference_audio, make_wav
) -> None:
    with make_client() as client:
        body = _post(client, make_wav(1.0, level=0)).json()
    assert body["pitch"] == {"learner": [], "reference": None}
    assert reference_audio.requests == []


def test_the_sounds_of_a_practice_sentence_go_to_progress(client, reporter, make_wav) -> None:
    res = client.post(
        "/assess",
        files={"audio": ("take.wav", make_wav(1.0), "audio/wav")},
        data={"sentenceId": "th-sounds-01"},
        headers={"x-user-id": "6f1c7a52-2f0a-4d0c-9a39-3c5a1d2f7b10"},
    )
    words = res.json()["words"]
    [sounds] = reporter.sounds
    # The fake engine spells some sounds its own way ("r"); only the engine's symbols are sent.
    said = [p for w in words if w["rating"] != "missing" for p in w["phones"]]
    assert len(sounds) == len([p for p in said if p["expected"] in PHONES])
    assert sounds and all(expected for expected, _ in sounds)


def test_a_sentence_of_the_learners_own_reports_no_sounds(client, reporter, make_wav) -> None:
    client.post(
        "/assess/custom",
        files={"audio": ("take.wav", make_wav(1.0), "audio/wav")},
        data={"text": "I think so."},
        headers={"x-user-id": "6f1c7a52-2f0a-4d0c-9a39-3c5a1d2f7b10"},
    )
    assert reporter.sounds == []


def test_a_left_out_sound_is_empty_and_an_unsaid_word_is_not_counted() -> None:
    def word(rating: str, *heard: str | None) -> WordResult:
        phones = [PhoneResult(expected="s", heard=h, status="ok") for h in heard]
        return WordResult(
            index=0, text="bus", rating=rating, score=50, expected="", heard="", phones=phones
        )

    words = [word("wrong", None, "s", "abcde"), word("missing", None)]
    assert heard_sounds(words) == (("s", ""), ("s", "s"), ("s", "?"))
