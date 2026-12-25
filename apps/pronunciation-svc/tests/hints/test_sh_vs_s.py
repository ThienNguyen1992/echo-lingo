from pronunciation_svc.hints.rules.sh_vs_s import ShVsSRule

RULE = ShVsSRule()


def test_sh_said_as_s_and_s_said_as_sh(word, attempt) -> None:
    ship = word("ship", [("ʃ", "s", "wrong"), ("ɪ", "ɪ", "ok")])
    sip = word("sip", [("s", "ʃ", "wrong"), ("ɪ", "ɪ", "ok")])
    assert RULE.match(attempt(ship)) is not None
    assert RULE.match(attempt(sip)) is not None


def test_other_changes_do_not_fire(word, attempt) -> None:
    other = word("ship", [("ʃ", "f", "wrong")])
    clean = word("ship", [("ʃ", "ʃ", "ok")], rating="understandable")
    assert RULE.match(attempt(other)) is None
    assert RULE.match(attempt(clean)) is None
