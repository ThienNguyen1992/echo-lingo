from pronunciation_svc.hints.rules.stress_prosody import StressProsodyRule

RULE = StressProsodyRule()


def test_a_low_prosody_part_on_a_stress_sentence_fires_with_no_words(word, attempt) -> None:
    found = RULE.match(
        attempt(
            word("photograph", [("f", "f", "ok")], rating="good"),
            category="word-stress",
            prosody=40,
        )
    )
    assert found is not None
    assert found.word_indexes == ()
    assert found.weight == 60


def test_it_stays_quiet_when_prosody_is_fine_or_the_sentence_is_another_group(
    word, attempt
) -> None:
    w = word("photograph", [("f", "f", "ok")], rating="good")
    assert RULE.match(attempt(w, category="word-stress", prosody=60)) is None
    assert RULE.match(attempt(w, category="th-sounds", prosody=10)) is None
