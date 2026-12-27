"""The shipped minimal pairs follow data-model.md MinimalPair (T078, FR-021, SC-009)."""

import json
from collections import Counter
from pathlib import Path

import pytest

from pronunciation_svc.practice.content import ContentError, MinimalPair, load_content

CONTENT = load_content()
CATEGORY = {
    "id": "th-sounds",
    "nameVi": "Âm th",
    "descriptionVi": "Đặt lưỡi giữa hai hàm răng.",
    "exampleSound": "/θ/",
    "tipVi": "Đặt đầu lưỡi giữa hai hàm răng rồi thổi hơi ra.",
    "mouthVi": "Lưỡi nhẹ giữa răng trên và răng dưới.",
    "illustration": "th-sounds.svg",
    "order": 1,
}
SENTENCE = {
    "id": "th-sounds-01",
    "category": "th-sounds",
    "text": "I think this is fine.",
    "words": [
        {"text": "I", "ipa": "aɪ", "focus": False},
        {"text": "think", "ipa": "θɪŋk", "focus": True},
        {"text": "this", "ipa": "ðɪs", "focus": True},
        {"text": "is", "ipa": "ɪz", "focus": False},
        {"text": "fine", "ipa": "faɪn", "focus": False},
    ],
    "focus": ["θ"],
}
PAIR = {
    "id": "th-sounds-pair-01",
    "category": "th-sounds",
    "a": {"text": "think", "ipa": "θɪŋk", "meaningVi": "nghĩ"},
    "b": {"text": "sink", "ipa": "sɪŋk", "meaningVi": "bồn rửa"},
}


def test_at_least_twenty_pairs_over_at_least_six_groups_are_shipped() -> None:
    assert len(CONTENT.pairs) >= 20
    assert len({p.category for p in CONTENT.pairs}) >= 6


def test_a_group_that_offers_pairs_has_at_least_three() -> None:
    counts = Counter(p.category for p in CONTENT.pairs)
    assert counts
    assert all(count >= 3 for count in counts.values()), counts


def test_every_pair_belongs_to_a_known_group_and_has_ids_numbered_from_one() -> None:
    known = {c.id for c in CONTENT.categories}
    ids = [p.id for p in CONTENT.pairs]
    assert len(ids) == len(set(ids))
    for category in {p.category for p in CONTENT.pairs}:
        assert category in known
        numbers = [int(p.id.rsplit("-", 1)[1]) for p in CONTENT.pairs_in(category)]
        assert numbers == list(range(1, len(numbers) + 1)), category


@pytest.mark.parametrize("pair", CONTENT.pairs, ids=lambda p: p.id)
def test_a_pair_has_two_different_words_with_ipa_and_a_vietnamese_meaning(pair) -> None:
    assert pair.a.text != pair.b.text
    assert pair.a.ipa != pair.b.ipa
    for word in (pair.a, pair.b):
        assert word.text == word.text.lower()
        assert word.ipa.strip()
        assert word.meaningVi.strip()


# The model voice and the scorer only see the spelling, so a word with two readings may be taken
# the other way: both had /laɪv/ for "live" /lɪv/.
TWO_READINGS = {"live", "read", "lead", "tear", "wind", "close", "use", "bow", "wound", "minute"}


def test_no_practised_word_has_a_spelling_with_two_readings() -> None:
    practised = {w.text for p in CONTENT.pairs for w in (p.a, p.b)}
    practised |= {w.text.lower() for s in CONTENT.sentences for w in s.words}
    assert not practised & TWO_READINGS


def test_word_stress_offers_no_pairs() -> None:
    assert CONTENT.pairs_in("word-stress") == ()


def test_the_pairs_are_ordered_by_group_then_id() -> None:
    keys = [(p.category, p.id) for p in CONTENT.pairs]
    assert keys == sorted(keys)


def _write(tmp_path: Path, pairs: list) -> Path:
    (tmp_path / "categories.json").write_text(json.dumps([CATEGORY]), "utf-8")
    (tmp_path / "sentences.json").write_text(json.dumps([SENTENCE]), "utf-8")
    (tmp_path / "words.json").write_text("[]", "utf-8")
    (tmp_path / "sounds.json").write_text("[]", "utf-8")
    (tmp_path / "pairs.json").write_text(json.dumps(pairs), "utf-8")
    return tmp_path


def test_the_file_is_read_from_the_pairs_json_next_to_the_other_files(tmp_path: Path) -> None:
    directory = _write(tmp_path, [PAIR])
    assert [p.id for p in load_content(directory).pairs] == ["th-sounds-pair-01"]


@pytest.mark.parametrize(
    ("change", "message"),
    [
        ({"b": PAIR["a"]}, "different"),
        ({"b": PAIR["b"] | {"text": "think"}}, "different"),
        ({"b": PAIR["b"] | {"ipa": "θɪŋk"}}, "different"),
        ({"id": "sh-vs-s-pair-01"}, "id must be"),
        ({"b": PAIR["b"] | {"text": "Sink"}}, "text"),
        ({"b": PAIR["b"] | {"meaningVi": ""}}, "meaningVi"),
        ({"extra": 1}, "extra"),
    ],
)
def test_a_bad_pair_stops_loading_with_the_file_and_the_problem(tmp_path, change, message) -> None:
    directory = _write(tmp_path, [PAIR | change])
    with pytest.raises(ContentError, match=r"pairs\.json: item 1") as error:
        load_content(directory)
    assert message in str(error.value)


def test_a_pair_of_an_unknown_group_is_refused(tmp_path) -> None:
    pair = PAIR | {"id": "nope-pair-01", "category": "nope"}
    with pytest.raises(ContentError, match="unknown category"):
        load_content(_write(tmp_path, [pair]))


def test_a_repeated_pair_id_is_refused(tmp_path) -> None:
    with pytest.raises(ContentError, match="duplicate id"):
        load_content(_write(tmp_path, [PAIR, PAIR]))


def test_the_shipped_file_is_a_plain_list_of_pairs() -> None:
    data = Path(__file__).parents[1] / "src/pronunciation_svc/practice/data/pairs.json"
    assert all(MinimalPair.model_validate(item) for item in json.loads(data.read_text("utf-8")))
