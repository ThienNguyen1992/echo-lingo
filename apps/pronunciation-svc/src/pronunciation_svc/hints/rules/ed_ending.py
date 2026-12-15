from pronunciation_svc.assessment.model import WordResult
from pronunciation_svc.hints.phones import inflection_ending, last_phone, said
from pronunciation_svc.hints.rule import WordScanRule


class EdEndingRule(WordScanRule):
    """A past-tense "-ed" whose last sound (/t/, /d/) was dropped or changed."""

    group = "ed-endings"

    def check(self, word: WordResult) -> str | None:
        last = last_phone(word)
        if last is None or inflection_ending(word) != "ed":
            return None
        if last.status == "missing":
            return f"Từ *{word.text}*: đuôi -ed phải đọc /{last.expected}/ nhưng chưa nghe thấy."
        if last.status == "wrong":
            return (
                f"Từ *{word.text}*: đuôi -ed phải đọc /{last.expected}/ "
                f"nhưng nghe như {said(last)}."
            )
        return None
