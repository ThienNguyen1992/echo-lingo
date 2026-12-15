"""What a hint rule sees and what it answers (Strategy: one class per sound problem).

A rule reads the rated words of one attempt (their sounds and spelling) and says which words show
its problem and what to tell the learner. It never touches the audio and never keeps anything.
Adding a rule means adding a class and one line in `registry.py` (constitution III).
"""

from abc import ABC, abstractmethod
from collections.abc import Iterator
from dataclasses import dataclass
from typing import Protocol

from pronunciation_svc.assessment.model import WordResult
from pronunciation_svc.practice.content import PracticeSentence


@dataclass(frozen=True)
class AttemptView:
    """The attempt as the rules read it; results that do not belong to the sentence are dropped."""

    sentence: PracticeSentence
    words: tuple[WordResult, ...]
    prosody: int

    @classmethod
    def of(cls, sentence: PracticeSentence, words: list[WordResult], prosody: int) -> "AttemptView":
        listed = sentence.words
        kept = tuple(
            word
            for word in words
            if 0 <= word.index < len(listed) and listed[word.index].text == word.text
        )
        return cls(sentence, kept, prosody)

    def heard_wrong(self) -> Iterator[WordResult]:
        """Words that were heard but not clean: a word never heard cannot be compared."""
        return (word for word in self.words if word.rating in ("wrong", "understandable"))


@dataclass(frozen=True)
class RuleMatch:
    """What a rule found: the words, a Vietnamese sentence naming the sounds, how bad it is."""

    word_indexes: tuple[int, ...]
    message_vi: str
    weight: int


# Strategy pattern (https://refactoring.guru/design-patterns/strategy):
# each sound problem is one rule behind this interface; the
# `HintEngine` runs them all and a new rule is one class and one registry line.
class HintRule(Protocol):
    group: str

    def match(self, attempt: AttemptView) -> RuleMatch | None: ...


class WordScanRule(ABC):
    """A rule that looks at each heard word on its own and describes the problem in it."""

    group: str

    @abstractmethod
    def check(self, word: WordResult) -> str | None:
        """A Vietnamese phrase when this word shows the problem, else None."""

    def match(self, attempt: AttemptView) -> RuleMatch | None:
        found = [(word, phrase) for word in attempt.heard_wrong() if (phrase := self.check(word))]
        if not found:
            return None
        return RuleMatch(
            word_indexes=tuple(word.index for word, _ in found),
            message_vi=" ".join(phrase for _, phrase in found),
            weight=max(1, sum(100 - word.score for word, _ in found)),
        )
