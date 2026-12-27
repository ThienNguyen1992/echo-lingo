"""A word said wrong is named as the word a listener might hear (phase 2)."""

import json
import re

import pytest

from pronunciation_svc.assessment.assessor import RawAssessment, RawPhone, RawWord
from pronunciation_svc.assessment.fake_assessor import FakeAssessor
from pronunciation_svc.assessment.misheard import find_misheard
from pronunciation_svc.assessment.model import PhoneResult, WordResult
from pronunciation_svc.practice.content import ContentError, load_content

CONTENT = load_content()
NAMES = {"ben", "kate", "lee", "scott"}


def _word(text: str, heard: list[str | None], *, index: int = 0, rating: str = "wrong"):
    expected = CONTENT.word(text).phones
    phones = [
        PhoneResult(expected=e, heard=h, status="ok" if e == h else "wrong" if h else "missing")
        for e, h in zip(expected, heard, strict=True)
    ]
    return WordResult(
        index=index, text=text, rating=rating, score=30, expected="", heard="", phones=phones
    )


@pytest.mark.parametrize(
    ("said", "heard", "heard_as"),
    [
        ("rice", ["ɹ", "aɪ", None], "rye"),
        ("think", ["s", "ɪ", "ŋ", "k"], "sink"),
        ("like", ["l", "aɪ", None], "lie"),
    ],
)
def test_the_word_it_now_sounds_like_is_named(said, heard, heard_as) -> None:
    (found,) = find_misheard([_word(said, heard)], CONTENT)
    assert (found.said, found.heardAs) == (said, heard_as)
    assert found.saidVi and found.heardAsVi


@pytest.mark.parametrize(
    "word",
    [
        _word("rice", ["ɹ", "aɪ", "s"]),  # nothing differs
        _word("rice", ["ɹ", "aɪ", None], rating="good"),
        _word("rice", [None, None, "s"]),  # not a word
    ],
)
def test_nothing_is_claimed_otherwise(word) -> None:
    assert find_misheard([word], CONTENT) == []


def test_at_most_three_with_the_clearly_wrong_ones_first() -> None:
    words = [
        _word("rice", ["ɹ", "aɪ", None], index=i, rating=rating)
        for i, rating in enumerate(["understandable", "wrong", "wrong", "wrong"])
    ]
    assert [m.wordIndex for m in find_misheard(words, CONTENT)] == [1, 2, 3]


def test_every_practice_word_but_a_name_is_known() -> None:
    practised = {w.text for s in CONTENT.sentences for w in s.words}
    practised |= {side.text for p in CONTENT.pairs for side in (p.a, p.b)}
    assert {w for w in practised if not CONTENT.word(w) and w.lower() not in NAMES} == set()
    assert len(CONTENT.words) >= 300


def test_the_listed_sounds_match_the_engine() -> None:
    g2p = pytest.importorskip("openpronounce.g2p")
    from openpronounce.phones import normalize_phones

    stale = [
        w.text
        for w in CONTENT.words
        if w.phones != normalize_phones(g2p.phones_by_word(w.text.lower())[1][0])
    ]
    assert stale == []


def test_a_sound_the_engine_never_writes_stops_the_start(tmp_path) -> None:
    for name in ("categories", "sentences", "pairs", "sounds"):
        (tmp_path / f"{name}.json").write_text("[]", "utf-8")
    bad = [{"text": "rye", "meaningVi": "x", "phones": ["r", "aɪ"]}]
    (tmp_path / "words.json").write_text(json.dumps(bad), "utf-8")
    with pytest.raises(ContentError, match=re.escape("words.json: item 1 phones")):
        load_content(tmp_path)


def test_a_scored_recording_carries_what_was_misheard(make_client, make_wav) -> None:
    def script(_samples, sentence) -> RawAssessment:
        phones = (RawPhone("ɹ", "ɹ", "ok"), RawPhone("aɪ", "aɪ", "ok"))
        word = RawWord("rice", 0.9, False, "ɹaɪs", "ɹaɪ", (*phones, RawPhone("s", None, "missing")))
        return RawAssessment(60, 60, 60, 60, (word,), (), True, (), ())

    with make_client(FakeAssessor(script)) as client:
        body = client.post(
            "/assess/custom",
            files={"audio": ("take.wav", make_wav(1.0), "audio/wav")},
            data={"text": "rice"},
            headers={"x-user-id": "6f1c7a52-2f0a-4d0c-9a39-3c5a1d2f7b10"},
        ).json()
    assert [(m["said"], m["heardAs"]) for m in body["misheard"]] == [("rice", "rye")]
