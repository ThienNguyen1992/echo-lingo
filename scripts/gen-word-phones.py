"""Fill `phones` in words.json and sentences.json with the sounds the scoring engine expects.

    .venv\\Scripts\\python.exe -X utf8 scripts/gen-word-phones.py

Needs the `engine` extra (openpronounce, its CMUdict lexicon); no model is loaded. Never write
`phones` by hand: a heard word is only found when its sounds are written the engine's way.
"""

import json
import shutil
import subprocess
from pathlib import Path

from openpronounce import g2p
from openpronounce.phones import normalize_phones

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "apps/pronunciation-svc/src/pronunciation_svc/practice/data"


def phones(word: str) -> list[str]:
    if g2p.is_guessed(word):
        raise SystemExit(f"{word!r} is not in the dictionary: its sounds would be a guess")
    return normalize_phones(g2p.phones_by_word(word.lower())[1][0])


def sentence_phones(text: str) -> list[str]:
    """Every sound of the sentence, as many times as it is said."""
    groups = g2p.phones_by_word(text)[1]
    return [p for group in groups for p in normalize_phones(group)]


def main() -> None:
    words = json.loads((DATA / "words.json").read_text("utf-8"))
    lines = [json.dumps({**w, "phones": phones(w["text"])}, ensure_ascii=False) for w in words]
    (DATA / "words.json").write_text("[\n  " + ",\n  ".join(lines) + "\n]\n", "utf-8", newline="\n")

    sentences = json.loads((DATA / "sentences.json").read_text("utf-8"))
    filled = [{**s, "phones": sentence_phones(s["text"])} for s in sentences]
    (DATA / "sentences.json").write_text(
        json.dumps(filled, ensure_ascii=False, indent=2) + "\n", "utf-8", newline="\n"
    )
    # The repository's formatter decides how the lists are wrapped.
    npx = shutil.which("npx")
    if not npx:
        raise SystemExit("npx not found: run `npm run format` on the data files")
    subprocess.run(  # noqa: S603 - our own command on our own files
        [npx, "prettier", "--write", str(DATA / "sentences.json"), str(DATA / "sounds.json")],
        check=True,
        cwd=ROOT,
    )
    print(f"{len(lines)} words and {len(filled)} sentences written")


if __name__ == "__main__":
    main()
