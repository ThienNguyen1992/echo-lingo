"""Content loader: what a malformed file does (T009, data-model.md PracticeSentence rules)."""

import json
from pathlib import Path

import pytest

from pronunciation_svc.practice.content import ContentError, load_content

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


def _sentence(**changes) -> dict:
    base = {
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
    return base | changes


def _write(tmp_path: Path, categories: list, sentences: list, pairs: list | None = None) -> Path:
    (tmp_path / "categories.json").write_text(json.dumps(categories), "utf-8")
    (tmp_path / "sentences.json").write_text(json.dumps(sentences), "utf-8")
    (tmp_path / "words.json").write_text("[]", "utf-8")
    (tmp_path / "sounds.json").write_text("[]", "utf-8")
    (tmp_path / "pairs.json").write_text(json.dumps(pairs or []), "utf-8")
    return tmp_path


def test_the_files_shipped_with_the_service_load() -> None:
    content = load_content()
    assert isinstance(content.categories, tuple)


def test_a_valid_content_is_found_by_id_and_group(tmp_path) -> None:
    content = load_content(_write(tmp_path, [CATEGORY], [_sentence()]))
    assert content.category("th-sounds").nameVi == "Âm th"
    assert content.sentence("th-sounds-01").text == "I think this is fine."
    assert [s.id for s in content.sentences_in("th-sounds")] == ["th-sounds-01"]
    assert content.sentence("nope") is None
    assert content.category("nope") is None
    assert content.sentences_in("nope") == ()


def test_categories_come_back_in_display_order(tmp_path) -> None:
    second = CATEGORY | {"id": "sh-vs-s", "order": 2}
    content = load_content(_write(tmp_path, [second, CATEGORY], []))
    assert [c.id for c in content.categories] == ["th-sounds", "sh-vs-s"]


def test_a_duplicate_sentence_id_stops_start_up(tmp_path) -> None:
    with pytest.raises(ContentError, match=r"sentences.json: duplicate id 'th-sounds-01'"):
        load_content(_write(tmp_path, [CATEGORY], [_sentence(), _sentence()]))


def test_a_duplicate_category_id_stops_start_up(tmp_path) -> None:
    other = CATEGORY | {"order": 2}
    with pytest.raises(ContentError, match="categories.json: duplicate id 'th-sounds'"):
        load_content(_write(tmp_path, [CATEGORY, other], []))


def test_a_sentence_of_an_unknown_category_stops_start_up(tmp_path) -> None:
    bad = _sentence(id="ghost-01", category="ghost")
    with pytest.raises(ContentError, match="unknown category 'ghost'"):
        load_content(_write(tmp_path, [CATEGORY], [bad]))


def test_words_that_do_not_match_the_text_stop_start_up(tmp_path) -> None:
    bad = _sentence(text="I think that is fine.")
    with pytest.raises(ContentError, match="do not match the text"):
        load_content(_write(tmp_path, [CATEGORY], [bad]))


def test_a_sentence_must_end_with_punctuation(tmp_path) -> None:
    bad = _sentence(text="I think this is fine")
    with pytest.raises(ContentError, match="must end with"):
        load_content(_write(tmp_path, [CATEGORY], [bad]))


def test_a_sentence_id_must_start_with_its_category(tmp_path) -> None:
    other = CATEGORY | {"id": "sh-vs-s", "order": 2}
    bad = _sentence(id="th-sounds-01", category="sh-vs-s")
    with pytest.raises(ContentError, match="id must start with the category id"):
        load_content(_write(tmp_path, [CATEGORY, other], [bad]))


def test_an_unknown_field_is_a_typo_and_stops_start_up(tmp_path) -> None:
    with pytest.raises(ContentError, match="categories.json: item 1"):
        load_content(_write(tmp_path, [CATEGORY | {"nameVN": "x"}], []))


def test_a_file_that_is_not_json_names_the_file(tmp_path) -> None:
    _write(tmp_path, [], [])
    (tmp_path / "sentences.json").write_text("{not json", "utf-8")
    with pytest.raises(ContentError, match=r"sentences.json: cannot be read"):
        load_content(tmp_path)


def test_a_file_that_is_not_a_list_is_refused(tmp_path) -> None:
    _write(tmp_path, [], [])
    (tmp_path / "categories.json").write_text("{}", "utf-8")
    with pytest.raises(ContentError, match="categories.json: must be a list"):
        load_content(tmp_path)
