from pronunciation_svc.assessment.model import WordResult
from pronunciation_svc.hints.rule import WordScanRule

# expected sound -> the sounds that show the length was wrong, with the way to say it
TOO_SHORT = {"iː": frozenset({"ɪ", "i"}), "uː": frozenset({"ʊ", "u"})}
TOO_LONG = {"ɪ": frozenset({"iː"}), "ʊ": frozenset({"uː"})}


class VowelLengthRule(WordScanRule):
    """Long and short vowels mixed up: "sheep" and "ship", "pool" and "pull"."""

    group = "vowel-length"

    def check(self, word: WordResult) -> str | None:
        for phone in word.phones:
            if phone.status != "wrong" or phone.heard is None:
                continue
            if phone.heard in TOO_SHORT.get(phone.expected, ()):
                return (
                    f"Từ *{word.text}*: /{phone.expected}/ là âm dài "
                    f"nhưng nghe như âm ngắn /{phone.heard}/."
                )
            if phone.heard in TOO_LONG.get(phone.expected, ()):
                return (
                    f"Từ *{word.text}*: /{phone.expected}/ là âm ngắn "
                    f"nhưng nghe như âm dài /{phone.heard}/."
                )
        return None
