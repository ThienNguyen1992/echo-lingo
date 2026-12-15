from pronunciation_svc.hints.rules.ed_ending import EdEndingRule

RULE = EdEndingRule()


def test_a_dropped_past_tense_sound(word, attempt) -> None:
    w = word(
        "walked", [("w", "w", "ok"), ("ɔː", "ɔː", "ok"), ("k", "k", "ok"), ("t", None, "missing")]
    )
    found = RULE.match(attempt(w))
    assert found is not None
    assert "-ed" in found.message_vi and "/t/" in found.message_vi


def test_a_changed_past_tense_sound(word, attempt) -> None:
    w = word("played", [("p", "p", "ok"), ("d", "t", "wrong")])
    found = RULE.match(attempt(w))
    assert found is not None
    assert "/d/" in found.message_vi and "/t/" in found.message_vi


def test_words_that_only_look_like_past_tense_do_not_fire(word, attempt) -> None:
    need = word("need", [("n", "n", "ok"), ("iː", "iː", "ok"), ("d", None, "missing")])
    red = word("red", [("r", "r", "ok"), ("d", None, "missing")])
    assert RULE.match(attempt(need)) is None
    assert RULE.match(attempt(red)) is None


def test_a_clean_ending_does_not_fire(word, attempt) -> None:
    w = word("walked", [("k", "k", "ok"), ("t", "t", "ok")], rating="understandable")
    assert RULE.match(attempt(w)) is None
