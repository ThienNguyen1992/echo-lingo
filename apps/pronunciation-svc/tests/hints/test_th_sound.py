import pytest

from pronunciation_svc.hints.rules.th_sound import ThSoundRule

RULE = ThSoundRule()


@pytest.mark.parametrize(("expected", "heard"), [("θ", "t"), ("θ", "s"), ("ð", "d"), ("ð", "z")])
def test_th_said_as_t_d_s_or_z(word, attempt, expected, heard) -> None:
    w = word("think", [(expected, heard, "wrong"), ("ɪ", "ɪ", "ok")])
    found = RULE.match(attempt(w, category="final-consonants"))
    assert found is not None
    assert f"/{expected}/ nghe như /{heard}/" in found.message_vi


def test_it_fires_on_a_sentence_of_another_group(word, attempt) -> None:
    w = word("path", [("p", "p", "ok"), ("θ", "t", "wrong")])
    assert RULE.match(attempt(w, category="vowel-length")) is not None


def test_a_correct_th_or_another_substitution_does_not_fire(word, attempt) -> None:
    right = word("think", [("θ", "θ", "ok")], rating="understandable")
    other = word("think", [("θ", "f", "wrong")])
    assert RULE.match(attempt(right)) is None
    assert RULE.match(attempt(other)) is None


def test_several_words_are_merged_into_one_match(word, attempt) -> None:
    a = word("think", [("θ", "t", "wrong")], score=10)
    b = word("this", [("ð", "d", "wrong")], score=30)
    found = RULE.match(attempt(a, b))
    assert found is not None
    assert found.word_indexes == (0, 1)
    assert found.weight == 90 + 70
