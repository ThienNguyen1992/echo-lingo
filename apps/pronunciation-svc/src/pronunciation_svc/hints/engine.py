"""Runs the rules over one attempt and answers the hints the learner sees (Strategy context).

At most one hint per group (rules of the same group are merged), most serious first, and only for
groups the content knows (the tip card needs the group's name). An attempt with no problem has none.
"""

from collections.abc import Mapping, Sequence
from dataclasses import dataclass

from pronunciation_svc.assessment.model import Hint
from pronunciation_svc.hints.rule import AttemptView, HintRule, RuleMatch


@dataclass
class _Merged:
    indexes: set[int]
    messages: list[str]
    weight: int


class HintEngine:
    def __init__(self, rules: Sequence[HintRule], titles: Mapping[str, str]) -> None:
        self._rules = tuple(rules)
        self._titles = dict(titles)

    def hints(self, attempt: AttemptView) -> list[Hint]:
        merged: dict[str, _Merged] = {}
        for rule in self._rules:
            if rule.group not in self._titles:
                continue
            found = rule.match(attempt)
            if found is not None:
                self._merge(merged, rule.group, found)
        ranked = sorted(merged.items(), key=lambda item: -item[1].weight)  # stable: ties keep order
        return [
            Hint(
                group=group,
                severity=rank,
                wordIndexes=sorted(entry.indexes),
                messageVi=" ".join(entry.messages),
                titleVi=self._titles[group],
            )
            for rank, (group, entry) in enumerate(ranked, start=1)
        ]

    @staticmethod
    def _merge(merged: dict[str, _Merged], group: str, found: RuleMatch) -> None:
        entry = merged.get(group)
        if entry is None:
            merged[group] = _Merged(set(found.word_indexes), [found.message_vi], found.weight)
            return
        entry.indexes.update(found.word_indexes)
        entry.messages.append(found.message_vi)
        entry.weight += found.weight
