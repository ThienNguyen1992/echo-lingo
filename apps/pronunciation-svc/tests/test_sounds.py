"""The shipped sound chart is complete and has enough to practise each sound with (phase 3)."""

import json
from collections import Counter

import pytest

from pronunciation_svc.practice.content import DATA_DIR, PHONES, ContentError, load_content

CONTENT = load_content()


def test_every_sound_the_engine_writes_has_one_tile() -> None:
    assert len(CONTENT.sounds) == 45
    assert {s.symbol for s in CONTENT.sounds} == PHONES
    assert Counter(s.kind for s in CONTENT.sounds) == {"consonant": 24, "vowel": 15, "combined": 6}


def test_every_sound_is_in_at_least_three_sentences() -> None:
    counts = Counter(p for s in CONTENT.sentences for p in set(s.phones))
    assert {p: counts[p] for p in PHONES if counts[p] < 3} == {}


def test_the_listed_sentence_sounds_match_the_engine() -> None:
    g2p = pytest.importorskip("openpronounce.g2p")
    from openpronounce.phones import normalize_phones

    stale = [
        s.id
        for s in CONTENT.sentences
        if s.phones
        != [p for group in g2p.phones_by_word(s.text)[1] for p in normalize_phones(group)]
    ]
    assert stale == []


def test_an_example_without_its_sound_stops_the_start(tmp_path) -> None:
    for name in ("categories", "sentences", "pairs"):
        (tmp_path / f"{name}.json").write_text("[]", "utf-8")
    words = json.loads((DATA_DIR / "words.json").read_text("utf-8"))
    (tmp_path / "words.json").write_text(json.dumps(words), "utf-8")
    bad = json.loads((DATA_DIR / "sounds.json").read_text("utf-8"))[0]
    bad |= {"groupId": None, "examples": ["pen", "cap", "see"]}
    (tmp_path / "sounds.json").write_text(json.dumps([bad]), "utf-8")
    with pytest.raises(ContentError, match="example 'see' does not have that sound"):
        load_content(tmp_path)
