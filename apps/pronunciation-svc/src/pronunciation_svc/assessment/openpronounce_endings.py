"""Finds the -ed and -s endings speech recognition added but the learner did not say.

Speech recognition repairs grammar: "last week I watch it" comes back as "watched", so the
correction never sees the mistake. The phone model has no grammar. For each such word it is asked
which reading fits the sound better, with the ending or without it (CTC log-likelihood).
"""

import math
import re
from collections.abc import Callable, Sequence
from functools import cache

import numpy as np
from openpronounce import alignment, g2p, gop, phones

# How much better the reading without the ending must fit. At 0 it is simply the likelier one; the
# measured trade-off is in docs/metrics.md.
DROPPED_MIN = 0.0
_WORD = re.compile(r"\b[\w']+\b")  # the engine's own split, so positions match its word list
_ENDINGS = {("t",), ("d",), ("s",), ("z",), ("ɪ", "d"), ("ə", "d"), ("ɪ", "z"), ("ə", "z")}
# Words whose last letters are not an ending, or that say something else without them.
_WHOLE_WORDS = frozenset(
    "afterwards always ashamed backwards beloved besides clothes customs downstairs forwards"
    " glasses goods headquarters hers indoors jeans lens maths means news nowadays ours outdoors"
    " overseas pajamas pants perhaps scissors series shorts sometimes species sunglasses thanks"
    " theirs tights towards trousers upstairs yours".split()
)
_NOT_AN_ENDING = re.compile(r"(eed|ics|ss)$")
# The dictionary has only the adjectives "live" and "close", and "guid" sounds like "guide".
_IRREGULAR = {
    "lived": "live",
    "lives": "live",
    "closed": "close",
    "closes": "close",
    "guided": "guide",
}
# A stem that English writes with a silent e: danced, closed, loved, hoped.
_SILENT_E = re.compile(r"([^s]s|[cguvz]|[^aeiou][aeiou][^aeiouwxy])$")

Groups = Sequence[Sequence[str]]
LogLikelihood = Callable[[Groups], float]


def _spellings(word: str) -> list[str]:
    """How the word without its ending may be written, the likeliest first.

    The order matters: the dictionary is full of names ("Cooke", "Bosse") that sound right too.
    """
    stem, with_e = word[:-2], word[:-1]
    if not word.endswith(("ed", "es")):
        return [with_e]  # friends
    if stem.endswith("i"):
        return [stem[:-1] + "y", with_e]  # carried, movies
    if re.search(r"(ss|x|ch|sh|zz)$", stem):
        return [stem, with_e]  # classes, watched
    if word.endswith("es"):
        return [with_e, stem]  # likes, goes
    if len(stem) > 3 and stem[-1] == stem[-2] and stem[-1] not in "lf":
        return [stem[:-1]]  # stopped
    if _SILENT_E.search(stem):
        return [with_e, stem]  # hoped, visited
    return [stem, with_e, stem[:-1]]  # cooked, controlled


def bare_form(word: str) -> str | None:
    """`watched` → `watch`, `carries` → `carry`; None for a word without a spoken ending.

    The bare form must be a dictionary word that sounds the same up to the ending. A word with a
    capital (a name, the first word) is left alone.
    """
    if word in _IRREGULAR:
        return _IRREGULAR[word]
    if not re.fullmatch(r"[a-z]+(ed|s)", word) or word in _WHOLE_WORDS:
        return None
    if _NOT_AN_ENDING.search(word):
        return None
    full = _sounds(word)
    for bare in _spellings(word):
        if len(bare) < 3 or g2p.is_guessed(bare):
            continue
        length = len(_sounds(bare))
        if full[:length] == _sounds(bare) and full[length:] in _ENDINGS:
            return bare
    return None


def _sounds(word: str) -> tuple[str, ...]:
    return tuple(phones.get_expected_phones(word)[1][0])


def _hidden_by_next(word: str, following: str) -> bool:
    """`liked to`, `friends say`: the same sound follows, so a clear speaker drops it as well."""
    return bool(re.match("[td]" if word.endswith("d") else "[sz]", following))


def as_said(text: str, likelihood: LogLikelihood) -> str:
    """`text` with the endings that were not said taken off; every other character is kept."""
    spans = list(_WORD.finditer(text))
    words = [m.group() for m in spans]
    following = [w.lower() for w in words[1:]] + [""]
    bare = {
        i: form
        for i, word in enumerate(words)
        if not _hidden_by_next(word, following[i]) and (form := bare_form(word))
    }
    if not bare:
        return text
    groups = phones.get_expected_phones(text, normalize=False)[1]
    full = likelihood(groups)
    if full == -math.inf:  # the recording is too short for the text, so it proves nothing
        return text
    for i in sorted(bare, reverse=True):  # from the end, so earlier positions stay right
        without = [*groups[:i], groups[i][: len(_sounds(bare[i]))], *groups[i + 1 :]]
        if likelihood(without) - full > DROPPED_MIN:
            text = text[: spans[i].start()] + bare[i] + text[spans[i].end() :]
    return text


def heard_in(samples: np.ndarray) -> LogLikelihood:
    """How likely this recording is a list of sounds (the phone model runs once)."""
    posteriors = cache(lambda: phones.phone_log_posteriors(samples))

    def likelihood(groups: Groups) -> float:
        # `gop.analyze` gives the same number, 20 times slower: it also scores every sound.
        labels = gop._Labels(posteriors(), phones.phone_vocab(), groups, "en")
        if not alignment.fits(len(labels.reduced), labels.sequence):
            return -math.inf
        return alignment.log_likelihood(labels.reduced, labels.sequence)

    return likelihood
