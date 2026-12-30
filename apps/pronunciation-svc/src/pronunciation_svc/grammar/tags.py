"""Carries out the tags GECToR gives the words of a sentence ("$DELETE", "$APPEND_the").

No model in here. The spaces of the text stay as they are, so that only a real change differs.
"""

import re
from collections.abc import Mapping, Sequence
from typing import NamedTuple

KEEP = "$KEEP"
_GLUE = "\0"  # stands between two words that have no space between them
_ATTACHED = re.compile(r"n't|'\w+|[.,!?;:)…]")


class Word(NamedTuple):
    text: str
    spaced: bool  # a space comes before it


def split_words(text: str) -> list[Word]:
    """The words as the model learned them: "don't," is "do", "n't" and ","."""
    marked = re.sub(r"(\w)n['’]t\b", rf"\1{_GLUE}n't", text.replace(_GLUE, ""))
    marked = re.sub(r"(\w)['’](s|re|ve|ll|d|m)\b", rf"\1{_GLUE}'\2", marked)
    marked = re.sub(r'([.,!?;:()"“”…&])', rf"{_GLUE}\1{_GLUE}", marked)
    marked = re.sub(rf"(\d){_GLUE}([.,:]){_GLUE}(\d)", r"\1\2\3", marked)  # 3.5, 10:30
    parts = re.split(rf"([\s{_GLUE}]+)", f" {marked}")
    pairs = zip(parts[1::2], parts[2::2], strict=True)
    return [Word(text, gap.strip(_GLUE) != "") for gap, text in pairs if text]


def join_words(words: Sequence[Word]) -> str:
    return "".join((" " if word.spaced else "") + word.text for word in words).strip()


def _new(text: str) -> Word:
    return Word(text, _ATTACHED.fullmatch(text) is None)


def _changed_case(word: str, how: str) -> str:
    match how:
        case "LOWER":
            return word.lower()
        case "UPPER":
            return word.upper()
        case "CAPITAL":
            return word.capitalize()
        case "CAPITAL_1":
            return word[:1] + word[1:].capitalize()
        case "UPPER_-1":
            return word[:-1].upper() + word[-1:]
    return word


def _transformed(word: str, how: str, verb_forms: Mapping[str, str]) -> str:
    if how.startswith("CASE_"):
        return _changed_case(word, how.removeprefix("CASE_"))
    if how.startswith("VERB_"):
        return verb_forms.get(f"{word}_{how.removeprefix('VERB_')}", word)
    if how == "SPLIT_HYPHEN":
        return word.replace("-", " ")
    if how == "AGREEMENT_PLURAL":
        return f"{word}s"
    if how == "AGREEMENT_SINGULAR":
        return word[:-1]
    return word


def apply_tags(
    words: Sequence[Word], tags: Sequence[str], verb_forms: Mapping[str, str]
) -> list[Word]:
    """`tags` has one more entry than `words`: the first can only add words before the sentence."""
    result: list[Word] = []
    glue_next = False
    for word, tag in zip([None, *words], tags, strict=True):
        if word and glue_next:
            word = word._replace(spaced=False)
        glue_next = False
        kind, _, value = tag.partition("_")
        if word and kind == "$REPLACE":
            word = word._replace(text=value)
        elif word and kind == "$TRANSFORM":
            word = word._replace(text=_transformed(word.text, value, verb_forms))
        if word and kind != "$DELETE":
            result.append(word)
        if kind == "$APPEND":
            result.append(_new(value))
        elif word and kind == "$MERGE":
            glue_next = True
            if value == "HYPHEN":
                result.append(Word("-", False))
    return result
