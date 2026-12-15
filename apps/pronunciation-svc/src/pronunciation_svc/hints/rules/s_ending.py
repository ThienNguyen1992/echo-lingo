from pronunciation_svc.assessment.model import WordResult
from pronunciation_svc.hints.phones import inflection_ending, last_phone, said
from pronunciation_svc.hints.rule import WordScanRule


class SEndingRule(WordScanRule):
    """A plural or third-person "-s/-es" (/s z/) whose last sound was dropped or changed."""

    group = "s-endings"

    def check(self, word: WordResult) -> str | None:
        last = last_phone(word)
        if last is None or inflection_ending(word) != "s":
            return None
        if last.status == "missing":
            return f"Từ *{word.text}*: đuôi -s phải đọc /{last.expected}/ nhưng chưa nghe thấy."
        if last.status == "wrong":
            return (
                f"Từ *{word.text}*: đuôi -s phải đọc /{last.expected}/ nhưng nghe như {said(last)}."
            )
        return None
