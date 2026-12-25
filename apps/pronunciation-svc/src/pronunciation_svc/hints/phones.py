"""Small facts about sounds and spelling the rules share (IPA as the engine reports it)."""

from pronunciation_svc.assessment.model import PhoneResult, WordResult

VOWELS = frozenset("aeiouæɛɪɒʊʌəɔɑɜɐ")


def base(phone: str) -> str:
    """A sound without its length mark."""
    return phone.replace("ː", "")


def is_vowel(phone: str) -> bool:
    return bool(phone) and base(phone)[:1] in VOWELS


def last_phone(word: WordResult) -> PhoneResult | None:
    return word.phones[-1] if word.phones else None


def inflection_ending(word: WordResult) -> str | None:
    """ "ed" for a past-tense ending, "s" for a plural/third-person ending, else None.

    A spelling heuristic on purpose: "need" and "this" look like endings but are not, so the common
    look-alikes are left out. A wrong guess only moves a final-sound problem to a sibling group.
    """
    text = word.text.lower()
    last = last_phone(word)
    if last is None or len(text) <= 3:
        return None
    if text.endswith("ed") and not text.endswith("eed") and last.expected in ("t", "d"):
        return "ed"
    if (
        text.endswith("s")
        and not text.endswith(("ss", "us", "is", "as"))
        and last.expected in ("s", "z")
    ):
        return "s"
    return None


def said(phone: PhoneResult) -> str:
    """What the learner said in place of a sound, for the sentence shown to them."""
    return f"/{phone.heard}/" if phone.heard else "một âm khác"
