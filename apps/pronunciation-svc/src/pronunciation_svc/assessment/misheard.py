"""What a listener might hear instead of the word said (phase 2 of the pronunciation plan).

The sounds the engine heard are looked up among common words: "rice" without its /s/ is "rye".
A pure reading of the rated words: nothing is kept or logged.
"""

from pronunciation_svc.assessment.model import Misheard, WordResult
from pronunciation_svc.practice.content import PracticeContent

MAX_MISHEARD = 3


def find_misheard(words: list[WordResult], content: PracticeContent) -> list[Misheard]:
    """At most `MAX_MISHEARD` words that now sound like another word, clearly wrong ones first."""
    found: list[Misheard] = []
    for word in sorted(words, key=lambda w: w.rating != "wrong"):
        if word.rating not in ("wrong", "understandable"):
            continue
        heard = [p.heard for p in word.phones if p.heard]
        if heard == [p.expected for p in word.phones]:
            continue
        other = content.word_sounding(heard)
        if other is None or other.text.lower() == word.text.lower():
            continue
        said = content.word(word.text)
        found.append(
            Misheard(
                wordIndex=word.index,
                said=word.text,
                saidVi=said.meaningVi if said else None,
                heardAs=other.text,
                heardAsVi=other.meaningVi,
            )
        )
    return found[:MAX_MISHEARD]
