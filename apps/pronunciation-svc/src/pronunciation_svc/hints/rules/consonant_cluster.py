from pronunciation_svc.assessment.model import WordResult
from pronunciation_svc.hints.phones import is_vowel
from pronunciation_svc.hints.rule import WordScanRule


class ConsonantClusterRule(WordScanRule):
    """A vowel slipped in between two consonants of a cluster ("street" said as "sə-treet")."""

    group = "consonant-clusters"

    def check(self, word: WordResult) -> str | None:
        phones = word.phones
        for position in range(1, len(phones) - 1):
            phone = phones[position]
            if phone.status != "extra" or phone.heard is None or not is_vowel(phone.heard):
                continue
            before, after = phones[position - 1].expected, phones[position + 1].expected
            if before and after and not is_vowel(before) and not is_vowel(after):
                return (
                    f"Từ *{word.text}*: có âm /{phone.heard}/ chen vào "
                    f"giữa /{before}/ và /{after}/."
                )
        return None
