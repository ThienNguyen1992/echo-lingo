"""A learner's attempt leaves nothing behind (T024, spec FR-017, SC-005)."""

import json
import tempfile
from pathlib import Path

from pronunciation_svc.assessment.fake_assessor import FakeAssessor

USER = "6f1c7a52-2f0a-4d0c-9a39-3c5a1d2f7b10"
SENTENCE_WORDS = ["think", "this", "right"]
SOUNDS = ["θɪŋk", "ðɪs", "pæθ"]


def _files(root: Path) -> set[Path]:
    return {p for p in root.rglob("*") if p.is_file()}


def test_a_full_attempt_writes_no_file_and_logs_nothing_about_the_speech(
    make_client, make_wav, capsys, tmp_path, monkeypatch
) -> None:
    # A private temp directory: anything the service writes with `tempfile` lands here.
    monkeypatch.setattr(tempfile, "tempdir", str(tmp_path))
    temp = tmp_path
    with make_client(FakeAssessor(wrong_words=["think"])) as client:
        before = _files(temp)
        res = client.post(
            "/assess",
            files={"audio": ("my-private-take.wav", make_wav(1.0), "audio/wav")},
            data={"sentenceId": "th-sounds-01"},
            headers={"x-user-id": USER},
        )
        assert res.status_code == 200
        client.post(  # a rejected recording must not leave anything either
            "/assess",
            files={"audio": ("empty.wav", b"", "audio/wav")},
            data={"sentenceId": "th-sounds-01"},
            headers={"x-user-id": USER},
        )
        after = _files(temp)
    assert after - before == set(), "an attempt wrote a file"

    out = capsys.readouterr()
    logged = out.out + out.err
    assert "attempt scored" in logged  # something is logged, but only counts and timings
    for forbidden in [*SENTENCE_WORDS, *SOUNDS, "my-private-take", "I think this", str(temp)]:
        assert forbidden not in logged, f"{forbidden!r} reached the logs"
    for line in logged.splitlines():
        if line.startswith("{") and "attempt scored" in line:
            fields = set(json.loads(line))
            assert not fields & {"text", "words", "heard", "audio", "filename", "samples"}
