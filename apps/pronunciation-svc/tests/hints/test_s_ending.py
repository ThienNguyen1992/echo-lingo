from pronunciation_svc.hints.rules.s_ending import SEndingRule

RULE = SEndingRule()


def test_a_dropped_plural_sound(word, attempt) -> None:
    w = word(
        "books", [("b", "b", "ok"), ("ʊ", "ʊ", "ok"), ("k", "k", "ok"), ("s", None, "missing")]
    )
    found = RULE.match(attempt(w))
    assert found is not None
    assert "-s" in found.message_vi and "/s/" in found.message_vi


def test_a_changed_ending_names_what_was_said(word, attempt) -> None:
    w = word("dogs", [("g", "g", "ok"), ("z", "s", "wrong")])
    found = RULE.match(attempt(w))
    assert found is not None
    assert "/z/" in found.message_vi and "/s/" in found.message_vi


def test_look_alikes_and_clean_endings_do_not_fire(word, attempt) -> None:
    this = word("this", [("ð", "ð", "ok"), ("s", None, "missing")])
    bus = word("class", [("k", "k", "ok"), ("s", None, "missing")])
    clean = word("books", [("k", "k", "ok"), ("s", "s", "ok")], rating="understandable")
    for w in (this, bus, clean):
        assert RULE.match(attempt(w)) is None
