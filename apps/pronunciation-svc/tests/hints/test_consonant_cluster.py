from pronunciation_svc.hints.rules.consonant_cluster import ConsonantClusterRule

RULE = ConsonantClusterRule()


def test_a_vowel_between_two_consonants_of_a_cluster(word, attempt) -> None:
    street = word(
        "street",
        [
            ("s", "s", "ok"),
            ("", "ə", "extra"),
            ("t", "t", "ok"),
            ("r", "r", "ok"),
            ("iː", "iː", "ok"),
        ],
    )
    found = RULE.match(attempt(street))
    assert found is not None
    assert "/ə/" in found.message_vi and "/s/" in found.message_vi and "/t/" in found.message_vi


def test_an_extra_vowel_outside_a_cluster_does_not_fire(word, attempt) -> None:
    after_vowel = word("tea", [("t", "t", "ok"), ("iː", "iː", "ok"), ("", "ə", "extra")])
    at_end = word("cat", [("k", "k", "ok"), ("æ", "æ", "ok"), ("t", "t", "ok"), ("", "ə", "extra")])
    assert RULE.match(attempt(after_vowel)) is None
    assert RULE.match(attempt(at_end)) is None


def test_an_extra_consonant_does_not_fire(word, attempt) -> None:
    w = word("street", [("s", "s", "ok"), ("", "k", "extra"), ("t", "t", "ok")])
    assert RULE.match(attempt(w)) is None
