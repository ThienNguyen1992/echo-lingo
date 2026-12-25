from pronunciation_svc.assessment.model import WordResult
from pronunciation_svc.hints.rule import WordScanRule

TH_SOUNDS = frozenset("θð")
REPLACEMENTS = frozenset("tdsz")


class ThSoundRule(WordScanRule):
    """/θ/ or /ð/ said as /t d s z/, the usual swap because Vietnamese has no "th"."""

    group = "th-sounds"

    def check(self, word: WordResult) -> str | None:
        for phone in word.phones:
            if (
                phone.expected in TH_SOUNDS
                and phone.status == "wrong"
                and phone.heard in REPLACEMENTS
            ):
                return f"Từ *{word.text}*: /{phone.expected}/ nghe như /{phone.heard}/."
        return None
