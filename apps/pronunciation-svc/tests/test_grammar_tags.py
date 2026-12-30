"""The tags of the grammar model, carried out without the model."""

import pytest

from pronunciation_svc.grammar.tags import KEEP, apply_tags, join_words, split_words

VERBS = {"go_VB_VBD": "went", "do_VB_VBZ": "does"}


def _apply(text: str, changes: dict[int, str]) -> str:
    """`changes`: the tag of each changed word, counted from 1; 0 stands before the sentence."""
    words = split_words(text)
    tags = [changes.get(index, KEEP) for index in range(len(words) + 1)]
    return join_words(apply_tags(words, tags, VERBS))


@pytest.mark.parametrize(
    "text",
    ["She don't like it, does she?", 'He said "hi"  at 10:30 (or 3.5).', "It’s part-time, I'm ok"],
)
def test_a_sentence_without_changes_keeps_its_words(text: str) -> None:
    assert _apply(text, {}).split() == text.replace("’", "'").split()


@pytest.mark.parametrize(
    ("text", "changes", "expected"),
    [
        ("Yesterday I go home.", {3: "$TRANSFORM_VERB_VB_VBD"}, "Yesterday I went home."),
        ("She don't like it.", {2: "$TRANSFORM_VERB_VB_VBZ"}, "She doesn't like it."),
        ("He is best student.", {2: "$APPEND_the"}, "He is the best student."),
        ("best is here", {0: "$APPEND_The"}, "The best is here"),
        ("I am agree, now.", {2: "$DELETE"}, "I agree, now."),
        ("I have two cat.", {4: "$TRANSFORM_AGREEMENT_PLURAL"}, "I have two cats."),
        ("However I like it", {1: "$APPEND_,"}, "However, I like it"),
        ("a part time job", {2: "$MERGE_HYPHEN"}, "a part-time job"),
        ("some times I go", {1: "$MERGE_SPACE"}, "sometimes I go"),
        ("I look it", {2: "$REPLACE_see"}, "I see it"),
    ],
)
def test_each_kind_of_tag(text: str, changes: dict[int, str], expected: str) -> None:
    assert _apply(text, changes) == expected
