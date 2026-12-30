# English–Vietnamese dictionary

`en-vi.tsv.gz` holds the English entries of the **Vietnamese Wiktionary** (<https://vi.wiktionary.org>), written by its
contributors, as extracted by [Wiktextract](https://github.com/tatuylonen/wiktextract) and published at
<https://kaikki.org/dictionary/>. Downloaded on 2026-12-30.

- **Licence:** Creative Commons Attribution-ShareAlike (CC BY-SA) and GFDL, the same as Wiktionary. This file keeps that licence;
  the rest of the repository is not part of it.
- **Changes:** only the English words, at most 16 meanings each, every meaning cut at 120 characters, no other fields. Words of
  `scripts/cefr-words.json` that Wiktionary has no entry for ("eat", "new") are in the list without a meaning, and so are the
  verb forms ("went", "running") of `verb-form-vocab.txt` from <https://github.com/grammarly/gector> (Apache License 2.0). They
  are there so that a right word is not called a spelling mistake.
- **Made with:** `node scripts/build-en-vi-dictionary.mjs <vi-extract.jsonl.gz> <verb-form-vocab.txt>`.
