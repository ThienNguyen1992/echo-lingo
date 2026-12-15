from pronunciation_svc.hints.rules.final_consonant import FinalConsonantDropRule

RULE = FinalConsonantDropRule()


def test_a_dropped_final_stop_is_reported_with_its_sound(word, attempt) -> None:
    cap = word("cap", [("k", "k", "ok"), ("æ", "æ", "ok"), ("p", None, "missing")])
    found = RULE.match(attempt(cap))
    assert found is not None
    assert found.word_indexes == (0,)
    assert "cap" in found.message_vi and "/p/" in found.message_vi


def test_every_listed_final_sound_counts(word, attempt) -> None:
    for sound in "tkpds":
        w = word("pot", [("p", "p", "ok"), ("ɒ", "ɒ", "ok"), (sound, None, "missing")])
        assert RULE.match(attempt(w)) is not None, sound


def test_other_final_sounds_and_present_sounds_do_not_fire(word, attempt) -> None:
    said = word("cap", [("k", "k", "ok"), ("p", "p", "ok")], rating="understandable")
    other = word("man", [("m", "m", "ok"), ("n", None, "missing")])
    assert RULE.match(attempt(said)) is None
    assert RULE.match(attempt(other)) is None


def test_past_tense_and_plural_endings_belong_to_their_own_groups(word, attempt) -> None:
    walked = word("walked", [("w", "w", "ok"), ("t", None, "missing")])
    cats = word("cats", [("k", "k", "ok"), ("s", None, "missing")])
    assert RULE.match(attempt(walked)) is None
    assert RULE.match(attempt(cats)) is None


def test_a_word_that_was_never_heard_is_not_compared(word, attempt) -> None:
    absent = word(
        "cap", [("k", None, "missing"), ("p", None, "missing")], rating="missing", score=0
    )
    assert RULE.match(attempt(absent)) is None
