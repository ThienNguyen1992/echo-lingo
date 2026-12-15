from pronunciation_svc.assessment.model import WordResult
from pronunciation_svc.hints.rule import WordScanRule

SWAPS = {"ʃ": "s", "s": "ʃ"}


class ShVsSRule(WordScanRule):
    """/ʃ/ ("sh") and /s/ swapped in either direction."""

    group = "sh-vs-s"

    def check(self, word: WordResult) -> str | None:
        for phone in word.phones:
            if phone.status == "wrong" and SWAPS.get(phone.expected) == phone.heard:
                return f"Từ *{word.text}*: /{phone.expected}/ nghe như /{phone.heard}/."
        return None
