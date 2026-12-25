"""Compare the IPA of every practice word and minimal-pair word with espeak-ng (T064, T084).

    python scripts/check-practice-ipa.py [--all]

espeak-ng is a separate GPL program: it is only run here, never imported, shipped or listed as a
dependency. Install it yourself (https://github.com/espeak-ng/espeak-ng) so that `espeak-ng` is on
the PATH. The two do not spell sounds the same way (stress marks, r-coloured vowels, length marks),
so both sides are first reduced to a plain comparison form; what is still different is listed for a
person to review, it is not an error. Exit code 0 always, 2 when espeak-ng is not found.
"""

import json
import shutil
import subprocess
import sys
from pathlib import Path

DATA = (
    Path(__file__).resolve().parents[1]
    / "apps"
    / "pronunciation-svc"
    / "src"
    / "pronunciation_svc"
    / "practice"
    / "data"
    / "sentences.json"
)
PAIRS = DATA.with_name("pairs.json")
DROP = "ˈˌ‿ː.ʲ"
# Sounds that espeak-ng and the engine write differently on purpose.
SAME = {"ɚ": "ər", "ɝ": "ɜr", "ɹ": "r", "g": "ɡ", "ɐ": "ə", "ᵻ": "ɪ", "ɜː": "ɜ", "oː": "oʊ"}


def plain(ipa: str) -> str:
    for before, after in SAME.items():
        ipa = ipa.replace(before, after)
    return "".join(ch for ch in ipa if ch not in DROP and not ch.isspace())


def speak(espeak: str, word: str) -> str:
    done = subprocess.run(  # noqa: S603 - the word comes from our own content file
        [espeak, "-q", "--ipa", "-v", "en-us", word],
        capture_output=True,
        text=True,
        encoding="utf-8",
        check=True,
    )
    return done.stdout.strip()


def main() -> int:
    espeak = shutil.which("espeak-ng")
    if not espeak:
        print("espeak-ng was not found on the PATH; install it to run this check.")
        return 2
    show_all = "--all" in sys.argv
    words = {
        (word["text"].lower(), word["ipa"])
        for sentence in json.loads(DATA.read_text(encoding="utf-8"))
        for word in sentence["words"]
    } | {
        (word["text"].lower(), word["ipa"])
        for pair in json.loads(PAIRS.read_text(encoding="utf-8"))
        for word in (pair["a"], pair["b"])
    }
    different = 0
    for text, ipa in sorted(words):
        heard = speak(espeak, text)
        if plain(heard) != plain(ipa):
            different += 1
            print(f"{text:14} ours /{ipa}/  espeak-ng /{heard}/")
        elif show_all:
            print(f"{text:14} same /{ipa}/")
    print(f"{len(words)} words checked, {different} differ (review them by hand).")
    return 0


if __name__ == "__main__":
    sys.exit(main())
