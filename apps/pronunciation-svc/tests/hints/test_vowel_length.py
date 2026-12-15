from pronunciation_svc.hints.rules.vowel_length import VowelLengthRule

RULE = VowelLengthRule()


def test_a_long_vowel_said_short(word, attempt) -> None:
    sheep = word("sheep", [("ʃ", "ʃ", "ok"), ("iː", "ɪ", "wrong"), ("p", "p", "ok")])
    found = RULE.match(attempt(sheep))
    assert found is not None
    assert "âm dài" in found.message_vi


def test_a_short_vowel_said_long(word, attempt) -> None:
    ship = word("ship", [("ʃ", "ʃ", "ok"), ("ɪ", "iː", "wrong"), ("p", "p", "ok")])
    found = RULE.match(attempt(ship))
    assert found is not None
    assert "âm ngắn" in found.message_vi


def test_the_u_pair_works_too(word, attempt) -> None:
    pool = word("pool", [("p", "p", "ok"), ("uː", "ʊ", "wrong"), ("l", "l", "ok")])
    assert RULE.match(attempt(pool)) is not None


def test_unrelated_vowel_changes_do_not_fire(word, attempt) -> None:
    w = word("sheep", [("iː", "ɑ", "wrong")])
    gone = word("ship", [("ɪ", None, "missing")])
    assert RULE.match(attempt(w)) is None
    assert RULE.match(attempt(gone)) is None
