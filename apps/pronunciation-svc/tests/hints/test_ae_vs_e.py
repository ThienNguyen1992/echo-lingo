from pronunciation_svc.hints.rules.ae_vs_e import AeVsERule

RULE = AeVsERule()


def test_ae_heard_as_e(word, attempt) -> None:
    for heard in ("e", "ɛ"):
        w = word("bad", [("b", "b", "ok"), ("æ", heard, "wrong"), ("d", "d", "ok")])
        found = RULE.match(attempt(w))
        assert found is not None
        assert "/æ/" in found.message_vi


def test_a_correct_ae_or_another_vowel_does_not_fire(word, attempt) -> None:
    right = word("bad", [("æ", "æ", "ok")], rating="understandable")
    other = word("bad", [("æ", "ɑ", "wrong")])
    assert RULE.match(attempt(right)) is None
    assert RULE.match(attempt(other)) is None
