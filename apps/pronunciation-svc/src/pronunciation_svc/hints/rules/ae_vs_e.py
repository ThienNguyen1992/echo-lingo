from pronunciation_svc.assessment.model import WordResult
from pronunciation_svc.hints.rule import WordScanRule

HEARD_INSTEAD = frozenset({"e", "ɛ"})


class AeVsERule(WordScanRule):
    """/æ/ (as in "cat") said as the closer /e/ of "bed"."""

    group = "ae-vs-e"

    def check(self, word: WordResult) -> str | None:
        for phone in word.phones:
            if phone.expected == "æ" and phone.status == "wrong" and phone.heard in HEARD_INSTEAD:
                return f"Từ *{word.text}*: /æ/ nghe như /{phone.heard}/."
        return None
