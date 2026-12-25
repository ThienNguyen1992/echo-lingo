from pronunciation_svc.hints.engine import HintEngine
from pronunciation_svc.hints.registry import default_rules
from pronunciation_svc.hints.rule import AttemptView, RuleMatch

TITLES = {
    "th-sounds": "Âm th",
    "final-consonants": "Âm cuối",
    "word-stress": "Trọng âm",
    "ed-endings": "Đuôi -ed",
}


class FixedRule:
    def __init__(self, group: str, indexes: tuple[int, ...], message: str, weight: int) -> None:
        self.group = group
        self._match = RuleMatch(indexes, message, weight)

    def match(self, attempt: AttemptView) -> RuleMatch | None:
        return self._match


def test_rules_of_one_group_are_merged_into_a_single_hint(attempt, word) -> None:
    engine = HintEngine(
        [FixedRule("th-sounds", (2,), "một.", 10), FixedRule("th-sounds", (1, 2), "hai.", 5)],
        TITLES,
    )
    hints = engine.hints(attempt(word("x", [("a", "a", "ok")])))
    assert len(hints) == 1
    assert hints[0].wordIndexes == [1, 2]
    assert hints[0].messageVi == "một. hai."
    assert hints[0].titleVi == "Âm th"


def test_hints_are_ordered_by_how_bad_they_are_with_severity_one_first(attempt, word) -> None:
    engine = HintEngine(
        [FixedRule("final-consonants", (0,), "a", 5), FixedRule("th-sounds", (1,), "b", 50)], TITLES
    )
    hints = engine.hints(attempt(word("x", [("a", "a", "ok")])))
    assert [(h.group, h.severity) for h in hints] == [("th-sounds", 1), ("final-consonants", 2)]


def test_equal_weights_keep_the_registry_order(attempt, word) -> None:
    engine = HintEngine(
        [FixedRule("final-consonants", (0,), "a", 5), FixedRule("th-sounds", (1,), "b", 5)], TITLES
    )
    hints = engine.hints(attempt(word("x", [("a", "a", "ok")])))
    assert [h.group for h in hints] == ["final-consonants", "th-sounds"]


def test_a_group_the_content_does_not_know_gets_no_hint(attempt, word) -> None:
    engine = HintEngine([FixedRule("mystery", (0,), "a", 5)], TITLES)
    assert engine.hints(attempt(word("x", [("a", "a", "ok")]))) == []


def test_an_all_good_attempt_has_no_hint(attempt, word) -> None:
    good = word("think", [("θ", "θ", "ok")], rating="good", score=95)
    assert HintEngine(default_rules(), TITLES).hints(attempt(good)) == []


def test_default_rules_find_think_as_tink_and_a_dropped_ending(attempt, word) -> None:
    think = word("think", [("θ", "t", "wrong"), ("ɪ", "ɪ", "ok")], score=10)
    walked = word("walked", [("k", "k", "ok"), ("t", None, "missing")], score=30)
    hints = HintEngine(default_rules(), TITLES).hints(attempt(think, walked))
    assert [h.group for h in hints] == ["th-sounds", "ed-endings"]
    assert hints[0].wordIndexes == [0] and hints[1].wordIndexes == [1]


def test_word_results_that_do_not_match_the_sentence_are_ignored(attempt, word) -> None:
    view = attempt(word("think", [("θ", "t", "wrong")]))
    stray = word("think", [("θ", "t", "wrong")], index=9)
    renamed = word("other", [("θ", "t", "wrong")], index=1)
    cleaned = AttemptView.of(view.sentence, [*view.words, stray, renamed], 80)
    assert all(w.index < len(view.sentence.words) for w in cleaned.words)
    assert stray not in cleaned.words and renamed not in cleaned.words


def test_the_default_registry_has_one_rule_per_group_and_each_group_once(attempt) -> None:
    groups = [rule.group for rule in default_rules()]
    assert len(groups) == len(set(groups)) == 9
