"""The content that ships is complete enough to practise with (T060, spec SC-004)."""

from collections import Counter
from pathlib import Path

import pytest

from pronunciation_svc.practice.content import load_content

CONTENT = load_content()
DRAWINGS = Path(__file__).parents[2] / "web" / "src" / "assets" / "pronunciation"


def test_at_least_eight_groups_are_shipped() -> None:
    assert len(CONTENT.categories) >= 8


def test_every_group_has_between_five_and_eight_sentences() -> None:
    counts = Counter(s.category for s in CONTENT.sentences)
    for category in CONTENT.categories:
        assert 5 <= counts[category.id] <= 8, f"{category.id} has {counts[category.id]} sentences"


def test_ids_are_unique_and_numbered_from_one_inside_each_group() -> None:
    ids = [s.id for s in CONTENT.sentences]
    assert len(ids) == len(set(ids))
    for category in CONTENT.categories:
        numbers = [
            int(s.id.rsplit("-", 1)[1]) for s in CONTENT.sentences if s.category == category.id
        ]
        assert numbers == list(range(1, len(numbers) + 1)), category.id


@pytest.mark.parametrize("sentence", CONTENT.sentences, ids=lambda s: s.id)
def test_a_sentence_is_short_and_every_word_has_its_sounds(sentence) -> None:
    assert 3 <= len(sentence.words) <= 12
    assert all(word.ipa.strip() for word in sentence.words)
    assert any(word.focus for word in sentence.words) or sentence.category == "word-stress"


@pytest.mark.parametrize("category", CONTENT.categories, ids=lambda c: c.id)
def test_a_group_has_its_tip_its_mouth_text_and_its_drawing(category) -> None:
    assert category.tipVi.strip() and category.mouthVi.strip()
    assert (DRAWINGS / category.illustration).is_file(), category.illustration
