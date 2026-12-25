"""Builders for hint-rule tests: a rated word and an attempt around it."""

from collections.abc import Callable

import pytest

from pronunciation_svc.assessment.model import PhoneResult, WordResult
from pronunciation_svc.hints.rule import AttemptView
from pronunciation_svc.practice.content import PracticeSentence, PracticeWord

# (expected, heard, status) per sound
Phone = tuple[str, str | None, str]
FILLER = ("one", "two", "three")


def _word(
    text: str, phones: list[Phone], *, rating: str = "wrong", score: int = 20, index: int = 0
) -> WordResult:
    return WordResult(
        index=index,
        text=text,
        rating=rating,  # type: ignore[arg-type]
        score=score,
        expected="".join(p[0] for p in phones),
        heard="".join(p[1] or "" for p in phones),
        phones=[PhoneResult(expected=e, heard=h, status=s) for e, h, s in phones],  # type: ignore[arg-type]
    )


def _good(text: str, index: int) -> WordResult:
    return _word(text, [("a", "a", "ok")], rating="good", score=95, index=index)


@pytest.fixture
def word() -> Callable[..., WordResult]:
    return _word


@pytest.fixture
def attempt() -> Callable[..., AttemptView]:
    """`attempt(word, ...)`: the given words first, then clean filler words after them."""

    def build(
        *words: WordResult, category: str = "final-consonants", prosody: int = 85
    ) -> AttemptView:
        placed = [w.model_copy(update={"index": i}) for i, w in enumerate(words)]
        fillers = [_good(text, len(placed) + i) for i, text in enumerate(FILLER)]
        everything = [*placed, *fillers]
        sentence = PracticeSentence(
            id=f"{category}-01",
            category=category,
            text=" ".join(w.text for w in everything) + ".",
            words=[PracticeWord(text=w.text, ipa="a", focus=False) for w in everything],
        )
        return AttemptView.of(sentence, everything, prosody)

    return build
