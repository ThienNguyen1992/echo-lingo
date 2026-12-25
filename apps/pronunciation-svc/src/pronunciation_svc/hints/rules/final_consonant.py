from pronunciation_svc.assessment.model import WordResult
from pronunciation_svc.hints.phones import inflection_ending, last_phone
from pronunciation_svc.hints.rule import WordScanRule

FINAL_SOUNDS = frozenset("tkpds")


class FinalConsonantDropRule(WordScanRule):
    """A final /t k p d s/ not said (past-tense and plural endings have their own groups)."""

    group = "final-consonants"

    def check(self, word: WordResult) -> str | None:
        last = last_phone(word)
        if last is None or inflection_ending(word) is not None:
            return None
        if last.expected in FINAL_SOUNDS and last.status == "missing":
            return f"Từ *{word.text}*: âm cuối /{last.expected}/ chưa được phát ra."
        return None
